// Thin wrapper around the backend API.
export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');

async function json(res) {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(body.message || `Request failed (${res.status})`); e.code = body.error; e.status = res.status; throw e; }
  return body;
}

export const getHealth = (signal) => fetch(`${API_URL}/api/health`, { signal }).then(json);
export const getSamples = () => fetch(`${API_URL}/api/samples`).then(json);
export const getScan = (id) => fetch(`${API_URL}/api/scan/${id}`).then(json);
export const startScan = (url, prompt) => fetch(`${API_URL}/api/scan`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, prompt }),
}).then(json);
export const streamUrl = (id) => `${API_URL}/api/scan/${id}/stream`;
