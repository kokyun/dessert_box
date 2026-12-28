// ==================== 놀이터 > 폭풍건의 (레거시 게시판: 목록 / 작성 / 상세) ====================
(function () {
  const navBtn = document.getElementById('nav-suggestions');
  const rootEl = document.getElementById('suggest-root');

  let allItems = [];
  let isAdminViewer = false;
  let activeFilter = '전체';
  let mode = 'list'; // 'list' | 'write' | 'detail'
  let activeItemId = null;
  let statusMessage = '';

  function sEl(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function fmtDateShort(iso) {
    if (!iso) return '-';
    const d = new Date(String(iso).includes('T') ? iso : `${iso}Z`);
    if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
    const day = String(kst.getUTCDate()).padStart(2, '0');
    const hh = String(kst.getUTCHours()).padStart(2, '0');
    const mm = String(kst.getUTCMinutes()).padStart(2, '0');
    return `${m}.${day} ${hh}:${mm}`;
  }

  function fmtDateFull(iso) {
    if (!iso) return '-';
    const d = new Date(String(iso).includes('T') ? iso : `${iso}Z`);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('ko-KR');
  }

  function statusBadgeClass(st) {
    if (st === '반영완료') return 'green';
    if (st === '미반영') return 'warn';
    if (st === '검토중') return 'gold';
    return '';
  }

  async function fetchItems() {
    const res = await fetch('/api/suggestions', { cache: 'no-store', credentials: 'same-origin' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '불러오기 실패');
    isAdminViewer = Boolean(data.isAdmin);
    allItems = Array.isArray(data.items) ? data.items : [];
    const reviewCnt = allItems.filter((x) => x.status === '검토중').length;
    const doneCnt = allItems.filter((x) => x.status === '반영완료').length;
    statusMessage = `총 ${allItems.length}건 · 검토중 ${reviewCnt}건 · 반영완료 ${doneCnt}건`;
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
    await fetchItems();
    render();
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
    mode = 'list';
    activeItemId = null;
    await fetchItems();
    render();
  }

  function renderListPage() {
    const card = sEl('section', 'card');

    const head = sEl('div', 'card-title');
    head.appendChild(sEl('span', '', '놀이터 · 폭풍건의 🌪️'));
    const writeBtn = sEl('button', 'btn-primary', '글쓰기');
    writeBtn.type = 'button';
    writeBtn.addEventListener('click', () => {
      mode = 'write';
      render();
    });
    head.appendChild(writeBtn);
    card.appendChild(head);

    const filterBar = sEl('div', 'filter-pills suggest-filter-bar');
    for (const st of ['전체', '접수', '검토중', '반영완료', '미반영']) {
      const btn = sEl('button', `pill ${activeFilter === st ? 'active' : ''}`, st);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        activeFilter = st;
        render();
      });
      filterBar.appendChild(btn);
    }
    card.appendChild(filterBar);

    if (statusMessage) card.appendChild(sEl('p', 'message', statusMessage));

    const filtered = activeFilter === '전체' ? allItems : allItems.filter((it) => it.status === activeFilter);
    if (!filtered.length) {
      card.appendChild(sEl('div', 'empty-state', '등록된 건의 글이 없습니다.'));
      rootEl.appendChild(card);
      return;
    }

    const tWrap = sEl('div', 'table-wrap suggest-table-wrap');
    const table = sEl('table', 'suggest-board-table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    [
      ['번호', 'col-no'],
      ['상태', 'col-status'],
      ['제목', 'col-title'],
      ['작성자', 'col-author'],
      ['작성일', 'col-date'],
    ].forEach(([label, cls]) => hr.appendChild(sEl('th', cls, label)));
    thead.appendChild(hr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    filtered.forEach((it) => {
      const tr = sEl('tr', 'suggest-board-row');
      tr.addEventListener('click', () => {
        activeItemId = it.id;
        mode = 'detail';
        render();
      });
      tr.appendChild(sEl('td', 'col-no muted', it.id));

      const tdStatus = sEl('td', 'col-status');
      tdStatus.appendChild(sEl('span', `badge ${statusBadgeClass(it.status)}`, it.status));
      tr.appendChild(tdStatus);

      const tdTitle = sEl('td', 'col-title');
      tdTitle.appendChild(sEl('span', 'suggest-row-title-link', it.title));
      tr.appendChild(tdTitle);

      tr.appendChild(sEl('td', 'col-author', it.author_name || '익명'));
      tr.appendChild(sEl('td', 'col-date muted', fmtDateShort(it.created_at)));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    tWrap.appendChild(table);
    card.appendChild(tWrap);

    rootEl.appendChild(card);
  }

  function renderWritePage() {
    const card = sEl('section', 'card suggest-write-card');

    const head = sEl('div', 'card-title');
    head.appendChild(sEl('span', '', '폭풍건의 · 글쓰기'));
    const backBtn = sEl('button', 'btn-secondary', '← 목록으로');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      mode = 'list';
      render();
    });
    head.appendChild(backBtn);
    card.appendChild(head);

    const form = sEl('form', 'suggest-form');
    const titleLabel = sEl('label', 'suggest-field');
    titleLabel.appendChild(sEl('span', 'suggest-field-label', '제목'));
    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.maxLength = 120;
    titleInput.placeholder = '건의 제목을 입력하세요';
    titleInput.required = true;
    titleLabel.appendChild(titleInput);

    const contentLabel = sEl('label', 'suggest-field');
    contentLabel.appendChild(sEl('span', 'suggest-field-label', '내용'));
    const contentInput = document.createElement('textarea');
    contentInput.rows = 10;
    contentInput.maxLength = 2000;
    contentInput.placeholder = '불편한 점이나 추가되었으면 하는 기능을 자유롭게 적어주세요!';
    contentInput.required = true;
    contentLabel.appendChild(contentInput);

    const foot = sEl('div', 'suggest-form-foot');
    const cancelBtn = sEl('button', 'btn-secondary', '취소');
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', () => {
      mode = 'list';
      render();
    });
    const submitBtn = sEl('button', 'btn-primary', '등록하기');
    submitBtn.type = 'submit';
    foot.append(cancelBtn, submitBtn);

    form.append(titleLabel, contentLabel, foot);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = titleInput.value.trim();
      const content = contentInput.value.trim();
      if (!title || !content) return;
      submitBtn.disabled = true;
      submitBtn.textContent = '등록 중...';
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
        await fetchItems();
        activeItemId = data.item?.id || null;
        mode = activeItemId ? 'detail' : 'list';
        render();
      } catch (err) {
        alert(`오류: ${err.message}`);
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = '등록하기';
      }
    });

    card.appendChild(form);
    rootEl.appendChild(card);
    setTimeout(() => titleInput.focus(), 30);
  }

  function renderDetailPage() {
    const it = allItems.find((x) => Number(x.id) === Number(activeItemId));
    if (!it) {
      mode = 'list';
      renderListPage();
      return;
    }

    const card = sEl('section', 'card suggest-detail-card');

    const head = sEl('div', 'suggest-detail-head');
    const titleLine = sEl('div', 'suggest-title-row');
    titleLine.appendChild(sEl('span', `badge ${statusBadgeClass(it.status)}`, it.status));
    titleLine.appendChild(sEl('h3', 'suggest-detail-title', it.title));
    head.appendChild(titleLine);

    const meta = sEl('div', 'suggest-detail-meta');
    meta.append(
      sEl('span', '', `작성자: ${it.author_name || '익명'}`),
      sEl('span', 'muted', `번호 #${it.id} · ${fmtDateFull(it.created_at)}`)
    );
    head.appendChild(meta);
    card.appendChild(head);

    card.appendChild(sEl('div', 'suggest-detail-body', it.content));

    const foot = sEl('div', 'suggest-detail-foot');
    const backBtn = sEl('button', 'btn-secondary', '← 목록으로');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => {
      mode = 'list';
      render();
    });
    foot.appendChild(backBtn);

    const rightBtns = sEl('div', 'suggest-item-actions');
    if (isAdminViewer || window.authState?.isAdmin) {
      const doneBtn = sEl('button', `mini-btn suggest-btn-done ${it.status === '반영완료' ? 'active' : ''}`, '완료 (반영완료)');
      doneBtn.type = 'button';
      doneBtn.addEventListener('click', () => updateStatus(it.id, '반영완료'));

      const rejBtn = sEl('button', `mini-btn danger suggest-btn-reject ${it.status === '미반영' ? 'active' : ''}`, '미반영');
      rejBtn.type = 'button';
      rejBtn.addEventListener('click', () => updateStatus(it.id, '미반영'));

      rightBtns.append(doneBtn, rejBtn);
    }

    if (it.can_delete || window.authState?.isAdmin) {
      const delBtn = sEl('button', 'mini-btn danger', '삭제');
      delBtn.type = 'button';
      delBtn.addEventListener('click', () => deleteItem(it.id));
      rightBtns.appendChild(delBtn);
    }

    foot.appendChild(rightBtns);
    card.appendChild(foot);
    rootEl.appendChild(card);
  }

  function render() {
    if (!rootEl) return;
    rootEl.innerHTML = '';
    if (mode === 'write') renderWritePage();
    else if (mode === 'detail') renderDetailPage();
    else renderListPage();
  }

  async function loadSuggestions() {
    if (!rootEl) return;
    mode = 'list';
    activeItemId = null;
    rootEl.innerHTML = '';
    const loadingCard = sEl('section', 'card');
    loadingCard.appendChild(sEl('p', 'message', '폭풍건의 게시판 불러오는 중...'));
    rootEl.appendChild(loadingCard);
    try {
      await fetchItems();
      render();
    } catch (err) {
      rootEl.innerHTML = '';
      const errCard = sEl('section', 'card');
      errCard.appendChild(sEl('p', 'message', `오류: ${err.message}`));
      rootEl.appendChild(errCard);
    }
  }

  window.loadSuggestionsView = loadSuggestions;
  if (navBtn) navBtn.addEventListener('click', loadSuggestions);
})();
