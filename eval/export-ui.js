// Copies eval results (small summary, no screenshots) into the frontend bundle, so the
// eval section works even when the backend is asleep. Run: npm run eval:export
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => (fs.existsSync(path.join(dir, f)) ? JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) : null);
const notes = read('notes.json') || {};
const slim = (r, n) => r && { summary: r.summary, rows: r.rows.map(({ app, bug, caught, caughtBy, seconds }) => ({ app, bug, caught: Boolean(caught), caughtBy, seconds })), ...(n || {}) };
const out = { v1: slim(read('results-v1.json'), notes.v1), v2: slim(read('results-v2.json'), notes.v2) };
const target = path.join(dir, '..', 'frontend', 'src', 'data', 'eval-results.json');
fs.writeFileSync(target, JSON.stringify(out, null, 2));
console.log(`Wrote ${target} (v1: ${out.v1 ? 'yes' : 'no'}, v2: ${out.v2 ? 'yes' : 'no'})`);
