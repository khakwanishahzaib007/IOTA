import crypto from 'node:crypto';
import { Router } from 'express';
import { HttpError, rateLimit } from '../http.js';

export const SESSION_COOKIE = 'iota_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_PER_HOUR = 5;
const OTP_MAX_ATTEMPTS = 5;

const CAMPUSES = {
  lhr: 'Lahore',
  isb: 'Islamabad',
  khi: 'Karachi',
  pwr: 'Peshawar',
  cfd: 'Chiniot-Faisalabad',
  mul: 'Multan',
};

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function normalizeEmail(raw) {
  return String(raw ?? '').trim().toLowerCase();
}

export function isAllowedEmail(email, allowedDomains) {
  const m = /^[a-z0-9._%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/.exec(email);
  if (!m || email.length > 254) return false;
  const domain = m[1];
  return allowedDomains.some((d) => domain === d || domain.endsWith('.' + d));
}

function campusFor(email) {
  const sub = email.split('@')[1].split('.')[0];
  return CAMPUSES[sub] || null;
}

export function loadUser(db) {
  return async (req, _res, next) => {
    const token = req.cookies?.[SESSION_COOKIE];
    req.user = token
      ? (await db.get(`
          SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = ? AND s.expires_at > ?`, sha256(token), Date.now())) || null
      : null;
    next();
  };
}

export function authRoutes({ db, config, mailer }) {
  const r = Router();
  const otpHash = (email, code) => sha256(`${config.otpSecret}:${email}:${code}`);
  const ipLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 30 });
  const verifyLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 50 });

  const cookieOpts = {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.production,
    path: '/',
  };

  r.post('/request-otp', ipLimit, async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!isAllowedEmail(email, config.allowedDomains)) {
      throw new HttpError(400, `Use your FAST university email (…@${config.allowedDomains[0]}).`);
    }

    const now = Date.now();
    const existing = await db.get('SELECT sent_at FROM otps WHERE email = ?', email);
    if (existing && now - existing.sent_at < OTP_RESEND_COOLDOWN_MS) {
      const wait = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.sent_at)) / 1000);
      throw new HttpError(429, `Please wait ${wait}s before requesting another code.`, { retryAfter: wait });
    }
    const { n } = await db.get('SELECT COUNT(*) AS n FROM otp_log WHERE email = ? AND sent_at > ?', email, now - 60 * 60 * 1000);
    if (n >= OTP_MAX_PER_HOUR) throw new HttpError(429, 'Too many codes requested. Try again in an hour.');

    if (!mailer.configured && config.production) {
      throw new HttpError(503, "Sign-in emails aren't set up on this site yet. Please try again later.");
    }
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    try {
      await mailer.sendOtp(email, code);
    } catch (err) {
      console.error('Failed to send OTP email:', err);
      throw new HttpError(502, 'Could not send the verification email. Please try again shortly.');
    }

    await db.tx(async (t) => {
      await t.run(`
        INSERT INTO otps (email, code_hash, expires_at, attempts, sent_at) VALUES (?, ?, ?, 0, ?)
        ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at,
          attempts = 0, sent_at = excluded.sent_at`, email, otpHash(email, code), now + OTP_TTL_MS, now);
      await t.run('INSERT INTO otp_log (email, sent_at) VALUES (?, ?)', email, now);
      await t.run('DELETE FROM otp_log WHERE sent_at < ?', now - 24 * 60 * 60 * 1000);
    });

    res.json({
      ok: true,
      email,
      expiresInSeconds: OTP_TTL_MS / 1000,
      resendInSeconds: OTP_RESEND_COOLDOWN_MS / 1000,
      ...(config.devShowOtp ? { devCode: code } : {}),
    });
  });

  r.post('/verify-otp', verifyLimit, async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const code = String(req.body?.code ?? '').replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) throw new HttpError(400, 'Enter the 6-digit code from your email.');

    const row = await db.get('SELECT * FROM otps WHERE email = ?', email);
    const now = Date.now();
    if (!row || row.expires_at < now) throw new HttpError(400, 'This code has expired. Request a new one.');
    if (row.attempts >= OTP_MAX_ATTEMPTS) {
      throw new HttpError(429, 'Too many wrong attempts. Request a new code.');
    }

    const ok = crypto.timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(otpHash(email, code)));
    if (!ok) {
      await db.run('UPDATE otps SET attempts = attempts + 1 WHERE email = ?', email);
      const left = OTP_MAX_ATTEMPTS - row.attempts - 1;
      throw new HttpError(400, left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Too many wrong attempts. Request a new code.');
    }

    const token = crypto.randomBytes(32).toString('base64url');
    const isAdmin = config.adminEmails.includes(email) ? 1 : 0;
    await db.tx(async (t) => {
      await t.run('DELETE FROM otps WHERE email = ?', email);
      await t.run(`
        INSERT INTO users (email, campus, is_admin, created_at, last_login_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(email) DO UPDATE SET is_admin = excluded.is_admin, last_login_at = excluded.last_login_at`,
        email, campusFor(email), isAdmin, now, now);
      const user = await t.get('SELECT id FROM users WHERE email = ?', email);
      await t.run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
        sha256(token), user.id, now, now + SESSION_TTL_MS);
      await t.run('DELETE FROM sessions WHERE expires_at < ?', now);
    });

    res.cookie(SESSION_COOKIE, token, { ...cookieOpts, maxAge: SESSION_TTL_MS });
    res.json({ ok: true });
  });

  r.post('/logout', async (req, res) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) await db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
    res.clearCookie(SESSION_COOKIE, cookieOpts);
    res.json({ ok: true });
  });

  return r;
}
