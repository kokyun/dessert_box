// ==================== 메인: 내 정보 > 원정대 / DPS 계산기 + 부계정 전환 ====================
(function () {
  const navProfile = document.getElementById('nav-profile');
  const navDps = document.getElementById('nav-dps');
  const profileMount = document.getElementById('profile-roster-mount');
  const dpsMount = document.getElementById('dps-mount');

  let activeAccountChar = ''; // 빈 값이면 본계정
  let prefsLoaded = false;

  window.userPrefs = {
    hiddenChars: new Set(),
    subAccounts: [],
  };

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  async function loadUserPrefs() {
    if (!window.authState?.user) return window.userPrefs;
    try {
      const res = await fetch('/api/user-prefs', { credentials: 'same-origin' });
      if (res.ok) {
        const data = await res.json();
        window.userPrefs.hiddenChars = new Set(data.hiddenChars || []);
        window.userPrefs.subAccounts = Array.isArray(data.subAccounts) ? data.subAccounts : [];
        prefsLoaded = true;
      }
    } catch {}
    return window.userPrefs;
  }

  window.toggleHiddenCharacter = async function (charName, hidden) {
    try {
      const res = await fetch('/api/user-prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ action: 'toggle_hide', character_name: charName, hidden }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      window.userPrefs.hiddenChars = new Set(data.hiddenChars || []);
      return true;
    } catch {
      return false;
    }
  };

  const parseIlvl = (v) => parseFloat(String(v || '0').replace(/,/g, '')) || 0;

  let subModalEls = null;

  function ensureSubAccountModal() {
    if (subModalEls) return subModalEls;

    const backdrop = el('div', 'modal-backdrop');
    backdrop.id = 'sub-account-modal';
    backdrop.hidden = true;

    const card = el('div', 'modal-card reg-roster-modal-card');

    const head = el('div', 'modal-head');
    head.appendChild(el('h3', '', '부계정 원정대 검색 및 등록'));
    const closeBtn = el('button', 'icon-btn', '×');
    closeBtn.type = 'button';
    head.appendChild(closeBtn);

    const searchForm = el('form', 'search-form');
    const searchInput = el('input');
    searchInput.type = 'text';
    searchInput.placeholder = '아무 캐릭터명 입력 (예: 실험용거너쥐)';
    searchInput.required = true;
    const searchBtn = el('button', '', '검색');
    searchBtn.type = 'submit';
    searchForm.append(searchInput, searchBtn);

    const msgEl = el('p', 'message', '캐릭터명을 입력해 원정대 목록을 불러온 뒤 대표 캐릭터를 선택하세요.');
    const resultsEl = el('div', 'reg-roster-results');

    const selectedBox = el('form', 'login-form');
    selectedBox.hidden = true;
    selectedBox.style.marginTop = '12px';
    selectedBox.style.paddingTop = '12px';
    selectedBox.style.borderTop = '1px solid var(--border)';

    const pickedLabelWrap = el('label');
    pickedLabelWrap.appendChild(el('span', '', '선택된 대표 캐릭터'));
    const pickedDisplay = el('div', 'reg-roster-display selected');
    pickedLabelWrap.appendChild(pickedDisplay);

    const aliasWrap = el('label');
    aliasWrap.appendChild(el('span', '', '표시할 이름 (예: 부계정, 2계정)'));
    const aliasInput = el('input');
    aliasInput.type = 'text';
    aliasInput.maxLength = 20;
    aliasInput.placeholder = '부계정';
    aliasInput.value = '부계정';
    aliasWrap.appendChild(aliasInput);

    const errEl = el('p', 'login-error');
    const submitBtn = el('button', 'btn-primary auth-submit-btn', '부계정 등록');
    submitBtn.type = 'submit';

    selectedBox.append(pickedLabelWrap, aliasWrap, errEl, submitBtn);
    card.append(head, searchForm, msgEl, resultsEl, selectedBox);
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);

    let pickedChar = '';
    let onSuccess = null;

    function closeModal() {
      backdrop.hidden = true;
    }

    closeBtn.addEventListener('click', closeModal);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !backdrop.hidden) closeModal();
    });

    function selectCharacter(charName, totalCount, ilvl, clsName) {
      pickedChar = charName;
      pickedDisplay.textContent = `${charName} (${clsName} · Lv.${ilvl} / 총 ${totalCount}명)`;
      errEl.textContent = '';
      selectedBox.hidden = false;
      setTimeout(() => aliasInput.focus(), 30);
    }

    searchForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = searchInput.value.trim();
      if (!q) return;
      resultsEl.innerHTML = '';
      selectedBox.hidden = true;
      pickedChar = '';
      errEl.textContent = '';
      msgEl.textContent = `'${q}' 원정대 검색 중...`;
      searchBtn.disabled = true;
      try {
        const res = await fetch('/api/roster/' + encodeURIComponent(q));
        const data = await res.json();
        if (!res.ok || !Array.isArray(data.siblings) || !data.siblings.length) {
          msgEl.textContent = data.error || '원정대 정보를 찾을 수 없습니다.';
          return;
        }
        const siblings = [...data.siblings].sort((a, b) => parseIlvl(b.ItemAvgLevel) - parseIlvl(a.ItemAvgLevel));
        msgEl.textContent = `총 ${siblings.length}명 검색됨 — 대표 캐릭터로 사용할 항목을 클릭하세요.`;

        const top = siblings[0];
        const topBtn = el(
          'button',
          'btn-primary reg-pick-top-btn',
          `최고 레벨로 바로 선택: ${top.CharacterName} (${top.CharacterClassName} · Lv.${top.ItemAvgLevel})`
        );
        topBtn.type = 'button';
        topBtn.addEventListener('click', () =>
          selectCharacter(top.CharacterName, siblings.length, top.ItemAvgLevel, top.CharacterClassName)
        );
        resultsEl.appendChild(topBtn);

        const list = el('div', 'reg-roster-list');
        for (const c of siblings) {
          const row = el('button', 'reg-roster-item');
          row.type = 'button';

          const left = el('div', 'reg-roster-item-left');
          left.append(el('strong', '', c.CharacterName), el('span', 'muted', `${c.CharacterClassName} · ${c.ServerName}`));

          const right = el('span', 'badge gold', `Lv.${c.ItemAvgLevel}`);
          row.append(left, right);
          row.addEventListener('click', () =>
            selectCharacter(c.CharacterName, siblings.length, c.ItemAvgLevel, c.CharacterClassName)
          );
          list.appendChild(row);
        }
        resultsEl.appendChild(list);
      } catch (err) {
        msgEl.textContent = '검색 오류: ' + err.message;
      } finally {
        searchBtn.disabled = false;
      }
    });

    selectedBox.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!pickedChar) {
        errEl.textContent = '먼저 검색 결과에서 대표 캐릭터를 선택하세요.';
        return;
      }
      const label = aliasInput.value.trim() || '부계정';
      errEl.textContent = '';
      submitBtn.disabled = true;
      submitBtn.textContent = '원정대 연동 중...';
      try {
        const res = await fetch('/api/user-prefs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ action: 'add_sub', character_name: pickedChar, label }),
        });
        const data = await res.json();
        if (!res.ok) {
          errEl.textContent = data.error || '부계정 등록 실패';
          return;
        }
        window.userPrefs.subAccounts = data.subAccounts || [];
        activeAccountChar = pickedChar;
        if (typeof window.refreshAllData === 'function') window.refreshAllData();
        else if (typeof loadPartyData === 'function') loadPartyData();
        closeModal();
        if (typeof onSuccess === 'function') onSuccess();
      } catch (err) {
        errEl.textContent = `오류: ${err.message}`;
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = '부계정 등록';
      }
    });

    subModalEls = {
      open(cb) {
        onSuccess = cb;
        searchInput.value = '';
        resultsEl.innerHTML = '';
        selectedBox.hidden = true;
        pickedChar = '';
        aliasInput.value = '부계정';
        errEl.textContent = '';
        msgEl.textContent = '캐릭터명을 입력해 원정대 목록을 불러온 뒤 대표 캐릭터를 선택하세요.';
        backdrop.hidden = false;
        setTimeout(() => searchInput.focus(), 50);
      },
    };
    return subModalEls;
  }

  function renderAccountBar(mountEl, currentMode) {
    const user = window.authState?.user;
    if (!mountEl || !user) return;
    const oldBar = mountEl.querySelector('.account-switch-bar');
    if (oldBar) oldBar.remove();

    const bar = el('div', 'account-switch-bar');
    const pills = el('div', 'filter-pills');
    const mainChar = user.main_character_name;
    const currentChar = activeAccountChar || mainChar;

    const mainBtn = el(
      'button',
      `pill ${currentChar === mainChar ? 'active' : ''}`,
      `본계정 (${user.member_nickname || mainChar})`
    );
    mainBtn.type = 'button';
    mainBtn.addEventListener('click', () => {
      activeAccountChar = mainChar;
      if (currentMode === 'dps') window.loadProfileDps?.(mainChar);
      else window.loadProfileRoster?.(mainChar);
      renderAccountBar(mountEl, currentMode);
    });
    pills.appendChild(mainBtn);

    for (const sub of window.userPrefs.subAccounts || []) {
      const wrap = el('span', 'sub-account-pill-wrap');
      const sBtn = el(
        'button',
        `pill ${currentChar === sub.main_character_name ? 'active' : ''}`,
        `${sub.label} (${sub.main_character_name})`
      );
      sBtn.type = 'button';
      sBtn.addEventListener('click', () => {
        activeAccountChar = sub.main_character_name;
        if (currentMode === 'dps') window.loadProfileDps?.(sub.main_character_name);
        else window.loadProfileRoster?.(sub.main_character_name);
        renderAccountBar(mountEl, currentMode);
      });
      const rmBtn = el('button', 'sub-account-rm', '×');
      rmBtn.type = 'button';
      rmBtn.title = '부계정 연결 해제';
      rmBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!confirm(`'${sub.label}' 부계정 연결을 해제할까요?`)) return;
        const res = await fetch('/api/user-prefs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ action: 'remove_sub', id: sub.id }),
        });
        if (res.ok) {
          const d = await res.json();
          window.userPrefs.subAccounts = d.subAccounts || [];
          window.userPrefs.hiddenChars = new Set(d.hiddenChars || []);
          if (activeAccountChar === sub.main_character_name) activeAccountChar = mainChar;
          if (typeof window.refreshAllData === 'function') window.refreshAllData();
          if (currentMode === 'dps') renderDps();
          else renderProfile();
        }
      });
      wrap.append(sBtn, rmBtn);
      pills.appendChild(wrap);
    }

    const addBtn = el('button', 'btn-secondary account-add-btn', '+ 부계정 등록');
    addBtn.type = 'button';
    addBtn.addEventListener('click', () => {
      ensureSubAccountModal().open(() => {
        if (currentMode === 'dps') renderDps();
        else renderProfile();
      });
    });

    bar.append(pills, addBtn);
    mountEl.prepend(bar);
  }

  async function renderProfile() {
    const user = window.authState?.user;
    if (user?.main_character_name) {
      if (!prefsLoaded) await loadUserPrefs();
      const target = activeAccountChar || user.main_character_name;
      if (typeof window.loadProfileRoster === 'function') {
        window.loadProfileRoster(target);
      }
      renderAccountBar(profileMount, 'profile');
      return;
    }
    if (profileMount && window.authState?.isAdmin && !user) {
      profileMount.innerHTML = '';
      const card = el('section', 'card');
      card.append(
        el('h3', 'card-title', '관리자 계정'),
        el('p', 'message', '연동된 개인 원정대가 없습니다. 상단 메뉴에서 레이드 > 파티 또는 원정대 조회를 이용하세요.')
      );
      profileMount.appendChild(card);
    }
  }

  async function renderDps() {
    const user = window.authState?.user;
    if (user?.main_character_name) {
      if (!prefsLoaded) await loadUserPrefs();
      const target = activeAccountChar || user.main_character_name;
      if (typeof window.loadProfileDps === 'function') {
        window.loadProfileDps(target);
      }
      renderAccountBar(dpsMount, 'dps');
      return;
    }
    if (dpsMount && window.authState?.isAdmin && !user) {
      dpsMount.innerHTML = '';
      const card = el('section', 'card');
      card.append(
        el('h3', 'card-title', 'DPS 계산기'),
        el('p', 'message', '관리자 계정은 레이드 > 원정대 조회에서 캐릭터를 선택해 효과 영수증 · DPS 탭을 이용하세요.')
      );
      dpsMount.appendChild(card);
    }
  }

  window.renderProfileView = renderProfile;
  window.renderDpsView = renderDps;
  if (navProfile) navProfile.addEventListener('click', renderProfile);
  if (navDps) navDps.addEventListener('click', renderDps);
})();
