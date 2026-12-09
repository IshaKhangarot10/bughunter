// Launches headless Chromium and records page problems (used by the agent now, rule checks in P2).
import { chromium } from 'playwright';
import { config } from '../config.js';

export async function launchBrowser() {
  return chromium.launch({
    headless: config.headless,
    args: ['--disable-dev-shm-usage', '--no-sandbox'], // dev-shm: avoids crashes in small Docker containers
  });
}

/** New isolated context + page. `events` collects console errors, page errors and bad responses. */
export async function newPage(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const events = [];
  page.on('console', (m) => { if (m.type() === 'error') events.push({ type: 'console', text: m.text() }); });
  page.on('pageerror', (e) => events.push({ type: 'pageerror', text: e.message }));
  page.on('response', (r) => { if (r.status() >= 400) events.push({ type: 'http', text: `${r.status()} ${r.url()}` }); });
  page.on('requestfailed', (r) => events.push({ type: 'requestfailed', text: `${r.failure()?.errorText} ${r.url()}` }));
  // Never let the app open real popups / dialogs block us.
  page.on('dialog', (d) => { events.push({ type: 'dialog', text: `${d.type()}: ${d.message()}` }); d.accept().catch(() => {}); });
  return { context, page, events };
}

/** Wait briefly for the page to settle after an action (SPA re-render / fetch). */
export async function settle(page) {
  await page.waitForLoadState('domcontentloaded', { timeout: 3000 }).catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 1500 }).catch(() => {});
  await page.waitForTimeout(250);
}
