import Badge from './Badge.jsx';

export default function Checklist({ requirements, results, currentReq }) {
  if (!requirements.length) return null;
  return (
    <section className="glass lift rounded-3xl p-6">
      <h2 className="mb-4 font-display text-xl font-semibold text-ink">📋 Requirements checklist</h2>
      <ul className="space-y-3">
        {requirements.map((r) => {
          const res = results[r.id];
          const status = res?.verdict || (currentReq === r.id ? 'RUNNING' : 'PENDING');
          return (
            <li key={r.id} className="rounded-2xl bg-white/55 p-4 ring-1 ring-white/80">
              <div className="flex flex-wrap items-center gap-2">
                <Badge value={status} />
                <p className="font-semibold text-ink">{r.id}. {r.title}</p>
              </div>
              <p className="mt-1.5 text-sm text-slate-600">{r.verify}</p>
              {res?.evidence && <p className="mt-2 text-sm text-slate-700"><span className="font-semibold text-ink">Evidence:</span> {res.evidence}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
