// ==================== 회원 인증 (무제한 자동로그인) + 관리자 숨김 로그인(로고 15회 클릭) ====================
const REQUIRED_CLICKS = 15;
const RESET_IDLE_MS = 5000;

window.authState = {
  isAdmin: false,
  user: null,
  loaded: false,
};

let logoClickCount = 0;
let logoClickTimer = null;

function applyAdminUI() {
  const isAdmin = Boolean(window.authState.isAdmin);
  const user = window.authState.user;
  document.body.classList.toggle('is-admin', isAdmin);
  document.body.classList.toggle('is-member', Boolean(user));

  const adminPill = document.getElementById('admin-pill');
  if (adminPill) adminPill.hidden = !isAdmin;
  const statusPill = document.getElementById('status');
  if (statusPill) statusPill.hidden = !isAdmin;
  const adminNavGroup = document.getElementById('nav-group-admin');
  if (adminNavGroup) adminNavGroup.hidden = !isAdmin;
  const magicNavBtn = document.getElementById('nav-magic');
  if (magicNavBtn) magicNavBtn.hidden = !isAdmin;

  // 프라이빗 회원(관리자 제외): 레이드 파티·공대앨범·관리자 메뉴 숨김 (캐릭별 현황은 본인+imgcom, 원정대 조회 허용)
  const isPrivateOnly = Boolean(window.authState?.user?.is_private && !isAdmin);
  document.body.classList.toggle('is-private-user', isPrivateOnly);
  const partyNavBtn = document.getElementById('nav-party');
  if (partyNavBtn) partyNavBtn.hidden = isPrivateOnly;
  const raidBetaNavBtn = document.getElementById('nav-raid-beta');
  if (raidBetaNavBtn) raidBetaNavBtn.hidden = false;
  const albumNavBtn = document.getElementById('nav-album');
  if (albumNavBtn) albumNavBtn.hidden = isPrivateOnly;

  // 인증 로드 완료 후에만 권한 없는 뷰 리다이렉트 (새로고침 시 /magic 등 튕김 방지)
  if (window.authState?.loaded) {
    const activeView = document.querySelector('.view-section.active')?.id?.replace(/^view-/, '') || '';
    const blockedForPrivate = isPrivateOnly && ['party', 'album'].includes(activeView);
    const blockedForNonAdmin = !isAdmin && ['magic', 'admin-usage', 'admin-users'].includes(activeView);
    if ((blockedForPrivate || blockedForNonAdmin) && typeof window.switchView === 'function') {
      window.switchView('profile', { replace: true });
    } else if (activeView === 'magic' && isAdmin) {
      window.loadMagicView?.();
    } else if (activeView === 'admin-usage' && isAdmin) {
      window.loadAdminUsageView?.();
    } else if (activeView === 'admin-users' && isAdmin) {
      window.loadAdminUsersView?.();
    } else if (activeView === 'album' && !isPrivateOnly) {
      window.loadAlbumView?.();
    } else if (activeView === 'suggestions') {
      window.loadSuggestionsView?.();
    }
  }

  const userPill = document.getElementById('user-pill');
  const userPillName = document.getElementById('user-pill-name');
  if (userPill) userPill.hidden = !user;
  if (userPillName && user) {
    userPillName.textContent = user.member_nickname || user.username;
  }

  const openLoginBtn = document.getElementById('open-login-btn');
  const openRegisterBtn = document.getElementById('open-register-btn');
  if (openLoginBtn) openLoginBtn.hidden = Boolean(user);
  if (openRegisterBtn) openRegisterBtn.hidden = Boolean(user);

  const navTodo = document.getElementById('nav-todo');
  if (navTodo) navTodo.hidden = !user;

  const toggleAddMember = document.getElementById('toggle-add-member');
  if (toggleAddMember) toggleAddMember.hidden = !isAdmin;

  const addMemberPanel = document.getElementById('add-member-panel');
  if (addMemberPanel && !isAdmin) addMemberPanel.hidden = true;

  const heroAddBtn = document.getElementById('hero-add-member-btn');
  if (heroAddBtn) heroAddBtn.hidden = !isAdmin;

  const aiPartyCard = document.getElementById('ai-party-card');
  if (aiPartyCard) aiPartyCard.hidden = !isAdmin;

  const genUpdateBtn = document.getElementById('btn-generate-update');
  if (genUpdateBtn) genUpdateBtn.hidden = !isAdmin;

  const rawTab = document.getElementById('tab-raw');
  const rawPanel = document.getElementById('panel-raw');
  if (rawTab) rawTab.hidden = !isAdmin;
  if (rawPanel) rawPanel.hidden = !isAdmin;
  if (!isAdmin && rawTab?.classList.contains('active')) {
    const rosterTab = document.querySelector('.tab[data-tab="roster"]');
    if (rosterTab) rosterTab.click();
  }
  if (typeof window.onRawAuthChanged === 'function') {
    window.onRawAuthChanged(isAdmin);
  }
  if (typeof window.onAuthChanged === 'function') {
    window.onAuthChanged(isAdmin);
  }
}

