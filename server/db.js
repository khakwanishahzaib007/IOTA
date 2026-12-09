import { DatabaseSync } from 'node:sqlite';
import { COURSES, DEPARTMENTS } from './seed-data.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS departments (
  id          INTEGER PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT,
  position    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS streams (
  id            INTEGER PRIMARY KEY,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  code          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  position      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS courses (
  id           INTEGER PRIMARY KEY,
  code         TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  credit_hours INTEGER
);

CREATE TABLE IF NOT EXISTS stream_courses (
  stream_id INTEGER NOT NULL REFERENCES streams(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  semester  INTEGER NOT NULL,
  PRIMARY KEY (stream_id, course_id)
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT,
  campus        TEXT,
  department_id INTEGER REFERENCES departments(id),
  stream_id     INTEGER REFERENCES streams(id),
  is_admin      INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE IF NOT EXISTS user_courses (
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, course_id)
);

CREATE TABLE IF NOT EXISTS otps (
  email      TEXT PRIMARY KEY,
  code_hash  TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  sent_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS otp_log (
  email   TEXT NOT NULL,
  sent_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS otp_log_email ON otp_log(email, sent_at);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS resources (
  id          INTEGER PRIMARY KEY,
  course_id   INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  uploader_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  type        TEXT NOT NULL CHECK (type IN ('lecture','notes','past_paper','other')),
  title       TEXT NOT NULL,
  description TEXT,
  exam        TEXT,
  term        TEXT,
  year        INTEGER,
  instructor  TEXT,
  url         TEXT,
  file_key    TEXT,
  file_name   TEXT,
  file_size   INTEGER,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  downloads   INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS resources_course ON resources(course_id, status);
CREATE INDEX IF NOT EXISTS resources_status ON resources(status, created_at);
`;

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  seedCatalog(db);
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function seedCatalog(db) {
  const upsertCourse = db.prepare(`
    INSERT INTO courses (code, title, credit_hours) VALUES (?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET title = excluded.title, credit_hours = excluded.credit_hours`);
  const upsertDept = db.prepare(`
    INSERT INTO departments (slug, name, description, position) VALUES (?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET name = excluded.name, description = excluded.description, position = excluded.position`);
  const deptId = db.prepare('SELECT id FROM departments WHERE slug = ?');
  const upsertStream = db.prepare(`
    INSERT INTO streams (department_id, code, name, position) VALUES (?, ?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET department_id = excluded.department_id, name = excluded.name, position = excluded.position`);
  const streamId = db.prepare('SELECT id FROM streams WHERE code = ?');
  const courseId = db.prepare('SELECT id FROM courses WHERE code = ?');
  const upsertStreamCourse = db.prepare(`
    INSERT INTO stream_courses (stream_id, course_id, semester) VALUES (?, ?, ?)
    ON CONFLICT(stream_id, course_id) DO UPDATE SET semester = excluded.semester`);

  tx(db, () => {
    for (const [code, [title, ch]] of Object.entries(COURSES)) upsertCourse.run(code, title, ch);
    DEPARTMENTS.forEach((d, di) => {
      upsertDept.run(d.slug, d.name, d.description, di);
      const did = deptId.get(d.slug).id;
      d.streams.forEach((s, si) => {
        upsertStream.run(did, s.code, s.name, si);
        const sid = streamId.get(s.code).id;
        for (const [sem, codes] of Object.entries(s.semesters)) {
          for (const code of codes) {
            const c = courseId.get(code);
            if (!c) throw new Error(`Seed error: stream ${s.code} references unknown course ${code}`);
            upsertStreamCourse.run(sid, c.id, Number(sem));
          }
        }
      });
    });
  });
}
