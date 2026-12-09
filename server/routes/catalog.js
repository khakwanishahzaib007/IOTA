import { Router } from 'express';
import { HttpError, cleanText, requireAuth, toId } from '../http.js';
import { publicResource } from './resources.js';

const COUNTS = `
  (SELECT COUNT(*) FROM resources r WHERE r.course_id = c.id AND r.status = 'approved') AS resource_count,
  (SELECT COUNT(*) FROM resources r WHERE r.course_id = c.id AND r.status = 'approved' AND r.type = 'lecture') AS lecture_count,
  (SELECT COUNT(*) FROM resources r WHERE r.course_id = c.id AND r.status = 'approved' AND r.type = 'notes') AS notes_count,
  (SELECT COUNT(*) FROM resources r WHERE r.course_id = c.id AND r.status = 'approved' AND r.type = 'past_paper') AS past_paper_count`;

export async function publicUser(db, user) {
  if (!user) return null;
  const extra = await db.get(`
    SELECT d.name AS department_name, s.code AS stream_code, s.name AS stream_name,
      (SELECT COUNT(*) FROM user_courses uc WHERE uc.user_id = u.id) AS course_count
    FROM users u
    LEFT JOIN departments d ON d.id = u.department_id
    LEFT JOIN streams s ON s.id = u.stream_id
    WHERE u.id = ?`, user.id);
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    campus: user.campus,
    department_id: user.department_id,
    department_name: extra.department_name,
    stream_id: user.stream_id,
    stream_code: extra.stream_code,
    stream_name: extra.stream_name,
    is_admin: !!user.is_admin,
    course_count: extra.course_count,
    onboarded: !!(user.department_id && user.stream_id && extra.course_count > 0),
  };
}

