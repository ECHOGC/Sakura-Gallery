'use strict';

const express = require('express');
const { createHash } = require('node:crypto');
const { validateDataUrl, sendMedia } = require('./media');
const { cancelled } = require('./session');
const { createPreviews, supported } = require('./previews');

// Deliberately omit LONGTEXT url from all metadata queries.
const COLUMNS = 'id, x, y, z, rotZ, width, height, analysis, analyzing, timestamp';
const ID = /^[A-Za-z0-9_-]{1,50}$/;

function check(ok) {
  if (!ok) throw Object.assign(new Error('Invalid photo'), { status: 400 });
}

// A content revision needs no schema migration. Include the creation timestamp
// so that an edit cannot apply to a new upload that reuses an old identifier.
function revision(row) {
  const fields = [row.id, Number(row.timestamp), row.analysis ?? null, Boolean(row.analyzing)];
  return createHash('sha256').update(JSON.stringify(fields)).digest('base64url');
}

function stale(req, row) {
  const match = req.get('If-Match');
  return match !== undefined && match !== '"' + revision(row) + '"';
}

function conflict(res) {
  return res.status(412).json({ error: '照片已在其他窗口变更，请刷新后再试' });
}

function metadata(row) {
  return {
    ...row,
    revision: revision(row),
    url: '/api/photos/' + encodeURIComponent(row.id) + '/media',
    previews: supported,
    timestamp: Number(row.timestamp),
    analyzing: Boolean(row.analyzing)
  };
}

// Both clients set deletedAt to Date.now() and clear it on restore. Legacy
// plain descriptions and malformed JSON must never authorize a hard delete.
function inTrash(analysis) {
  try {
    const stamp = JSON.parse(analysis)?.deletedAt;
    return Number.isSafeInteger(stamp) && stamp > 0 && stamp <= 8640000000000000;
  } catch {
    return false;
  }
}

function checkMetadata(body) {
  check(body && typeof body === 'object' && !Array.isArray(body));
  if (body.analysis != null) {
    check(typeof body.analysis === 'string' && Buffer.byteLength(body.analysis) <= 65535);
  }
  if (body.analyzing !== undefined) check([true, false, 0, 1].includes(body.analyzing));
}

function photo(body) {
  checkMetadata(body);
  const { id, x = 0, y = 0, z = 0, rotZ = 0, width = 0, height = 0,
    analysis = null, analyzing = false, timestamp = Date.now() } = body;
  check(typeof id === 'string' && ID.test(id));
  check([x, y, z, rotZ, width, height].every(n => Number.isFinite(n) && Math.abs(n) <= 1e9));
  check(width >= 0 && height >= 0);
  check(Number.isSafeInteger(timestamp) && timestamp >= 0 && timestamp <= 8640000000000000);
  return { id, x, y, z, rotZ, width, height, analysis, analyzing: Number(analyzing), timestamp };
}

function photoRoutes(app, db, maxUploadBytes) {
  const router = express.Router();
  const previews = createPreviews(db);
  let uploads = 0;

  router.param('id', (req, res, next, id) => {
    check(ID.test(id));
    next();
  });

  router.get('/', async (req, res) => {
    const [rows] = await db.execute('SELECT ' + COLUMNS + ' FROM photos ORDER BY timestamp DESC, id DESC');
    if (cancelled(res)) return;
    res.json(rows.map(metadata));
  });

  router.get('/:id/media', (req, res) => sendMedia(db, req, res));
  if (supported) router.get('/:id/preview', previews.serve);

  router.get('/:id', async (req, res) => {
    const [[row]] = await db.execute('SELECT ' + COLUMNS + ' FROM photos WHERE id = ?', [req.params.id]);
    if (cancelled(res)) return;
    if (!row || row.id !== req.params.id) return res.status(404).json({ error: '找不到照片' });
    res.set('ETag', '"' + revision(row) + '"').json(metadata(row));
  });

  function reserveUpload(req, res, next) {
    if (uploads >= 2) return res.status(429).set('Retry-After', '3').json({ error: '上传繁忙，请稍后重试' });
    uploads++;
    res.once('close', () => { uploads--; });
    next();
  }

  const upload = express.json({ limit: 4 * Math.ceil(maxUploadBytes / 3) + 96 * 1024, inflate: false });
  router.post('/', reserveUpload, upload, async (req, res) => {
    const row = photo(req.body);
    await validateDataUrl(req.body.url, maxUploadBytes);
    if (cancelled(res)) return;
    await db.execute(
      'INSERT INTO photos (' + COLUMNS + ', url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [row.id, row.x, row.y, row.z, row.rotZ, row.width, row.height,
        row.analysis, row.analyzing, row.timestamp, req.body.url]
    );
    previews.invalidate(row.id);
    if (!cancelled(res)) res.status(201).json(metadata(row));
  });

  router.put('/:id', express.json({ limit: '96kb', inflate: false }), async (req, res) => {
    if (cancelled(res)) return;
    checkMetadata(req.body);
    const { analysis, analyzing } = req.body;
    check(analysis !== undefined || analyzing !== undefined);
    const { id } = req.params;
    const [[row]] = await db.execute('SELECT id, analysis, timestamp, analyzing FROM photos WHERE id = ?', [id]);
    if (cancelled(res)) return;
    if (!row || row.id !== id) return res.status(404).json({ error: '找不到照片' });
    if (stale(req, row)) return conflict(res);
    // Compare bytes (including NULL) atomically, not case-insensitive text.
    const [result] = await db.execute(
      'UPDATE photos SET analysis = IF(?, ?, analysis), analyzing = IF(?, ?, analyzing) WHERE id = ?' +
      ' AND timestamp = ? AND CAST(analysis AS BINARY) <=> CAST(? AS BINARY) AND analyzing <=> ?',
      [analysis !== undefined, analysis ?? null, analyzing !== undefined, Number(analyzing ?? false),
        id, row.timestamp, row.analysis, row.analyzing]
    );
    if (cancelled(res)) return;
    if (!result.affectedRows) return conflict(res);
    const next = revision({ ...row, ...req.body, id, timestamp: row.timestamp });
    res.set('ETag', '"' + next + '"').json({ success: true, revision: next });
  });

  router.delete('/:id', async (req, res) => {
    const { id } = req.params;
    const [[row]] = await db.execute('SELECT id, analysis, timestamp, analyzing FROM photos WHERE id = ?', [id]);
    if (cancelled(res)) return;
    if (!row || row.id !== id) return res.status(404).json({ error: '找不到照片' });
    if (stale(req, row)) return conflict(res);
    if (!inTrash(row.analysis)) return res.status(409).json({ error: '仅可彻底删除回收站中的文件，请刷新' });

    // A different device may have restored or edited the photo since the
    // read. Compare exact bytes even under a case-insensitive MySQL collation.
    const [result] = await db.execute(
      'DELETE FROM photos WHERE id = ? AND timestamp = ? AND CAST(analysis AS BINARY) = CAST(? AS BINARY) AND analyzing <=> ?',
      [id, row.timestamp, row.analysis, row.analyzing]
    );
    if (!result.affectedRows) return res.status(409).json({ error: '照片已变更，请刷新' });
    previews.invalidate(id);
    if (!cancelled(res)) res.json({ success: true });
  });
  app.use('/api/photos', router);
}

module.exports = { photoRoutes };
