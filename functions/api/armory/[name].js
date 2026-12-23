const LOSTARK_API_BASE = 'https://developer-lostark.game.onstove.com';

const ARMORY_PARTS = [
  { key: 'profiles', path: 'profiles' },
  { key: 'equipment', path: 'equipment' },
  { key: 'avatars', path: 'avatars' },
  { key: 'combatSkills', path: 'combat-skills' },
  { key: 'engravings', path: 'engravings' },
  { key: 'cards', path: 'cards' },
  { key: 'gems', path: 'gems' },
  { key: 'colosseums', path: 'colosseums' },
  { key: 'collectibles', path: 'collectibles' },
  { key: 'arkPassive', path: 'arkpassive' },
  { key: 'arkGrid', path: 'arkgrid' },
];

async function safeFetchJson(url, apiKey) {
  try {
    const res = await fetch(url, {
      headers: {
        accept: 'application/json',
        authorization: `bearer ${apiKey}`,
      },
    });

    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();

    if (!res.ok) {
      return { ok: false, status: 'http_error', httpStatus: res.status, data: null };
    }

    if (!text || text.trim() === 'null') {
      return { ok: true, status: 'null', httpStatus: res.status, data: null };
    }

    const trimmed = text.trim();
    if (!contentType.includes('json') && (trimmed.startsWith('<') || !trimmed.startsWith('{') && !trimmed.startsWith('['))) {
      return { ok: false, status: 'non_json', httpStatus: res.status, data: null };
    }

    const data = JSON.parse(trimmed);
    return { ok: true, status: data === null ? 'null' : 'ok', httpStatus: res.status, data };
  } catch (err) {
    return { ok: false, status: 'error', error: err.message, data: null };
  }
}

export async function onRequestGet({ params, env, request }) {
  const rawName = params.name;
  if (!rawName) {
    return Response.json({ error: '캐릭터명이 필요합니다.' }, { status: 400 });
  }

  if (!env.LOSTARK_API_KEY) {
    return Response.json(
      { error: '서버에 LOSTARK_API_KEY가 설정되지 않았습니다.' },
      { status: 500 }
    );
  }

  const characterName = decodeURIComponent(rawName).trim();
  const encodedName = encodeURIComponent(characterName);
  const url = new URL(request.url);
  const partFilter = url.searchParams.get('part');

  if (partFilter) {
    const target = ARMORY_PARTS.find((p) => p.key === partFilter || p.path === partFilter);
    if (!target) {
      return Response.json({ error: '알 수 없는 part 파라미터입니다.' }, { status: 400 });
    }
    const result = await safeFetchJson(
      `${LOSTARK_API_BASE}/armories/characters/${encodedName}/${target.path}`,
      env.LOSTARK_API_KEY
    );
    return Response.json({ characterName, part: target.key, ...result });
  }

  // 먼저 통합 엔드포인트를 조회하고, null/실패 시 개별 서브 엔드포인트로 폴백합니다.
  const combined = await safeFetchJson(
    `${LOSTARK_API_BASE}/armories/characters/${encodedName}`,
    env.LOSTARK_API_KEY
  );

  const data = {};
  const meta = {};

  if (combined.ok && combined.data && typeof combined.data === 'object') {
    const map = {
      profiles: 'ArmoryProfile',
      equipment: 'ArmoryEquipment',
      avatars: 'ArmoryAvatars',
      combatSkills: 'ArmorySkills',
      engravings: 'ArmoryEngraving',
      cards: 'ArmoryCard',
      gems: 'ArmoryGem',
      colosseums: 'ColosseumInfo',
      collectibles: 'Collectibles',
      arkPassive: 'ArkPassive',
      arkGrid: 'ArkGrid',
    };
    for (const part of ARMORY_PARTS) {
      const value = combined.data[map[part.key]] ?? null;
      data[part.key] = value;
      meta[part.key] = { status: value === null ? 'null' : 'ok', source: 'combined' };
    }
    return Response.json({ characterName, source: 'combined', data, meta });
  }

  // 통합 엔드포인트가 null이면 수집형 포인트·증명의 전장 등 남아있는 개별 데이터를 병렬 조회
  const settled = await Promise.all(
    ARMORY_PARTS.map(async (part) => {
      const result = await safeFetchJson(
        `${LOSTARK_API_BASE}/armories/characters/${encodedName}/${part.path}`,
        env.LOSTARK_API_KEY
      );
      return [part.key, result];
    })
  );

  for (const [key, result] of settled) {
    data[key] = result.data;
    meta[key] = {
      status: result.status,
      httpStatus: result.httpStatus,
      source: 'individual',
    };
  }

  return Response.json({ characterName, source: 'individual', data, meta });
}
