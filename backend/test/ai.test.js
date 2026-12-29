'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const express = require('express');
const register = require('../ai');
const env = {
  AI_ENABLED: 'true', AI_BASE_URL: 'https://example.invalid/v1/',
  AI_MODEL: 'fixture', AI_API_KEY: 'test-value'
};
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function endpoint(t, options) {
  const app = express();
  register(app, options);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return async payload => fetch('http://127.0.0.1:' + server.address().port + '/api/ai/describe', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  });
}

test('offline by default, invalid operator config fails closed', async t => {
  assert.equal(register.enabled({}), false);
  for (const url of ['http://example.invalid/', 'https://user@example.invalid/', 'file:///tmp/', 'bad url']) {
    assert.equal(register.enabled({ ...env, AI_BASE_URL: url }), false);
  }
  const post = await endpoint(t, { env: {}, request: () => assert.fail() });
  assert.equal((await post({ image })).status, 503);
});

test('only preview data reaches the configured provider', async t => {
  let called = 0;
  const post = await endpoint(t, { env, request: async (url, opts) => {
    called++;
    assert.equal(url.href, 'https://example.invalid/v1/chat/completions');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.headers.Authorization, 'Bearer test-value');
    assert.equal(JSON.parse(opts.body).messages[0].content[1].image_url.url, image);
    assert.ok(!opts.body.includes('private-note'));
    return Response.json({ choices: [{ message: { content: '  春天  ' } }] });
  } });
  for (const invalid of ['https://example.invalid/', 'data:image/svg+xml;base64,AAAA', image.replace('png', 'jpeg'), image + 'A'.repeat(2800000)]) {
    assert.equal((await post({ image: invalid })).status, 400);
  }
  assert.equal(called, 0);
  const res = await post({ image, description: 'private-note', model: 'private-note' });
  assert.deepEqual(await res.json(), { text: '春天' });
  assert.equal(called, 1);
});

test('provider errors are private, excessive requests are throttled', async t => {
  const post = await endpoint(t, { env, clock: () => 0, request: async () => new Response('private-note', { status: 401 }) });
  for (let i = 0; i < 15; i++) {
    const res = await post({ image });
    assert.equal(res.status, 502);
    assert.doesNotMatch(await res.text(), /private-note|test-value/);
  }
  assert.equal((await post({ image })).status, 429);
});
