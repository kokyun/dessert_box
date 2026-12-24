// ==================== 관리자 인증 (홈 로고 15회 클릭 트리거) ====================
const REQUIRED_CLICKS = 15;
const RESET_IDLE_MS = 5000;

window.authState = {
  isAdmin: false,
};

let logoClickCount = 0;
let logoClickTimer = null;

function applyAdminUI() {
  const isAdmin = Boolean(window.authState.isAdmin);
  document.body.classList.toggle('is-admin', isAdmin);

  const adminPill = document.getElementById('admin-pill');
  if (adminPill) adminPill.hidden = !isAdmin;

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

  const navRosterBeta = document.getElementById('nav-roster-beta');
  if (navRosterBeta) navRosterBeta.hidden = !isAdmin;

  const navRaidBeta = document.getElementById('nav-raid-beta');
  if (navRaidBeta) navRaidBeta.hidden = !isAdmin;

  if (!isAdmin) {
    const activeBeta = document.querySelector('#view-roster-beta.active, #view-raid-beta.active');
    if (activeBeta) {
      document.querySelectorAll('.nav-link').forEach((b) => b.classList.toggle('active', b.dataset.view === 'party'));
      document.querySelectorAll('.view-section').forEach((s) => s.classList.toggle('active', s.id === 'view-party'));
    }
  }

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
    } else {
      window.authState.isAdmin = false;
    }
  } catch {
    window.authState.isAdmin = false;
  }
  applyAdminUI();
}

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
      window.authState.isAdmin = true;
      applyAdminUI();
      closeLoginModal();
    } catch (err) {
      errEl.textContent = `오류: ${err.message}`;
    } finally {
      submitBtn.disabled = false;
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener('click', async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } finally {
      window.authState.isAdmin = false;
      applyAdminUI();
    }
  });
}

checkAuth();
