// Runs BugHunter on all 10 test apps and scores it against eval/answer-key.json.
//   npm run eval                  (all apps)
//   npm run eval -- --only=todo,cart
// Writes eval/results.md, eval/results.json and eval/runs/<app>.json (renamed to runs-v1/ and runs-v2/ after each official run; full reports, no screenshots).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../backend/src/config.js';
import { runScan } from '../backend/src/scan/runScan.js';
import { startTestAppsServer } from '../backend/src/testAppsServer.js';

const EVAL_DIR = path.dirname(fileURLToPath(import.meta.url));
const key = JSON.parse(fs.readFileSync(path.join(EVAL_DIR, 'answer-key.json'), 'utf8'));
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const apps = key.apps.filter((a) => !only.length || only.includes(a.app));
fs.mkdirSync(path.join(EVAL_DIR, 'runs'), { recursive: true });

const lc = (s) => String(s || '').toLowerCase();
function matchesSignal(finding, sig) {
  if (sig.type === 'requirement' && finding.kind === 'requirement') {
    const text = lc(`${finding.title} ${finding.verify} ${finding.evidence}`);
    return sig.keywords.every((group) => group.some((k) => text.includes(lc(k))));
  }
  if (sig.type === 'rule' && finding.kind === 'rule' && finding.rule === sig.rule) {
    return !sig.keywords?.length || sig.keywords.some((k) => lc(finding.detail).includes(lc(k)));
  }
  return false;
}

function score(entry, report) {
  const findings = [
    ...report.results.filter((r) => r.verdict === 'FAIL').map((r) => ({ kind: 'requirement', ...r })),
    ...report.ruleFindings.map((f) => ({ kind: 'rule', ...f })),
  ];
  const matched = findings.filter((f) => entry.signals.some((s) => matchesSignal(f, s)));
  const falseAlarms = findings.filter((f) => !matched.includes(f));
  const label = (f) => (f.kind === 'rule' ? `rule:${f.rule}` : `${f.id} "${f.title}"`);
  return {
    caught: matched.length > 0,
    caughtBy: [...new Set(matched.map((f) => (f.kind === 'rule' ? `rule:${f.rule}` : 'agent')))],
    matched: matched.map(label),
    falseAlarms: falseAlarms.map((f) => `${label(f)}: ${String(f.evidence || f.detail).slice(0, 140)}`),
    couldNotTest: report.results.filter((r) => r.verdict === 'COULD_NOT_TEST').map((r) => `${r.id} "${r.title}": ${String(r.evidence).slice(0, 100)}`),
  };
}

const strip = (report) => JSON.parse(JSON.stringify(report, (k, v) => (k === 'screenshot' ? undefined : v)));

const server = await startTestAppsServer();
const rows = [];
let stoppedBecause = null;
console.log(`Eval: ${apps.length} apps | LLM chain: ${config.llmChain.join(' -> ')} | max ${config.limits.maxRequirements} req x ${config.limits.maxStepsEval} steps | ${config.limits.scanTimeoutMs / 1000}s/scan\n`);

for (const entry of apps) {
  const prompt = fs.readFileSync(path.join(config.testAppsDir, entry.app, 'prompt.txt'), 'utf8').trim();
  process.stdout.write(`> ${entry.app.padEnd(11)} `);
  const report = await runScan({
    url: `${server.baseUrl}/${entry.app}/`, prompt,
    maxSteps: config.limits.maxStepsEval,
    onEvent: (e) => { if (e.type === 'requirement_done') process.stdout.write(e.result.verdict[0]); },
  });
  fs.writeFileSync(path.join(EVAL_DIR, 'runs', `${entry.app}.json`), JSON.stringify(strip(report), null, 2));
  if (report.status === 'error') {
    console.log(` ERROR: ${report.error}`);
    rows.push({ app: entry.app, bug: entry.bug, error: report.error, seconds: report.durationMs / 1000, llm: report.llm });
    if (report.quotaError) { stoppedBecause = report.error; break; } // stop, never silently skip apps
    continue;
  }
  const s = score(entry, report);
  rows.push({ app: entry.app, bug: entry.bug, ...s, seconds: report.durationMs / 1000, llm: report.llm,
    verdicts: report.results.map((r) => `${r.id}:${r.verdict}`).join(' ') });
  console.log(` ${s.caught ? 'CAUGHT' : 'MISSED'} (${s.caughtBy.join('+') || '-'}) | false alarms: ${s.falseAlarms.length} | ${(report.durationMs / 1000).toFixed(0)}s | ${report.llm.calls} calls, ${report.llm.tokens} tok ${JSON.stringify(report.llm.byProvider)}`);
}
await server.close();

