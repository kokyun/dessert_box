import { requireDb, syncPartyClearToTodos } from '../../../lib/store.js';

export async function onRequestPatch({ env, params, request }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }
  const id = Number(params.id);
  if (!id) {
    return Response.json({ error: '유효한 파티 ID가 필요합니다.' }, { status: 400 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 JSON 요청입니다.' }, { status: 400 });
  }

  const sets = [];
  const binds = [];
  if (body.raid_name !== undefined) {
    sets.push('raid_name = ?');
    binds.push(String(body.raid_name).trim());
  }
  if (body.difficulty !== undefined) {
    sets.push('difficulty = ?');
    binds.push(String(body.difficulty).trim());
  }
  if (body.title !== undefined) {
    sets.push('title = ?');
    binds.push(String(body.title).trim());
  }
  if (body.scheduled_at !== undefined) {
    sets.push('scheduled_at = ?');
    binds.push(String(body.scheduled_at).trim());
  }
  if (body.note !== undefined) {
    sets.push('note = ?');
    binds.push(String(body.note).trim());
  }
  if (body.is_cleared !== undefined) {
    sets.push('is_cleared = ?');
    binds.push(body.is_cleared ? 1 : 0);
  }
  if (body.max_size !== undefined) {
    sets.push('max_size = ?');
    binds.push(Number(body.max_size) || 8);
  }

  if (!sets.length) {
    return Response.json({ error: '수정할 항목이 없습니다.' }, { status: 400 });
  }

  binds.push(id);
  await db.prepare(`UPDATE parties SET ${sets.join(', ')} WHERE id = ?`).bind(...binds).run();
  if (body.is_cleared !== undefined) {
    await syncPartyClearToTodos(db, id, Boolean(body.is_cleared));
  }
  return Response.json({ ok: true });
}

export async function onRequestDelete({ env, params }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }
  const id = Number(params.id);
  if (!id) {
    return Response.json({ error: '유효한 파티 ID가 필요합니다.' }, { status: 400 });
  }
  await db.prepare('DELETE FROM party_slots WHERE party_id = ?').bind(id).run();
  await db.prepare('DELETE FROM parties WHERE id = ?').bind(id).run();
  return Response.json({ ok: true });
}
