// REST + SSE endpoints.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { config } from '../config.js';
import { Scan } from '../db/Scan.js';
import { assertScannableUrl } from './urlGuard.js';
import { rateLimit } from './rateLimit.js';
import { enqueue, subscribe, queueInfo } from './scanQueue.js';

export const router = express.Router();

const scanBody = z.object({
  url: z.string().trim().min(8).max(2000),
  prompt: z.string().trim().min(20, 'Prompt is too short (min 20 characters).').max(4000),
});

const perIp = rateLimit({ max: config.limits.scansPerIpPerHour, windowMs: 60 * 60_000, message: 'Limit: 5 scans per hour.' });
const startOfUtcDay = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d; };

router.get('/health', (req, res) => res.json({ ok: true, db: mongoose.connection.readyState === 1, queue: queueInfo() }));

// Sample apps for the "Try a sample app" picker (prompts only, never the answer key).
router.get('/samples', (req, res) => {
  const base = config.publicBaseUrl || `${req.protocol}://${req.get('host')}`;
  const apps = fs.readdirSync(config.testAppsDir).filter((d) => fs.existsSync(path.join(config.testAppsDir, d, 'prompt.txt')));
  res.json(apps.map((name) => ({ name, url: `${base}/test-apps/${name}/`, prompt: fs.readFileSync(path.join(config.testAppsDir, name, 'prompt.txt'), 'utf8').trim() })));
});

// Daily demo cap first (cheap DB count), then the per-IP limit.
async function dailyCap(req, res, next) {
  const today = await Scan.countDocuments({ createdAt: { $gte: startOfUtcDay() } });
  if (today >= config.limits.maxScansPerDay) {
    return res.status(429).json({ error: 'daily_limit', message: 'Daily demo limit reached, see the example report.' });
  }
  next();
}

router.post('/scan', dailyCap, perIp, async (req, res) => {
  const parsed = scanBody.safeParse(req.body || {});
  if (!parsed.success) return res.status(400).json({ error: 'invalid_input', message: parsed.error.issues[0].message });
  let url;
  try { url = await assertScannableUrl(parsed.data.url); } catch (e) { return res.status(400).json({ error: 'invalid_url', message: e.message }); }
  const ipHash = crypto.createHash('sha256').update(String(req.ip)).digest('hex').slice(0, 16); // don't store raw IPs
  const doc = await Scan.create({ url, prompt: parsed.data.prompt, ipHash });
  enqueue(doc);
  res.status(202).json({ scanId: String(doc._id), queue: queueInfo() });
});

router.get('/scan/:id/stream', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).end();
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const send = (evt) => res.write(`data: ${JSON.stringify(evt)}\n\n`);
  const unsubscribe = subscribe(req.params.id, (evt) => { send(evt); if (evt.type === 'done') res.end(); });
  if (!unsubscribe) {
    // Not live (finished long ago or server restarted): send the stored final status.
    const doc = await Scan.findById(req.params.id, { status: 1, error: 1 }).lean();
    send(doc ? { type: 'done', status: doc.status === 'queued' || doc.status === 'running' ? 'error' : doc.status, error: doc.error || (doc.status === 'done' ? undefined : 'Scan was interrupted (server restarted).') } : { type: 'done', status: 'error', error: 'Scan not found' });
    return res.end();
  }
  const ping = setInterval(() => res.write(': ping\n\n'), 15_000); // keeps proxies from closing the connection
  req.on('close', () => { clearInterval(ping); unsubscribe(); });
});

router.get('/scan/:id', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'not_found' });
  const doc = await Scan.findById(req.params.id, { ipHash: 0 }).lean();
  if (!doc) return res.status(404).json({ error: 'not_found' });
  res.json(doc);
});
