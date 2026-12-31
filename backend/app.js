'use strict';

const path = require('node:path');
const express = require('express');
const { sessionRoutes } = require('./session');
const { photoRoutes } = require('./photos');
const ai = require('./ai');

const POLICY = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "connect-src 'self'", "img-src 'self' data: blob: https://tile.openstreetmap.org",
  "media-src 'self' blob:", "font-src 'self' data:", "worker-src 'self' blob:",
  "object-src 'none'", "frame-src 'none'", "frame-ancestors 'none'", "form-action 'self'", "base-uri 'none'"
].join('; ');

function headers(req, res, next) {
  res.set({
    'Content-Security-Policy': POLICY,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
  });
  next();
}

function sameOrigin(secureCookie) {
  return (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    const origin = req.get('Origin');
    const site = req.get('Sec-Fetch-Site');
    const protocol = req.secure || secureCookie ? 'https://' : 'http://';
    if ((site && site !== 'same-origin' && site !== 'none') ||
        (origin && origin !== protocol + req.headers.host)) {
      return res.status(403).json({ error: '只接受同源请求' });
    }
    next();
  };
}

function requireJson(req, res, next) {
  if (['POST', 'PUT', 'PATCH'].includes(req.method) && !req.is('application/json')) {
    return res.status(415).json({ error: '需要 JSON 请求' });
  }
  next();
}

function createApp({ db, config, registerAI = ai, clock = Date.now,
  dist = path.resolve(__dirname, '../frontend/dist') }) {
  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  app.use(headers);
  app.use('/api', sameOrigin(config.secureCookie));
  app.get('/api/health', async (req, res) => {
    try {
      await db.execute('SELECT 1 FROM photos LIMIT 0');
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  app.post('/api/session', requireJson);
  sessionRoutes(app, config, Boolean(registerAI.enabled?.()), clock);
  app.use('/api', requireJson);
  photoRoutes(app, db, config.maxUploadBytes);
  registerAI(app);
  app.use('/api', (req, res) => res.status(404).json({ error: '接口不存在' }));
  app.use(express.static(dist, { dotfiles: 'ignore', redirect: false }));
  app.use((req, res) => res.status(404).end());

  // A database error, a parser failure or an upstream failure can contain private data.
  app.use((error, req, res, next) => {
    if (res.destroyed) return;
    if (res.headersSent) return res.destroy();
    const errors = {
      400: '请求参数有误', 404: '找不到照片', 409: '照片编号已存在',
      413: '文件或数据超过大小限制', 415: '不支持此格式'
    };
    const code = error.code === 'ER_DUP_ENTRY' ? 409 : error.status;
    if (Object.hasOwn(errors, code)) return res.status(Number(code)).json({ error: errors[code] });
    res.status(500).json({ error: '服务暂不可用' });
  });
  return app;
}

module.exports = { createApp };
