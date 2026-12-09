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
// Express 5 calls this callback with an error if listening fails (e.g. port busy), so check it.
const server = app.listen(config.port, (err) => {
  if (err) return onListenError(err);
  console.log(`BugHunter API on http://localhost:${config.port}`);
});

function onListenError(err) {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌ Port ${config.port} is already in use (probably another BugHunter server is still running).`
      + `\n   Fix: close the other terminal running the server, or run on another port: set PORT=4001 in backend/.env`
      + `\n   Windows: find it with  netstat -ano | findstr :${config.port}   then  taskkill /PID <pid> /F\n`);
  } else {
    console.error('Server failed to start:', err);
  }
  process.exit(1);
}
server.on('error', onListenError);
