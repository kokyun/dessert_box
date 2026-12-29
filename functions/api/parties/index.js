import { getCurrentUser, isAdminRequest } from '../../../lib/auth.js';
import { createParty, listMembersWithCharacters, listPartiesByWeek, requireDb } from '../../../lib/store.js';
import { getLostArkWeekKey } from '../../../lib/week.js';

export async function onRequestGet({ env, request }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }
  const url = new URL(request.url);
  const weekKey = url.searchParams.get('week') || getLostArkWeekKey();
  const [user, isAdmin, parties] = await Promise.all([
    getCurrentUser(request, env).catch(() => null),
    isAdminRequest(request, env).catch(() => false),
    listPartiesByWeek(db, weekKey),
  ]);

  if (user?.is_private && !isAdmin) {
    // 프라이빗 회원은 본인 + imgcom 멤버로만 구성된 파티만 표시
    const imgcomRow = await db
      .prepare("SELECT member_id FROM users WHERE username = 'imgcom' LIMIT 1")
      .first();
    const allowedIds = new Set([user.member_id, imgcomRow?.member_id].filter(Boolean));
    const allMembers = await listMembersWithCharacters(db, { excludeHidden: false, excludePrivate: false });
    const allowedNicks = new Set();
    const allowedChars = new Set();
    for (const m of allMembers) {
      if (!allowedIds.has(m.id)) continue;
      if (m.nickname) allowedNicks.add(m.nickname);
      for (const c of m.characters || []) {
        if (c.character_name) allowedChars.add(c.character_name);
      }
    }
    const scoped = parties.filter((p) => {
      const slots = p.slots || [];
      if (!slots.length) return false;
      return slots.every(
        (sl) => allowedChars.has(sl.character_name) || allowedNicks.has(sl.member_nickname)
      );
    });
    return Response.json({ weekKey, parties: scoped });
  }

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
