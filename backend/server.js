'use strict';

const path = require('node:path');
const mysql = require('mysql2/promise');
const { readConfig } = require('./config');
const { createApp } = require('./app');

function start() {
  try {
    process.loadEnvFile(path.resolve(__dirname, '../.env'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('无法载入 .env');
  }
  const config = readConfig();
  if (!config.database.password) throw new Error('需要设置 DB_PASSWORD');
  const db = mysql.createPool(config.database);
  const app = createApp({ config, db });
  const server = app.listen(config.port, config.host, error => {
    if (error) {
      console.error('无法监听服务端口，请检查 HOST 和 PORT');
      process.exitCode = 1;
      return;
    }
    console.log('Sakura Gallery 服务已启动');
  });
  server.requestTimeout = 120000;
  server.headersTimeout = 15000;

  function stop() {
    server.close(() => db.end().catch(() => { process.exitCode = 1; }));
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (require.main === module) {
  try {
    start();
  } catch (error) {
    // Never include credentials, request bodies, SQL or driver diagnostics in logs.
    const setting = /^(APP_PASSWORD|DB_PASSWORD|COOKIE_SECURE|HOST|PORT|DB_PORT|MAX_UPLOAD_MB)\b/.exec(error.message);
    console.error('无法启动 Sakura Gallery，请检查 ' + (setting?.[1] || '.env 配置'));
    process.exitCode = 1;
  }
}
