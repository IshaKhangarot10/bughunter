import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import evalData from '../data/eval-results.json';

// Counts from 0 to `to` once, with an ease-out curve. Instant when the user prefers reduced motion.
function useCountUp(to, ms = 1200) {
  const still = useReducedMotion();
  const [v, setV] = useState(still ? to : 0);
  useEffect(() => {
    if (still) { setV(to); return undefined; }
    let raf; const t0 = performance.now();
    const tick = (t) => { const p = Math.min(1, (t - t0) / ms); setV(to * (1 - (1 - p) ** 3)); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms, still]);
  return v;
}

function Stat({ value, suffix = '', label, tone, decimals = 0 }) {
  const n = useCountUp(value);
  return (
    <div className={`rounded-2xl p-4 text-center ring-1 ring-white/80 ${tone}`}>
      <p className="font-display text-3xl font-bold tabular-nums">{n.toFixed(decimals)}<span className="text-lg font-semibold opacity-70">{suffix}</span></p>
      <p className="mt-0.5 text-xs font-semibold uppercase tracking-wider opacity-80">{label}</p>
    </div>
  );
}

export default function EvalResults() {
  const v1 = evalData.v1?.summary;
  const v2 = evalData.v2?.summary;
  if (!v1) return null;
  return (
    <section className="glass lift rounded-3xl p-6 sm:p-7">
      <h2 className="font-display text-xl font-semibold text-ink">📊 How well does it work?</h2>
      <p className="mt-1 mb-4 text-sm text-slate-600">10 small apps, each with exactly one planted bug in a hidden answer key. Real numbers from the <b>first blind run (v1)</b>, nothing tuned.</p>
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <Stat value={v1.caught} suffix={`/${v1.appsScored}`} label="Caught" tone="bg-mint-100 text-mint-800" />
        <Stat value={v1.falseAlarms} label="False alarms" tone="bg-coral-100 text-coral-800" />
        <Stat value={Math.round(v1.avgSeconds)} suffix="s" label="Avg / app" tone="bg-lavender-100 text-lavender-700" />
      </div>
      {v2 && (
        <p className="mt-3 rounded-2xl bg-white/60 p-3 text-sm text-slate-700">
          <b>v2 (after fixes, same 10 apps, so optimistic):</b> {v2.caught}/{v2.appsScored} caught · {v2.falseAlarms} false alarms · {Math.round(v2.avgSeconds)} s/app
        </p>
      )}
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-semibold text-lavender-700 hover:text-lavender-500">See all 10 apps & why v1 missed</summary>
        <ul className="mt-3 space-y-1.5">
          {evalData.v1.rows.map((r) => (
            <li key={r.app} className="flex gap-2 text-slate-700"><span aria-hidden="true">{r.caught ? '✅' : '❌'}</span><span><b className="text-ink">{r.app}</b>: {r.bug}</span></li>
          ))}
        </ul>
        {evalData.v1.missedWhy && <p className="mt-3 text-slate-600"><b className="text-ink">Why v1 missed:</b> {evalData.v1.missedWhy}</p>}
      </details>
    </section>
  );
}