async function checkAuth() {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (res.ok) {
      const data = await res.json();
      window.authState.isAdmin = Boolean(data.isAdmin);
      window.authState.user = data.user || null;
    } else {
      window.authState.isAdmin = false;
      window.authState.user = null;
    }
  } catch {
    window.authState.isAdmin = false;
    window.authState.user = null;
  }

  // 사이트 접근 시 무조건 로그인 필요 → 미로그인 시 전용 로그인 페이지(/login.html)로 리다이렉트
  window.authState.loaded = true;
  if (!window.authState.user && !window.authState.isAdmin) {
    window.location.replace('/login.html');
    return;
  }

  document.body.classList.remove('auth-pending');
  applyAdminUI();
  if (document.getElementById('view-profile')?.classList.contains('active')) {
    window.renderProfileView?.();
  }
  if (document.getElementById('view-dps')?.classList.contains('active')) {
    window.renderDpsView?.();
  }
  if (window.authState.user && document.getElementById('view-todo')?.classList.contains('active')) {
    window.renderTodosView?.();
  }
}

// 관리자 숨김 로그인 모달 (로고 15회 클릭)
function openLoginModal() {
  const modal = document.getElementById('login-modal');
  const errEl = document.getElementById('login-error');
  const idInput = document.getElementById('login-id');
  const pwInput = document.getElementById('login-pw');
  if (!modal) return;
  errEl.textContent = '';
  idInput.value = '';
  pwInput.value = '';
  modal.hidden = false;
  setTimeout(() => idInput.focus(), 50);
}

function closeLoginModal() {
  const modal = document.getElementById('login-modal');
  if (modal) modal.hidden = true;
}

// 일반 회원 로그인 / 회원가입 모달
window.openUserAuthModal = function (mode = 'login') {
  const modal = document.getElementById('user-auth-modal');
  if (!modal) return;
  switchUserAuthMode(mode);
  modal.hidden = false;
  setTimeout(() => {
    const inp = mode === 'register' ? document.getElementById('reg-id') : document.getElementById('u-login-id');
    inp?.focus();
  }, 50);
};

function closeUserAuthModal() {
  const modal = document.getElementById('user-auth-modal');
  if (modal) modal.hidden = true;
}

function switchUserAuthMode(mode) {
  const isReg = mode === 'register';
  document.getElementById('user-tab-login')?.classList.toggle('active', !isReg);
  document.getElementById('user-tab-register')?.classList.toggle('active', isReg);
  const loginForm = document.getElementById('user-login-form');
  const regForm = document.getElementById('user-register-form');
  if (loginForm) loginForm.hidden = isReg;
  if (regForm) regForm.hidden = !isReg;
  const title = document.getElementById('user-auth-title');
  if (title) title.textContent = isReg ? '회원가입 (원정대 연동)' : '회원 로그인 (자동로그인 유지)';
  const lErr = document.getElementById('user-login-error');
  const rErr = document.getElementById('user-register-error');
  if (lErr) lErr.textContent = '';
  if (rErr) rErr.textContent = '';
}

// 홈 로고 15번 클릭 (클릭 CSS 효과 없음)
const brandLogo = document.querySelector('.brand-logo');
if (brandLogo) {
  brandLogo.addEventListener('click', () => {
    logoClickCount += 1;
    clearTimeout(logoClickTimer);
    logoClickTimer = setTimeout(() => {
      logoClickCount = 0;
    }, RESET_IDLE_MS);

    if (logoClickCount >= REQUIRED_CLICKS) {
      logoClickCount = 0;
      clearTimeout(logoClickTimer);
      openLoginModal();
    }
  });
}

