import { clearAdminCookie, clearSessionCookie, deleteUserSession } from '../../../lib/auth.js';

export async function onRequestPost({ env, request }) {
  try {
    await deleteUserSession(env?.DB, request);
  } catch {}
  const headers = new Headers();
  headers.append('Set-Cookie', clearAdminCookie());
  headers.append('Set-Cookie', clearSessionCookie());
  return Response.json({ ok: true, isAdmin: false, user: null }, { headers });
}
