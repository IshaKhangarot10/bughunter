// Express server: API + SSE + the static test apps.
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { connectDb } from './db/connect.js';
import { router } from './api/routes.js';
import { testAppsMiddleware } from './testAppsServer.js';

const app = express();
app.set('trust proxy', 1); // Render sits behind one proxy: needed for the real client IP (rate limiting)
app.use(cors({ origin: config.corsOrigins.length ? config.corsOrigins : true }));
app.use(express.json({ limit: '50kb' }));
app.use('/test-apps', testAppsMiddleware());
app.use('/api', router);
app.get('/', (req, res) => res.send('BugHunter API is running. See /api/health'));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'server_error', message: 'Something went wrong.' }); });

await connectDb();
app.listen(config.port, () => console.log(`BugHunter API on http://localhost:${config.port}`));
