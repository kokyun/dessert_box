import { getCurrentUser, isAdminRequest } from '../../lib/auth.js';
import { requireDb } from '../../lib/store.js';

const ALLOWED_STATUS = new Set(['접수', '검토중', '반영완료', '미반영']);

export async function onRequestGet({ env, request }) {
  const db = requireDb(env);
  if (!db) return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });

  const [user, isAdmin] = await Promise.all([
    getCurrentUser(request, env).catch(() => null),
    isAdminRequest(request, env).catch(() => false),
  ]);

  if (!user && !isAdmin) {
    return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  // 관리자가 조회 시 '접수' 상태의 글은 자동으로 '검토중'으로 전환
  if (isAdmin) {
    try {
      await db
        .prepare(`UPDATE suggestions SET status = '검토중', updated_at = datetime('now') WHERE status = '접수'`)
        .run();
    } catch {}
  }

  const res = isAdmin
    ? await db
        .prepare(
          'SELECT id, title, content, author_name, author_user_id, status, admin_note, created_at, updated_at FROM suggestions ORDER BY id DESC LIMIT 200'
        )
        .all()
    : await db
        .prepare(
          'SELECT id, title, content, author_name, author_user_id, status, admin_note, created_at, updated_at FROM suggestions WHERE author_user_id = ? ORDER BY id DESC LIMIT 200'
        )
        .bind(user.id)
        .all();

  const items = (res.results || []).map((row) => ({
    ...row,
    can_delete: Boolean(isAdmin || (user && row.author_user_id && Number(row.author_user_id) === Number(user.id))),
  }));

  return Response.json({ ok: true, isAdmin, items });
}

export async function onRequestPost({ env, request }) {
  const db = requireDb(env);
  if (!db) return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });

  const [user, isAdmin] = await Promise.all([
    getCurrentUser(request, env).catch(() => null),
    isAdminRequest(request, env).catch(() => false),
  ]);
  if (!user && !isAdmin) {
    return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const title = String(body.title || '').trim().slice(0, 120);
  const content = String(body.content || '').trim().slice(0, 2000);
  if (!title || !content) {
    return Response.json({ error: '제목과 내용을 모두 입력하세요.' }, { status: 400 });
  }

  const authorName =
    user?.member_nickname || user?.main_character_name || user?.username || (isAdmin ? '관리자' : '익명');
  const authorUserId = user?.id || null;

  const inserted = await db
    .prepare(
      `INSERT INTO suggestions (title, content, author_name, author_user_id, status)
       VALUES (?, ?, ?, ?, '접수')
       RETURNING *`
    )
    .bind(title, content, authorName, authorUserId)
    .first();

  return Response.json({ ok: true, item: inserted }, { status: 201 });
}

export async function onRequestPatch({ env, request }) {
  const isAdmin = await isAdminRequest(request, env).catch(() => false);
  if (!isAdmin) {
    return Response.json({ error: '관리자만 상태를 변경할 수 있습니다.' }, { status: 401 });
  }
  const db = requireDb(env);
  if (!db) return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const id = Number(body.id);
  const status = String(body.status || '').trim();
  if (!id || !ALLOWED_STATUS.has(status)) {
    return Response.json({ error: '유효한 ID와 상태가 필요합니다.' }, { status: 400 });
  }

  const adminNote =
    body.admin_note !== undefined ? String(body.admin_note || '').trim().slice(0, 500) : undefined;

  if (adminNote !== undefined) {
    await db
      .prepare(`UPDATE suggestions SET status = ?, admin_note = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(status, adminNote, id)
      .run();
  } else {
    await db
      .prepare(`UPDATE suggestions SET status = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(status, id)
      .run();
  }

  return Response.json({ ok: true, id, status });
}

export async function onRequestDelete({ env, request }) {
  const db = requireDb(env);
  if (!db) return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });

  const [user, isAdmin] = await Promise.all([
    getCurrentUser(request, env).catch(() => null),
    isAdminRequest(request, env).catch(() => false),
  ]);
  if (!user && !isAdmin) {
    return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }

  const url = new URL(request.url);
  const id = Number(url.searchParams.get('id'));
  if (!id) return Response.json({ error: 'id가 필요합니다.' }, { status: 400 });

  const row = await db.prepare('SELECT id, author_user_id FROM suggestions WHERE id = ?').bind(id).first();
  if (!row) return Response.json({ error: '글을 찾을 수 없습니다.' }, { status: 404 });

  const isOwner = Boolean(user && row.author_user_id && Number(row.author_user_id) === Number(user.id));
  if (!isAdmin && !isOwner) {
    return Response.json({ error: '관리자 또는 작성자만 삭제할 수 있습니다.' }, { status: 403 });
  }

  await db.prepare('DELETE FROM suggestions WHERE id = ?').bind(id).run();
  return Response.json({ ok: true });
}
