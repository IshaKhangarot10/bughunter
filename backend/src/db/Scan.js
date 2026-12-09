// One document per scan. Steps live inside results (a scan is always read as a whole).
// Screenshots are small JPEGs stored as base64 strings (Render's disk is wiped on redeploy).
import mongoose from 'mongoose';

const stepSchema = new mongoose.Schema({
  n: Number, action: String, target: mongoose.Schema.Types.Mixed, text: String, reason: String, expectation: String,
  verdict: String, evidence: String, observed: String, ok: Boolean, model: String, screenshot: String,
}, { _id: false });

const resultSchema = new mongoose.Schema({
  id: String, title: String, verify: String, verdict: { type: String, enum: ['PASS', 'FAIL', 'COULD_NOT_TEST'] },
  evidence: String, stopReason: String, durationMs: Number, screenshot: String, steps: [stepSchema],
}, { _id: false });

const scanSchema = new mongoose.Schema({
  url: { type: String, required: true },
  prompt: { type: String, required: true },
  status: { type: String, enum: ['queued', 'running', 'done', 'error'], default: 'queued', index: true },
  ipHash: String,
  requirements: [{ _id: false, id: String, title: String, verify: String }],
  results: [resultSchema],
  ruleFindings: [{ _id: false, rule: String, detail: String, severity: String, where: String, count: Number }],
  durationMs: Number,
  llm: mongoose.Schema.Types.Mixed,
  error: String,
}, { timestamps: true });

export const Scan = mongoose.model('Scan', scanSchema);
