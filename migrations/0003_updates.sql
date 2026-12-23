-- 수요일 업데이트 AI 요약 게시판 테이블 (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS update_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  notice_title TEXT NOT NULL,
  notice_date TEXT,
  notice_url TEXT,
  summary_headline TEXT,
  summary_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_update_posts_created ON update_posts(created_at DESC);
