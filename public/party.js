// ==================== 이번주 레이드 / 파티매칭 (딸깍 위저드 + 주간 제한 + 자동 선택) ====================
const DEFAULT_SEED_CHARACTER = '실험용거너쥐';
const SUPPORT_CLASSES = new Set(['바드', '홀리나이트', '도화가', '발키리']);
const MAX_CHARS_PER_ROSTER = 6;
const MAX_RUNS_PER_CHAR = 3;

// 2026-12-23 로스트아크 2부 공식 업데이트 기준
// - 파티레이드: 하드 / 마스터 / 나이트메어 (지평의 성당은 나이트메어 없음)
// - 동료레이드 (1인 + NPC): 노말 / 하드 / 마스터
const RAID_CATALOG = [
  {
    name: '벨가르딘',
    fullName: '죽음의 계율자, 벨가르딘',
    category: '그림자 레이드',
    size: 8,
    reward: '티어 4 장비',
    difficulties: {
      하드: { mode: '파티', ilvl: 1740, cp: 3400, g1: 20000, g2: 30000, g1More: 6400, g2More: 9600, bound: '귀속 25,000' },
      마스터: { mode: '파티', ilvl: 1765, cp: 5700, g1: 24800, g2: 37200, g1More: 7940, g2More: 11900, bound: '귀속 15,500' },
      나이트메어: { mode: '파티', ilvl: 1790, cp: 8800, g1: 30000, g2: 45000, g1More: 9600, g2More: 14400, bound: '거래 가능' },
    },
    companionDifficulties: {
      노말: { mode: '동료', ilvl: 1715, cp: 2000, g1: 16000, g2: 24000, g1More: 5120, g2More: 7680, bound: '전액 귀속' },
      하드: { mode: '동료', ilvl: 1740, cp: 3400, g1: 20000, g2: 30000, g1More: 6400, g2More: 9600, bound: '전액 귀속' },
      마스터: { mode: '동료', ilvl: 1765, cp: 5700, g1: 24800, g2: 37200, g1More: 7940, g2More: 11900, bound: '전액 귀속' },
    },
  },
  {
    name: '세르카',
    fullName: '고통의 마녀, 세르카',
    category: '그림자 레이드',
    size: 4,
    reward: '티어 4 장신구',
    difficulties: {
      하드: { mode: '파티', ilvl: 1715, cp: 2650, g1: 16500, g2: 25500, g1More: 5280, g2More: 8160, bound: '귀속 31,500' },
      마스터: { mode: '파티', ilvl: 1740, cp: 4400, g1: 20000, g2: 30000, g1More: 6400, g2More: 9600, bound: '귀속 25,000' },
      나이트메어: { mode: '파티', ilvl: 1765, cp: 6900, g1: 25600, g2: 38400, g1More: 8190, g2More: 12290, bound: '귀속 16,000' },
    },
    companionDifficulties: {
      노말: { mode: '동료', ilvl: 1700, cp: 1250, g1: 13500, g2: 16500, g1More: 4320, g2More: 5280, bound: '전액 귀속' },
      하드: { mode: '동료', ilvl: 1715, cp: 2650, g1: 16500, g2: 25500, g1More: 5280, g2More: 8160, bound: '전액 귀속' },
      마스터: { mode: '동료', ilvl: 1740, cp: 4400, g1: 20000, g2: 30000, g1More: 6400, g2More: 9600, bound: '전액 귀속' },
    },
  },
  {
    name: '지평의 성당',
    fullName: '지평의 성당',
    category: '어비스 던전',
    size: 4,
    reward: '티어 4 장비/장신구',
    difficulties: {
      하드: { mode: '파티', ilvl: 1715, cp: 2350, g1: 16000, g2: 24000, g1More: 5120, g2More: 7680, bound: '전액 귀속' },
      마스터: { mode: '파티', ilvl: 1740, cp: 3900, g1: 20000, g2: 30000, g1More: 6400, g2More: 9600, bound: '전액 귀속' },
    },
    companionDifficulties: {
      노말: { mode: '동료', ilvl: 1700, cp: 1000, g1: 13500, g2: 16500, g1More: 4320, g2More: 5280, bound: '전액 귀속' },
      하드: { mode: '동료', ilvl: 1715, cp: 2350, g1: 16000, g2: 24000, g1More: 5120, g2More: 7680, bound: '전액 귀속' },
      마스터: { mode: '동료', ilvl: 1740, cp: 3900, g1: 20000, g2: 30000, g1More: 6400, g2More: 9600, bound: '전액 귀속' },
    },
  },
];

function getRaidMeta(raidName, difficulty, mode = 'party') {
  const entry = RAID_CATALOG.find((r) => raidName && raidName.includes(r.name));
  if (!entry) return null;
  const isCompanion = mode === 'companion' || difficulty === '노말';
  const map = isCompanion ? entry.companionDifficulties : entry.difficulties;
  const diff = map?.[difficulty] || null;
  return { ...entry, isCompanion, size: isCompanion ? 1 : entry.size, diff };
}

