// ==================== 메인: 내 정보 > 원정대 / DPS 계산기 ====================
(function () {
  const navProfile = document.getElementById('nav-profile');
  const navDps = document.getElementById('nav-dps');
  const profileMount = document.getElementById('profile-roster-mount');
  const dpsMount = document.getElementById('dps-mount');

  function renderProfile() {
    const user = window.authState?.user;
    if (user?.main_character_name) {
      if (typeof window.loadProfileRoster === 'function') {
        window.loadProfileRoster(user.main_character_name);
      }
      return;
    }
    if (profileMount && window.authState?.isAdmin && !user) {
      profileMount.innerHTML = '';
      const card = document.createElement('section');
      card.className = 'card';
      const title = document.createElement('h3');
      title.className = 'card-title';
      title.textContent = '관리자 계정';
      const p = document.createElement('p');
      p.className = 'message';
      p.textContent = '연동된 개인 원정대가 없습니다. 상단 메뉴에서 레이드 > 파티 또는 원정대 조회를 이용하세요.';
      card.append(title, p);
      profileMount.appendChild(card);
    }
  }

  function renderDps() {
    const user = window.authState?.user;
    if (user?.main_character_name) {
      if (typeof window.loadProfileDps === 'function') {
        window.loadProfileDps(user.main_character_name);
      }
      return;
    }
    if (dpsMount && window.authState?.isAdmin && !user) {
      dpsMount.innerHTML = '';
      const card = document.createElement('section');
      card.className = 'card';
      const title = document.createElement('h3');
      title.className = 'card-title';
      title.textContent = 'DPS 계산기';
      const p = document.createElement('p');
      p.className = 'message';
      p.textContent = '관리자 계정은 레이드 > 원정대 조회에서 캐릭터를 선택해 효과 영수증 · DPS 탭을 이용하세요.';
      card.append(title, p);
      dpsMount.appendChild(card);
    }
  }

  window.renderProfileView = renderProfile;
  window.renderDpsView = renderDps;
  if (navProfile) navProfile.addEventListener('click', renderProfile);
  if (navDps) navDps.addEventListener('click', renderDps);
})();
