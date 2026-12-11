import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const list = (v, fallback = '') =>
  (v ?? fallback).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const dataDir = path.resolve(ROOT, env.DATA_DIR || 'data');
  return {
    production,
    port: Number(env.PORT) || 3000,
    appName: env.APP_NAME || 'IOTA',
    appUrl: env.APP_URL || `http://localhost:${Number(env.PORT) || 3000}`,
    dbFile: env.DB_FILE || path.join(dataDir, 'iota.db'),
    uploadDir: env.UPLOAD_DIR || path.join(dataDir, 'uploads'),
    publicDir: path.join(ROOT, 'public'),
    // An email is accepted if its domain equals one of these or is a subdomain of one,
    // e.g. "nu.edu.pk" accepts l215123@lhr.nu.edu.pk and name@nu.edu.pk.
    allowedDomains: list(env.ALLOWED_EMAIL_DOMAINS, 'nu.edu.pk'),
    adminEmails: list(env.ADMIN_EMAILS),
    autoApprove: env.AUTO_APPROVE === 'true',
    maxUploadMb: Number(env.MAX_UPLOAD_MB) || 25,
    otpSecret: env.OTP_SECRET || (production ? '' : 'dev-only-otp-secret'),
    // Only outside production: echo the OTP in the API response for local testing.
    devShowOtp: !production && env.DEV_SHOW_OTP === 'true',
    trustProxy: env.TRUST_PROXY === 'true',
    smtp: {
      host: env.SMTP_HOST || '',
      port: Number(env.SMTP_PORT) || 587,
      user: env.SMTP_USER || '',
      // Google shows app passwords in groups of four; the spaces aren't part of it.
      pass: (env.SMTP_PASS || '').replace(/\s+/g, ''),
      from: env.MAIL_FROM || env.SMTP_USER || 'IOTA <no-reply@localhost>',
    },
  };
}
