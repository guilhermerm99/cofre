CREATE TABLE players (
  user_id    TEXT PRIMARY KEY,
  username   TEXT NOT NULL,
  avatar     TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE runs (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL,
  seed         INTEGER NOT NULL,
  started_at   INTEGER NOT NULL,
  finished_at  INTEGER,
  score        INTEGER,
  safes        INTEGER,
  status       TEXT NOT NULL CHECK (status IN ('open', 'done', 'rejected', 'abandoned')),
  presses_hash TEXT
);

CREATE INDEX runs_user_started ON runs(user_id, started_at);
CREATE INDEX runs_status_score ON runs(status, score DESC);
