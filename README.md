# laorskt

로스트아크 소규모(5인) 웹 앱 — **Cloudflare Pages + Functions + D1** 기반 레포입니다.

## 구조

```text
laorskt/
├── public/                 # 정적 프론트엔드 (HTML/CSS/JS)
├── functions/
│   └── api/
│       ├── health.js       # DB/환경변수 상태 확인 (/api/health)
│       └── roster/[name].js # 로스트아크 원정대 조회 프록시 (/api/roster/:name)
├── migrations/
│   └── 0001_init.sql       # D1 초기 테이블 스키마
├── wrangler.toml           # Cloudflare Pages + D1 설정
├── .dev.vars.example       # 로컬 API 키 환경변수 예시
└── package.json
```

## 로컬 실행

1. `.dev.vars.example`을 `.dev.vars`로 복사하고 `LOSTARK_API_KEY`를 입력합니다.
   ```bash
   cp .dev.vars.example .dev.vars
   ```
2. 로컬 D1 DB에 스키마를 적용합니다.
   ```bash
   npm run db:init:local
   ```
3. 로컬 서버를 실행합니다.
   ```bash
   npm run dev
   ```

## Cloudflare 배포

1. Cloudflare 로그인
   ```bash
   npx wrangler login
   ```
2. D1 데이터베이스 생성 후 출력된 `database_id`를 `wrangler.toml`에 입력
   ```bash
   npx wrangler d1 create laorskt-db
   ```
3. 원격 D1 스키마 적용
   ```bash
   npm run db:init:remote
   ```
4. Cloudflare Pages 프로젝트 생성 및 배포 (또는 GitHub 레포 연동)
   ```bash
   npx wrangler pages project create laorskt
   npm run deploy
   ```
5. Cloudflare 대시보드 → Pages 프로젝트 → **Settings → Environment variables**에서 `LOSTARK_API_KEY`를 Secret으로 등록합니다.
