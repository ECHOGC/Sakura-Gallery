'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { mkdtemp, writeFile, unlink, rmdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createApp } = require('../app');
const { readConfig } = require('../config');
const { validateDataUrl, byteRange } = require('../media');

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const password = randomBytes(18).toString('hex');
const env = { APP_PASSWORD: password, MAX_UPLOAD_MB: '1' };
const record = { id: 'p-1', url: png, timestamp: 100, analysis: '{"text":"fixture"}', analyzing: true };

// A small in-memory double for the statements used by the repository. Never
// loads a .env file, creates a real connection, or queries a live database.
function memoryDB() {
  const rows = new Map();
  const calls = [];
  return { rows, calls, async execute(sql, args = []) {
    calls.push({ sql, args });
    assert.equal(sql.split('?').length - 1, args.length);
    if (sql.startsWith('SELECT 1 ')) return [[]];
    if (sql.startsWith('INSERT INTO')) {
      const fields = sql.split('(')[1].split(')')[0].split(', ');
      const row = Object.fromEntries(fields.map((k, i) => [k, args[i]]));
      if (rows.has(row.id)) throw Object.assign(new Error('fixture'), { code: 'ER_DUP_ENTRY' });
      rows.set(row.id, row);
      return [{ affectedRows: 1 }];
    }
    if (sql.startsWith('SELECT id,')) {
      assert.doesNotMatch(sql, /url|\*/i);
      const matching = args.length ? [rows.get(args[0])].filter(Boolean) : [...rows.values()];
      return [matching.map(({ url, ...rest }) => rest)];
    }
    if (sql.startsWith('SELECT LEFT(')) {
      const row = rows.get(args[0]);
      if (!row) return [[]];
      const { url, timestamp } = row;
      return [[{ prefix: url.slice(0, 8192), tail: url.slice(-4), encodedSize: url.length, timestamp }]];
    }
    if (sql.startsWith('SELECT IF(OCTET_LENGTH(')) {
      const [maximum, id] = args;
      const row = rows.get(id);
      return [row ? [{ id, source: row.url.length <= maximum ? row.url : null }] : []];
    }
    if (sql.startsWith('SELECT SUBSTRING(')) {
      const [first, length, id, stamp, size] = args;
      const row = rows.get(id);
      assert.equal(row.timestamp, stamp);
      assert.equal(row.url.length, size);
      return [[{ chunk: Buffer.from(row.url.slice(first - 1, first - 1 + length)) }]];
    }
    if (sql.startsWith('UPDATE ')) {
      assert.match(sql, /timestamp = \? AND CAST\(analysis AS BINARY\) <=> CAST\(\? AS BINARY\) AND analyzing <=> \?/);
      const [meta, value, flag, state, id, stamp, original, previous] = args;
      const row = rows.get(id);
      if (!row || row.timestamp !== stamp || row.analysis !== original || row.analyzing !== previous) {
        return [{ affectedRows: 0 }];
      }
      if (meta) row.analysis = value;
      if (flag) row.analyzing = state;
      return [{ affectedRows: 1 }];
    }
    if (sql.startsWith('DELETE ')) {
      assert.match(sql, /timestamp = \? AND CAST\(analysis AS BINARY\) = CAST\(\? AS BINARY\)/);
      const [id, timestamp, analysis, analyzing] = args;
      const row = rows.get(id);
      const same = row && row.timestamp === timestamp && row.analysis === analysis && row.analyzing === analyzing;
      return [{ affectedRows: same && rows.delete(id) ? 1 : 0 }];
    }
    assert.fail('Unexpected statement');
  } };
}

const mockAI = app => app.post('/api/ai/describe', (req, res) => res.json({ text: 'fixture' }));
mockAI.enabled = () => true;

async function fixture(t, { secure = false, db = memoryDB(), dist, registerAI = mockAI } = {}) {
  let time = 0;
  const app = createApp({ db, registerAI, dist, clock: () => time,
    config: readConfig({ ...env, COOKIE_SECURE: String(secure) }) });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const call = (route, method = 'GET', data, headers = {}) => fetch(base + '/api' + route, {
    method,
    headers: { ...(cookie && { Cookie: cookie }), ...(data && { 'Content-Type': 'application/json' }), ...headers },
    body: data && JSON.stringify(data)
  });
  const login = async () => {
    const response = await call('/session', 'POST', { password });
    assert.equal(response.status, 200);
    const value = response.headers.get('Set-Cookie');
    cookie = value.split(';')[0];
    return value;
  };
  return { db, call, login, base, advance: ms => { time += ms; } };
}