// ---------- write results ----------
const done = rows.filter((r) => !r.error);
const caught = done.filter((r) => r.caught).length;
const fa = done.reduce((n, r) => n + r.falseAlarms.length, 0);
const avg = done.length ? done.reduce((n, r) => n + r.seconds, 0) / done.length : 0;
const totalCalls = rows.reduce((n, r) => n + (r.llm?.calls || 0), 0);
const totalTokens = rows.reduce((n, r) => n + (r.llm?.tokens || 0), 0);
const providers = {};
for (const r of rows) for (const [p, n] of Object.entries(r.llm?.byProvider || {})) providers[p] = (providers[p] || 0) + n;
const summary = { date: new Date().toISOString(), appsPlanned: apps.length, appsScored: done.length, caught, missed: done.length - caught,
  falseAlarms: fa, avgSeconds: +avg.toFixed(1), llmCalls: totalCalls, llmTokens: totalTokens, providers, stoppedBecause,
  settings: { maxRequirements: config.limits.maxRequirements, maxSteps: config.limits.maxStepsEval, scanTimeoutS: config.limits.scanTimeoutMs / 1000, chain: config.llmChain } };

const md = [
  '# BugHunter eval results', '',
  `Run: ${summary.date} · chain: \`${config.llmChain.join(' → ')}\` · max ${summary.settings.maxRequirements} requirements × ${summary.settings.maxSteps} steps · ${summary.settings.scanTimeoutS}s/scan`, '',
  stoppedBecause ? `> **Eval STOPPED early (not skipped):** ${stoppedBecause}\n` : '',
  '| Metric | Value |', '|---|---|',
  `| Planted bugs caught | **${caught} / ${done.length}** |`,
  `| Missed | ${done.length - caught} |`,
  `| False alarms (FAILs/findings not matching the planted bug) | ${fa} |`,
  `| Avg seconds per app | ${avg.toFixed(1)} |`,
  `| LLM calls / tokens | ${totalCalls} / ${totalTokens} |`,
  `| Answered by | ${Object.entries(providers).map(([p, n]) => `${p}: ${n}`).join(', ')} |`, '',
  '| App | Planted bug | Result | Caught by | False alarms | Could not test | Verdicts | Seconds |', '|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => (r.error
    ? `| ${r.app} | ${r.bug} | ERROR | - | - | - | ${r.error.slice(0, 80)} | ${r.seconds.toFixed(0)} |`
    : `| ${r.app} | ${r.bug} | ${r.caught ? '✅ caught' : '❌ missed'} | ${r.caughtBy.join(', ') || '-'} | ${r.falseAlarms.length} | ${r.couldNotTest.length} | ${r.verdicts} | ${r.seconds.toFixed(0)} |`)),
  '', '## False alarms (details)', '',
  ...(done.flatMap((r) => r.falseAlarms.map((f) => `- **${r.app}**: ${f.replace(/\|/g, '/')}`)).concat(fa ? [] : ['None.'])),
  '', '## Could not test (details)', '',
  ...(done.flatMap((r) => r.couldNotTest.map((f) => `- **${r.app}**: ${f.replace(/\|/g, '/')}`)).concat(done.some((r) => r.couldNotTest.length) ? [] : ['None.'])),
  '', '## Scoring rules', '', ...Object.entries(key._matching_rules).map(([k, v]) => `- **${k}**: ${v}`), '',
].join('\n');

fs.writeFileSync(path.join(EVAL_DIR, 'results.md'), md);
fs.writeFileSync(path.join(EVAL_DIR, 'results.json'), JSON.stringify({ summary, rows }, null, 2));
console.log(`\n${caught}/${done.length} caught, ${fa} false alarms, avg ${avg.toFixed(1)}s. Wrote eval/results.md`);
if (stoppedBecause) { console.log(`STOPPED EARLY: ${stoppedBecause}`); process.exitCode = 2; }
