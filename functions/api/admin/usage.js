import { isAdminRequest } from '../../../lib/auth.js';
import { requireDb } from '../../../lib/store.js';

const DEFAULT_EMAIL = 'minkyun93@gmail.com';
const DEFAULT_WARN_PCT = 90;

// Cloudflare 무료 티어 기준
const LIMITS = {
  d1StorageBytes: 5 * 1024 * 1024 * 1024, // 5 GB
  d1ReadsMonthly: 5_000_000_000, // 5B rows read / month (paid/approx note) or 5M/day free
  d1ReadsDailyFree: 5_000_000,
  d1WritesDailyFree: 100_000,
  r2StorageBytes: 10 * 1024 * 1024 * 1024, // 10 GB / month
  r2ClassAMonthly: 1_000_000,
  r2ClassBMonthly: 10_000_000,
  pagesReqDailyFree: 100_000,
  aiCallsDailyFree: 1_500, // Gemini Flash 무료 일일 요청 기준 참고치
};

async function ensureSettingsTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS admin_alert_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        alert_email TEXT NOT NULL DEFAULT '${DEFAULT_EMAIL}',
        warn_pct INTEGER NOT NULL DEFAULT ${DEFAULT_WARN_PCT},
        last_alert_at TEXT,
        updated_at TEXT DEFAULT (datetime('now'))
      )`
    )
    .run();
  await db
    .prepare(
      `INSERT OR IGNORE INTO admin_alert_settings (id, alert_email, warn_pct) VALUES (1, ?, ?)`
    )
    .bind(DEFAULT_EMAIL, DEFAULT_WARN_PCT)
    .run();
}

async function getSettings(db) {
  await ensureSettingsTable(db);
  const row = await db
    .prepare('SELECT alert_email, warn_pct, last_alert_at FROM admin_alert_settings WHERE id = 1')
    .first();
  return {
    alert_email: row?.alert_email || DEFAULT_EMAIL,
    warn_pct: Number(row?.warn_pct || DEFAULT_WARN_PCT),
    last_alert_at: row?.last_alert_at || null,
  };
}

async function sendAlertEmail(env, { to, subject, text, html }) {
  if (env?.RESEND_API_KEY) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.RESEND_FROM || '간식창고 알림 <onboarding@resend.dev>',
        to: [to],
        subject,
        text,
        html,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, provider: 'resend', error: data.message || `HTTP ${res.status}` };
    }
    return { ok: true, provider: 'resend', id: data.id || '' };
  }
  return {
    ok: false,
    provider: 'none',
    error: 'RESEND_API_KEY 환경변수가 아직 설정되지 않았습니다. Cloudflare Pages 환경변수에 RESEND_API_KEY를 추가하면 자동 메일이 발송됩니다.',
  };
}

async function collectUsageStats(env, db) {
  // 1) D1 실측 용량 및 테이블별 행 수
  const tableNames = [
    'members',
    'characters',
    'parties',
    'party_slots',
    'users',
    'user_sessions',
    'daily_todos',
    'youtube_guides',
    'album_photos',
    'user_sub_accounts',
    'user_hidden_chars',
  ];
  const tableCounts = {};
  let totalRows = 0;
  for (const t of tableNames) {
    try {
      const r = await db.prepare(`SELECT COUNT(*) AS cnt FROM ${t}`).first();
      const cnt = Number(r?.cnt || 0);
      tableCounts[t] = cnt;
      totalRows += cnt;
    } catch {
      tableCounts[t] = null;
    }
  }

  let d1Bytes = 0;
  try {
    const pc = await db.prepare('PRAGMA page_count').first();
    const ps = await db.prepare('PRAGMA page_size').first();
    d1Bytes = Number(pc?.page_count || 0) * Number(ps?.page_size || 4096);
  } catch {
    d1Bytes = totalRows * 1024;
  }

  // 2) R2 실측 파일 수 & 총 용량
  let r2Objects = 0;
  let r2Bytes = 0;
  let r2Bound = Boolean(env?.ALBUM_BUCKET);
  let r2Truncated = false;
  if (r2Bound) {
    try {
      let cursor = undefined;
      for (let i = 0; i < 5; i++) {
        const listed = await env.ALBUM_BUCKET.list({ limit: 1000, cursor });
        for (const obj of listed.objects || []) {
          r2Objects++;
          r2Bytes += Number(obj.size || 0);
        }
        if (listed.truncated && listed.cursor) {
          cursor = listed.cursor;
        } else {
          break;
        }
        if (i === 4 && listed.truncated) r2Truncated = true;
      }
    } catch {
      r2Bound = false;
    }
  }

  // 3) Pages/Functions (R1 표기 대응) 예상 일일 요청량
  const activeUsers = Math.max(1, Number(tableCounts.users || 1));
  const estDailyReq = activeUsers * 180 + Number(tableCounts.album_photos || 0) * 10;

  // 4) Gemini AI 사용량 (ai_usage_logs 실측)
  let aiTodayCalls = 0;
  let aiTodayTokens = 0;
  let aiMonthCalls = 0;
  let aiMonthTokens = 0;
  let aiByFeature = [];
  try {
    const [todayRes, monthRes, featRes] = await Promise.all([
      db
        .prepare(
          `SELECT COUNT(*) AS calls, COALESCE(SUM(total_tokens), 0) AS tokens
           FROM ai_usage_logs
           WHERE date(created_at) = date('now')`
        )
        .first(),
      db
        .prepare(
          `SELECT COUNT(*) AS calls, COALESCE(SUM(total_tokens), 0) AS tokens
           FROM ai_usage_logs
           WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')`
        )
        .first(),
      db
        .prepare(
          `SELECT feature, COUNT(*) AS calls, COALESCE(SUM(total_tokens), 0) AS tokens
           FROM ai_usage_logs
           WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')
           GROUP BY feature
           ORDER BY calls DESC`
        )
        .all(),
    ]);
    aiTodayCalls = Number(todayRes?.calls || 0);
    aiTodayTokens = Number(todayRes?.tokens || 0);
    aiMonthCalls = Number(monthRes?.calls || 0);
    aiMonthTokens = Number(monthRes?.tokens || 0);
    aiByFeature = featRes?.results || [];
  } catch {}

  const d1Pct = Math.min(100, (d1Bytes / LIMITS.d1StorageBytes) * 100);
  const r2Pct = Math.min(100, (r2Bytes / LIMITS.r2StorageBytes) * 100);
  const pagesPct = Math.min(100, (estDailyReq / LIMITS.pagesReqDailyFree) * 100);
  const aiPct = Math.min(100, (aiTodayCalls / LIMITS.aiCallsDailyFree) * 100);

  return {
    pages: {
      label: 'Pages / Functions (요청량 예상)',
      estDailyReq,
      limitDailyReq: LIMITS.pagesReqDailyFree,
      pct: Number(pagesPct.toFixed(2)),
    },
    d1: {
      label: 'D1 Database (laorskt-db)',
      bytes: d1Bytes,
      limitBytes: LIMITS.d1StorageBytes,
      pct: Number(d1Pct.toFixed(3)),
      totalRows,
      tableCounts,
      readsDailyFree: LIMITS.d1ReadsDailyFree,
      writesDailyFree: LIMITS.d1WritesDailyFree,
    },
    r2: {
      label: 'R2 Storage (laorskt-album)',
      bound: r2Bound,
      objects: r2Objects,
      bytes: r2Bytes,
      truncated: r2Truncated,
      limitBytes: LIMITS.r2StorageBytes,
      pct: Number(r2Pct.toFixed(3)),
      classAFree: LIMITS.r2ClassAMonthly,
      classBFree: LIMITS.r2ClassBMonthly,
    },
    ai: {
      label: 'Gemini AI (실측 호출/토큰)',
      configured: Boolean(env?.GEMINI_API_KEY),
      todayCalls: aiTodayCalls,
      todayTokens: aiTodayTokens,
      monthCalls: aiMonthCalls,
      monthTokens: aiMonthTokens,
      limitDailyCalls: LIMITS.aiCallsDailyFree,
      pct: Number(aiPct.toFixed(2)),
      byFeature: aiByFeature,
    },
    maxPct: Number(Math.max(d1Pct, r2Pct, pagesPct, aiPct).toFixed(2)),
  };
}

