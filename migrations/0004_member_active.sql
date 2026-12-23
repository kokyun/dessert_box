-- 원정대 파티 편성 포함 여부 ON/OFF 토글 컬럼 (기본값 1 = 포함)
ALTER TABLE members ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