function getClientWeekKey() {
  const kstMs = Date.now() + 9 * 3600 * 1000 - 6 * 3600 * 1000;
  const kst = new Date(kstMs);
  const diffToWed = (kst.getUTCDay() - 3 + 7) % 7;
  const wed = new Date(kstMs - diffToWed * 86400 * 1000);
  const y = wed.getUTCFullYear();
  const m = String(wed.getUTCMonth() + 1).padStart(2, '0');
  const d = String(wed.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function guessRole(cls) {
  return SUPPORT_CLASSES.has(cls) ? '서포터' : '딜러';
}

function pEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function pIlvl(str) {
  return Number(String(str || '0').replace(/,/g, '')) || 0;
}

function pCombatPower(c) {
  const raw = c?.combat_power ?? c?.CombatPower;
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(String(raw).replace(/,/g, ''));
  return Number.isFinite(num) && num > 0 ? num : null;
}

// ==================== 원정대 구분 색상 배지 ====================
function getRosterColorClass(nickname) {
  if (!nickname) return 'roster-c0';
  const idx = partyState.members.findIndex((m) => m.nickname === nickname);
  if (idx >= 0) return `roster-c${idx % 6}`;
  let hash = 0;
  for (let i = 0; i < nickname.length; i++) hash = (hash * 31 + nickname.charCodeAt(i)) >>> 0;
  return `roster-c${hash % 6}`;
}

function makeRosterTag(nickname) {
  const label = nickname || '미지정';
  const tag = pEl('span', `roster-tag ${getRosterColorClass(label)}`);
  tag.appendChild(pEl('span', 'roster-dot'));
  tag.appendChild(document.createTextNode(label));
  return tag;
}

// ==================== 주간 제한 집계 (1원정대 6캐릭 / 캐릭당 2회 / 같은 던전 중복 제한) ====================
function normalizeRaidKey(raidName) {
  const entry = RAID_CATALOG.find((r) => raidName && raidName.includes(r.name));
  return entry ? entry.name : String(raidName || '').trim();
}

function computeWeeklyUsage(allParties, extraSlots = [], extraRaidName = '') {
  const rosterChars = new Map(); // nickname -> Set<character_name>
  const charRuns = new Map(); // character_name -> number
  const charRaids = new Map(); // character_name -> Set<raidKey>

  const record = (nickname, charName, raidName) => {
    if (!charName) return;
    const nick = nickname || '';
    if (nick) {
      if (!rosterChars.has(nick)) rosterChars.set(nick, new Set());
      rosterChars.get(nick).add(charName);
    }
    charRuns.set(charName, (charRuns.get(charName) || 0) + 1);
    const rk = normalizeRaidKey(raidName);
    if (rk) {
      if (!charRaids.has(charName)) charRaids.set(charName, new Set());
      charRaids.get(charName).add(rk);
    }
  };

  for (const p of allParties || []) {
    for (const s of p.slots || []) {
      record(s.member_nickname, s.character_name, p.raid_name);
    }
  }
  for (const s of extraSlots || []) {
    record(s.member_nickname, s.character_name, extraRaidName);
  }

  return { rosterChars, charRuns, charRaids };
}

// 스마트 필터/추천 엔진
function evaluateCandidates({
  allMembers,
  existingSlots,
  activeTeamNo,
  meta,
  raidName,
  otherParties = [],
  isCompanion = false,
}) {
  const minIlvl = meta?.diff?.ilvl || 0;
  const minCp = meta?.diff?.cp || 0;
  const currentRaidKey = normalizeRaidKey(raidName || meta?.name || '');

  const usage = computeWeeklyUsage(otherParties, existingSlots, currentRaidKey);

  const usedRosters = new Set(existingSlots.map((s) => s.member_nickname).filter(Boolean));
  const usedChars = new Set(existingSlots.map((s) => s.character_name));

  const teamSlots = existingSlots.filter((s) => Number(s.team_no || 1) === Number(activeTeamNo));
  const dpsCount = teamSlots.filter((s) => s.role !== '서포터').length;
  const supCount = teamSlots.filter((s) => s.role === '서포터').length;

  const teamClasses = new Set(teamSlots.map((s) => s.character_class_name));
  const hasStriker = teamClasses.has('스트라이커');
  const hasWarlord = teamClasses.has('워로드');

  const onlySupport = !isCompanion && dpsCount >= 3 && supCount === 0;
  const onlyDps = !isCompanion && supCount >= 1 && dpsCount < 3;
  const teamFull = isCompanion ? teamSlots.length >= 1 : teamSlots.length >= 4;
  const supportFirstWarning = !isCompanion && supCount >= 1 && dpsCount < 3;

  let excludedRosterCount = 0;
  let excludedRoleCount = 0;
  let excludedSixCapCount = 0;
  let excludedTwoRunCount = 0;
  let excludedSameRaidCount = 0;
  let excludedTodoClearedCount = 0;
  let underCutCount = 0;

  const candidates = [];

  for (const m of allMembers) {
    if (m.is_active === false) continue;
    const rSet = usage.rosterChars.get(m.nickname) || new Set();
    const rosterUsedChars = rSet.size;

    for (const c of m.characters || []) {
      const charName = c.character_name;
      if (usedChars.has(charName)) continue;

      if (usedRosters.has(m.nickname)) {
        excludedRosterCount += 1;
        continue;
      }

      const runs = usage.charRuns.get(charName) || 0;
      const raidsDone = usage.charRaids.get(charName) || new Set();
      const alreadyInSameRaid = currentRaidKey && raidsDone.has(currentRaidKey);
      const todoRaidKey = /벨가/.test(String(raidName || ''))
        ? 'raid_belga'
        : /세르카/.test(String(raidName || ''))
        ? 'raid_serka'
        : /지평|성당/.test(String(raidName || ''))
        ? 'raid_cathedral'
        : null;
      const alreadyClearedInTodo =
        todoRaidKey && Array.isArray(c.cleared_raids) && c.cleared_raids.includes(todoRaidKey);
      const alreadyCountedInRoster = rSet.has(charName);
      const failSixCap = !alreadyCountedInRoster && rosterUsedChars >= MAX_CHARS_PER_ROSTER;
      const failTwoRuns = runs >= MAX_RUNS_PER_CHAR;

      if (alreadyInSameRaid) {
        excludedSameRaidCount += 1;
        continue;
      }
      if (alreadyClearedInTodo) {
        excludedTodoClearedCount += 1;
        continue;
      }
      if (failTwoRuns) {
        excludedTwoRunCount += 1;
        continue;
      }
      if (failSixCap) {
        excludedSixCapCount += 1;
        continue;
      }

      const role = guessRole(c.character_class_name);
      if (onlySupport && role !== '서포터') {
        excludedRoleCount += 1;
        continue;
      }
      if (onlyDps && role !== '딜러') {
        excludedRoleCount += 1;
        continue;
      }

      const ilvl = pIlvl(c.item_avg_level);
      const cp = pCombatPower(c);
      const failIlvl = minIlvl > 0 && ilvl < minIlvl;
      const failCp = minCp > 0 && cp !== null && cp < minCp;
      const underCut = failIlvl || failCp;
      if (underCut) underCutCount += 1;

      const isSynergyRec =
        (hasStriker && c.character_class_name === '워로드') ||
        (hasWarlord && c.character_class_name === '스트라이커');

      const synergyReason = isSynergyRec
        ? hasStriker
          ? '스커-워로드 추천'
          : '워로드-스커 추천'
        : '';

      // 골드 2회 제한 알림: 주 1회 완료 상태(마지막 골드 슬롯)에서 더 높은 골드/상위 레이드가 남아있으면 경고
      let goldWarning = '';
      let nonGoldNote = '';
      if (runs >= 2) {
        nonGoldNote = '비골드 (재료/귀속)';
      } else if (runs === 1 && meta?.diff) {
        const curGold = (meta.diff.g1 || 0) + (meta.diff.g2 || 0);
        const curCp = meta.diff.cp || 0;
        const clearedList = Array.isArray(c.cleared_raids) ? c.cleared_raids : [];
        let bestHigher = null;
        for (const r of RAID_CATALOG) {
          if (r.name === raidName || raidsDone.has(r.name)) continue;
          const tk = /벨가/.test(r.name) ? 'raid_belga' : /세르카/.test(r.name) ? 'raid_serka' : /지평|성당/.test(r.name) ? 'raid_cathedral' : null;
          if (tk && clearedList.includes(tk)) continue;
          const dMap = isCompanion ? r.companionDifficulties || r.difficulties : r.difficulties;
          for (const [dName, dInfo] of Object.entries(dMap || {})) {
            if (ilvl < dInfo.ilvl) continue;
            if (cp !== null && cp > 0 && cp < dInfo.cp) continue;
            const dGold = (dInfo.g1 || 0) + (dInfo.g2 || 0);
            const isHigher = dGold > curGold || (dGold === curGold && (dInfo.cp || 0) > curCp);
            if (isHigher && (!bestHigher || dGold > bestHigher.gold || (dGold === bestHigher.gold && (dInfo.cp || 0) > bestHigher.cp))) {
              bestHigher = { raid: r.name, diff: dName, gold: dGold, cp: dInfo.cp || 0 };
            }
          }
        }
        if (bestHigher) {
          goldWarning = `⚠ 상위 골드 레이드 남음 (${bestHigher.diff} ${bestHigher.raid})`;
        }
      }

      candidates.push({
        ...c,
        member_nickname: m.nickname,
        role,
        ilvl,
        cp,
        runs,
        rosterUsedChars,
        alreadyCountedInRoster,
        failIlvl,
        failCp,
        underCut,
        isSynergyRec,
        synergyReason,
        goldWarning,
        nonGoldNote,
      });
    }
  }

  candidates.sort((a, b) => {
    if (a.underCut !== b.underCut) return a.underCut ? 1 : -1;
    if (a.isSynergyRec !== b.isSynergyRec) return a.isSynergyRec ? -1 : 1;
    // 이미 6캐릭 안에 지정된 캐릭터 우선 (원정대 효율 최적화)
    if (a.alreadyCountedInRoster !== b.alreadyCountedInRoster) {
      return a.alreadyCountedInRoster ? -1 : 1;
    }
    return b.ilvl - a.ilvl;
  });

  return {
    candidates,
    dpsCount,
    supCount,
    onlySupport,
    onlyDps,
    teamFull,
    supportFirstWarning,
    excludedRosterCount,
    excludedRoleCount,
    excludedSixCapCount,
    excludedTwoRunCount,
    excludedSameRaidCount,
    excludedTodoClearedCount,
    underCutCount,
    minIlvl,
    minCp,
  };
}

// ==================== 상태 & 저장소 ====================
const partyState = {
  weekKey: '',
  members: [],
  parties: [],
  activeSlotPartyId: null,
  activeSlotTeam: 1,
  useLocalFallback: false,
};

const wizardState = {
  step: 1,
  mode: 'party', // 'party' | 'companion'
  raid: null,
  difficulty: null,
  title: '1공대',
  scheduled_at: '',
  note: '',
  activeTeam: 1,
  slots: [],
  search: '',
  showUnderCut: false,
  autoNotice: '',
};

const LS_MEMBERS = 'laorskt_members_v1';
const LS_PARTIES = 'laorskt_parties_v1';

function readLocal(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

async function loadPartyData() {
  partyState.weekKey = getClientWeekKey();
  document.getElementById('week-badge').textContent = `${partyState.weekKey} 주차`;

  try {
    const [mRes, pRes] = await Promise.all([
      fetch('/api/members', { cache: 'no-store' }),
      fetch(`/api/parties?week=${encodeURIComponent(partyState.weekKey)}`, { cache: 'no-store' }),
    ]);

    if (mRes.status === 503 || pRes.status === 503) {
      partyState.useLocalFallback = true;
      partyState.members = readLocal(LS_MEMBERS, []);
      partyState.parties = readLocal(LS_PARTIES, []).filter((p) => p.week_key === partyState.weekKey);
    } else {
      partyState.useLocalFallback = false;
      const mJson = await mRes.json();
      const pJson = await pRes.json();
      partyState.members = mJson.members || [];
      partyState.parties = pJson.parties || [];
    }
  } catch {
    partyState.useLocalFallback = true;
    partyState.members = readLocal(LS_MEMBERS, []);
    partyState.parties = readLocal(LS_PARTIES, []).filter((p) => p.week_key === partyState.weekKey);
  }

  // 최초 접속 시 기본 원정대(실험용거너쥐) 자동 등록 (로컬 폴백 전용)
  if (partyState.useLocalFallback && !partyState.members.length && !sessionStorage.getItem('laorskt_seeded')) {
    sessionStorage.setItem('laorskt_seeded', '1');
    await addRosterToPool(DEFAULT_SEED_CHARACTER, DEFAULT_SEED_CHARACTER, null, true, true);
    return;
  }

  renderPartyPage();
}

async function addRosterToPool(characterName, nickname, preloadedSiblings = null, silent = false, skipAuthCheck = false) {
  if (!skipAuthCheck && !window.authState?.isAdmin) {
    if (!silent) alert('관리자만 원정대를 등록/수정할 수 있습니다.');
    return false;
  }
  try {
    let siblings = preloadedSiblings;
    if (!siblings) {
      const rRes = await fetch(`/api/roster/${encodeURIComponent(characterName)}`);
      const rJson = await rRes.json();
      if (!rRes.ok || !Array.isArray(rJson.siblings) || !rJson.siblings.length) {
        if (!silent) alert(rJson.error || '원정대 정보를 찾지 못했습니다.');
        return false;
      }
      siblings = rJson.siblings;
    }

    if (partyState.useLocalFallback) {
      const cleanNick = (nickname || characterName).trim();
      const existing = partyState.members.find((m) => m.nickname === cleanNick || m.main_character_name === characterName);
      const chars = siblings
        .map((c) => ({
          server_name: c.ServerName,
          character_name: c.CharacterName,
          character_class_name: c.CharacterClassName,
          character_level: c.CharacterLevel,
          item_avg_level: c.ItemAvgLevel,
          combat_power: c.CombatPower ?? null,
        }))
        .sort((a, b) => pIlvl(b.item_avg_level) - pIlvl(a.item_avg_level));
      if (existing) {
        existing.main_character_name = characterName;
        existing.characters = chars;
      } else {
        partyState.members.push({
          id: Date.now(),
          nickname: cleanNick,
          main_character_name: characterName,
          characters: chars,
        });
      }
      writeLocal(LS_MEMBERS, partyState.members);
      renderPartyPage();
      return true;
    }

    const res = await fetch('/api/members', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        characterName,
        nickname: (nickname || characterName).trim(),
        siblings,
      }),
    });
    if (!res.ok) {
      const err = await res.json();
      if (!silent) alert(err.error || '원정대 추가 실패');
      return false;
    }
    await loadPartyData();
    return true;
  } catch (err) {
    if (!silent) alert(`오류: ${err.message}`);
    return false;
  }
}

