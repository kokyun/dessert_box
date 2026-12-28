import { getCurrentUser } from '../../lib/auth.js';
import { requireDb, upsertCharactersIntoMember, upsertMemberRoster } from '../../lib/store.js';
import { parseItemLevel } from '../../lib/week.js';

const LOSTARK_API_BASE = 'https://developer-lostark.game.onstove.com';

async function enrichCombatPower(siblings, apiKey) {
  if (!apiKey || !Array.isArray(siblings)) return siblings;
  const targets = siblings.filter((c) => parseItemLevel(c.ItemAvgLevel ?? c.item_avg_level) >= 1700);
  await Promise.all(
    targets.map(async (c) => {
      const name = c.CharacterName || c.character_name;
      if (!name) return;
      try {
        const res = await fetch(
          `${LOSTARK_API_BASE}/armories/characters/${encodeURIComponent(name)}/profiles`,
          { headers: { accept: 'application/json', authorization: `bearer ${apiKey}` } }
        );
        if (!res.ok) return;
        const profile = await res.json();
        if (profile?.CombatPower) c.CombatPower = String(profile.CombatPower);
      } catch {}
    })
  );
  return siblings;
}

async function loadUserPrefs(db, userId) {
  const [hidRes, subRes] = await Promise.all([
    db.prepare('SELECT character_name FROM user_hidden_chars WHERE user_id = ?').bind(userId).all(),
    db
      .prepare('SELECT id, label, main_character_name, member_id, created_at FROM user_sub_accounts WHERE user_id = ? ORDER BY id ASC')
      .bind(userId)
      .all(),
  ]);
  return {
    hiddenChars: (hidRes.results || []).map((r) => r.character_name),
    subAccounts: subRes.results || [],
  };
}

export async function onRequestGet({ env, request }) {
  const user = await getCurrentUser(request, env);
  if (!user) return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  const db = requireDb(env);
  if (!db) return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });
  const prefs = await loadUserPrefs(db, user.id);
  return Response.json(prefs);
}

