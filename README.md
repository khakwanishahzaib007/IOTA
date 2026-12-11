# IOTA — lectures, notes & past papers for FASTians

A web app where verified FAST-NUCES students find and share **lectures, notes and past papers** for every course in their degree.

1. **Verify you're a FASTian:** sign in with your university email (`…@nu.edu.pk`, any campus subdomain such as `l215123@lhr.nu.edu.pk`). A 6-digit one-time code is emailed to you.
2. **Pick your department:** Computing, Electrical Engineering or Management Sciences.
3. **Pick your stream:** e.g. BS Computer Science, Software Engineering, Data Science, Artificial Intelligence, Cyber Security.
4. **Pick your courses:** from your stream's semester-by-semester roadmap (tick a whole semester at once), plus any elective from other streams.
5. **Study:** each course has tabs for past papers (filter by quiz/sessional/mid/final and year), notes, lectures and other material. Anyone can upload files (PDF, Office, images, ZIP) or links (Drive, YouTube); uploads appear once an admin approves them.

> Built by students, for students. Not an official FAST-NUCES service.

## Run it locally

Requires **Node.js 22.13+** (uses the built-in `node:sqlite`, so there is no database server to install).

```bash
npm install
cp .env.example .env      # optional; see below
npm start                 # http://localhost:3000
```

Without SMTP settings, OTP codes are **printed in the server console**. Set `DEV_SHOW_OTP=true` to also show the code on the login screen while developing.

To make yourself an admin, put your email in `ADMIN_EMAILS` and sign in again. Admins see an **Admin** tab where they can approve or reject uploads, view stats, and add courses.

Run the tests with `npm test`.

## Sending real OTP emails

Set the `SMTP_*` variables in `.env`. Any SMTP provider works:

| Provider | Settings |
| --- | --- |
| Gmail | `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=you@gmail.com`, `SMTP_PASS=` an [App Password](https://myaccount.google.com/apppasswords) |
| Brevo / Mailgun / SendGrid / Resend | Use the SMTP host, port, user and key from their dashboard |

Note: Gmail caps daily sending; for many users, use a transactional provider with a verified domain so codes don't land in spam.

## Deploying

**Netlify (what iota-fast.netlify.app runs on):** `netlify.toml` serves `public/` from the CDN and runs the Express app on Netlify Server for `/api/*` (`netlify/server/index.mjs`). Data lives in Netlify Database (Postgres), with the schema and catalog in `netlify/database/migrations/`, applied on each deploy. Uploads go to Netlify Blobs. Set `NODE_ENV=production`, `TRUST_PROXY=true`, `OTP_SECRET`, `ADMIN_EMAILS` and the `SMTP_*` / `MAIL_FROM` variables on the site, then redeploy. After editing `server/seed-data.js`, run `npm run db:catalog` to add a new catalog migration. Never edit a migration that has already been deployed. `npm run test:pg` runs the tests against Postgres.

**Elsewhere (Docker):**

The repo includes a `Dockerfile`, so any host that builds Docker images and offers a persistent volume works (Railway, Render, Fly.io, a VPS).

**Railway (step by step):**
1. Sign in at railway.com with GitHub → **New Project → Deploy from GitHub repo** → pick this repo (and the branch).
2. On the service: **Attach volume** with mount path `/data` (holds the database and uploads).
3. **Variables:** `NODE_ENV=production`, `TRUST_PROXY=true`, `OTP_SECRET` (a long random string), `ADMIN_EMAILS`, and the `SMTP_*` / `MAIL_FROM` settings. Railway sets `PORT` itself.
4. **Settings → Networking → Generate Domain**, then set `APP_URL` to that address.

The app refuses to start in production without `OTP_SECRET` and `SMTP_HOST`. Serve it over HTTPS (Railway does this for you; session cookies are `Secure` in production). Back up the volume.

## Editing the course catalog

Departments, streams and the per-semester course roadmap live in [`server/seed-data.js`](server/seed-data.js). They are modelled on FAST programmes, but codes and semester placement vary by campus and batch, so adjust them to the official roadmap. Changes apply on the next start (existing entries update, new ones are added). Admins can also add courses from the Admin page.

## How it works

```
server/
  index.js          entry point
  app.js            Express app, security headers, CSRF guard, error handler
  config.js         env configuration
  db.js             SQLite schema + idempotent catalog seeding
  seed-data.js      departments / streams / courses
  mailer.js         OTP emails (nodemailer), console fallback in dev
  routes/auth.js    OTP request/verify, sessions, logout
  routes/catalog.js departments, streams, courses, profile, my courses
  routes/resources.js uploads, downloads, deletion, admin moderation
public/             single-page app (vanilla JS modules, no build step)
test/               API tests (node:test)
```

**Security:**

- **Email check:** only the allowed domain and its subdomains are accepted.
- **OTP codes:** 6 digits, stored only as salted hashes, valid for 10 minutes and single-use. Each code allows 5 wrong attempts, then a new one is needed. Requests are limited to one per minute, 5 per hour per email, and per IP.
- **Sessions:** random tokens, stored hashed, in an `HttpOnly` `SameSite=Lax` cookie.
- **CSRF:** every state-changing request must carry a custom header.
- **Uploads:** only allowlisted file extensions are accepted, the server sets the content type itself, and files get a random name on disk. Downloads are sign-in only and served with `nosniff` (plus a sandbox CSP for everything except PDFs).
- **Content-Security-Policy:** strict policy on the app itself, with no inline scripts.
