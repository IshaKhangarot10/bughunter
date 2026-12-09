// Turns the live page into a compact text "observation" for the LLM:
//   [4] button "Delete"   [7] textbox "New task" value="milk"
// We tag each element with data-bh-id so act.js can find it again by number.
const MAX_TEXT = 1000;   // chars of visible text sent to the LLM (token budget)
const MAX_ELEMENTS = 40;

export async function observe(page, events = [], seenErrorCount = 0) {
  const data = await page.evaluate(({ maxEl }) => {
    const SEL = 'a[href], button, input, select, textarea, summary, [role=button], [role=link], [role=checkbox], [role=tab], [role=menuitem], [onclick], [contenteditable=true]';
    document.querySelectorAll('[data-bh-id]').forEach((el) => el.removeAttribute('data-bh-id'));
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0;
    };
    const roleOf = (el) => {
      const explicit = el.getAttribute('role');
      if (explicit) return explicit;
      const tag = el.tagName.toLowerCase();
      if (tag === 'a') return 'link';
      if (tag === 'select') return 'combobox';
      if (tag === 'textarea') return 'textbox';
      if (tag === 'input') {
        const t = (el.type || 'text').toLowerCase();
        if (['button', 'submit', 'reset'].includes(t)) return 'button';
        if (['checkbox', 'radio', 'range', 'file'].includes(t)) return t;
        return `textbox(${t})`;
      }
      return tag;
    };
    const nameOf = (el) => {
      const byId = (id) => document.getElementById(id)?.innerText || '';
      const label = el.getAttribute('aria-label')
        || (el.getAttribute('aria-labelledby') || '').split(' ').map(byId).join(' ').trim()
        || (el.labels && el.labels[0]?.innerText)
        || el.innerText || el.value || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('alt')
        || el.querySelector('img')?.alt || el.getAttribute('name') || '';
      return label.replace(/\s+/g, ' ').trim().slice(0, 60);
    };
    const out = [];
    let id = 0;
    for (const el of document.querySelectorAll(SEL)) {
      if (out.length >= maxEl) break;
      if (!visible(el)) continue;
      id += 1;
      el.setAttribute('data-bh-id', String(id));
      const role = roleOf(el);
      let line = `[${id}] ${role} "${nameOf(el)}"`;
      if (role.startsWith('textbox') && el.value) line += ` value="${String(el.value).slice(0, 40)}"`;
      if (el.placeholder && role.startsWith('textbox')) line += ` placeholder="${el.placeholder}"`;
      if (el.type === 'checkbox' || el.type === 'radio') line += el.checked ? ' (checked)' : ' (unchecked)';
      if (el.tagName === 'SELECT') line += ` options=[${[...el.options].map((o) => o.text).slice(0, 10).join(', ')}] selected="${el.selectedOptions[0]?.text || ''}"`;
      if (el.disabled) line += ' (disabled)';
      if (el.tagName === 'A') line += ` href="${el.getAttribute('href')}"`;
      out.push(line);
    }
    // Visual state the text alone can't show (e.g. completed todos are crossed out).
    const struck = [...document.querySelectorAll('body *')]
      .filter((el) => el.children.length === 0 && el.innerText?.trim() && getComputedStyle(el).textDecorationLine.includes('line-through'))
      .slice(0, 10).map((el) => el.innerText.trim().slice(0, 40));
    let text = (document.body?.innerText || '').replace(/\n{2,}/g, '\n').trim();
    if (struck.length) text += `\n[crossed-out text: ${struck.map((t) => `"${t}"`).join(', ')}]`;
    return { elements: out, text, title: document.title, url: location.href };
  }, { maxEl: MAX_ELEMENTS });

  const errors = events.slice(seenErrorCount)
    .filter((e) => ['console', 'pageerror', 'dialog'].includes(e.type))
    .map((e) => `${e.type}: ${e.text.slice(0, 150)}`).slice(-5);
  return { ...data, text: data.text.slice(0, MAX_TEXT), fullText: data.text, errors };
}

/** Human-readable summary of what changed between two observations (used to check `expectation`). */
export function diffObservations(before, after, newEvents = []) {
  const parts = [];
  if (before.url !== after.url) parts.push(`URL changed to ${after.url}`);
  // Multiset diff: a line that already exists elsewhere (e.g. button "7") must still count when it appears again (display "7").
  const counts = (txt) => { const m = new Map(); for (const l of txt.split('\n').map((x) => x.trim()).filter(Boolean)) m.set(l, (m.get(l) || 0) + 1); return m; };
  const bC = counts(before.fullText); const aC = counts(after.fullText);
  const added = [...aC].filter(([l, n]) => n > (bC.get(l) || 0)).map(([l]) => l).slice(0, 6);
  const removed = [...bC].filter(([l, n]) => n > (aC.get(l) || 0)).map(([l]) => l).slice(0, 6);
  if (added.length) parts.push(`text appeared: ${added.map((l) => `"${l.slice(0, 60)}"`).join(', ')}`);
  if (removed.length) parts.push(`text disappeared: ${removed.map((l) => `"${l.slice(0, 60)}"`).join(', ')}`);
  const bEl = new Set(before.elements.map((e) => e.replace(/^\[\d+\] /, '')));
  const aEl = new Set(after.elements.map((e) => e.replace(/^\[\d+\] /, '')));
  const elAdded = [...aEl].filter((e) => !bEl.has(e)).slice(0, 4);
  const elRemoved = [...bEl].filter((e) => !aEl.has(e)).slice(0, 4);
  if (elAdded.length) parts.push(`elements now: ${elAdded.join('; ')}`);
  if (elRemoved.length) parts.push(`elements gone: ${elRemoved.join('; ')}`);
  for (const e of newEvents.slice(0, 3)) parts.push(`${e.type}: ${e.text.slice(0, 120)}`);
  return { changed: parts.length > 0, summary: parts.join(' | ') || 'NO VISIBLE CHANGE' };
}
