import crypto from 'node:crypto';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { HttpError, cleanText, requireAdmin, requireAuth, toId } from '../http.js';

export const TYPES = ['lecture', 'notes', 'past_paper', 'other'];
export const EXAMS = ['quiz', 'assignment', 'sessional-1', 'sessional-2', 'mid', 'final', 'other'];
export const TERMS = ['Fall', 'Spring', 'Summer'];

// Allowed upload types; the served Content-Type is decided here, never by the client.
const FILE_TYPES = {
  '.pdf': { mime: 'application/pdf', inline: true },
  '.png': { mime: 'image/png', inline: true },
  '.jpg': { mime: 'image/jpeg', inline: true },
  '.jpeg': { mime: 'image/jpeg', inline: true },
  '.txt': { mime: 'text/plain; charset=utf-8', inline: true },
  '.doc': { mime: 'application/msword' },
  '.docx': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  '.ppt': { mime: 'application/vnd.ms-powerpoint' },
  '.pptx': { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  '.xls': { mime: 'application/vnd.ms-excel' },
  '.xlsx': { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  '.zip': { mime: 'application/zip' },
};
export const ALLOWED_EXTENSIONS = Object.keys(FILE_TYPES);

function displayName(row) {
  if (row.uploader_name) return row.uploader_name;
  if (row.uploader_email) return row.uploader_email.split('@')[0];
  return 'Former member';
}

export function publicResource(row, viewer) {
  return {
    id: row.id,
    course_id: row.course_id,
    type: row.type,
    title: row.title,
    description: row.description,
    exam: row.exam,
    term: row.term,
    year: row.year,
    instructor: row.instructor,
    url: row.url,
    has_file: !!row.file_key,
    file_name: row.file_name,
    file_size: row.file_size,
    status: row.status,
    downloads: row.downloads,
    created_at: row.created_at,
    uploader: displayName(row),
    mine: !!viewer && row.uploader_id === viewer.id,
    can_delete: !!viewer && (row.uploader_id === viewer.id || !!viewer.is_admin),
  };
}

function safeHttpUrl(value) {
  const s = String(value ?? '').trim();
  if (!s) return null;
  if (s.length > 1000) throw new HttpError(400, 'Link is too long.');
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new HttpError(400, 'Enter a valid link (https://…).');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new HttpError(400, 'Only http(s) links are allowed.');
  return u.toString();
}

export function resourceRoutes({ db, config, storage }) {
  const r = Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1, fields: 20 },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!FILE_TYPES[ext]) {
        return cb(new HttpError(400, `File type not allowed. Use: ${ALLOWED_EXTENSIONS.join(', ')}`));
      }
      cb(null, true);
    },
  }).single('file');

  const runUpload = (req, res) =>
    new Promise((resolve, reject) =>
      upload(req, res, (err) => {
        if (!err) return resolve();
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          return reject(new HttpError(413, `File is larger than ${config.maxUploadMb} MB.`));
        }
        reject(err instanceof HttpError ? err : new HttpError(400, 'Upload failed: ' + err.message));
      }),
    );

  const getResource = (id) => db.get(`
    SELECT r.*, u.name AS uploader_name, u.email AS uploader_email
    FROM resources r LEFT JOIN users u ON u.id = r.uploader_id WHERE r.id = ?`, id);

  const canSee = (row, user) => row.status === 'approved' || row.uploader_id === user.id || !!user.is_admin;

  r.post('/courses/:id/resources', requireAuth, async (req, res) => {
    const courseId = toId(req.params.id);
    if (!(await db.get('SELECT 1 AS x FROM courses WHERE id = ?', courseId))) throw new HttpError(404, 'Course not found.');

    await runUpload(req, res);
    const file = req.file;
    let fileKey = null;
    try {
      const b = req.body ?? {};
      const type = String(b.type ?? '');
      if (!TYPES.includes(type)) throw new HttpError(400, 'Choose what kind of material this is.');
      const title = cleanText(b.title, { max: 150, required: true, field: 'Title' });
      const description = cleanText(b.description, { max: 1000, field: 'Description' });
      const instructor = cleanText(b.instructor, { max: 80, field: 'Instructor' });
      const url = safeHttpUrl(b.url);
      if (!file && !url) throw new HttpError(400, 'Attach a file or add a link.');

      let exam = null, term = null, year = null;
      if (type === 'past_paper') {
        exam = String(b.exam ?? '');
        if (!EXAMS.includes(exam)) throw new HttpError(400, 'Choose the exam type for this past paper.');
      }
      if (b.term) {
        term = String(b.term);
        if (!TERMS.includes(term)) throw new HttpError(400, 'Term must be Fall, Spring or Summer.');
      }
      if (b.year) {
        year = Number(b.year);
        const max = new Date().getFullYear() + 1;
        if (!Number.isInteger(year) || year < 2000 || year > max) throw new HttpError(400, `Year must be between 2000 and ${max}.`);
      }
      if (type === 'past_paper' && !year) throw new HttpError(400, 'Add the year of this past paper.');

      if (file) {
        fileKey = crypto.randomBytes(16).toString('hex') + path.extname(file.originalname).toLowerCase();
        await storage.put(fileKey, file.buffer);
      }
      const status = config.autoApprove || req.user.is_admin ? 'approved' : 'pending';
      const { id } = await db.get(`
        INSERT INTO resources (course_id, uploader_id, type, title, description, exam, term, year, instructor,
          url, file_key, file_name, file_size, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        courseId, req.user.id, type, title, description, exam, term, year, instructor, url,
        fileKey,
        file ? file.originalname.replace(/[\r\n"\\/]/g, '_').slice(0, 200) : null,
        file?.size ?? null, status, Date.now(),
      );
      res.status(201).json(publicResource(await getResource(id), req.user));
    } catch (err) {
      if (fileKey) await storage.remove(fileKey).catch(() => {});
      throw err;
    }
  });

  r.get('/resources/:id/file', requireAuth, async (req, res) => {
    const row = await getResource(toId(req.params.id));
    if (!row || !row.file_key || !canSee(row, req.user)) throw new HttpError(404, 'File not found.');
    const data = await storage.get(row.file_key);
    if (!data) throw new HttpError(404, 'File not found.');

    const kind = FILE_TYPES[path.extname(row.file_key)] ?? { mime: 'application/octet-stream' };
    const disposition = kind.inline && req.query.download !== '1' ? 'inline' : 'attachment';
    if (row.status === 'approved') await db.run('UPDATE resources SET downloads = downloads + 1 WHERE id = ?', row.id);

    res.setHeader('Content-Type', kind.mime);
    // Browsers' built-in PDF viewers break under a sandbox CSP; every other type gets one.
    if (kind.mime !== 'application/pdf') res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self'");
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${row.file_name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(row.file_name)}`,
    );
    res.end(data);
  });

  r.delete('/resources/:id', requireAuth, async (req, res) => {
    const row = await getResource(toId(req.params.id));
    if (!row || !canSee(row, req.user)) throw new HttpError(404, 'Not found.');
    if (row.uploader_id !== req.user.id && !req.user.is_admin) throw new HttpError(403, 'You can only delete your own uploads.');
    await db.run('DELETE FROM resources WHERE id = ?', row.id);
    if (row.file_key) await storage.remove(row.file_key).catch((err) => console.error('Could not delete file', err));
    res.json({ ok: true });
  });

  // ── Admin moderation ───────────────────────────────────────────────────
  r.get('/admin/resources', requireAdmin, async (req, res) => {
    const status = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending';
    const rows = await db.all(`
      SELECT r.*, c.code AS course_code, c.title AS course_title, u.name AS uploader_name, u.email AS uploader_email
      FROM resources r JOIN courses c ON c.id = r.course_id LEFT JOIN users u ON u.id = r.uploader_id
      WHERE r.status = ? ORDER BY r.created_at ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT 200`, status);
    res.json(rows.map((row) => ({
      ...publicResource(row, req.user),
      course_code: row.course_code,
      course_title: row.course_title,
      uploader_email: row.uploader_email,
    })));
  });

  r.post('/admin/resources/:id/status', requireAdmin, async (req, res) => {
    const status = req.body?.status;
    if (!['approved', 'rejected', 'pending'].includes(status)) throw new HttpError(400, 'Invalid status.');
    const { changes } = await db.run('UPDATE resources SET status = ?, reviewed_at = ? WHERE id = ?',
      status, Date.now(), toId(req.params.id));
    if (!changes) throw new HttpError(404, 'Not found.');
    res.json({ ok: true });
  });

  r.get('/admin/stats', requireAdmin, async (_req, res) => {
    const one = async (sql) => (await db.get(sql)).n;
    res.json({
      users: await one('SELECT COUNT(*) AS n FROM users'),
      onboarded: await one('SELECT COUNT(DISTINCT user_id) AS n FROM user_courses'),
      courses: await one('SELECT COUNT(*) AS n FROM courses'),
      approved: await one("SELECT COUNT(*) AS n FROM resources WHERE status = 'approved'"),
      pending: await one("SELECT COUNT(*) AS n FROM resources WHERE status = 'pending'"),
      downloads: await one('SELECT COALESCE(SUM(downloads), 0) AS n FROM resources'),
    });
  });

  r.post('/admin/courses', requireAdmin, async (req, res) => {
    const code = cleanText(req.body?.code, { max: 12, required: true, field: 'Code' }).toUpperCase().replace(/\s/g, '');
    if (!/^[A-Z]{2,4}\d{3,4}[A-Z]?$/.test(code)) throw new HttpError(400, 'Course code looks like CS2001.');
    const title = cleanText(req.body?.title, { max: 120, required: true, field: 'Title' });
    const ch = req.body?.credit_hours ? Number(req.body.credit_hours) : null;
    if (ch !== null && (!Number.isInteger(ch) || ch < 0 || ch > 6)) throw new HttpError(400, 'Credit hours must be 0–6.');
    let streamId = null, sem = null;
    if (req.body?.stream_id) {
      streamId = toId(req.body.stream_id);
      sem = Number(req.body.semester);
      if (!Number.isInteger(sem) || sem < 1 || sem > 8) throw new HttpError(400, 'Semester must be 1–8.');
      if (!(await db.get('SELECT 1 AS x FROM streams WHERE id = ?', streamId))) throw new HttpError(400, 'Unknown stream.');
    }
    if (await db.get('SELECT 1 AS x FROM courses WHERE code = ?', code)) throw new HttpError(409, `${code} already exists.`);
    const courseId = await db.tx(async (t) => {
      const { id } = await t.get('INSERT INTO courses (code, title, credit_hours) VALUES (?, ?, ?) RETURNING id', code, title, ch);
      if (streamId) await t.run('INSERT INTO stream_courses (stream_id, course_id, semester) VALUES (?, ?, ?)', streamId, id, sem);
      return id;
    });
    res.status(201).json({ id: courseId, code, title, credit_hours: ch });
  });

  return r;
}
