import { buildSessionCookie, getCurrentUser, isAdminRequest } from '../../../lib/auth.js';

export async function onRequestGet({ env, request }) {
  const user = await getCurrentUser(request, env);
  const isAdmin = await isAdminRequest(request, env);
  const headers = new Headers();
  // 접속할 때마다 세션 쿠키 만료일을 400일 뒤로 갱신 (사실상 기간 한정 없는 자동로그인)
  if (user?.sessionToken) {
    headers.append('Set-Cookie', buildSessionCookie(user.sessionToken));
  }
  const safeUser = user
    ? {
        id: user.id,
        username: user.username,
        member_id: user.member_id,
        member_nickname: user.member_nickname,
        main_character_name: user.main_character_name,
        is_admin: user.is_admin,
        is_private: Boolean(user.is_private),
      }
    : null;
  return Response.json({ isAdmin, user: safeUser }, { headers });
}
