-- Secret Santa: esquema inicial (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS events (
  id          TEXT PRIMARY KEY,                -- id público (va en el enlace de invitación)
  admin_hash  TEXT NOT NULL UNIQUE,            -- SHA-256 del token del organizador
  config      TEXT NOT NULL,                   -- JSON: nombre, fecha, monto, campos, colores...
  status      TEXT NOT NULL DEFAULT 'open'
              CHECK (status IN ('open', 'closed', 'drawn')),
  drawn_at    TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS participants (
  id           TEXT PRIMARY KEY,
  event_id     TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,           -- SHA-256 del token del enlace personal
  name         TEXT NOT NULL,
  contact      TEXT NOT NULL DEFAULT '',
  color        TEXT NOT NULL DEFAULT '#e4572e',
  answers      TEXT NOT NULL DEFAULT '{}',     -- JSON: lista de deseos, la llena el propio participante
  exclude      TEXT NOT NULL DEFAULT '[]',     -- JSON: ids con los que no puede tocarle (lo define el organizador)
  assigned_to  TEXT,                           -- id de a quién le regala; nunca se expone al organizador
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_participants_event ON participants (event_id, created_at);
