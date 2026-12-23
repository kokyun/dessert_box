import { createAdminCookie, verifyCredentials } from '../../../lib/auth.js';

export async function onRequestPost({ env, request }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const id = body.id ?? body.username ?? '';
  const password = body.password ?? '';

  if (!verifyCredentials(env, id, password)) {
    return Response.json({ error: '아이디 또는 비밀번호가 올바르지 않습니다.' }, { status: 401 });
  }

  const cookie = await createAdminCookie(env);
  return Response.json(
    { ok: true, isAdmin: true },
    { headers: { 'Set-Cookie': cookie } }
  );
}
