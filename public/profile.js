// ==================== 메인: 내 프로필 (내 원정대 전용 전투정보실 뷰 직접 표시) ====================
(function () {
  const navProfile = document.getElementById('nav-profile');
  const profileMount = document.getElementById('profile-roster-mount');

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
      p.textContent = '연동된 개인 원정대가 없습니다. 상단 메뉴에서 이번주 레이드 · 파티 또는 원정대 조회를 이용하세요.';
      card.append(title, p);
      profileMount.appendChild(card);
    }
  }

  window.renderProfileView = renderProfile;
  if (navProfile) {
    navProfile.addEventListener('click', renderProfile);
  }
})();
