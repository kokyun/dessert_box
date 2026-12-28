// ==================== 중앙 AI 클라이언트 & 업데이트 게시판 ====================
window.callCentralAI = async function (action, payload = {}) {
  const res = await fetch('/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `AI 요청 실패 (${res.status})`);
  }
  return data;
};

function aEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

// ==================== 1. AI 레이드 파티 자동 생성 챗 (관리자 전용) ====================
const aiPartyForm = document.getElementById('ai-party-form');
const aiPartyInput = document.getElementById('ai-party-input');
const aiPartyBtn = document.getElementById('ai-party-btn');
const aiPartyStatus = document.getElementById('ai-party-status');
const aiPartyResult = document.getElementById('ai-party-result');

const aiPartyAllBtn = document.getElementById('ai-party-all-btn');

async function renderAiPartyResponse(data) {
  aiPartyStatus.textContent = `완료 (${data.model || 'gemini'})`;
  const replyEl = aEl('p', 'ai-reply', data.reply || '응답을 받았습니다.');
  replyEl.style.whiteSpace = 'pre-line';
  aiPartyResult.appendChild(replyEl);

  const list = Array.isArray(data.partiesToCreate) ? data.partiesToCreate : [];
  if (Array.isArray(data.logs) && data.logs.length) {
    const details = document.createElement('details');
    details.style.margin = '8px 0';
    details.open = list.length === 0;
    const sum = aEl('summary', '', `자동 편성 진단 로그 (${data.logs.length}줄)`);
    sum.style.cursor = 'pointer';
    sum.style.fontWeight = '700';
    sum.style.fontSize = '12.5px';
    sum.style.color = '#f5c56b';
    details.appendChild(sum);
    const pre = aEl('pre', '', data.logs.join('\n'));
    pre.style.margin = '6px 0 0';
    pre.style.padding = '10px 12px';
    pre.style.borderRadius = '8px';
    pre.style.background = 'rgba(0,0,0,0.35)';
    pre.style.border = '1px solid rgba(255,255,255,0.1)';
    pre.style.fontSize = '12px';
    pre.style.lineHeight = '1.5';
    pre.style.whiteSpace = 'pre-wrap';
    pre.style.overflowX = 'auto';
    details.appendChild(pre);
    aiPartyResult.appendChild(details);
  }
  if (list.length) {
    for (const p of list) {
      const box = aEl('div', 'ai-preview-party');
      const cutInfo = p.ilvl_cut ? ` · 컷 Lv.${p.ilvl_cut}/전투력 ${p.cp_cut}` : '';
      box.appendChild(
        aEl('strong', '', `[${p.difficulty}] ${p.raid_name} · ${p.title || '1공대'} (${(p.slots || []).length}/${p.max_size || 8}명${cutInfo})`)
      );
      const slotsWrap = aEl('div', 'ai-preview-slots');
      for (const s of p.slots || []) {
        slotsWrap.appendChild(
          aEl(
            'span',
            `badge ${s.role === '서포터' ? 'green' : ''}`,
            `${s.team_no || 1}P · ${s.role === '서포터' ? '서폿' : '딜'} · ${s.member_nickname ? `${s.member_nickname}/` : ''}${s.character_name} (${s.character_class_name} ${s.item_avg_level || ''}${s.combat_power ? ` / 전투력 ${s.combat_power}` : ''})`
          )
        );
      }
      box.appendChild(slotsWrap);
      aiPartyResult.appendChild(box);
    }

    const applyBtn = aEl('button', 'btn-primary', `✓ 이대로 ${list.length}개 파티 바로 생성`);
    applyBtn.type = 'button';
    applyBtn.addEventListener('click', async () => {
      applyBtn.disabled = true;
      for (const p of list) {
        await createPartyWithSlots(
          {
            raid_name: p.raid_name,
            difficulty: p.difficulty || '하드',
            title: p.title || '1공대',
            max_size: Number(p.max_size) || (p.raid_name?.includes('벨가르딘') ? 8 : 4),
            scheduled_at: p.scheduled_at || '',
            note: p.note || 'AI 자동 생성',
          },
          p.slots || []
        );
      }
      aiPartyStatus.textContent = `${list.length}개 파티를 생성했습니다!`;
      aiPartyResult.hidden = true;
      aiPartyInput.value = '';
    });
    aiPartyResult.appendChild(applyBtn);
  }

  aiPartyResult.hidden = false;
}

if (aiPartyAllBtn) {
  aiPartyAllBtn.addEventListener('click', async () => {
    aiPartyAllBtn.disabled = true;
    aiPartyStatus.textContent = '기존 파티와 겹치지 않게 가능한 모든 풀파티를 계산 중...';
    aiPartyResult.hidden = true;
    aiPartyResult.innerHTML = '';
    try {
      const data = await window.callCentralAI('party_auto_all', {
        weekKey: typeof getClientWeekKey === 'function' ? getClientWeekKey() : undefined,
      });
      await renderAiPartyResponse(data);
    } catch (err) {
      aiPartyStatus.textContent = `오류: ${err.message}`;
    } finally {
      aiPartyAllBtn.disabled = false;
    }
  });
}

