CREATE TABLE departments (
  id SERIAL PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT,
  position INTEGER NOT NULL DEFAULT 0);
CREATE TABLE streams (
  id SERIAL PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0);
CREATE TABLE courses (
  id SERIAL PRIMARY KEY, code TEXT NOT NULL UNIQUE, title TEXT NOT NULL, credit_hours INTEGER);
CREATE TABLE stream_courses (
  stream_id INTEGER NOT NULL REFERENCES streams(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  semester INTEGER NOT NULL, PRIMARY KEY (stream_id, course_id));
CREATE TABLE users (
  id SERIAL PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT, campus TEXT,
  department_id INTEGER REFERENCES departments(id), stream_id INTEGER REFERENCES streams(id),
  is_admin INTEGER NOT NULL DEFAULT 0, created_at BIGINT NOT NULL, last_login_at BIGINT);
CREATE TABLE user_courses (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, course_id));
CREATE TABLE otps (
  email TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at BIGINT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0, sent_at BIGINT NOT NULL);
CREATE TABLE otp_log (email TEXT NOT NULL, sent_at BIGINT NOT NULL);
CREATE INDEX otp_log_email ON otp_log(email, sent_at);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL, expires_at BIGINT NOT NULL);
CREATE TABLE resources (
  id SERIAL PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  uploader_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('lecture','notes','past_paper','other')),
  title TEXT NOT NULL, description TEXT, exam TEXT, term TEXT, year INTEGER, instructor TEXT,
  url TEXT, file_key TEXT, file_name TEXT, file_size INTEGER,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  downloads INTEGER NOT NULL DEFAULT 0, created_at BIGINT NOT NULL, reviewed_at BIGINT);
CREATE INDEX resources_course ON resources(course_id, status);
CREATE INDEX resources_status ON resources(status, created_at);
