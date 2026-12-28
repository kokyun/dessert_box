-- 회원별 숨김(비활성화) 캐릭터 및 부계정(2번째 로아 계정) 연동 테이블
CREATE TABLE IF NOT EXISTS user_hidden_chars (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, character_name)
);

CREATE TABLE IF NOT EXISTS user_sub_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT '부계정',
  main_character_name TEXT NOT NULL,
  member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_user_sub_accounts_user ON user_sub_accounts(user_id);
