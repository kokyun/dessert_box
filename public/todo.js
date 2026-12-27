// ==================== 회원 전용: 오늘 할일 & 실시간 원정대 최신화 ====================
(function () {
  const todoContent = document.getElementById('todo-content');
  const todoMsg = document.getElementById('todo-msg');
  const todoSyncBtn = document.getElementById('todo-sync-btn');
  const navTodo = document.getElementById('nav-todo');

  function tEl(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function tIlvl(v) {
    return parseFloat(String(v || '0').replace(/,/g, '')) || 0;
  }

  async function renderTodos() {
    if (!todoContent) return;
    todoContent.innerHTML = '';

    if (!window.authState?.user) {
      todoMsg.textContent = '로그인하면 본인 원정대 캐릭터들의 일일 숙제와 이번주 레이드 할일이 자동으로 정리됩니다.';
      const card = tEl('section', 'card');
      card.style.textAlign = 'center';
      card.style.padding = '32px 16px';
      card.appendChild(tEl('p', 'message', '아직 로그인되지 않았습니다.'));
      const btnRow = tEl('div', 'title-actions');
      btnRow.style.justifyContent = 'center';
      btnRow.style.marginTop = '12px';
      const lBtn = tEl('button', 'btn-primary', '로그인');
      lBtn.type = 'button';
      lBtn.addEventListener('click', () => window.openUserAuthModal?.('login'));
      const rBtn = tEl('button', 'btn-secondary', '회원가입');
      rBtn.type = 'button';
      rBtn.addEventListener('click', () => window.openUserAuthModal?.('register'));
      btnRow.append(lBtn, rBtn);
      card.appendChild(btnRow);
      todoContent.appendChild(card);
      return;
    }

    todoMsg.textContent = '오늘 할일 불러오는 중...';
    try {
      const res = await fetch('/api/todos', { credentials: 'same-origin' });
      const data = await res.json();
      if (!res.ok) {
        todoMsg.textContent = data.error || '할일 조회 실패';
        return;
      }

      const allChars = Array.isArray(data.characters) ? data.characters : [];
      const activeChars = allChars.filter((c) => tIlvl(c.item_avg_level) >= 1640);
      const list = activeChars.length ? activeChars : allChars.slice(0, 6);

      // 집계 KPI
      const totalDaily = list.reduce((sum, c) => sum + c.tasks.length, 0);
      const doneDaily = list.reduce((sum, c) => sum + c.tasks.filter((t) => t.is_done).length, 0);
      const totalRaids = list.reduce((sum, c) => sum + c.assignedRaids.length, 0);
      const clearedRaids = list.reduce((sum, c) => sum + c.assignedRaids.filter((r) => r.is_cleared).length, 0);

      todoMsg.textContent = `${data.member?.nickname || window.authState.user.username} 원정대 · 기준일 ${data.dayKey} (06:00 KST 초기화) · ${data.weekKey} 주차`;

      const kpiStrip = tEl('div', 'kpi-strip');
      [
        ['오늘 일일 숙제', `${doneDaily} / ${totalDaily}`, doneDaily === totalDaily && totalDaily > 0 ? 'green' : 'gold'],
        ['이번주 배정 레이드 클리어', `${clearedRaids} / ${totalRaids}`, clearedRaids === totalRaids && totalRaids > 0 ? 'green' : ''],
        ['관리 대상 캐릭터 (1640+)', `${list.length}명`, ''],
      ].forEach(([lbl, val, cls]) => {
        const box = tEl('div', 'kpi-box');
        box.appendChild(tEl('div', 'kpi-label', lbl));
        box.appendChild(tEl('div', `kpi-value ${cls}`, val));
        kpiStrip.appendChild(box);
      });
      todoContent.appendChild(kpiStrip);

      const grid = tEl('div', 'todo-grid');
      for (const c of list) {
        const allDone = c.tasks.every((t) => t.is_done);
        const card = tEl('section', `card todo-char-card ${allDone ? 'all-done' : ''}`);

        const head = tEl('div', 'todo-char-head');
        const left = tEl('div', '');
        left.appendChild(tEl('div', 'todo-char-name', c.character_name));
        left.appendChild(tEl('div', 'todo-char-sub', `${c.character_class_name} · ${c.server_name}`));
        head.appendChild(left);

        const right = tEl('div', 'todo-char-badges');
        right.appendChild(tEl('span', 'badge gold', `Lv.${c.item_avg_level}`));
        if (c.combat_power) right.appendChild(tEl('span', 'badge cyan', `전투력 ${c.combat_power}`));
        head.appendChild(right);
        card.appendChild(head);

        // 일일 숙제 체크리스트
        const taskWrap = tEl('div', 'todo-section');
        taskWrap.appendChild(tEl('div', 'todo-sec-title', '오늘 일일 숙제'));
        const tList = tEl('div', 'todo-task-list');
        for (const t of c.tasks) {
          const lbl = tEl('label', `todo-check-item ${t.is_done ? 'done' : ''}`);
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = Boolean(t.is_done);
          cb.addEventListener('change', async () => {
            const next = cb.checked;
            lbl.classList.toggle('done', next);
            t.is_done = next;
            await fetch('/api/todos', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({ character_name: c.character_name, task_key: t.key, is_done: next }),
            });
          });
          lbl.append(cb, tEl('span', '', t.label));
          tList.appendChild(lbl);
        }
        taskWrap.appendChild(tList);
        card.appendChild(taskWrap);

        // 이번주 배정 레이드 & 남은 횟수
        const raidWrap = tEl('div', 'todo-section');
        const remain = Math.max(0, 2 - c.assignedRaids.length);
        raidWrap.appendChild(
          tEl('div', 'todo-sec-title', `이번주 레이드 (${c.assignedRaids.length}/2 배정 · 남음 ${remain})`)
        );
        if (!c.assignedRaids.length) {
          raidWrap.appendChild(tEl('div', 'muted', '이번주 배정된 레이드가 없습니다.'));
        } else {
          for (const r of c.assignedRaids) {
            const row = tEl('label', `todo-raid-item ${r.is_cleared ? 'done' : ''}`);
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = Boolean(r.is_cleared);
            cb.addEventListener('change', async () => {
              const next = cb.checked;
              row.classList.toggle('done', next);
              await fetch(`/api/parties/${r.party_id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ is_cleared: next }),
              });
              if (typeof loadPartyData === 'function') loadPartyData();
            });
            const kind = r.max_size === 1 ? '동료' : '파티';
            row.append(
              cb,
              tEl('span', '', `[${kind}] ${r.raid_name} ${r.difficulty} (${r.title} · ${r.role})`)
            );
            raidWrap.appendChild(row);
          }
        }
        card.appendChild(raidWrap);

        grid.appendChild(card);
      }
      todoContent.appendChild(grid);
    } catch (err) {
      todoMsg.textContent = `할일 조회 오류: ${err.message}`;
    }
  }

  if (todoSyncBtn) {
    todoSyncBtn.addEventListener('click', async () => {
      if (!window.authState?.user) {
        window.openUserAuthModal?.('login');
        return;
      }
      todoSyncBtn.disabled = true;
      const orig = todoSyncBtn.textContent;
      todoSyncBtn.textContent = '최신화 중...';
      try {
        const res = await fetch('/api/members/sync-mine', {
          method: 'POST',
          credentials: 'same-origin',
        });
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || '원정대 최신화 실패');
          return;
        }
        if (typeof loadPartyData === 'function') await loadPartyData();
        await renderTodos();
        todoMsg.textContent = `원정대 최신화 완료 · 레이드 파티 슬롯도 실시간 반영되었습니다!`;
      } catch (err) {
        alert(`오류: ${err.message}`);
      } finally {
        todoSyncBtn.disabled = false;
        todoSyncBtn.textContent = orig;
      }
    });
  }

  window.renderTodosView = renderTodos;
  window.openTodoView = function () {
    document.querySelectorAll('.nav-link').forEach((b) => b.classList.toggle('active', b.dataset.view === 'todo'));
    document.querySelectorAll('.view-section').forEach((s) => s.classList.toggle('active', s.id === 'view-todo'));
    renderTodos();
  };

  if (navTodo) {
    navTodo.addEventListener('click', renderTodos);
  }
})();