if (aiPartyForm) {
  aiPartyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = aiPartyInput.value.trim();
    if (!message) return;

    aiPartyBtn.disabled = true;
    aiPartyStatus.textContent = 'AI가 원정대/주간 제한을 계산해 파티를 짜는 중...';
    aiPartyResult.hidden = true;
    aiPartyResult.innerHTML = '';

    try {
      const data = await window.callCentralAI('party_chat', {
        message,
        weekKey: typeof getClientWeekKey === 'function' ? getClientWeekKey() : undefined,
      });
      await renderAiPartyResponse(data);
    } catch (err) {
      aiPartyStatus.textContent = `오류: ${err.message}`;
    } finally {
      aiPartyBtn.disabled = false;
    }
  });
}

// ==================== 2. 수요일 업데이트 내용 게시판 ====================
const updatesBoard = document.getElementById('updates-board');
const updateStatus = document.getElementById('update-status');
const genUpdateBtn = document.getElementById('btn-generate-update');

function verdictBadgeClass(verdict) {
  if (verdict === '버프') return 'green';
  if (verdict === '너프') return 'warn';
  if (verdict === '조정') return 'gold';
  return '';
}

async function loadUpdatePosts() {
  if (!updatesBoard) return;
  try {
    const res = await fetch('/api/updates');
    if (!res.ok) {
      updatesBoard.innerHTML = '';
      updatesBoard.appendChild(aEl('div', 'empty-state', '게시판 데이터를 불러오지 못했습니다.'));
      return;
    }
    const { posts } = await res.json();
    renderUpdatePosts(posts || []);
  } catch (err) {
    updatesBoard.innerHTML = '';
    updatesBoard.appendChild(aEl('div', 'empty-state', `불러오기 오류: ${err.message}`));
  }
}