const loginModal = document.getElementById('login-modal');
const loginClose = document.getElementById('login-modal-close');
const loginForm = document.getElementById('login-form');
const logoutBtn = document.getElementById('logout-btn');
const userLogoutBtn = document.getElementById('user-logout-btn');

if (loginClose) loginClose.addEventListener('click', closeLoginModal);
if (loginModal) {
  loginModal.addEventListener('click', (e) => {
    if (e.target === loginModal) closeLoginModal();
  });
}

if (loginForm) {
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('login-id').value.trim();
    const password = document.getElementById('login-pw').value;
    const errEl = document.getElementById('login-error');
    const submitBtn = document.getElementById('login-submit-btn');

    errEl.textContent = '';
    submitBtn.disabled = true;
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ id, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        errEl.textContent = data.error || '로그인에 실패했습니다.';
        return;
      }
      window.authState.isAdmin = Boolean(data.isAdmin);
      window.authState.user = data.user || null;
      applyAdminUI();
      closeLoginModal();
      if (data.user && typeof window.openTodoView === 'function') window.openTodoView();
    } catch (err) {
      errEl.textContent = `오류: ${err.message}`;
    } finally {
      submitBtn.disabled = false;
    }
  });
}

async function doLogout() {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
  } finally {
    window.authState.isAdmin = false;
    window.authState.user = null;
    window.location.replace('/login.html');
  }
}

if (logoutBtn) logoutBtn.addEventListener('click', doLogout);
if (userLogoutBtn) userLogoutBtn.addEventListener('click', doLogout);

// 상단 로그인/회원가입 버튼은 전용 페이지로 이동
document.getElementById('open-login-btn')?.addEventListener('click', () => {
  window.location.href = '/login.html';
});
document.getElementById('open-register-btn')?.addEventListener('click', () => {
  window.location.href = '/register.html';
});
document.getElementById('user-auth-close')?.addEventListener('click', closeUserAuthModal);
document.getElementById('user-tab-login')?.addEventListener('click', () => switchUserAuthMode('login'));
document.getElementById('user-tab-register')?.addEventListener('click', () => switchUserAuthMode('register'));
const userAuthModal = document.getElementById('user-auth-modal');
if (userAuthModal) {
  userAuthModal.addEventListener('click', (e) => {
    if (e.target === userAuthModal) closeUserAuthModal();
  });
}

document.getElementById('user-login-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('u-login-id').value.trim();
  const password = document.getElementById('u-login-pw').value;
  const errEl = document.getElementById('user-login-error');
  const btn = document.getElementById('user-login-submit');
  errEl.textContent = '';
  btn.disabled = true;
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ id, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      errEl.textContent = data.error || '로그인에 실패했습니다.';
      return;
    }
    window.authState.isAdmin = Boolean(data.isAdmin);
    window.authState.user = data.user || null;
    applyAdminUI();
    closeUserAuthModal();
    if (data.user && typeof window.openTodoView === 'function') {
      window.openTodoView();
    }
  } catch (err) {
    errEl.textContent = `오류: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('user-register-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('reg-id').value.trim();
  const password = document.getElementById('reg-pw').value;
  const characterName = document.getElementById('reg-char').value.trim();
  const nickname = document.getElementById('reg-nick').value.trim();
  const errEl = document.getElementById('user-register-error');
  const btn = document.getElementById('user-register-submit');
  errEl.textContent = '';
  btn.disabled = true;
  btn.textContent = '원정대 연동 중...';
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ username, password, characterName, nickname }),
    });
    const data = await res.json();
    if (!res.ok) {
      errEl.textContent = data.error || '회원가입에 실패했습니다.';
      return;
    }
    window.authState.isAdmin = false;
    window.authState.user = data.user;
    applyAdminUI();
    closeUserAuthModal();
    if (typeof loadPartyData === 'function') await loadPartyData();
    if (typeof window.openTodoView === 'function') window.openTodoView();
  } catch (err) {
    errEl.textContent = `오류: ${err.message}`;
  } finally {
    btn.disabled = false;
    btn.textContent = '가입 및 원정대 등록';
  }
});

checkAuth();