window.addRosterToPartyPool = async function (characterName, siblings) {
  if (!window.authState?.isAdmin) {
    alert('관리자만 원정대를 등록할 수 있습니다.');
    return;
  }
  const nick = prompt('파티풀에 표시할 별칭을 입력하세요 (비워두면 캐릭터명 사용):', characterName);
  if (nick === null) return;
  const ok = await addRosterToPool(characterName, nick || characterName, siblings);
  if (ok) {
    alert(`${nick || characterName} 원정대(${siblings?.length || 0}명)가 파티풀에 추가되었습니다!`);
  }
};

window.onAuthChanged = function () {
  renderMembersList();
};

async function toggleMemberActive(member) {
  if (!window.authState?.isAdmin) {
    alert('관리자만 포함/제외(ON/OFF)를 변경할 수 있습니다.');
    return;
  }
  const nextActive = member.is_active === false;
  if (partyState.useLocalFallback) {
    member.is_active = nextActive;
    writeLocal(LS_MEMBERS, partyState.members);
    renderPartyPage();
    return;
  }
  const res = await fetch(`/api/members/${member.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ is_active: nextActive }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    alert(data.error || '상태 변경 실패');
    return;
  }
  member.is_active = nextActive;
  renderPartyPage();
}

async function renameMember(id, oldNickname) {
  if (!window.authState?.isAdmin) {
    alert('관리자만 별명을 변경할 수 있습니다.');
    return;
  }
  const input = prompt(`"${oldNickname}"의 새 별명을 입력하세요:`, oldNickname);
  if (input === null) return;
  const newNickname = input.trim();
  if (!newNickname || newNickname === oldNickname) return;

  if (partyState.useLocalFallback) {
    const member = partyState.members.find((m) => m.id === id);
    if (member) member.nickname = newNickname;
    for (const p of partyState.parties) {
      for (const s of p.slots || []) {
        if (s.member_nickname === oldNickname) s.member_nickname = newNickname;
      }
    }
    writeLocal(LS_MEMBERS, partyState.members);
    writeLocal(LS_PARTIES, partyState.parties);
    renderPartyPage();
    return;
  }

  const res = await fetch(`/api/members/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ nickname: newNickname }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    alert(data.error || '별명 변경에 실패했습니다.');
    return;
  }
  await loadPartyData();
}

async function removeMember(id, name) {
  if (!window.authState?.isAdmin) {
    alert('관리자만 원정대를 제거할 수 있습니다.');
    return;
  }
  if (!confirm(`"${name}" 원정대를 파티풀에서 제거할까요?`)) return;
  if (partyState.useLocalFallback) {
    partyState.members = partyState.members.filter((m) => m.id !== id);
    writeLocal(LS_MEMBERS, partyState.members);
    renderPartyPage();
    return;
  }
  await fetch(`/api/members/${id}`, { method: 'DELETE', credentials: 'same-origin' });
  await loadPartyData();
}

async function createPartyWithSlots(payload, slots) {
  if (partyState.useLocalFallback) {
    const all = readLocal(LS_PARTIES, []);
    const partyId = Date.now();
    all.push({
      id: partyId,
      week_key: partyState.weekKey,
      ...payload,
      is_cleared: false,
      slots: slots.map((s, idx) => ({ id: partyId + idx + 1, party_id: partyId, ...s })),
    });
    writeLocal(LS_PARTIES, all);
    partyState.parties = all.filter((p) => p.week_key === partyState.weekKey);
    renderPartyPage();
    return;
  }

  const res = await fetch('/api/parties', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ week_key: partyState.weekKey, ...payload }),
  });
  if (!res.ok) return;
  const { party } = await res.json();
  for (const s of slots) {
    await fetch(`/api/parties/${party.id}/slots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(s),
    });
  }
  await loadPartyData();
}

async function togglePartyCleared(party) {
  const next = !party.is_cleared;
  if (partyState.useLocalFallback) {
    party.is_cleared = next;
    writeLocal(LS_PARTIES, partyState.parties);
    renderPartyPage();
    return;
  }
  await fetch(`/api/parties/${party.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_cleared: next }),
  });
  party.is_cleared = next;
  renderPartyPage();
}

async function deleteParty(partyId, label) {
  if (!confirm(`"${label}" 파티를 삭제할까요?`)) return;
  if (partyState.useLocalFallback) {
    partyState.parties = partyState.parties.filter((p) => p.id !== partyId);
    writeLocal(LS_PARTIES, partyState.parties);
    renderPartyPage();
    return;
  }
  await fetch(`/api/parties/${partyId}`, { method: 'DELETE' });
  await loadPartyData();
}

