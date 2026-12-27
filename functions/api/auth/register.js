import {
  buildSessionCookie,
  createUserSession,
  generateRandomHex,
  hashPassword,
} from '../../../lib/auth.js';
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

export async function onRequestPost({ env, request }) {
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

  const username = String(body.username || body.id || '').trim();
  const password = String(body.password || '');
  const characterName = String(body.characterName || '').trim();
  const nickname = String(body.nickname || characterName || username).trim();

  if (username.length < 2 || username.length > 32) {
    return Response.json({ error: '아이디는 2~32자로 입력하세요.' }, { status: 400 });
  }
  if (username.toLowerCase() === 'admin') {
    return Response.json({ error: '사용할 수 없는 아이디입니다.' }, { status: 400 });
  }
  if (password.length < 4) {
    return Response.json({ error: '비밀번호는 4자 이상 입력하세요.' }, { status: 400 });
  }
  if (!characterName) {
    return Response.json({ error: '본인 원정대의 대표 캐릭터명을 입력하세요.' }, { status: 400 });
  }

  const exists = await db
    .prepare('SELECT id FROM users WHERE username = ? LIMIT 1')
    .bind(username)
    .first();
  if (exists) {
    return Response.json({ error: '이미 사용 중인 아이디입니다.' }, { status: 409 });
  }

  // 기존 등록된 원정대에 해당 캐릭터가 있으면 연결하고, 로스트아크 API로 최신화
  let memberId = null;
  let memberNickname = nickname;
  let mainCharacterName = characterName;

  const existingChar = await db
    .prepare(
      `SELECT m.id, m.nickname, m.main_character_name
       FROM characters c JOIN members m ON m.id = c.member_id
       WHERE c.character_name = ? LIMIT 1`
    )
    .bind(characterName)
    .first();

  if (env.LOSTARK_API_KEY) {
    try {
      const res = await fetch(
        `${LOSTARK_API_BASE}/characters/${encodeURIComponent(characterName)}/siblings`,
        { headers: { accept: 'application/json', authorization: `bearer ${env.LOSTARK_API_KEY}` } }
      );
      if (res.ok) {
        const siblings = await res.json();
        if (Array.isArray(siblings) && siblings.length) {
          await enrichCombatPower(siblings, env.LOSTARK_API_KEY);
          const member = await upsertMemberRoster(db, {
            nickname: existingChar?.nickname || nickname,
            mainCharacterName: characterName,
            siblings,
          });
          memberId = member.id;
          memberNickname = member.nickname;
          mainCharacterName = member.main_character_name;
        }
      }
    } catch {
      // API 일시 오류 시 기존 멤버 연결 시도
    }
  }

  if (!memberId && existingChar) {
    memberId = existingChar.id;
    memberNickname = existingChar.nickname;
    mainCharacterName = existingChar.main_character_name;
  }

  if (!memberId) {
    return Response.json(
      { error: '입력하신 캐릭터의 원정대를 찾지 못했습니다. 캐릭터명을 다시 확인해 주세요.' },
      { status: 404 }
    );
  }

  const salt = generateRandomHex(16);
  const passwordHash = await hashPassword(password, salt);

  const user = await db
    .prepare(
      'INSERT INTO users (username, password_hash, salt, member_id, is_admin) VALUES (?, ?, ?, ?, 0) RETURNING id, username, member_id, is_admin'
    )
    .bind(username, passwordHash, salt, memberId)
    .first();

  const token = await createUserSession(db, user.id);
  const cookie = buildSessionCookie(token);

  return Response.json(
    {
      ok: true,
      isAdmin: false,
      user: {
        id: user.id,
        username: user.username,
        member_id: user.member_id,
        member_nickname: memberNickname,
        main_character_name: mainCharacterName,
        is_admin: false,
      },
    },
    { status: 201, headers: { 'Set-Cookie': cookie } }
  );
}
