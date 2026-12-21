-- Organizadores con cuenta de Google y sesiones. Los participantes siguen sin cuenta.

CREATE TABLE IF NOT EXISTS users (
  id             TEXT PRIMARY KEY,
  google_sub     TEXT NOT NULL UNIQUE,         -- identificador estable de Google
  email          TEXT NOT NULL,
  name           TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL,
  last_login_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash     TEXT PRIMARY KEY,                -- SHA-256 del valor de la cookie
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

-- Dueño del intercambio (NULL en los creados solo con enlace de organizador).
ALTER TABLE events ADD COLUMN owner_id TEXT REFERENCES users(id);
CREATE INDEX IF NOT EXISTS idx_events_owner ON events (owner_id, created_at);
