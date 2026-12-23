import { guessRole, parseItemLevel } from './week.js';

export const MAX_CHARS_PER_ROSTER = 6;
export const MAX_RUNS_PER_CHAR = 2;

export const RAID_CATALOG = [
  {
    name: '벨가르딘',
    size: 8,
    difficulties: {
      하드: { ilvl: 1740, cp: 3400 },
      마스터: { ilvl: 1765, cp: 5700 },
      나이트메어: { ilvl: 1790, cp: 8800 },
    },
  },
  {
    name: '세르카',
    size: 4,
    difficulties: {
      하드: { ilvl: 1715, cp: 2650 },
      마스터: { ilvl: 1740, cp: 4400 },
      나이트메어: { ilvl: 1765, cp: 6900 },
    },
  },
  {
    name: '지평의 성당',
    size: 4,
    difficulties: {
      하드: { ilvl: 1715, cp: 2350 },
      마스터: { ilvl: 1740, cp: 3900 },
    },
  },
];

export function findRaid(raidName, difficulty) {
  const entry = RAID_CATALOG.find((r) => String(raidName || '').includes(r.name));
  if (!entry) return null;
  const diff = entry.difficulties[difficulty];
  if (!diff) return null;
  return { ...entry, difficulty, ...diff };
}

function createUsageTracker(existingParties) {
  const rosterChars = new Map(); // nickname -> Set<charName>
  const charRuns = new Map(); // charName -> number
  const charRaids = new Map(); // charName -> Set<raidName>

  const record = (nickname, charName, raidName) => {
    if (!charName) return;
    if (nickname) {
      if (!rosterChars.has(nickname)) rosterChars.set(nickname, new Set());
      rosterChars.get(nickname).add(charName);
    }
    charRuns.set(charName, (charRuns.get(charName) || 0) + 1);
    const rk = RAID_CATALOG.find((r) => String(raidName || '').includes(r.name))?.name || String(raidName || '');
    if (rk) {
      if (!charRaids.has(charName)) charRaids.set(charName, new Set());
      charRaids.get(charName).add(rk);
    }
  };

  for (const p of existingParties || []) {
    for (const s of p.slots || []) {
      record(s.member_nickname, s.character_name, p.raid_name);
    }
  }

  return { rosterChars, charRuns, charRaids, record };
}

function buildEligiblePool(members, usage, usedRostersInParty, usedCharsInParty, raid) {
  const pool = [];
  for (const m of members || []) {
    if (usedRostersInParty.has(m.nickname)) continue;
    const rSet = usage.rosterChars.get(m.nickname) || new Set();

    for (const c of m.characters || []) {
      const charName = c.character_name;
      if (usedCharsInParty.has(charName)) continue;

      const ilvl = parseItemLevel(c.item_avg_level);
      if (ilvl < raid.ilvl) continue;

      const cpRaw = c.combat_power ?? c.CombatPower;
      const cp = cpRaw !== undefined && cpRaw !== null && cpRaw !== '' ? Number(String(cpRaw).replace(/,/g, '')) : null;
      if (cp !== null && Number.isFinite(cp) && cp > 0 && cp < raid.cp) continue;

      const runs = usage.charRuns.get(charName) || 0;
      if (runs >= MAX_RUNS_PER_CHAR) continue;

      const raidsDone = usage.charRaids.get(charName) || new Set();
      if (raidsDone.has(raid.name)) continue;

      const alreadyCounted = rSet.has(charName);
      if (!alreadyCounted && rSet.size >= MAX_CHARS_PER_ROSTER) continue;

      pool.push({
        member_nickname: m.nickname,
        character_name: charName,
        character_class_name: c.character_class_name,
        server_name: c.server_name,
        item_avg_level: c.item_avg_level,
        role: guessRole(c.character_class_name),
        ilvl,
        alreadyCounted,
      });
    }
  }
  return pool;
}

