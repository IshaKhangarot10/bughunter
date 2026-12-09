// Saves one completed scan from MongoDB as frontend/public/example-report.json
// (the "View example report" button; works even if the backend is down).
//   npm run export-example            -> latest finished scan
//   npm run export-example -- <scanId>
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { BACKEND_ROOT } from '../config.js';
import { connectDb } from '../db/connect.js';
import { Scan } from '../db/Scan.js';

await connectDb();
const id = process.argv[2];
const doc = id ? await Scan.findById(id, { ipHash: 0 }).lean() : await Scan.findOne({ status: 'done' }, { ipHash: 0 }).sort({ createdAt: -1 }).lean();
if (!doc) { console.error('No finished scan found.'); process.exit(1); }
const target = path.join(BACKEND_ROOT, '..', 'frontend', 'public', 'example-report.json');
fs.writeFileSync(target, JSON.stringify(doc));
console.log(`Saved scan ${doc._id} (${doc.url}, ${doc.results.length} requirements) -> ${target} (${Math.round(fs.statSync(target).size / 1024)} KB)`);
await mongoose.disconnect();
