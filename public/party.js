// ==================== 이번주 레이드 / 파티매칭 ====================
const DEFAULT_SEED_CHARACTER = '실험용거너쥐';
const SUPPORT_CLASSES = new Set(['바드', '홀리나이트', '도화가', '발키리']);
const RAID_CATALOG = [
  {
    name: '벨가르딘',
    fullName: '죽음의 계율자, 벨가르딘',
    category: '그림자 레이드',
    size: 8,
    reward: '티어 4 장비',
    difficulties: {
      노말: { mode: '동료', ilvl: 1715, cp: 2000, g1: 16000, g2: 24000, g1More: 5120, g2More: 7680, bound: '전액 귀속' },
      하드: { mode: '파티/동료', ilvl: 1740, cp: 3400, g1: 20000, g2: 30000, g1More: 6400, g2More: 9600, bound: '귀속 25,000' },
      마스터: { mode: '파티/동료', ilvl: 1765, cp: 5700, g1: 24800, g2: 37200, g1More: 7940, g2More: 11900, bound: '귀속 15,500' },
      나이트메어: { mode: '파티', ilvl: 1790, cp: 8800, g1: 30000, g2: 45000, g1More: 9600, g2More: 14400, bound: '거래 가능' },
    },
  },
  {
    name: '세르카',
    fullName: '고통의 마녀, 세르카',
    category: '그림자 레이드',
    size: 4,
    reward: '티어 4 장신구',
    difficulties: {
      노말: { mode: '동료', ilvl: 1700, cp: 1250, g1: 13500, g2: 16500, g1More: 4320, g2More: 5280, bound: '전액 귀속' },
      하드: { mode: '파티/동료', ilvl: 1715, cp: 2650, g1: 16500, g2: 25500, g1More: 5280, g2More: 8160, bound: '귀속 31,500' },
      마스터: { mode: '파티/동료', ilvl: 1740, cp: 4400, g1: 20000, g2: 30000, g1More: 6400, g2More: 9600, bound: '귀속 25,000' },
      나이트메어: { mode: '파티', ilvl: 1765, cp: 6900, g1: 25600, g2: 38400, g1More: 8190, g2More: 12290, bound: '귀속 16,000' },
    },
  },
  {
    name: '지평의 성당',
    fullName: '지평의 성당',
    category: '어비스 던전',
    size: 4,
    reward: '티어 4 장비/장신구',
    difficulties: {
      노말: { mode: '동료', ilvl: 1700, cp: 1000, g1: 13500, g2: 16500, g1More: 4320, g2More: 5280, bound: '전액 귀속' },
      하드: { mode: '파티/동료', ilvl: 1715, cp: 2350, g1: 16000, g2: 24000, g1More: 5120, g2More: 7680, bound: '전액 귀속' },
      마스터: { mode: '파티/동료', ilvl: 1740, cp: 3900, g1: 20000, g2: 30000, g1More: 6400, g2More: 9600, bound: '전액 귀속' },
    },
  },
];

function getRaidMeta(raidName, difficulty) {
  const entry = RAID_CATALOG.find((r) => raidName && raidName.includes(r.name));
  if (!entry) return null;
  const diff = entry.difficulties[difficulty] || null;
  return { ...entry, diff };
}

const partyState = {
  weekKey: '',
  members: [],
  parties: [],
  previewRoster: null,
  activeSlotPartyId: null,
  activeSlotTeam: 1,
  useLocalFallback: false,
};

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

// localStorage 폴백 (D1 바인딩이 없는 환경용)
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
      fetch('/api/members'),
      fetch(`/api/parties?week=${encodeURIComponent(partyState.weekKey)}`),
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

  // 최초 접속 시 기본 원정대(실험용거너쥐)가 없으면 자동 추가 (로컬 폴백 전용)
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

