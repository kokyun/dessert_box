-- 초기 스키마 (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nickname TEXT NOT NULL UNIQUE,
  main_character_name TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS characters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER,
  server_name TEXT NOT NULL,
  character_name TEXT NOT NULL UNIQUE,
  character_class_name TEXT NOT NULL,
  character_level INTEGER NOT NULL DEFAULT 0,
  item_avg_level TEXT NOT NULL DEFAULT '0.00',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL
);
