import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import Badge from './Badge.jsx';

function CopyButton({ text }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="relative shrink-0 rounded-full bg-ink px-3.5 py-1.5 font-sans text-xs font-semibold text-white transition hover:bg-lavender-700"
      onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={done ? 'done' : 'copy'} className="inline-block"
          initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: [1.25, 1], opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ duration: 0.25 }}>
          {done ? '✓ Copied!' : 'Copy'}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

export default function BugCards({ bugs, finished }) {
  if (!finished) return null;
  return (
    <section className="glass lift rounded-3xl p-6">
      <h2 className="mb-4 font-display text-xl font-semibold text-ink">🐞 Bugs found <span className="text-sm font-normal text-slate-500">({bugs.length})</span></h2>
      {!bugs.length && <p className="rounded-2xl bg-mint-100 p-4 text-sm font-medium text-mint-800">No failing requirements or technical problems found. 🎉</p>}
      <div className="space-y-4">
        {bugs.map((b, i) => (
          <motion.article key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}
            className={`rounded-2xl border-l-4 bg-white/65 p-4 ring-1 ring-white/80 sm:p-5 ${b.severity === 'high' ? 'border-coral-500' : b.severity === 'medium' ? 'border-peach-200' : 'border-slate-300'}`}>
            <header className="mb-2 flex flex-wrap items-center gap-2">
              <Badge value={b.severity} />
              <span className="rounded-full bg-lavender-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-lavender-700">{b.kind === 'rule' ? 'technical check' : 'requirement'}</span>
              <h3 className="w-full font-display text-lg font-semibold text-ink sm:w-auto">{b.title}</h3>
            </header>
            <p className="mb-3 break-words text-sm text-slate-700">{b.detail}</p>
            {b.steps?.length > 0 && (
              <details className="mb-3 text-sm">
                <summary className="cursor-pointer font-semibold text-lavender-700 hover:text-lavender-500">Steps to reproduce</summary>
                <ol className="ml-5 mt-2 list-decimal space-y-0.5 text-slate-600">{b.steps.map((s, j) => <li key={j}>{s}</li>)}</ol>
              </details>
            )}
            <div className="rounded-2xl border border-lavender-200 bg-lavender-100/60 p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-display text-xs font-semibold uppercase tracking-wider text-lavender-700">Fix prompt for your AI app builder</span>
                <CopyButton text={b.fixPrompt} />
              </div>
              <p className="font-mono text-[12.5px] leading-relaxed break-words text-ink">{b.fixPrompt}</p>
            </div>
          </motion.article>
        ))}
      </div>
    </section>
  );
}
