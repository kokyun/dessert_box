-- 부계정으로 병합된 캐릭터를 정확히 식별하고 연결 해제 시 즉시 삭제/비활성화하기 위한 컬럼
ALTER TABLE characters ADD COLUMN sub_account_id INTEGER;
CREATE INDEX IF NOT EXISTS idx_characters_sub_account_id ON characters(sub_account_id);
