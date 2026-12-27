import { getCurrentUser } from '../../../lib/auth.js';
import { requireDb, upsertMemberRoster } from '../../../lib/store.js';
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
        if (profile?.CombatPower) c.CombatPower = String(profile.CombatPower);
      } catch {}
    })
  );
  return siblings;
}

// 로그인한 회원이 본인 원정대를 실시간 최신화 (레이드 파티 슬롯 자동 동기화 포함)
export async function onRequestPost({ env, request }) {
  const user = await getCurrentUser(request, env);
  if (!user || !user.member_id) {
    return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });
  }
  if (!env.LOSTARK_API_KEY) {
    return Response.json({ error: '서버에 LOSTARK_API_KEY가 설정되지 않았습니다.' }, { status: 500 });
  }

  const charName = user.main_character_name;
  if (!charName) {
    return Response.json({ error: '연동된 대표 캐릭터가 없습니다.' }, { status: 400 });
  }

  const res = await fetch(
    `${LOSTARK_API_BASE}/characters/${encodeURIComponent(charName)}/siblings`,
    { headers: { accept: 'application/json', authorization: `bearer ${env.LOSTARK_API_KEY}` } }
  );
  if (!res.ok) {
    return Response.json({ error: '로스트아크 API 조회 실패' }, { status: res.status });
  }
  const siblings = await res.json();
  if (!Array.isArray(siblings) || !siblings.length) {
    return Response.json({ error: '원정대 정보를 찾을 수 없습니다.' }, { status: 404 });
  }

  await enrichCombatPower(siblings, env.LOSTARK_API_KEY);
  const member = await upsertMemberRoster(db, {
    nickname: user.member_nickname || charName,
    mainCharacterName: charName,
    siblings,
  });

  return Response.json({ ok: true, member });
}
