import { guessRole, parseItemLevel } from './week.js';

export const MAX_CHARS_PER_ROSTER = 6;
export const MAX_RUNS_PER_CHAR = 2;

// 2026-12-23 로스트아크 2부 공식 업데이트 기준
// - 파티 모드: 하드 / 마스터 / 나이트메어 (지평의 성당은 나이트메어 없음)
// - 동료레이드 (1인 + NPC): 노말 / 하드 / 마스터
export const RAID_CATALOG = [
  {
    name: '벨가르딘',
    size: 8,
    difficulties: {
      하드: { ilvl: 1740, cp: 3400 },
      마스터: { ilvl: 1765, cp: 5700 },
      나이트메어: { ilvl: 1790, cp: 8800 },
    },
    companionDifficulties: {
      노말: { ilvl: 1715, cp: 2000 },
      하드: { ilvl: 1740, cp: 3400 },
      마스터: { ilvl: 1765, cp: 5700 },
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
    companionDifficulties: {
      노말: { ilvl: 1700, cp: 1250 },
      하드: { ilvl: 1715, cp: 2650 },
      마스터: { ilvl: 1740, cp: 4400 },
    },
  },
  {
    name: '지평의 성당',
    size: 4,
    difficulties: {
      하드: { ilvl: 1715, cp: 2350 },
      마스터: { ilvl: 1740, cp: 3900 },
    },
    companionDifficulties: {
      노말: { ilvl: 1700, cp: 1000 },
      하드: { ilvl: 1715, cp: 2350 },
      마스터: { ilvl: 1740, cp: 3900 },
    },
  },
];

export function findRaid(raidName, difficulty, mode = 'party') {
  const entry = RAID_CATALOG.find((r) => String(raidName || '').includes(r.name));
  if (!entry) return null;
  const isCompanion = mode === 'companion' || mode === '동료' || difficulty === '노말';
  const map = isCompanion ? entry.companionDifficulties : entry.difficulties;
  const diff = map?.[difficulty];
  if (!diff) return null;
  return {
    ...entry,
    mode: isCompanion ? 'companion' : 'party',
    size: isCompanion ? 1 : entry.size,
    difficulty,
    ...diff,
  };
}

function normName(s) {
  return String(s || '').trim().normalize('NFC').toLowerCase();
}

function createUsageTracker(existingParties) {
  const rosterChars = new Map(); // normNick -> Set<charName>
  const charRuns = new Map(); // charName -> number
  const charRaids = new Map(); // charName -> Set<raidName>

  const record = (nickname, charName, raidName) => {
    if (!charName) return;
    const nk = normName(nickname);
    if (nk) {
      if (!rosterChars.has(nk)) rosterChars.set(nk, new Set());
      rosterChars.get(nk).add(charName);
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

function buildEligiblePool(members, usage, usedRostersInParty, usedCharsInParty, raid, excludeSet = new Set()) {
  const pool = [];
  for (const m of members || []) {
    const nk = normName(m.nickname);
    if (excludeSet.has(nk)) continue;
    if (usedRostersInParty.has(nk)) continue;
    const rSet = usage.rosterChars.get(nk) || new Set();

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
        cp,
        alreadyCounted,
      });
    }
  }
  return pool;
}

function pickBestCandidate(pool, desiredRole, teamClasses) {
  const hasStriker = teamClasses.has('스트라이커');
  const hasWarlord = teamClasses.has('워로드');

  const filtered = desiredRole ? pool.filter((c) => c.role === desiredRole) : [...pool];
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

export function solvePartyRequests(members, existingParties, requests, options = {}) {
  const excludeSet = new Set((options.excludeNicknames || []).map(normName).filter(Boolean));
  const usage = createUsageTracker(existingParties);
  const partiesToCreate = [];
  const notes = [];
  let partyIndex = (existingParties || []).length;

  for (const req of requests || []) {
    const mode = req.mode === 'companion' || req.mode === '동료' || req.difficulty === '노말' ? 'companion' : 'party';
    const raid = findRaid(req.raid_name, req.difficulty, mode);
    if (!raid) {
      notes.push(`지원하지 않는 레이드/난이도 요청 무시: ${req.raid_name || '?'} ${req.difficulty || '?'}`);
      continue;
    }

    const count = Math.min(Math.max(Number(req.count) || 1, 1), 12);
    for (let k = 0; k < count; k++) {
      partyIndex += 1;
      const defaultTitle = raid.mode === 'companion' ? '동료' : `${partyIndex}공대`;
      const title = req.title && count === 1 ? String(req.title) : defaultTitle;
      const slots = [];
      const usedRostersInParty = new Set();
      const usedCharsInParty = new Set();
      const shortage = [];

      if (raid.mode === 'companion') {
        const pool = buildEligiblePool(members, usage, usedRostersInParty, usedCharsInParty, raid, excludeSet);
        const pick = pickBestCandidate(pool, null, new Set());
        if (pick) {
          slots.push({
            team_no: 1,
            role: pick.role,
            member_nickname: pick.member_nickname,
            character_name: pick.character_name,
            character_class_name: pick.character_class_name,
            server_name: pick.server_name,
            item_avg_level: pick.item_avg_level,
            combat_power: pick.cp !== null ? pick.cp.toLocaleString('ko-KR') : null,
          });
          usage.record(pick.member_nickname, pick.character_name, raid.name);
        } else {
          shortage.push('동료레이드 배정 가능 캐릭 0/1');
        }
      } else {
        const teamCount = Math.max(1, Math.ceil(raid.size / 4));
        for (let t = 1; t <= teamCount; t++) {
          const teamClasses = new Set();

          let pool = buildEligiblePool(members, usage, usedRostersInParty, usedCharsInParty, raid, excludeSet);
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
            usedRostersInParty.add(normName(sup.member_nickname));
            usedCharsInParty.add(sup.character_name);
            teamClasses.add(sup.character_class_name);
            usage.record(sup.member_nickname, sup.character_name, raid.name);
          } else {
            shortage.push(`${t}파티 서포터 0/1`);
          }

          let dpsPicked = 0;
          for (let d = 0; d < 3; d++) {
            pool = buildEligiblePool(members, usage, usedRostersInParty, usedCharsInParty, raid, excludeSet);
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
            usedRostersInParty.add(normName(dps.member_nickname));
            usedCharsInParty.add(dps.character_name);
            teamClasses.add(dps.character_class_name);
            usage.record(dps.member_nickname, dps.character_name, raid.name);
            dpsPicked += 1;
          }
          if (dpsPicked < 3) {
            shortage.push(`${t}파티 딜러 ${dpsPicked}/3`);
          }
        }
      }

      if (shortage.length) {
        notes.push(
          `[${raid.mode === 'companion' ? '동료 · ' : ''}${raid.difficulty}] ${raid.name} · ${title} (컷 Lv.${raid.ilvl}/전투력 ${raid.cp}): 인원 부족 (${shortage.join(', ')})`
        );
      }

      partiesToCreate.push({
        raid_name: raid.name,
        difficulty: raid.difficulty,
        title,
        max_size: raid.size,
        scheduled_at: String(req.scheduled_at || ''),
        note: String(req.note || (shortage.length ? `인원 부족: ${shortage.join(', ')}` : raid.mode === 'companion' ? '동료레이드' : '규칙 자동 편성')),
        ilvl_cut: raid.ilvl,
        cp_cut: raid.cp,
        slots,
      });
    }
  }

  return { partiesToCreate, notes };
}

// 이미 만들어진 파티/동료레이드와 겹치지 않게 현재 가능한 '모든' 풀파티(4/4, 8/8)를 상위 난이도부터 전부 생성
export function generateAllPossibleParties(members, existingParties, options = {}) {
  const excludeSet = new Set((options.excludeNicknames || []).map(normName).filter(Boolean));
  const usage = createUsageTracker(existingParties);
  const partiesToCreate = [];
  const notes = [];
  let partyIndex = (existingParties || []).length;

  const sweepOrder = [
    { raid_name: '벨가르딘', difficulty: '나이트메어' },
    { raid_name: '벨가르딘', difficulty: '마스터' },
    { raid_name: '벨가르딘', difficulty: '하드' },
    { raid_name: '세르카', difficulty: '나이트메어' },
    { raid_name: '세르카', difficulty: '마스터' },
    { raid_name: '세르카', difficulty: '하드' },
    { raid_name: '지평의 성당', difficulty: '마스터' },
    { raid_name: '지평의 성당', difficulty: '하드' },
  ];

  const MAX_TOTAL_PARTIES = 30;

  for (const target of sweepOrder) {
    const raid = findRaid(target.raid_name, target.difficulty, 'party');
    if (!raid) continue;

    while (partiesToCreate.length < MAX_TOTAL_PARTIES) {
      const tempUsage = {
        rosterChars: new Map([...usage.rosterChars.entries()].map(([k, v]) => [k, new Set(v)])),
        charRuns: new Map(usage.charRuns),
        charRaids: new Map([...usage.charRaids.entries()].map(([k, v]) => [k, new Set(v)])),
        record(nickname, charName, rName) {
          if (!charName) return;
          const nk = normName(nickname);
          if (nk) {
            if (!this.rosterChars.has(nk)) this.rosterChars.set(nk, new Set());
            this.rosterChars.get(nk).add(charName);
          }
          this.charRuns.set(charName, (this.charRuns.get(charName) || 0) + 1);
          const rk = RAID_CATALOG.find((r) => String(rName || '').includes(r.name))?.name || String(rName || '');
          if (rk) {
            if (!this.charRaids.has(charName)) this.charRaids.set(charName, new Set());
            this.charRaids.get(charName).add(rk);
          }
        },
      };

      const teamCount = Math.max(1, Math.ceil(raid.size / 4));
      const slots = [];
      const usedRostersInParty = new Set();
      const usedCharsInParty = new Set();
      let fullOk = true;

      for (let t = 1; t <= teamCount; t++) {
        const teamClasses = new Set();

        let pool = buildEligiblePool(members, tempUsage, usedRostersInParty, usedCharsInParty, raid, excludeSet);
        const sup = pickBestCandidate(pool, '서포터', teamClasses);
        if (!sup) {
          fullOk = false;
          break;
        }
        slots.push({
          team_no: t,
          role: '서포터',
          member_nickname: sup.member_nickname,
          character_name: sup.character_name,
          character_class_name: sup.character_class_name,
          server_name: sup.server_name,
          item_avg_level: sup.item_avg_level,
        });
        usedRostersInParty.add(normName(sup.member_nickname));
        usedCharsInParty.add(sup.character_name);
        teamClasses.add(sup.character_class_name);
        tempUsage.record(sup.member_nickname, sup.character_name, raid.name);

        for (let d = 0; d < 3; d++) {
          pool = buildEligiblePool(members, tempUsage, usedRostersInParty, usedCharsInParty, raid, excludeSet);
          const dps = pickBestCandidate(pool, '딜러', teamClasses);
          if (!dps) {
            fullOk = false;
            break;
          }
          slots.push({
            team_no: t,
            role: '딜러',
            member_nickname: dps.member_nickname,
            character_name: dps.character_name,
            character_class_name: dps.character_class_name,
            server_name: dps.server_name,
            item_avg_level: dps.item_avg_level,
          });
          usedRostersInParty.add(normName(dps.member_nickname));
          usedCharsInParty.add(dps.character_name);
          teamClasses.add(dps.character_class_name);
          tempUsage.record(dps.member_nickname, dps.character_name, raid.name);
        }
        if (!fullOk) break;
      }

      if (!fullOk) break;

      for (const s of slots) {
        usage.record(s.member_nickname, s.character_name, raid.name);
      }
      partyIndex += 1;
      partiesToCreate.push({
        raid_name: raid.name,
        difficulty: raid.difficulty,
        title: `${partyIndex}공대`,
        max_size: raid.size,
        scheduled_at: '',
        note: '전체 자동 편성',
        ilvl_cut: raid.ilvl,
        cp_cut: raid.cp,
        slots,
      });
    }
  }

  if (!partiesToCreate.length) {
    notes.push('현재 남은 캐릭터로 새로 구성할 수 있는 풀파티(딜러3+서포터1, 중복/컷/주간제한 준수)가 없습니다.');
  }

  return { partiesToCreate, notes };
}
