-- 놀이터 > 공략 유튜브 (조회수 5,000+ 최신 로스트아크 공략 영상 + AI 분석 정리)
CREATE TABLE IF NOT EXISTS youtube_guides (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  channel_name TEXT NOT NULL DEFAULT '',
  view_count INTEGER NOT NULL DEFAULT 0,
  view_text TEXT NOT NULL DEFAULT '',
  published_text TEXT NOT NULL DEFAULT '',
  description_snippet TEXT NOT NULL DEFAULT '',
  thumbnail_url TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  summary_headline TEXT NOT NULL DEFAULT '',
  summary_json TEXT NOT NULL DEFAULT '{}',
  fetched_date TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_youtube_guides_date ON youtube_guides(fetched_date DESC, view_count DESC);