test('configuration fails closed without a strong operator password', () => {
  for (const APP_PASSWORD of [undefined, '', 'short', '            ']) {
    assert.throws(() => readConfig({ APP_PASSWORD }), /APP_PASSWORD/);
  }
  assert.throws(() => readConfig({ ...env, MAX_UPLOAD_MB: '41' }), /MAX_UPLOAD_MB/);
  assert.throws(() => readConfig({ ...env, COOKIE_SECURE: 'typo' }), /COOKIE_SECURE/);
  assert.equal(readConfig(env).host, '127.0.0.1');
  assert.equal(readConfig(env).database.user, 'sakura_app');
});

test('session guards every media, metadata and AI route before parsing bodies', async t => {
  const { call, login, db, advance } = await fixture(t);
  const guest = await call('/session');
  assert.deepEqual(await guest.json(), { authenticated: false, aiEnabled: false, maxUploadBytes: 1048576 });
  assert.match(guest.headers.get('cache-control'), /no-store/);
  for (const [route, method] of [['/photos', 'GET'], ['/photos', 'POST'], ['/photos/one', 'GET'],
    ['/photos/one', 'PUT'], ['/photos/one', 'DELETE'], ['/photos/one/media', 'HEAD'],
    ['/photos/one/media', 'GET'], ['/photos/one/preview', 'GET'], ['/ai/describe', 'POST']]) {
    assert.equal((await call(route, method)).status, 401);
  }
  assert.equal(db.calls.length, 0);
  const cookie = await login();
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.equal((await (await call('/session')).json()).aiEnabled, true);
  assert.equal((await call('/ai/describe', 'POST', {})).status, 200);
  await call('/session', 'DELETE');
  assert.equal((await call('/photos')).status, 401);
  await login();
  advance(8 * 60 * 60 * 1000);
  assert.equal((await call('/photos')).status, 401);
});

test('session rotation withholds pending metadata but preserves other devices', { timeout: 5000 }, async t => {
  const { call, login, db } = await fixture(t);
  await login();
  const other = await call('/session', 'POST', { password }, { Cookie: '' });
  const device = other.headers.get('Set-Cookie').split(';')[0];
  const waiting = Promise.withResolvers();
  const rows = Promise.withResolvers();
  db.execute = () => { waiting.resolve(); return rows.promise; };
  const before = call('/photos');
  await waiting.promise;
  await login();
  rows.resolve([[{ id: record.id, analysis: record.analysis }]]);
  const response = await before;
  assert.equal(response.status, 401);
  assert.doesNotMatch(await response.text(), /fixture/);
  assert.equal((await call('/photos')).status, 200);
  await call('/session', 'DELETE');
  assert.equal((await call('/photos', 'GET', null, { Cookie: device })).status, 200);
});

test('logout interrupts an existing media transfer without fetching further blocks', { timeout: 5000 }, async t => {
  const { call, login, db } = await fixture(t);
  await login();
  // A stored legacy file large enough for three database reads.
  const bytes = Buffer.concat([Buffer.from(png.split(',')[1], 'base64'), Buffer.alloc(1600000)]);
  db.rows.set(record.id, { ...record, url: 'data:image/png;base64,' + bytes.toString('base64') });
  const waiting = Promise.withResolvers();
  const release = Promise.withResolvers();
  const execute = db.execute;
  let reads = 0;
  db.execute = async (sql, args) => {
    if (sql.startsWith('SELECT SUBSTRING(') && ++reads === 2) {
      waiting.resolve();
      await release.promise;
    }
    return execute(sql, args);
  };
  const response = await call('/photos/p-1/media');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const interrupted = assert.rejects(response.arrayBuffer());
  await waiting.promise;
  try {
    assert.equal((await call('/session', 'DELETE')).status, 200);
  } finally {
    release.resolve();
  }
  await interrupted;
  assert.equal(reads, 2);
});

