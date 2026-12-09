// Database access behind one small async API, so the same routes run on SQLite
// (local / single-server installs) and Postgres (Netlify Database).
//
//   await db.get(sql, ...params)   → first row or undefined
//   await db.all(sql, ...params)   → array of rows
//   await db.run(sql, ...params)   → { changes }
//   await db.tx(async (t) => ...)  → runs on one connection inside BEGIN/COMMIT
//
// SQL uses `?` placeholders and is written to be valid in both dialects.
import { COURSES, DEPARTMENTS } from './seed-data.js';

const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT,
  position INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS streams (
  id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, title TEXT NOT NULL, credit_hours INTEGER);
CREATE TABLE IF NOT EXISTS stream_courses (
  stream_id INTEGER NOT NULL REFERENCES streams(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  semester INTEGER NOT NULL, PRIMARY KEY (stream_id, course_id));
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT, campus TEXT,
  department_id INTEGER REFERENCES departments(id), stream_id INTEGER REFERENCES streams(id),
  is_admin INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, last_login_at INTEGER);
CREATE TABLE IF NOT EXISTS user_courses (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, course_id));
CREATE TABLE IF NOT EXISTS otps (
  email TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS otp_log (email TEXT NOT NULL, sent_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS otp_log_email ON otp_log(email, sent_at);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS resources (
  id INTEGER PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  uploader_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('lecture','notes','past_paper','other')),
  title TEXT NOT NULL, description TEXT, exam TEXT, term TEXT, year INTEGER, instructor TEXT,
  url TEXT, file_key TEXT, file_name TEXT, file_size INTEGER,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  downloads INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, reviewed_at INTEGER);
CREATE INDEX IF NOT EXISTS resources_course ON resources(course_id, status);
CREATE INDEX IF NOT EXISTS resources_status ON resources(status, created_at);
`;

// ── SQLite ───────────────────────────────────────────────────────────────
export async function openSqlite(file) {
  const { DatabaseSync } = await import('node:sqlite');
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') raw.exec('PRAGMA journal_mode = WAL;');
  raw.exec(SQLITE_SCHEMA);

  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) cache.set(sql, (s = raw.prepare(sql)));
    return s;
  };
  const ops = {
    get: async (sql, ...p) => stmt(sql).get(...p),
    all: async (sql, ...p) => stmt(sql).all(...p),
    run: async (sql, ...p) => ({ changes: Number(stmt(sql).run(...p).changes) }),
  };

  // One connection: while a transaction is open, other callers wait for it so their
  // statements don't land inside it.
  let lock = Promise.resolve();
  const outside = (fn) => async (...a) => { await lock; return fn(...a); };
  const db = {
    kind: 'sqlite',
    get: outside(ops.get),
    all: outside(ops.all),
    run: outside(ops.run),
    async tx(fn) {
      let release;
      const prev = lock;
      lock = new Promise((r) => (release = r));
      await prev;
      raw.exec('BEGIN');
      try {
        const out = await fn(ops);
        raw.exec('COMMIT');
        return out;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      } finally {
        release();
      }
    },
    close: async () => raw.close(),
  };
  await seedCatalog(db);
  return db;
}

// ── Postgres ─────────────────────────────────────────────────────────────
// The schema and catalog live in netlify/database/migrations, applied on deploy.
export async function openPostgres(connectionString) {
  const pg = (await import('pg')).default;
  pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v))); // BIGINT/COUNT → number
  const pool = new pg.Pool({ connectionString, max: 5, idleTimeoutMillis: 30_000 });

  const toPg = (sql) => {
    let i = 0;
    return sql.replace(/\?/g, () => `$${++i}`);
  };
  const over = (q) => ({
    get: async (sql, ...p) => (await q(toPg(sql), p)).rows[0],
    all: async (sql, ...p) => (await q(toPg(sql), p)).rows,
    run: async (sql, ...p) => ({ changes: (await q(toPg(sql), p)).rowCount ?? 0 }),
  });

  return {
    kind: 'postgres',
    ...over((text, values) => pool.query(text, values)),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn(over((text, values) => client.query(text, values)));
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

// ── Catalog seeding ──────────────────────────────────────────────────────
// Idempotent upserts. SQLite runs this on every start; for Postgres the same
// statements are written into a migration by scripts/gen-migrations.mjs.
export function catalogStatements() {
  const out = [];
  for (const [code, [title, ch]] of Object.entries(COURSES)) {
    out.push(['INSERT INTO courses (code, title, credit_hours) VALUES (?, ?, ?) ON CONFLICT(code) DO UPDATE SET title = excluded.title, credit_hours = excluded.credit_hours', code, title, ch]);
  }
  DEPARTMENTS.forEach((d, di) => {
    out.push(['INSERT INTO departments (slug, name, description, position) VALUES (?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET name = excluded.name, description = excluded.description, position = excluded.position', d.slug, d.name, d.description, di]);
    d.streams.forEach((s, si) => {
      out.push(['INSERT INTO streams (department_id, code, name, position) VALUES ((SELECT id FROM departments WHERE slug = ?), ?, ?, ?) ON CONFLICT(code) DO UPDATE SET department_id = excluded.department_id, name = excluded.name, position = excluded.position', d.slug, s.code, s.name, si]);
      for (const [sem, codes] of Object.entries(s.semesters)) {
        for (const code of codes) {
          if (!COURSES[code]) throw new Error(`Seed error: stream ${s.code} references unknown course ${code}`);
          out.push(['INSERT INTO stream_courses (stream_id, course_id, semester) VALUES ((SELECT id FROM streams WHERE code = ?), (SELECT id FROM courses WHERE code = ?), ?) ON CONFLICT(stream_id, course_id) DO UPDATE SET semester = excluded.semester', s.code, code, Number(sem)]);
        }
      }
    });
  });
  return out;
}

async function seedCatalog(db) {
  await db.tx(async (t) => {
    for (const [sql, ...params] of catalogStatements()) await t.run(sql, ...params);
  });
}
