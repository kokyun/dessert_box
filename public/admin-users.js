// ==================== 관리자 > 회원 관리 (접속 정보 / 비밀번호 / 부계정 / 숨김) ====================
(function () {
  const navBtn = document.getElementById('nav-admin-users');
  const statusEl = document.getElementById('admin-users-status');
  const contentEl = document.getElementById('admin-users-content');
  const refreshBtn = document.getElementById('admin-users-refresh');

  function mEl(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function fmtKst(iso) {
    if (!iso) return '-';
    const d = new Date(String(iso).includes('T') ? iso : `${iso}Z`);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('ko-KR');
  }

  async function postAction(payload) {
    const res = await fetch('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || '처리 실패');
      return null;
    }
    return data.users || null;
  }

  function renderUsers(users) {
    if (!contentEl) return;
    contentEl.innerHTML = '';
    if (!users.length) {
      contentEl.appendChild(mEl('div', 'empty-state', '가입된 회원이 없습니다.'));
      return;
    }

    const wrap = mEl('div', 'admin-users-list');
    for (const u of users) {
      const card = mEl('section', 'card admin-user-card');

      // 헤더: 아이디 + 별명/대표캐릭 + 세션 수 + 가입일
      const head = mEl('div', 'card-title');
      const left = mEl('div', 'admin-user-head-left');
      left.appendChild(mEl('strong', '', u.username));
      left.appendChild(mEl('span', 'badge gold', u.member_nickname || '원정대 미연동'));
      if (u.main_character_name) {
        left.appendChild(mEl('span', 'badge', u.main_character_name));
      }
      left.appendChild(mEl('span', `badge ${u.session_count > 0 ? 'green' : ''}`, `로그인 세션 ${u.session_count}개`));
      left.appendChild(mEl('span', `badge ${u.is_private ? 'warn' : 'green'}`, u.is_private ? '프라이빗' : '퍼블릭'));
      head.appendChild(left);
      head.appendChild(mEl('span', 'muted admin-user-date', `가입: ${fmtKst(u.created_at)} · 최근 로그인: ${fmtKst(u.last_login_at)}`));
      card.appendChild(head);

      // 1) 접속 정보 관리 (비밀번호 변경 / 세션 해제 / 계정 삭제)
      const secAuth = mEl('div', 'admin-user-sec');
      secAuth.appendChild(mEl('div', 'admin-user-sec-title', '접속 정보 관리'));
      const authRow = mEl('div', 'admin-user-actions');

      const pwInput = document.createElement('input');
      pwInput.type = 'text';
      pwInput.placeholder = '새 비밀번호 (4자 이상)';
      pwInput.className = 'admin-pw-input';

      const pwBtn = mEl('button', 'btn-primary', '비밀번호 변경');
      pwBtn.type = 'button';
      pwBtn.addEventListener('click', async () => {
        const npw = pwInput.value.trim();
        if (npw.length < 4) {
          alert('새 비밀번호는 4자 이상 입력하세요.');
          return;
        }
        if (!confirm(`'${u.username}' 회원의 비밀번호를 변경하고 기존 세션을 해제할까요?`)) return;
        const next = await postAction({
          action: 'reset_password',
          user_id: u.id,
          new_password: npw,
          revoke_sessions: true,
        });
        if (next) {
          alert(`'${u.username}' 비밀번호가 변경되었습니다.`);
          renderUsers(next);
        }
      });

      const privBtn = mEl('button', 'btn-secondary', u.is_private ? '퍼블릭으로 전환' : '프라이빗으로 전환');
      privBtn.type = 'button';
      privBtn.addEventListener('click', async () => {
        const nextVal = !u.is_private;
        const msg = nextVal
          ? `'${u.username}' 회원을 프라이빗(내 프로필·내 정보·놀이터만 허용)으로 전환할까요?`
          : `'${u.username}' 회원을 퍼블릭(전체 메뉴 허용)으로 전환할까요?`;
        if (!confirm(msg)) return;
        const next = await postAction({ action: 'toggle_private', user_id: u.id, is_private: nextVal });
        if (next) renderUsers(next);
      });

      const revokeBtn = mEl('button', 'btn-secondary', '전체 로그아웃(세션 해제)');
      revokeBtn.type = 'button';
      revokeBtn.disabled = u.session_count === 0;
      revokeBtn.addEventListener('click', async () => {
        if (!confirm(`'${u.username}' 회원의 모든 로그인 세션을 해제할까요?`)) return;
        const next = await postAction({ action: 'revoke_sessions', user_id: u.id });
        if (next) renderUsers(next);
      });

      const delBtn = mEl('button', 'mini-btn danger', '계정 삭제');
      delBtn.type = 'button';
      delBtn.addEventListener('click', async () => {
        if (!confirm(`정말 '${u.username}' 회원 계정을 삭제할까요? (원정대 데이터는 유지됩니다)`)) return;
        const next = await postAction({ action: 'delete_user', user_id: u.id });
        if (next) renderUsers(next);
      });

      authRow.append(pwInput, pwBtn, privBtn, revokeBtn, delBtn);
      secAuth.appendChild(authRow);
      card.appendChild(secAuth);

      // 2) 부계정 관리
      const secSub = mEl('div', 'admin-user-sec');
      secSub.appendChild(mEl('div', 'admin-user-sec-title', `부계정 (${u.sub_accounts.length}개)`));
      if (!u.sub_accounts.length) {
        secSub.appendChild(mEl('span', 'muted', '등록된 부계정 없음'));
      } else {
        const subList = mEl('div', 'admin-user-pills');
        for (const sub of u.sub_accounts) {
          const pill = mEl('span', 'sub-account-pill-wrap');
          pill.appendChild(mEl('span', 'badge gold', `${sub.label} (${sub.main_character_name})`));
          const rm = mEl('button', 'sub-account-rm', '×');
          rm.type = 'button';
          rm.title = '부계정 강제 해제';
          rm.addEventListener('click', async () => {
            if (!confirm(`'${u.username}' 회원의 부계정 '${sub.label}(${sub.main_character_name})' 연결을 해제할까요?`)) return;
            const next = await postAction({ action: 'remove_sub', user_id: u.id, sub_id: sub.id });
            if (next) {
              if (typeof window.refreshAllData === 'function') window.refreshAllData();
              renderUsers(next);
            }
          });
          pill.appendChild(rm);
          subList.appendChild(pill);
        }
        secSub.appendChild(subList);
      }
      card.appendChild(secSub);

      // 3) 숨김 캐릭터 관리
      const secHid = mEl('div', 'admin-user-sec');
      const hidHead = mEl('div', 'admin-user-sec-title');
      hidHead.appendChild(mEl('span', '', `숨김 캐릭터 (${u.hidden_chars.length}명)`));
      if (u.hidden_chars.length) {
        const clearBtn = mEl('button', 'mini-btn', '전체 복구');
        clearBtn.type = 'button';
        clearBtn.style.marginLeft = '8px';
        clearBtn.addEventListener('click', async () => {
          if (!confirm(`'${u.username}' 회원의 숨김 캐릭터를 모두 복구할까요?`)) return;
          const next = await postAction({ action: 'clear_hidden', user_id: u.id });
          if (next) {
            if (typeof window.refreshAllData === 'function') window.refreshAllData();
            renderUsers(next);
          }
        });
        hidHead.appendChild(clearBtn);
      }
      secHid.appendChild(hidHead);
      if (!u.hidden_chars.length) {
        secHid.appendChild(mEl('span', 'muted', '숨김 처리된 캐릭터 없음'));
      } else {
        const hidList = mEl('div', 'admin-user-pills');
        for (const cn of u.hidden_chars) {
          const pill = mEl('span', 'sub-account-pill-wrap');
          pill.appendChild(mEl('span', 'badge', cn));
          const rm = mEl('button', 'sub-account-rm', '×');
          rm.type = 'button';
          rm.title = '숨김 해제(복구)';
          rm.addEventListener('click', async () => {
            const next = await postAction({ action: 'unhide_char', user_id: u.id, character_name: cn });
            if (next) {
              if (typeof window.refreshAllData === 'function') window.refreshAllData();
              renderUsers(next);
            }
          });
          pill.appendChild(rm);
          hidList.appendChild(pill);
        }
        secHid.appendChild(hidList);
      }
      card.appendChild(secHid);

      wrap.appendChild(card);
    }
    contentEl.appendChild(wrap);
  }

  async function loadAdminUsers() {
    if (!contentEl) return;
    if (!window.authState?.isAdmin) {
      contentEl.innerHTML = '';
      if (statusEl) statusEl.textContent = '관리자 로그인 후 이용할 수 있습니다.';
      return;
    }
    if (statusEl) statusEl.textContent = '회원 목록 불러오는 중...';
    try {
      const res = await fetch('/api/admin/users', { cache: 'no-store', credentials: 'same-origin' });
      const data = await res.json();
      if (!res.ok) {
        if (statusEl) statusEl.textContent = data.error || '조회 실패';
        return;
      }
      const list = Array.isArray(data.users) ? data.users : [];
      if (statusEl) statusEl.textContent = `총 ${list.length}명의 가입 회원`;
      renderUsers(list);
    } catch (err) {
      if (statusEl) statusEl.textContent = `오류: ${err.message}`;
    }
  }

  if (refreshBtn) refreshBtn.addEventListener('click', loadAdminUsers);
  window.loadAdminUsersView = loadAdminUsers;
  if (navBtn) navBtn.addEventListener('click', loadAdminUsers);
})();
