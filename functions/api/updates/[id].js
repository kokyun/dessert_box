import { isAdminRequest } from '../../../lib/auth.js';
import { requireDb } from '../../../lib/store.js';

export async function onRequestDelete({ env, params, request }) {
  const isAdmin = await isAdminRequest(request, env);
  if (!isAdmin) {
    return Response.json({ error: '관리자 권한이 필요합니다.', code: 'UNAUTHORIZED' }, { status: 401 });
  }

  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }

  const id = Number(params.id);
  if (!id) {
    return Response.json({ error: '유효한 게시글 ID가 필요합니다.' }, { status: 400 });
  }

  await db.prepare('DELETE FROM update_posts WHERE id = ?').bind(id).run();
  return Response.json({ ok: true });
}
