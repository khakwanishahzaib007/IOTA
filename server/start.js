import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.js';
import { openPostgres, openSqlite } from './db.js';
import { blobStorage, diskStorage } from './storage.js';
import { createMailer } from './mailer.js';
import { createApp } from './app.js';

// Netlify: Postgres (Netlify Database) + Netlify Blobs, static files served by the CDN.
// Anywhere else: SQLite + a folder on disk, static files served by Express.
export async function start({ netlify = false } = {}) {
  const config = loadConfig();
  if (config.production && !config.otpSecret) throw new Error('OTP_SECRET must be set in production.');

  let db, storage;
  if (netlify) {
    const { getConnectionString } = await import('@netlify/database');
    db = await openPostgres(getConnectionString());
    storage = await blobStorage('uploads');
  } else {
    fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
    db = await openSqlite(config.dbFile);
    storage = await diskStorage(config.uploadDir);
  }

  const mailer = createMailer(config);
  const app = createApp({ db, config, mailer, storage, serveStatic: !netlify });
  const port = Number(process.env.PORT) || config.port;
  app.listen(port, () => {
    console.log(`${config.appName} running on port ${port} (${db.kind})`);
    console.log(`Accepting emails from: ${config.allowedDomains.join(', ')}`);
    if (!mailer.configured) console.log('SMTP not configured: OTP codes are printed to this console.');
  });
  return app;
}
