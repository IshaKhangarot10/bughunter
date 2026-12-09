const STYLES = {
  PASS: 'bg-mint-100 text-mint-800 ring-mint-200',
  FAIL: 'bg-coral-100 text-coral-800 ring-coral-200',
  COULD_NOT_TEST: 'bg-slate-100 text-slate-600 ring-slate-200',
  RUNNING: 'bg-lavender-100 text-lavender-700 ring-lavender-200 animate-pulse',
  PENDING: 'bg-white/70 text-slate-400 ring-slate-200',
  high: 'bg-coral-500 text-white ring-coral-500',
  medium: 'bg-peach-200 text-peach-700 ring-peach-200',
  low: 'bg-slate-200 text-slate-600 ring-slate-200',
};
const LABELS = { PASS: '✓ Pass', FAIL: '✕ Fail', COULD_NOT_TEST: '? Could not test', RUNNING: '● Testing…', PENDING: '○ Waiting', high: 'High', medium: 'Medium', low: 'Low' };

export default function Badge({ value }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset ${STYLES[value] || STYLES.PENDING}`}>
      {LABELS[value] || value}
    </span>
  );
}