function renderUpdatePosts(posts) {
  updatesBoard.innerHTML = '';
  if (!posts.length) {
    const empty = aEl('div', 'empty-state');
    empty.appendChild(aEl('strong', '', '아직 등록된 업데이트 요약 게시글이 없습니다.'));
    empty.appendChild(document.createTextNode('관리자 로그인 후 우측 상단 "✨ 최신 업데이트 AI 분석" 버튼으로 생성할 수 있습니다.'));
    updatesBoard.appendChild(empty);
    return;
  }

  const isAdmin = Boolean(window.authState?.isAdmin);

  for (const post of posts) {
    const rawS = post.summary || {};
    const s = Array.isArray(rawS)
      ? (rawS[0] || {})
      : (rawS[0] && typeof rawS[0] === 'object' && !rawS.memberNotices && !rawS.classUpdates
          ? { ...rawS[0], invenUrls: rawS.invenUrls, model: rawS.model }
          : rawS);
    const card = aEl('article', 'update-post');

    const head = aEl('div', 'update-post-head');
    const left = aEl('div');
    const meta = aEl('div', 'update-meta');
    meta.appendChild(document.createTextNode(`${post.notice_title} · ${String(post.notice_date || post.created_at || '').slice(0, 10)} `));
    if (post.notice_url) {
      const link = aEl('a', '', '[공식 공지 보기]');
      link.href = post.notice_url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      meta.appendChild(link);
    }
    left.appendChild(meta);
    left.appendChild(aEl('h3', 'update-headline', s.headline || post.summary_headline || post.notice_title));
    head.appendChild(left);

    if (isAdmin) {
      const delBtn = aEl('button', 'mini-btn danger', '삭제');
      delBtn.addEventListener('click', async () => {
        if (!confirm('이 요약 게시글을 삭제할까요?')) return;
        await fetch(`/api/updates/${post.id}`, { method: 'DELETE', credentials: 'same-origin' });
        await loadUpdatePosts();
      });
      head.appendChild(delBtn);
    }
    card.appendChild(head);

    if (s.balanceSummary) {
      card.appendChild(aEl('div', 'update-balance-box', `밸런스 총평: ${s.balanceSummary}`));
    }

    if (Array.isArray(s.overallHighlights) && s.overallHighlights.length) {
      const ul = aEl('ul', 'update-highlights');
      for (const h of s.overallHighlights) ul.appendChild(aEl('li', '', h));
      card.appendChild(ul);
    }

    if (Array.isArray(s.memberNotices) && s.memberNotices.length) {
      const myNick = String(window.authState?.user?.member_nickname || '').trim().toLowerCase();
      const hasMyNotice = Boolean(
        myNick && s.memberNotices.some((x) => String(x.nickname || '').trim().toLowerCase() === myNick)
      );
      const sortedNotices = hasMyNotice
        ? [...s.memberNotices].sort((a, b) => {
            const aMine = String(a.nickname || '').trim().toLowerCase() === myNick ? 0 : 1;
            const bMine = String(b.nickname || '').trim().toLowerCase() === myNick ? 0 : 1;
            return aMine - bMine;
          })
        : s.memberNotices;
      let onlyMine = hasMyNotice;

      const noticeWrap = aEl('div', 'member-notices-wrap');
      const renderMemberNotices = () => {
        noticeWrap.innerHTML = '';
        if (hasMyNotice) {
          const toggleRow = aEl('div', 'filter-pills');
          toggleRow.style.marginBottom = '8px';
          const mineBtn = aEl('button', `pill ${onlyMine ? 'active' : ''}`, `내 원정대 (${window.authState.user.member_nickname})`);
          mineBtn.type = 'button';
          mineBtn.addEventListener('click', () => {
            onlyMine = true;
            renderMemberNotices();
          });
          const allBtn = aEl('button', `pill ${!onlyMine ? 'active' : ''}`, `전체 회원 (${sortedNotices.length})`);
          allBtn.type = 'button';
          allBtn.addEventListener('click', () => {
            onlyMine = false;
            renderMemberNotices();
          });
          toggleRow.append(mineBtn, allBtn);
          noticeWrap.appendChild(toggleRow);
        }

        const listToShow = onlyMine
          ? sortedNotices.filter((x) => String(x.nickname || '').trim().toLowerCase() === myNick)
          : sortedNotices;

        for (const mn of listToShow) {
          const section = aEl('div', 'member-notice-section');
          const mHead = aEl('div', 'member-notice-head');
          if (typeof makeRosterTag === 'function') {
            mHead.appendChild(makeRosterTag(mn.nickname || '-'));
          } else {
            mHead.appendChild(aEl('span', 'badge gold', mn.nickname || '-'));
          }
          if (mn.summary) {
            mHead.appendChild(aEl('span', 'member-notice-summary', mn.summary));
          }
          section.appendChild(mHead);

          const grid = aEl('div', 'update-class-grid');
          for (const cu of mn.characters || []) {
            const box = aEl('div', `class-update-card verdict-${cu.verdict || ''}`);
            const ch = aEl('div', 'class-update-head');
            ch.appendChild(aEl('strong', '', `${cu.characterName || ''} · ${cu.className || '-'}`));
            ch.appendChild(aEl('span', `badge ${verdictBadgeClass(cu.verdict)}`, cu.verdict || '변경'));
            box.appendChild(ch);
            if (cu.oneLiner) box.appendChild(aEl('div', 'class-oneliner', cu.oneLiner));
            if (Array.isArray(cu.details) && cu.details.length) {
              const dul = aEl('ul', 'class-details');
              for (const d of cu.details) dul.appendChild(aEl('li', '', d));
              box.appendChild(dul);
            }
            const invenUrl = s.invenUrls?.[cu.className];
            if (cu.invenTip || invenUrl) {
              const tipBox = aEl('div', 'inven-tip-line');
              tipBox.appendChild(aEl('span', 'inven-tip-label', '인벤 3추'));
              if (cu.invenTip) tipBox.appendChild(document.createTextNode(` ${cu.invenTip} `));
              if (invenUrl) {
                const link = aEl('a', 'inven-tip-link', '바로가기↗');
                link.href = invenUrl;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                tipBox.appendChild(link);
              }
              box.appendChild(tipBox);
            }
            grid.appendChild(box);
          }
          section.appendChild(grid);
          noticeWrap.appendChild(section);
        }
      };
      renderMemberNotices();
      card.appendChild(noticeWrap);
    } else if (Array.isArray(s.classUpdates) && s.classUpdates.length) {
      const grid = aEl('div', 'update-class-grid');
      for (const cu of s.classUpdates) {
        const box = aEl('div', `class-update-card verdict-${cu.verdict || ''}`);
        const ch = aEl('div', 'class-update-head');
        ch.appendChild(aEl('strong', '', cu.className || '-'));
        ch.appendChild(aEl('span', `badge ${verdictBadgeClass(cu.verdict)}`, cu.verdict || '변경'));
        box.appendChild(ch);
        if (cu.oneLiner) box.appendChild(aEl('div', 'class-oneliner', cu.oneLiner));
        if (Array.isArray(cu.details) && cu.details.length) {
          const dul = aEl('ul', 'class-details');
          for (const d of cu.details) dul.appendChild(aEl('li', '', d));
          box.appendChild(dul);
        }
        grid.appendChild(box);
      }
      card.appendChild(grid);
    }

    updatesBoard.appendChild(card);
  }
}

if (genUpdateBtn) {
  genUpdateBtn.addEventListener('click', async () => {
    genUpdateBtn.disabled = true;
    updateStatus.textContent = '공식 수요일 업데이트 공지를 읽고 우리 파티 직업 기준으로 AI 분석 중... (10~20초 소요)';
    try {
      await window.callCentralAI('update_summary');
      updateStatus.textContent = 'AI 분석 게시글을 등록했습니다!';
      await loadUpdatePosts();
    } catch (err) {
      updateStatus.textContent = `분석 오류: ${err.message}`;
    } finally {
      genUpdateBtn.disabled = false;
    }
  });
}

// 관리자 로그인/로그아웃 시 업데이트 게시판 삭제 버튼도 즉시 갱신
const prevOnAuthChanged = window.onAuthChanged;
window.onAuthChanged = function (isAdmin) {
  if (typeof prevOnAuthChanged === 'function') prevOnAuthChanged(isAdmin);
  loadUpdatePosts();
};

loadUpdatePosts();