test('expiry cancels the in-flight provider request without returning a caption', { timeout: 5000 }, async t => {
  const started = Promise.withResolvers();
  const registerAI = app => require('../ai')(app, {
    env: { AI_ENABLED: 'true', AI_BASE_URL: 'https://example.invalid/v1', AI_MODEL: 'fixture', AI_API_KEY: 'fixture' },
    request: (url, { signal }) => new Promise((resolve, reject) => {
      started.resolve(signal);
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    })
  });
  const { call, login, advance } = await fixture(t, { registerAI });
  await login();
  const pending = call('/ai/describe', 'POST', { image: png });
  const signal = await started.promise;
  assert.equal(signal.aborted, false);
  advance(8 * 60 * 60 * 1000);
  assert.equal((await (await call('/session')).json()).authenticated, false);
  assert.equal(signal.aborted, true);
  const response = await pending;
  assert.equal(response.status, 401);
  assert.doesNotMatch(await response.text(), /fixture|abort/i);
});

test('secure cookies, origin checks, throttling and recovery', async t => {
  const { call, login, advance, base } = await fixture(t, { secure: true });
  const badOrigin = await call('/session', 'POST', { password }, { Origin: 'https://invalid.example' });
  assert.equal(badOrigin.status, 403);
  assert.equal(badOrigin.headers.get('Access-Control-Allow-Origin'), null);
  for (let i = 0; i < 5; i++) {
    const res = await call('/session', 'POST', { password: 'incorrect' }, { 'X-Forwarded-For': '192.0.2.' + i });
    assert.equal(res.status, 401);
  }
  const blocked = await call('/session', 'POST', { password });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('Retry-After'), '600');
  advance(600000);
  const cookie = await login();
  assert.match(cookie, /^__Host-/);
  assert.match(cookie, /; Secure/);
  assert.equal((await call('/photos', 'GET', null, { 'Sec-Fetch-Site': 'same-site' })).status, 403);
  assert.equal((await call('/photos', 'GET', null, { Origin: base.replace('http:', 'https:') })).status, 200);
});

test('CRUD returns metadata and never sends an entire Base64 payload in JSON', async t => {
  const { call, login, db } = await fixture(t);
  await login();
  const post = await call('/photos', 'POST', record);
  assert.equal(post.status, 201);
  const created = await post.json();
  assert.equal(created.url, '/api/photos/p-1/media');
  assert.equal(created.analyzing, true);
  assert.equal((await call('/photos', 'POST', record)).status, 409);
  assert.deepEqual(await (await call('/photos')).json(), [created]);
  const text = JSON.stringify({ text: "Alice's photo" });
  assert.equal((await call('/photos/p-1', 'PUT', { analysis: text })).status, 200);
  assert.equal((await call('/photos/p-1', 'PUT', { analyzing: false })).status, 200);
  const photo = await (await call('/photos/p-1')).json();
  assert.equal(photo.analysis, text);
  assert.equal(photo.analyzing, false);
  assert.ok(db.calls.every(({ sql }) => !sql.includes('Alice') && !sql.includes('p-1') && !sql.includes(png)));
  assert.equal((await call('/photos/p-1', 'DELETE')).status, 409);
  const trash = { analysis: JSON.stringify({ text, deletedAt: Date.now() }) };
  assert.equal((await call('/photos/p-1', 'PUT', trash)).status, 200);
  assert.equal((await call('/photos/p-1', 'DELETE')).status, 200);
  for (const path of ['/photos/p-1', '/photos/p-1/media']) assert.equal((await call(path)).status, 404);
  assert.equal((await call('/photos/p-1', 'DELETE')).status, 404);
});

test('previews are oriented, stripped of EXIF, size limited and invalidated after delete', async t => {
  const sharp = require('sharp');
  const source = await sharp({ create: { width: 720, height: 480, channels: 3, background: '#553388' } })
    .withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const { call, login, db } = await fixture(t);
  await login();
  const post = await call('/photos', 'POST', { ...record, url: 'data:image/jpeg;base64,' + source.toString('base64') });
  assert.equal((await post.json()).previews, true);
  const path = '/photos/' + record.id + '/preview';
  const result = await call(path);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('content-type'), 'image/webp');
  assert.match(result.headers.get('cache-control'), /private, no-store/);
  const bytes = Buffer.from(await result.arrayBuffer());
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.width, 256);
  assert.equal(metadata.height, 384);
  assert.equal(metadata.exif, undefined);
  const reads = db.calls.length;
  assert.deepEqual(Buffer.from(await (await call(path)).arrayBuffer()), bytes);
  assert.equal(db.calls.length, reads);
  assert.equal((await call(path + '?size=999')).status, 400);
  const large = await sharp(Buffer.from(await (await call(path + '?size=1280')).arrayBuffer())).metadata();
  assert.equal(large.height, 720);
  assert.deepEqual(Buffer.from(await (await call('/photos/p-1/media')).arrayBuffer()), source);
  await call('/session', 'DELETE');
  assert.equal((await call(path)).status, 401);
  await login();
  const renewed = db.calls.length;
  assert.equal((await call(path)).status, 200);
  assert.equal(db.calls.length, renewed + 1);
  await call('/photos/p-1', 'PUT', { analysis: JSON.stringify({ deletedAt: 100 }) });
  await call('/photos/p-1', 'DELETE');
  assert.equal((await call(path)).status, 404);
});

