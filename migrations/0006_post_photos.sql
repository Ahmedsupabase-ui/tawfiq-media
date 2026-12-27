-- Only committed photos are visible to the public media endpoint.
CREATE TABLE IF NOT EXISTS pending_photos (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS pending_photos_expiry ON pending_photos(created_at);
CREATE TABLE IF NOT EXISTS article_photos (
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL REFERENCES media(id) ON DELETE RESTRICT,
  position INTEGER NOT NULL,
  PRIMARY KEY(article_id,position),
  UNIQUE(article_id, media_id)
);
CREATE INDEX IF NOT EXISTS article_photos_media ON article_photos(media_id);
