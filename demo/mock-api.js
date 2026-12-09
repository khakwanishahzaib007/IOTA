// In-browser stand-in for the IOTA server, used only by the standalone demo build.
// It answers the same /api routes as server/routes/*.js, keeping data in memory and,
// when available, localStorage. No email is sent: the OTP is returned to the page.
import { COURSES, DEPARTMENTS } from '../server/seed-data.js';

const STORE_KEY = 'iota-demo-v1';
const ALLOWED_DOMAIN = 'nu.edu.pk';
const TYPES = ['lecture', 'notes', 'past_paper', 'other'];
const EXAMS = ['quiz', 'assignment', 'sessional-1', 'sessional-2', 'mid', 'final', 'other'];
const TERMS = ['Fall', 'Spring', 'Summer'];
const EXTS = ['.pdf', '.png', '.jpg', '.jpeg', '.txt', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.zip'];
const CAMPUSES = { lhr: 'Lahore', isb: 'Islamabad', khi: 'Karachi', pwr: 'Peshawar', cfd: 'Chiniot-Faisalabad', mul: 'Multan' };

// ── Catalog (same ids every load: built from seed order) ─────────────────
const departments = [];
const streams = [];
const courses = [];
const streamCourses = []; // {stream_id, course_id, semester}
Object.entries(COURSES).forEach(([code, [title, ch]], i) => courses.push({ id: i + 1, code, title, credit_hours: ch }));
const courseByCode = new Map(courses.map((c) => [c.code, c]));
DEPARTMENTS.forEach((d, di) => {
  departments.push({ id: di + 1, slug: d.slug, name: d.name, description: d.description });
  d.streams.forEach((s) => {
    const sid = streams.length + 1;
    streams.push({ id: sid, department_id: di + 1, code: s.code, name: s.name });
    for (const [sem, codes] of Object.entries(s.semesters)) {
      for (const code of codes) streamCourses.push({ stream_id: sid, course_id: courseByCode.get(code).id, semester: Number(sem) });
    }
  });
});

// ── Persistent demo state ────────────────────────────────────────────────
function freshState() {
  const now = Date.now();
  const day = 86400000;
  const people = [
    { id: 1001, email: 'l201234@lhr.nu.edu.pk', name: 'Ayesha Tariq' },
    { id: 1002, email: 'i211876@isb.nu.edu.pk', name: 'Hamza Ali' },
    { id: 1003, email: 'k200455@khi.nu.edu.pk', name: 'Fatima Noor' },
  ];
  const r = [];
  const add = (code, type, title, extra = {}) => r.push({
    id: r.length + 1, course_id: courseByCode.get(code).id, uploader_id: people[r.length % 3].id, type, title,
    description: extra.description || null, exam: extra.exam || null, term: extra.term || null, year: extra.year || null,
    instructor: extra.instructor || null, url: extra.url || null,
    file_name: extra.url ? null : extra.file || `${code}_${title.replace(/\W+/g, '_')}.pdf`,
    file_size: extra.url ? null : extra.size || 300000 + ((r.length * 137731) % 2400000),
    status: extra.status || 'approved', downloads: extra.downloads ?? (r.length * 17) % 140, created_at: now - (r.length + 1) * 3 * day,
  });
  add('CS1002', 'past_paper', 'Final exam', { exam: 'final', term: 'Fall', year: 2025, instructor: 'Dr. Hasan', description: 'Includes the solved MCQ section.' });
  add('CS1002', 'past_paper', 'Midterm', { exam: 'mid', term: 'Fall', year: 2025 });
  add('CS1002', 'notes', 'Pointers and dynamic memory: handwritten notes', { size: 5200000 });
  add('CS1002', 'lecture', 'C++ basics lecture playlist', { url: 'https://www.youtube.com/results?search_query=programming+fundamentals+c%2B%2B' });
  add('CS1004', 'past_paper', 'Final exam', { exam: 'final', term: 'Spring', year: 2025, instructor: 'Ms. Sana' });
  add('CS1004', 'past_paper', 'Sessional I', { exam: 'sessional-1', term: 'Spring', year: 2024 });
  add('CS1004', 'notes', 'Inheritance and polymorphism summary', { file: 'OOP_inheritance_summary.docx' });
  add('CS2001', 'past_paper', 'Final exam with solution', { exam: 'final', term: 'Fall', year: 2024, instructor: 'Dr. Ahmed', description: 'AVL trees, heaps and hashing questions.' });
  add('CS2001', 'past_paper', 'Midterm', { exam: 'mid', term: 'Fall', year: 2024 });
  add('CS2001', 'past_paper', 'Quiz 3: linked lists', { exam: 'quiz', term: 'Spring', year: 2025 });
  add('CS2001', 'lecture', 'Week 1–7 slides', { file: 'DS_slides_week1-7.pptx', size: 9400000 });
  add('CS2001', 'notes', 'Graph algorithms cheat sheet');
  add('CS2005', 'past_paper', 'Final exam', { exam: 'final', term: 'Spring', year: 2025 });
  add('CS2005', 'notes', 'Normalization worked examples');
  add('CS2006', 'past_paper', 'Midterm', { exam: 'mid', term: 'Fall', year: 2025, instructor: 'Dr. Khalid' });
  add('CS2006', 'lecture', 'Process scheduling slides', { file: 'OS_scheduling.pdf' });
  add('CS2009', 'past_paper', 'Final exam', { exam: 'final', term: 'Spring', year: 2024 });
  add('AI2002', 'past_paper', 'Sessional II', { exam: 'sessional-2', term: 'Fall', year: 2025 });
  add('MT1003', 'past_paper', 'Final exam', { exam: 'final', term: 'Fall', year: 2025 });
  add('EE1005', 'notes', 'K-maps and combinational circuits');
  // Waiting for an admin, so the Admin page has something to review.
  add('CS2001', 'past_paper', 'Final exam', { exam: 'final', term: 'Spring', year: 2025, status: 'pending' });
  add('CS2006', 'notes', 'Deadlocks: complete notes', { status: 'pending' });
  add('SE1001', 'lecture', 'SDLC models slides', { file: 'SE_SDLC_models.pptx', status: 'pending' });
  return { users: people.map((p) => ({ ...p, campus: CAMPUSES[p.email.split('@')[1].split('.')[0]] || null, department_id: 1, stream_id: 1, is_admin: 0 })),
    userCourses: [], resources: r, customCourses: [], customStreamCourses: [], otps: {}, currentUserId: null, nextId: 5000 };
}

let db;
try {
  db = JSON.parse(localStorage.getItem(STORE_KEY)) || freshState();
} catch {
  db = freshState();
}
for (const c of db.customCourses) { courses.push(c); courseByCode.set(c.code, c); }
streamCourses.push(...db.customStreamCourses);

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); } catch { /* storage unavailable: keep in memory */ }
}

