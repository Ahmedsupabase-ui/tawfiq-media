INSERT OR IGNORE INTO roles(code, name) VALUES ('publisher', 'ناشر');
CREATE TABLE IF NOT EXISTS staff_numbers (
  number TEXT PRIMARY KEY NOT NULL CHECK(length(number) BETWEEN 4 AND 15 AND number NOT GLOB '*[^0-9]*'),
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE
);
