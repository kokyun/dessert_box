// ==================== 놀이터 > 폭풍건의 (건의 게시판) ====================
(function () {
  const navBtn = document.getElementById('nav-suggestions');
  const form = document.getElementById('suggest-form');
  const titleInput = document.getElementById('suggest-title');
  const contentInput = document.getElementById('suggest-content');
  const submitBtn = document.getElementById('suggest-submit-btn');
  const statusEl = document.getElementById('suggest-status');
  const listEl = document.getElementById('suggest-list');
  const filterWrap = document.getElementById('suggest-filters');

  let allItems = [];
  let isAdminViewer = false;
  let activeFilter = '전체';

  function sEl(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function fmtKst(iso) {
    if (!iso) return '';
    const d = new Date(String(iso).includes('T') ? iso : `${iso}Z`);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    return d.toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function statusBadgeClass(st) {
    if (st === '반영완료') return 'green';
    if (st === '미반영') return 'warn';
    if (st === '검토중') return 'gold';
    return '';
  }

  async function updateStatus(id, nextStatus) {
    const res = await fetch('/api/suggestions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ id, status: nextStatus }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(data.error || '상태 변경 실패');
      return;
    }
    await loadSuggestions();
  }

  async function deleteItem(id) {
    if (!confirm('이 건의 글을 삭제할까요?')) return;
    const res = await fetch(`/api/suggestions?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(data.error || '삭제 실패');
      return;
    }
    await loadSuggestions();
  }

  function renderList() {
    if (!listEl) return;
    listEl.innerHTML = '';
    const filtered = activeFilter === '전체' ? allItems : allItems.filter((it) => it.status === activeFilter);
    if (!filtered.length) {
      listEl.appendChild(sEl('div', 'empty-state', '등록된 건의 글이 없습니다.'));
      return;
    }

    const wrap = sEl('div', 'suggest-board-list');
    for (const it of filtered) {
      const card = sEl('article', 'card suggest-item-card');

      const head = sEl('div', 'suggest-item-head');
      const titleRow = sEl('div', 'suggest-title-row');
      titleRow.appendChild(sEl('span', `badge ${statusBadgeClass(it.status)}`, it.status));
      titleRow.appendChild(sEl('strong', 'suggest-item-title', it.title));
      head.appendChild(titleRow);

      const meta = sEl('div', 'suggest-item-meta');
      meta.appendChild(sEl('span', '', it.author_name || '익명'));
      meta.appendChild(sEl('span', 'muted', fmtKst(it.created_at)));
      head.appendChild(meta);
      card.appendChild(head);

      card.appendChild(sEl('p', 'suggest-item-body', it.content));

      const actions = sEl('div', 'suggest-item-actions');
      if (isAdminViewer || window.authState?.isAdmin) {
        const doneBtn = sEl('button', `mini-btn suggest-btn-done ${it.status === '반영완료' ? 'active' : ''}`, '완료 (반영완료)');
        doneBtn.type = 'button';
        doneBtn.addEventListener('click', () => updateStatus(it.id, '반영완료'));

        const rejBtn = sEl('button', `mini-btn danger suggest-btn-reject ${it.status === '미반영' ? 'active' : ''}`, '미반영');
        rejBtn.type = 'button';
        rejBtn.addEventListener('click', () => updateStatus(it.id, '미반영'));

        actions.append(doneBtn, rejBtn);
      }

      if (it.can_delete || window.authState?.isAdmin) {
        const delBtn = sEl('button', 'mini-btn danger', '삭제');
        delBtn.type = 'button';
        delBtn.addEventListener('click', () => deleteItem(it.id));
        actions.appendChild(delBtn);
      }

      if (actions.children.length) card.appendChild(actions);
      wrap.appendChild(card);
    }
    listEl.appendChild(wrap);
  }

  async function loadSuggestions() {
    if (!listEl) return;
    if (statusEl) statusEl.textContent = '폭풍건의 게시판 불러오는 중...';
    try {
      const res = await fetch('/api/suggestions', { cache: 'no-store', credentials: 'same-origin' });
      const data = await res.json();
      if (!res.ok) {
        if (statusEl) statusEl.textContent = data.error || '불러오기 실패';
        return;
      }
      isAdminViewer = Boolean(data.isAdmin);
      allItems = Array.isArray(data.items) ? data.items : [];
      if (statusEl) {
        const reviewCnt = allItems.filter((x) => x.status === '검토중').length;
        const doneCnt = allItems.filter((x) => x.status === '반영완료').length;
        statusEl.textContent = `총 ${allItems.length}건 · 검토중 ${reviewCnt}건 · 반영완료 ${doneCnt}건`;
      }
      renderList();
    } catch (err) {
      if (statusEl) statusEl.textContent = `오류: ${err.message}`;
    }
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = titleInput?.value.trim() || '';
      const content = contentInput?.value.trim() || '';
      if (!title || !content) return;
      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await fetch('/api/suggestions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ title, content }),
        });
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || '등록 실패');
          return;
        }
        if (titleInput) titleInput.value = '';
        if (contentInput) contentInput.value = '';
        await loadSuggestions();
      } catch (err) {
        alert(`오류: ${err.message}`);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  if (filterWrap) {
    filterWrap.querySelectorAll('.pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeFilter = btn.dataset.status || '전체';
        filterWrap.querySelectorAll('.pill').forEach((b) => b.classList.toggle('active', b === btn));
        renderList();
      });
    });
  }

  window.loadSuggestionsView = loadSuggestions;
  if (navBtn) navBtn.addEventListener('click', loadSuggestions);
})();