function buildAlertMail(stats, settings) {
  const fmtMb = (b) => `${(b / (1024 * 1024)).toFixed(2)} MB`;
  const subject = `[간식창고 경고] Cloudflare 사용량 ${stats.maxPct}% 도달 (임계치 ${settings.warn_pct}%)`;
  const text = [
    `간식창고 Cloudflare 사용량 알림`,
    ``,
    `- 위험 기준: ${settings.warn_pct}%`,
    `- 현재 최고치: ${stats.maxPct}%`,
    ``,
    `1) Pages / Functions (예상): 일 ${stats.pages.estDailyReq.toLocaleString()} / ${stats.pages.limitDailyReq.toLocaleString()} req (${stats.pages.pct}%)`,
    `2) D1 (laorskt-db): ${fmtMb(stats.d1.bytes)} / 5 GB (${stats.d1.pct}%) · 총 ${stats.d1.totalRows}행`,
    `3) R2 (laorskt-album): ${fmtMb(stats.r2.bytes)} / 10 GB (${stats.r2.pct}%) · 파일 ${stats.r2.objects}개`,
    ``,
    `확인: https://laorskt.pages.dev/admin-usage`,
  ].join('\n');
  const html = `<pre style="font-family:sans-serif;line-height:1.6;">${text}</pre>`;
  return { subject, text, html };
}

