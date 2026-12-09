import { useEffect, useRef, useState } from 'react';
import { MotionConfig, motion } from 'framer-motion';
import ScanForm from './components/ScanForm.jsx';
import Checklist from './components/Checklist.jsx';
import Timeline from './components/Timeline.jsx';
import BugCards from './components/BugCards.jsx';
import EvalResults from './components/EvalResults.jsx';
import Mascot from './components/Mascot.jsx';
import { getHealth } from './lib/api.js';
import { useScan, viewOf } from './lib/useScan.js';
import { buildBugs } from './lib/bugs.js';

// Ping the API until it answers (free Render servers sleep and take ~60 s to wake up).
function useServerUp() {
  const [up, setUp] = useState(null); // null = checking, true, false = still trying
  useEffect(() => {
    let stop = false;
    (async () => {
      for (let i = 0; i < 20 && !stop; i++) {
        try { await getHealth(AbortSignal.timeout(15_000)); if (!stop) setUp(true); return; }
        catch { if (!stop) setUp(false); await new Promise((r) => setTimeout(r, 5000)); }
      }
    })();
    return () => { stop = true; };
  }, []);
  return up;
}

// Set to the repo URL after it's created (P5).
const GITHUB_URL = 'https://github.com/';

const PHASE_TEXT = { submitting: 'Sending…', queued: 'Queued: waiting for the browser (one scan runs at a time)…', running: 'Agent is testing your app…' };

export default function App() {
  const serverUp = useServerUp();
  const { state, run, loadExample } = useScan();
  const view = viewOf(state);
  const busy = ['submitting', 'queued', 'running'].includes(state.phase);
  const finished = state.phase === 'done';
  const bugs = finished ? buildBugs(view.report) : [];
  const resultsRef = useRef(null);
  // On phones the results are below the form: scroll to them when a scan starts or the example loads.
  useEffect(() => {
    if (['queued', 'done', 'error'].includes(state.phase) && window.innerWidth < 1024) resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [state.phase]);
  const counts = Object.values(view.results).reduce((c, r) => ({ ...c, [r.verdict]: (c[r.verdict] || 0) + 1 }), {});
  // Mascot mood is purely visual, derived from the existing state.
  const mood = busy ? 'searching' : finished ? (bugs.length ? 'surprised' : 'happy') : 'idle';

  return (
    <MotionConfig reducedMotion="user">
      {/* Pastel background with slowly floating blurred blobs */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-96 w-96 animate-blob rounded-full bg-lavender-200/70 blur-3xl" />
        <div className="absolute -right-24 top-1/3 h-[28rem] w-[28rem] animate-blob rounded-full bg-peach-200/70 blur-3xl [animation-delay:-7s]" />
        <div className="absolute bottom-[-6rem] left-1/4 h-96 w-96 animate-blob rounded-full bg-mint-200/70 blur-3xl [animation-delay:-14s]" />
      </div>

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="mb-10 flex flex-col items-center gap-4 text-center sm:mb-12 sm:flex-row sm:gap-8 sm:text-left">
          <Mascot mood={mood} className="h-32 w-32 shrink-0 drop-shadow-xl sm:h-40 sm:w-40" />
          <div>
            <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-white/70 px-3 py-1 font-display text-sm font-semibold text-lavender-700 ring-1 ring-white">
              🐞 BugHunter
              <span className="h-1 w-1 rounded-full bg-lavender-500/50" />
              {serverUp === true && <span className="text-mint-800">● online</span>}
              {serverUp === false && <span className="text-peach-700">● waking up the free server (~60 s)…</span>}
              {serverUp === null && <span className="text-slate-500">● checking…</span>}
            </p>
            <h1 className="gradient-text animate-gradient font-display text-4xl leading-tight font-bold text-balance sm:text-5xl lg:text-[3.5rem]">Did the AI build what you asked for?</h1>
            <p className="mt-3 max-w-2xl text-base text-slate-600 sm:text-lg">Paste the app URL and its original prompt. A ladybug detective tests every requirement in a real browser and hands you the fix prompts.</p>
          </div>
        </header>

        {/* Mobile order: form, results, eval. Desktop: form + eval on the left, results on the right. */}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:grid-rows-[auto_1fr] lg:gap-8">
          <div className="lg:col-start-1 lg:row-start-1">
            <ScanForm busy={busy} onScan={run} onExample={loadExample} serverUp={serverUp} />
          </div>

          <div ref={resultsRef} className="scroll-mt-4 space-y-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            {state.phase === 'idle' && (
              <div className="glass rounded-3xl border-2 border-dashed border-lavender-200 p-10 text-center">
                <p className="font-display text-lg font-semibold text-ink">Results appear here live ✨</p>
                <p className="mt-1 text-sm text-slate-600">No time? Click <b>View example report</b> to see a finished scan.</p>
              </div>
            )}
            {busy && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass flex items-center gap-3 rounded-3xl p-4 text-lavender-700">
                <span className="relative flex h-3 w-3"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-lavender-500 opacity-60" /><span className="relative inline-flex h-3 w-3 rounded-full bg-lavender-500" /></span>
                <span className="font-display text-sm font-semibold">{PHASE_TEXT[state.phase]}</span>
              </motion.div>
            )}
            {state.phase === 'error' && (
              <div className="glass rounded-3xl border-l-4 border-coral-500 p-5 text-sm text-coral-800">
                <p className="font-display text-base font-semibold">{state.errorCode === 'daily_limit' ? 'Daily demo limit reached' : 'Something went wrong'}</p>
                <p className="mt-1 text-slate-700">{state.error}</p>
                {(state.errorCode === 'daily_limit' || state.errorCode === 'rate_limited') && (
                  <button type="button" onClick={loadExample} className="mt-3 rounded-full bg-white px-4 py-1.5 font-semibold text-lavender-700 ring-1 ring-lavender-200 hover:bg-lavender-100">See the example report →</button>
                )}
              </div>
            )}
            {finished && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-3xl p-5 text-sm">
                {state.isExample && <p className="mb-2 inline-block rounded-full bg-lavender-100 px-3 py-0.5 font-display text-xs font-semibold text-lavender-700">Example report: a saved real scan</p>}
                <p className="break-all text-slate-700"><b className="text-ink">App:</b> {view.url}</p>
                <div className="mt-3 flex flex-wrap gap-2 font-semibold">
                  <span className="rounded-full bg-mint-100 px-3 py-1 text-mint-800">✓ {counts.PASS || 0} passed</span>
                  <span className="rounded-full bg-coral-100 px-3 py-1 text-coral-800">✕ {counts.FAIL || 0} failed</span>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">? {counts.COULD_NOT_TEST || 0} could not test</span>
                  <span className="rounded-full bg-peach-100 px-3 py-1 text-peach-700">⚙ {view.ruleFindings.length} technical</span>
                  <span className="rounded-full bg-white/80 px-3 py-1 text-slate-600">⏱ {(view.durationMs / 1000).toFixed(0)} s</span>
                </div>
              </motion.div>
            )}
            <BugCards bugs={bugs} finished={finished} />
            <Checklist requirements={view.requirements} results={view.results} currentReq={state.currentReq} />
            <Timeline steps={view.steps} busy={busy} />
          </div>

          <div className="lg:col-start-1 lg:row-start-2">
            <EvalResults />
          </div>
        </div>

        <footer className="mt-14 text-center text-sm text-slate-500">
          Built with care by <span className="font-semibold text-ink">Isha Khangarot</span> · <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="font-semibold text-lavender-700 underline-offset-4 hover:underline">GitHub</a>
        </footer>
      </div>
    </MotionConfig>
  );
}
