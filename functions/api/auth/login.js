import {
  buildSessionCookie,
  createAdminCookie,
  createUserSession,
  verifyCredentials,
  verifyPassword,
} from '../../../lib/auth.js';
import { requireDb } from '../../../lib/store.js';

export async function onRequestPost({ env, request }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const id = String(body.id ?? body.username ?? '').trim();
  const password = String(body.password ?? '');

  // 1) 기존 숨김 관리자 로그인 유지 (로고 15회 클릭 / admin / 1234)
  if (verifyCredentials(env, id, password)) {
    const cookie = await createAdminCookie(env);
    return Response.json(
      { ok: true, isAdmin: true, user: null },
      { headers: { 'Set-Cookie': cookie } }
    );
  }

  // 2) 일반 회원 로그인 (무제한 자동로그인 D1 세션)
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });
  }

  const user = await db
    .prepare(
      `SELECT u.id, u.username, u.password_hash, u.salt, u.member_id, u.is_admin,
              m.nickname AS member_nickname, m.main_character_name
       FROM users u
       LEFT JOIN members m ON m.id = u.member_id
       WHERE u.username = ?
       LIMIT 1`
    )
    .bind(id)
    .first();

  if (!user || !(await verifyPassword(password, user.salt, user.password_hash))) {
    return Response.json({ error: '아이디 또는 비밀번호가 올바르지 않습니다.' }, { status: 401 });
  }

  const token = await createUserSession(db, user.id);
  const cookie = buildSessionCookie(token);

  return Response.json(
    {
      ok: true,
      isAdmin: Boolean(user.is_admin),
      user: {
        id: user.id,
        username: user.username,
        member_id: user.member_id,
        member_nickname: user.member_nickname || '',
        main_character_name: user.main_character_name || '',
        is_admin: Boolean(user.is_admin),
      },
    },
    { headers: { 'Set-Cookie': cookie } }
  );
}
