// Turns a report into bug cards. If the server already built bugs (P6: LLM fix prompts), use those.
const RULE_TITLES = {
  page_error: 'Uncaught JavaScript error', http_error: 'Failed network request', broken_image: 'Broken image',
  bad_text: 'Broken value shown to the user', dead_link: 'Dead link', console_error: 'Console error',
};

function describeStep(s) {
  if (s.action === 'type') return `Type "${s.text}" (${s.reason})`;
  if (s.action === 'select') return `Select "${s.text}" (${s.reason})`;
  if (s.action === 'navigate') return `Go to ${s.target}`;
  return s.reason || `${s.action} element ${s.target}`;
}

export function buildBugs(report) {
  if (Array.isArray(report?.bugs)) return report.bugs;
  const bugs = [];
  for (const r of report?.results || []) {
    if (r.verdict !== 'FAIL') continue;
    const steps = (r.steps || []).filter((s) => s.action !== 'done').map(describeStep);
    bugs.push({
      kind: 'requirement', severity: 'high', title: r.title, detail: r.evidence, screenshot: r.screenshot,
      steps: [`Open ${report.url}`, ...steps],
      fixPrompt: `My app should satisfy this requirement: "${r.verify}". But it doesn't: ${r.evidence} Please fix this so the requirement works, without changing other behaviour.`,
    });
  }
  for (const f of report?.ruleFindings || []) {
    bugs.push({
      kind: 'rule', severity: f.severity, title: RULE_TITLES[f.rule] || f.rule, detail: f.detail,
      steps: [`Open ${report.url}`, f.where === 'initial load' ? 'Problem appears on page load' : `Problem appeared ${f.where}`],
      fixPrompt: `My app has a technical problem (${f.rule.replace('_', ' ')}): ${f.detail}. Please find the cause and fix it.`,
    });
  }
  const order = { high: 0, medium: 1, low: 2 };
  return bugs.sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3));
}
