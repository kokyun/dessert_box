import { guessRole, parseItemLevel } from './week.js';

// D1 바인딩이 없을 때(wrangler 미실행 로컬 개발 등)를 위한 인메모리 폴백 저장소
// 실제 Cloudflare Pages 환경에서는 env.DB (D1)만 사용합니다.
export function requireDb(env) {
  if (!env?.DB) {
    return null;
  }
  return env.DB;
}

export async function listMembersWithCharacters(db) {
  const membersRes = await db
    .prepare('SELECT id, nickname, main_character_name, COALESCE(is_active, 1) AS is_active, created_at FROM members ORDER BY id ASC')
    .all();
  const charsRes = await db
    .prepare(
      'SELECT id, member_id, server_name, character_name, character_class_name, character_level, item_avg_level, combat_power, updated_at FROM characters'
    )
    .all();

  const byMember = new Map();
  for (const c of charsRes.results || []) {
    if (!byMember.has(c.member_id)) byMember.set(c.member_id, []);
    byMember.get(c.member_id).push(c);
  }

  return (membersRes.results || []).map((m) => {
    const characters = (byMember.get(m.id) || []).sort(
      (a, b) => parseItemLevel(b.item_avg_level) - parseItemLevel(a.item_avg_level)
    );
    return { ...m, is_active: m.is_active !== 0, characters };
  });
}

export async function upsertMemberRoster(db, { nickname, mainCharacterName, siblings }) {
  const cleanNick = (nickname || mainCharacterName || '').trim();
  const cleanMain = (mainCharacterName || '').trim();
  if (!cleanNick || !Array.isArray(siblings) || !siblings.length) {
    throw new Error('유효한 닉네임과 원정대 목록이 필요합니다.');
  }

  // 기존 멤버 확인 (메인 캐릭터명 또는 닉네임 기준)
  let member = await db
    .prepare('SELECT id, nickname, main_character_name FROM members WHERE nickname = ? OR main_character_name = ? LIMIT 1')
    .bind(cleanNick, cleanMain)
    .first();

  if (!member) {
    const inserted = await db
      .prepare('INSERT INTO members (nickname, main_character_name) VALUES (?, ?) RETURNING id, nickname, main_character_name')
      .bind(cleanNick, cleanMain)
      .first();
    member = inserted;
  } else {
    await db
      .prepare('UPDATE members SET main_character_name = ? WHERE id = ?')
      .bind(cleanMain, member.id)
      .run();
  }

  const stmts = siblings.map((c) =>
    db
      .prepare(
        `INSERT INTO characters (member_id, server_name, character_name, character_class_name, character_level, item_avg_level, combat_power, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(character_name) DO UPDATE SET
           member_id = excluded.member_id,
           server_name = excluded.server_name,
           character_class_name = excluded.character_class_name,
           character_level = excluded.character_level,
           item_avg_level = excluded.item_avg_level,
           combat_power = COALESCE(excluded.combat_power, characters.combat_power),
           updated_at = datetime('now')`
      )
      .bind(
        member.id,
        c.ServerName || c.server_name || '-',
        c.CharacterName || c.character_name,
        c.CharacterClassName || c.character_class_name || '-',
        Number(c.CharacterLevel ?? c.character_level ?? 0),
        String(c.ItemAvgLevel ?? c.item_avg_level ?? '0.00'),
        c.CombatPower ?? c.combat_power ?? null
      )
  );
  await db.batch(stmts);

  // 원정대 업데이트 시 기존 레이드 파티 슬롯(item_avg_level, character_class_name, server_name, member_nickname) 실시간 반영
  const syncStmts = siblings.map((c) => {
    const cName = c.CharacterName || c.character_name;
    const cClass = c.CharacterClassName || c.character_class_name || '-';
    const cServer = c.ServerName || c.server_name || '-';
    const cIlvl = String(c.ItemAvgLevel ?? c.item_avg_level ?? '0.00');
    return db
      .prepare(
        `UPDATE party_slots
         SET character_class_name = ?,
             server_name = ?,
             item_avg_level = ?,
             member_nickname = COALESCE(NULLIF(?, ''), member_nickname)
         WHERE character_name = ?`
      )
      .bind(cClass, cServer, cIlvl, member.nickname || cleanNick, cName);
  });
  if (syncStmts.length) {
    await db.batch(syncStmts);
  }

  const members = await listMembersWithCharacters(db);
  return members.find((m) => m.id === member.id) || member;
}

