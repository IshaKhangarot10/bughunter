// React hook that runs a scan: POST -> listen to SSE -> fetch the final report from the API.
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { getScan, startScan, streamUrl } from './api.js';

const initial = { phase: 'idle', scanId: null, url: '', prompt: '', requirements: [], results: {}, steps: [], ruleFindings: [],
  currentReq: null, error: null, errorCode: null, startedAt: null, report: null, isExample: false };

function reducer(state, a) {
  switch (a.type) {
    case 'start': return { ...initial, phase: 'submitting', url: a.url, prompt: a.prompt, startedAt: Date.now() };
    case 'created': return { ...state, phase: 'queued', scanId: a.scanId };
    case 'reset_stream': // SSE (re)connected: the server replays all events from the beginning
      return { ...state, requirements: [], results: {}, steps: [], ruleFindings: [], currentReq: null };
    case 'event': {
      const e = a.event;
      if (e.type === 'queued') return { ...state, phase: 'queued' };
      if (e.type === 'started') return { ...state, phase: 'running' };
      if (e.type === 'requirements') return { ...state, phase: 'running', requirements: e.requirements };
      if (e.type === 'rule_findings') return { ...state, ruleFindings: e.findings };
      if (e.type === 'requirement_start') return { ...state, currentReq: e.id };
      if (e.type === 'step') return { ...state, steps: [...state.steps, { ...e.step, reqId: e.reqId }] };
      if (e.type === 'requirement_done') return { ...state, results: { ...state.results, [e.result.id]: e.result } };
      return state;
    }
    case 'report': return { ...state, phase: a.report.status === 'error' ? 'error' : 'done', report: a.report, currentReq: null,
      error: a.report.status === 'error' ? a.report.error : null, isExample: Boolean(a.isExample) };
    case 'error': return { ...state, phase: 'error', error: a.message, errorCode: a.code || null };
    default: return state;
  }
}

export function useScan() {
  const [state, dispatch] = useReducer(reducer, initial);
  const esRef = useRef(null);
  const close = () => { esRef.current?.close(); esRef.current = null; };
  useEffect(() => close, []);

  const run = useCallback(async (url, prompt) => {
    close();
    dispatch({ type: 'start', url, prompt });
    let scanId;
    try {
      ({ scanId } = await startScan(url, prompt));
    } catch (err) {
      const msg = err instanceof TypeError ? 'Cannot reach the server. It may be waking up (free tier, ~60 s). Please try again in a minute.' : err.message;
      return dispatch({ type: 'error', message: msg, code: err.code });
    }
    dispatch({ type: 'created', scanId });
    const es = new EventSource(streamUrl(scanId));
    esRef.current = es;
    es.onopen = () => dispatch({ type: 'reset_stream' });
    es.onmessage = async (msg) => {
      const event = JSON.parse(msg.data);
      if (event.type !== 'done') return dispatch({ type: 'event', event });
      close();
      try { dispatch({ type: 'report', report: await getScan(scanId) }); }
      catch (err) { dispatch({ type: 'error', message: `Scan finished but the report could not be loaded: ${err.message}` }); }
    };
    // EventSource retries by itself on network errors; nothing else to do here.
  }, []);

  const loadExample = useCallback(async () => {
    close();
    try {
      const report = await fetch('/example-report.json').then((r) => r.json());
      dispatch({ type: 'start', url: report.url, prompt: report.prompt });
      dispatch({ type: 'report', report, isExample: true });
    } catch {
      dispatch({ type: 'error', message: 'Could not load the example report.' });
    }
  }, []);

  return { state, run, loadExample };
}

/** One view model for both live and finished scans. */
export function viewOf(state) {
  if (state.report) {
    const r = state.report;
    const steps = (r.results || []).flatMap((res) => (res.steps || []).map((s) => ({ ...s, reqId: res.id })));
    return { url: r.url, prompt: r.prompt, requirements: r.requirements || [], results: Object.fromEntries((r.results || []).map((x) => [x.id, x])),
      steps, ruleFindings: r.ruleFindings || [], durationMs: r.durationMs, llm: r.llm, report: r };
  }
  return { url: state.url, prompt: state.prompt, requirements: state.requirements, results: state.results, steps: state.steps,
    ruleFindings: state.ruleFindings, durationMs: state.startedAt ? Date.now() - state.startedAt : 0, report: null };
}
