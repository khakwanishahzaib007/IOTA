import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { createMailer } from './mailer.js';
import { createApp } from './app.js';

const config = loadConfig();
if (config.production && !config.otpSecret) {
  console.error('OTP_SECRET must be set in production.');
  process.exit(1);
}

fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
fs.mkdirSync(config.uploadDir, { recursive: true });

const db = openDb(config.dbFile);
const mailer = createMailer(config);
const app = createApp({ db, config, mailer });

app.listen(config.port, () => {
  console.log(`${config.appName} running at ${config.appUrl}`);
  console.log(`Accepting emails from: ${config.allowedDomains.join(', ')}`);
  if (!mailer.configured) console.log('SMTP not configured: OTP codes are printed to this console.');
});
