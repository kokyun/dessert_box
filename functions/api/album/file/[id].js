import { requireDb } from '../../../../lib/store.js';

export async function onRequestGet({ env, params, request }) {
  const db = requireDb(env);
  if (!db) return new Response('DB not bound', { status: 503 });
  if (!env?.ALBUM_BUCKET) return new Response('R2 ALBUM_BUCKET not bound', { status: 503 });

  const id = Number(params.id);
  if (!id) return new Response('Invalid id', { status: 400 });

  const row = await db
    .prepare('SELECT r2_key, content_type, filename FROM album_photos WHERE id = ?')
    .bind(id)
    .first();
  if (!row?.r2_key) return new Response('Not found', { status: 404 });

  const obj = await env.ALBUM_BUCKET.get(row.r2_key);
  if (!obj) return new Response('File not found in R2', { status: 404 });

  const url = new URL(request.url);
  const isDownload = url.searchParams.get('download') === '1';
  const safeName = String(row.filename || `laorskt-${id}.png`).replace(/[^\w.\-\uAC00-\uD7A3 ]+/g, '_');

  const headers = new Headers();
  headers.set('Content-Type', row.content_type || obj.httpMetadata?.contentType || 'image/png');
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  if (isDownload) {
    headers.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(safeName)}`);
  }
  return new Response(obj.body, { headers });
}