async function addSlotToParty(partyId, payload) {
  if (partyState.useLocalFallback) {
    const p = partyState.parties.find((x) => x.id === partyId);
    if (p) {
      p.slots.push({ id: Date.now(), party_id: partyId, ...payload });
      writeLocal(LS_PARTIES, partyState.parties);
      renderPartyPage();
    }
    return;
  }
  const res = await fetch(`/api/parties/${partyId}/slots`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (res.ok) await loadPartyData();
}

async function removeSlotFromParty(partyId, slotId) {
  if (partyState.useLocalFallback) {
    const p = partyState.parties.find((x) => x.id === partyId);
    if (p) {
      p.slots = p.slots.filter((s) => s.id !== slotId);
      writeLocal(LS_PARTIES, partyState.parties);
      renderPartyPage();
    }
    return;
  }
  await fetch(`/api/parties/${partyId}/slots?slotId=${slotId}`, { method: 'DELETE' });
  await loadPartyData();
}

// ==================== 메인 화면 렌더링 ====================
function renderPartyPage() {
  renderPartyKpis();
  renderMembersList();
  renderPartiesList();
}

function renderPartyKpis() {
  const wrap = document.getElementById('party-kpis');
  wrap.innerHTML = '';
  const totalChars = partyState.members.reduce((sum, m) => sum + (m.characters?.length || 0), 0);
  const clearedCount = partyState.parties.filter((p) => p.is_cleared).length;
  const kpis = [
    ['이번주 초기화 기준', `${partyState.weekKey} (수)`, 'gold'],
    ['등록 원정대', `${partyState.members.length}명 (${totalChars}캐릭)`, ''],
    ['예정 파티', `${partyState.parties.length}개`, ''],
    ['클리어 완료', `${clearedCount} / ${partyState.parties.length}`, clearedCount && clearedCount === partyState.parties.length ? 'gold' : ''],
  ];
  for (const [label, value, cls] of kpis) {
    const box = pEl('div', 'kpi-box');
    box.appendChild(pEl('div', 'kpi-label', label));
    box.appendChild(pEl('div', `kpi-value ${cls}`, value));
    wrap.appendChild(box);
  }
}

function renderMembersList() {
  document.getElementById('member-count').textContent = partyState.members.length;
  const wrap = document.getElementById('members-list');
  wrap.innerHTML = '';

  if (!partyState.members.length) {
    wrap.appendChild(pEl('div', 'empty-state', '등록된 원정대가 없습니다.'));
    return;
  }

  const weeklyUsage = computeWeeklyUsage(partyState.parties);
  const isAdmin = Boolean(window.authState?.isAdmin);
  for (const m of partyState.members) {
    const chars = m.characters || [];
    const topChar = chars[0];
    const over1700 = chars.filter((c) => pIlvl(c.item_avg_level) >= 1700).length;
    const usedCharCount = (weeklyUsage.rosterChars.get(m.nickname) || new Set()).size;

    const isActive = m.is_active !== false;
    const card = pEl('div', `member-card ${isActive ? '' : 'inactive'}`);
    const top = pEl('div', 'member-card-top');
    const left = pEl('div');
    const nickLine = pEl('div', 'member-nick-line');
    nickLine.appendChild(makeRosterTag(m.nickname));
    if (!isActive) nickLine.appendChild(pEl('span', 'badge warn', '제외됨'));
    left.appendChild(nickLine);
    left.appendChild(
      pEl(
        'div',
        'member-sub',
        topChar ? `대표: ${topChar.character_name} · ${topChar.character_class_name}` : m.main_character_name || '-'
      )
    );
    top.appendChild(left);

    const actions = pEl('div', 'member-actions');
    if (isAdmin) {
      const toggleBtn = pEl('button', `mini-btn toggle-active-btn ${isActive ? 'on' : 'off'}`, isActive ? 'ON' : 'OFF');
      toggleBtn.title = isActive ? '클릭 시 파티 자동 편성에서 제외(OFF)' : '클릭 시 파티 자동 편성에 포함(ON)';
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMemberActive(m);
      });
      actions.appendChild(toggleBtn);
    }
    const viewBtn = pEl('button', 'mini-btn', '상세');
    viewBtn.title = '원정대 조회 탭에서 보기';
    viewBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (window.openRosterView) window.openRosterView(topChar?.character_name || m.main_character_name);
    });
    actions.appendChild(viewBtn);
    if (isAdmin) {
      const renameBtn = pEl('button', 'mini-btn', '별명');
      renameBtn.title = '원정대 별명 변경';
      renameBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        renameMember(m.id, m.nickname);
      });
      const syncBtn = pEl('button', 'mini-btn', '↻');
      syncBtn.title = '최신 원정대 동기화';
      syncBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await addRosterToPool(topChar?.character_name || m.main_character_name, m.nickname);
      });
      const delBtn = pEl('button', 'mini-btn danger', '×');
      delBtn.title = '제거';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        removeMember(m.id, m.nickname);
      });
      actions.appendChild(renameBtn);
      actions.appendChild(syncBtn);
      actions.appendChild(delBtn);
    }
    top.appendChild(actions);
    card.appendChild(top);

    const badges = pEl('div', 'member-badges');
    badges.appendChild(pEl('span', `badge ${usedCharCount >= MAX_CHARS_PER_ROSTER ? 'warn' : 'green'}`, `주간 ${usedCharCount}/${MAX_CHARS_PER_ROSTER}캐릭`));
    badges.appendChild(pEl('span', 'badge gold', `최고 ${topChar?.item_avg_level || '-'}`));
    badges.appendChild(pEl('span', 'badge blue', `1700+ ${over1700}`));
    card.appendChild(badges);

    wrap.appendChild(card);
  }
}

function getDiffBadgeClass(diff) {
  if (diff === '나이트메어') return 'nightmare';
  if (diff === '마스터') return 'master';
  if (diff === '하드') return 'warn';
  return 'blue';
}

