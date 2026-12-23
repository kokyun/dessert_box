import { requireDb } from '../../../lib/store.js';

export async function onRequestGet({ env }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }

  const res = await db
    .prepare(
      'SELECT id, notice_title, notice_date, notice_url, summary_headline, summary_json, created_at FROM update_posts ORDER BY id DESC LIMIT 30'
    )
    .all();

  const posts = (res.results || []).map((row) => {
    let summary = {};
    try {
      summary = JSON.parse(row.summary_json || '{}');
    } catch {
      summary = {};
    }
    return {
      id: row.id,
      notice_title: row.notice_title,
      notice_date: row.notice_date,
      notice_url: row.notice_url,
      summary_headline: row.summary_headline,
      created_at: row.created_at,
      summary,
    };
  });

  return Response.json({ posts });
}
