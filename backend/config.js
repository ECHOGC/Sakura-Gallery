'use strict';

function integer(value, fallback, min, max, name) {
  if (value === undefined || value === '') return fallback;
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
    throw new Error(name + ' 超出允许的范围');
  }
  return Number(value);
}

function readConfig(env = process.env) {
  if (typeof env.APP_PASSWORD !== 'string' || [...env.APP_PASSWORD.trim()].length < 12
      || Buffer.byteLength(env.APP_PASSWORD) > 1024) {
    throw new Error('APP_PASSWORD 至少需要 12 个字符，最长 1024 字节');
  }
  if (env.COOKIE_SECURE && !['true', 'false'].includes(env.COOKIE_SECURE)) {
    throw new Error('COOKIE_SECURE 只接受 true 或 false');
  }
  return {
    password: env.APP_PASSWORD,
    secureCookie: env.COOKIE_SECURE === 'true',
    maxUploadBytes: integer(env.MAX_UPLOAD_MB, 20, 1, 40, 'MAX_UPLOAD_MB') * 1024 ** 2,
    host: env.HOST || '127.0.0.1',
    port: integer(env.PORT || env.API_PORT, 3001, 1, 65535, 'PORT'),
    database: {
      host: env.DB_HOST || '127.0.0.1',
      port: integer(env.DB_PORT, 3306, 1, 65535, 'DB_PORT'),
      user: env.DB_USER || 'sakura_app',
      password: env.DB_PASSWORD,
      database: env.DB_NAME || 'nas_gallery',
      charset: 'utf8mb4',
      connectTimeout: 5000,
      waitForConnections: true,
      connectionLimit: 6,
      queueLimit: 32,
      multipleStatements: false,
      flags: '-LOCAL_FILES'
    }
  };
}

module.exports = { readConfig };