export async function deleteMember(db, memberId) {
  await db.prepare('DELETE FROM characters WHERE member_id = ?').bind(memberId).run();
  await db.prepare('DELETE FROM members WHERE id = ?').bind(memberId).run();
}

export async function purgePreviousWeekParties(db, currentWeekKey) {
  if (!currentWeekKey) return;
  await db
    .prepare('DELETE FROM party_slots WHERE party_id IN (SELECT id FROM parties WHERE week_key < ?)')
    .bind(currentWeekKey)
    .run();
  await db.prepare('DELETE FROM parties WHERE week_key < ?').bind(currentWeekKey).run();
}

export async function listPartiesByWeek(db, weekKey) {
  // 매주 수요일 06:00 KST 주차가 바뀌면 지난주 파티/슬롯을 D1에서 자동 초기화(정리)
  await purgePreviousWeekParties(db, weekKey);

  const partiesRes = await db
    .prepare(
      'SELECT id, week_key, raid_name, difficulty, title, scheduled_at, note, max_size, is_cleared, created_at FROM parties WHERE week_key = ? ORDER BY id ASC'
    )
    .bind(weekKey)
    .all();

  const partyIds = (partiesRes.results || []).map((p) => p.id);
  const byParty = new Map();

  if (partyIds.length) {
    const placeholders = partyIds.map(() => '?').join(',');
    const slotsRes = await db
      .prepare(
        `SELECT id, party_id, slot_order, team_no, role, member_nickname, character_name, character_class_name, server_name, item_avg_level
         FROM party_slots WHERE party_id IN (${placeholders}) ORDER BY team_no ASC, slot_order ASC, id ASC`
      )
      .bind(...partyIds)
      .all();

    for (const s of slotsRes.results || []) {
      if (!byParty.has(s.party_id)) byParty.set(s.party_id, []);
      byParty.get(s.party_id).push(s);
    }
  }

  return (partiesRes.results || []).map((p) => ({
    ...p,
    is_cleared: Boolean(p.is_cleared),
    slots: byParty.get(p.id) || [],
  }));
}

export async function createParty(db, payload) {
  const row = await db
    .prepare(
      `INSERT INTO parties (week_key, raid_name, difficulty, title, scheduled_at, note, max_size, is_cleared)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)
       RETURNING id, week_key, raid_name, difficulty, title, scheduled_at, note, max_size, is_cleared, created_at`
    )
    .bind(
      payload.week_key,
      payload.raid_name,
      payload.difficulty || '하드',
      payload.title || '1공대',
      payload.scheduled_at || '',
      payload.note || '',
      Number(payload.max_size || 8)
    )
    .first();

  return { ...row, is_cleared: Boolean(row.is_cleared), slots: [] };
}

export async function addPartySlot(db, partyId, payload) {
  const role = payload.role || guessRole(payload.character_class_name);
  const teamNo = Number(payload.team_no || 1);
  const maxOrderRow = await db
    .prepare('SELECT COALESCE(MAX(slot_order), -1) AS max_order FROM party_slots WHERE party_id = ? AND team_no = ?')
    .bind(partyId, teamNo)
    .first();
  const nextOrder = Number(maxOrderRow?.max_order ?? -1) + 1;

  return db
    .prepare(
      `INSERT INTO party_slots (party_id, slot_order, team_no, role, member_nickname, character_name, character_class_name, server_name, item_avg_level)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING id, party_id, slot_order, team_no, role, member_nickname, character_name, character_class_name, server_name, item_avg_level`
    )
    .bind(
      partyId,
      nextOrder,
      teamNo,
      role,
      payload.member_nickname || '',
      payload.character_name,
      payload.character_class_name || '',
      payload.server_name || '',
      String(payload.item_avg_level || '0.00')
    )
    .first();
}
