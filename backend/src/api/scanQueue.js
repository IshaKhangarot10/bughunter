// Runs scans ONE AT A TIME (a free server has ~512 MB RAM: one Chromium at a time) and
// fans out live events to SSE listeners. Events are kept in memory so a late listener gets a replay.
import { runScan } from '../scan/runScan.js';
import { Scan } from '../db/Scan.js';
import { isAllowedUrl } from './urlGuard.js';

const live = new Map(); // scanId -> { events: [], listeners: Set<fn>, finished }
const queue = [];
let running = false;

const b64 = (buf) => (buf ? `data:image/jpeg;base64,${Buffer.from(buf).toString('base64')}` : undefined);
const serializeStep = (s) => { const { sig, ...rest } = s; return { ...rest, screenshot: b64(s.screenshot) }; };
const serializeResult = (r) => ({ ...r, screenshot: b64(r.screenshot), steps: (r.steps || []).map(serializeStep) });

function emit(id, evt) {
  const entry = live.get(id);
  if (!entry) return;
  entry.events.push(evt);
  for (const fn of entry.listeners) fn(evt);
}

export function subscribe(id, fn) {
  const entry = live.get(id);
  if (!entry) return null;
  for (const e of entry.events) fn(e);         // replay what already happened
  if (entry.finished) return () => {};
  entry.listeners.add(fn);
  return () => entry.listeners.delete(fn);
}

export function enqueue(scanDoc) {
  const id = String(scanDoc._id);
  live.set(id, { events: [], listeners: new Set(), finished: false });
  queue.push(scanDoc);
  emit(id, { type: 'queued', position: queue.length - (running ? 0 : 1) });
  pump();
}

async function pump() {
  if (running || !queue.length) return;
  running = true;
  const doc = queue.shift();
  const id = String(doc._id);
  try {
    await Scan.updateOne({ _id: id }, { status: 'running' });
    emit(id, { type: 'started' });
    const report = await runScan({
      url: doc.url, prompt: doc.prompt, isAllowedUrl,
      onEvent: (e) => {
        if (e.type === 'done') return; // sent after saving
        if (e.type === 'step') emit(id, { ...e, step: serializeStep(e.step) });
        else if (e.type === 'requirement_done') emit(id, { ...e, result: serializeResult(e.result) });
        else emit(id, e);
      },
    });
    await Scan.updateOne({ _id: id }, {
      status: report.status, requirements: report.requirements, results: report.results.map(serializeResult),
      ruleFindings: report.ruleFindings, durationMs: report.durationMs, llm: report.llm, error: report.error,
    });
    emit(id, { type: 'done', status: report.status, error: report.error });
  } catch (err) {
    console.error('scan failed', id, err);
    await Scan.updateOne({ _id: id }, { status: 'error', error: err.message }).catch(() => {});
    emit(id, { type: 'done', status: 'error', error: err.message });
  } finally {
    const entry = live.get(id);
    if (entry) { entry.finished = true; entry.listeners.clear(); setTimeout(() => live.delete(id), 10 * 60_000); }
    running = false;
    pump();
  }
}

export const queueInfo = () => ({ running, waiting: queue.length });