function renderPartiesList() {
  document.getElementById('party-count').textContent = partyState.parties.length;
  const wrap = document.getElementById('parties-list');
  wrap.innerHTML = '';

  if (!partyState.parties.length) {
    const empty = pEl('div', 'empty-state');
    empty.appendChild(pEl('strong', '', '이번주 등록된 레이드 파티가 없습니다.'));
    empty.appendChild(document.createTextNode('우측 상단 "+ 파티 만들기" 버튼을 눌러 딸깍 생성하세요.'));
    wrap.appendChild(empty);
    return;
  }

  const orderedParties = [...partyState.parties].sort((a, b) => {
    const compA = Number(a.max_size) === 1 ? 1 : 0;
    const compB = Number(b.max_size) === 1 ? 1 : 0;
    if (compA !== compB) return compA - compB;
    return Number(a.id || 0) - Number(b.id || 0);
  });

  for (const party of orderedParties) {
    const card = pEl('div', `party-card ${party.is_cleared ? 'cleared' : ''}`);
    const head = pEl('div', 'party-head');

    const isCompanion = Number(party.max_size) === 1;
    const titleWrap = pEl('div', 'party-title-wrap');
    const meta = getRaidMeta(party.raid_name, party.difficulty, isCompanion ? 'companion' : 'party');
    if (isCompanion) titleWrap.appendChild(pEl('span', 'badge green', '동료레이드'));
    titleWrap.appendChild(pEl('span', `badge ${getDiffBadgeClass(party.difficulty)}`, party.difficulty));
    titleWrap.appendChild(pEl('strong', 'party-raid', `${party.raid_name} · ${party.title}`));
    if (meta?.diff) {
      const totalGold = (meta.diff.g1 + meta.diff.g2).toLocaleString('ko-KR');
      titleWrap.appendChild(
        pEl('span', 'badge', `Lv.${meta.diff.ilvl} · 전투력 ${meta.diff.cp.toLocaleString('ko-KR')} · ${totalGold}G`)
      );
    }
    if (party.scheduled_at) titleWrap.appendChild(pEl('span', 'badge gold', party.scheduled_at));
    if (party.note) titleWrap.appendChild(pEl('span', 'badge', party.note));
    head.appendChild(titleWrap);

    const controls = pEl('div', 'party-controls');
    const clearLabel = pEl('label', 'clear-toggle');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = Boolean(party.is_cleared);
    cb.addEventListener('change', () => togglePartyCleared(party));
    clearLabel.appendChild(cb);
    clearLabel.appendChild(pEl('span', '', party.is_cleared ? '클리어 완료' : '클리어 체크'));
    controls.appendChild(clearLabel);

    const delBtn = pEl('button', 'mini-btn danger', '삭제');
    delBtn.addEventListener('click', () => deleteParty(party.id, `${party.raid_name} ${party.title}`));
    controls.appendChild(delBtn);
    head.appendChild(controls);
    card.appendChild(head);

    if (meta?.diff) {
      card.appendChild(
        pEl(
          'div',
          'party-detail-line',
          `입장 조건: Lv.${meta.diff.ilvl.toLocaleString('ko-KR')} · 최소 전투력 ${meta.diff.cp.toLocaleString('ko-KR')} 이상 · 보상: ${meta.reward} · 1관문 ${meta.diff.g1.toLocaleString('ko-KR')}G / 2관문 ${meta.diff.g2.toLocaleString('ko-KR')}G (더보기 ${meta.diff.g1More.toLocaleString('ko-KR')}/${meta.diff.g2More.toLocaleString('ko-KR')}G · ${meta.diff.bound})`
        )
      );
    }

    const teamCount = isCompanion ? 1 : Math.max(1, Math.ceil((party.max_size || 8) / 4));
    const slotTarget = isCompanion ? 1 : 4;
    const teamsWrap = pEl('div', `teams-grid teams-${Math.min(teamCount, 2)}`);
    for (let t = 1; t <= teamCount; t++) {
      const teamSlots = (party.slots || []).filter((s) => Number(s.team_no || 1) === t);
      const dpsCount = teamSlots.filter((s) => s.role !== '서포터').length;
      const supCount = teamSlots.filter((s) => s.role === '서포터').length;

      const teamBox = pEl('div', `team-box ${!isCompanion && supCount >= 1 && dpsCount < 3 ? 'team-sup-warn' : ''}`);
      const teamHead = pEl('div', 'team-head');
      teamHead.appendChild(
        pEl('span', '', isCompanion ? `동료레이드 (1인 · ${teamSlots.length}/1)` : `${t}파티 · 딜 ${dpsCount}/3 · 서폿 ${supCount}/1`)
      );
      const addBtn = pEl('button', 'mini-btn', '+ 배치');
      addBtn.addEventListener('click', () => openSlotModal(party, t));
      teamHead.appendChild(addBtn);
      teamBox.appendChild(teamHead);

      if (!isCompanion && supCount >= 1 && dpsCount < 3) {
        teamBox.appendChild(pEl('div', 'inline-sup-warn', '⚠ 딜러셋 확인바람!'));
      }

      for (let i = 0; i < slotTarget; i++) {
        const s = teamSlots[i];
        if (s) {
          const row = pEl('div', 'slot-row filled');
          row.appendChild(pEl('span', `role-tag ${s.role === '서포터' ? 'sup' : 'dps'}`, s.role === '서포터' ? '서폿' : '딜'));
          const info = pEl('div', 'slot-info slot-editable');
          info.title = '클릭하여 캐릭터 변경';
          info.setAttribute('role', 'button');
          info.tabIndex = 0;
          info.addEventListener('click', () => openSlotModal(party, t, s));
          info.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openSlotModal(party, t, s);
            }
          });
          const topLine = pEl('div', 'slot-char-line');
          topLine.appendChild(pEl('span', 'slot-char', s.character_name));
          if (s.member_nickname) topLine.appendChild(makeRosterTag(s.member_nickname));
          info.appendChild(topLine);
          info.appendChild(
            pEl('span', 'slot-meta', `${s.character_class_name || ''} · ${s.item_avg_level || ''}`)
          );
          row.appendChild(info);
          const rm = pEl('button', 'slot-remove', '×');
          rm.title = '슬롯 제거';
          rm.addEventListener('click', () => removeSlotFromParty(party.id, s.id));
          row.appendChild(rm);
          teamBox.appendChild(row);
        } else {
          const emptySlot = pEl('button', 'slot-row empty', '+ 빈 슬롯');
          emptySlot.type = 'button';
          emptySlot.addEventListener('click', () => openSlotModal(party, t));
          teamBox.appendChild(emptySlot);
        }
      }
      teamsWrap.appendChild(teamBox);
    }

    card.appendChild(teamsWrap);
    wrap.appendChild(card);
  }
}

// ==================== 딸깍 파티 생성 위저드 ====================
const wizardModal = document.getElementById('wizard-modal');
const wizardBody = document.getElementById('wizard-body');
const wizardFooter = document.getElementById('wizard-footer');

function openWizard() {
  wizardState.step = 1;
  wizardState.mode = 'party';
  wizardState.raid = null;
  wizardState.difficulty = null;
  wizardState.title = `${partyState.parties.length + 1}공대`;
  wizardState.scheduled_at = '';
  wizardState.note = '';
  wizardState.activeTeam = 1;
  wizardState.slots = [];
  wizardState.search = '';
  wizardState.showUnderCut = false;
  wizardState.autoNotice = '';
  renderWizard();
  wizardModal.hidden = false;
}

function closeWizard() {
  wizardModal.hidden = true;
}

function autoSelectForActiveTeam(meta) {
  const isCompanion = Boolean(meta?.isCompanion);
  const limit = isCompanion ? 1 : 4;
  let added = 0;
  for (let i = 0; i < limit; i++) {
    const evalRes = evaluateCandidates({
      allMembers: partyState.members,
      existingSlots: wizardState.slots,
      activeTeamNo: wizardState.activeTeam,
      meta,
      raidName: wizardState.raid.name,
      otherParties: partyState.parties,
      isCompanion,
    });
    if (evalRes.teamFull) break;
    const eligible = evalRes.candidates.filter((c) => !c.underCut);
    if (!eligible.length) break;

    const pick = eligible[0];
    wizardState.slots.push({
      team_no: wizardState.activeTeam,
      role: pick.role,
      member_nickname: pick.member_nickname,
      character_name: pick.character_name,
      character_class_name: pick.character_class_name,
      server_name: pick.server_name,
      item_avg_level: pick.item_avg_level,
    });
    added += 1;
  }

  wizardState.autoNotice = added
    ? `⚡ 조건(6캐릭·주2회·같은던전·동일원정대·입장컷)에 맞춰 ${added}명을 자동 선택했습니다.`
    : '추가로 자동 선택할 수 있는 조건 충족 캐릭터가 없습니다.';
  renderWizard();
}