function pickBestCandidate(pool, desiredRole, teamClasses) {
  const hasStriker = teamClasses.has('스트라이커');
  const hasWarlord = teamClasses.has('워로드');

  const filtered = pool.filter((c) => c.role === desiredRole);
  if (!filtered.length) return null;

  filtered.sort((a, b) => {
    const synA = (hasStriker && a.character_class_name === '워로드') || (hasWarlord && a.character_class_name === '스트라이커') ? 1 : 0;
    const synB = (hasStriker && b.character_class_name === '워로드') || (hasWarlord && b.character_class_name === '스트라이커') ? 1 : 0;
    if (synA !== synB) return synB - synA;
    if (a.alreadyCounted !== b.alreadyCounted) return a.alreadyCounted ? -1 : 1;
    return b.ilvl - a.ilvl;
  });

  return filtered[0];
}

export function solvePartyRequests(members, existingParties, requests) {
  const usage = createUsageTracker(existingParties);
  const partiesToCreate = [];
  const notes = [];
  let partyIndex = (existingParties || []).length;

  for (const req of requests || []) {
    const raid = findRaid(req.raid_name, req.difficulty);
    if (!raid) {
      notes.push(`지원하지 않는 레이드/난이도 요청 무시: ${req.raid_name || '?'} ${req.difficulty || '?'} (노말은 솔플 전용)`);
      continue;
    }

    const count = Math.min(Math.max(Number(req.count) || 1, 1), 6);
    for (let k = 0; k < count; k++) {
      partyIndex += 1;
      const title = req.title && count === 1 ? String(req.title) : `${partyIndex}공대`;
      const teamCount = Math.max(1, Math.ceil(raid.size / 4));
      const slots = [];
      const usedRostersInParty = new Set();
      const usedCharsInParty = new Set();
      const shortage = [];

      for (let t = 1; t <= teamCount; t++) {
        const teamClasses = new Set();

        // 1) 서포터 1명 우선 확보
        let pool = buildEligiblePool(members, usage, usedRostersInParty, usedCharsInParty, raid);
        const sup = pickBestCandidate(pool, '서포터', teamClasses);
        if (sup) {
          slots.push({
            team_no: t,
            role: '서포터',
            member_nickname: sup.member_nickname,
            character_name: sup.character_name,
            character_class_name: sup.character_class_name,
            server_name: sup.server_name,
            item_avg_level: sup.item_avg_level,
          });
          usedRostersInParty.add(sup.member_nickname);
          usedCharsInParty.add(sup.character_name);
          teamClasses.add(sup.character_class_name);
          usage.record(sup.member_nickname, sup.character_name, raid.name);
        } else {
          shortage.push(`${t}파티 서포터 0/1`);
        }

        // 2) 딜러 3명 확보 (스커-워로드 시너지 우선)
        let dpsPicked = 0;
        for (let d = 0; d < 3; d++) {
          pool = buildEligiblePool(members, usage, usedRostersInParty, usedCharsInParty, raid);
          const dps = pickBestCandidate(pool, '딜러', teamClasses);
          if (!dps) break;
          slots.push({
            team_no: t,
            role: '딜러',
            member_nickname: dps.member_nickname,
            character_name: dps.character_name,
            character_class_name: dps.character_class_name,
            server_name: dps.server_name,
            item_avg_level: dps.item_avg_level,
          });
          usedRostersInParty.add(dps.member_nickname);
          usedCharsInParty.add(dps.character_name);
          teamClasses.add(dps.character_class_name);
          usage.record(dps.member_nickname, dps.character_name, raid.name);
          dpsPicked += 1;
        }
        if (dpsPicked < 3) {
          shortage.push(`${t}파티 딜러 ${dpsPicked}/3`);
        }
      }

      if (shortage.length) {
        notes.push(
          `[${raid.difficulty}] ${raid.name} · ${title} (컷 Lv.${raid.ilvl}/전투력 ${raid.cp}): 인원 부족 (${shortage.join(', ')})`
        );
      }

      partiesToCreate.push({
        raid_name: raid.name,
        difficulty: raid.difficulty,
        title,
        max_size: raid.size,
        scheduled_at: String(req.scheduled_at || ''),
        note: String(req.note || (shortage.length ? `인원 부족: ${shortage.join(', ')}` : '규칙 자동 편성')),
        ilvl_cut: raid.ilvl,
        cp_cut: raid.cp,
        slots,
      });
    }
  }

  return { partiesToCreate, notes };
}
