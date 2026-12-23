-- 이번주 레이드 / 파티매칭 테이블 (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS parties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  week_key TEXT NOT NULL,
  raid_name TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT '하드',
  title TEXT NOT NULL,
  scheduled_at TEXT,
  note TEXT,
  max_size INTEGER NOT NULL DEFAULT 8,
  is_cleared INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS party_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_id INTEGER NOT NULL,
  slot_order INTEGER NOT NULL DEFAULT 0,
  team_no INTEGER NOT NULL DEFAULT 1,
  role TEXT NOT NULL DEFAULT '딜러',
  member_nickname TEXT,
  character_name TEXT NOT NULL,
  character_class_name TEXT,
  server_name TEXT,
  item_avg_level TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (party_id) REFERENCES parties(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_parties_week ON parties(week_key);
CREATE INDEX IF NOT EXISTS idx_party_slots_party ON party_slots(party_id);
