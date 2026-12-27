// ==================== 회원 전용: 오늘 할일 (2026-12-23 로스트아크 2부 기준) ====================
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

  async function saveTodo(characterName, taskKey, isDone) {
    await fetch('/api/todos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ character_name: characterName, task_key: taskKey, is_done: isDone }),
    });
  }

  async function renderTodos() {
    if (!todoContent) return;
    todoContent.innerHTML = '';

    if (!window.authState?.user) {
      todoMsg.textContent = '로그인하면 2부(12/23 업데이트) 기준 오늘 할일과 이번주 레이드가 자동으로 정리됩니다.';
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

      const rosterDaily = Array.isArray(data.rosterDaily) ? data.rosterDaily : [];
      const rosterWeekly = Array.isArray(data.rosterWeekly) ? data.rosterWeekly : [];
      const allChars = Array.isArray(data.characters) ? data.characters : [];
      const activeChars = allChars.filter((c) => tIlvl(c.item_avg_level) >= 1640);
      const list = activeChars.length ? activeChars : allChars.slice(0, 6);

      // 진행도 집계
      const rDailyDone = rosterDaily.filter((t) => t.is_done).length;
      const rWeeklyDone = rosterWeekly.filter((t) => t.is_done).length;
      const advTotal = list.length * 5;
      const advDone = list.reduce((sum, c) => sum + c.advRequests.filter((r) => r.is_done).length, 0);
      const totalRaids = list.reduce((sum, c) => sum + c.assignedRaids.length, 0);
      const clearedRaids = list.reduce((sum, c) => sum + c.assignedRaids.filter((r) => r.is_cleared).length, 0);

      const hints = [];
      if (data.isWorldBossDay) hints.push('🔥 오늘 월드 보스 날!');
      if (data.isResetDay) hints.push('✨ 수요일 초기화! 황금 나침반 수령 잊지 마세요');
      todoMsg.textContent = `${data.member?.nickname || window.authState.user.username} 원정대 · 기준일 ${data.dayKey} (06:00 KST) · ${data.weekKey} 주차${hints.length ? ` · ${hints.join(' · ')}` : ''}`;

      // 1) 상단 KPI 요약
      const kpiStrip = tEl('div', 'kpi-strip');
      [
        ['원정대 일일 숙제', `${rDailyDone} / ${rosterDaily.length}`, rDailyDone === rosterDaily.length ? 'green' : 'gold'],
        ['모험가 의뢰 (전체)', `${advDone} / ${advTotal}`, advDone === advTotal && advTotal > 0 ? 'green' : ''],
        ['원정대 주간 콘텐츠', `${rWeeklyDone} / ${rosterWeekly.length}`, rWeeklyDone === rosterWeekly.length ? 'green' : ''],
        ['이번주 레이드 클리어', `${clearedRaids} / ${totalRaids}`, clearedRaids === totalRaids && totalRaids > 0 ? 'green' : ''],
      ].forEach(([lbl, val, cls]) => {
        const box = tEl('div', 'kpi-box');
        box.appendChild(tEl('div', 'kpi-label', lbl));
        box.appendChild(tEl('div', `kpi-value ${cls}`, val));
        kpiStrip.appendChild(box);
      });
      todoContent.appendChild(kpiStrip);

      // 2) 원정대 공통 (일일 + 주간) 카드
      const commonGrid = tEl('div', 'todo-common-grid');

      const makeRosterCard = (title, sub, tasks) => {
        const card = tEl('section', 'card');
        const head = tEl('div', 'card-title');
        head.appendChild(tEl('span', '', title));
        head.appendChild(tEl('span', 'badge gold', sub));
        card.appendChild(head);

        const wrap = tEl('div', 'todo-roster-list');
        for (const t of tasks) {
          const row = tEl('label', `todo-check-item ${t.is_done ? 'done' : ''}`);
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = Boolean(t.is_done);
          cb.addEventListener('change', async () => {
            t.is_done = cb.checked;
            row.classList.toggle('done', cb.checked);
            await saveTodo('__ROSTER__', t.key, cb.checked);
          });
          row.append(cb, tEl('span', 'todo-item-label', t.label));
          if (t.tag) row.appendChild(tEl('span', 'todo-tag', t.tag));
          wrap.appendChild(row);
        }
        card.appendChild(wrap);
        return card;
      };

      commonGrid.appendChild(
        makeRosterCard('원정대 공통 · 일일', '매일 06:00 초기화', rosterDaily)
      );
      commonGrid.appendChild(
        makeRosterCard('원정대 공통 · 주간', '매주 수요일 06:00 초기화', rosterWeekly)
      );
      todoContent.appendChild(commonGrid);

      // 3) 캐릭터별 카드 (모험가 의뢰 5회 · 가디언 프론티어 · 이번주 레이드 2회)
      const grid = tEl('div', 'todo-grid');
      for (const c of list) {
        const cAdvDone = c.advRequests.filter((r) => r.is_done).length;
        const cAllDone = cAdvDone === 5 && c.weeklyTasks.every((w) => w.is_done);
        const card = tEl('section', `card todo-char-card ${cAllDone ? 'all-done' : ''}`);

        const head = tEl('div', 'todo-char-head');
        const left = tEl('div', '');
        const nameRow = tEl('div', 'todo-char-name-row');
        nameRow.appendChild(tEl('span', 'todo-char-name', c.character_name));
        nameRow.appendChild(
          tEl('span', `badge ${c.is_gold_top6 ? 'gold' : ''}`, c.is_gold_top6 ? '골드6' : '귀속')
        );
        left.appendChild(nameRow);
        left.appendChild(tEl('div', 'todo-char-sub', `${c.character_class_name} · ${c.server_name}`));
        head.appendChild(left);

        const right = tEl('div', 'todo-char-badges');
        right.appendChild(tEl('span', 'badge gold', `Lv.${c.item_avg_level}`));
        if (c.combat_power) right.appendChild(tEl('span', 'badge cyan', `전투력 ${c.combat_power}`));
        head.appendChild(right);
        card.appendChild(head);

        // 모험가 의뢰 5회 (카던·가디언 통합)
        const advWrap = tEl('div', 'todo-section');
        const advHead = tEl('div', 'todo-sec-title-row');
        const advTitle = tEl('span', 'todo-sec-title', '모험가 의뢰 (Alt+A · 일일)');
        const advCount = tEl('span', 'todo-count', `${cAdvDone}/5`);
        advHead.append(advTitle, advCount);
        advWrap.appendChild(advHead);

        const pipRow = tEl('div', 'todo-pip-row');
        for (const r of c.advRequests) {
          const pip = tEl('button', `todo-pip ${r.is_done ? 'done' : ''}`, r.label);
          pip.type = 'button';
          pip.title = `모험가 의뢰 ${r.label}회 완료 토글`;
          pip.addEventListener('click', async () => {
            const next = !r.is_done;
            r.is_done = next;
            pip.classList.toggle('done', next);
            advCount.textContent = `${c.advRequests.filter((x) => x.is_done).length}/5`;
            await saveTodo(c.character_name, r.key, next);
          });
          pipRow.appendChild(pip);
        }
        advWrap.appendChild(pipRow);

        // 길드 출석 · 기부
        const gRow = tEl('label', `todo-check-item ${c.guildDaily.is_done ? 'done' : ''}`);
        gRow.style.marginTop = '6px';
        const gCb = document.createElement('input');
        gCb.type = 'checkbox';
        gCb.checked = Boolean(c.guildDaily.is_done);
        gCb.addEventListener('change', async () => {
          c.guildDaily.is_done = gCb.checked;
          gRow.classList.toggle('done', gCb.checked);
          await saveTodo(c.character_name, c.guildDaily.key, gCb.checked);
        });
        gRow.append(gCb, tEl('span', '', c.guildDaily.label));
        advWrap.appendChild(gRow);
        card.appendChild(advWrap);

        // 주간 콘텐츠: 가디언 프론티어 + 이번주 배정 레이드 (2회)
        const weekWrap = tEl('div', 'todo-section');
        const remain = Math.max(0, 2 - c.assignedRaids.length);
        weekWrap.appendChild(
          tEl('div', 'todo-sec-title', `주간 숙제 (레이드 ${c.assignedRaids.length}/2 배정 · 남음 ${remain})`)
        );
        for (const w of c.weeklyTasks) {
          const wRow = tEl('label', `todo-check-item ${w.is_done ? 'done' : ''}`);
          const wCb = document.createElement('input');
          wCb.type = 'checkbox';
          wCb.checked = Boolean(w.is_done);
          wCb.addEventListener('change', async () => {
            w.is_done = wCb.checked;
            wRow.classList.toggle('done', wCb.checked);
            await saveTodo(c.character_name, w.key, wCb.checked);
          });
          wRow.append(wCb, tEl('span', '', w.label));
          weekWrap.appendChild(wRow);
        }

        if (!c.assignedRaids.length) {
          const empty = tEl('div', 'muted', '이번주 배정된 레이드가 없습니다.');
          empty.style.fontSize = '12px';
          empty.style.marginTop = '6px';
          weekWrap.appendChild(empty);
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
            weekWrap.appendChild(row);
          }
        }
        card.appendChild(weekWrap);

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
        window.location.href = '/login.html';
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
        todoMsg.textContent = '원정대 최신화 완료 · 레이드 파티 슬롯도 실시간 반영되었습니다!';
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
