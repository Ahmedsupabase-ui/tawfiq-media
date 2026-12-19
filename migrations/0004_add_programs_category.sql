-- Adds a dedicated editorial category for programs and interviews.
INSERT OR IGNORE INTO categories (id, slug, name_ar, name_fr, sort_order, is_active)
VALUES ('cat-programs', 'programs', 'برامج', 'Émissions', 10, 1);
