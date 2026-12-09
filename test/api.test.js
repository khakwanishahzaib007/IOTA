import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../server/config.js';
import { openPostgres, openSqlite } from '../server/db.js';
import { diskStorage } from '../server/storage.js';
import { createApp } from '../server/app.js';

// TEST_DB=postgres runs the whole suite against a local Postgres with the Netlify migrations applied.
const BACKEND = process.env.TEST_DB === 'postgres' ? 'postgres' : 'sqlite';
const sent = new Map(); // email → last OTP
let server, base, tmp, db, pgServer;

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'iota-test-'));
  const config = loadConfig({ ADMIN_EMAILS: 'admin@nu.edu.pk, dean@isb.nu.edu.pk' });
  const mailer = { configured: true, sendOtp: async (email, code) => sent.set(email, code) };
  if (BACKEND === 'postgres') {
    const { NetlifyDB } = await import('@netlify/database-dev');
    pgServer = new NetlifyDB();
    const url = await pgServer.start();
    await pgServer.applyMigrations(path.resolve('netlify/database/migrations'));
    db = await openPostgres(url);
  } else {
    db = await openSqlite(':memory:');
  }
  const storage = await diskStorage(path.join(tmp, 'uploads'));
  const app = createApp({ db, config, mailer, storage });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  await db?.close();
  await pgServer?.stop();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function client() {
  let cookie = '';
  return async function call(method, url, body, { csrf = true } = {}) {
    const headers = {};
    if (csrf) headers['X-Requested-With'] = 'iota';
    if (cookie) headers.Cookie = cookie;
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(base + url, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : await res.text() };
  };
}

async function signIn(email) {
  const c = client();
  const r1 = await c('POST', '/api/auth/request-otp', { email });
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  const r2 = await c('POST', '/api/auth/verify-otp', { email, code: sent.get(email) });
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  return c;
}

async function onboard(c) {
  const depts = (await c('GET', '/api/departments')).body;
  const computing = depts.find((d) => d.slug === 'computing');
  const bscs = computing.streams.find((s) => s.code === 'BSCS');
  await c('PUT', '/api/me/profile', { name: 'Test Student', department_id: computing.id, stream_id: bscs.id });
  const { courses } = (await c('GET', `/api/streams/${bscs.id}/courses`)).body;
  const dsa = courses.find((x) => x.code === 'CS2001');
  await c('PUT', '/api/me/courses', { course_ids: [dsa.id] });
  return { dsa };
}

test('rejects non-FAST emails', async () => {
  const c = client();
  for (const email of ['someone@gmail.com', 'x@nu.edu.pk.evil.com', 'x@fakenu.edu.pk', 'not-an-email']) {
    const r = await c('POST', '/api/auth/request-otp', { email });
    assert.equal(r.status, 400, email);
  }
});

test('accepts campus subdomains and verifies with OTP', async () => {
  const c = client();
  const email = 'l215123@lhr.nu.edu.pk';
  const r = await c('POST', '/api/auth/request-otp', { email: '  L215123@LHR.nu.edu.pk ' });
  assert.equal(r.status, 200);
  assert.equal(r.body.devCode, undefined, 'code must not leak in the response');
  assert.match(sent.get(email), /^\d{6}$/);

  // Resend cooldown
  assert.equal((await c('POST', '/api/auth/request-otp', { email })).status, 429);

  // Wrong code counts attempts
  const wrong = sent.get(email) === '000000' ? '111111' : '000000';
  const bad = await c('POST', '/api/auth/verify-otp', { email, code: wrong });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /4 attempts left/);

  const ok = await c('POST', '/api/auth/verify-otp', { email, code: sent.get(email) });
  assert.equal(ok.status, 200);
  const me = (await c('GET', '/api/me')).body.user;
  assert.equal(me.email, email);
  assert.equal(me.campus, 'Lahore');
  assert.equal(me.onboarded, false);

  // The code is single-use
  const again = await client()('POST', '/api/auth/verify-otp', { email, code: sent.get(email) });
  assert.equal(again.status, 400);
});

test('locks the code after too many wrong attempts', async () => {
  const c = client();
  const email = 'i221111@isb.nu.edu.pk';
  await c('POST', '/api/auth/request-otp', { email });
  const wrong = sent.get(email) === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await c('POST', '/api/auth/verify-otp', { email, code: wrong });
  const r = await c('POST', '/api/auth/verify-otp', { email, code: sent.get(email) });
  assert.equal(r.status, 429);
});

test('requires the CSRF header on state-changing requests', async () => {
  const r = await client()('POST', '/api/auth/request-otp', { email: 'a@nu.edu.pk' }, { csrf: false });
  assert.equal(r.status, 403);
});

test('protected routes require sign-in', async () => {
  const c = client();
  assert.equal((await c('GET', '/api/me/courses')).status, 401);
  assert.equal((await c('GET', '/api/courses/1')).status, 401);
  assert.equal((await c('GET', '/api/admin/stats')).status, 401);
  assert.equal((await c('GET', '/api/me')).body.user, null);
});

