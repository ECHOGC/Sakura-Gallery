'use strict';

const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');
const express = require('express');

const LIFETIME = 8 * 60 * 60 * 1000;
const WINDOW = 10 * 60 * 1000;
const MAX_FAILURES = 5;
const MAX_SESSIONS = 128;

function digest(value) {
  return createHash('sha256').update(value).digest();
}

function sessionRoutes(app, { password, secureCookie, maxUploadBytes }, aiEnabled, now) {
  const expected = digest(password);
  const sessions = new Map();
  const failures = new Map();
  const name = secureCookie ? '__Host-sakura_session' : 'sakura_session';
  const cookie = { httpOnly: true, secure: secureCookie, sameSite: 'strict', path: '/' };
  const cookiePattern = new RegExp('(?:^|; *)' + name + '=([a-f0-9]{64})(?:;|$)');

  function token(req) {
    return cookiePattern.exec(req.headers.cookie || '')?.[1];
  }

  // Cancellation is scoped to one browser session. Other logged-in devices
  // keep playing media even when this browser signs out or rotates its cookie.
  function revoke(id) {
    const entry = sessions.get(id);
    if (!entry) return;
    sessions.delete(id);
    clearTimeout(entry.timer);
    entry.controller.abort();
  }

  function current(req) {
    const id = token(req);
    const entry = sessions.get(id);
    if (!entry) return null;
    if (entry.expiry > now()) return entry;
    revoke(id);
    return null;
  }

  function status(res, authenticated) {
    res.json({ authenticated, aiEnabled: authenticated && aiEnabled, maxUploadBytes });
  }

  app.get('/api/session', (req, res) => status(res, Boolean(current(req))));
  app.post('/api/session', express.json({ limit: '8kb', inflate: false }), (req, res) => {
    const time = now();
    // Do not trust client-supplied forwarding headers. Cache entries also have a hard cap.
    const key = req.socket.remoteAddress || 'local';
    for (const [ip, entry] of failures) if (entry.until <= time) failures.delete(ip);
    const entry = failures.get(key) || { count: 0, until: time + WINDOW };
    if (entry.count >= MAX_FAILURES || (!failures.has(key) && failures.size >= 2048)) {
      res.set('Retry-After', String(Math.ceil((entry.until - time) / 1000)));
      return res.status(429).json({ error: '尝试次数过多，请稍后再试' });
    }

    const secret = req.body?.password;
    if (typeof secret !== 'string' || !timingSafeEqual(digest(secret), expected)) {
      entry.count++;
      failures.set(key, entry);
      return res.status(401).json({ error: '密码不正确' });
    }

    failures.delete(key);
    revoke(token(req));
    for (const [id, session] of sessions) if (session.expiry <= time) revoke(id);
    if (sessions.size >= MAX_SESSIONS) revoke(sessions.keys().next().value);
    const id = randomBytes(32).toString('hex');
    sessions.set(id, {
      expiry: time + LIFETIME,
      controller: new AbortController(),
      timer: setTimeout(() => revoke(id), LIFETIME).unref()
    });
    res.cookie(name, id, { ...cookie, maxAge: LIFETIME });
    status(res, true);
  });

  app.delete('/api/session', (req, res) => {
    revoke(token(req));
    res.clearCookie(name, cookie);
    status(res, false);
  });

  app.use('/api', (req, res, next) => {
    const entry = current(req);
    if (!entry) return res.status(401).json({ error: '请先登录' });
    res.locals.sessionSignal = entry.controller.signal;
    next();
  });
}

// Check again after asynchronous work and before sending sensitive responses
// or contacting an optional third-party service.
function cancelled(res) {
  if (res.destroyed) return true;
  if (!res.locals.sessionSignal?.aborted) return false;
  if (res.headersSent) res.destroy();
  else res.status(401).json({ error: '请先登录' });
  return true;
}

module.exports = { sessionRoutes, cancelled };
