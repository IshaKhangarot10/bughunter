// Provider-agnostic LLM entry point: callJson({system, user, schema}) -> Zod-validated object.
//  1. Pacing: before each call, wait if this provider's tokens in the last 60 s + this prompt would pass its TPM limit.
//  2. Fallback: on 429/quota or provider error, move to the next provider in the chain (cooldown the failed one).
//  3. Validation: parse JSON + Zod; on failure re-ask with the error (max 2 retries).
import { config } from '../config.js';
import { buildChain, ProviderError } from './providers.js';

export class QuotaError extends Error {
  constructor(msg) { super(msg); this.name = 'QuotaError'; }
}

export const llmStats = { calls: 0, tokens: 0, retriesBadJson: 0, fallbacks: 0, pacingWaitMs: 0, byProvider: {} };
export function resetLlmStats() {
  Object.assign(llmStats, { calls: 0, tokens: 0, retriesBadJson: 0, fallbacks: 0, pacingWaitMs: 0, byProvider: {} });
}

let chain = null;
/** Test hook: replace the provider chain. */
export function __setChainForTest(c) { chain = c; }
const usage = new Map();     // provider name -> [{t, tokens}] in the last 60 s
const cooldown = new Map();  // provider name -> timestamp when usable again
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const estimateTokens = (s) => Math.ceil(s.length / 4);

/** ms to wait until provider p has room for `estimate` tokens in its per-minute budget (0 = go now). */
function waitNeeded(p, estimate) {
  const now = Date.now();
  const log = (usage.get(p.name) || []).filter((u) => now - u.t < 60_000);
  usage.set(p.name, log);
  const used = log.reduce((s, u) => s + u.tokens, 0);
  if (log.length === 0 || used + estimate <= p.tpmLimit * 0.85) return 0; // 15% safety margin
  // wait until enough old entries fall out of the 60 s window
  let freed = 0;
  for (const u of log) { freed += u.tokens; if (used - freed + estimate <= p.tpmLimit * 0.85) return 60_000 - (now - u.t) + 100; }
  return 60_000;
}

async function completeWithFallback(system, user, avoid = new Set()) {
  chain ??= buildChain();
  if (!chain.length) throw new Error('No LLM provider configured. Set GROQ_API_KEY (and/or GEMINI_API_KEY + GEMINI_MODEL) in backend/.env');
  const estimate = estimateTokens(system + user) + 300;
  let lastErr;
  for (;;) {
    let soonest = Infinity;
    // Providers that just produced invalid JSON go last, so a retry is answered by a different model.
    const ordered = [...chain.filter((p) => !avoid.has(p.name)), ...chain.filter((p) => avoid.has(p.name))];
    for (const p of ordered) {
      const cool = (cooldown.get(p.name) || 0) - Date.now();
      const wait = Math.max(cool, waitNeeded(p, estimate));
      if (wait > 0) { soonest = Math.min(soonest, wait); continue; } // busy -> try next provider
      try {
        llmStats.calls++;
        const { text, tokens } = await p.complete({ system, user });
        usage.get(p.name).push({ t: Date.now(), tokens: tokens || estimate });
        llmStats.tokens += tokens || estimate;
        llmStats.byProvider[p.name] = (llmStats.byProvider[p.name] || 0) + 1;
        return { text, provider: p.name };
      } catch (err) {
        if (!(err instanceof ProviderError)) throw err;
        if (err.kind === 'bad_output') return { text: '', provider: p.name }; // Zod retry handles it
        lastErr = err;
        llmStats.fallbacks++;
        const cd = err.kind === 'quota' ? Math.max(err.retryAfterMs, 10_000) : 30_000;
        cooldown.set(p.name, Date.now() + cd);
        soonest = Math.min(soonest, cd);
        console.warn(`  [llm] ${p.name} failed (${err.kind}: ${err.message.slice(0, 120)}) -> next provider`);
      }
    }
    // Every provider is busy or cooling down. Short wait = pacing; long wait = quota really exhausted.
    if (soonest > 65_000) throw new QuotaError(`All LLM providers are rate-limited (next free in ${Math.round(soonest / 1000)}s). Last error: ${lastErr?.message}`);
    llmStats.pacingWaitMs += soonest;
    if (process.env.DEBUG_LLM) console.warn(`  [llm] all providers busy, pacing ${Math.round(soonest / 1000)}s`);
    await sleep(soonest);
  }
}

function parseJson(text) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  return JSON.parse(cleaned);
}

/**
 * Ask the LLM chain for JSON matching `schema` (Zod). Returns the parsed object.
 * Pass `meta = {}` to receive meta.provider (which model answered).
 */
export async function callJson({ system, user, schema, meta = {} }) {
  let prompt = user;
  let lastError;
  const avoid = new Set(); // models that gave invalid output during this call
  for (let i = 0; i <= config.limits.llmRetries; i++) {
    const { text, provider } = await completeWithFallback(system, prompt, avoid);
    meta.provider = provider;
    try {
      return schema.parse(parseJson(text));
    } catch (err) {
      lastError = err;
      llmStats.retriesBadJson++;
      avoid.add(provider); // next attempt: prefer a different model
      const why = err.issues ? JSON.stringify(err.issues).slice(0, 400) : err.message;
      if (process.env.DEBUG_LLM) console.warn(`  [llm] invalid reply from ${provider}:`, text.slice(0, 300), '\n  issue:', why);
      prompt = `${user}\n\nYour previous reply was invalid: ${why}\nReply again with ONLY valid JSON matching the required shape.`;
    }
  }
  throw new Error(`LLM returned invalid JSON after ${config.limits.llmRetries} retries: ${lastError?.message}`);
}
