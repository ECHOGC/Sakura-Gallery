'use strict';

const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { cancelled } = require('./session');

const MEDIA_TYPES = [
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif',
  'video/mp4', 'video/webm', 'video/quicktime'
];
const BLOCK = 768 * 1024; // divisible by 3 so each block begins at a Base64 quartet

function invalid(status) {
  throw Object.assign(new Error('Invalid media'), { status });
}

// Match the declared media type against a bounded sample of actual bytes. We
// do not use URLs, filenames, or untrusted metadata to select a response type.
async function inspect(prefix, tail, encodedSize, maxBytes, allowedTypes) {
  const match = /^data:([a-z]+\/[a-z0-9+.-]+);base64,/.exec(prefix);
  if (!match || !allowedTypes.includes(match[1])) invalid(415);
  const offset = match[0].length;
  const payloadSize = encodedSize - offset;
  if (payloadSize < 16 || payloadSize % 4 !== 0 ||
      Buffer.from(tail, 'base64').toString('base64') !== tail) invalid(400);
  const bytes = payloadSize / 4 * 3 - (tail.endsWith('==') ? 2 : tail.endsWith('=') ? 1 : 0);
  if (bytes > maxBytes) invalid(413);

  const sample = Buffer.from(prefix.slice(offset, offset + 6144), 'base64');
  const { fileTypeFromBuffer } = await import('file-type');
  const detected = await fileTypeFromBuffer(sample).catch(() => null);
  if (detected?.mime !== match[1]) invalid(415);
  return { type: match[1], bytes, offset };
}

async function validateDataUrl(url, maxBytes, allowedTypes = MEDIA_TYPES) {
  if (typeof url !== 'string') invalid(400);
  if (url.length > 4 * Math.ceil(maxBytes / 3) + 64) invalid(413);
  const { type, bytes, offset } = await inspect(url.slice(0, 8192), url.slice(-4), url.length,
    maxBytes, allowedTypes);
  if (/[^A-Za-z0-9+/]/.test(url.slice(offset, -4))) invalid(400);
  return { type, bytes };
}

function byteRange(header, size) {
  if (!header) return { start: 0, end: size - 1 };
  const parts = /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!parts || (!parts[1] && !parts[2])) return null;
  const start = parts[1] ? Number(parts[1]) : Math.max(0, size - Number(parts[2]));
  const end = parts[1] && parts[2] ? Math.min(size - 1, Number(parts[2])) : size - 1;
  return start <= end ? { start, end } : null;
}

// Existing installations use LONGTEXT data URLs. Slice only the Base64
// quartets the client needs. Backpressure bounds memory even for older videos.
async function* readBlocks(db, id, row, offset, { start, end }, signal) {
  for (let pos = start - start % 3; pos <= end; pos += BLOCK) {
    signal?.throwIfAborted();
    const count = Math.min(BLOCK, end - pos + 1);
    const firstChar = offset + pos / 3 * 4 + 1; // MySQL SUBSTRING is one-based
    const [[part]] = await db.execute(
      'SELECT SUBSTRING(CAST(url AS BINARY), ?, ?) AS chunk FROM photos ' +
      'WHERE id = ? AND timestamp = ? AND OCTET_LENGTH(url) = ?',
      [firstChar, Math.ceil(count / 3) * 4, id, row.timestamp, row.encodedSize]
    );
    signal?.throwIfAborted();
    if (!part) throw new Error('Media changed while streaming');
    const decoded = Buffer.from(part.chunk.toString(), 'base64');
    if (decoded.length < count) throw new Error('Invalid stored media');
    yield decoded.subarray(Math.max(0, start - pos), count);
  }
}

async function sendMedia(db, req, res) {
  const { id } = req.params;
  const [[row]] = await db.execute(
    'SELECT LEFT(url, 8192) AS prefix, RIGHT(url, 4) AS tail, ' +
    'OCTET_LENGTH(url) AS encodedSize, timestamp FROM photos WHERE id = ?', [id]
  );
  if (cancelled(res)) return;
  if (!row) invalid(404);
  const { bytes, type, offset } = await inspect(row.prefix, row.tail, Number(row.encodedSize),
    Infinity, MEDIA_TYPES);
  if (cancelled(res)) return;
  res.set('Accept-Ranges', 'bytes');
  const range = req.get('If-Range') ? undefined : req.get('Range');
  const part = byteRange(range, bytes);
  if (!part) return res.status(416).set('Content-Range', 'bytes */' + bytes).end();
  if (range) {
    res.status(206).set('Content-Range', 'bytes ' + part.start + '-' + part.end + '/' + bytes);
  }
  res.set('Content-Type', type);
  res.set('Content-Length', String(part.end - part.start + 1));
  if (req.method === 'HEAD') return res.end();
  // Abort the stream on revocation, including a slow response waiting for a
  // socket to drain. A pending SQL read may finish but no next block is read.
  const signal = res.locals.sessionSignal;
  const chunks = readBlocks(db, id, row, offset, part, signal);
  await pipeline(Readable.from(chunks, { highWaterMark: 1 }), res, { signal });
}

module.exports = { validateDataUrl, sendMedia, byteRange };