test('preview work is coalesced and a revoked session never receives the pending result', { timeout: 6000 }, async t => {
  const { call, login, db } = await fixture(t);
  await login();
  const arrived = Promise.withResolvers(), read = Promise.withResolvers();
  const path = '/photos/' + record.id + '/preview';
  let calls = 0;
  db.execute = () => { calls++; arrived.resolve(); return read.promise; };
  const views = [call(path), call(path)];
  await arrived.promise;
  await call('/session', 'DELETE');
  read.resolve([[{ id: record.id, source: png }]]);
  for (const req of views) assert.equal((await req).status, 401);
  assert.equal(calls, 1);
});

test('revision checks keep stale edits and deletes from overwriting another tab', async t => {
  const { call, login, db } = await fixture(t);
  await login();
  const path = '/photos/' + record.id;
  const old = await (await call('/photos', 'POST', { ...record, analysis: null })).json();
  assert.match(old.revision, /^[\w-]{43}$/);
  const match = { 'If-Match': '"' + old.revision + '"' };
  const change = { analysis: JSON.stringify({ isPrivate: true, deletedAt: 100 }) };
  const saved = await call(path, 'PUT', change, match);
  assert.equal(saved.status, 200);
  const current = await saved.json();
  assert.notEqual(current.revision, old.revision);
  assert.equal((await call(path)).headers.get('ETag'), '"' + current.revision + '"');
  assert.equal((await call(path, 'PUT', { analysis: 'stale' }, match)).status, 412);
  assert.equal((await call(path, 'DELETE', null, match)).status, 412);
  assert.equal((await call(path, 'PUT', change, { 'If-Match': '*' })).status, 412);
  assert.equal(db.rows.get(record.id).analysis, change.analysis);
  const execute = db.execute;
  db.execute = (sql, args) => {
    if (sql.startsWith('UPDATE ')) db.rows.get(record.id).analysis = 'newer version';
    return execute(sql, args);
  };
  assert.equal((await call(path, 'PUT', change, { 'If-Match': '"' + current.revision + '"' })).status, 412);
  assert.equal(db.rows.get(record.id).analysis, 'newer version');
});

test('permanent delete rejects invalid trash markers and concurrent restores', async t => {
  const { call, login, db } = await fixture(t);
  await login();
  assert.equal((await call('/photos', 'POST', record)).status, 201);
  const path = '/photos/' + record.id;
  const row = db.rows.get(record.id);
  for (const value of [null, 'legacy text', '{', 'null', '{}', ...[null, false, true, 0, -1, 1.5, '123']
    .map(deletedAt => JSON.stringify({ deletedAt }))]) {
    row.analysis = value;
    assert.equal((await call(path, 'DELETE')).status, 409);
  }
  assert.equal(db.calls.some(c => c.sql.startsWith('DELETE ')), false);
  row.analysis = JSON.stringify({ deletedAt: Date.now(), isPrivate: true });
  const restored = JSON.stringify({ deletedAt: null, isPrivate: true });
  const execute = db.execute;
  db.execute = (sql, args) => {
    if (sql.startsWith('DELETE ')) row.analysis = restored;
    return execute(sql, args);
  };
  assert.equal((await call(path, 'DELETE')).status, 409);
  assert.equal((await (await call(path)).json()).analysis, restored);
  assert.equal((await call(path + '/media')).status, 200);
});

