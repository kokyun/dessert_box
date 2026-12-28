import { getCurrentUser } from '../../lib/auth.js';
import { listMembersWithCharacters, listPartiesByWeek, requireDb } from '../../lib/store.js';
import { getLostArkWeekKey } from '../../lib/week.js';

// 2026-12-23 로스트아크 2부 '신들의 전쟁' 업데이트 기준 일일 / 주간 숙제
export const ROSTER_DAILY_TASKS = [
  {
    key: 'winter_daily',
    label: '페이토 눈꽃 축제 · 일일 퀘스트',
    tag: '~3/17',
    guide:
      '기간: 2026.12.23 ~ 2027.03.17 점검 전\n안내: [이벤트] 눈사람이 전하는 겨울 (원정대 1회)\n위치: 카다룸 제도 / 세이크리아 라사모아 / 해상 낙원 페이토 / 페르마타 / 페스티아 눈사람 NPC\n내용: 일일 퀘스트 완료 시 눈꽃 토큰 획득 → 이벤트 상점에서 마력핵·성장 재료 교환',
  },
  {
    key: 'roulette_30m',
    label: '겨울 눈꽃 페스타 룰렛 · 30분 접속 (1P)',
    tag: '~1/20',
    guide:
      '기간: 2026.12.23 ~ 2027.01.20 점검 전 (수령 ~1/27)\n경로: 게임 내 [모험가 알림판] 이벤트 배너\n내용: 게임 플레이 30분 달성 시 1P 획득 (1P = 룰렛 1회, 하루 최대 3P)\n보상: 상품함 수령 + 누적 횟수 보너스 룰렛',
  },
  {
    key: 'roulette_mission',
    label: '겨울 눈꽃 페스타 룰렛 · 일일 미션 (2P)',
    tag: '~1/20',
    guide:
      '기간: 2026.12.23 ~ 2027.01.20 점검 전 (수령 ~1/27)\n택 1 달성 시 2P 획득:\n• 모험가 의뢰 3회 완료 (아크 부스터 포함)\n• 월드 보스 클리어\n• 모험섬 보상 획득\n• 그림자 레이드 / 어비스 던전 1관문+ 돌파 (동료 모드 포함)',
  },
  { key: 'guild_daily', label: '길드 출석 · 기부', tag: '원정대' },
  { key: 'companion_dispatch', label: '동료 원정대 파견 정산 · 출발 (Alt+-)', tag: '상시' },
  { key: 'lifeskill', label: '생활의 기운 / 영지 파견', tag: '상시' },
];

export const ROSTER_WEEKLY_TASKS = [
  { key: 'world_boss', label: '월드 보스 (세이크리아)', tag: '화·금·일 · 주1회' },
  {
    key: 'golden_compass',
    label: '황금 나침반 보상 수령',
    tag: '수요일 이후 필수',
    guide:
      '지난주 누적 XP 보상을 수요일 초기화 이후 반드시 선택·수령 (미수령 시 소멸).\n수량은 지난주 마지막 접속 종료 시 착용 장비의 보상 전투력 기준!',
  },
  { key: 'adventure_island', label: '모험섬 보상', tag: '주간' },
];

export const CHAR_DAILY_TASKS = [
  { key: 'adv_1', label: '1' },
  { key: 'adv_2', label: '2' },
  { key: 'adv_3', label: '3' },
  { key: 'adv_4', label: '4' },
  { key: 'adv_5', label: '5' },
];

export const CHAR_WEEKLY_TASKS = [
  { key: 'guardian_frontier', label: '가디언 프론티어 (동료 3인 · 최고 단계)' },
  { key: 'raid_belga', label: '벨가' },
  { key: 'raid_serka', label: '세르카' },
  { key: 'raid_cathedral', label: '지평' },
];