export function catalogRoutes({ db }) {
  const r = Router();

  r.get('/departments', async (_req, res) => {
    const depts = await db.all('SELECT id, slug, name, description FROM departments ORDER BY position, name');
    const streams = await db.all(`
      SELECT s.id, s.department_id, s.code, s.name,
        (SELECT COUNT(*) FROM stream_courses sc WHERE sc.stream_id = s.id) AS course_count
      FROM streams s ORDER BY s.position, s.name`);
    res.json(depts.map((d) => ({ ...d, streams: streams.filter((s) => s.department_id === d.id) })));
  });

  r.get('/streams/:id/courses', async (req, res) => {
    const stream = await db.get('SELECT id, department_id, code, name FROM streams WHERE id = ?', toId(req.params.id));
    if (!stream) throw new HttpError(404, 'Stream not found.');
    const courses = await db.all(`
      SELECT c.id, c.code, c.title, c.credit_hours, sc.semester, ${COUNTS}
      FROM stream_courses sc JOIN courses c ON c.id = sc.course_id
      WHERE sc.stream_id = ? ORDER BY sc.semester, c.title LIKE '% Lab', c.code`, stream.id);
    res.json({ stream, courses });
  });

  r.get('/courses', async (req, res) => {
    const q = String(req.query.q ?? '').trim().slice(0, 100).toLowerCase();
    const like = `%${q.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
    const courses = await db.all(`
      SELECT c.id, c.code, c.title, c.credit_hours, ${COUNTS}
      FROM courses c
      WHERE ? = '' OR LOWER(c.code) LIKE ? ESCAPE '\\' OR LOWER(c.title) LIKE ? ESCAPE '\\'
      ORDER BY c.code LIMIT 100`, q, like, like);
    res.json(courses);
  });

  r.get('/courses/:id', requireAuth, async (req, res) => {
    const id = toId(req.params.id);
    const course = await db.get(`SELECT c.id, c.code, c.title, c.credit_hours, ${COUNTS} FROM courses c WHERE c.id = ?`, id);
    if (!course) throw new HttpError(404, 'Course not found.');
    course.streams = await db.all(`
      SELECT s.id, s.code, s.name, sc.semester FROM stream_courses sc JOIN streams s ON s.id = sc.stream_id
      WHERE sc.course_id = ? ORDER BY s.position`, id);
    course.enrolled = !!(await db.get('SELECT 1 AS x FROM user_courses WHERE user_id = ? AND course_id = ?', req.user.id, id));
    const rows = await db.all(`
      SELECT r.*, u.name AS uploader_name, u.email AS uploader_email
      FROM resources r LEFT JOIN users u ON u.id = r.uploader_id
      WHERE r.course_id = ? AND (r.status = 'approved' OR r.uploader_id = ? OR ? = 1)
        AND r.status != 'rejected'
      ORDER BY CASE r.type WHEN 'past_paper' THEN r.year END DESC NULLS LAST, r.created_at DESC`,
      id, req.user.id, req.user.is_admin ? 1 : 0);
    course.resources = rows.map((row) => publicResource(row, req.user));
    res.json(course);
  });

  // ── Current user ───────────────────────────────────────────────────────
  r.get('/me', async (req, res) => res.json({ user: await publicUser(db, req.user) }));

  r.put('/me/profile', requireAuth, async (req, res) => {
    const name = cleanText(req.body?.name, { max: 80, field: 'Name' });
    const departmentId = toId(req.body?.department_id);
    const streamId = toId(req.body?.stream_id);
    const stream = await db.get('SELECT id FROM streams WHERE id = ? AND department_id = ?', streamId, departmentId);
    if (!stream) throw new HttpError(400, 'Pick a stream from the selected department.');
    await db.run('UPDATE users SET name = ?, department_id = ?, stream_id = ? WHERE id = ?', name, departmentId, streamId, req.user.id);
    const user = await db.get('SELECT * FROM users WHERE id = ?', req.user.id);
    res.json({ user: await publicUser(db, user) });
  });

  r.get('/me/courses', requireAuth, async (req, res) => {
    const courses = await db.all(`
      SELECT * FROM (
        SELECT c.id, c.code, c.title, c.credit_hours,
          (SELECT sc.semester FROM stream_courses sc WHERE sc.course_id = c.id AND sc.stream_id = ?) AS semester,
          ${COUNTS}
        FROM user_courses uc JOIN courses c ON c.id = uc.course_id
        WHERE uc.user_id = ?
      ) x ORDER BY x.semester IS NULL, x.semester, x.title LIKE '% Lab', x.code`, req.user.stream_id, req.user.id);
    res.json(courses);
  });

  r.put('/me/courses', requireAuth, async (req, res) => {
    const ids = req.body?.course_ids;
    if (!Array.isArray(ids) || ids.length > 200) throw new HttpError(400, 'course_ids must be a list.');
    const unique = [...new Set(ids.map(toId))];
    if (unique.length === 0) throw new HttpError(400, 'Select at least one course.');
    for (const id of unique) {
      if (!(await db.get('SELECT 1 AS x FROM courses WHERE id = ?', id))) throw new HttpError(400, `Unknown course ${id}.`);
    }
    await db.tx(async (t) => {
      await t.run('DELETE FROM user_courses WHERE user_id = ?', req.user.id);
      for (const id of unique) await t.run('INSERT INTO user_courses (user_id, course_id) VALUES (?, ?)', req.user.id, id);
    });
    res.json({ ok: true, count: unique.length });
  });

  r.post('/me/courses/:id', requireAuth, async (req, res) => {
    const id = toId(req.params.id);
    if (!(await db.get('SELECT 1 AS x FROM courses WHERE id = ?', id))) throw new HttpError(404, 'Course not found.');
    await db.run('INSERT INTO user_courses (user_id, course_id) VALUES (?, ?) ON CONFLICT DO NOTHING', req.user.id, id);
    res.json({ ok: true });
  });

  r.delete('/me/courses/:id', requireAuth, async (req, res) => {
    await db.run('DELETE FROM user_courses WHERE user_id = ? AND course_id = ?', req.user.id, toId(req.params.id));
    res.json({ ok: true });
  });

  r.get('/me/uploads', requireAuth, async (req, res) => {
    const rows = await db.all(`
      SELECT r.*, c.code AS course_code, c.title AS course_title, u.name AS uploader_name, u.email AS uploader_email
      FROM resources r JOIN courses c ON c.id = r.course_id LEFT JOIN users u ON u.id = r.uploader_id
      WHERE r.uploader_id = ? ORDER BY r.created_at DESC`, req.user.id);
    res.json(rows.map((row) => ({ ...publicResource(row, req.user), course_code: row.course_code, course_title: row.course_title })));
  });

  return r;
}