export async function onRequestPost({ env, request }) {
  const user = await getCurrentUser(request, env);
  if (!user) return Response.json({ error: '로그인이 필요합니다.' }, { status: 401 });
  const db = requireDb(env);
  if (!db) return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  if (body.action === 'toggle_hide') {
    const charName = String(body.character_name || '').trim();
    if (!charName) return Response.json({ error: '캐릭터명이 필요합니다.' }, { status: 400 });
    if (body.hidden) {
      await db
        .prepare('INSERT OR IGNORE INTO user_hidden_chars (user_id, character_name) VALUES (?, ?)')
        .bind(user.id, charName)
        .run();
    } else {
      await db
        .prepare('DELETE FROM user_hidden_chars WHERE user_id = ? AND character_name = ?')
        .bind(user.id, charName)
        .run();
    }
    const prefs = await loadUserPrefs(db, user.id);
    return Response.json({ ok: true, ...prefs });
  }

  if (body.action === 'add_sub') {
    const charName = String(body.character_name || '').trim();
    const label = String(body.label || '부계정').trim().slice(0, 20) || '부계정';
    if (!charName) return Response.json({ error: '부계정 대표 캐릭터명을 입력하세요.' }, { status: 400 });

    let memberId = user.member_id || null;
    let siblings = null;

    if (env.LOSTARK_API_KEY) {
      const res = await fetch(
        `${LOSTARK_API_BASE}/characters/${encodeURIComponent(charName)}/siblings`,
        { headers: { accept: 'application/json', authorization: `bearer ${env.LOSTARK_API_KEY}` } }
      );
      if (!res.ok) {
        return Response.json({ error: '로스트아크 API에서 해당 캐릭터를 찾지 못했습니다.' }, { status: 404 });
      }
      siblings = await res.json();
      if (!Array.isArray(siblings) || !siblings.length) {
        return Response.json({ error: '원정대 목록이 비어 있습니다.' }, { status: 404 });
      }
      await enrichCombatPower(siblings, env.LOSTARK_API_KEY);
      if (!memberId) {
        const member = await upsertMemberRoster(db, {
          nickname: user.member_nickname || user.username,
          mainCharacterName: charName,
          siblings,
        });
        memberId = member?.id || null;
      }
    }

    // sub_account 레코드를 먼저 생성해 정확한 sub_account_id를 캐릭터에 기록
    const subRow = await db
      .prepare('INSERT INTO user_sub_accounts (user_id, label, main_character_name, member_id) VALUES (?, ?, ?, ?) RETURNING id')
      .bind(user.id, label, charName, memberId)
      .first();

    if (user.member_id && Array.isArray(siblings) && siblings.length) {
      await upsertCharactersIntoMember(db, {
        memberId: user.member_id,
        memberNickname: user.member_nickname || user.username,
        siblings,
        subAccountId: subRow?.id || null,
      });
    }

    const prefs = await loadUserPrefs(db, user.id);
    return Response.json({ ok: true, ...prefs });
  }

  if (body.action === 'remove_sub') {
    const subId = Number(body.id);
    if (!subId) return Response.json({ error: '유효한 부계정 ID가 필요합니다.' }, { status: 400 });

    const sub = await db
      .prepare('SELECT id, label, main_character_name, member_id FROM user_sub_accounts WHERE id = ? AND user_id = ?')
      .bind(subId, user.id)
      .first();

    // 1) sub_account_id로 연결된 캐릭터를 DB에서 즉시 제거 (외부 API 불필요)
    try {
      await db.prepare('DELETE FROM characters WHERE sub_account_id = ?').bind(subId).run();
    } catch {}

    await db
      .prepare('DELETE FROM user_sub_accounts WHERE id = ? AND user_id = ?')
      .bind(subId, user.id)
      .run();

    if (sub) {
      // 2) 과거 별도 멤버 행으로 저장됐던 부계정 정리
      if (sub.member_id && user.member_id && sub.member_id !== user.member_id) {
        await db.prepare('DELETE FROM characters WHERE member_id = ?').bind(sub.member_id).run();
        await db.prepare('DELETE FROM members WHERE id = ?').bind(sub.member_id).run();
      }

      // 3) 마이그레이션 이전에 sub_account_id 없이 병합된 캐릭터 정리 폴백
      if (user.member_id && sub.main_character_name && env.LOSTARK_API_KEY) {
        try {
          const [subRes, mainRes] = await Promise.all([
            fetch(`${LOSTARK_API_BASE}/characters/${encodeURIComponent(sub.main_character_name)}/siblings`, {
              headers: { accept: 'application/json', authorization: `bearer ${env.LOSTARK_API_KEY}` },
            }),
            user.main_character_name
              ? fetch(`${LOSTARK_API_BASE}/characters/${encodeURIComponent(user.main_character_name)}/siblings`, {
                  headers: { accept: 'application/json', authorization: `bearer ${env.LOSTARK_API_KEY}` },
                })
              : Promise.resolve(null),
          ]);
          if (subRes?.ok) {
            const subSibs = await subRes.json();
            const mainSibs = mainRes?.ok ? await mainRes.json() : [];
            const mainSet = new Set(
              (Array.isArray(mainSibs) ? mainSibs : []).map((c) => c.CharacterName || c.character_name).filter(Boolean)
            );
            const toDelete = (Array.isArray(subSibs) ? subSibs : [])
              .map((c) => c.CharacterName || c.character_name)
              .filter((name) => name && !mainSet.has(name));
            if (toDelete.length) {
              const stmts = [];
              for (const name of toDelete) {
                stmts.push(
                  db.prepare('DELETE FROM characters WHERE member_id = ? AND character_name = ?').bind(user.member_id, name)
                );
                stmts.push(
                  db.prepare('DELETE FROM user_hidden_chars WHERE user_id = ? AND character_name = ?').bind(user.id, name)
                );
              }
              await db.batch(stmts);
            }
          }
        } catch {}
      }
    }

    const prefs = await loadUserPrefs(db, user.id);
    return Response.json({ ok: true, ...prefs });
  }

  return Response.json({ error: '지원하지 않는 요청입니다.' }, { status: 400 });
}
