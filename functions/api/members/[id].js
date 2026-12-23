import { isAdminRequest } from '../../../lib/auth.js';
import { deleteMember, requireDb } from '../../../lib/store.js';

export async function onRequestPatch({ env, params, request }) {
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
    return Response.json({ error: '유효한 멤버 ID가 필요합니다.' }, { status: 400 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 JSON 요청입니다.' }, { status: 400 });
  }

  const hasNickname = body.nickname !== undefined;
  const hasIsActive = body.is_active !== undefined;

  if (!hasNickname && !hasIsActive) {
    return Response.json({ error: '수정할 항목이 없습니다.' }, { status: 400 });
  }

  const current = await db
    .prepare('SELECT id, nickname, COALESCE(is_active, 1) AS is_active FROM members WHERE id = ? LIMIT 1')
    .bind(id)
    .first();
  if (!current) {
    return Response.json({ error: '멤버를 찾을 수 없습니다.' }, { status: 404 });
  }

  try {
    let updatedNickname = current.nickname;
    if (hasNickname) {
      const newNickname = String(body.nickname || '').trim();
      if (!newNickname) {
        return Response.json({ error: '변경할 별명을 입력하세요.' }, { status: 400 });
      }
      await db.prepare('UPDATE members SET nickname = ? WHERE id = ?').bind(newNickname, id).run();
      if (current.nickname && current.nickname !== newNickname) {
        await db
          .prepare('UPDATE party_slots SET member_nickname = ? WHERE member_nickname = ?')
          .bind(newNickname, current.nickname)
          .run();
      }
      updatedNickname = newNickname;
    }

    let updatedActive = current.is_active !== 0;
    if (hasIsActive) {
      updatedActive = Boolean(body.is_active);
      await db.prepare('UPDATE members SET is_active = ? WHERE id = ?').bind(updatedActive ? 1 : 0, id).run();
    }

    return Response.json({ ok: true, id, nickname: updatedNickname, is_active: updatedActive });
  } catch (err) {
    return Response.json({ error: `수정 실패: ${err.message}` }, { status: 409 });
  }
}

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
    return Response.json({ error: '유효한 멤버 ID가 필요합니다.' }, { status: 400 });
  }
  await deleteMember(db, id);
  return Response.json({ ok: true });
}
