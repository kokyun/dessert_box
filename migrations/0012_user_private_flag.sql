-- 프라이빗 회원 구분 컬럼 (0: 퍼블릭 디폴트, 1: 프라이빗 - 내 프로필/내 정보/놀이터만 사용 가능)
ALTER TABLE users ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0;
