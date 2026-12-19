CREATE TABLE IF NOT EXISTS social_integrations (
  platform TEXT PRIMARY KEY CHECK (platform IN ('facebook')),
  app_id TEXT,
  app_secret_cipher TEXT,
  app_secret_iv TEXT,
  page_id TEXT,
  page_name TEXT,
  page_token_cipher TEXT,
  page_token_iv TEXT,
  status TEXT NOT NULL DEFAULT 'not_connected'
    CHECK (status IN ('not_connected', 'connected')),
  connected_at TEXT,
  last_sync_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS social_oauth_states (
  state_hash TEXT PRIMARY KEY,
  actor_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_social_oauth_states_expires_at
  ON social_oauth_states(expires_at);
