CREATE TABLE IF NOT EXISTS social_imports (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL CHECK (platform IN ('facebook')),
  page_id TEXT NOT NULL,
  external_post_id TEXT NOT NULL,
  external_url TEXT,
  article_id TEXT REFERENCES articles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'imported', 'skipped', 'failed')),
  error_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (platform, external_post_id)
);

CREATE INDEX IF NOT EXISTS idx_social_imports_article_id
  ON social_imports(article_id);
