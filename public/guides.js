// ==================== 놀이터 > 공략 유튜브 (요약 게시판 + 상세 영상/AI 분석) ====================
(function () {
  const navGuides = document.getElementById('nav-guides');
  const guidesStatus = document.getElementById('guides-status');
  const guidesSyncBtn = document.getElementById('guides-sync-btn');
  const guidesContent = document.getElementById('guides-content');
  let cachedGuides = [];

  function gEl(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function formatViews(n) {
    const v = Number(n || 0);
    if (v >= 10000) return `조회수 ${(v / 10000).toFixed(1)}만회`;
    return `조회수 ${v.toLocaleString('ko-KR')}회`;
  }

  function renderList(guides) {
    if (!guidesContent) return;
    guidesContent.innerHTML = '';
    if (!guides.length) {
      const empty = gEl('div', 'card empty-state', '수집된 조회수 5,000+ 공략 영상이 아직 없습니다.');
      guidesContent.appendChild(empty);
      return;
    }

    const grid = gEl('div', 'guides-grid');
    for (const g of guides) {
      const card = gEl('article', 'card guide-card');
      card.setAttribute('role', 'button');
      card.tabIndex = 0;

      const thumbWrap = gEl('div', 'guide-thumb-wrap');
      if (g.thumbnail_url) {
        const img = document.createElement('img');
        img.src = g.thumbnail_url;
        img.alt = g.title;
        img.loading = 'lazy';
        thumbWrap.appendChild(img);
      }
      thumbWrap.appendChild(gEl('span', 'guide-view-badge', formatViews(g.view_count)));
      card.appendChild(thumbWrap);

      const body = gEl('div', 'guide-card-body');
      body.appendChild(gEl('h4', 'guide-card-title', g.summary_headline || g.title));
      const meta = gEl('div', 'guide-card-meta');
      meta.textContent = [g.channel_name, g.published_text].filter(Boolean).join(' · ');
      body.appendChild(meta);

      const oneLiner = g.summary?.oneLiner || g.description_snippet || '';
      if (oneLiner) body.appendChild(gEl('p', 'guide-card-summary', oneLiner));

      const footer = gEl('div', 'guide-card-footer');
      const hasAi = Array.isArray(g.summary?.keyPoints) && g.summary.keyPoints.length > 0;
      footer.appendChild(gEl('span', `badge ${hasAi ? 'green' : ''}`, hasAi ? 'AI 분석 완료' : '상세 보기'));
      body.appendChild(footer);
      card.appendChild(body);

      const openDetail = () => renderDetail(g);
      card.addEventListener('click', openDetail);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openDetail();
        }
      });
      grid.appendChild(card);
    }
    guidesContent.appendChild(grid);
  }

  function renderDetail(guide) {
    if (!guidesContent || !guide) return;
    guidesContent.innerHTML = '';

    const backBar = gEl('div', 'guide-detail-topbar');
    const backBtn = gEl('button', 'btn-secondary', '← 목록으로');
    backBtn.type = 'button';
    backBtn.addEventListener('click', () => renderList(cachedGuides));
    backBar.appendChild(backBtn);

    const ytLink = gEl('a', 'btn-secondary', '유튜브에서 보기 ↗');
    ytLink.href = guide.video_url || `https://www.youtube.com/watch?v=${guide.video_id}`;
    ytLink.target = '_blank';
    ytLink.rel = 'noopener noreferrer';
    backBar.appendChild(ytLink);
    guidesContent.appendChild(backBar);

    // 영상 임베드 카드
    const videoCard = gEl('section', 'card guide-video-card');
    const frameWrap = gEl('div', 'guide-iframe-wrap');
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(guide.video_id)}`;
    iframe.title = guide.title;
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    iframe.allowFullscreen = true;
    frameWrap.appendChild(iframe);
    videoCard.appendChild(frameWrap);

    const vInfo = gEl('div', 'guide-video-info');
    vInfo.appendChild(gEl('h3', 'guide-detail-title', guide.title));
    vInfo.appendChild(
      gEl(
        'div',
        'guide-card-meta',
        [guide.channel_name, formatViews(guide.view_count), guide.published_text].filter(Boolean).join(' · ')
      )
    );
    videoCard.appendChild(vInfo);
    guidesContent.appendChild(videoCard);

    // AI 영상 분석 정리 카드
    const aiCard = gEl('section', 'card todo-theme-weekly');
    const aiHead = gEl('div', 'card-title');
    aiHead.appendChild(gEl('span', '', '✨ AI 영상 분석 정리'));
    const reBtn = gEl('button', 'btn-primary', 'AI 분석 갱신');
    reBtn.type = 'button';
    reBtn.style.padding = '5px 10px';
    reBtn.style.fontSize = '12px';
    reBtn.addEventListener('click', async () => {
      reBtn.disabled = true;
      reBtn.textContent = '분석 중...';
      try {
        const res = await fetch('/api/guides', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ action: 'analyze', id: guide.id }),
        });
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || 'AI 분석 실패');
          return;
        }
        const idx = cachedGuides.findIndex((x) => x.id === guide.id);
        if (idx !== -1) cachedGuides[idx] = data.guide;
        renderDetail(data.guide);
      } finally {
        reBtn.disabled = false;
        reBtn.textContent = 'AI 분석 갱신';
      }
    });
    aiHead.appendChild(reBtn);
    aiCard.appendChild(aiHead);

    const s = guide.summary || {};
    const badgeRow = gEl('div', 'filter-pills');
    badgeRow.style.marginBottom = '8px';
    badgeRow.appendChild(
      gEl(
        'span',
        `badge ${s.transcriptUsed ? 'green' : 'gold'}`,
        s.transcriptUsed ? '자막 전문 기반 심층 분석' : '전체 설명란 기반 분석'
      )
    );
    if (s.model) badgeRow.appendChild(gEl('span', 'badge', s.model));
    aiCard.appendChild(badgeRow);

    if (s.headline) aiCard.appendChild(gEl('div', 'guide-ai-headline', s.headline));
    if (s.oneLiner) aiCard.appendChild(gEl('p', 'guide-ai-oneliner', s.oneLiner));

    if (s.overview) {
      aiCard.appendChild(gEl('div', 'guide-ai-sub', '전반적 이해 및 핵심 결론'));
      aiCard.appendChild(gEl('p', 'guide-ai-overview', s.overview));
    }

    if (Array.isArray(s.sections) && s.sections.length) {
      aiCard.appendChild(gEl('div', 'guide-ai-sub', '구간 · 주제별 상세 분석'));
      const secWrap = gEl('div', 'guide-ai-sections');
      for (const sec of s.sections) {
        const box = gEl('div', 'guide-ai-section-box');
        if (sec.title) box.appendChild(gEl('div', 'guide-ai-section-title', sec.title));
        if (sec.summary) box.appendChild(gEl('p', 'guide-ai-section-summary', sec.summary));
        if (Array.isArray(sec.bullets) && sec.bullets.length) {
          const bul = gEl('ul', 'guide-ai-list');
          for (const b of sec.bullets) bul.appendChild(gEl('li', '', b));
          box.appendChild(bul);
        }
        secWrap.appendChild(box);
      }
      aiCard.appendChild(secWrap);
    }

    if (Array.isArray(s.keyPoints) && s.keyPoints.length) {
      aiCard.appendChild(gEl('div', 'guide-ai-sub', '핵심 정리'));
      const ul = gEl('ul', 'guide-ai-list');
      for (const pt of s.keyPoints) ul.appendChild(gEl('li', '', pt));
      aiCard.appendChild(ul);
    }
    if (Array.isArray(s.tips) && s.tips.length) {
      aiCard.appendChild(gEl('div', 'guide-ai-sub', '실전 팁 · 주의사항'));
      const ul = gEl('ul', 'guide-ai-list');
      for (const tip of s.tips) ul.appendChild(gEl('li', '', tip));
      aiCard.appendChild(ul);
    }
    if (!s.overview && !s.sections?.length && !s.keyPoints?.length && !s.tips?.length) {
      aiCard.appendChild(
        gEl('p', 'message', '아직 상세 AI 정리가 없습니다. 우측 상단 "AI 분석 갱신" 버튼을 눌러 자막·설명란 기반 상세 분석을 생성하세요.')
      );
    }
    guidesContent.appendChild(aiCard);
  }

  async function loadGuides() {
    if (!guidesContent) return;
    if (guidesStatus) guidesStatus.textContent = '공략 유튜브 목록 불러오는 중...';
    if (guidesSyncBtn) guidesSyncBtn.hidden = !window.authState?.isAdmin;
    try {
      const res = await fetch('/api/guides');
      const data = await res.json();
      if (!res.ok) {
        if (guidesStatus) guidesStatus.textContent = data.error || '조회 실패';
        return;
      }
      cachedGuides = Array.isArray(data.guides) ? data.guides : [];
      if (guidesStatus) {
        guidesStatus.textContent = `매일 아침 04:00 KST 기준 자동 수집 · 조회수 5,000+ 최신 로아 공략 (${cachedGuides.length}개 · 기준일 ${data.dayKey || '-'})`;
      }
      renderList(cachedGuides);
    } catch (err) {
      if (guidesStatus) guidesStatus.textContent = `조회 오류: ${err.message}`;
    }
  }

  if (guidesSyncBtn) {
    guidesSyncBtn.addEventListener('click', async () => {
      guidesSyncBtn.disabled = true;
      const orig = guidesSyncBtn.textContent;
      guidesSyncBtn.textContent = '수집 · AI 요약 중...';
      try {
        const res = await fetch('/api/guides', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ action: 'sync' }),
        });
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || '수집 실패');
          return;
        }
        cachedGuides = Array.isArray(data.guides) ? data.guides : [];
        if (guidesStatus) {
          guidesStatus.textContent = `수집 완료: 신규 ${data.syncResult?.added || 0}개 추가 (총 ${cachedGuides.length}개)`;
        }
        renderList(cachedGuides);
      } finally {
        guidesSyncBtn.disabled = false;
        guidesSyncBtn.textContent = orig;
      }
    });
  }

  window.loadGuidesView = loadGuides;
  if (navGuides) navGuides.addEventListener('click', loadGuides);
})();

// ==================== 놀이터 > 공략 검색 (유튜브 + 인벤 커뮤니티 + AI 요약) ====================
(function () {
  const form = document.getElementById('guide-search-form');
  const input = document.getElementById('guide-search-input');
  const btn = document.getElementById('guide-search-btn');
  const statusEl = document.getElementById('guide-search-status');
  const resultsEl = document.getElementById('guide-search-results');
  const historyEl = document.getElementById('guide-search-history');
  const HISTORY_KEY = 'laorskt_guide_search_history';
  const HISTORY_MAX = 10;

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x.trim()) : [];
    } catch {
      return [];
    }
  }

  function saveHistory(list) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_MAX)));
    } catch {}
  }

  function addHistory(query) {
    const q = String(query || '').trim();
    if (!q) return;
    const next = [q, ...loadHistory().filter((item) => item !== q)].slice(0, HISTORY_MAX);
    saveHistory(next);
    renderHistory();
  }

  function removeHistory(query) {
    const next = loadHistory().filter((item) => item !== query);
    saveHistory(next);
    renderHistory();
  }

  function clearHistory() {
    saveHistory([]);
    renderHistory();
  }

  const shellEl = document.getElementById('guide-search-shell');

  function makeClockSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.classList.add('guide-history-svg');
    const p1 = document.createElementNS(ns, 'path');
    p1.setAttribute('d', 'M3 12a9 9 0 1 0 3-6.7L3 8');
    const p2 = document.createElementNS(ns, 'path');
    p2.setAttribute('d', 'M3 3v5h5');
    const p3 = document.createElementNS(ns, 'path');
    p3.setAttribute('d', 'M12 7v5l3 2');
    svg.append(p1, p2, p3);
    return svg;
  }

  function openHistory() {
    if (!historyEl) return;
    const items = loadHistory();
    if (!items.length) {
      closeHistory();
      return;
    }
    renderHistory();
    historyEl.hidden = false;
    shellEl?.classList.add('history-open');
  }

  function closeHistory() {
    if (!historyEl) return;
    historyEl.hidden = true;
    shellEl?.classList.remove('history-open');
  }

  function renderHistory() {
    if (!historyEl) return;
    const items = loadHistory();
    historyEl.innerHTML = '';
    if (!items.length) {
      closeHistory();
      return;
    }

    const list = sEl('div', 'guide-history-list');
    for (const q of items) {
      const row = sEl('div', 'guide-history-row');
      const qBtn = sEl('button', 'guide-history-q');
      qBtn.type = 'button';
      qBtn.title = `'${q}' 다시 검색`;
      qBtn.append(makeClockSvg(), sEl('span', 'guide-history-text', q));
      qBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        closeHistory();
        runSearch(q);
      });

      const rmBtn = sEl('button', 'guide-history-rm', '×');
      rmBtn.type = 'button';
      rmBtn.title = '검색 기록 삭제';
      rmBtn.setAttribute('aria-label', `${q} 삭제`);
      rmBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        removeHistory(q);
      });

      row.append(qBtn, rmBtn);
      list.appendChild(row);
    }

    const foot = sEl('div', 'guide-history-foot');
    const clearBtn = sEl('button', 'guide-history-clear', '전체 삭제');
    clearBtn.type = 'button';
    clearBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      clearHistory();
    });
    foot.appendChild(clearBtn);

    historyEl.append(list, foot);
  }

  if (input) {
    input.addEventListener('focus', openHistory);
    input.addEventListener('click', openHistory);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeHistory();
    });
  }
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('.guide-search-shell')) closeHistory();
  });

  function sEl(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  async function runSearch(query) {
    const q = String(query || '').trim();
    if (!q || !resultsEl) return;
    if (input) input.value = q;
    closeHistory();
    addHistory(q);
    resultsEl.innerHTML = '';
    const origBtnText = btn ? btn.textContent : '';
    if (btn) {
      btn.disabled = true;
      btn.textContent = '검색 중...';
    }
    if (statusEl) statusEl.textContent = `'${q}' 검색 중입니다...`;

    const loadCard = sEl('section', 'card guide-loading-card');
    const loadTop = sEl('div', 'guide-loading-head');
    loadTop.appendChild(sEl('span', 'guide-spinner'));
    const loadTitle = sEl('strong', 'guide-loading-title', `'${q}' 검색 중입니다...`);
    loadTop.appendChild(loadTitle);
    const loadSub = sEl('div', 'muted guide-loading-sub', '유튜브 영상 · 자막 찾는 중... (0초)');
    const skel = sEl('div', 'guide-loading-bars');
    skel.append(sEl('span', 'guide-skel-bar w90'), sEl('span', 'guide-skel-bar w75'), sEl('span', 'guide-skel-bar w55'));
    loadCard.append(loadTop, loadSub, skel);
    resultsEl.appendChild(loadCard);

    const startAt = Date.now();
    const phases = [
      '유튜브 영상 · 자막 찾는 중...',
      '인벤 커뮤니티 본문 읽는 중...',
      '구글 검색 결과 수집 중...',
      'AI가 핵심 공략 정리하는 중...',
    ];
    const timerId = setInterval(() => {
      const sec = Math.floor((Date.now() - startAt) / 1000);
      const phase = phases[Math.min(phases.length - 1, Math.floor(sec / 3))];
      loadSub.textContent = `${phase} (${sec}초)`;
    }, 500);

    try {
      const res = await fetch('/api/guide-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      clearInterval(timerId);
      resultsEl.innerHTML = '';
      if (!res.ok) {
        if (statusEl) statusEl.textContent = data.error || '검색 실패';
        return;
      }

      const yt = Array.isArray(data.youtubeVideos) ? data.youtubeVideos : [];
      const cm = Array.isArray(data.communityPosts) ? data.communityPosts : [];
      const gg = Array.isArray(data.googleResults) ? data.googleResults : [];
      const analyzed = data.analyzed || {};
      if (statusEl) {
        const extra = [];
        if (analyzed.youtube) extra.push(`유튜브 본문/자막 ${analyzed.youtube}개`);
        if (analyzed.inven) extra.push(`인벤 본문 ${analyzed.inven}개`);
        if (data.dateRange?.label) extra.push(`기간: ${data.dateRange.label}`);
        statusEl.textContent = `'${data.keyword}' 검색 완료 · 유튜브 ${yt.length}개 · 인벤 ${cm.length}개 · 구글 ${gg.length}개${
          extra.length ? ` (${extra.join(', ')})` : ''
        }`;
      }

      // 1) AI 통합 공략 요약 카드
      const ai = data.aiSummary || {};
      const aiCard = sEl('section', 'card todo-theme-weekly');
      const aiHead = sEl('div', 'card-title');
      aiHead.appendChild(sEl('span', '', '✨ AI 상세 공략 정리'));
      if (data.model) aiHead.appendChild(sEl('span', 'badge gold', data.model));
      aiCard.appendChild(aiHead);
      if (ai.headline) aiCard.appendChild(sEl('div', 'guide-ai-headline', ai.headline));
      if (ai.overview) aiCard.appendChild(sEl('p', 'guide-ai-overview', ai.overview));

      if (Array.isArray(ai.highlights) && ai.highlights.length) {
        for (const h of ai.highlights) {
          if (!h?.content) continue;
          const hBox = sEl('div', 'guide-ai-highlight-box');
          if (h.title) hBox.appendChild(sEl('div', 'guide-ai-highlight-title', h.title));
          const pre = sEl('pre', 'guide-ai-highlight-body', h.content);
          hBox.appendChild(pre);
          aiCard.appendChild(hBox);
        }
      }

      if (Array.isArray(ai.steps) && ai.steps.length) {
        aiCard.appendChild(sEl('div', 'guide-ai-sub', '상세 공략 · 사이클 · 기믹 포인트'));
        const sWrap = sEl('div', 'guide-ai-sections');
        for (const st of ai.steps) {
          const box = sEl('div', 'guide-ai-section-box');
          const tRow = sEl('div', 'guide-ai-section-head');
          if (st.title) tRow.appendChild(sEl('div', 'guide-ai-section-title', st.title));
          if (st.source) tRow.appendChild(sEl('span', 'guide-ai-section-source', st.source));
          box.appendChild(tRow);
          if (st.detail) box.appendChild(sEl('p', 'guide-ai-section-summary', st.detail));
          sWrap.appendChild(box);
        }
        aiCard.appendChild(sWrap);
      }
      if (Array.isArray(ai.tips) && ai.tips.length) {
        aiCard.appendChild(sEl('div', 'guide-ai-sub', '실전 팁 · 주의사항'));
        const ul = sEl('ul', 'guide-ai-list');
        for (const tip of ai.tips) ul.appendChild(sEl('li', '', tip));
        aiCard.appendChild(ul);
      }
      if (ai.naturalAnswer) {
        const naBox = sEl('div', 'guide-ai-natural-box');
        naBox.appendChild(sEl('div', 'guide-ai-natural-title', '💬 AI 자연스러운 상세 답변'));
        naBox.appendChild(sEl('div', 'guide-ai-natural-body', ai.naturalAnswer));
        aiCard.appendChild(naBox);
      }
      resultsEl.appendChild(aiCard);

      // 2) 유튜브 관련 영상
      const ytCard = sEl('section', 'card todo-theme-daily');
      const ytHead = sEl('div', 'card-title');
      ytHead.appendChild(sEl('span', '', `관련 유튜브 영상 (${yt.length}개)`));
      ytCard.appendChild(ytHead);
      if (!yt.length) {
        ytCard.appendChild(sEl('div', 'empty-state', '검색된 유튜브 영상이 없습니다.'));
      } else {
        const grid = sEl('div', 'guides-grid');
        for (const v of yt) {
          const a = sEl('a', 'card guide-card');
          a.href = v.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.style.textDecoration = 'none';
          a.style.color = 'inherit';

          const thumb = sEl('div', 'guide-thumb-wrap');
          if (v.thumbnail_url) {
            const img = document.createElement('img');
            img.src = v.thumbnail_url;
            img.alt = v.title;
            img.loading = 'lazy';
            thumb.appendChild(img);
          }
          if (v.view_text) thumb.appendChild(sEl('span', 'guide-view-badge', v.view_text));
          a.appendChild(thumb);

          const body = sEl('div', 'guide-card-body');
          body.appendChild(sEl('h4', 'guide-card-title', v.title));
          const metaParts = [v.channel_name, v.published_text].filter(Boolean);
          if (v.has_transcript) metaParts.push('자막 분석됨');
          else if (v.has_context) metaParts.push('설명란 분석됨');
          body.appendChild(sEl('div', 'guide-card-meta', metaParts.join(' · ')));
          if (v.snippet) body.appendChild(sEl('p', 'guide-card-summary', v.snippet));
          a.appendChild(body);
          grid.appendChild(a);
        }
        ytCard.appendChild(grid);
      }
      resultsEl.appendChild(ytCard);

      // 3) 커뮤니티 글 (인벤)
      const cmCard = sEl('section', 'card todo-theme-char');
      const cmHead = sEl('div', 'card-title');
      cmHead.appendChild(sEl('span', '', `관련 커뮤니티 글 (${cm.length}개)`));
      cmCard.appendChild(cmHead);
      if (!cm.length) {
        cmCard.appendChild(sEl('div', 'empty-state', '검색된 커뮤니티 글이 없습니다.'));
      } else {
        const list = sEl('div', 'todo-roster-list');
        for (const p of cm) {
          const a = sEl('a', 'todo-check-item guide-community-row');
          a.href = p.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.style.textDecoration = 'none';
          a.style.color = 'inherit';
          a.appendChild(sEl('span', 'badge gold', p.source || '인벤'));
          const textWrap = sEl('div', 'guide-community-text');
          textWrap.appendChild(sEl('span', 'todo-item-label', p.title));
          if (p.snippet) textWrap.appendChild(sEl('span', 'guide-community-snippet', p.snippet));
          a.appendChild(textWrap);
          a.appendChild(sEl('span', 'todo-tag', '보기 ↗'));
          list.appendChild(a);
        }
        cmCard.appendChild(list);
      }
      resultsEl.appendChild(cmCard);

      // 4) 구글 검색 결과 (유튜브·인벤 이후)
      if (gg.length) {
        const gCard = sEl('section', 'card');
        const gHead = sEl('div', 'card-title');
        gHead.appendChild(sEl('span', '', `구글 검색 결과 (${gg.length}개)${data.dateRange?.label ? ` · ${data.dateRange.label}` : ''}`));
        gCard.appendChild(gHead);
        const list = sEl('div', 'todo-roster-list');
        for (const g of gg) {
          const a = sEl('a', 'todo-check-item guide-community-row');
          a.href = g.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.style.textDecoration = 'none';
          a.style.color = 'inherit';
          a.appendChild(sEl('span', 'badge', g.source || 'Google'));
          const textWrap = sEl('div', 'guide-community-text');
          textWrap.appendChild(sEl('span', 'todo-item-label', g.title));
          const sub = [g.published_text, g.snippet].filter(Boolean).join(' · ');
          if (sub) textWrap.appendChild(sEl('span', 'guide-community-snippet', sub));
          a.appendChild(textWrap);
          a.appendChild(sEl('span', 'todo-tag', '보기 ↗'));
          list.appendChild(a);
        }
        gCard.appendChild(list);
        resultsEl.appendChild(gCard);
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = `검색 오류: ${err.message}`;
    } finally {
      clearInterval(timerId);
      if (btn) {
        btn.disabled = false;
        btn.textContent = origBtnText || '검색';
      }
    }
  }

  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      runSearch(input?.value || '');
    });
  }
  document.querySelectorAll('.guide-quick-q').forEach((qBtn) => {
    qBtn.addEventListener('click', () => runSearch(qBtn.dataset.q || ''));
  });
})();