async function createNewParty(payload) {
  if (partyState.useLocalFallback) {
    const all = readLocal(LS_PARTIES, []);
    all.push({
      id: Date.now(),
      week_key: partyState.weekKey,
      ...payload,
      is_cleared: false,
      slots: [],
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
  if (res.ok) await loadPartyData();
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

// ==================== 렌더링 ====================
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
    wrap.appendChild(pEl('div', 'empty-state', '등록된 원정대가 없습니다. 우측 상단 "+ 원정대 추가" 버튼을 눌러 캐릭터를 검색해 추가하세요.'));
    return;
  }

  for (const m of partyState.members) {
    const chars = m.characters || [];
    const topChar = chars[0];
    const over1640 = chars.filter((c) => pIlvl(c.item_avg_level) >= 1640).length;

    const card = pEl('div', 'member-card');
    const top = pEl('div', 'member-card-top');
    const left = pEl('div');
    left.appendChild(pEl('div', 'member-nick', m.nickname));
    left.appendChild(
      pEl(
        'div',
        'member-sub',
        topChar ? `대표: ${topChar.character_name} · ${topChar.character_class_name}` : m.main_character_name || '-'
      )
    );
    top.appendChild(left);

    const isAdmin = Boolean(window.authState?.isAdmin);
    const actions = pEl('div', 'member-actions');
    const viewBtn = pEl('button', 'mini-btn', '상세');
    viewBtn.title = '원정대 조회 탭에서 보기';
    viewBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (window.openRosterView) window.openRosterView(topChar?.character_name || m.main_character_name);
    });
    actions.appendChild(viewBtn);
    if (isAdmin) {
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
      actions.appendChild(syncBtn);
      actions.appendChild(delBtn);
    }
    top.appendChild(actions);
    card.appendChild(top);

    const badges = pEl('div', 'member-badges');
    badges.appendChild(pEl('span', 'badge gold', `최고 ${topChar?.item_avg_level || '-'}`));
    badges.appendChild(pEl('span', 'badge', `총 ${chars.length}캐릭`));
    badges.appendChild(pEl('span', 'badge blue', `1640+ ${over1640}`));
    card.appendChild(badges);

    wrap.appendChild(card);
  }
}

