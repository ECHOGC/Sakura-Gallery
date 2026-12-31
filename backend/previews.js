'use strict';

const { validateDataUrl } = require('./media');
const { cancelled } = require('./session');

const IMAGE = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const INPUT_LIMIT = 40 * 1024 * 1024;
const MAX_ENCODED = 4 * Math.ceil(INPUT_LIMIT / 3) + 64;
const OUTPUT_LIMIT = 2 * 1024 * 1024;

function failure(status) {
  return Object.assign(new Error('Preview unavailable'), { status });
}

function loadCodec() {
  try {
    const sharp = require('sharp');
    sharp.cache(false);
    sharp.concurrency(1);
    return sharp;
  } catch {
    // The original-only API remains usable on systems without a native build.
    return null;
  }
}

const codec = loadCodec();
const supported = Boolean(codec);

async function render(db, id, size, check) {
  // Read one bounded record, never a client-supplied URL or file path.
  const [[row]] = await db.execute(
    'SELECT IF(OCTET_LENGTH(url) <= ?, url, NULL) AS source, id FROM photos WHERE id = ?',
    [MAX_ENCODED, id]);
  check();
  if (!row || row.id !== id) throw failure(404);
  if (row.source == null) throw failure(413);
  if (Buffer.isBuffer(row.source)) row.source = row.source.toString('utf8');
  await validateDataUrl(row.source, INPUT_LIMIT, IMAGE);
  check();
  const bytes = Buffer.from(row.source.slice(row.source.indexOf(',') + 1), 'base64');
  row.source = null;
  try {
    // First frame only, normalized orientation, no EXIF, GPS or other metadata.
    const result = await codec(bytes, { limitInputPixels: 64000000, pages: 1, failOn: 'error' })
      .rotate().resize(size, size, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: size === 384 ? 76 : 82, effort: 2 })
      .timeout({ seconds: 5 }).toBuffer();
    if (result.length > OUTPUT_LIMIT) throw failure(413);
    return result;
  } catch (error) {
    if (error.status === 413) throw error;
    throw failure(415);
  }
}

// A shared byte budget, with entries and in-flight requests isolated per
// authenticated session. Originals never enter the cache or touch the disk.
function createPreviews(db, { maxBytes = 24 * 1024 * 1024, make = render, maxActive = 2 } = {}) {
  const cache = new Map();
  const owners = new WeakMap();
  const jobs = new Map();
  const queue = [];
  let used = 0, serial = 0, active = 0;

  function forget(key) {
    const entry = cache.get(key);
    if (!entry) return;
    used -= entry.bytes.length;
    cache.delete(key);
  }

  function invalidate(matches) {
    for (const [key, entry] of cache) if (matches(entry)) forget(key);
    for (const [key, job] of jobs) {
      if (!matches(job)) continue;
      jobs.delete(key);
      job.reject(failure(404));
    }
    for (let i = queue.length - 1; i >= 0; i--) {
      if (matches(queue[i])) queue.splice(i, 1);
    }
  }

  function ownerOf(signal) {
    if (!owners.has(signal)) {
      const owner = ++serial;
      owners.set(signal, owner);
      signal.addEventListener('abort', () => invalidate(entry => entry.owner === owner), { once: true });
    }
    return owners.get(signal);
  }

  async function run(job) {
    const { id, owner, key, size } = job;
    function check() {
      if (jobs.get(key) !== job || !job.clients) throw failure(404);
    }
    try {
      check();
      const bytes = await make(db, id, size, check);
      check();
      if (bytes.length <= maxBytes) {
        while (cache.size >= 512 || used + bytes.length > maxBytes) forget(cache.keys().next().value);
        cache.set(key, { id, owner, bytes, time: Date.now() });
        used += bytes.length;
      }
      job.resolve(bytes);
    } catch (error) {
      job.reject(error);
    } finally {
      if (jobs.get(key) === job) jobs.delete(key);
    }
  }

  function drain() {
    while (active < maxActive && queue.length) {
      const job = queue.shift();
      if (jobs.get(job.key) !== job) continue;
      active++;
      run(job).finally(() => { active--; drain(); });
    }
  }

  async function serve(req, res) {
    if (cancelled(res)) return;
    const size = req.query.size ?? '384';
    if (!['384', '1280'].includes(size)) throw failure(400);
    const id = req.params.id;
    const owner = ownerOf(res.locals.sessionSignal);
    const key = owner + '/' + id + '/' + size;
    const cached = cache.get(key);
    if (cached && Date.now() - cached.time < 300000) {
      cache.delete(key);
      cache.set(key, cached);
      return res.type('image/webp').send(cached.bytes);
    }
    forget(key);
    let job = jobs.get(key);
    if (!job) {
      if (queue.length >= 64) return res.set('Retry-After', '2').status(429).end();
      job = { ...Promise.withResolvers(), key, owner, id, size: Number(size), clients: 0 };
      jobs.set(key, job);
      queue.push(job);
    }
    job.clients++;
    const detach = () => {
      if (--job.clients || jobs.get(key) !== job) return;
      const pending = queue.indexOf(job);
      if (pending >= 0) {
        queue.splice(pending, 1);
        jobs.delete(key);
        job.reject(failure(404));
      }
    };
    res.once('close', detach);
    drain();
    try {
      const bytes = await job.promise;
      if (!cancelled(res)) res.type('image/webp').send(bytes);
    } catch (error) {
      if (!cancelled(res)) throw error;
    } finally {
      res.off('close', detach);
    }
  }

  return { serve, invalidate: id => invalidate(entry => entry.id === id) };
}

module.exports = { createPreviews, supported };
