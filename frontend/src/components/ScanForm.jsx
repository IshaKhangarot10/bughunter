import { useEffect, useState } from 'react';
import { getSamples } from '../lib/api.js';

const field = 'w-full rounded-2xl border border-white/80 bg-white/75 px-4 py-2.5 text-sm text-ink shadow-inner shadow-lavender-100 outline-none transition placeholder:text-slate-400 focus:border-lavender-500 focus:ring-4 focus:ring-lavender-200/70';
const label = 'mb-1.5 block font-display text-sm font-semibold tracking-wide text-ink/80';

export default function ScanForm({ busy, onScan, onExample, serverUp }) {
  const [url, setUrl] = useState('');
  const [prompt, setPrompt] = useState('');
  const [samples, setSamples] = useState([]);

  useEffect(() => { if (serverUp) getSamples().then(setSamples).catch(() => {}); }, [serverUp]);

  const pick = (name) => {
    const s = samples.find((x) => x.name === name);
    if (s) { setUrl(s.url); setPrompt(s.prompt); }
  };

  return (
    <form className="glass lift space-y-5 rounded-3xl p-6 sm:p-7" onSubmit={(e) => { e.preventDefault(); onScan(url.trim(), prompt.trim()); }}>
      <div>
        <label htmlFor="sample" className={label}>✨ Try a sample app</label>
        <select id="sample" defaultValue="" onChange={(e) => pick(e.target.value)} disabled={!samples.length} className={`${field} cursor-pointer disabled:cursor-wait disabled:opacity-60`}>
          <option value="" disabled>{samples.length ? 'Choose a test app (each hides 1 bug)…' : 'Loading samples (server waking up)…'}</option>
          {samples.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="url" className={label}>App URL</label>
        <input id="url" type="url" required placeholder="https://your-app.example.com" value={url} onChange={(e) => setUrl(e.target.value)} className={field} />
      </div>
      <div>
        <label htmlFor="prompt" className={label}>Original prompt the app was built from</label>
        <textarea id="prompt" required minLength={20} rows={4} placeholder="Build a todo app where users can add, complete and delete tasks…"
          value={prompt} onChange={(e) => setPrompt(e.target.value)} className={`${field} resize-y leading-relaxed`} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="submit" disabled={busy}
          className="shimmer rounded-full bg-gradient-to-r from-lavender-700 via-[#8a4fd8] to-[#d9437f] px-5 py-3 whitespace-nowrap font-display text-base font-semibold text-white shadow-lg shadow-lavender-500/30 transition hover:shadow-xl hover:shadow-lavender-500/40 active:scale-[0.98] disabled:cursor-wait disabled:opacity-60">
          {busy ? '🔍 Hunting…' : '🐞 Hunt for bugs'}
        </button>
        <button type="button" onClick={onExample} disabled={busy}
          className="shimmer rounded-full bg-white/80 px-5 py-3 whitespace-nowrap font-display text-base font-semibold text-lavender-700 ring-1 ring-lavender-200 transition hover:bg-white active:scale-[0.98] disabled:opacity-60">
          View example report
        </button>
      </div>
      <p className="text-xs leading-relaxed text-slate-500">Uses fake test data only. Limits: 5 scans per hour per visitor, 25 per day in total. The first scan may wait ~60 s while the free server wakes up.</p>
    </form>
  );
}