const ALL_DAILY_KEYS = new Set([
  ...ROSTER_DAILY_TASKS.map((t) => t.key),
  ...CHAR_DAILY_TASKS.map((t) => t.key),
]);
const ALL_WEEKLY_KEYS = new Set([
  ...ROSTER_WEEKLY_TASKS.map((t) => t.key),
  ...CHAR_WEEKLY_TASKS.map((t) => t.key),
]);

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
  const weekScopeKey = `WEEK:${weekKey}`;

  const members = await listMembersWithCharacters(db);
  const member = members.find((m) => m.id === user.member_id) || null;
  const parties = await listPartiesByWeek(db, weekKey);

  // 일일(dayKey) + 주간(WEEK:weekKey) 체크 상태 + 숨김(비활성화) 캐릭터 한 번에 로드
  const [todoRes, hiddenRes] = await Promise.all([
    db
      .prepare('SELECT day_key, character_name, task_key, is_done FROM daily_todos WHERE user_id = ? AND day_key IN (?, ?)')
      .bind(user.id, dayKey, weekScopeKey)
      .all(),
    db.prepare('SELECT character_name FROM user_hidden_chars WHERE user_id = ?').bind(user.id).all(),
  ]);
  const hiddenSet = new Set((hiddenRes.results || []).map((r) => r.character_name));

  const doneMap = new Map();
  for (const r of todoRes.results || []) {
    doneMap.set(`${r.day_key}::${r.character_name}::${r.task_key}`, Boolean(r.is_done));
  }

  const rosterDaily = ROSTER_DAILY_TASKS.map((t) => ({
    ...t,
    scope: 'daily',
    character_name: '__ROSTER__',
    is_done: Boolean(doneMap.get(`${dayKey}::__ROSTER__::${t.key}`)),
  }));

  const rosterWeekly = ROSTER_WEEKLY_TASKS.map((t) => ({
    ...t,
    scope: 'weekly',
    character_name: '__ROSTER__',
    is_done: Boolean(doneMap.get(`${weekScopeKey}::__ROSTER__::${t.key}`)),
  }));

  const visibleMemberChars = (member?.characters || []).filter((c) => !hiddenSet.has(c.character_name));
  const characters = visibleMemberChars.map((c, idx) => {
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

    const advRequests = [1, 2, 3, 4, 5].map((n) => ({
      key: `adv_${n}`,
      label: String(n),
      is_done: Boolean(doneMap.get(`${dayKey}::${c.character_name}::adv_${n}`)),
    }));

    const guardianFrontier = {
      key: 'guardian_frontier',
      label: '가디언 프론티어',
      is_done: Boolean(doneMap.get(`${weekScopeKey}::${c.character_name}::guardian_frontier`)),
    };

    const fixedRaids = [
      { key: 'raid_belga', label: '벨가' },
      { key: 'raid_serka', label: '세르카' },
      { key: 'raid_cathedral', label: '지평' },
    ].map((r) => ({
      ...r,
      is_done: Boolean(doneMap.get(`${weekScopeKey}::${c.character_name}::${r.key}`)),
    }));

    return {
      character_name: c.character_name,
      character_class_name: c.character_class_name,
      server_name: c.server_name,
      item_avg_level: c.item_avg_level,
      combat_power: c.combat_power,
      is_gold_top6: idx < 6,
      advRequests,
      guardianFrontier,
      fixedRaids,
    };
  });

  // 오늘 요일 안내 (월드 보스: 화·금·일)
  const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const kstDow = kstNow.getUTCDay(); // 0=일, 2=화, 5=금
  const isWorldBossDay = [0, 2, 5].includes(kstDow);
  const isResetDay = kstDow === 3;

  return Response.json({
    dayKey,
    weekKey,
    isWorldBossDay,
    isResetDay,
    member: member ? { id: member.id, nickname: member.nickname, main_character_name: member.main_character_name } : null,
    rosterDaily,
    rosterWeekly,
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

  let targetDayKey = null;
  if (ALL_DAILY_KEYS.has(taskKey)) {
    targetDayKey = getKstDayKey();
  } else if (ALL_WEEKLY_KEYS.has(taskKey)) {
    targetDayKey = `WEEK:${getLostArkWeekKey()}`;
  }

  if (!characterName || !targetDayKey) {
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
    .bind(user.id, targetDayKey, characterName, taskKey, isDone)
    .run();

  return Response.json({ ok: true, day_key: targetDayKey, character_name: characterName, task_key: taskKey, is_done: Boolean(isDone) });
}
