import { isAdminRequest } from '../../../lib/auth.js';
import { listMembersWithCharacters, requireDb, upsertMemberRoster } from '../../../lib/store.js';

const LOSTARK_API_BASE = 'https://developer-lostark.game.onstove.com';

export async function onRequestGet({ env }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }
  const members = await listMembersWithCharacters(db);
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
    const member = await upsertMemberRoster(db, { nickname, mainCharacterName, siblings });
    return Response.json({ ok: true, member }, { status: 201 });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