test('onboarding: department → stream → courses', async () => {
  const c = await signIn('k201234@khi.nu.edu.pk');
  const depts = (await c('GET', '/api/departments')).body;
  const computing = depts.find((d) => d.slug === 'computing');
  assert.deepEqual(computing.streams.map((s) => s.code), ['BSCS', 'BSSE', 'BSDS', 'BSAI', 'BSCY']);
  const ee = depts.find((d) => d.slug === 'electrical-engineering');

  // Stream must belong to the chosen department
  const bad = await c('PUT', '/api/me/profile', { department_id: ee.id, stream_id: computing.streams[0].id });
  assert.equal(bad.status, 400);

  const { courses } = await onboard(c).then(async () => (await c('GET', `/api/streams/${computing.streams[0].id}/courses`)).body);
  assert.ok(courses.some((x) => x.code === 'CS1002' && x.semester === 1));

  const me = (await c('GET', '/api/me')).body.user;
  assert.equal(me.onboarded, true);
  assert.equal(me.stream_code, 'BSCS');
  const mine = (await c('GET', '/api/me/courses')).body;
  assert.deepEqual(mine.map((x) => x.code), ['CS2001']);

  const search = (await c('GET', '/api/courses?q=algorithms')).body;
  assert.ok(search.some((x) => x.code === 'CS2009'));
});

test('uploads are moderated, downloadable and deletable', async () => {
  const student = await signIn('l201111@lhr.nu.edu.pk');
  const other = await signIn('l202222@lhr.nu.edu.pk');
  const admin = await signIn('admin@nu.edu.pk');
  const { dsa } = await onboard(student);

  // Disallowed file type
  let fd = new FormData();
  fd.set('type', 'notes'); fd.set('title', 'Script');
  fd.set('file', new Blob(['<script>alert(1)</script>'], { type: 'text/html' }), 'evil.html');
  assert.equal((await student('POST', `/api/courses/${dsa.id}/resources`, fd)).status, 400);

  // Past paper needs a year
  fd = new FormData();
  fd.set('type', 'past_paper'); fd.set('title', 'Final'); fd.set('exam', 'final');
  fd.set('file', new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), 'final.pdf');
  assert.equal((await student('POST', `/api/courses/${dsa.id}/resources`, fd)).status, 400);

  fd = new FormData();
  fd.set('type', 'past_paper'); fd.set('title', 'DS Final Fall 2024'); fd.set('exam', 'final');
  fd.set('term', 'Fall'); fd.set('year', '2024');
  fd.set('file', new Blob(['%PDF-1.4 test'], { type: 'application/pdf' }), 'ds final.pdf');
  const up = await student('POST', `/api/courses/${dsa.id}/resources`, fd);
  assert.equal(up.status, 201, JSON.stringify(up.body));
  assert.equal(up.body.status, 'pending');
  const id = up.body.id;

  // Pending: visible to uploader, hidden from others
  assert.ok((await student('GET', `/api/courses/${dsa.id}`)).body.resources.some((r) => r.id === id));
  assert.ok(!(await other('GET', `/api/courses/${dsa.id}`)).body.resources.some((r) => r.id === id));
  assert.equal((await other('GET', `/api/resources/${id}/file`)).status, 404);

  // Non-admins cannot moderate
  assert.equal((await other('POST', `/api/admin/resources/${id}/status`, { status: 'approved' })).status, 403);

  const queue = (await admin('GET', '/api/admin/resources?status=pending')).body;
  assert.ok(queue.some((r) => r.id === id));
  assert.equal((await admin('POST', `/api/admin/resources/${id}/status`, { status: 'approved' })).status, 200);

  const visible = (await other('GET', `/api/courses/${dsa.id}`)).body;
  assert.equal(visible.past_paper_count, 1);
  const file = await other('GET', `/api/resources/${id}/file`);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'application/pdf');
  assert.equal(file.body, '%PDF-1.4 test');

  // Links work too, but only http(s)
  fd = new FormData();
  fd.set('type', 'lecture'); fd.set('title', 'Playlist'); fd.set('url', 'javascript:alert(1)');
  assert.equal((await other('POST', `/api/courses/${dsa.id}/resources`, fd)).status, 400);
  fd.set('url', 'https://youtube.com/playlist?list=abc');
  assert.equal((await other('POST', `/api/courses/${dsa.id}/resources`, fd)).status, 201);

  // Only the owner or an admin can delete
  assert.equal((await other('DELETE', `/api/resources/${id}`)).status, 403);
  assert.equal((await student('DELETE', `/api/resources/${id}`)).status, 200);
  assert.equal((await other('GET', `/api/resources/${id}/file`)).status, 404);
});

test('admin can add a course to a stream roadmap', async () => {
  const admin = await signIn('dean@isb.nu.edu.pk');
  const student = await signIn('l209999@lhr.nu.edu.pk');
  const bscs = (await admin('GET', '/api/departments')).body[0].streams[0];
  const body = { code: 'cs 4099', title: 'Quantum Computing', credit_hours: 3, stream_id: bscs.id, semester: 8 };
  assert.equal((await student('POST', '/api/admin/courses', body)).status, 403);
  assert.equal((await admin('POST', '/api/admin/courses', { ...body, semester: 12 })).status, 400);
  const r = await admin('POST', '/api/admin/courses', body);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.code, 'CS4099');
  assert.equal((await admin('POST', '/api/admin/courses', body)).status, 409);
  const { courses } = (await admin('GET', `/api/streams/${bscs.id}/courses`)).body;
  assert.ok(courses.some((c) => c.code === 'CS4099' && c.semester === 8));
});

test('SPA routes fall back to index.html', async () => {
  const r = await client()('GET', '/some/deep/link');
  assert.equal(r.status, 200);
  assert.match(r.body, /<main id="app"/);
  assert.equal((await client()('GET', '/api/nope')).status, 404);
});
