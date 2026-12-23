import { addPartySlot, requireDb } from '../../../../lib/store.js';

export async function onRequestPost({ env, params, request }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }
  const partyId = Number(params.id);
  if (!partyId) {
    return Response.json({ error: '유효한 파티 ID가 필요합니다.' }, { status: 400 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 JSON 요청입니다.' }, { status: 400 });
  }

  if (!body.character_name && !body.characterName) {
    return Response.json({ error: '배치할 캐릭터명이 필요합니다.' }, { status: 400 });
  }

  const slot = await addPartySlot(db, partyId, {
    team_no: body.team_no ?? body.teamNo ?? 1,
    role: body.role,
    member_nickname: body.member_nickname ?? body.memberNickname ?? '',
    character_name: body.character_name ?? body.characterName,
    character_class_name: body.character_class_name ?? body.characterClassName ?? '',
    server_name: body.server_name ?? body.serverName ?? '',
    item_avg_level: body.item_avg_level ?? body.itemAvgLevel ?? '0.00',
  });

  return Response.json({ ok: true, slot }, { status: 201 });
}

export async function onRequestDelete({ env, params, request }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }
  const partyId = Number(params.id);
  const url = new URL(request.url);
  const slotId = Number(url.searchParams.get('slotId'));
  if (!partyId || !slotId) {
    return Response.json({ error: 'partyId와 slotId가 필요합니다.' }, { status: 400 });
  }
  await db.prepare('DELETE FROM party_slots WHERE id = ? AND party_id = ?').bind(slotId, partyId).run();
  return Response.json({ ok: true });
}
