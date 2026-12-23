import { createParty, listPartiesByWeek, requireDb } from '../../../lib/store.js';
import { getLostArkWeekKey } from '../../../lib/week.js';

export async function onRequestGet({ env, request }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }
  const url = new URL(request.url);
  const weekKey = url.searchParams.get('week') || getLostArkWeekKey();
  const parties = await listPartiesByWeek(db, weekKey);
  return Response.json({ weekKey, parties });
}

export async function onRequestPost({ env, request }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 JSON 요청입니다.' }, { status: 400 });
  }

  const raidName = String(body.raid_name || body.raidName || '').trim();
  if (!raidName) {
    return Response.json({ error: '레이드명이 필요합니다.' }, { status: 400 });
  }

  const party = await createParty(db, {
    week_key: body.week_key || body.weekKey || getLostArkWeekKey(),
    raid_name: raidName,
    difficulty: String(body.difficulty || '하드').trim(),
    title: String(body.title || '1공대').trim(),
    scheduled_at: String(body.scheduled_at || body.scheduledAt || '').trim(),
    note: String(body.note || '').trim(),
    max_size: Number(body.max_size || body.maxSize || 8),
  });

  return Response.json({ ok: true, party }, { status: 201 });
}