function renderPartiesList() {
  document.getElementById('party-count').textContent = partyState.parties.length;
  const wrap = document.getElementById('parties-list');
  wrap.innerHTML = '';

  if (!partyState.parties.length) {
    const empty = pEl('div', 'empty-state');
    empty.appendChild(pEl('strong', '', '이번주 등록된 레이드 파티가 없습니다.'));
    empty.appendChild(document.createTextNode('우측 상단 "+ 파티 만들기" 버튼으로 이번주 레이드 파티를 만들어보세요.'));
    wrap.appendChild(empty);
    return;
  }

  for (const party of partyState.parties) {
    const card = pEl('div', `party-card ${party.is_cleared ? 'cleared' : ''}`);
    const head = pEl('div', 'party-head');

    const titleWrap = pEl('div', 'party-title-wrap');
    const diffClass =
      party.difficulty === '나이트메어'
        ? 'nightmare'
        : party.difficulty === '마스터'
          ? 'master'
          : party.difficulty === '하드'
            ? 'warn'
            : 'blue';
    const meta = getRaidMeta(party.raid_name, party.difficulty);
    titleWrap.appendChild(pEl('span', `badge ${diffClass}`, party.difficulty));
    titleWrap.appendChild(pEl('strong', 'party-raid', `${party.raid_name} · ${party.title}`));
    if (meta?.diff) {
      const totalGold = (meta.diff.g1 + meta.diff.g2).toLocaleString('ko-KR');
      const infoBadge = pEl(
        'span',
        'badge',
        `Lv.${meta.diff.ilvl} · 전투력 ${meta.diff.cp.toLocaleString('ko-KR')} · ${totalGold}G`
      );
      infoBadge.title = `[${meta.fullName}] ${party.difficulty} (${meta.diff.mode})\n보상: ${meta.reward}\n1관문: ${meta.diff.g1.toLocaleString('ko-KR')}G (더보기 ${meta.diff.g1More.toLocaleString('ko-KR')}G)\n2관문: ${meta.diff.g2.toLocaleString('ko-KR')}G (더보기 ${meta.diff.g2More.toLocaleString('ko-KR')}G)\n구분: ${meta.diff.bound}`;
      titleWrap.appendChild(infoBadge);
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
      const detail = pEl(
        'div',
        'party-detail-line',
        `입장 조건: Lv.${meta.diff.ilvl.toLocaleString('ko-KR')} · 최소 전투력 ${meta.diff.cp.toLocaleString('ko-KR')} 이상 · ${meta.diff.mode} · 보상: ${meta.reward} · 1관문 ${meta.diff.g1.toLocaleString('ko-KR')}G / 2관문 ${meta.diff.g2.toLocaleString('ko-KR')}G (더보기 ${meta.diff.g1More.toLocaleString('ko-KR')}/${meta.diff.g2More.toLocaleString('ko-KR')}G · ${meta.diff.bound})`
      );
      card.appendChild(detail);
    }

    const teamCount = Math.max(1, Math.ceil((party.max_size || 8) / 4));
    const teamsWrap = pEl('div', `teams-grid teams-${Math.min(teamCount, 2)}`);
    for (let t = 1; t <= teamCount; t++) {
      const teamSlots = (party.slots || []).filter((s) => Number(s.team_no || 1) === t);
      const teamBox = pEl('div', 'team-box');
      const teamHead = pEl('div', 'team-head');
      teamHead.appendChild(pEl('span', '', `${t}파티 (${teamSlots.length}/4)`));
      const addBtn = pEl('button', 'mini-btn', '+ 배치');
      addBtn.addEventListener('click', () => openSlotModal(party, t));
      teamHead.appendChild(addBtn);
      teamBox.appendChild(teamHead);

      for (let i = 0; i < 4; i++) {
        const s = teamSlots[i];
        if (s) {
          const row = pEl('div', 'slot-row filled');
          const roleBadge = pEl('span', `role-tag ${s.role === '서포터' ? 'sup' : 'dps'}`, s.role === '서포터' ? '서폿' : '딜');
          row.appendChild(roleBadge);
          const info = pEl('div', 'slot-info');
          info.appendChild(pEl('span', 'slot-char', s.character_name));
          info.appendChild(pEl('span', 'slot-meta', `${s.character_class_name || ''} · ${s.item_avg_level || ''}${s.member_nickname ? ` (${s.member_nickname})` : ''}`));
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

// ==================== 원정대 검색 & 추가 UI ====================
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
    partyState.previewRoster = { charName, nick, siblings: sorted };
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

// ==================== 파티 생성 UI ====================
const raidPresetsEl = document.getElementById('raid-presets');
const pfRaidInput = document.getElementById('pf-raid');
const pfDiffSelect = document.getElementById('pf-diff');
const pfRaidDetail = document.getElementById('pf-raid-detail');

function updatePartyFormDetail() {
  if (!pfRaidDetail) return;
  const meta = getRaidMeta(pfRaidInput.value.trim(), pfDiffSelect.value);
  if (!meta?.diff) {
    pfRaidDetail.hidden = true;
    pfRaidDetail.textContent = '';
    return;
  }
  const total = (meta.diff.g1 + meta.diff.g2).toLocaleString('ko-KR');
  pfRaidDetail.textContent = `[${meta.fullName} · ${pfDiffSelect.value}] 필요 Lv.${meta.diff.ilvl.toLocaleString('ko-KR')} · 최소 전투력 ${meta.diff.cp.toLocaleString('ko-KR')} 이상 · ${meta.diff.mode} · 총 ${total}G (${meta.diff.bound}) · 보상: ${meta.reward}`;
  pfRaidDetail.hidden = false;
}

pfRaidInput.addEventListener('input', updatePartyFormDetail);
pfDiffSelect.addEventListener('change', updatePartyFormDetail);

for (const r of RAID_CATALOG) {
  const pill = pEl('button', 'pill', `${r.name} (${r.size}인 · ${r.reward})`);
  pill.type = 'button';
  pill.addEventListener('click', () => {
    pfRaidInput.value = r.name;
    document.getElementById('pf-size').value = String(r.size);
    if (!r.difficulties[pfDiffSelect.value]) {
      pfDiffSelect.value = '하드';
    }
    updatePartyFormDetail();
  });
  raidPresetsEl.appendChild(pill);
}

document.getElementById('toggle-add-party').addEventListener('click', () => {
  const panel = document.getElementById('add-party-panel');
  panel.hidden = !panel.hidden;
});
document.getElementById('cancel-add-party').addEventListener('click', () => {
  document.getElementById('add-party-panel').hidden = true;
});

document.getElementById('party-create-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const raid_name = document.getElementById('pf-raid').value.trim();
  if (!raid_name) return;
  await createNewParty({
    raid_name,
    difficulty: document.getElementById('pf-diff').value,
    title: document.getElementById('pf-title').value.trim() || '1공대',
    max_size: Number(document.getElementById('pf-size').value) || 8,
    scheduled_at: document.getElementById('pf-schedule').value.trim(),
    note: document.getElementById('pf-note').value.trim(),
  });
  document.getElementById('add-party-panel').hidden = true;
  document.getElementById('pf-raid').value = '';
  document.getElementById('pf-schedule').value = '';
  document.getElementById('pf-note').value = '';
});

// ==================== 슬롯 배치 모달 ====================
const slotModal = document.getElementById('slot-modal');
function openSlotModal(party, teamNo) {
  partyState.activeSlotPartyId = party.id;
  partyState.activeSlotTeam = teamNo;
  const modalMeta = getRaidMeta(party.raid_name, party.difficulty);
  const cutSuffix = modalMeta?.diff
    ? ` (Lv.${modalMeta.diff.ilvl.toLocaleString('ko-KR')} · 최소 전투력 ${modalMeta.diff.cp.toLocaleString('ko-KR')})`
    : '';
  document.getElementById('slot-modal-title').textContent = `${party.raid_name} (${party.difficulty}) · ${teamNo}파티 캐릭터 배치${cutSuffix}`;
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

  const flat = [];
  for (const m of partyState.members) {
    if (memberFilter && m.nickname !== memberFilter) continue;
    for (const c of m.characters || []) {
      flat.push({ ...c, member_nickname: m.nickname });
    }
  }
  flat.sort((a, b) => pIlvl(b.item_avg_level) - pIlvl(a.item_avg_level));

  const filtered = flat.filter((c) => {
    if (!q) return true;
    return (
      c.character_name.toLowerCase().includes(q) ||
      (c.character_class_name || '').toLowerCase().includes(q) ||
      (c.member_nickname || '').toLowerCase().includes(q)
    );
  });

  if (!filtered.length) {
    wrap.appendChild(pEl('div', 'empty-state', '표시할 캐릭터가 없습니다. 먼저 원정대를 파티풀에 추가하세요.'));
    return;
  }

  const activeParty = partyState.parties.find((p) => p.id === partyState.activeSlotPartyId);
  const reqMeta = activeParty ? getRaidMeta(activeParty.raid_name, activeParty.difficulty) : null;
  const minIlvl = reqMeta?.diff?.ilvl || 0;

  for (const c of filtered) {
    const autoRole = guessRole(c.character_class_name);
    const underLevel = minIlvl > 0 && pIlvl(c.item_avg_level) < minIlvl;
    const btn = pEl('button', `picker-row ${underLevel ? 'under-level' : ''}`);
    btn.type = 'button';
    btn.appendChild(pEl('span', `role-tag ${autoRole === '서포터' ? 'sup' : 'dps'}`, autoRole === '서포터' ? '서폿' : '딜'));
    const mid = pEl('div', 'picker-mid');
    mid.appendChild(pEl('strong', '', c.character_name));
    mid.appendChild(
      pEl(
        'span',
        '',
        `${c.character_class_name} · ${c.server_name} · ${c.member_nickname}${underLevel ? ` · 입장 Lv.${minIlvl} 미달` : ''}`
      )
    );
    btn.appendChild(mid);
    btn.appendChild(pEl('span', 'char-ilvl', c.item_avg_level));

    btn.addEventListener('click', async () => {
      const selectedRole = document.getElementById('slot-role-select').value;
      const teamNo = Number(document.getElementById('slot-team-select').value) || 1;
      await addSlotToParty(partyState.activeSlotPartyId, {
        team_no: teamNo,
        role: selectedRole === 'auto' ? autoRole : selectedRole,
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

loadPartyData();
