// Executes one LLM-chosen action on the page, with safety guards.
import { settle } from './browser.js';

// Looks like a real payment card (13-19 digits) that is not a well-known test card.
const TEST_CARDS = new Set(['4242424242424242', '4111111111111111', '5555555555554444']);
function looksLikeRealCard(text) {
  const digits = String(text).replace(/[\s-]/g, '');
  return /^\d{13,19}$/.test(digits) && !TEST_CARDS.has(digits);
}

/** Only allow http(s) navigation, and only to the app's own origin (the agent must not wander off). */
function resolveNavigation(target, currentUrl, startUrl) {
  let url;
  try { url = new URL(String(target), currentUrl); } catch { throw new Error(`invalid URL "${target}"`); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('only http/https URLs are allowed');
  if (url.origin !== new URL(startUrl).origin) throw new Error(`navigation outside the app (${url.origin}) is blocked`);
  return url.href;
}

/** Returns a short string describing what was done, or throws with a useful message. */
export async function act(page, a, { startUrl }) {
  const el = () => page.locator(`[data-bh-id="${a.target}"]`).first();
  switch (a.action) {
    case 'click':
      await el().click({ timeout: 3000 });
      break;
    case 'type':
      if (looksLikeRealCard(a.text)) throw new Error('blocked: looks like a real card number; use 4242424242424242');
      await el().fill(String(a.text ?? ''), { timeout: 3000 });
      break;
    case 'select':
      await el().selectOption({ label: String(a.text) }, { timeout: 3000 })
        .catch(() => el().selectOption(String(a.text), { timeout: 3000 }));
      break;
    case 'navigate':
      await page.goto(resolveNavigation(a.target, page.url(), startUrl), { timeout: 10_000 });
      break;
    default:
      throw new Error(`unknown action ${a.action}`);
  }
  await settle(page);
}