function renderWizard() {
  document.querySelectorAll('#wizard-steps .w-step').forEach((s) => {
    const n = Number(s.dataset.step);
    s.classList.toggle('active', n === wizardState.step);
    s.classList.toggle('done', n < wizardState.step);
  });

  wizardBody.innerHTML = '';
  wizardFooter.innerHTML = '';

  if (wizardState.step === 1) {
    wizardBody.appendChild(pEl('p', 'wizard-desc', '생성할 레이드를 클릭하세요. (동료레이드 등록 시 캐릭 2회 제한/같은 던전에 똑같이 반영됩니다)'));
    const grid = pEl('div', 'wizard-raid-grid');
    for (const r of RAID_CATALOG) {
      const card = pEl('button', 'wizard-choice-card');
      card.type = 'button';
      card.appendChild(pEl('span', 'badge gold', `${r.category} · 파티 ${r.size}인 / 동료 1인`));
      card.appendChild(pEl('strong', 'wc-title', r.name));
      card.appendChild(pEl('span', 'wc-sub', r.fullName));
      card.appendChild(pEl('span', 'wc-reward', `보상: ${r.reward}`));
      card.addEventListener('click', () => {
        wizardState.raid = r;
        wizardState.difficulty = null;
        wizardState.slots = [];
        wizardState.activeTeam = 1;
        wizardState.autoNotice = '';
        wizardState.step = 2;
        renderWizard();
      });
      grid.appendChild(card);
    }
    wizardBody.appendChild(grid);

    const cancelBtn = pEl('button', 'btn-secondary', '닫기');
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeWizard);
    wizardFooter.appendChild(cancelBtn);
    return;
  }

  if (wizardState.step === 2) {
    const r = wizardState.raid;
    const isCompanion = wizardState.mode === 'companion';
    const modeBar = pEl('div', 'filter-pills');
    const partyModeBtn = pEl('button', `pill ${!isCompanion ? 'active' : ''}`, `파티레이드 (${r.size}인 · 하드/마스터/나메)`);
    partyModeBtn.type = 'button';
    partyModeBtn.addEventListener('click', () => {
      wizardState.mode = 'party';
      renderWizard();
    });
    const compModeBtn = pEl('button', `pill ${isCompanion ? 'active' : ''}`, '동료레이드 (1인 · 노말/하드/마스터)');
    compModeBtn.type = 'button';
    compModeBtn.addEventListener('click', () => {
      wizardState.mode = 'companion';
      renderWizard();
    });
    modeBar.append(partyModeBtn, compModeBtn);
    wizardBody.appendChild(modeBar);

    wizardBody.appendChild(
      pEl(
        'p',
        'wizard-desc',
        `${r.fullName} · ${isCompanion ? '동료레이드 (1인, 전액 귀속)' : `파티레이드 (${r.size}인)`} — 난이도를 클릭하세요.`
      )
    );
    const diffMap = isCompanion ? r.companionDifficulties : r.difficulties;
    const grid = pEl('div', 'wizard-diff-grid');
    for (const [diffName, d] of Object.entries(diffMap)) {
      const totalGold = (d.g1 + d.g2).toLocaleString('ko-KR');
      const card = pEl('button', `wizard-choice-card diff-${getDiffBadgeClass(diffName)}`);
      card.type = 'button';
      card.appendChild(pEl('span', `badge ${getDiffBadgeClass(diffName)}`, `${isCompanion ? '동료 · ' : ''}${diffName}`));
      card.appendChild(pEl('strong', 'wc-title', `Lv.${d.ilvl.toLocaleString('ko-KR')}`));
      card.appendChild(pEl('span', 'wc-cp', `최소 전투력 ${d.cp.toLocaleString('ko-KR')} 이상`));
      card.appendChild(pEl('span', 'wc-sub', `총 ${totalGold}G · ${d.bound}`));
      card.addEventListener('click', () => {
        wizardState.difficulty = diffName;
        wizardState.title = isCompanion ? '동료' : `${partyState.parties.length + 1}공대`;
        wizardState.slots = [];
        wizardState.autoNotice = '';
        wizardState.step = 3;
        renderWizard();
      });
      grid.appendChild(card);
    }
    wizardBody.appendChild(grid);

    const backBtn = pEl('button', 'btn-secondary', '← 레이드 다시 선택');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      wizardState.step = 1;
      renderWizard();
    });
    wizardFooter.appendChild(backBtn);
    return;
  }

  // Step 3: 파티원/동료레이드 캐릭터 선택
  const r = wizardState.raid;
  const isCompanion = wizardState.mode === 'companion';
  const targetSize = isCompanion ? 1 : r.size;
  const diffName = wizardState.difficulty;
  const diffMap = isCompanion ? r.companionDifficulties : r.difficulties;
  const meta = { ...r, isCompanion, size: targetSize, diff: diffMap[diffName] };
  const teamCount = isCompanion ? 1 : Math.max(1, Math.ceil(targetSize / 4));
  const slotTarget = isCompanion ? 1 : 4;

  const metaRow = pEl('div', 'wizard-meta-bar');
  metaRow.appendChild(
    pEl(
      'div',
      'raid-detail-banner',
      `[${isCompanion ? '동료 · ' : ''}${r.name} · ${diffName}] 입장 Lv.${meta.diff.ilvl.toLocaleString('ko-KR')} · 최소 전투력 ${meta.diff.cp.toLocaleString('ko-KR')} 이상 · 제한: 1원정대 ${MAX_CHARS_PER_ROSTER}캐릭 / 캐릭당 주 ${MAX_RUNS_PER_CHAR}회 / 같은 던전 중복 불가`
    )
  );
  const inputsRow = pEl('div', 'wizard-inline-inputs');
  const titleIn = document.createElement('input');
  titleIn.type = 'text';
  titleIn.value = wizardState.title;
  titleIn.placeholder = '공대명 (예: 1공대)';
  titleIn.addEventListener('input', () => (wizardState.title = titleIn.value));
  const schedIn = document.createElement('input');
  schedIn.type = 'text';
  schedIn.value = wizardState.scheduled_at;
  schedIn.placeholder = '일정 (예: 목 21:00)';
  schedIn.addEventListener('input', () => (wizardState.scheduled_at = schedIn.value));
  const noteIn = document.createElement('input');
  noteIn.type = 'text';
  noteIn.value = wizardState.note;
  noteIn.placeholder = '메모 (예: 숙련/트라이)';
  noteIn.addEventListener('input', () => (wizardState.note = noteIn.value));
  inputsRow.append(titleIn, schedIn, noteIn);
  metaRow.appendChild(inputsRow);
  wizardBody.appendChild(metaRow);

  // 선택된 팀 슬롯 보드
  const teamsWrap = pEl('div', `teams-grid teams-${Math.min(teamCount, 2)}`);
  for (let t = 1; t <= teamCount; t++) {
    const tSlots = wizardState.slots.filter((s) => s.team_no === t);
    const dps = tSlots.filter((s) => s.role !== '서포터').length;
    const sup = tSlots.filter((s) => s.role === '서포터').length;
    const isActive = wizardState.activeTeam === t;

    const box = pEl('div', `team-box clickable-team ${isActive ? 'active-team' : ''} ${sup >= 1 && dps < 3 ? 'team-sup-warn' : ''}`);
    box.addEventListener('click', () => {
      wizardState.activeTeam = t;
      renderWizard();
    });

    const th = pEl('div', 'team-head');
    th.appendChild(
      pEl(
        'span',
        '',
        isCompanion ? `동료레이드 (1인 · ${tSlots.length}/1)` : `${t}파티 · 딜 ${dps}/3 · 서폿 ${sup}/1${isActive ? ' (선택 중)' : ''}`
      )
    );
    box.appendChild(th);

    const chips = pEl('div', 'wizard-slot-chips');
    for (let i = 0; i < slotTarget; i++) {
      const s = tSlots[i];
      if (s) {
        const chip = pEl('button', 'w-slot-chip filled');
        chip.type = 'button';
        chip.appendChild(pEl('span', `role-tag ${s.role === '서포터' ? 'sup' : 'dps'}`, s.role === '서포터' ? '서폿' : '딜'));
        chip.appendChild(pEl('span', '', s.character_name));
        chip.appendChild(makeRosterTag(s.member_nickname));
        chip.appendChild(pEl('span', 'chip-x', '×'));
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          wizardState.slots = wizardState.slots.filter((x) => x !== s);
          wizardState.autoNotice = '';
          renderWizard();
        });
        chips.appendChild(chip);
      } else {
        chips.appendChild(pEl('span', 'w-slot-chip empty', '빈 슬롯'));
      }
    }
    box.appendChild(chips);
    teamsWrap.appendChild(box);
  }
  wizardBody.appendChild(teamsWrap);

  const evalRes = evaluateCandidates({
    allMembers: partyState.members,
    existingSlots: wizardState.slots,
    activeTeamNo: wizardState.activeTeam,
    meta,
    raidName: r.name,
    otherParties: partyState.parties,
    isCompanion,
  });

  if (wizardState.autoNotice) {
    wizardBody.appendChild(pEl('div', 'rule-banner info', wizardState.autoNotice));
  }
  if (evalRes.supportFirstWarning) {
    wizardBody.appendChild(
      pEl('div', 'rule-banner warning', '⚠ 서포터를 먼저 넣었습니다 — 딜러셋 확인바람! (서포터 1/1 완료, 현재 딜러만 표시 중)')
    );
  } else if (evalRes.onlySupport) {
    wizardBody.appendChild(
      pEl('div', 'rule-banner info', '✓ 딜러 3명 완료 — 현재 서포터만 표시 중입니다.')
    );
  }

  const filterBar = pEl('div', 'wizard-filter-bar');
  const searchIn = document.createElement('input');
  searchIn.type = 'text';
  searchIn.value = wizardState.search;
  searchIn.placeholder = '캐릭터명 / 직업 / 원정대 검색...';
  searchIn.addEventListener('input', () => {
    wizardState.search = searchIn.value;
    renderWizardCandidateList(candListWrap, evalRes);
  });
  filterBar.appendChild(searchIn);

  const autoBtn = pEl('button', 'btn-primary', `⚡ ${wizardState.activeTeam}파티 자동 선택`);
  autoBtn.type = 'button';
  autoBtn.addEventListener('click', () => autoSelectForActiveTeam(meta));
  filterBar.appendChild(autoBtn);

  const metaBadges = pEl('div', 'filter-badges');
  if (evalRes.excludedRosterCount > 0) metaBadges.appendChild(pEl('span', 'badge', `동일 원정대 ${evalRes.excludedRosterCount}명 제외`));
  if (evalRes.excludedSameRaidCount > 0) metaBadges.appendChild(pEl('span', 'badge', `같은 던전 ${evalRes.excludedSameRaidCount}명 제외`));
  if (evalRes.excludedTwoRunCount > 0) metaBadges.appendChild(pEl('span', 'badge', `주 2회 완료 ${evalRes.excludedTwoRunCount}명 제외`));
  if (evalRes.excludedSixCapCount > 0) metaBadges.appendChild(pEl('span', 'badge', `6캐릭 제한 ${evalRes.excludedSixCapCount}명 제외`));
  const cutToggle = pEl('button', `pill ${wizardState.showUnderCut ? 'active' : ''}`, `미달 표시 (${evalRes.underCutCount})`);
  cutToggle.type = 'button';
  cutToggle.addEventListener('click', () => {
    wizardState.showUnderCut = !wizardState.showUnderCut;
    renderWizard();
  });
  metaBadges.appendChild(cutToggle);
  filterBar.appendChild(metaBadges);
  wizardBody.appendChild(filterBar);

  const candListWrap = pEl('div', 'slot-picker-list');
  wizardBody.appendChild(candListWrap);
  renderWizardCandidateList(candListWrap, evalRes);

  const backBtn = pEl('button', 'btn-secondary', '← 난이도 다시 선택');
  backBtn.type = 'button';
  backBtn.addEventListener('click', () => {
    wizardState.step = 2;
    renderWizard();
  });
  wizardFooter.appendChild(backBtn);

  const saveBtn = pEl('button', 'btn-primary', `${isCompanion ? '동료레이드 등록 완료' : '파티 생성 완료'} (${wizardState.slots.length}/${targetSize}명)`);
  saveBtn.type = 'button';
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    await createPartyWithSlots(
      {
        raid_name: r.name,
        difficulty: diffName,
        title: wizardState.title.trim() || (isCompanion ? '동료' : '1공대'),
        max_size: targetSize,
        scheduled_at: wizardState.scheduled_at.trim(),
        note: wizardState.note.trim() || (isCompanion ? '동료레이드' : ''),
      },
      wizardState.slots
    );
    closeWizard();
  });
  wizardFooter.appendChild(saveBtn);
}

