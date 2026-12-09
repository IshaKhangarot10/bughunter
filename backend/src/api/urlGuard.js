// SSRF guard: users give us a URL and our server opens it. Without this, someone could make
// our server browse internal addresses (localhost, 10.x, cloud metadata 169.254.169.254, ...).
import dns from 'node:dns/promises';
import net from 'node:net';
import { config } from '../config.js';

function isPrivateIp(ip) {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
    return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/** Throws a user-facing Error if the URL may not be scanned. */
export async function assertScannableUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error('Please enter a valid URL.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only http and https URLs are allowed.');
  if (!config.isProd) return url.href; // local dev: allow localhost apps
  // Our own sample apps are always allowed.
  if (config.publicBaseUrl && url.href.startsWith(`${config.publicBaseUrl}/test-apps/`)) return url.href;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) throw new Error('Local addresses are not allowed.');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error(`Could not resolve ${host}.`);
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error('Private or internal addresses are not allowed.');
  return url.href;
}

/** Boolean version for link checking. */
export const isAllowedUrl = (u) => assertScannableUrl(u).then(() => true, () => false);
