import { getCurrentUser, isAdminRequest } from '../../../lib/auth.js';
import { requireDb } from '../../../lib/store.js';

const MAX_BYTES = 15 * 1024 * 1024; // 15MB
const ALLOWED_EXT = /\.(png|jpe?g|webp|gif)$/i;

export async function onRequestGet({ env, request }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });
  }
  const [user, isAdmin, res] = await Promise.all([
    getCurrentUser(request, env).catch(() => null),
    isAdminRequest(request, env).catch(() => false),
    db
      .prepare(
        'SELECT id, r2_key, content_type, filename, caption, uploader_name, source, created_at FROM album_photos ORDER BY id DESC LIMIT 200'
      )
      .all(),
  ]);
  if (user?.is_private && !isAdmin) {
    return Response.json({ error: '프라이빗 회원은 공대앨범을 이용할 수 없습니다.' }, { status: 403 });
  }
  const viewerNames = [user?.member_nickname, user?.main_character_name, user?.username]
    .filter(Boolean)
    .map((s) => String(s).trim());
  const hasR2 = Boolean(env?.ALBUM_BUCKET);
  const photos = (res.results || []).map((p) => ({
    ...p,
    can_delete: Boolean(isAdmin || viewerNames.includes(String(p.uploader_name || '').trim())),
    url: `/api/album/file/${p.id}`,
    download_url: `/api/album/file/${p.id}?download=1`,
  }));
  return Response.json({ ok: true, hasR2, photos });
}

export async function onRequestPost({ env, request }) {
  const user = await getCurrentUser(request, env);
  const isAdmin = await isAdminRequest(request, env);
  if (!user && !isAdmin) {
    return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }
  if (user?.is_private && !isAdmin) {
    return Response.json({ error: '프라이빗 회원은 공대앨범을 이용할 수 없습니다.' }, { status: 403 });
  }
  if (!env?.ALBUM_BUCKET) {
    return Response.json(
      { error: 'Cloudflare R2 버킷(ALBUM_BUCKET)이 아직 연결되지 않았습니다.' },
      { status: 503 }
    );
  }
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: '잘못된 업로드 요청입니다.' }, { status: 400 });
  }

  const file = form.get('image');
  if (!file || typeof file.arrayBuffer !== 'function') {
    return Response.json({ error: '이미지 파일을 선택하세요.' }, { status: 400 });
  }

  const filename = String(file.name || 'photo.png').trim();
  const contentType = String(file.type || 'image/png').toLowerCase();
  if (!contentType.startsWith('image/') && !ALLOWED_EXT.test(filename)) {
    return Response.json({ error: '이미지 파일(png, jpg, webp, gif)만 업로드할 수 있습니다.' }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: '이미지 크기는 15MB 이하만 가능합니다.' }, { status: 400 });
  }

  const caption = String(form.get('caption') || '').trim().slice(0, 120);
  const uploaderName =
    user?.member_nickname || user?.main_character_name || user?.username || (isAdmin ? '관리자' : '익명');
  const extMatch = filename.match(/\.(png|jpe?g|webp|gif)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'png';
  const key = `album/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const bytes = await file.arrayBuffer();
  await env.ALBUM_BUCKET.put(key, bytes, {
    httpMetadata: { contentType: contentType.startsWith('image/') ? contentType : `image/${ext === 'jpg' ? 'jpeg' : ext}` },
  });

  const inserted = await db
    .prepare(
      'INSERT INTO album_photos (r2_key, content_type, filename, caption, uploader_name, source) VALUES (?, ?, ?, ?, ?, ?) RETURNING *'
    )
    .bind(key, contentType.startsWith('image/') ? contentType : `image/${ext === 'jpg' ? 'jpeg' : ext}`, filename, caption, uploaderName, 'web')
    .first();

  return Response.json(
    {
      ok: true,
      photo: {
        ...inserted,
        url: `/api/album/file/${inserted.id}`,
        download_url: `/api/album/file/${inserted.id}?download=1`,
      },
    },
    { status: 201 }
  );
}

export async function onRequestDelete({ env, request }) {
  const user = await getCurrentUser(request, env).catch(() => null);
  const isAdmin = await isAdminRequest(request, env).catch(() => false);
  if (!user && !isAdmin) {
    return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  }
  if (user?.is_private && !isAdmin) {
    return Response.json({ error: '프라이빗 회원은 공대앨범을 이용할 수 없습니다.' }, { status: 403 });
  }
  const db = requireDb(env);
  if (!db) return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });
  const url = new URL(request.url);
  const id = Number(url.searchParams.get('id'));
  if (!id) return Response.json({ error: 'id가 필요합니다.' }, { status: 400 });

  const row = await db
    .prepare('SELECT id, r2_key, uploader_name FROM album_photos WHERE id = ?')
    .bind(id)
    .first();
  if (!row) return Response.json({ error: '사진을 찾을 수 없습니다.' }, { status: 404 });

  const viewerNames = [user?.member_nickname, user?.main_character_name, user?.username]
    .filter(Boolean)
    .map((s) => String(s).trim());
  const isOwner = viewerNames.includes(String(row.uploader_name || '').trim());
  if (!isAdmin && !isOwner) {
    return Response.json({ error: '관리자 또는 사진을 올린 사람만 삭제할 수 있습니다.' }, { status: 403 });
  }

  if (env?.ALBUM_BUCKET && row.r2_key) {
    try {
      await env.ALBUM_BUCKET.delete(row.r2_key);
    } catch {}
  }
  await db.prepare('DELETE FROM album_photos WHERE id = ?').bind(id).run();
  return Response.json({ ok: true });
}
