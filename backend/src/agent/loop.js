// THE AGENT LOOP: observe -> ask LLM for one action -> act -> compare before/after -> repeat.
// Ends when the LLM says "done", steps run out, the deadline passes, or the agent gets stuck.
import { callJson, estimateTokens } from '../llm/index.js';
import { config } from '../config.js';
import { agentActionSchema } from '../llm/schemas.js';
import { AGENT_SYSTEM, agentUserPrompt } from '../llm/prompts.js';
import { observe, diffObservations } from './observe.js';
import { act } from './act.js';
import { settle } from './browser.js';

const HISTORY_IN_PROMPT = 5;

// Keep each prompt under the token budget: shrink page text, then history, until it fits.
function buildPrompt({ requirement, obs, history, stepsLeft }) {
  let text = obs.text; let hist = history.slice(-HISTORY_IN_PROMPT);
  for (;;) {
    const user = agentUserPrompt({ requirement, obs: { ...obs, text }, history: hist, stepsLeft });
    if (estimateTokens(AGENT_SYSTEM + user) <= config.limits.maxPromptTokens || (text.length < 200 && hist.length <= 2)) return user;
    if (text.length >= 200) text = text.slice(0, Math.floor(text.length * 0.7)); else hist = hist.slice(1);
  }
}
const shot = (page) => page.screenshot({ type: 'jpeg', quality: 50 }).catch(() => null);

/**
 * Test one requirement on a fresh page.
 * @returns {{requirement, verdict, evidence, steps, screenshot, durationMs, stopReason}}
 */
export async function testRequirement({ page, events, startUrl, requirement, maxSteps = 20, deadline = Infinity, onStep = () => {} }) {
  const t0 = Date.now();
  const steps = [];
  const history = [];
  await page.goto(startUrl, { timeout: 15_000 });
  await settle(page);

  const finish = async (verdict, evidence, stopReason) => ({
    requirement, verdict, evidence, steps, stopReason,
    screenshot: await shot(page), durationMs: Date.now() - t0,
  });

  for (let n = 1; n <= maxSteps; n++) {
    if (Date.now() > deadline) return finish('COULD_NOT_TEST', 'Scan time budget ran out before this requirement finished.', 'timeout');

    const eventsBefore = events.length;
    const before = await observe(page, events, Math.max(0, eventsBefore - 5));
    const meta = {};
    const decision = await callJson({
      system: AGENT_SYSTEM,
      user: buildPrompt({ requirement, obs: before, history, stepsLeft: maxSteps - n + 1 }),
      schema: agentActionSchema,
      meta,
    });

    if (decision.action === 'done') {
      const step = { n, ...decision, observed: 'finished', ok: true, model: meta.provider };
      steps.push(step); onStep(step);
      return finish(decision.verdict, decision.evidence || decision.reason, 'done');
    }

    // Stuck detection: the same action+target+text as each of the last 2 steps, where those steps
    // changed nothing (or failed) -> give up. Repeating a click that DOES change the page (e.g. "+" to
    // build up a count) is progress, not being stuck.
    const sig = `${decision.action}|${decision.target}|${decision.text}`;
    const last2 = history.slice(-2);
    if (last2.length === 2 && last2.every((h) => h.sig === sig && h.noProgress)) {
      return finish('COULD_NOT_TEST', `Agent repeated the same action 3 times (${sig}) with no visible change.`, 'repeated-action');
    }

    let observed; let ok = true;
    try {
      await act(page, decision, { startUrl });
      const after = await observe(page, events, eventsBefore);
      observed = diffObservations(before, after, events.slice(eventsBefore)).summary;
    } catch (err) {
      ok = false;
      observed = `ACTION FAILED: ${String(err.message).split('\n')[0].slice(0, 150)}`;
    }

    const step = { n, ...decision, observed, ok, sig, model: meta.provider, screenshot: await shot(page) };
    steps.push(step); onStep(step);
    const noProgress = !ok || observed === 'NO VISIBLE CHANGE';
    history.push({ n, action: decision.action, target: decision.target, text: decision.text, expectation: decision.expectation, observed, sig, noProgress });
  }
  return finish('COULD_NOT_TEST', `No conclusion within ${maxSteps} steps.`, 'max-steps');
}
