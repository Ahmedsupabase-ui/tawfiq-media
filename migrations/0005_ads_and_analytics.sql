-- Advertising inventory and privacy-conscious aggregate analytics
CREATE TABLE IF NOT EXISTS ads (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
 target_url TEXT NOT NULL, placement TEXT NOT NULL CHECK(placement IN ('home_top','home_mid','news_top','article_bottom','footer')),
 alt_ar TEXT, alt_fr TEXT, status TEXT NOT NULL DEFAULT 'paused' CHECK(status IN ('active','paused')),
 starts_at TEXT, ends_at TEXT, sort_order INTEGER NOT NULL DEFAULT 100,
 impressions_count INTEGER NOT NULL DEFAULT 0, clicks_count INTEGER NOT NULL DEFAULT 0,
 created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_ads_placement_status_dates ON ads(placement,status,starts_at,ends_at,sort_order);
CREATE TABLE IF NOT EXISTS page_views (
 view_date TEXT NOT NULL, page_path TEXT NOT NULL, language TEXT NOT NULL CHECK(language IN ('ar','fr')),
 views INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(view_date,page_path,language)
);
CREATE INDEX IF NOT EXISTS idx_page_views_date ON page_views(view_date);