export function resetDemo() {
  try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
}

// ── Helpers mirroring the server ─────────────────────────────────────────
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const nextId = () => ++db.nextId;
const me = () => db.users.find((u) => u.id === db.currentUserId) || null;
const need = () => { const u = me(); if (!u) throw new HttpError(401, 'Please sign in with your FAST email.'); return u; };
const toId = (v) => { const n = Number(v); if (!Number.isSafeInteger(n) || n <= 0) throw new HttpError(404, 'Not found.'); return n; };
const clean = (v, { max = 200, required = false, field = 'Field' } = {}) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (required && !s) throw new HttpError(400, `${field} is required.`);
  if (s.length > max) throw new HttpError(400, `${field} must be at most ${max} characters.`);
  return s || null;
};
const isLab = (c) => / Lab$/.test(c.title);
const byRoadmap = (a, b) => (a.semester ?? 99) - (b.semester ?? 99) || isLab(a) - isLab(b) || a.code.localeCompare(b.code);

function counts(c) {
  const ok = db.resources.filter((r) => r.course_id === c.id && r.status === 'approved');
  const n = (t) => ok.filter((r) => r.type === t).length;
  return { ...c, resource_count: ok.length, lecture_count: n('lecture'), notes_count: n('notes'), past_paper_count: n('past_paper') };
}

function publicUser(u) {
  if (!u) return null;
  const d = departments.find((x) => x.id === u.department_id);
  const s = streams.find((x) => x.id === u.stream_id);
  const n = db.userCourses.filter((x) => x.user_id === u.id).length;
  return { id: u.id, email: u.email, name: u.name, campus: u.campus, department_id: u.department_id, department_name: d?.name ?? null,
    stream_id: u.stream_id, stream_code: s?.code ?? null, stream_name: s?.name ?? null, is_admin: !!u.is_admin,
    course_count: n, onboarded: !!(u.department_id && u.stream_id && n > 0) };
}

