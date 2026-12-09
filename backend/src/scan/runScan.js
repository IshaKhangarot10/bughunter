// A full scan: extract requirements -> rule checks on load -> agent tests each requirement -> merged report.
// onEvent(evt) streams progress (used by SSE in P3).
import { config } from '../config.js';
import { launchBrowser, newPage, settle } from '../agent/browser.js';
import { testRequirement } from '../agent/loop.js';
import { extractRequirements } from './extractRequirements.js';
import { findingsFromEvents, domFindings, deadLinkFindings, dedupeFindings } from '../checks/ruleChecks.js';
import { llmStats, resetLlmStats, QuotaError } from '../llm/index.js';

export async function runScan({ url, prompt, maxSteps = config.limits.maxStepsPerRequirement, maxRequirements = config.limits.maxRequirements,
  timeoutMs = config.limits.scanTimeoutMs, isAllowedUrl, onEvent = () => {} }) {
  const t0 = Date.now();
  const deadline = t0 + timeoutMs;
  resetLlmStats();
  const report = { url, prompt, status: 'running', requirements: [], results: [], ruleFindings: [], error: null };
  const findings = [];

  const browser = await launchBrowser();
  try {
    // 1. Requirements from the original prompt
    const ex = await extractRequirements(prompt, maxRequirements);
    report.requirements = ex.requirements;
    onEvent({ type: 'requirements', requirements: ex.requirements, model: ex.model });

    // 2. Rule checks on first load (no LLM)
    {
      const { context, page, events } = await newPage(browser);
      await page.goto(url, { timeout: 15_000 });
      await settle(page);
      findings.push(...(await domFindings(page, 'initial load')), ...(await deadLinkFindings(page, 'initial load', isAllowedUrl)));
      findings.push(...findingsFromEvents(events, 'initial load'));
      await context.close();
      onEvent({ type: 'rule_findings', findings: dedupeFindings(findings) });
    }

    // 3. Agent tests each requirement in a fresh, isolated browser context
    for (const req of ex.requirements) {
      if (Date.now() > deadline) {
        const r = { id: req.id, title: req.title, verify: req.verify, verdict: 'COULD_NOT_TEST', evidence: 'Scan time budget ran out before this requirement started.', steps: [], durationMs: 0 };
        report.results.push(r); onEvent({ type: 'requirement_done', result: r });
        continue;
      }
      onEvent({ type: 'requirement_start', id: req.id, title: req.title });
      const { context, page, events } = await newPage(browser);
      try {
        const r = await testRequirement({
          page, events, startUrl: url, requirement: req.verify, maxSteps, deadline,
          onStep: (step) => onEvent({ type: 'step', reqId: req.id, step }),
        });
        findings.push(...(await domFindings(page, `while testing ${req.id}`)), ...findingsFromEvents(events, `while testing ${req.id}`));
        const result = { id: req.id, title: req.title, verify: req.verify, verdict: r.verdict, evidence: r.evidence, steps: r.steps, screenshot: r.screenshot, durationMs: r.durationMs, stopReason: r.stopReason };
        report.results.push(result);
        onEvent({ type: 'requirement_done', result });
      } catch (err) {
        if (err instanceof QuotaError) throw err; // don't hide quota problems
        const result = { id: req.id, title: req.title, verify: req.verify, verdict: 'COULD_NOT_TEST', evidence: `Agent error: ${err.message.slice(0, 200)}`, steps: [], durationMs: 0 };
        report.results.push(result); onEvent({ type: 'requirement_done', result });
      } finally {
        await context.close().catch(() => {});
      }
    }
    report.status = 'done';
  } catch (err) {
    report.status = 'error';
    report.error = `${err.name}: ${err.message}`;
    report.quotaError = err instanceof QuotaError;
  } finally {
    await browser.close().catch(() => {});
  }
  report.ruleFindings = dedupeFindings(findings);
  report.durationMs = Date.now() - t0;
  report.llm = { ...llmStats, byProvider: { ...llmStats.byProvider } };
  onEvent({ type: 'done', status: report.status, error: report.error });
  return report;
}
