-- OpenBanner schema. Timestamps are Unix milliseconds. D1 enforces foreign keys.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  google_sub TEXT UNIQUE,          -- NULL for anonymous overlay-hosting accounts
  email TEXT,
  display_name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,        -- SHA-256 of the cookie value
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);

CREATE TABLE oauth_states (
  state_hash TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('login', 'youtube')),
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE channels (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  youtube_channel_id TEXT NOT NULL,
  channel_title TEXT NOT NULL,
  thumbnail_url TEXT,
  encrypted_access_token TEXT,     -- AES-GCM; NULL once access is revoked
  encrypted_refresh_token TEXT,
  token_expiry INTEGER,
  scopes TEXT NOT NULL DEFAULT '',
  subscriber_count INTEGER,        -- as rounded by YouTube; purged after 30 days
  stats_fetched_at INTEGER,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, youtube_channel_id)
);

CREATE TABLE designs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('banner', 'overlay')),
  design_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX designs_user ON designs(user_id, updated_at DESC);

CREATE TABLE assets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  data BLOB,                       -- NULL when the bytes are in R2
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, sha256)
);

CREATE TABLE goals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  current_value INTEGER NOT NULL CHECK (current_value >= 0),
  target_value INTEGER NOT NULL CHECK (target_value > 0),
  update_mode TEXT NOT NULL DEFAULT 'manual' CHECK (update_mode IN ('manual', 'youtube')),
  channel_id TEXT REFERENCES channels(id) ON DELETE SET NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX goals_user ON goals(user_id);

CREATE TABLE overlays (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_id TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  source_design_id TEXT,           -- editor design it came from (may be browser-local)
  name TEXT NOT NULL,
  design_json TEXT NOT NULL,
  public_token TEXT NOT NULL UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX overlays_user ON overlays(user_id);

CREATE TABLE update_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL UNIQUE REFERENCES channels(id) ON DELETE CASCADE,
  design_id TEXT NOT NULL REFERENCES designs(id) ON DELETE CASCADE,
  interval_minutes INTEGER NOT NULL CHECK (interval_minutes >= 60),
  enabled INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'idle',
  last_attempt INTEGER,
  last_success INTEGER,
  error_message TEXT,
  failures INTEGER NOT NULL DEFAULT 0,
  next_run_at INTEGER,
  last_hash TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX update_jobs_due ON update_jobs(enabled, next_run_at);

CREATE TABLE update_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
  source TEXT NOT NULL CHECK (source IN ('manual', 'auto')),
  message TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX update_history_user ON update_history(user_id, created_at DESC);

-- YouTube Data API units spent per Pacific-time day.
CREATE TABLE quota_usage (
  day TEXT PRIMARY KEY,
  units INTEGER NOT NULL
);
