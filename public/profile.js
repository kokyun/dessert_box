// ==================== 메인: 내 프로필 (전반적인 원정대 요약 페이지) ====================
(function () {
  const profileContent = document.getElementById('profile-content');
  const profileMsg = document.getElementById('profile-msg');
  const profileSyncBtn = document.getElementById('profile-sync-btn');
  const navProfile = document.getElementById('nav-profile');

  let activeFilter = 'all'; // all | top6 | support | dps
  let cachedData = null;

  function pEl(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function pIlvl(v) {
    return parseFloat(String(v || '0').replace(/,/g, '')) || 0;
  }

  function isSupportClass(cls) {
    return ['바드', '홀리나이트', '도화가', '발키리'].includes(cls);
  }

  function renderProfileBody() {
    if (!profileContent || !cachedData) return;
    profileContent.innerHTML = '';

    const data = cachedData;
    const allChars = Array.isArray(data.characters) ? data.characters : [];
    const rosterDaily = Array.isArray(data.rosterDaily) ? data.rosterDaily : [];
    const rosterWeekly = Array.isArray(data.rosterWeekly) ? data.rosterWeekly : [];

    const top6 = allChars.slice(0, 6);
    const chars1700 = allChars.filter((c) => pIlvl(c.item_avg_level) >= 1700);
    const maxIlvl = allChars.length ? allChars[0].item_avg_level : '-';
    const avgTop6Ilvl = top6.length
      ? (top6.reduce((s, c) => s + pIlvl(c.item_avg_level), 0) / top6.length).toFixed(1)
      : '-';

    const rDailyDone = rosterDaily.filter((t) => t.is_done).length;
    const rWeeklyDone = rosterWeekly.filter((t) => t.is_done).length;
    const totalRaids = allChars.reduce((s, c) => s + (c.assignedRaids?.length || 0), 0);
    const clearedRaids = allChars.reduce((s, c) => s + (c.assignedRaids || []).filter((r) => r.is_cleared).length, 0);

    // 1) KPI 요약 스트립
    const kpis = pEl('div', 'kpi-strip');
    [
      ['최고 아이템 Lv', maxIlvl, 'gold'],
      ['골드 6캐릭 평균 Lv', avgTop6Ilvl, ''],
      ['1,700+ 캐릭터', `${chars1700.length} / ${allChars.length}명`, ''],
      ['오늘 원정대 숙제', `${rDailyDone} / ${rosterDaily.length}`, rDailyDone === rosterDaily.length && rosterDaily.length ? 'green' : 'gold'],
      ['주간 레이드 클리어', `${clearedRaids} / ${totalRaids}`, clearedRaids === totalRaids && totalRaids ? 'green' : ''],
    ].forEach(([lbl, val, cls]) => {
      const box = pEl('div', 'kpi-box');
      box.appendChild(pEl('div', 'kpi-label', lbl));
      box.appendChild(pEl('div', `kpi-value ${cls}`, val));
      kpis.appendChild(box);
    });
    profileContent.appendChild(kpis);

    // 2) 빠른 바로가기 바
    const quickBar = pEl('div', 'profile-quick-bar');
    const goTodo = pEl('button', 'btn-primary', '✓ 오늘 할일 체크하러 가기');
    goTodo.type = 'button';
    goTodo.addEventListener('click', () => {
      if (typeof window.openTodoView === 'function') window.openTodoView();
      else window.switchView?.('todo');
    });
    const goParty = pEl('button', 'btn-secondary', '이번주 레이드 · 파티 현황판');
    goParty.type = 'button';
    goParty.addEventListener('click', () => window.switchView?.('party'));
    const goChars = pEl('button', 'btn-secondary', '캐릭터별 입장 컷 확인');
    goChars.type = 'button';
    goChars.addEventListener('click', () => {
      document.getElementById('nav-raid-beta')?.click();
    });
    quickBar.append(goTodo, goParty, goChars);
    profileContent.appendChild(quickBar);

    // 3) 필터 + 캐릭터 카드 그리드 (클릭 한 번으로 전투정보실/효과 영수증 이동)
    const listCard = pEl('section', 'card');
    const head = pEl('div', 'card-title');
    head.appendChild(pEl('span', '', `내 원정대 캐릭터 (${allChars.length}명)`));

    const filterRow = pEl('div', 'filter-pills');
    [
      ['all', `전체 (${allChars.length})`],
      ['top6', `골드6 (${top6.length})`],
      ['dps', '딜러'],
      ['support', '서포터'],
    ].forEach(([key, label]) => {
      const pill = pEl('button', `pill ${activeFilter === key ? 'active' : ''}`, label);
      pill.type = 'button';
      pill.addEventListener('click', () => {
        activeFilter = key;
        renderProfileBody();
      });
      filterRow.appendChild(pill);
    });
    head.appendChild(filterRow);
    listCard.appendChild(head);

    const filtered = allChars.filter((c) => {
      if (activeFilter === 'top6') return c.is_gold_top6;
      if (activeFilter === 'support') return isSupportClass(c.character_class_name);
      if (activeFilter === 'dps') return !isSupportClass(c.character_class_name);
      return true;
    });

    const grid = pEl('div', 'profile-char-grid');
    for (const c of filtered) {
      const isSup = isSupportClass(c.character_class_name);
      const card = pEl('div', `profile-char-card ${c.is_gold_top6 ? 'is-gold' : ''}`);
      card.title = '클릭하여 원정대 조회 · 효과 영수증 열기';

      const top = pEl('div', 'profile-char-top');
      const left = pEl('div', '');
      const nameRow = pEl('div', 'todo-char-name-row');
      nameRow.appendChild(pEl('strong', 'profile-char-name', c.character_name));
      nameRow.appendChild(pEl('span', `badge ${isSup ? 'green' : ''}`, isSup ? '서폿' : '딜'));
      if (c.is_gold_top6) nameRow.appendChild(pEl('span', 'badge gold', '골드6'));
      left.appendChild(nameRow);
      left.appendChild(pEl('div', 'todo-char-sub', `${c.character_class_name} · ${c.server_name}`));
      top.appendChild(left);

      const right = pEl('div', 'todo-char-badges');
      right.appendChild(pEl('span', 'badge gold', `Lv.${c.item_avg_level}`));
      if (c.combat_power) right.appendChild(pEl('span', 'badge cyan', `전투력 ${c.combat_power}`));
      top.appendChild(right);
      card.appendChild(top);

      // 이번주 배정 레이드 뱃지 + 일일 모험가 의뢰 진행도
      const meta = pEl('div', 'profile-char-meta');
      const advDone = (c.advRequests || []).filter((r) => r.is_done).length;
      meta.appendChild(pEl('span', 'profile-meta-chip', `모험가 의뢰 ${advDone}/5`));
      if (c.assignedRaids?.length) {
        for (const r of c.assignedRaids) {
          const kind = r.max_size === 1 ? '동료' : '파티';
          meta.appendChild(
            pEl(
              'span',
              `profile-meta-chip ${r.is_cleared ? 'done' : 'raid'}`,
              `${r.is_cleared ? '✓ ' : ''}[${kind}] ${r.raid_name} ${r.difficulty}`
            )
          );
        }
      } else {
        meta.appendChild(pEl('span', 'profile-meta-chip muted', '배정 레이드 없음'));
      }
      card.appendChild(meta);

      card.addEventListener('click', () => {
        if (typeof window.openRosterView === 'function') {
          window.openRosterView(c.character_name);
        }
      });
      grid.appendChild(card);
    }

    if (!filtered.length) {
      listCard.appendChild(pEl('div', 'empty-state', '해당 조건의 캐릭터가 없습니다.'));
    } else {
      listCard.appendChild(grid);
    }
    profileContent.appendChild(listCard);
  }

  async function renderProfile() {
    if (!profileContent) return;
    profileContent.innerHTML = '';

    const user = window.authState?.user;
    if (!user) {
      if (window.authState?.isAdmin) {
        profileMsg.textContent = '관리자 계정으로 로그인 중입니다 (연동된 개인 원정대 없음).';
        const card = pEl('section', 'card');
        card.appendChild(pEl('h3', 'card-title', '관리자 빠른 메뉴'));
        const row = pEl('div', 'profile-quick-bar');
        const b1 = pEl('button', 'btn-primary', '이번주 레이드 · 파티 관리');
        b1.type = 'button';
        b1.addEventListener('click', () => window.switchView?.('party'));
        const b2 = pEl('button', 'btn-secondary', '캐릭터별 상황 보기');
        b2.type = 'button';
        b2.addEventListener('click', () => document.getElementById('nav-raid-beta')?.click());
        row.append(b1, b2);
        card.appendChild(row);
        profileContent.appendChild(card);
      } else {
        profileMsg.textContent = '로그인 정보를 확인하는 중...';
      }
      return;
    }

    profileMsg.textContent = '내 원정대 요약 불러오는 중...';
    try {
      const res = await fetch('/api/todos', { credentials: 'same-origin' });
      const data = await res.json();
      if (!res.ok) {
        profileMsg.textContent = data.error || '원정대 정보를 불러오지 못했습니다.';
        return;
      }
      cachedData = data;
      const nick = data.member?.nickname || user.username;
      const main = data.member?.main_character_name || user.main_character_name || '';
      profileMsg.textContent = `${nick}님${main ? ` (대표: ${main})` : ''} · ${data.weekKey} 주차 · 카드를 클릭하면 상세 정보/효과 영수증으로 이동합니다.`;
      renderProfileBody();
    } catch (err) {
      profileMsg.textContent = `불러오기 오류: ${err.message}`;
    }
  }

  if (profileSyncBtn) {
    profileSyncBtn.addEventListener('click', async () => {
      if (!window.authState?.user) return;
      profileSyncBtn.disabled = true;
      const orig = profileSyncBtn.textContent;
      profileSyncBtn.textContent = '최신화 중...';
      try {
        const res = await fetch('/api/members/sync-mine', { method: 'POST', credentials: 'same-origin' });
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || '최신화 실패');
          return;
        }
        if (typeof loadPartyData === 'function') await loadPartyData();
        await renderProfile();
      } catch (err) {
        alert(`오류: ${err.message}`);
      } finally {
        profileSyncBtn.disabled = false;
        profileSyncBtn.textContent = orig;
      }
    });
  }

  window.renderProfileView = renderProfile;
  if (navProfile) {
    navProfile.addEventListener('click', renderProfile);
  }
})();
