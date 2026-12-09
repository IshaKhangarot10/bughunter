import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Badge from './Badge.jsx';

// Tiny line icons per action (inline SVG, no icon library).
const ICONS = {
  click: <path d="M9 3v4M3 9h4M5 5l2.5 2.5M12 12l7 2.5-3 1.5-1.5 3z" />,
  type: <><rect x="3" y="7" width="18" height="11" rx="2.5" /><path d="M7 11h.01M11 11h.01M15 11h.01M8 14.5h8" /></>,
  select: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M8 11l4 3 4-3" /></>,
  navigate: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" /></>,
  done: <path d="M5 21V4m0 0h11l-2 4 2 4H5" />,
};
const TONE = { click: 'bg-lavender-100 text-lavender-700', type: 'bg-peach-100 text-peach-700', select: 'bg-peach-100 text-peach-700', navigate: 'bg-mint-100 text-mint-800', done: 'bg-white text-ink' };

function ActionIcon({ action }) {
  return (
    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${TONE[action] || TONE.click}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ICONS[action] || ICONS.click}</svg>
    </span>
  );
}

export default function Timeline({ steps, busy = false }) {
  const [zoom, setZoom] = useState(null);
  if (!steps.length && !busy) return null;
  return (
    <section className="glass lift rounded-3xl p-6">
      <h2 className="mb-4 font-display text-xl font-semibold text-ink">🕵️ Agent timeline <span className="text-sm font-normal text-slate-500">({steps.length} steps)</span></h2>
      <ol className="max-h-[34rem] space-y-3 overflow-y-auto pr-1">
        <AnimatePresence initial>
          {steps.map((s, i) => (
            <motion.li key={`${s.reqId}-${s.n}-${i}`} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.35, ease: 'easeOut', delay: busy ? 0 : Math.min(i * 0.04, 0.6) }}
              className="flex gap-3 rounded-2xl bg-white/55 p-3 ring-1 ring-white/80">
              {s.screenshot
                ? <button type="button" onClick={() => setZoom(s.screenshot)} className="shrink-0 transition hover:scale-[1.03]" aria-label="Enlarge screenshot">
                    <img src={s.screenshot} alt={`Screenshot after step ${s.n}`} className="h-16 w-24 rounded-xl object-cover ring-1 ring-white shadow-sm" />
                  </button>
                : <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-xl bg-lavender-100/70 font-mono text-[11px] text-lavender-700">{s.action === 'done' ? 'verdict' : 'no image'}</div>}
              <div className="min-w-0 font-mono text-[13px] leading-relaxed">
                <p className="flex flex-wrap items-center gap-2">
                  <ActionIcon action={s.action} />
                  <span className="text-[11px] text-slate-400">{s.reqId}·{s.n}</span>
                  <span className="font-semibold break-all text-ink">{s.action === 'done' ? 'verdict' : s.action}{s.action !== 'done' && s.target != null ? ` [${s.target}]` : ''}{s.text ? ` "${s.text}"` : ''}</span>
                  {s.verdict && <Badge value={s.verdict} />}
                  {s.ok === false && <span className="text-xs text-coral-800">action failed</span>}
                </p>
                <p className="mt-1 font-sans text-sm text-slate-700">{s.reason}</p>
                {s.action !== 'done' && <p className="mt-0.5 break-words text-xs text-slate-500"><span className="font-semibold">saw:</span> {s.observed}</p>}
                {s.model && <p className="mt-0.5 text-[10px] text-slate-400">{s.model}</p>}
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
        {busy && (
          <li className="flex items-center gap-3 px-3 py-2 font-mono text-sm text-lavender-700" aria-live="polite">
            <span className="flex gap-1">
              {[0, 1, 2].map((d) => <span key={d} className="h-2 w-2 animate-thinking rounded-full bg-lavender-500" style={{ animationDelay: `${d * 0.18}s` }} />)}
            </span>
            agent thinking…
          </li>
        )}
      </ol>
      <AnimatePresence>
        {zoom && (
          <motion.div role="dialog" aria-label="Screenshot" className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setZoom(null)}>
            <motion.img src={zoom} alt="Screenshot enlarged" className="max-h-full max-w-full rounded-2xl shadow-2xl" initial={{ scale: 0.92 }} animate={{ scale: 1 }} />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
