CREATE TABLE IF NOT EXISTS album_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  r2_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL DEFAULT 'image/png',
  filename TEXT,
  caption TEXT DEFAULT '',
  uploader_name TEXT NOT NULL,
  source TEXT DEFAULT 'discord',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_album_photos_created_at ON album_photos(created_at DESC);
