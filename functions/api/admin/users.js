import { generateRandomHex, hashPassword, isAdminRequest } from '../../../lib/auth.js';
import { requireDb } from '../../../lib/store.js';

async function loadUsersOverview(db) {
  const [usersRes, sessRes, subRes, hidRes] = await Promise.all([
    db
      .prepare(
        `SELECT u.id, u.username, u.member_id, u.is_admin, COALESCE(u.is_private, 0) AS is_private, u.created_at,
                m.nickname AS member_nickname, m.main_character_name
         FROM users u
         LEFT JOIN members m ON m.id = u.member_id
         ORDER BY u.id ASC`
      )
      .all(),
    db
      .prepare(
        `SELECT user_id, COUNT(*) AS session_count, MAX(created_at) AS last_login_at
         FROM user_sessions
         GROUP BY user_id`
      )
      .all(),
    db
      .prepare(
        `SELECT id, user_id, label, main_character_name, member_id, created_at
         FROM user_sub_accounts
         ORDER BY id ASC`
      )
      .all(),
    db
      .prepare(`SELECT user_id, character_name FROM user_hidden_chars ORDER BY character_name ASC`)
      .all(),
  ]);

  const sessMap = new Map();
  for (const s of sessRes.results || []) {
    sessMap.set(s.user_id, {
      session_count: Number(s.session_count || 0),
      last_login_at: s.last_login_at || null,
    });
  }

  const subMap = new Map();
  for (const s of subRes.results || []) {
    if (!subMap.has(s.user_id)) subMap.set(s.user_id, []);
    subMap.get(s.user_id).push(s);
  }

  const hidMap = new Map();
  for (const h of hidRes.results || []) {
    if (!hidMap.has(h.user_id)) hidMap.set(h.user_id, []);
    hidMap.get(h.user_id).push(h.character_name);
  }

  return (usersRes.results || []).map((u) => {
    const sess = sessMap.get(u.id) || { session_count: 0, last_login_at: null };
    return {
      ...u,
      is_admin: Boolean(u.is_admin),
      is_private: Boolean(u.is_private),
      session_count: sess.session_count,
      last_login_at: sess.last_login_at,
      sub_accounts: subMap.get(u.id) || [],
      hidden_chars: hidMap.get(u.id) || [],
    };
  });
}

export async function onRequestGet({ env, request }) {
  const isAdmin = await isAdminRequest(request, env);
  if (!isAdmin) {
    return Response.json({ error: '관리자 권한이 필요합니다.' }, { status: 401 });
  }
  const db = requireDb(env);
  if (!db) return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });
  const users = await loadUsersOverview(db);
  return Response.json({ ok: true, users });
}

export async function onRequestPost({ env, request }) {
  const isAdmin = await isAdminRequest(request, env);
  if (!isAdmin) {
    return Response.json({ error: '관리자 권한이 필요합니다.' }, { status: 401 });
  }
  const db = requireDb(env);
  if (!db) return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const userId = Number(body.user_id);
  if (!userId) return Response.json({ error: 'user_id가 필요합니다.' }, { status: 400 });

  const target = await db
    .prepare('SELECT id, username, member_id FROM users WHERE id = ?')
    .bind(userId)
    .first();
  if (!target) return Response.json({ error: '회원을 찾을 수 없습니다.' }, { status: 404 });

  if (body.action === 'reset_password') {
    const newPassword = String(body.new_password || '');
    if (newPassword.length < 4) {
      return Response.json({ error: '새 비밀번호는 4자 이상이어야 합니다.' }, { status: 400 });
    }
    const salt = generateRandomHex(16);
    const hash = await hashPassword(newPassword, salt);
    await db
      .prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?')
      .bind(hash, salt, userId)
      .run();
    if (body.revoke_sessions) {
      await db.prepare('DELETE FROM user_sessions WHERE user_id = ?').bind(userId).run();
    }
    return Response.json({ ok: true, users: await loadUsersOverview(db) });
  }

  if (body.action === 'revoke_sessions') {
    await db.prepare('DELETE FROM user_sessions WHERE user_id = ?').bind(userId).run();
    return Response.json({ ok: true, users: await loadUsersOverview(db) });
  }

  if (body.action === 'remove_sub') {
    const subId = Number(body.sub_id);
    if (!subId) return Response.json({ error: 'sub_id가 필요합니다.' }, { status: 400 });
    const sub = await db
      .prepare('SELECT id, member_id FROM user_sub_accounts WHERE id = ? AND user_id = ?')
      .bind(subId, userId)
      .first();
    try {
      await db.prepare('DELETE FROM characters WHERE sub_account_id = ?').bind(subId).run();
    } catch {}
    await db.prepare('DELETE FROM user_sub_accounts WHERE id = ? AND user_id = ?').bind(subId, userId).run();
    if (sub?.member_id && target.member_id && sub.member_id !== target.member_id) {
      await db.prepare('DELETE FROM characters WHERE member_id = ?').bind(sub.member_id).run();
      await db.prepare('DELETE FROM members WHERE id = ?').bind(sub.member_id).run();
    }
    return Response.json({ ok: true, users: await loadUsersOverview(db) });
  }

  if (body.action === 'unhide_char') {
    const charName = String(body.character_name || '').trim();
    if (!charName) return Response.json({ error: 'character_name이 필요합니다.' }, { status: 400 });
    await db
      .prepare('DELETE FROM user_hidden_chars WHERE user_id = ? AND character_name = ?')
      .bind(userId, charName)
      .run();
    return Response.json({ ok: true, users: await loadUsersOverview(db) });
  }

  if (body.action === 'clear_hidden') {
    await db.prepare('DELETE FROM user_hidden_chars WHERE user_id = ?').bind(userId).run();
    return Response.json({ ok: true, users: await loadUsersOverview(db) });
  }

  if (body.action === 'toggle_private') {
    const val = body.is_private ? 1 : 0;
    await db.prepare('UPDATE users SET is_private = ? WHERE id = ?').bind(val, userId).run();
    return Response.json({ ok: true, users: await loadUsersOverview(db) });
  }

  if (body.action === 'delete_user') {
    await db.batch([
      db.prepare('DELETE FROM user_sessions WHERE user_id = ?').bind(userId),
      db.prepare('DELETE FROM user_hidden_chars WHERE user_id = ?').bind(userId),
      db.prepare('DELETE FROM user_sub_accounts WHERE user_id = ?').bind(userId),
      db.prepare('DELETE FROM daily_todos WHERE user_id = ?').bind(userId),
      db.prepare('DELETE FROM users WHERE id = ?').bind(userId),
    ]);
    return Response.json({ ok: true, users: await loadUsersOverview(db) });
  }

  return Response.json({ error: '지원하지 않는 요청입니다.' }, { status: 400 });
}
