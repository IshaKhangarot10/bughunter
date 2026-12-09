// Serves backend/test-apps/* as static files. Used by the CLI/eval now, mounted in Express in P3.
import express from 'express';
import { config } from './config.js';

export function testAppsMiddleware() {
  return express.static(config.testAppsDir, { extensions: ['html'] });
}

/** Start a throwaway local server on a random free port. Returns { baseUrl, close }. */
export function startTestAppsServer() {
  const app = express();
  app.use('/test-apps', testAppsMiddleware());
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ baseUrl: `http://127.0.0.1:${port}/test-apps`, close: () => new Promise((r) => server.close(r)) });
    });
  });
}