function publicResource(r, viewer) {
  const up = db.users.find((u) => u.id === r.uploader_id);
  return { ...r, has_file: !!r.file_name, uploader: up?.name || up?.email.split('@')[0] || 'Former member',
    uploader_email: up?.email, mine: !!viewer && r.uploader_id === viewer.id,
    can_delete: !!viewer && (r.uploader_id === viewer.id || !!viewer.is_admin) };
}
const withCourse = (r, viewer) => {
  const c = courses.find((x) => x.id === r.course_id);
  return { ...publicResource(r, viewer), course_code: c.code, course_title: c.title };
};

// ── Routes ───────────────────────────────────────────────────────────────
const routes = [];
const on = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:\w+/g, '([^/]+)') + '$'), fn });

on('GET', '/config', () => ({ appName: 'IOTA', emailDomain: ALLOWED_DOMAIN, maxUploadMb: 25 }));
on('GET', '/me', () => ({ user: publicUser(me()) }));

on('POST', '/auth/request-otp', ({ body }) => {
  const email = String(body?.email ?? '').trim().toLowerCase();
  const m = /^[a-z0-9._%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/.exec(email);
  if (!m || !(m[1] === ALLOWED_DOMAIN || m[1].endsWith('.' + ALLOWED_DOMAIN))) {
    throw new HttpError(400, `Use your FAST university email (…@${ALLOWED_DOMAIN}).`);
  }
  const code = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  db.otps[email] = { code, expires: Date.now() + 600000, attempts: 0 };
  save();
  return { ok: true, email, expiresInSeconds: 600, resendInSeconds: 20, devCode: code };
});

on('POST', '/auth/verify-otp', ({ body }) => {
  const email = String(body?.email ?? '').trim().toLowerCase();
  const code = String(body?.code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) throw new HttpError(400, 'Enter the 6-digit code from your email.');
  const o = db.otps[email];
  if (!o || o.expires < Date.now()) throw new HttpError(400, 'This code has expired. Request a new one.');
  if (o.attempts >= 5) throw new HttpError(429, 'Too many wrong attempts. Request a new code.');
  if (o.code !== code) {
    o.attempts++;
    save();
    const left = 5 - o.attempts;
    throw new HttpError(400, left > 0 ? `Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Too many wrong attempts. Request a new code.');
  }
  delete db.otps[email];
  let u = db.users.find((x) => x.email === email);
  if (!u) {
    // Everyone is an admin in the demo, so the review queue can be tried out.
    u = { id: nextId(), email, name: null, campus: CAMPUSES[email.split('@')[1].split('.')[0]] || null, department_id: null, stream_id: null, is_admin: 1 };
    db.users.push(u);
  }
  db.currentUserId = u.id;
  save();
  return { ok: true };
});

on('POST', '/auth/logout', () => { db.currentUserId = null; save(); return { ok: true }; });

on('GET', '/departments', () => departments.map((d) => ({ ...d,
  streams: streams.filter((s) => s.department_id === d.id)
    .map((s) => ({ ...s, course_count: streamCourses.filter((x) => x.stream_id === s.id).length })) })));

on('GET', '/streams/:id/courses', ({ params }) => {
  const stream = streams.find((s) => s.id === toId(params[0]));
  if (!stream) throw new HttpError(404, 'Stream not found.');
  const list = streamCourses.filter((x) => x.stream_id === stream.id)
    .map((x) => counts({ ...courses.find((c) => c.id === x.course_id), semester: x.semester })).sort(byRoadmap);
  return { stream, courses: list };
});

on('GET', '/courses', ({ query }) => {
  const q = (query.get('q') || '').trim().toLowerCase();
  return courses.filter((c) => !q || c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q))
    .sort((a, b) => a.code.localeCompare(b.code)).slice(0, 100).map(counts);
});

on('GET', '/courses/:id', ({ params }) => {
  const u = need();
  const c = courses.find((x) => x.id === toId(params[0]));
  if (!c) throw new HttpError(404, 'Course not found.');
  const out = counts(c);
  out.streams = streamCourses.filter((x) => x.course_id === c.id)
    .map((x) => ({ ...streams.find((s) => s.id === x.stream_id), semester: x.semester }));
  out.enrolled = db.userCourses.some((x) => x.user_id === u.id && x.course_id === c.id);
  out.resources = db.resources
    .filter((r) => r.course_id === c.id && r.status !== 'rejected' && (r.status === 'approved' || r.uploader_id === u.id || u.is_admin))
    .sort((a, b) => (b.type === 'past_paper' && a.type === 'past_paper' ? (b.year || 0) - (a.year || 0) : 0) || b.created_at - a.created_at)
    .map((r) => publicResource(r, u));
  return out;
});

on('PUT', '/me/profile', ({ body }) => {
  const u = need();
  const name = clean(body?.name, { max: 80, field: 'Name' });
  const did = toId(body?.department_id);
  const sid = toId(body?.stream_id);
  if (!streams.some((s) => s.id === sid && s.department_id === did)) throw new HttpError(400, 'Pick a stream from the selected department.');
  Object.assign(u, { name, department_id: did, stream_id: sid });
  save();
  return { user: publicUser(u) };
});

on('GET', '/me/courses', () => {
  const u = need();
  return db.userCourses.filter((x) => x.user_id === u.id).map((x) => {
    const c = courses.find((y) => y.id === x.course_id);
    const sc = streamCourses.find((y) => y.course_id === c.id && y.stream_id === u.stream_id);
    return counts({ ...c, semester: sc?.semester ?? null });
  }).sort(byRoadmap);
});

on('PUT', '/me/courses', ({ body }) => {
  const u = need();
  const ids = body?.course_ids;
  if (!Array.isArray(ids)) throw new HttpError(400, 'course_ids must be a list.');
  const unique = [...new Set(ids.map(toId))];
  if (!unique.length) throw new HttpError(400, 'Select at least one course.');
  if (unique.some((id) => !courses.some((c) => c.id === id))) throw new HttpError(400, 'Unknown course.');
  db.userCourses = db.userCourses.filter((x) => x.user_id !== u.id).concat(unique.map((id) => ({ user_id: u.id, course_id: id })));
  save();
  return { ok: true, count: unique.length };
});

on('POST', '/me/courses/:id', ({ params }) => {
  const u = need();
  const id = toId(params[0]);
  if (!courses.some((c) => c.id === id)) throw new HttpError(404, 'Course not found.');
  if (!db.userCourses.some((x) => x.user_id === u.id && x.course_id === id)) db.userCourses.push({ user_id: u.id, course_id: id });
  save();
  return { ok: true };
});

on('DELETE', '/me/courses/:id', ({ params }) => {
  const u = need();
  const id = toId(params[0]);
  db.userCourses = db.userCourses.filter((x) => !(x.user_id === u.id && x.course_id === id));
  save();
  return { ok: true };
});

on('GET', '/me/uploads', () => {
  const u = need();
  return db.resources.filter((r) => r.uploader_id === u.id).sort((a, b) => b.created_at - a.created_at).map((r) => withCourse(r, u));
});

on('POST', '/courses/:id/resources', ({ params, body }) => {
  const u = need();
  const course = courses.find((c) => c.id === toId(params[0]));
  if (!course) throw new HttpError(404, 'Course not found.');
  const get = (k) => (body instanceof FormData ? body.get(k) : body?.[k]);
  const file = get('file') instanceof File && get('file').name ? get('file') : null;
  if (file) {
    const ext = (file.name.match(/\.[^.]+$/)?.[0] || '').toLowerCase();
    if (!EXTS.includes(ext)) throw new HttpError(400, `File type not allowed. Use: ${EXTS.join(', ')}`);
    if (file.size > 25 * 1024 * 1024) throw new HttpError(413, 'File is larger than 25 MB.');
  }
  const type = String(get('type') ?? '');
  if (!TYPES.includes(type)) throw new HttpError(400, 'Choose what kind of material this is.');
  const title = clean(get('title'), { max: 150, required: true, field: 'Title' });
  let url = String(get('url') ?? '').trim() || null;
  if (url) {
    let p;
    try { p = new URL(url); } catch { throw new HttpError(400, 'Enter a valid link (https://…).'); }
    if (!/^https?:$/.test(p.protocol)) throw new HttpError(400, 'Only http(s) links are allowed.');
    url = p.toString();
  }
  if (!file && !url) throw new HttpError(400, 'Attach a file or add a link.');
  let exam = null;
  if (type === 'past_paper') {
    exam = String(get('exam') ?? '');
    if (!EXAMS.includes(exam)) throw new HttpError(400, 'Choose the exam type for this past paper.');
  }
  const term = get('term') ? String(get('term')) : null;
  if (term && !TERMS.includes(term)) throw new HttpError(400, 'Term must be Fall, Spring or Summer.');
  const year = get('year') ? Number(get('year')) : null;
  if (type === 'past_paper' && !year) throw new HttpError(400, 'Add the year of this past paper.');
  const r = { id: nextId(), course_id: course.id, uploader_id: u.id, type, title,
    description: clean(get('description'), { max: 1000, field: 'Description' }), exam, term, year,
    instructor: clean(get('instructor'), { max: 80, field: 'Instructor' }), url,
    file_name: file?.name ?? null, file_size: file?.size ?? null,
    status: u.is_admin ? 'approved' : 'pending', downloads: 0, created_at: Date.now() };
  db.resources.push(r);
  save();
  return { status: 201, body: publicResource(r, u) };
});

on('DELETE', '/resources/:id', ({ params }) => {
  const u = need();
  const r = db.resources.find((x) => x.id === toId(params[0]));
  if (!r) throw new HttpError(404, 'Not found.');
  if (r.uploader_id !== u.id && !u.is_admin) throw new HttpError(403, 'You can only delete your own uploads.');
  db.resources = db.resources.filter((x) => x !== r);
  save();
  return { ok: true };
});

const admin = () => { const u = need(); if (!u.is_admin) throw new HttpError(403, 'Admins only.'); return u; };

on('GET', '/admin/resources', ({ query }) => {
  const u = admin();
  const st = ['pending', 'approved', 'rejected'].includes(query.get('status')) ? query.get('status') : 'pending';
  return db.resources.filter((r) => r.status === st)
    .sort((a, b) => (st === 'pending' ? a.created_at - b.created_at : b.created_at - a.created_at)).map((r) => withCourse(r, u));
});

on('POST', '/admin/resources/:id/status', ({ params, body }) => {
  admin();
  if (!['approved', 'rejected', 'pending'].includes(body?.status)) throw new HttpError(400, 'Invalid status.');
  const r = db.resources.find((x) => x.id === toId(params[0]));
  if (!r) throw new HttpError(404, 'Not found.');
  r.status = body.status;
  save();
  return { ok: true };
});

on('GET', '/admin/stats', () => {
  admin();
  const n = (s) => db.resources.filter((r) => r.status === s).length;
  return { users: db.users.length, onboarded: new Set(db.userCourses.map((x) => x.user_id)).size, courses: courses.length,
    approved: n('approved'), pending: n('pending'), downloads: db.resources.reduce((t, r) => t + r.downloads, 0) };
});

on('POST', '/admin/courses', ({ body }) => {
  admin();
  const code = clean(body?.code, { max: 12, required: true, field: 'Code' }).toUpperCase().replace(/\s/g, '');
  if (!/^[A-Z]{2,4}\d{3,4}[A-Z]?$/.test(code)) throw new HttpError(400, 'Course code looks like CS2001.');
  const title = clean(body?.title, { max: 120, required: true, field: 'Title' });
  const ch = body?.credit_hours ? Number(body.credit_hours) : null;
  if (ch !== null && (!Number.isInteger(ch) || ch < 0 || ch > 6)) throw new HttpError(400, 'Credit hours must be 0–6.');
  let sc = null;
  if (body?.stream_id) {
    const sem = Number(body.semester);
    if (!Number.isInteger(sem) || sem < 1 || sem > 8) throw new HttpError(400, 'Semester must be 1–8.');
    const sid = toId(body.stream_id);
    if (!streams.some((s) => s.id === sid)) throw new HttpError(400, 'Unknown stream.');
    sc = { stream_id: sid, semester: sem };
  }
  if (courseByCode.has(code)) throw new HttpError(409, `${code} already exists.`);
  const c = { id: nextId(), code, title, credit_hours: ch };
  courses.push(c);
  courseByCode.set(code, c);
  db.customCourses.push(c);
  if (sc) { const row = { ...sc, course_id: c.id }; streamCourses.push(row); db.customStreamCourses.push(row); }
  save();
  return { status: 201, body: c };
});

export function bumpViews(id) {
  const r = db.resources.find((x) => x.id === id);
  if (r && r.status === 'approved') { r.downloads++; save(); }
  return r;
}

// ── fetch interception ───────────────────────────────────────────────────
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const realFetch = window.fetch.bind(window);

window.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  const i = url.pathname.indexOf('/api/');
  if (i === -1) return realFetch(input, init);
  const path = url.pathname.slice(i + 4);
  const method = (init.method || 'GET').toUpperCase();
  await new Promise((r) => setTimeout(r, 120)); // feel like a network round trip
  let body = init.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  for (const route of routes) {
    const m = method === route.method && path.match(route.re);
    if (!m) continue;
    try {
      const out = route.fn({ params: m.slice(1), query: url.searchParams, body });
      return out && out.status && out.body ? json(out.status, out.body) : json(200, out);
    } catch (err) {
      if (err instanceof HttpError) return json(err.status, { error: err.message });
      console.error(err);
      return json(500, { error: 'Something went wrong in the demo.' });
    }
  }
  return json(404, { error: 'Not found.' });
};