function renderWizardCandidateList(wrap, evalRes) {
  wrap.innerHTML = '';
  if (evalRes.teamFull) {
    wrap.appendChild(pEl('div', 'empty-state', `${wizardState.activeTeam}파티가 4명 모두 찼습니다!`));
    return;
  }

  const q = wizardState.search.trim().toLowerCase();
  const list = evalRes.candidates.filter((c) => {
    if (!wizardState.showUnderCut && c.underCut) return false;
    if (!q) return true;
    return (
      c.character_name.toLowerCase().includes(q) ||
      (c.character_class_name || '').toLowerCase().includes(q) ||
      (c.member_nickname || '').toLowerCase().includes(q)
    );
  });

  if (!list.length) {
    const reason = evalRes.underCutCount > 0 && !wizardState.showUnderCut
      ? `입장 컷(Lv.${evalRes.minIlvl} / 전투력 ${evalRes.minCp.toLocaleString('ko-KR')})을 만족하는 캐릭터가 없습니다. "미달 표시"를 눌러 확인하세요.`
      : '조건에 맞는 캐릭터가 없습니다.';
    wrap.appendChild(pEl('div', 'empty-state', reason));
    return;
  }

  for (const c of list) {
    const isSupHighlight = evalRes.dpsCount < 3 && evalRes.supCount === 0 && c.role === '서포터';
    const row = pEl(
      'button',
      `picker-row ${c.underCut ? 'under-level' : ''} ${c.isSynergyRec ? 'synergy-rec' : ''} ${isSupHighlight ? 'sup-pick-warn' : ''}`
    );
    row.type = 'button';
    row.appendChild(pEl('span', `role-tag ${c.role === '서포터' ? 'sup' : 'dps'}`, c.role === '서포터' ? '서폿' : '딜'));

    const mid = pEl('div', 'picker-mid');
    const nameLine = pEl('div', 'picker-name-line');
    nameLine.appendChild(pEl('strong', '', c.character_name));
    nameLine.appendChild(makeRosterTag(c.member_nickname));
    nameLine.appendChild(pEl('span', 'badge', `주 ${c.runs}/${MAX_RUNS_PER_CHAR}`));
    nameLine.appendChild(
      pEl('span', `badge ${c.alreadyCountedInRoster ? 'green' : ''}`, `원정대 ${c.rosterUsedChars}/${MAX_CHARS_PER_ROSTER}${c.alreadyCountedInRoster ? ' 지정됨' : ''}`)
    );
    if (c.isSynergyRec) {
      nameLine.appendChild(pEl('span', 'badge gold', `★ ${c.synergyReason}`));
    }
    if (c.goldWarning) {
      nameLine.appendChild(pEl('span', 'badge warn', c.goldWarning));
    } else if (c.nonGoldNote) {
      nameLine.appendChild(pEl('span', 'badge', c.nonGoldNote));
    }
    if (isSupHighlight) {
      nameLine.appendChild(pEl('span', 'badge warn', '서폿 먼저 선택 시 딜러셋 확인바람'));
    }
    mid.appendChild(nameLine);

    const cpLabel = c.cp !== null ? `전투력 ${c.cp.toLocaleString('ko-KR')}` : '전투력 미수신';
    const cutLabel = c.underCut
      ? ` · ${c.failIlvl ? `Lv.${evalRes.minIlvl} 미달` : ''}${c.failIlvl && c.failCp ? ', ' : ''}${c.failCp ? `전투력 ${evalRes.minCp} 미달` : ''}`
      : '';
    mid.appendChild(pEl('span', '', `${c.character_class_name} · ${c.server_name} · ${cpLabel}${cutLabel}`));
    row.appendChild(mid);
    row.appendChild(pEl('span', 'char-ilvl', c.item_avg_level));

    row.addEventListener('click', () => {
      wizardState.slots.push({
        team_no: wizardState.activeTeam,
        role: c.role,
        member_nickname: c.member_nickname,
        character_name: c.character_name,
        character_class_name: c.character_class_name,
        server_name: c.server_name,
        item_avg_level: c.item_avg_level,
      });
      wizardState.autoNotice = '';
      renderWizard();
    });
    wrap.appendChild(row);
  }
}

document.getElementById('toggle-add-party').addEventListener('click', openWizard);
document.getElementById('wizard-close').addEventListener('click', closeWizard);
wizardModal.addEventListener('click', (e) => {
  if (e.target === wizardModal) closeWizard();
});

// ==================== 원정대 검색 & 추가 UI (관리자 전용) ====================
document.getElementById('toggle-add-member').addEventListener('click', () => {
  const panel = document.getElementById('add-member-panel');
  panel.hidden = !panel.hidden;
});

document.getElementById('member-search-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const charName = document.getElementById('member-search-input').value.trim();
  const nick = document.getElementById('member-nick-input').value.trim() || charName;
  const msg = document.getElementById('member-search-msg');
  const preview = document.getElementById('member-preview');
  if (!charName) return;

  msg.textContent = `${charName} 원정대 조회 중...`;
  preview.hidden = true;
  preview.innerHTML = '';

  try {
    const res = await fetch(`/api/roster/${encodeURIComponent(charName)}`);
    const json = await res.json();
    if (!res.ok || !Array.isArray(json.siblings) || !json.siblings.length) {
      msg.textContent = json.error || '원정대를 찾을 수 없습니다.';
      return;
    }

    const sorted = [...json.siblings].sort((a, b) => pIlvl(b.ItemAvgLevel) - pIlvl(a.ItemAvgLevel));
    msg.textContent = `${sorted.length}명의 캐릭터를 찾았습니다. 아래 버튼을 눌러 파티풀에 추가하세요.`;

    const header = pEl('div', 'preview-head');
    header.appendChild(pEl('strong', '', `${nick} (${sorted.length}명) · 최고 ${sorted[0].ItemAvgLevel}`));
    const addBtn = pEl('button', 'btn-primary', '이 원정대 파티풀에 추가');
    addBtn.type = 'button';
    addBtn.addEventListener('click', async () => {
      addBtn.disabled = true;
      const ok = await addRosterToPool(charName, nick, sorted);
      if (ok) {
        preview.hidden = true;
        msg.textContent = `${nick} 원정대가 파티풀에 추가되었습니다.`;
        document.getElementById('member-search-input').value = '';
        document.getElementById('member-nick-input').value = '';
      }
      addBtn.disabled = false;
    });
    header.appendChild(addBtn);
    preview.appendChild(header);

    const chips = pEl('div', 'preview-chips');
    for (const c of sorted.slice(0, 12)) {
      chips.appendChild(pEl('span', 'badge', `${c.CharacterName} (${c.CharacterClassName} ${c.ItemAvgLevel})`));
    }
    if (sorted.length > 12) {
      chips.appendChild(pEl('span', 'badge', `... 외 ${sorted.length - 12}명`));
    }
    preview.appendChild(chips);
    preview.hidden = false;
  } catch (err) {
    msg.textContent = `조회 오류: ${err.message}`;
  }
});

