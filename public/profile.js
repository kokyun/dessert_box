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
          if (activeAccountChar === sub.main_character_name) activeAccountChar = mainChar;
          if (currentMode === 'dps') renderDps();
          else renderProfile();
        }
      });
      wrap.append(sBtn, rmBtn);
      pills.appendChild(wrap);
    }

    const addBtn = el('button', 'btn-secondary account-add-btn', '+ 부계정 등록');
    addBtn.type = 'button';
    addBtn.addEventListener('click', async () => {
      const charName = prompt('추가할 부계정(2번째 로아 계정)의 아무 캐릭터명을 입력하세요:');
      if (!charName || !charName.trim()) return;
      const label = prompt('표시할 이름 (예: 부계정, 2계정):', '부계정') || '부계정';
      addBtn.disabled = true;
      addBtn.textContent = '연동 중...';
      try {
        const res = await fetch('/api/user-prefs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ action: 'add_sub', character_name: charName.trim(), label: label.trim() }),
        });
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || '부계정 등록 실패');
          return;
        }
        window.userPrefs.subAccounts = data.subAccounts || [];
        activeAccountChar = charName.trim();
        if (typeof loadPartyData === 'function') loadPartyData();
        if (currentMode === 'dps') renderDps();
        else renderProfile();
      } catch (err) {
        alert(`오류: ${err.message}`);
      } finally {
        addBtn.disabled = false;
        addBtn.textContent = '+ 부계정 등록';
      }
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