export async function onRequestGet({ env, request }) {
  const isAdmin = await isAdminRequest(request, env);
  if (!isAdmin) {
    return Response.json({ error: '관리자 권한이 필요합니다.' }, { status: 401 });
  }
  const db = requireDb(env);
  if (!db) return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });

  const [settings, stats] = await Promise.all([getSettings(db), collectUsageStats(env, db)]);
  const isWarning = stats.maxPct >= settings.warn_pct;
  let autoAlertResult = null;

  // 임계치(기본 90%) 이상이고 최근 6시간 내 발송 이력이 없으면 자동 메일 발송 시도
  if (isWarning && env?.RESEND_API_KEY) {
    const lastMs = settings.last_alert_at ? new Date(`${settings.last_alert_at}Z`).getTime() : 0;
    if (!lastMs || Date.now() - lastMs > 6 * 60 * 60 * 1000) {
      const mail = buildAlertMail(stats, settings);
      autoAlertResult = await sendAlertEmail(env, { to: settings.alert_email, ...mail });
      if (autoAlertResult.ok) {
        await db
          .prepare(`UPDATE admin_alert_settings SET last_alert_at = datetime('now') WHERE id = 1`)
          .run();
      }
    }
  }

  return Response.json({
    ok: true,
    checkedAt: new Date().toISOString(),
    hasResendKey: Boolean(env?.RESEND_API_KEY),
    settings,
    stats,
    isWarning,
    autoAlertResult,
  });
}

export async function onRequestPost({ env, request }) {
  const isAdmin = await isAdminRequest(request, env);
  if (!isAdmin) {
    return Response.json({ error: '관리자 권한이 필요합니다.' }, { status: 401 });
  }
  const db = requireDb(env);
  if (!db) return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  await ensureSettingsTable(db);

  if (body.action === 'save_config') {
    const email = String(body.alert_email || DEFAULT_EMAIL).trim() || DEFAULT_EMAIL;
    const warnPct = Math.max(10, Math.min(100, Number(body.warn_pct) || DEFAULT_WARN_PCT));
    await db
      .prepare(
        `UPDATE admin_alert_settings SET alert_email = ?, warn_pct = ?, updated_at = datetime('now') WHERE id = 1`
      )
      .bind(email, warnPct)
      .run();
    const settings = await getSettings(db);
    return Response.json({ ok: true, settings });
  }

  if (body.action === 'test_email') {
    const [settings, stats] = await Promise.all([getSettings(db), collectUsageStats(env, db)]);
    const mail = buildAlertMail(stats, settings);
    const result = await sendAlertEmail(env, {
      to: settings.alert_email,
      subject: `[간식창고 테스트] ${mail.subject}`,
      text: mail.text,
      html: mail.html,
    });
    if (result.ok) {
      await db
        .prepare(`UPDATE admin_alert_settings SET last_alert_at = datetime('now') WHERE id = 1`)
        .run();
    }
    return Response.json({ ok: result.ok, result }, { status: result.ok ? 200 : 400 });
  }

  return Response.json({ error: '지원하지 않는 요청입니다.' }, { status: 400 });
}
