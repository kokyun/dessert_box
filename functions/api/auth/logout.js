import { clearAdminCookie } from '../../../lib/auth.js';

export async function onRequestPost() {
  return Response.json(
    { ok: true, isAdmin: false },
    { headers: { 'Set-Cookie': clearAdminCookie() } }
  );
}
