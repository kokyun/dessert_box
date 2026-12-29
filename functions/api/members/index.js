import { getCurrentUser, isAdminRequest } from '../../../lib/auth.js';
import { listMembersWithCharacters, requireDb, upsertMemberRoster } from '../../../lib/store.js';
import { parseItemLevel } from '../../../lib/week.js';

const LOSTARK_API_BASE = 'https://developer-lostark.game.onstove.com';

async function enrichCombatPower(siblings, apiKey) {
  if (!apiKey || !Array.isArray(siblings)) return siblings;
  const targets = siblings.filter((c) => parseItemLevel(c.ItemAvgLevel ?? c.item_avg_level) >= 1700);
  await Promise.all(
    targets.map(async (c) => {
      const name = c.CharacterName || c.character_name;
      if (!name) return;
      try {
        const res = await fetch(
          `${LOSTARK_API_BASE}/armories/characters/${encodeURIComponent(name)}/profiles`,
          { headers: { accept: 'application/json', authorization: `bearer ${apiKey}` } }
        );
        if (!res.ok) return;
        const profile = await res.json();
        if (profile?.CombatPower) {
          c.CombatPower = String(profile.CombatPower);
        }
      } catch {
        // 전투력 조회 실패 시 기존 값 유지
      }
    })
  );
  return siblings;
}

export async function onRequestGet({ env, request }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }
  const [user, isAdmin] = await Promise.all([
    getCurrentUser(request, env).catch(() => null),
    isAdminRequest(request, env).catch(() => false),
  ]);

  if (user?.is_private && !isAdmin) {
    // 프라이빗 회원은 본인 원정대 + imgcom 원정대만 조회/연동
    const imgcomRow = await db
      .prepare("SELECT member_id FROM users WHERE username = 'imgcom' LIMIT 1")
      .first();
    const allowedIds = new Set([user.member_id, imgcomRow?.member_id].filter(Boolean));
    const allMembers = await listMembersWithCharacters(db, { excludeHidden: true, excludePrivate: false });
    return Response.json({ members: allMembers.filter((m) => allowedIds.has(m.id)) });
  }

  if (isAdmin) {
    // 관리자는 퍼블릭·프라이빗 전체 원정대 조회 가능
    const allMembers = await listMembersWithCharacters(db, { excludeHidden: true, excludePrivate: false });
    return Response.json({ members: allMembers });
  }

  const members = await listMembersWithCharacters(db, { excludeHidden: true, excludePrivate: true });
  return Response.json({ members });
}

export async function onRequestPost({ env, request }) {
  const isAdmin = await isAdminRequest(request, env);
  if (!isAdmin) {
    return Response.json({ error: '관리자 권한이 필요합니다.', code: 'UNAUTHORIZED' }, { status: 401 });
  }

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

  const mainCharacterName = String(body.characterName || body.mainCharacterName || '').trim();
  const nickname = String(body.nickname || mainCharacterName).trim();
  let siblings = Array.isArray(body.siblings) ? body.siblings : null;

  if (!mainCharacterName) {
    return Response.json({ error: '캐릭터명이 필요합니다.' }, { status: 400 });
  }

  if (!siblings) {
    if (!env.LOSTARK_API_KEY) {
      return Response.json({ error: '서버에 LOSTARK_API_KEY가 설정되지 않았습니다.' }, { status: 500 });
    }
    const res = await fetch(
      `${LOSTARK_API_BASE}/characters/${encodeURIComponent(mainCharacterName)}/siblings`,
      {
        headers: {
          accept: 'application/json',
          authorization: `bearer ${env.LOSTARK_API_KEY}`,
        },
      }
    );
    if (!res.ok) {
      return Response.json({ error: '로스트아크 API 조회 실패', status: res.status }, { status: res.status });
    }
    siblings = await res.json();
    if (!Array.isArray(siblings) || !siblings.length) {
      return Response.json({ error: '원정대 캐릭터를 찾을 수 없습니다.' }, { status: 404 });
    }
  }

  try {
    await enrichCombatPower(siblings, env.LOSTARK_API_KEY);
    const member = await upsertMemberRoster(db, { nickname, mainCharacterName, siblings });
    return Response.json({ ok: true, member }, { status: 201 });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
