// Rule-based (non-LLM) technical checks. Deterministic, free, and never hallucinate.
//   console_error, page_error, http_error, broken_image, bad_text, dead_link
const SEVERITY = { page_error: 'high', http_error: 'medium', broken_image: 'medium', bad_text: 'medium', dead_link: 'medium', console_error: 'low' };
const MAX_LINKS = 20;

/** Findings from browser events recorded by browser.js (console, pageerror, response >= 400). */
export function findingsFromEvents(events, where) {
  const out = [];
  for (const e of events) {
    if (e.type === 'pageerror') out.push({ rule: 'page_error', detail: `Uncaught error: ${e.text}` });
    else if (e.type === 'http') {
      // Browsers request /favicon.ico automatically; a missing favicon is not an app bug.
      if (/\/favicon\.ico(\?|$)/.test(e.text)) continue;
      out.push({ rule: 'http_error', detail: `HTTP ${e.text}` });
    } else if (e.type === 'console') {
      // "Failed to load resource" duplicates the http_error finding for the same request.
      if (/Failed to load resource/i.test(e.text)) continue;
      out.push({ rule: 'console_error', detail: `console.error: ${e.text}` });
    }
  }
  return out.map((f) => ({ ...f, severity: SEVERITY[f.rule], where }));
}

/** Checks the current DOM: broken images and visible "undefined" / "NaN" / "[object Object]". */
export async function domFindings(page, where) {
  const res = await page.evaluate(() => {
    const broken = [...document.images]
      .filter((img) => img.complete && img.naturalWidth === 0 && img.getAttribute('src'))
      .map((img) => img.getAttribute('src'));
    const bad = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const el = node.parentElement;
      if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
      const m = node.textContent.match(/\bundefined\b|\bNaN\b|\[object Object\]/);
      if (m && el.offsetParent !== null) bad.push(`"${m[0]}" in: ${node.textContent.trim().slice(0, 80)}`);
    }
    return { broken, bad };
  }).catch(() => ({ broken: [], bad: [] }));
  return [
    ...res.broken.map((src) => ({ rule: 'broken_image', detail: `Image failed to load: ${src}` })),
    ...res.bad.map((t) => ({ rule: 'bad_text', detail: `Visible ${t}` })),
  ].map((f) => ({ ...f, severity: SEVERITY[f.rule], where }));
}

/** Requests every http(s) link on the page (max 20) and reports status >= 400 or no response. */
export async function deadLinkFindings(page, where, isAllowedUrl = () => true) {
  const hrefs = await page.$$eval('a[href]', (as) => [...new Set(as.map((a) => a.href))]).catch(() => []);
  const urls = hrefs.filter((h) => /^https?:/i.test(h)).map((h) => h.split('#')[0]).filter((h, i, a) => h && a.indexOf(h) === i).slice(0, MAX_LINKS);
  const out = [];
  await Promise.all(urls.map(async (url) => {
    if (!(await isAllowedUrl(url))) return; // SSRF guard in production (P3)
    try {
      const r = await page.context().request.get(url, { timeout: 5000, failOnStatusCode: false, maxRedirects: 5 });
      if (r.status() >= 400) out.push({ rule: 'dead_link', detail: `Link returns ${r.status()}: ${url}` });
    } catch (e) {
      out.push({ rule: 'dead_link', detail: `Link unreachable: ${url} (${String(e.message).split('\n')[0].slice(0, 60)})` });
    }
  }));
  return out.map((f) => ({ ...f, severity: SEVERITY[f.rule], where }));
}

/** Merge duplicates (same rule + detail), keeping the first place it was seen. */
export function dedupeFindings(findings) {
  const seen = new Map();
  for (const f of findings) {
    const key = `${f.rule}|${f.detail}`;
    if (!seen.has(key)) seen.set(key, { ...f, count: 1 }); else seen.get(key).count++;
  }
  return [...seen.values()];
}
