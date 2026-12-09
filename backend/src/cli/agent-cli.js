// CLI: test ONE requirement on ONE app.
//   npm run agent -- todo "user can delete a task"
//   npm run agent -- https://example.com "page shows a heading"
import fs from 'node:fs';
import path from 'node:path';
import { config, requireLlm } from '../config.js';
import { launchBrowser, newPage } from '../agent/browser.js';
import { testRequirement } from '../agent/loop.js';
import { startTestAppsServer } from '../testAppsServer.js';
import { llmStats } from '../llm/index.js';

const [appArg, requirement] = process.argv.slice(2);
if (!appArg || !requirement) {
  console.error('Usage: npm run agent -- <test-app-name|url> "<requirement>"');
  process.exit(1);
}
requireLlm();

let server = null;
let startUrl = appArg;
if (!/^https?:\/\//.test(appArg)) {
  if (!fs.existsSync(path.join(config.testAppsDir, appArg, 'index.html'))) {
    console.error(`No test app "${appArg}" in backend/test-apps/`); process.exit(1);
  }
  server = await startTestAppsServer();
  startUrl = `${server.baseUrl}/${appArg}/`;
}

const outDir = path.join(config.screenshotsDir, new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(outDir, { recursive: true });
console.log(`App: ${startUrl}\nRequirement: ${requirement}\nLLM chain: ${config.llmChain.join(' -> ')}\n`);

const browser = await launchBrowser();
try {
  const { page, events } = await newPage(browser);
  const result = await testRequirement({
    page, events, startUrl, requirement,
    maxSteps: config.limits.maxStepsPerRequirement,
    deadline: Date.now() + config.limits.scanTimeoutMs,
    onStep: (s) => {
      if (s.screenshot) fs.writeFileSync(path.join(outDir, `step-${s.n}.jpg`), s.screenshot);
      const what = s.action === 'done' ? `done -> ${s.verdict}` : `${s.action} [${s.target}]${s.text ? ` "${s.text}"` : ''}`;
      console.log(`Step ${s.n}: ${what}   (${s.model})\n   reason:   ${s.reason}\n   expected: ${s.expectation || '-'}\n   observed: ${s.observed}${s.ok ? '' : '  (action failed)'}`);
    },
  });
  if (result.screenshot) fs.writeFileSync(path.join(outDir, 'final.jpg'), result.screenshot);
  console.log(`\n=== ${result.verdict} ===  (${(result.durationMs / 1000).toFixed(1)}s, ${result.steps.length} steps, stop: ${result.stopReason})`);
  console.log(`Evidence: ${result.evidence}`);
  console.log(`LLM calls: ${llmStats.calls}, tokens: ${llmStats.tokens}, bad-JSON retries: ${llmStats.retriesBadJson}, fallbacks: ${llmStats.fallbacks}, by provider: ${JSON.stringify(llmStats.byProvider)}`);
  console.log(`Screenshots: ${outDir}`);
} catch (err) {
  console.error(`\nERROR: ${err.name}: ${err.message}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  if (server) await server.close();
}
