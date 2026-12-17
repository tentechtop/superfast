const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createServer } = require('node:http');
const { once } = require('node:events');
const {
  getRuntimeStatus,
  normalizeEndpoint,
} = require('../.build/shared/node-client/src/index.js');

test('rejects credentials, remote plaintext, paths and malformed endpoints before fetching', () => {
  for (const address of [
    'http://example.org',
    'https://user:password@example.org',
    'https://example.org/rpc',
    'https://example.org?token=x',
    'file:///tmp/node',
    'not-a-url',
  ]) {
    assert.throws(() => normalizeEndpoint(address), { code: 'INVALID_ENDPOINT' });
  }
  assert.equal(normalizeEndpoint(' http://127.0.0.1:19100/ '), 'http://127.0.0.1:19100');
  assert.equal(normalizeEndpoint('https://node.example.org'), 'https://node.example.org');
});

async function endpoint(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test('times out and supports explicit cancellation against a slow real HTTP server', async (t) => {
  const origin = await endpoint(t, () => {});
  await assert.rejects(getRuntimeStatus(origin, { timeoutMs: 30 }), { code: 'TIMEOUT' });
  const controller = new AbortController();
  const pending = getRuntimeStatus(origin, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { code: 'CANCELLED' });
});

test('rejects malformed JSON, unknown versions, oversized data, HTTP errors and redirects', async (t) => {
  for (const behavior of ['malformed', 'version', 'oversized', 'error', 'redirect']) {
    const origin = await endpoint(t, (req, res) => {
      if (behavior === 'error') {
        res.writeHead(503);
        res.end();
        return;
      }
      if (behavior === 'redirect') {
        res.writeHead(302, { Location: '/redirected' });
        res.end();
        return;
      }
      res.setHeader('Content-Type', 'application/json');
      res.end(
        behavior === 'malformed'
          ? '{'
          : behavior === 'oversized'
            ? ' '.repeat(65537)
            : '{"apiVersion":"unknown"}',
      );
    });
    await assert.rejects(getRuntimeStatus(origin), {
      code:
        behavior === 'error'
          ? 'HTTP_ERROR'
          : behavior === 'redirect'
            ? 'UNAVAILABLE'
            : 'INVALID_RESPONSE',
    });
  }
});
