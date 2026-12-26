import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/src/index.js';
import { AnalysisDatabase } from '../server/src/services/database.js';
import { AIService } from '../server/src/services/ai.js';
import { loadConfig } from '../server/src/config.js';

function request(server: http.Server, method: string, path: string, body?: unknown) {
  return new Promise<{ status: number; json: Record<string, unknown> }>((resolve, reject) => {
    const addr = server.address();
    if (!addr || typeof addr === 'string') return reject(new Error('Invalid server address'));
    const data = body ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode ?? 0, json: JSON.parse(raw) });
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function withTestServer(
  fn: (server: http.Server) => Promise<void>,
  options?: { disableAI?: boolean },
) {
  const db = new AnalysisDatabase(':memory:');
  const baseCfg = loadConfig();
  const aiService = options?.disableAI
    ? new AIService({
        ...baseCfg,
        aiProvider: null,
        groqApiKey: undefined,
        geminiApiKey: undefined,
        openaiApiKey: undefined,
      })
    : undefined;
  const app = createApp({ database: db, aiService });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', () => resolve());
    server.once('error', reject);
  });
  try {
    await fn(server);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
}

describe('API integration', () => {
  it('returns health status without exposing secrets', async () => {
    await withTestServer(async (server) => {
      const res = await request(server, 'GET', '/api/health');
      assert.equal(res.status, 200);
      assert.equal(res.json.ok, true);
      assert.equal(res.json.version, '2.1.0');
      assert.deepEqual(res.json.database, { engine: 'sqlite', ready: true });
      assert.ok(!JSON.stringify(res.json).includes('apiKey'));
    });
  });

  it('rejects invalid GitHub URLs with 400', async () => {
    await withTestServer(async (server) => {
      const res = await request(server, 'POST', '/api/analyze', { url: 'http://127.0.0.1/secret/repo' });
      assert.equal(res.status, 400);
      assert.equal(res.json.code, 'INVALID_HOST');
    });
  });

  it('serves built SPA index.html when dist/ exists', async () => {
    await withTestServer(async (server) => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Invalid address');
      const res = await fetch(`http://127.0.0.1:${addr.port}/`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.ok(html.includes('id="root"'));
    });
  });

  it('returns 503 with clear message when AI chat is called without a server key', async () => {
    await withTestServer(
      async (server) => {
        const res = await request(server, 'POST', '/api/chat', {
          url: 'expressjs/express',
          message: 'What is the entry point?',
        });
        assert.equal(res.status, 503);
        assert.equal(res.json.code, 'AI_NOT_CONFIGURED');
      },
      { disableAI: true },
    );
  });
});