test('validates MIME, canonical Base64, JSON, metadata and upload limits before writing', async t => {
  const { call, login, db, base } = await fixture(t);
  await login();
  assert.deepEqual(await validateDataUrl(png, 68), { bytes: 68, type: 'image/png' });
  for (const url of ['https://example.invalid/media', 'data:image/svg+xml;base64,PHN2Zy8+',
    png.replace('image/png', 'video/mp4'), png + '#', png.replace('AAA', 'A A')]) {
    const response = await call('/photos', 'POST', { ...record, url });
    assert.ok([400, 415].includes(response.status));
  }
  for (const bad of [{ id: 'a/b' }, { analyzing: 'yes' }, { x: [] }, { width: -1 },
    { timestamp: 0.5 }, { analysis: '花'.repeat(22000) }]) {
    assert.equal((await call('/photos', 'POST', { ...record, ...bad })).status, 400);
  }
  assert.equal((await call('/photos', 'POST', { ...record, url: png + 'A'.repeat(1450000) })).status, 413);
  assert.equal((await call('/photos', 'POST', { ...record, url: 'A'.repeat(1600000) })).status, 413);
  assert.equal((await call('/photos', 'POST', record, { 'Content-Encoding': 'gzip' })).status, 415);
  const badJson = await fetch(base + '/api/session', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"privateText":'
  });
  assert.equal(badJson.status, 400);
  assert.doesNotMatch(await badJson.text(), /privateText|SyntaxError/);
  assert.equal(db.calls.length, 0);
});

test('media streams aligned, unaligned and suffix byte ranges with correct headers', async t => {
  const { call, login, db } = await fixture(t);
  await login();
  const bytes = Buffer.alloc(800001, 0x33);
  bytes.writeUInt32BE(24, 0);
  bytes.write('ftypisom', 4);
  bytes.write('isomiso2', 16);
  bytes.writeUInt32BE(bytes.length - 24, 24);
  bytes.write('mdat', 28);
  bytes.write('last', bytes.length - 4);
  const url = 'data:video/mp4;base64,' + bytes.toString('base64');
  assert.equal((await call('/photos', 'POST', { ...record, url })).status, 201);
  const path = '/photos/p-1/media';
  const head = await call(path, 'HEAD');
  assert.equal(head.headers.get('Content-Length'), String(bytes.length));
  assert.equal(head.headers.get('Accept-Ranges'), 'bytes');
  assert.equal(head.headers.get('Content-Type'), 'video/mp4');
  assert.equal(head.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(db.calls.filter(c => c.sql.startsWith('SELECT SUBSTRING')).length, 0);
  for (const [range, start, end] of [['0-0', 0, 0], ['1-11', 1, 11], ['-4', 799997, 800000],
    ['799990-', 799990, 800000], ['1-799999', 1, 799999], ['799998-999999', 799998, 800000]]) {
    const response = await call(path, 'GET', null, { Range: 'bytes=' + range });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('Content-Range'), 'bytes ' + start + '-' + end + '/' + bytes.length);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes.subarray(start, end + 1));
  }
  const all = await call(path);
  assert.equal(all.status, 200);
  assert.deepEqual(Buffer.from(await all.arrayBuffer()), bytes);
  const bad = await call(path, 'GET', null, { Range: 'bytes=800001-' });
  assert.equal(bad.status, 416);
  assert.equal(bad.headers.get('Content-Range'), 'bytes */800001');
  for (const value of ['bytes=10-1', 'bytes=-0', 'bytes=0-1,4-8']) assert.equal(byteRange(value, 15), null);
  db.rows.get(record.id).url = 'https://example.invalid/a.png';
  assert.equal((await call(path)).status, 415);
});

test('health, static assets, security headers and private errors', async t => {
  const dist = await mkdtemp(join(tmpdir(), 'sakura-test-'));
  const index = join(dist, 'index.html');
  await writeFile(index, '<h1>Offline fixture</h1>');
  t.after(async () => { await unlink(index); await rmdir(dist); });
  const { call, login, db, base } = await fixture(t, { dist });
  const html = await fetch(base);
  assert.match(await html.text(), /Offline fixture/);
  assert.match(html.headers.get('Content-Security-Policy'), /script-src 'self';/);
  assert.equal(html.headers.get('X-Powered-By'), null);
  assert.equal((await fetch(base + '/.env')).status, 404);
  assert.equal((await call('/health')).status, 200);
  await login();
  db.execute = async () => { throw new Error('SQL secret from fixture'); };
  assert.equal((await call('/health')).status, 503);
  const response = await call('/photos');
  assert.equal(response.status, 500);
  assert.doesNotMatch(await response.text(), /SQL|secret|fixture/);
});
