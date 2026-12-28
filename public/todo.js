// ==================== 회원 전용: 오늘 할일 (2026-12-23 로스트아크 2부 · 색상 구분 + 게시판 한줄 요약) ====================
(function () {
  const todoContent = document.getElementById('todo-content');
  const todoMsg = document.getElementById('todo-msg');
  const todoSyncBtn = document.getElementById('todo-sync-btn');
  const navTodo = document.getElementById('nav-todo');

  const EMBLEM_BASE = 'https://cdn-lostark.game.onstove.com/2018/obt/assets/images/common/thumb/emblem_';
  const CLASS_EMBLEMS = {
    워로드: 'warlord',
    버서커: 'berserker',
    디스트로이어: 'destroyer',
    홀리나이트: 'holyknight',
    슬레이어: 'berserker_female',
    발키리: 'holyknight_female',
    가디언나이트: 'dragon_knight',
    배틀마스터: 'battle_master',
    인파이터: 'infighter',
    기공사: 'force_master',
    창술사: 'lance_master',
    스트라이커: 'battle_master_male',
    브레이커: 'infighter_male',
    데빌헌터: 'devil_hunter',
    블래스터: 'blaster',
    호크아이: 'hawk_eye',
    스카우터: 'scouter',
    건슬링어: 'devil_hunter_female',
    바드: 'bard',
    서머너: 'summoner',
    아르카나: 'arcana',
    소서리스: 'elemental_master',
    차원술사: 'dimension_master',
    블레이드: 'blade',
    데모닉: 'demonic',
    리퍼: 'reaper',
    소울이터: 'soul_eater',
    도화가: 'yinyangshi',
    기상술사: 'weather_artist',
    환수사: 'alchemist',
  };

  function tEl(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function tIlvl(v) {
    return parseFloat(String(v || '0').replace(/,/g, '')) || 0;
  }

  function makeClassIconOnly(className, size = 20) {
    const slug = CLASS_EMBLEMS[className];
    if (slug) {
      const img = document.createElement('img');
      img.src = `${EMBLEM_BASE}${slug}.png`;
      img.alt = className || '';
      img.title = className || '';
      img.className = 'todo-cls-emblem';
      img.style.width = `${size}px`;
      img.style.height = `${size}px`;
      return img;
    }
    const fb = tEl('span', 'beta-class-fallback', String(className || '?').slice(0, 1));
    fb.style.width = `${size}px`;
    fb.style.height = `${size}px`;
    fb.style.fontSize = '11px';
    fb.title = className || '';
    return fb;
  }

  async function saveTodo(characterName, taskKey, isDone) {
    const res = await fetch('/api/todos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ character_name: characterName, task_key: taskKey, is_done: isDone }),
    });
    // 레이드 체크 변경 시 파티·동료레이드 후보 풀도 즉시 동기화
    if (res.ok && String(taskKey || '').startsWith('raid_')) {
      if (typeof window.loadPartyData === 'function') window.loadPartyData();
    }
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

      const rDailyDone = rosterDaily.filter((t) => t.is_done).length;
      const rWeeklyDone = rosterWeekly.filter((t) => t.is_done).length;
      const advTotal = list.length;
      const advDone = list.reduce((sum, c) => sum + (c.advRequests?.[0]?.is_done ? 1 : 0), 0);
      const totalRaidsDone = list.reduce((sum, c) => sum + (c.fixedRaids || []).filter((r) => r.is_done).length, 0);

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
        ['이번주 레이드 체크', `${totalRaidsDone}회 완료`, totalRaidsDone > 0 ? 'green' : ''],
      ].forEach(([lbl, val, cls]) => {
        const box = tEl('div', 'kpi-box');
        box.appendChild(tEl('div', 'kpi-label', lbl));
        box.appendChild(tEl('div', `kpi-value ${cls}`, val));
        kpiStrip.appendChild(box);
      });
      todoContent.appendChild(kpiStrip);

      // 2) 원정대 공통 (일간=블루, 주간=골드 색상 구분)
      const commonGrid = tEl('div', 'todo-common-grid');

      const makeRosterCard = (title, sub, tasks, themeCls) => {
        const card = tEl('section', `card ${themeCls}`);
        const head = tEl('div', 'card-title');
        head.appendChild(tEl('span', '', title));
        head.appendChild(tEl('span', 'badge', sub));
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
          if (t.guide) {
            const help = tEl('span', 'todo-help-badge', '?');
            help.setAttribute('data-guide', t.guide);
            help.title = t.guide;
            help.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
            });
            row.appendChild(help);
          }
          if (t.tag) row.appendChild(tEl('span', 'todo-tag', t.tag));
          wrap.appendChild(row);
        }
        card.appendChild(wrap);
        return card;
      };

      commonGrid.appendChild(makeRosterCard('원정대 공통 · 일간', '매일 06:00 초기화', rosterDaily, 'todo-theme-daily'));
      commonGrid.appendChild(makeRosterCard('원정대 공통 · 주간', '매주 수요일 06:00 초기화', rosterWeekly, 'todo-theme-weekly'));
      todoContent.appendChild(commonGrid);

      // 3) 캐릭터별 게시판형 한 줄 요약 (바이올렛 색상 구분)
      const boardCard = tEl('section', 'card todo-theme-char');
      const bHead = tEl('div', 'card-title');
      bHead.appendChild(tEl('span', '', `캐릭터별 할일 요약 (${list.length}명)`));
      bHead.appendChild(tEl('span', 'badge', '직업 아이콘 · 캐릭명 한줄 게시판'));
      boardCard.appendChild(bHead);

      const tWrap = tEl('div', 'table-wrap');
      const table = tEl('table', 'todo-board-table');
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      ['캐릭터', '모험가 의뢰', '가디언 프론티어', '이번주 레이드 (벨가르딘 · 세르카 · 지평의성당)'].forEach((h) => hr.appendChild(tEl('th', '', h)));
      thead.appendChild(hr);
      table.appendChild(thead);

      const TODO_THUMBS = {
        adv: '/assets/todo/adv.png?v=2',
        guardian_frontier: '/assets/todo/guardian.png?v=2',
        raid_belga: '/assets/todo/belga.png?v=2',
        raid_serka: '/assets/todo/serka.png?v=2',
        raid_cathedral: '/assets/todo/cathedral.png?v=2',
      };

      const makeThumbToggle = ({ src, label, title, isDone, onToggle }) => {
        const btn = tEl('button', `todo-thumb-btn ${isDone ? 'done' : ''}`);
        btn.type = 'button';
        btn.title = title || label;
        btn.setAttribute('aria-pressed', String(Boolean(isDone)));

        const imgWrap = tEl('span', 'todo-thumb-img-wrap');
        const img = document.createElement('img');
        img.src = src;
        img.alt = label;
        img.loading = 'lazy';
        imgWrap.appendChild(img);

        const cornerCb = tEl('span', 'todo-thumb-checkbox', '');
        cornerCb.setAttribute('aria-hidden', 'true');
        imgWrap.appendChild(cornerCb);

        const checkOverlay = tEl('span', 'todo-thumb-check', '✓');
        checkOverlay.setAttribute('aria-hidden', 'true');
        imgWrap.appendChild(checkOverlay);

        const cap = tEl('span', 'todo-thumb-label', label);
        btn.append(imgWrap, cap);

        btn.addEventListener('click', async () => {
          const next = !btn.classList.contains('done');
          btn.classList.toggle('done', next);
          btn.setAttribute('aria-pressed', String(next));
          await onToggle(next);
        });
        return btn;
      };

      const tbody = document.createElement('tbody');
      for (const c of list) {
        const tr = document.createElement('tr');
        const advItem = c.advRequests?.[0];
        const cAllDone = Boolean(advItem?.is_done) && Boolean(c.guardianFrontier?.is_done);
        if (cAllDone) tr.classList.add('todo-row-done');

        // 1열: 직업아이콘 + 캐릭명 (+ 골드6/귀속)
        const tdChar = document.createElement('td');
        const charBox = tEl('div', 'todo-board-char');
        charBox.appendChild(makeClassIconOnly(c.character_class_name, 22));
        charBox.appendChild(tEl('strong', 'todo-board-name', c.character_name));
        charBox.appendChild(tEl('span', `badge ${c.is_gold_top6 ? 'gold' : ''}`, c.is_gold_top6 ? '골드6' : '귀속'));
        tdChar.appendChild(charBox);
        tr.appendChild(tdChar);

        // 2열: 모험가 의뢰 (정사각형 썸네일 버튼)
        const tdAdv = document.createElement('td');
        if (advItem) {
          tdAdv.appendChild(
            makeThumbToggle({
              src: TODO_THUMBS.adv,
              label: '의뢰',
              title: '모험가 의뢰 완료 체크',
              isDone: Boolean(advItem.is_done),
              onToggle: async (checked) => {
                advItem.is_done = checked;
                await saveTodo(c.character_name, advItem.key, checked);
              },
            })
          );
        }
        tr.appendChild(tdAdv);

        // 3열: 가디언 프론티어 (정사각형 썸네일 버튼)
        const tdGf = document.createElement('td');
        const gf = c.guardianFrontier;
        if (gf) {
          tdGf.appendChild(
            makeThumbToggle({
              src: TODO_THUMBS.guardian_frontier,
              label: '가프',
              title: '가디언 프론티어 (주간) 완료 체크',
              isDone: Boolean(gf.is_done),
              onToggle: async (checked) => {
                gf.is_done = checked;
                await saveTodo(c.character_name, gf.key, checked);
              },
            })
          );
        }
        tr.appendChild(tdGf);

        // 4열: 고정 주간 레이드 (정사각형 보스 썸네일 버튼: 벨가 · 세르카 · 지평)
        const tdRaid = document.createElement('td');
        const raidBox = tEl('div', 'todo-board-raids');
        for (const r of c.fixedRaids || []) {
          raidBox.appendChild(
            makeThumbToggle({
              src: TODO_THUMBS[r.key] || TODO_THUMBS.raid_belga,
              label: r.label,
              title: `${r.label} 완료 체크`,
              isDone: Boolean(r.is_done),
              onToggle: async (checked) => {
                r.is_done = checked;
                await saveTodo(c.character_name, r.key, checked);
              },
            })
          );
        }
        tdRaid.appendChild(raidBox);
        tr.appendChild(tdRaid);

        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      tWrap.appendChild(table);
      boardCard.appendChild(tWrap);
      todoContent.appendChild(boardCard);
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
    if (typeof window.switchView === 'function') window.switchView('todo');
    else {
      document.querySelectorAll('.nav-link').forEach((b) => b.classList.toggle('active', b.dataset.view === 'todo'));
      document.querySelectorAll('.view-section').forEach((s) => s.classList.toggle('active', s.id === 'view-todo'));
    }
    renderTodos();
  };

  if (navTodo) {
    navTodo.addEventListener('click', renderTodos);
  }
})();