// ==================== 기존 파티 슬롯 추가 모달 (동일 규칙 적용) ====================
const slotModal = document.getElementById('slot-modal');
function openSlotModal(party, teamNo, replaceSlot = null) {
  partyState.activeSlotPartyId = party.id;
  partyState.activeSlotTeam = teamNo;
  partyState.activeReplaceSlotId = replaceSlot ? replaceSlot.id : null;
  partyState.activeReplaceSlotName = replaceSlot ? replaceSlot.character_name : '';
  const isCompModal = Number(party.max_size) === 1;
  const modalMeta = getRaidMeta(party.raid_name, party.difficulty, isCompModal ? 'companion' : 'party');
  const cutSuffix = modalMeta?.diff
    ? ` (Lv.${modalMeta.diff.ilvl.toLocaleString('ko-KR')} · 최소 전투력 ${modalMeta.diff.cp.toLocaleString('ko-KR')})`
    : '';
  document.getElementById('slot-modal-title').textContent = replaceSlot
    ? `${party.raid_name} (${party.difficulty}) · ${teamNo}파티 캐릭터 변경 [${replaceSlot.character_name}]${cutSuffix}`
    : `${party.raid_name} (${party.difficulty}) · ${teamNo}파티 캐릭터 배치${cutSuffix}`;
  document.getElementById('slot-team-select').value = String(teamNo);
  document.getElementById('slot-role-select').value = 'auto';
  document.getElementById('slot-filter-input').value = '';

  const mSel = document.getElementById('slot-member-filter');
  mSel.innerHTML = '';
  const allOpt = pEl('option', '', '전체 원정대');
  allOpt.value = '';
  mSel.appendChild(allOpt);
  for (const m of partyState.members) {
    const opt = pEl('option', '', m.nickname);
    opt.value = m.nickname;
    mSel.appendChild(opt);
  }

  renderSlotPickerList();
  slotModal.hidden = false;
}

function renderSlotPickerList() {
  const wrap = document.getElementById('slot-char-list');
  wrap.innerHTML = '';
  const q = document.getElementById('slot-filter-input').value.trim().toLowerCase();
  const memberFilter = document.getElementById('slot-member-filter').value;
  const selectedTeam = Number(document.getElementById('slot-team-select').value) || 1;
  const activeParty = partyState.parties.find((p) => p.id === partyState.activeSlotPartyId);
  if (!activeParty) return;

  const isCompanion = Number(activeParty.max_size) === 1;
  const otherParties = partyState.parties.filter((p) => p.id !== activeParty.id);
  const meta = getRaidMeta(activeParty.raid_name, activeParty.difficulty, isCompanion ? 'companion' : 'party');
  const existingSlots = partyState.activeReplaceSlotId
    ? (activeParty.slots || []).filter((sl) => sl.id !== partyState.activeReplaceSlotId)
    : activeParty.slots || [];
  const evalRes = evaluateCandidates({
    allMembers: memberFilter ? partyState.members.filter((m) => m.nickname === memberFilter) : partyState.members,
    existingSlots,
    activeTeamNo: selectedTeam,
    meta,
    raidName: activeParty.raid_name,
    otherParties,
    isCompanion,
  });

  if (evalRes.supportFirstWarning) {
    wrap.appendChild(pEl('div', 'rule-banner warning', '⚠ 서포터 우선 배치됨 — 딜러셋 확인바람!'));
  } else if (evalRes.onlySupport) {
    wrap.appendChild(pEl('div', 'rule-banner info', '✓ 딜러 3명 완료 — 서포터만 표시 중'));
  }
  const exParts = [];
  if (evalRes.excludedSameRaidCount > 0) exParts.push(`기존 레이드 편성 ${evalRes.excludedSameRaidCount}명`);
  if (evalRes.excludedTodoClearedCount > 0) exParts.push(`오늘 할일 완료 ${evalRes.excludedTodoClearedCount}명`);
  if (evalRes.excludedTwoRunCount > 0) exParts.push(`주 ${MAX_RUNS_PER_CHAR}회 제한 ${evalRes.excludedTwoRunCount}명`);
  if (exParts.length) {
    wrap.appendChild(pEl('div', 'rule-banner info', `제외됨: ${exParts.join(' · ')}`));
  }

  const filtered = evalRes.candidates.filter((c) => {
    if (!q) return true;
    return (
      c.character_name.toLowerCase().includes(q) ||
      (c.character_class_name || '').toLowerCase().includes(q) ||
      (c.member_nickname || '').toLowerCase().includes(q)
    );
  });

  if (!filtered.length) {
    wrap.appendChild(pEl('div', 'empty-state', '조건에 맞는 캐릭터가 없습니다.'));
    return;
  }

  for (const c of filtered) {
    const isSupHighlight = evalRes.dpsCount < 3 && evalRes.supCount === 0 && c.role === '서포터';
    const btn = pEl(
      'button',
      `picker-row ${c.underCut ? 'under-level' : ''} ${c.isSynergyRec ? 'synergy-rec' : ''} ${isSupHighlight ? 'sup-pick-warn' : ''}`
    );
    btn.type = 'button';
    btn.appendChild(pEl('span', `role-tag ${c.role === '서포터' ? 'sup' : 'dps'}`, c.role === '서포터' ? '서폿' : '딜'));
    const mid = pEl('div', 'picker-mid');
    const nameLine = pEl('div', 'picker-name-line');
    nameLine.appendChild(pEl('strong', '', c.character_name));
    nameLine.appendChild(makeRosterTag(c.member_nickname));
    nameLine.appendChild(pEl('span', 'badge', `주 ${c.runs}/${MAX_RUNS_PER_CHAR}`));
    nameLine.appendChild(pEl('span', `badge ${c.alreadyCountedInRoster ? 'green' : ''}`, `원정대 ${c.rosterUsedChars}/${MAX_CHARS_PER_ROSTER}`));
    if (c.isSynergyRec) nameLine.appendChild(pEl('span', 'badge gold', `★ ${c.synergyReason}`));
    if (c.goldWarning) nameLine.appendChild(pEl('span', 'badge warn', c.goldWarning));
    else if (c.nonGoldNote) nameLine.appendChild(pEl('span', 'badge', c.nonGoldNote));
    if (isSupHighlight) nameLine.appendChild(pEl('span', 'badge warn', '딜러셋 확인바람'));
    mid.appendChild(nameLine);
    const cpLabel = c.cp !== null ? `전투력 ${c.cp.toLocaleString('ko-KR')}` : '전투력 미수신';
    mid.appendChild(
      pEl('span', '', `${c.character_class_name} · ${c.server_name} · ${cpLabel}${c.failIlvl ? ` · 입장 Lv.${evalRes.minIlvl} 미달` : ''}`)
    );
    btn.appendChild(mid);
    btn.appendChild(pEl('span', 'char-ilvl', c.item_avg_level));

    btn.addEventListener('click', async () => {
      const selectedRole = document.getElementById('slot-role-select').value;
      const replaceId = partyState.activeReplaceSlotId;
      partyState.activeReplaceSlotId = null;
      partyState.activeReplaceSlotName = '';
      if (replaceId) {
        await removeSlotFromParty(partyState.activeSlotPartyId, replaceId);
      }
      await addSlotToParty(partyState.activeSlotPartyId, {
        team_no: selectedTeam,
        role: selectedRole === 'auto' ? c.role : selectedRole,
        member_nickname: c.member_nickname,
        character_name: c.character_name,
        character_class_name: c.character_class_name,
        server_name: c.server_name,
        item_avg_level: c.item_avg_level,
      });
      slotModal.hidden = true;
    });
    wrap.appendChild(btn);
  }
}

document.getElementById('slot-modal-close').addEventListener('click', () => (slotModal.hidden = true));
slotModal.addEventListener('click', (e) => {
  if (e.target === slotModal) slotModal.hidden = true;
});
document.getElementById('slot-filter-input').addEventListener('input', renderSlotPickerList);
document.getElementById('slot-member-filter').addEventListener('change', renderSlotPickerList);
document.getElementById('slot-team-select').addEventListener('change', renderSlotPickerList);

window.loadPartyData = loadPartyData;
loadPartyData();
