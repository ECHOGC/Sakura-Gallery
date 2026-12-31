'use strict';

const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { createPreviews } = require('../previews');

function request(service, id, session, size = '384') {
  const res = Object.assign(new EventEmitter(), {
    locals: { sessionSignal: session.signal },
    type() { return this; },
    set() { return this; },
    status(value) { this.code = value; return this; },
    end() {},
    json() {},
    send(bytes) { this.code = 200; this.bytes = bytes; }
  });
  const done = service.serve({ params: { id }, query: { size } }, res);
  return { res, done, cancel() { res.destroyed = true; res.emit('close'); } };
}

test('thumbnail memory budget evicts least recently used and separates sizes and sessions', async () => {
  let renders = 0;
  const previews = createPreviews({}, { maxBytes: 8, make: async () => Buffer.alloc(4, ++renders) });
  const a = new AbortController(), b = new AbortController();
  for (const [id, size, session, n] of [
    ['a', '384', a, 1], ['b', '384', a, 2], ['a', '384', a, 1],
    ['c', '384', a, 3], ['a', '384', a, 1], ['b', '384', a, 4],
    ['b', '1280', a, 5], ['b', '1280', b, 6]
  ]) {
    const { res, done } = request(previews, id, session, size);
    await done;
    assert.equal(res.bytes[0], n);
  }
  a.abort();
  const other = request(previews, 'b', b, '1280');
  await other.done;
  assert.equal(other.res.bytes[0], 6);
  previews.invalidate('b');
  await request(previews, 'b', b, '1280').done;
  assert.equal(renders, 7);
});

test('busy queue is bounded and cancelled jobs do not read or occupy pending slots', async () => {
  const gate = Promise.withResolvers();
  const calls = [];
  const service = createPreviews({}, { maxActive: 1, make: async (_, id) => {
    calls.push(id);
    await gate.promise;
    return Buffer.of(1);
  } });
  const session = new AbortController();
  const running = request(service, 'running', session);
  const duplicates = request(service, 'running', session);
  const pending = Array.from({ length: 64 }, (_, i) => request(service, String(i), session));
  const busy = request(service, 'overflow', session);
  await busy.done;
  assert.equal(busy.res.code, 429);
  running.cancel();
  pending.forEach(r => r.cancel());
  const last = request(service, 'last', session);
  gate.resolve();
  await Promise.all([running, duplicates, ...pending, last].map(r => r.done));
  assert.deepEqual(calls, ['running', 'last']);
  assert.equal(running.res.code, undefined);
  assert.equal(duplicates.res.code, 200);
  assert.equal(last.res.code, 200);
});
