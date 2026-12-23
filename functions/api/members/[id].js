import { deleteMember, requireDb } from '../../../lib/store.js';

export async function onRequestDelete({ env, params }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }
  const id = Number(params.id);
  if (!id) {
    return Response.json({ error: '유효한 멤버 ID가 필요합니다.' }, { status: 400 });
  }
  await deleteMember(db, id);
  return Response.json({ ok: true });
}
