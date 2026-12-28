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
