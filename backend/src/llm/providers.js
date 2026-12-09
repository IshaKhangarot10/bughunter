// LLM providers. Each one: complete({system, user}) -> { text, tokens } or throws ProviderError.
// ProviderError.kind: 'quota' (429 / limit hit) | 'bad_output' (model produced invalid JSON) | 'error' (other)
import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';

export class ProviderError extends Error {
  constructor(kind, message, retryAfterMs = 0) { super(message); this.kind = kind; this.retryAfterMs = retryAfterMs; }
}

// ---------- Groq (OpenAI-compatible HTTP API) ----------
function groqProvider(model) {
  // gpt-oss "reasons" before answering; keep it low. Qwen accepts "none".
  const reasoning = model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : { reasoning_effort: 'none' };
  return {
    name: `groq:${model}`,
    tpmLimit: config.groqTokensPerMinute,
    available: () => Boolean(config.groqApiKey),
    async complete({ system, user }) {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.groqApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model, temperature: 0, max_completion_tokens: 1024,
          response_format: { type: 'json_object' }, ...reasoning,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
        signal: AbortSignal.timeout(30_000),
      }).catch((e) => { throw new ProviderError('error', `network: ${e.message}`); });
      const body = await res.json().catch(() => ({}));
      if (res.status === 429) {
        const ra = Number(res.headers.get('retry-after')) || 60;
        const msg = String(body?.error?.message || '').replace(/ in organization `[^`]*`/, ''); // don't log account ids
        throw new ProviderError('quota', `429 ${msg}`.slice(0, 200), ra * 1000);
      }
      if (res.status === 400 && body?.error?.code === 'json_validate_failed') {
        throw new ProviderError('bad_output', 'model output was not valid JSON');
      }
      if (!res.ok) throw new ProviderError('error', `${res.status} ${body?.error?.message || ''}`.slice(0, 200));
      return { text: body.choices?.[0]?.message?.content ?? '', tokens: body.usage?.total_tokens ?? 0 };
    },
  };
}

// ---------- Gemini (official @google/genai SDK) ----------
let geminiClient = null;
let geminiThinking = true;
function geminiProvider(model) {
  return {
    name: `gemini:${model}`,
    tpmLimit: 200_000,
    available: () => Boolean(config.geminiApiKey && model),
    async complete({ system, user }) {
      geminiClient ??= new GoogleGenAI({ apiKey: config.geminiApiKey });
      const cfg = { systemInstruction: system, temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 2048 };
      if (geminiThinking && config.geminiThinkingLevel) cfg.thinkingConfig = { thinkingLevel: config.geminiThinkingLevel };
      try {
        const res = await geminiClient.models.generateContent({ model, contents: user, config: cfg });
        return { text: res.text ?? '', tokens: res.usageMetadata?.totalTokenCount ?? 0 };
      } catch (err) {
        if (err?.status === 400 && cfg.thinkingConfig && /think/i.test(err.message)) { geminiThinking = false; return this.complete({ system, user }); }
        if (err?.status === 429) {
          const m = String(err.message).match(/retryDelay"?\s*:\s*"?([\d.]+)s/);
          throw new ProviderError('quota', `429 ${String(err.message).slice(0, 150)}`, m ? Number(m[1]) * 1000 : 60_000);
        }
        throw new ProviderError('error', `${err?.status ?? ''} ${String(err?.message).slice(0, 200)}`);
      }
    },
  };
}

/** Build the fallback chain from LLM_CHAIN, e.g. "groq:openai/gpt-oss-120b,groq:qwen/qwen3.8-27b,gemini:gemini-3.5-flash" */
export function buildChain() {
  return config.llmChain.map((entry) => {
    const [kind, ...rest] = entry.split(':');
    const model = rest.join(':');
    if (kind === 'groq') return groqProvider(model);
    if (kind === 'gemini') return geminiProvider(model);
    throw new Error(`Unknown provider in LLM_CHAIN: ${entry}`);
  }).filter((p) => p.available());
}
