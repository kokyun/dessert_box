import { getCurrentUser } from '../../lib/auth.js';
import { listMembersWithCharacters, listPartiesByWeek, requireDb } from '../../lib/store.js';
import { getLostArkWeekKey } from '../../lib/week.js';

export const DAILY_TASKS = [
  { key: 'chaos', label: '쿠르잔 전선 / 카던' },
  { key: 'guardian', label: '가디언 토벌' },
  { key: 'epona', label: '에포나 의뢰' },
  { key: 'guild', label: '길드 출석 · 기부' },
];

// 로스트아크 일일 초기화 기준(매일 오전 06:00 KST)
export function getKstDayKey(date = new Date()) {
  const kstMs = date.getTime() + 9 * 60 * 60 * 1000 - 6 * 60 * 60 * 1000;
  const shifted = new Date(kstMs);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function onRequestGet({ env, request }) {
  const user = await getCurrentUser(request, env);
  if (!user) {
    return Response.json({ error: '로그인이 필요합니다.', code: 'UNAUTHORIZED' }, { status: 401 });
  }
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });
  }

  const dayKey = getKstDayKey();
  const weekKey = getLostArkWeekKey();
  const members = await listMembersWithCharacters(db);
  const member = members.find((m) => m.id === user.member_id) || null;
  const parties = await listPartiesByWeek(db, weekKey);

  // 저장된 오늘 할일 체크 상태 로드
  const todoRes = await db
    .prepare('SELECT character_name, task_key, is_done FROM daily_todos WHERE user_id = ? AND day_key = ?')
    .bind(user.id, dayKey)
    .all();

  const doneMap = new Map();
  for (const r of todoRes.results || []) {
    doneMap.set(`${r.character_name}::${r.task_key}`, Boolean(r.is_done));
  }

  // 본인 원정대 캐릭터별 이번주 배정 레이드 매핑
  const characters = (member?.characters || []).map((c) => {
    const assignedRaids = [];
    for (const p of parties) {
      const slot = (p.slots || []).find((s) => s.character_name === c.character_name);
      if (slot) {
        assignedRaids.push({
          party_id: p.id,
          raid_name: p.raid_name,
          difficulty: p.difficulty,
          title: p.title,
          max_size: p.max_size,
          role: slot.role,
          is_cleared: Boolean(p.is_cleared),
        });
      }
    }
    const tasks = DAILY_TASKS.map((t) => ({
      ...t,
      is_done: Boolean(doneMap.get(`${c.character_name}::${t.key}`)),
    }));
    return {
      character_name: c.character_name,
      character_class_name: c.character_class_name,
      server_name: c.server_name,
      item_avg_level: c.item_avg_level,
      combat_power: c.combat_power,
      assignedRaids,
      tasks,
    };
  });

  return Response.json({
    dayKey,
    weekKey,
    dailyTasksMeta: DAILY_TASKS,
    member: member ? { id: member.id, nickname: member.nickname, main_character_name: member.main_character_name } : null,
    characters,
  });
}

export async function onRequestPost({ env, request }) {
  const user = await getCurrentUser(request, env);
  if (!user) {
    return Response.json({ error: '로그인이 필요합니다.', code: 'UNAUTHORIZED' }, { status: 401 });
  }
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const characterName = String(body.character_name || '').trim();
  const taskKey = String(body.task_key || '').trim();
  const isDone = body.is_done ? 1 : 0;
  const dayKey = getKstDayKey();

  if (!characterName || !DAILY_TASKS.some((t) => t.key === taskKey)) {
    return Response.json({ error: '유효하지 않은 할일 항목입니다.' }, { status: 400 });
  }

  await db
    .prepare(
      `INSERT INTO daily_todos (user_id, day_key, character_name, task_key, is_done, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, day_key, character_name, task_key) DO UPDATE SET
         is_done = excluded.is_done,
         updated_at = datetime('now')`
    )
    .bind(user.id, dayKey, characterName, taskKey, isDone)
    .run();

  return Response.json({ ok: true, dayKey, character_name: characterName, task_key: taskKey, is_done: Boolean(isDone) });
}
