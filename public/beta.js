// ==================== 관리자 전용 베타 메뉴: 원정대(베타) & 레이드(베타) ====================
(function () {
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

  function makeClassBadge(className, size = 18) {
    const wrap = bEl('span', 'beta-class-wrap');
    const slug = CLASS_EMBLEMS[className];
    if (slug) {
      const img = document.createElement('img');
      img.src = `${EMBLEM_BASE}${slug}.png`;
      img.alt = className || '';
      img.className = 'beta-class-emblem';
      img.style.width = `${size}px`;
      img.style.height = `${size}px`;
      wrap.appendChild(img);
    } else if (className) {
      const fallback = bEl('span', 'beta-class-fallback', String(className).trim().slice(0, 1));
      fallback.style.width = `${size}px`;
      fallback.style.height = `${size}px`;
      fallback.style.fontSize = `${Math.max(10, Math.round(size * 0.58))}px`;
      fallback.setAttribute('aria-hidden', 'true');
      wrap.appendChild(fallback);
    }
    wrap.appendChild(document.createTextNode(className || '-'));
    return wrap;
  }

  function bEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function hasValue(v) {
    if (v === null || v === undefined) return false;
    if (typeof v === 'string') return v.trim() !== '';
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'object') return Object.keys(v).length > 0;
    return true;
  }

  function parseNum(v) {
    const n = Number(String(v ?? '').replace(/,/g, ''));
    return Number.isFinite(n) ? n : 0;
  }

  function gemLvl(v) {
    const s = String(v ?? '').trim();
    if (!s) return '';
    return /^Lv\./i.test(s) ? s : `Lv.${s}`;
  }

  // ==================== 원정대(베타) ====================
  const betaForm = document.getElementById('beta-roster-form');
  const betaInput = document.getElementById('beta-roster-input');
  const betaMsg = document.getElementById('beta-roster-msg');
  const betaContent = document.getElementById('beta-roster-content');
  const betaSubtabs = document.getElementById('beta-subtabs');
  const betaQuick = document.getElementById('beta-roster-quick');
  let betaLoadedOnce = false;
  let activeBetaSubtab = 'profile';

  function tagSection(el, key, label) {
    if (!el) return null;
    el.dataset.subtab = key;
    el.dataset.subtabLabel = label;
    return el;
  }

  const profileMount = document.getElementById('profile-roster-mount');
  const dpsMount = document.getElementById('dps-mount');
  const rosterBetaMount = document.getElementById('roster-beta-mount');
  const betaInlineMsg = document.getElementById('beta-inline-msg');
  const betaRosterBand = document.getElementById('beta-roster-band');
  const betaCollectiblesDrawer = document.getElementById('beta-collectibles-drawer');
  const betaCharDeck = document.getElementById('beta-char-deck');
  const betaDeckDrawer = document.getElementById('beta-deck-drawer');
  const betaStage = document.getElementById('beta-stage');
  const betaPrevBtn = document.getElementById('beta-prev-char');
  const betaNextBtn = document.getElementById('beta-next-char');

  let currentLoadedChar = '';
  let currentRosterKey = '';
  let currentSiblings = [];
  let currentDeckChars = [];
  let loadReqSeq = 0;
  let collectiblesOpen = false;
  let deckDrawerOpen = false;

  const SHARED_BETA_NODES = [
    betaInlineMsg,
    betaRosterBand,
    betaCollectiblesDrawer,
    betaCharDeck,
    betaDeckDrawer,
    betaSubtabs,
    betaStage,
  ];

  function mountBetaInto(targetMount) {
    if (!targetMount) return;
    for (const node of SHARED_BETA_NODES) {
      if (node && node.parentElement !== targetMount) {
        targetMount.appendChild(node);
      }
    }
  }

  function showBetaStatus(text, isError = false) {
    if (betaMsg) betaMsg.textContent = text || '';
    if (!betaInlineMsg) return;
    if (!text) {
      betaInlineMsg.hidden = true;
      betaInlineMsg.textContent = '';
      betaInlineMsg.classList.remove('is-error');
      return;
    }
    betaInlineMsg.textContent = text;
    betaInlineMsg.classList.toggle('is-error', Boolean(isError));
    betaInlineMsg.hidden = !isError && betaStage?.parentElement === rosterBetaMount;
  }

  function computeRosterKey(siblings) {
    if (!Array.isArray(siblings) || !siblings.length) return '';
    return siblings
      .map((c) => c.CharacterName || '')
      .filter(Boolean)
      .sort()
      .join('|');
  }

  function getDeckVisibleList(siblings, selectedName) {
    if (!Array.isArray(siblings) || !siblings.length) return { visible: [], folded: [] };
    const isMyView = betaStage?.parentElement === profileMount || betaStage?.parentElement === dpsMount;
    const hiddenSet = isMyView && window.userPrefs?.hiddenChars ? window.userPrefs.hiddenChars : new Set();
    const activeSiblings = siblings.filter((c) => !hiddenSet.has(c.CharacterName));
    const source = activeSiblings.length ? activeSiblings : siblings;

    const over1700 = source.filter((c) => parseNum(c.ItemAvgLevel) >= 1700);
    const base = over1700.length ? [...over1700] : source.slice(0, 6);
    const baseSet = new Set(base.map((c) => c.CharacterName));
    // 접힌 캐릭터를 선택하면 그 캐릭터도 덱에 표시 (숨김 제외)
    if (selectedName && !baseSet.has(selectedName) && !hiddenSet.has(selectedName)) {
      const picked = source.find((c) => c.CharacterName === selectedName);
      if (picked) {
        base.push(picked);
        baseSet.add(picked.CharacterName);
      }
    }
    const folded = siblings.filter((c) => !baseSet.has(c.CharacterName));
    return { visible: base, folded };
  }

  function renderCollectiblesDrawer(collectibles) {
    if (!betaCollectiblesDrawer) return;
    betaCollectiblesDrawer.innerHTML = '';
    if (!Array.isArray(collectibles) || !collectibles.length) {
      betaCollectiblesDrawer.appendChild(bEl('div', 'message', '수집형 포인트 정보가 없습니다.'));
      return;
    }
    betaCollectiblesDrawer.appendChild(bEl('h3', 'card-title', `수집형 포인트 (${collectibles.length}종)`));
    const grid = bEl('div', 'grid-3');
    for (const col of collectibles) {
      const pct = col.MaxPoint ? Math.round((col.Point / col.MaxPoint) * 1000) / 10 : 0;
      const box = bEl('div', 'item-card');
      if (col.Icon) {
        const iconBox = bEl('div', 'collectible-icon');
        const img = document.createElement('img');
        img.src = col.Icon;
        img.alt = col.Type || '';
        iconBox.appendChild(img);
        box.appendChild(iconBox);
      }
      const body = bEl('div', 'item-body');
      body.appendChild(bEl('div', 'item-name', col.Type));
      body.appendChild(bEl('div', 'item-sub', `${col.Point} / ${col.MaxPoint} (${pct}%)`));
      box.appendChild(body);
      grid.appendChild(box);
    }
    betaCollectiblesDrawer.appendChild(grid);
  }

  function renderRosterBand(profile, collectibles) {
    if (!betaRosterBand) return;
    betaRosterBand.innerHTML = '';
    const expLvl = profile?.ExpeditionLevel;
    const townText = profile?.TownName
      ? `${profile.TownName}${profile.TownLevel ? ` Lv.${profile.TownLevel}` : ''}`
      : '';
    const colCount = Array.isArray(collectibles) ? collectibles.length : 0;

    if (!expLvl && !townText && !colCount) {
      betaRosterBand.hidden = true;
      if (betaCollectiblesDrawer) betaCollectiblesDrawer.hidden = true;
      return;
    }

    const label = bEl('span', 'beta-band-label', '원정대 공유');
    betaRosterBand.appendChild(label);

    const items = bEl('div', 'beta-band-items');
    if (expLvl) items.appendChild(bEl('span', 'beta-band-item', `원정대 Lv.${expLvl}`));
    if (townText) items.appendChild(bEl('span', 'beta-band-item', `영지 ${townText}`));
    if (colCount > 0) {
      const colBtn = bEl(
        'button',
        'beta-band-toggle',
        `수집형 ${colCount}종 ${collectiblesOpen ? '▾' : '▸'}`
      );
      colBtn.type = 'button';
      colBtn.setAttribute('aria-expanded', String(collectiblesOpen));
      colBtn.addEventListener('click', () => {
        collectiblesOpen = !collectiblesOpen;
        colBtn.textContent = `수집형 ${colCount}종 ${collectiblesOpen ? '▾' : '▸'}`;
        colBtn.setAttribute('aria-expanded', String(collectiblesOpen));
        if (betaCollectiblesDrawer) betaCollectiblesDrawer.hidden = !collectiblesOpen;
      });
      items.appendChild(colBtn);
    }
    betaRosterBand.appendChild(items);
    betaRosterBand.hidden = false;
    renderCollectiblesDrawer(collectibles);
    if (betaCollectiblesDrawer) betaCollectiblesDrawer.hidden = !collectiblesOpen;
  }

  function renderDeckDrawer(siblings, selectedName) {
    if (!betaDeckDrawer) return;
    betaDeckDrawer.innerHTML = '';
    const isMyView = betaStage?.parentElement === profileMount || betaStage?.parentElement === dpsMount;
    const hiddenSet = isMyView && window.userPrefs?.hiddenChars ? window.userPrefs.hiddenChars : new Set();
    const head = bEl('h3', 'card-title', `전체 원정대 (${siblings.length}명) · 클릭 시 전환`);
    if (isMyView && hiddenSet.size > 0) {
      head.appendChild(bEl('span', 'badge warn', `숨김 ${hiddenSet.size}명`));
    }
    betaDeckDrawer.appendChild(head);
    const rGrid = bEl('div', 'roster-grid');
    for (const c of siblings) {
      const isCurrent = c.CharacterName === selectedName;
      const isHidden = hiddenSet.has(c.CharacterName);
      const wrap = bEl('div', `char-card beta-deck-drawer-item ${isCurrent ? 'selected' : ''} ${isHidden ? 'is-hidden-char' : ''}`);
      const btn = bEl('button', 'beta-deck-drawer-btn');
      btn.type = 'button';
      if (isCurrent) btn.setAttribute('aria-current', 'true');
      const top = bEl('div', 'char-card-top');
      top.appendChild(bEl('div', 'char-name', `${isCurrent ? '★ ' : ''}${isHidden ? '[숨김] ' : ''}${c.CharacterName}`));
      top.appendChild(bEl('div', 'char-ilvl', c.ItemAvgLevel));
      btn.appendChild(top);
      const metaRow = bEl('div', 'char-meta');
      metaRow.appendChild(makeClassBadge(c.CharacterClassName, 16));
      metaRow.appendChild(bEl('span', '', `${c.ServerName} · Lv.${c.CharacterLevel}`));
      btn.appendChild(metaRow);
      btn.addEventListener('click', () => {
        deckDrawerOpen = false;
        betaDeckDrawer.hidden = true;
        loadBetaRoster(c.CharacterName);
      });
      wrap.appendChild(btn);

      if (isMyView && window.authState?.user && typeof window.toggleHiddenCharacter === 'function') {
        const hideBtn = bEl('button', `mini-btn ${isHidden ? '' : 'danger'} beta-hide-toggle`, isHidden ? '복구' : '숨김');
        hideBtn.type = 'button';
        hideBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await window.toggleHiddenCharacter(c.CharacterName, !isHidden);
          if (typeof window.refreshAllData === 'function') window.refreshAllData();
          else if (typeof loadPartyData === 'function') loadPartyData();
          renderCharDeck(siblings, selectedName);
        });
        wrap.appendChild(hideBtn);
      }
      rGrid.appendChild(wrap);
    }
    betaDeckDrawer.appendChild(rGrid);
  }

  function updateArrowButtons() {
    const show = currentDeckChars.length > 1;
    if (betaPrevBtn) betaPrevBtn.hidden = !show;
    if (betaNextBtn) betaNextBtn.hidden = !show;
  }

  const DECK_META_LS_KEY = 'laorskt_deck_meta_v1';
  let deckMetaCache = {};
  try {
    deckMetaCache = JSON.parse(localStorage.getItem(DECK_META_LS_KEY) || '{}') || {};
  } catch {
    deckMetaCache = {};
  }

  function saveDeckMeta(profile) {
    if (!profile?.CharacterName) return;
    deckMetaCache[profile.CharacterName] = {
      img: profile.CharacterImage || deckMetaCache[profile.CharacterName]?.img || '',
      cp: profile.CombatPower || deckMetaCache[profile.CharacterName]?.cp || '',
    };
    try {
      localStorage.setItem(DECK_META_LS_KEY, JSON.stringify(deckMetaCache));
    } catch {}
  }

  function getDeckMeta(charName) {
    const cached = deckMetaCache[charName] || {};
    let dbCp = '';
    const members = (typeof partyState !== 'undefined' ? partyState.members : []) || [];
    for (const m of members) {
      const hit = (m.characters || []).find((ch) => ch.character_name === charName);
      if (hit?.combat_power) {
        dbCp = String(hit.combat_power);
        break;
      }
    }
    return {
      img: cached.img || '',
      cp: cached.cp || dbCp || '',
    };
  }

  function renderCharDeck(siblings, selectedName) {
    if (!betaCharDeck) return;
    betaCharDeck.innerHTML = '';
    if (!Array.isArray(siblings) || siblings.length <= 1) {
      currentDeckChars = siblings || [];
      betaCharDeck.hidden = true;
      if (betaDeckDrawer) betaDeckDrawer.hidden = true;
      updateArrowButtons();
      return;
    }

    const { visible, folded } = getDeckVisibleList(siblings, selectedName);
    currentDeckChars = visible;
    const n = visible.length;
    const curIdx = Math.max(0, visible.findIndex((c) => c.CharacterName === selectedName));

    const wrap = bEl('div', 'beta-carousel-wrap');
    const leftBtn = bEl('button', 'beta-carousel-arrow left', '<');
    leftBtn.type = 'button';
    leftBtn.setAttribute('aria-label', '이전 캐릭터');
    leftBtn.addEventListener('click', () => stepCharacter(-1));

    const rightBtn = bEl('button', 'beta-carousel-arrow right', '>');
    rightBtn.type = 'button';
    rightBtn.setAttribute('aria-label', '다음 캐릭터');
    rightBtn.addEventListener('click', () => stepCharacter(1));

    const viewport = bEl('div', 'beta-carousel-viewport beta-carousel-center');
    const stage = bEl('div', 'beta-deck-center-track is-infinite');

    const prefersReducedMotion = () =>
      Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const isCompactNow = () => betaCharDeck.classList.contains('is-compact');
    const getCardStepPx = () => (isCompactNow() ? 174 : 254);

    // 모든 캐릭터 카드를 한 번에 배치하고, 원형 오프셋으로 끝없이 이어지며 실시간 확대/축소 + 투명도 + 선택 테두리 적용
    const cardEls = [];
    let dragStartX = null;
    let dragDx = 0;
    let movedDuringDrag = false;
    let capturedPointerId = null;
    let snapTimer = null;

    const layoutInfinite = (offsetPx = 0, animate = false) => {
      const stepPx = getCardStepPx();
      const maxScale = isCompactNow() ? 1.06 : 1.5;
      const minScale = isCompactNow() ? 0.9 : 0.86;
      const spanPx = n * stepPx;
      let closestCard = null;
      let closestName = '';
      let minDist = Infinity;

      cardEls.forEach(({ el, name }, i) => {
        // 원형 최단 거리로 [-span/2, +span/2] 범위에 래핑
        let rel = ((i - curIdx) * stepPx + offsetPx) % spanPx;
        if (rel > spanPx / 2) rel -= spanPx;
        if (rel < -spanPx / 2) rel += spanPx;

        const distPx = Math.abs(rel);
        if (distPx < minDist) {
          minDist = distPx;
          closestCard = el;
          closestName = name;
        }
        const norm1 = Math.min(1, distPx / stepPx);
        const norm2 = Math.min(1, distPx / (stepPx * 2));
        const scale = Math.max(minScale, maxScale - (maxScale - 1.0) * norm1);
        const opacity = distPx > stepPx * 2.6 ? 0 : Math.max(0.42, 1 - 0.5 * norm2);

        el.style.setProperty(
          'transition',
          animate && !prefersReducedMotion()
            ? 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease'
            : 'none',
          'important'
        );
        el.style.setProperty(
          'transform',
          `translate(-50%, -50%) translateX(${rel.toFixed(1)}px) scale(${scale.toFixed(3)})`,
          'important'
        );
        el.style.setProperty('opacity', opacity.toFixed(3), 'important');
        el.style.zIndex = String(Math.max(0, Math.round((1 - norm2) * 20)));
        el.style.pointerEvents = distPx > stepPx * 2.6 ? 'none' : 'auto';
      });

      cardEls.forEach(({ el }) => {
        const on = !movedDuringDrag && el === closestCard;
        el.classList.toggle('active', on);
        el.classList.toggle('is-center', on);
        if (on) {
          el.setAttribute('aria-current', 'true');
          el.style.borderColor = '';
          el.style.boxShadow = '';
        } else {
          el.removeAttribute('aria-current');
          el.style.borderColor = 'var(--border)';
          el.style.boxShadow = 'none';
        }
      });

      return closestName;
    };

    for (const c of visible) {
      const isCenter = c.CharacterName === selectedName;
      const meta = getDeckMeta(c.CharacterName);
      const card = bEl('button', `beta-deck-card is-abs ${isCenter ? 'active is-center' : ''}`);
      card.type = 'button';
      if (isCenter) card.setAttribute('aria-current', 'true');

      const thumb = bEl('div', 'beta-deck-thumb');
      if (meta.img) {
        const img = document.createElement('img');
        img.src = meta.img;
        img.alt = c.CharacterName;
        img.draggable = false;
        thumb.appendChild(img);
      } else {
        const slug = CLASS_EMBLEMS[c.CharacterClassName];
        if (slug) {
          const emb = document.createElement('img');
          emb.src = `${EMBLEM_BASE}${slug}.png`;
          emb.alt = c.CharacterClassName || '';
          emb.className = 'beta-deck-thumb-emblem';
          emb.draggable = false;
          thumb.appendChild(emb);
        } else {
          thumb.appendChild(bEl('span', 'beta-deck-thumb-fallback', String(c.CharacterClassName || '?').slice(0, 1)));
        }
      }
      card.appendChild(thumb);

      const info = bEl('div', 'beta-deck-info');
      info.appendChild(bEl('div', 'beta-deck-name', c.CharacterName));
      const clsLine = bEl('div', 'beta-deck-class');
      clsLine.appendChild(makeClassBadge(c.CharacterClassName, 14));
      info.appendChild(clsLine);
      const statLine = bEl('div', 'beta-deck-stats');
      statLine.appendChild(
        bEl('span', 'beta-deck-cp', meta.cp ? `전투력 ${meta.cp}` : `Lv.${String(c.ItemAvgLevel || '').replace(/\.00$/, '')}`)
      );
      info.appendChild(statLine);
      card.appendChild(info);

      card.addEventListener('click', (e) => {
        if (movedDuringDrag) {
          e.preventDefault();
          return;
        }
        if (c.CharacterName !== currentLoadedChar) {
          loadBetaRoster(c.CharacterName);
        }
      });
      cardEls.push({ el: card, name: c.CharacterName });
      stage.appendChild(card);
    }

    viewport.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (snapTimer) {
        clearTimeout(snapTimer);
        snapTimer = null;
      }
      dragStartX = e.clientX;
      dragDx = 0;
      movedDuringDrag = false;
      capturedPointerId = e.pointerId;
      viewport.classList.add('is-dragging');
    });
    viewport.addEventListener('pointermove', (e) => {
      if (dragStartX === null) return;
      dragDx = e.clientX - dragStartX;
      if (Math.abs(dragDx) > 8) {
        if (!movedDuringDrag && capturedPointerId !== null) {
          try {
            viewport.setPointerCapture(capturedPointerId);
          } catch {}
        }
        movedDuringDrag = true;
      }
      layoutInfinite(dragDx, false);
    });
    const endDrag = (e) => {
      if (dragStartX === null) return;
      const dx = (e.clientX ?? dragStartX) - dragStartX;
      dragStartX = null;
      capturedPointerId = null;
      viewport.classList.remove('is-dragging');

      if (!movedDuringDrag) {
        layoutInfinite(0, false);
        return;
      }

      const stepPx = getCardStepPx();
      let delta = -Math.round(dx / stepPx);
      if (delta === 0 && Math.abs(dx) >= 45) delta = dx < 0 ? 1 : -1;

      const targetOffset = -delta * stepPx;
      const targetName = layoutInfinite(targetOffset, true);

      if (delta !== 0 && targetName && targetName !== currentLoadedChar) {
        snapTimer = setTimeout(() => {
          snapTimer = null;
          loadBetaRoster(targetName);
        }, 215);
      } else {
        snapTimer = setTimeout(() => {
          snapTimer = null;
          layoutInfinite(0, true);
        }, 220);
      }
    };
    viewport.addEventListener('pointerup', endDrag);
    viewport.addEventListener('pointercancel', endDrag);

    // 초기 레이아웃 배치
    layoutInfinite(0, false);
    betaCharDeck._relayout = () => layoutInfinite(0, true);

    viewport.appendChild(stage);
    wrap.append(leftBtn, viewport, rightBtn);

    const isMyView = betaStage?.parentElement === profileMount || betaStage?.parentElement === dpsMount;
    if (folded.length > 0 || (isMyView && window.authState?.user)) {
      const moreLabel = folded.length > 0 ? `+${folded.length}` : '관리';
      const moreBtn = bEl('button', `beta-deck-more ${deckDrawerOpen ? 'open' : ''}`, moreLabel);
      moreBtn.type = 'button';
      moreBtn.title = folded.length > 0 ? `전체 ${siblings.length}명 펼치기 / 숨김 관리` : `전체 ${siblings.length}명 · 숨김 관리`;
      moreBtn.setAttribute('aria-expanded', String(deckDrawerOpen));
      moreBtn.addEventListener('click', () => {
        deckDrawerOpen = !deckDrawerOpen;
        moreBtn.classList.toggle('open', deckDrawerOpen);
        moreBtn.setAttribute('aria-expanded', String(deckDrawerOpen));
        renderDeckDrawer(siblings, currentLoadedChar);
        if (betaDeckDrawer) betaDeckDrawer.hidden = !deckDrawerOpen;
      });
      wrap.appendChild(moreBtn);
    }

    betaCharDeck.appendChild(wrap);
    betaCharDeck.hidden = false;
    renderDeckDrawer(siblings, selectedName);
    if (betaDeckDrawer) betaDeckDrawer.hidden = !deckDrawerOpen;
    updateArrowButtons();
  }

  function stepCharacter(delta) {
    if (currentDeckChars.length <= 1) return;
    const idx = currentDeckChars.findIndex((c) => c.CharacterName === currentLoadedChar);
    const baseIdx = idx === -1 ? 0 : idx;
    const nextIdx = (baseIdx + delta + currentDeckChars.length) % currentDeckChars.length;
    const nextChar = currentDeckChars[nextIdx]?.CharacterName;
    if (nextChar && nextChar !== currentLoadedChar) {
      loadBetaRoster(nextChar);
    }
  }

  betaPrevBtn?.addEventListener('click', () => stepCharacter(-1));
  betaNextBtn?.addEventListener('click', () => stepCharacter(1));

  // 탑메뉴 높이 변경(좁은 화면 줄바꿈) 시 sticky 캐러셀 top 위치 자동 동기화
  const topnavEl = document.querySelector('.topnav');
  const syncTopnavHeightVar = () => {
    if (!topnavEl) return;
    const h = Math.ceil(topnavEl.getBoundingClientRect().height);
    if (h > 0) document.documentElement.style.setProperty('--topnav-h', `${h}px`);
  };
  if (topnavEl) {
    syncTopnavHeightVar();
    window.addEventListener('resize', syncTopnavHeightVar, { passive: true });
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(syncTopnavHeightVar).observe(topnavEl);
    }
  }

  // 맨위 스크롤이면 확대 캐러셀, 아래로 스크롤하면 요약(컴팩트) 캐러셀로 자동 전환
  // 높이 축소량(~170px)보다 큰 진입 임계값(260px) + 쿨다운으로 확대/축소 무한반복 방지
  if (betaCharDeck) {
    let isCompactDeck = false;
    let scrollTicking = false;
    let lastToggleAt = 0;
    const syncCompactDeck = () => {
      scrollTicking = false;
      const now = performance.now();
      if (now - lastToggleAt < 260) return;
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      if (!isCompactDeck && y > 260) {
        isCompactDeck = true;
        lastToggleAt = now;
        betaCharDeck.classList.add('is-compact');
        betaCharDeck._relayout?.();
      } else if (isCompactDeck && y < 40) {
        isCompactDeck = false;
        lastToggleAt = now;
        betaCharDeck.classList.remove('is-compact');
        betaCharDeck._relayout?.();
      }
    };
    window.addEventListener(
      'scroll',
      () => {
        if (!scrollTicking) {
          scrollTicking = true;
          requestAnimationFrame(syncCompactDeck);
        }
      },
      { passive: true }
    );
    syncCompactDeck();
  }

  // 모바일 좌우 스와이프 전환 (가로 스크롤 영역 내부 스와이프는 무시)
  if (betaStage) {
    let swipeStartX = 0;
    let swipeStartY = 0;
    let swipeIgnored = false;
    const isInsideHorizScroll = (el) => {
      let cur = el;
      while (cur && cur !== betaStage) {
        if (cur.scrollWidth > cur.clientWidth + 4) {
          const ov = getComputedStyle(cur).overflowX;
          if (ov === 'auto' || ov === 'scroll') return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };
    betaStage.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1 || currentDeckChars.length <= 1) {
          swipeIgnored = true;
          return;
        }
        swipeIgnored = isInsideHorizScroll(e.target);
        swipeStartX = e.touches[0].clientX;
        swipeStartY = e.touches[0].clientY;
      },
      { passive: true }
    );
    betaStage.addEventListener(
      'touchend',
      (e) => {
        if (swipeIgnored || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - swipeStartX;
        const dy = e.changedTouches[0].clientY - swipeStartY;
        if (Math.abs(dx) >= 60 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          stepCharacter(dx < 0 ? 1 : -1);
        }
      },
      { passive: true }
    );
  }

  function applyBetaSubtabs() {
    if (!betaSubtabs || !betaContent) return;
    const sections = [...betaContent.querySelectorAll(':scope > [data-subtab]')];
    if (!sections.length) {
      betaSubtabs.hidden = true;
      return;
    }
    const groups = [];
    const seen = new Set();
    for (const s of sections) {
      const k = s.dataset.subtab;
      if (!seen.has(k)) {
        seen.add(k);
        groups.push([k, s.dataset.subtabLabel || k]);
      }
    }
    if (!seen.has(activeBetaSubtab)) activeBetaSubtab = groups[0][0];

    betaSubtabs.innerHTML = '';
    for (const [k, label] of groups) {
      const btn = bEl('button', `tab ${k === activeBetaSubtab ? 'active' : ''}`, label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        activeBetaSubtab = k;
        betaSubtabs.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
        for (const s of sections) {
          s.hidden = s.dataset.subtab !== activeBetaSubtab;
        }
      });
      betaSubtabs.appendChild(btn);
    }
    for (const s of sections) {
      s.hidden = s.dataset.subtab !== activeBetaSubtab;
    }
    betaSubtabs.hidden = false;
  }

  function renderQuickChips() {
    if (!betaQuick) return;
    betaQuick.innerHTML = '';
    const members = (typeof partyState !== 'undefined' ? partyState.members : []) || [];
    for (const m of members) {
      const rep = m.characters?.[0]?.character_name || m.main_character_name;
      if (!rep) continue;
      const pill = bEl('button', 'pill', `${m.nickname} (${rep})`);
      pill.type = 'button';
      pill.addEventListener('click', () => loadBetaRoster(rep));
      betaQuick.appendChild(pill);
    }
  }

  function makeKvGrid(pairs) {
    const valid = pairs.filter(([, v]) => hasValue(v));
    if (!valid.length) return null;
    const grid = bEl('div', 'beta-kv-grid');
    for (const [k, v] of valid) {
      const box = bEl('div', 'beta-kv-box');
      box.appendChild(bEl('span', 'beta-kv-k', k));
      box.appendChild(bEl('strong', 'beta-kv-v', String(v)));
      grid.appendChild(box);
    }
    return grid;
  }

  function attachTip(node, title, rawTooltip) {
    if (typeof bindTooltip !== 'function' || !rawTooltip) return;
    const lines = typeof extractTooltipLines === 'function' ? extractTooltipLines(rawTooltip) : [String(rawTooltip)];
    bindTooltip(node, title, lines);
  }

  async function loadBetaRoster(name) {
    const target = String(name || '').trim();
    if (!target || !betaContent) return;
    const reqId = ++loadReqSeq;
    const hasPrevious = betaContent.children.length > 0;

    if (betaInput) betaInput.value = target;
    if (hasPrevious) {
      betaContent.classList.add('is-loading');
      showBetaStatus(`${target} 불러오는 중...`, false);
    } else {
      showBetaStatus(`${target} 전체 API 데이터 조회 중...`, false);
    }
    if (betaStage?.parentElement === rosterBetaMount) renderQuickChips();

    try {
      const [rRes, aRes] = await Promise.all([
        fetch(`/api/roster/${encodeURIComponent(target)}`),
        fetch(`/api/armory/${encodeURIComponent(target)}`),
      ]);
      // 빠르게 연속 클릭한 경우 늦게 도착한 이전 응답은 폐기
      if (reqId !== loadReqSeq) return;

      if (!rRes.ok || !aRes.ok) {
        throw new Error(`API 오류 (${!rRes.ok ? rRes.status : aRes.status})`);
      }
      const rJson = await rRes.json();
      const aJson = await aRes.json();
      if (reqId !== loadReqSeq) return;

      const d = aJson.data || {};
      const meta = aJson.meta || {};
      const okParts = Object.entries(meta).filter(([, m]) => m.status === 'ok').map(([k]) => k);
      const siblingsList = Array.isArray(rJson.siblings)
        ? [...rJson.siblings].sort((a, b) => parseNum(b.ItemAvgLevel) - parseNum(a.ItemAvgLevel))
        : [];
      const newRosterKey = computeRosterKey(siblingsList);
      const sameRoster = Boolean(currentRosterKey && newRosterKey && currentRosterKey === newRosterKey);

      if (!sameRoster) {
        collectiblesOpen = false;
        deckDrawerOpen = false;
        currentRosterKey = newRosterKey;
        renderRosterBand(d.profiles, d.collectibles);
      }

      if (d.profiles) saveDeckMeta(d.profiles);
      currentLoadedChar = target;
      currentSiblings = siblingsList;
      renderCharDeck(siblingsList, target);

      // 새 데이터 준비 완료 후 한 번에 교체 (빈 화면 깜빡임 제거)
      betaContent.innerHTML = '';
      showBetaStatus('', false);

      // 1) 프로필
      if (d.profiles) {
        const p = d.profiles;
        const card = bEl('section', 'card');
        tagSection(card, 'profile', '프로필');
        card.appendChild(bEl('h3', 'card-title', '프로필'));
        const top = bEl('div', 'beta-profile-top');
        if (p.CharacterImage) {
          const img = document.createElement('img');
          img.src = p.CharacterImage;
          img.alt = p.CharacterName;
          img.className = 'beta-portrait';
          top.appendChild(img);
        }
        const right = bEl('div', 'beta-profile-right');
        const headLine = bEl('div', 'beta-profile-headline');
        headLine.appendChild(bEl('strong', 'beta-char-name', p.CharacterName || '-'));
        const clsPill = bEl('span', 'badge blue beta-class-pill');
        clsPill.appendChild(makeClassBadge(p.CharacterClassName, 16));
        headLine.appendChild(clsPill);
        if (p.ServerName) headLine.appendChild(bEl('span', 'badge', p.ServerName));
        right.appendChild(headLine);

        // 아이템 레벨 & 전투력 강조 카드
        const powerStrip = bEl('div', 'beta-power-strip');
        const ilvlCard = bEl('div', 'beta-power-card ilvl');
        ilvlCard.appendChild(bEl('span', 'beta-power-label', '아이템 레벨'));
        ilvlCard.appendChild(bEl('strong', 'beta-power-value', p.ItemAvgLevel || '-'));
        const cpCard = bEl('div', 'beta-power-card cp');
        cpCard.appendChild(bEl('span', 'beta-power-label', '전투력'));
        cpCard.appendChild(bEl('strong', 'beta-power-value', p.CombatPower || '미수신'));
        powerStrip.append(ilvlCard, cpCard);
        right.appendChild(powerStrip);

        // 캐릭터별 부가 정보만 표시 (원정대 레벨 · 영지는 상단 원정대 공유 띠로 이동)
        const metaChips = [
          p.CharacterLevel ? `전투 Lv.${p.CharacterLevel}` : null,
          p.TotalSkillPoint ? `스킬 ${p.UsingSkillPoint ?? 0}/${p.TotalSkillPoint}` : null,
          p.Title ? p.Title : null,
          p.GuildName ? `길드 ${p.GuildName}` : null,
        ].filter(Boolean);
        if (metaChips.length) {
          const compactRow = bEl('div', 'beta-compact-meta');
          for (const txt of metaChips) {
            compactRow.appendChild(bEl('span', 'beta-compact-chip', txt));
          }
          right.appendChild(compactRow);
        }

        if (Array.isArray(p.Stats) && p.Stats.length) {
          const row = bEl('div', 'filter-pills');
          row.style.marginTop = '4px';
          for (const st of p.Stats) {
            const chip = bEl('span', 'badge gold', `${st.Type}: ${st.Value}`);
            if (Array.isArray(st.Tooltip) && st.Tooltip.length && typeof bindTooltip === 'function') {
              bindTooltip(chip, `${st.Type} (${st.Value})`, st.Tooltip);
            }
            row.appendChild(chip);
          }
          right.appendChild(row);
        }
        if (Array.isArray(p.Tendencies) && p.Tendencies.length) {
          const row = bEl('div', 'filter-pills');
          row.style.marginTop = '2px';
          for (const t of p.Tendencies) {
            row.appendChild(bEl('span', 'badge blue', `${t.Type}: ${t.Point}/${t.MaxPoint}`));
          }
          right.appendChild(row);
        }

        top.appendChild(right);
        card.appendChild(top);
        betaContent.appendChild(card);
      }

      // 2) 아크 패시브 (2부 Title / Icon / Styles / Stats)
      if (d.arkPassive) {
        const ap = d.arkPassive;
        const card = bEl('section', 'card');
        tagSection(card, 'ark', '각인 · 아크');
        card.appendChild(bEl('h3', 'card-title', `아크 패시브 · ${ap.Title || '-'}`));
        if (Array.isArray(ap.Stats) && ap.Stats.length) {
          const statRow = bEl('div', 'filter-pills');
          statRow.style.marginBottom = '10px';
          for (const st of ap.Stats) {
            const chip = bEl('span', 'badge gold', `${st.Name} ${st.Point ?? 0}pt`);
            attachTip(chip, st.Name, st.ToolTip || st.Tooltip);
            statRow.appendChild(chip);
          }
          card.appendChild(statRow);
        }
        if (Array.isArray(ap.Styles) && ap.Styles.length) {
          const grid = bEl('div', 'grid-3');
          for (const sty of ap.Styles) {
            const box = bEl('div', 'item-card');
            if (sty.Icon) {
              const iconBox = bEl('div', 'icon-box');
              const img = document.createElement('img');
              img.src = sty.Icon;
              iconBox.appendChild(img);
              box.appendChild(iconBox);
            }
            const body = bEl('div', 'item-body');
            body.appendChild(bEl('div', 'item-type', sty.IsLearned ? '습득' : '미습득'));
            body.appendChild(bEl('div', 'item-name', sty.Name));
            box.appendChild(body);
            attachTip(box, sty.Name, sty.Tooltip || sty.ToolTip);
            grid.appendChild(box);
          }
          card.appendChild(grid);
        }
        betaContent.appendChild(card);
      }

      // 3) 아크 그리드 (Slots + Gems + Effects)
      if (d.arkGrid && (d.arkGrid.Slots?.length || d.arkGrid.Effects?.length)) {
        const ag = d.arkGrid;
        const card = bEl('section', 'card');
        tagSection(card, 'ark', '각인 · 아크');
        card.appendChild(bEl('h3', 'card-title', `아크 그리드 (${ag.Slots?.length || 0} 슬롯)`));
        if (Array.isArray(ag.Effects) && ag.Effects.length) {
          const effRow = bEl('div', 'filter-pills');
          effRow.style.marginBottom = '10px';
          for (const ef of ag.Effects) {
            const chip = bEl('span', 'badge green', `${ef.Name} Lv.${ef.Level}`);
            attachTip(chip, `${ef.Name} Lv.${ef.Level}`, ef.Tooltip);
            effRow.appendChild(chip);
          }
          card.appendChild(effRow);
        }
        if (Array.isArray(ag.Slots) && ag.Slots.length) {
          const grid = bEl('div', 'grid-2');
          for (const sl of ag.Slots) {
            const box = bEl('div', 'item-card');
            box.style.alignItems = 'flex-start';
            const iconBox = bEl('div', `icon-box grade-${sl.Grade || ''}`);
            if (sl.Icon) {
              const img = document.createElement('img');
              img.src = sl.Icon;
              iconBox.appendChild(img);
            }
            if (sl.Point !== undefined) iconBox.appendChild(bEl('span', 'icon-badge', `${sl.Point}pt`));
            box.appendChild(iconBox);
            const body = bEl('div', 'item-body');
            body.appendChild(bEl('div', 'item-type', `${sl.Grade || ''} 코어 · 포인트 ${sl.Point ?? 0}`));
            body.appendChild(bEl('div', 'item-name', sl.Name));
            if (Array.isArray(sl.Gems) && sl.Gems.length) {
              const gWrap = bEl('div', 'skill-tripods');
              for (const g of sl.Gems) {
                const gChip = bEl('span', `tripod-chip grade-${g.Grade || ''}`);
                if (g.Icon) {
                  const gi = document.createElement('img');
                  gi.src = g.Icon;
                  gChip.appendChild(gi);
                }
                gChip.appendChild(document.createTextNode(`${g.Grade || '젬'}`));
                attachTip(gChip, `${g.Grade || ''} 아크 그리드 젬`, g.Tooltip);
                gWrap.appendChild(gChip);
              }
              body.appendChild(gWrap);
            }
            box.appendChild(body);
            attachTip(box, sl.Name, sl.Tooltip);
            grid.appendChild(box);
          }
          card.appendChild(grid);
        }
        betaContent.appendChild(card);
      }

      // 4) 각인 (Level + EnhanceLevel)
      if (d.engravings?.Effects?.length) {
        const card = bEl('section', 'card');
        tagSection(card, 'ark', '각인 · 아크');
        card.appendChild(bEl('h3', 'card-title', `각인 (${d.engravings.Effects.length}개)`));
        const grid = bEl('div', 'grid-2');
        for (const ef of d.engravings.Effects) {
          const box = bEl('div', 'beta-engraving-box');
          const top = bEl('div', 'class-update-head');
          top.appendChild(bEl('strong', '', `${ef.Name} (${ef.Grade || '-'})`));
          const lvText = `Lv.${ef.Level ?? 0}${ef.EnhanceLevel ? ` · +${ef.EnhanceLevel}` : ''}`;
          top.appendChild(bEl('span', 'badge gold', lvText));
          box.appendChild(top);
          if (ef.Description && typeof appendSafeRichText === 'function') {
            const desc = bEl('div', 'beta-eng-desc');
            appendSafeRichText(desc, ef.Description);
            box.appendChild(desc);
          }
          grid.appendChild(box);
        }
        card.appendChild(grid);
        betaContent.appendChild(card);
      }

      // 5) 장비 / 장신구 분리 표시 (연마 상태 · 슬롯 재련 · 마력 주입 구분)
      if (Array.isArray(d.equipment) && d.equipment.length) {
        const parseGrowth = (item) => {
          let polish = null;
          let hone = item.EnhanceLevel > 0 ? `${item.EnhanceLevel}단계` : null;
          let enchant = item.EnchantLevel > 0 ? `위상 ${item.EnchantLevel}단계` : null;
          let honeEffect = '';
          let enchantEffect = '';
          try {
            const tip = JSON.parse(item.Tooltip || '{}');
            for (const v of Object.values(tip)) {
              if (!v || v.type !== 'ItemPartBox') continue;
              const h = String(v.value?.Element_000 || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
              const b = String(v.value?.Element_001 || '').replace(/<br\s*\/?>/gi, ' · ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
              if (h.includes('[연마]')) {
                const m = h.match(/(\d+\s*단계)/);
                if (m) polish = m[1];
              } else if (h.includes('[재련]')) {
                const m = h.match(/(\d+\s*단계)/);
                if (m) hone = m[1];
                if (b) honeEffect = b;
              } else if (h.includes('[마력 주입]')) {
                const m = h.match(/(위상\s*\d+\s*단계|\d+\s*단계)/);
                if (m) enchant = m[1];
                if (b) enchantEffect = b;
              } else if (h.includes('마력 주입 효과') && b && !enchantEffect) {
                enchantEffect = b;
              }
            }
          } catch {}
          if (!polish && item.EnhanceTier > 0) polish = `${item.EnhanceTier}단계`;
          return { polish, hone, enchant, honeEffect, enchantEffect };
        };

        const ACCESSORY_TYPES = new Set(['목걸이', '귀걸이', '반지', '팔찌', '어빌리티 스톤', '인장', '성물', '나침반', '부적', '문장']);
        const RELIC_TYPES = new Set(['성물', '인장']);
        const bojuList = d.equipment.filter((x) => x.Type === '보주');
        const gearList = d.equipment.filter((x) => x.Type !== '보주' && !ACCESSORY_TYPES.has(x.Type));
        const accList = d.equipment.filter((x) => ACCESSORY_TYPES.has(x.Type));

        // 5-0) 프로필 전체 요약 (장비 · 장신구 · 보석 썸네일 3박스)
        const summaryGems = [];
        for (const s of d.combatSkills || []) {
          if (s.DamageGem) summaryGems.push({ slot: '피해', gem: s.DamageGem });
          if (s.HasteGem) summaryGems.push({ slot: '가속', gem: s.HasteGem });
        }
        summaryGems.sort((a, b) => {
          const lvDiff = Number(b.gem?.Level || 0) - Number(a.gem?.Level || 0);
          if (lvDiff !== 0) return lvDiff;
          if (a.slot !== b.slot) return a.slot === '피해' ? -1 : 1;
          return 0;
        });
        const sumCard = bEl('section', 'card profile-summary-card');
        tagSection(sumCard, 'profile', '프로필');
        const sumGrid = bEl('div', 'profile-summary-3');

        const mkThumbBox = (title, items, renderThumb) => {
          const bx = bEl('div', 'profile-sum-box');
          bx.appendChild(bEl('div', 'profile-sum-title', `${title} (${items.length})`));
          const row = bEl('div', 'profile-sum-thumbs');
          if (!items.length) {
            row.appendChild(bEl('span', 'muted', '-'));
          } else {
            for (const it of items) row.appendChild(renderThumb(it));
          }
          bx.appendChild(row);
          return bx;
        };

        sumGrid.appendChild(
          mkThumbBox('장비', gearList, (it) => {
            const ic = bEl('div', `sum-thumb-tile grade-${it.Grade || ''}`);
            ic.title = `${it.Type} · ${it.Name}`;
            if (it.Icon) {
              const im = document.createElement('img');
              im.src = it.Icon;
              im.alt = it.Type;
              ic.appendChild(im);
            }
            if (it.EnhanceLevel > 0) ic.appendChild(bEl('span', 'sum-thumb-badge', `+${it.EnhanceLevel}`));
            return ic;
          })
        );

        sumGrid.appendChild(
          mkThumbBox('장신구', accList.filter((x) => ['목걸이', '귀걸이', '반지', '팔찌', '성물', '인장', '어빌리티 스톤'].includes(x.Type)), (it) => {
            const isRelic = RELIC_TYPES.has(it.Type);
            const ic = bEl('div', `sum-thumb-tile grade-${it.Grade || ''} ${isRelic ? 'is-relic' : ''}`);
            ic.title = `${it.Type} · ${it.Name}`;
            if (it.Icon) {
              const im = document.createElement('img');
              im.src = it.Icon;
              im.alt = it.Type;
              ic.appendChild(im);
            }
            if (it.EnchantLevel > 0) ic.appendChild(bEl('span', 'sum-thumb-badge', `위${it.EnchantLevel}`));
            return ic;
          })
        );

        sumGrid.appendChild(
          mkThumbBox('보석', summaryGems, ({ slot, gem }) => {
            const ic = bEl('div', `sum-thumb-tile grade-${gem.Grade || ''}`);
            ic.title = `${slot} Lv.${gem.Level || ''} ${gem.Name || ''}`;
            if (gem.Icon) {
              const im = document.createElement('img');
              im.src = gem.Icon;
              im.alt = gem.Name || slot;
              ic.appendChild(im);
            }
            if (gem.Level) ic.appendChild(bEl('span', 'sum-thumb-badge', `${gem.Level}`));
            return ic;
          })
        );

        sumCard.appendChild(sumGrid);
        betaContent.appendChild(sumCard);

        // 5-0b) 보주는 마력주입/장신구와 분리해서 프로필에 별도 표시
        if (bojuList.length) {
          const bojuCard = bEl('section', 'card beta-boju-card');
          tagSection(bojuCard, 'profile', '프로필');
          bojuCard.appendChild(bEl('h3', 'card-title', `보주 (${bojuList.length}개)`));
          const bGrid = bEl('div', 'grid-3');
          for (const item of bojuList) {
            const box = bEl('div', 'item-card beta-equip-card');
            box.style.alignItems = 'flex-start';
            const iconBox = bEl('div', `icon-box grade-${item.Grade || ''}`);
            if (item.Icon) {
              const img = document.createElement('img');
              img.src = item.Icon;
              iconBox.appendChild(img);
            }
            box.appendChild(iconBox);
            const body = bEl('div', 'item-body');
            body.appendChild(bEl('div', 'item-type', `${item.Type} · ${item.Grade || ''}`));
            body.appendChild(bEl('div', 'item-name', item.Name));
            box.appendChild(body);
            attachTip(box, item.Name, item.Tooltip);
            bGrid.appendChild(box);
          }
          bojuCard.appendChild(bGrid);
          betaContent.appendChild(bojuCard);
        }

        const renderEquipGroup = (title, list, isAccessory, tabKey, tabLabel) => {
          if (!list.length) return;
          const card = bEl('section', 'card');
          tagSection(card, tabKey, tabLabel);
          card.appendChild(bEl('h3', 'card-title', `${title} (${list.length}개)`));
          const grid = bEl('div', 'grid-3');
          for (const item of list) {
            const g = parseGrowth(item);
            const isRelic = RELIC_TYPES.has(item.Type);
            const box = bEl('div', `item-card beta-equip-card ${isAccessory ? (isRelic ? 'is-relic-card' : 'is-acc-card') : ''}`);
            box.style.alignItems = 'flex-start';
            const iconBox = bEl('div', `icon-box grade-${item.Grade || ''}`);
            if (item.Icon) {
              const img = document.createElement('img');
              img.src = item.Icon;
              iconBox.appendChild(img);
            }
            if (item.EnhanceLevel > 0) iconBox.appendChild(bEl('span', 'icon-badge', `+${item.EnhanceLevel}`));
            else if (item.EnchantLevel > 0) iconBox.appendChild(bEl('span', 'icon-badge', `위${item.EnchantLevel}`));
            box.appendChild(iconBox);

            const body = bEl('div', 'item-body');
            body.appendChild(bEl('div', 'item-type', `${item.Type} · ${item.Grade || ''}`));
            body.appendChild(bEl('div', 'item-name', item.Name));

            const tags = bEl('div', 'beta-growth-tags');
            if (!isAccessory && g.hone) {
              tags.appendChild(bEl('span', 'growth-tag hone', `슬롯재련 ${g.hone}`));
            }
            if (isAccessory && g.enchant) {
              tags.appendChild(bEl('span', 'growth-tag enchant', `마력주입 ${g.enchant}`));
            }
            if (g.polish) {
              tags.appendChild(bEl('span', 'growth-tag polish', `연마 ${g.polish}`));
            }
            if (tags.childNodes.length) body.appendChild(tags);

            if (g.honeEffect) body.appendChild(bEl('div', 'item-sub beta-effect-line', g.honeEffect));
            else if (g.enchantEffect) body.appendChild(bEl('div', 'item-sub beta-effect-line', g.enchantEffect));

            box.appendChild(body);
            attachTip(box, item.Name, item.Tooltip);
            grid.appendChild(box);
          }
          card.appendChild(grid);
          betaContent.appendChild(card);
        };

        const parseMagicInfusion = (item) => {
          let phase = item.EnchantLevel > 0 ? Number(item.EnchantLevel) : 0;
          let baseEffect = '';
          const lines = [];
          const COLOR_GRADE_MAP = {
            '#fe9600': { grade: '최상', cls: 'mi-t1' },
            '#ce43fc': { grade: '상', cls: 'mi-t2' },
            '#00b5ff': { grade: '중', cls: 'mi-t3' },
            '#91fe02': { grade: '하', cls: 'mi-t4' },
            '#ffffff': { grade: '최하', cls: 'mi-t5' },
          };
          try {
            const tip = JSON.parse(item.Tooltip || '{}');
            for (const v of Object.values(tip)) {
              if (!v || v.type !== 'ItemPartBox') continue;
              const rawH = String(v.value?.Element_000 || '');
              const rawB = String(v.value?.Element_001 || '');
              const h = rawH.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
              if (h.includes('[마력 주입]')) {
                const pm = h.match(/위상\s*(\d+)\s*단계/);
                if (pm) phase = Number(pm[1]);
              }
              if (h.includes('위상 기본 효과') && !h.includes('마력 주입 효과')) {
                baseEffect = rawB.replace(/<br\s*\/?>/gi, ' · ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
              }
              if (h.includes('마력 주입 효과')) {
                const parts = rawB.split(/<br\s*\/?>/i);
                for (const part of parts) {
                  const colorM = part.match(/<FONT[^>]*COLOR=['"](#[0-9a-fA-F]{6})['"][^>]*>([^<]+)<\/FONT>/i);
                  const cleanText = part.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                  if (!cleanText) continue;
                  const hex = colorM ? colorM[1].toLowerCase() : '#ffffff';
                  const mapped = COLOR_GRADE_MAP[hex] || { grade: '최하', cls: 'mi-t5' };
                  const valText = colorM ? colorM[2].trim() : '';
                  const statText = colorM ? cleanText.replace(valText, '').trim() : cleanText;
                  lines.push({ statText, valText, grade: mapped.grade, cls: mapped.cls, hex });
                }
              }
            }
          } catch {}
          if (!phase && !lines.length) return null;
          return { phase, baseEffect, lines };
        };

        // 5-1) 마력주입 탭 전용 현황 카드 (보구 2개 보랏빛 우선 -> 장신구 하늘빛 -> 보주 제외)
        const magicItems = accList
          .map((item) => ({ item, mi: parseMagicInfusion(item), isRelic: RELIC_TYPES.has(item.Type) }))
          .filter((x) => x.mi !== null)
          .sort((a, b) => {
            if (a.isRelic !== b.isRelic) return a.isRelic ? -1 : 1;
            const order = { 성물: 0, 인장: 1, 목걸이: 2, 귀걸이: 3, 반지: 4, 팔찌: 5 };
            return (order[a.item.Type] ?? 9) - (order[b.item.Type] ?? 9);
          });
        if (magicItems.length) {
          const miCard = bEl('section', 'card beta-magic-card');
          tagSection(miCard, 'infusion', '마력주입');
          const miHead = bEl('h3', 'card-title', `마력 주입 현황 (${magicItems.length}부위)`);
          const legend = bEl('div', 'mi-legend');
          [
            ['최상', 'mi-t1'],
            ['상', 'mi-t2'],
            ['중', 'mi-t3'],
            ['하', 'mi-t4'],
            ['최하', 'mi-t5'],
          ].forEach(([lbl, cls]) => legend.appendChild(bEl('span', `mi-grade-pill ${cls}`, lbl)));
          miHead.appendChild(legend);
          miCard.appendChild(miHead);

          const MI_OPT_P = { 1: 0.045, 2: 0.070, 3: 0.105, 4: 0.180, 5: 0.600 };
          const MI_OPT_S = { 1: 4.0, 2: 3.0, 3: 1.5, 4: 0.7, 5: 0.0 };
          const MI_GRD_P = { 1: 0.055, 2: 0.105, 3: 0.240, 4: 0.280, 5: 0.320 };
          const MI_GRD_S = { 1: 3.5, 2: 2.5, 3: 1.0, 4: 0.4, 5: 0.0 };
          const MI_SCORE_DIST = (() => {
            const ld = new Map();
            for (let ot = 1; ot <= 5; ot++) {
              for (let gt = 1; gt <= 5; gt++) {
                const sc = Math.round((MI_OPT_S[ot] + MI_GRD_S[gt]) * 10);
                ld.set(sc, (ld.get(sc) || 0) + MI_OPT_P[ot] * MI_GRD_P[gt]);
              }
            }
            let d = new Map([[0, 1]]);
            for (let k = 0; k < 3; k++) {
              const nd = new Map();
              for (const [s1, p1] of d.entries()) {
                for (const [s2, p2] of ld.entries()) {
                  nd.set(s1 + s2, (nd.get(s1 + s2) || 0) + p1 * p2);
                }
              }
              d = nd;
            }
            return [...d.entries()];
          })();

          const calcMagicTier = (lines) => {
            let t1 = 0;
            let t2Plus = 0;
            let optT2Plus = 0;
            let totalScoreInt = 0;
            for (const ln of lines || []) {
              const st = ln.statText || '';
              let ot = 5;
              if (/스킬\s*위력/.test(st)) ot = 1;
              else if (/스킬\s*피해/.test(st)) ot = 2;
              else if (/기본\s*공격력/.test(st)) ot = 3;
              else if (/힘|민첩|지능/.test(st)) ot = 4;
              const gt = ln.cls === 'mi-t1' ? 1 : ln.cls === 'mi-t2' ? 2 : ln.cls === 'mi-t3' ? 3 : ln.cls === 'mi-t4' ? 4 : 5;
              if (ot === 1) t1++;
              if (ot <= 2) { t2Plus++; optT2Plus++; }
              if (gt === 1) t1++;
              if (gt <= 2) t2Plus++;
              totalScoreInt += Math.round((MI_OPT_S[ot] + MI_GRD_S[gt]) * 10);
            }
            let pAtLeast = 0;
            for (const [s, p] of MI_SCORE_DIST) {
              if (s >= totalScoreInt) pAtLeast += p;
            }
            const rolls = 1 / Math.max(1e-9, Math.min(1, pAtLeast));
            const isBis = t2Plus >= 6;
            const isStrongReroll = t2Plus >= 3 && (t1 >= 2 || optT2Plus >= 2);
            let tier = 'C';
            let cls = 'tier-c';
            if (isBis || rolls >= 5000) { tier = 'SSS'; cls = 'tier-sss'; }
            else if (rolls >= 1000) { tier = 'SS'; cls = 'tier-ss'; }
            else if (rolls >= 150) { tier = 'S'; cls = 'tier-s'; }
            else if (rolls >= 15) { tier = 'A'; cls = 'tier-a'; }
            else if (rolls >= 3) { tier = 'B'; cls = 'tier-b'; }
            // 최상 2개 단독 등 발사대(애매)/재주입은 B 이하로 제한
            if (!isBis && !isStrongReroll && ['SSS', 'SS', 'S', 'A'].includes(tier)) {
              tier = 'B';
              cls = 'tier-b';
            }
            return { tier, cls };
          };

          const miGrid = bEl('div', 'mi-grid');
          for (const { item, mi, isRelic } of magicItems) {
            const box = bEl('div', `mi-slot-box ${isRelic ? 'is-relic' : 'is-acc'}`);
            const top = bEl('div', 'mi-slot-top');
            const left = bEl('div', 'mi-slot-left');
            if (item.Icon) {
              const ic = document.createElement('img');
              ic.src = item.Icon;
              ic.alt = item.Type;
              ic.className = 'mi-slot-icon';
              left.appendChild(ic);
            }
            left.appendChild(bEl('span', `mi-kind-tag ${isRelic ? 'relic' : 'acc'}`, isRelic ? '보구' : '장신구'));
            left.appendChild(bEl('strong', 'mi-slot-type', item.Type));
            top.appendChild(left);

            const rightBadges = bEl('div', 'mi-slot-right');
            const mt = calcMagicTier(mi.lines);
            rightBadges.appendChild(bEl('span', `mi-tier-badge ${mt.cls}`, mt.tier));
            rightBadges.appendChild(
              bEl(
                'span',
                `mi-phase-badge ${mi.phase >= 8 ? 'high' : mi.phase >= 4 ? 'mid' : ''}`,
                `위상 ${mi.phase}단계`
              )
            );
            top.appendChild(rightBadges);
            box.appendChild(top);

            if (mi.baseEffect) {
              box.appendChild(bEl('div', 'mi-base-effect', mi.baseEffect));
            }

            const linesWrap = bEl('div', 'mi-lines');
            for (const ln of mi.lines) {
              const row = bEl('div', 'mi-line-row');
              row.appendChild(bEl('span', `mi-grade-pill ${ln.cls}`, ln.grade));
              row.appendChild(bEl('span', `mi-line-stat ${ln.cls}`, ln.statText));
              if (ln.valText) row.appendChild(bEl('strong', `mi-line-val ${ln.cls}`, ln.valText));
              linesWrap.appendChild(row);
            }
            box.appendChild(linesWrap);
            miGrid.appendChild(box);
          }
          miCard.appendChild(miGrid);
          betaContent.appendChild(miCard);
        }

        renderEquipGroup('장비 (슬롯 재련 · 연마)', gearList, false, 'hone', '재련');
        renderEquipGroup('보구 · 장신구 · 특수 (마력 주입 · 연마)', accList, true, 'infusion', '마력주입');
      }

      // 6) 스킬 + DamageGem / HasteGem 통합
      if (Array.isArray(d.combatSkills) && d.combatSkills.length) {
        const skillTypeLabel = (st) => {
          if (st === 1) return '초각성 스킬';
          if (st === 100) return '각성기';
          if (st === 101) return '초각성기';
          if (st === 102) return '특수';
          return '';
        };

        const renderSkillSection = (title, list) => {
          if (!list.length) return;
          const sCard = bEl('section', 'card');
          tagSection(sCard, 'skills', '스킬');
          sCard.appendChild(bEl('h3', 'card-title', `${title} (${list.length}개)`));
          const sGrid = bEl('div', 'grid-2');
          for (const s of list) {
            const box = bEl('div', 'item-card');
            box.style.alignItems = 'flex-start';
            const iconBox = bEl('div', 'icon-box');
            if (s.Icon) {
              const img = document.createElement('img');
              img.src = s.Icon;
              iconBox.appendChild(img);
            }
            iconBox.appendChild(bEl('span', 'icon-badge', `Lv.${s.Level}`));
            box.appendChild(iconBox);
            const body = bEl('div', 'item-body');
            const nameLine = bEl('div', 'item-name');
            nameLine.appendChild(document.createTextNode(s.Name + ' '));
            const stLbl = skillTypeLabel(s.SkillType);
            if (stLbl) nameLine.appendChild(bEl('span', 'badge gold', stLbl));
            body.appendChild(nameLine);
            if (s.Type) body.appendChild(bEl('div', 'item-type', s.Type));

            const tripods = (s.Tripods || []).filter((t) => t.IsSelected);
            if (tripods.length) {
              const tWrap = bEl('div', 'skill-tripods');
              for (const t of tripods) {
                const chip = bEl('span', 'tripod-chip');
                if (t.Icon) {
                  const ti = document.createElement('img');
                  ti.src = t.Icon;
                  chip.appendChild(ti);
                }
                chip.appendChild(document.createTextNode(t.Name));
                attachTip(chip, t.Name, t.Tooltip);
                tWrap.appendChild(chip);
              }
              body.appendChild(tWrap);
            }

            const sGems = [];
            if (s.DamageGem) sGems.push({ label: '피해', cls: 'gem-damage', gem: s.DamageGem });
            if (s.HasteGem) sGems.push({ label: '가속', cls: 'gem-haste', gem: s.HasteGem });
            if (sGems.length) {
              const gWrap = bEl('div', 'skill-tripods');
              for (const sg of sGems) {
                const chip = bEl('span', `tripod-chip ${sg.cls}`);
                if (sg.gem.Icon) {
                  const gi = document.createElement('img');
                  gi.src = sg.gem.Icon;
                  chip.appendChild(gi);
                }
                chip.appendChild(document.createTextNode(`${sg.label} ${gemLvl(sg.gem.Level)}`));
                attachTip(chip, `${sg.label} · ${sg.gem.Name}`, sg.gem.Tooltip);
                gWrap.appendChild(chip);
              }
              body.appendChild(gWrap);
            }
            box.appendChild(body);
            attachTip(box, s.Name, s.Tooltip);
            sGrid.appendChild(box);
          }
          sCard.appendChild(sGrid);
          betaContent.appendChild(sCard);
        };

        const normalActive = d.combatSkills.filter(
          (s) => s.SkillType === 0 && (s.Level > 1 || s.DamageGem || s.HasteGem || (s.Tripods || []).some((t) => t.IsSelected))
        );
        const hyperSkills = d.combatSkills.filter((s) => s.SkillType === 1);
        const awakenings = d.combatSkills.filter((s) => s.SkillType === 100 || s.SkillType === 101);
        const specialSkills = d.combatSkills.filter((s) => s.SkillType === 102);

        renderSkillSection('전투 스킬', normalActive);
        renderSkillSection('초각성 스킬', hyperSkills);
        renderSkillSection('각성기 · 초각성기', awakenings);
        renderSkillSection('특수 스킬', specialSkills);

        const gems = [];
        for (const s of d.combatSkills) {
          if (s.DamageGem) gems.push({ slot: '피해', cls: 'gem-damage', skill: s.Name, gem: s.DamageGem });
          if (s.HasteGem) gems.push({ slot: '가속', cls: 'gem-haste', skill: s.Name, gem: s.HasteGem });
        }
        gems.sort((a, b) => {
          const lvDiff = Number(b.gem?.Level || 0) - Number(a.gem?.Level || 0);
          if (lvDiff !== 0) return lvDiff;
          if (a.slot !== b.slot) return a.slot === '피해' ? -1 : 1;
          return String(a.skill || '').localeCompare(String(b.skill || ''), 'ko');
        });
        if (gems.length) {
          const gCard = bEl('section', 'card');
          tagSection(gCard, 'gems', '보석');
          gCard.appendChild(bEl('h3', 'card-title', `장착 보석 (${gems.length}개 · combat-skills 기반)`));
          const gGrid = bEl('div', 'grid-3');
          for (const g of gems) {
            const box = bEl('div', 'item-card');
            const iconBox = bEl('div', `icon-box grade-${g.gem.Grade || ''}`);
            if (g.gem.Icon) {
              const img = document.createElement('img');
              img.src = g.gem.Icon;
              iconBox.appendChild(img);
            }
            iconBox.appendChild(bEl('span', 'icon-badge', gemLvl(g.gem.Level)));
            box.appendChild(iconBox);
            const body = bEl('div', 'item-body');
            body.appendChild(bEl('div', 'item-type', `${g.slot} 슬롯 · ${g.gem.Grade || ''}`));
            body.appendChild(bEl('div', 'item-name', g.skill));
            body.appendChild(bEl('div', 'item-sub', g.gem.Name));
            box.appendChild(body);
            attachTip(box, `${g.skill} (${g.slot})`, g.gem.Tooltip);
            gGrid.appendChild(box);
          }
          gCard.appendChild(gGrid);
          betaContent.appendChild(gCard);
        }
      }

      // 7) 아바타 (3단 쇼케이스: 좌측 목록 · 중앙 캐릭터 · 우측 염색 정보)
      if (Array.isArray(d.avatars) || d.profiles?.CharacterImage) {
        const avatarSlots = [
          { label: '무기 아바타', match: (a) => a.Type === '무기 아바타' && !a.IsInner },
          { label: '무기 덧입기 아바타', match: (a) => a.Type === '무기 아바타' && a.IsInner },
          { label: '상의 아바타', match: (a) => a.Type === '상의 아바타' && !a.IsInner },
          { label: '상의 덧입기 아바타', match: (a) => a.Type === '상의 아바타' && a.IsInner },
          { label: '하의 아바타', match: (a) => a.Type === '하의 아바타' && !a.IsInner },
          { label: '하의 덧입기 아바타', match: (a) => a.Type === '하의 아바타' && a.IsInner },
          { label: '머리 아바타', match: (a) => a.Type === '머리 아바타' && !a.IsInner },
          { label: '머리 덧입기 아바타', match: (a) => a.Type === '머리 아바타' && a.IsInner },
          { label: '얼굴1 아바타', match: (a) => a.Type === '얼굴1 아바타' },
          { label: '얼굴2 아바타', match: (a) => a.Type === '얼굴2 아바타' },
          { label: '악기 아바타', match: (a) => a.Type === '악기 아바타' },
          { label: '이동 효과 아바타', match: (a) => a.Type === '이동 효과' || a.Type === '이동 효과 아바타' },
        ];

        const avList = Array.isArray(d.avatars) ? d.avatars : [];
        const matchedSet = new Set();
        const resolved = avatarSlots.map((slot) => {
          const found = avList.find((a) => !matchedSet.has(a) && slot.match(a));
          if (found) matchedSet.add(found);
          return { label: slot.label, item: found || null };
        });

        // 염색 정보 파싱
        const parseDyes = (item) => {
          if (!item?.Tooltip) return [];
          const dyes = [];
          try {
            const tip = JSON.parse(item.Tooltip);
            for (const v of Object.values(tip)) {
              if (!v || v.type !== 'ItemPartBox') continue;
              const h = String(v.value?.Element_000 || '');
              const body = String(v.value?.Element_001 || '');
              if (!/염색/.test(h) && !/부위/.test(body)) continue;
              const hexMatches = [...body.matchAll(/#([0-9a-fA-F]{6})/g)].map((m) => `#${m[1].toUpperCase()}`);
              const parts = body.split(/<br\s*\/?>/i);
              parts.forEach((line, idx) => {
                const hexM = line.match(/#([0-9a-fA-F]{6})/);
                if (!hexM && !/부위/.test(line)) return;
                const cleanLine = line.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                const sheenM = cleanLine.match(/(\d+%)/);
                const partM = cleanLine.match(/(부위\s*\d+)/);
                if (hexM) {
                  dyes.push({
                    part: partM ? partM[1].replace(/\s+/g, '') : `부위${idx + 1}`,
                    hex: `#${hexM[1].toUpperCase()}`,
                    sheen: sheenM ? sheenM[1] : '기본값',
                  });
                }
              });
              if (!dyes.length && hexMatches.length) {
                hexMatches.forEach((hex, idx) => dyes.push({ part: `부위${idx + 1}`, hex, sheen: '기본값' }));
              }
            }
          } catch {}
          return dyes;
        };

        const dyedItems = avList
          .map((item) => ({ item, dyes: parseDyes(item) }))
          .filter((x) => x.dyes.length > 0);

        const avCard = bEl('section', 'card beta-avatar-section');
        tagSection(avCard, 'avatar', '아바타');
        avCard.appendChild(bEl('h3', 'card-title', `아바타 목록 (${avList.length}개)`));

        const layout = bEl('div', 'avatar-showcase');

        // 좌: 슬롯 리스트
        const leftCol = bEl('div', 'avatar-slot-list');
        for (const r of resolved) {
          const row = bEl('div', `avatar-slot-row ${r.item ? '' : 'empty'}`);
          if (r.item) {
            const ib = bEl('div', `avatar-mini-icon grade-${r.item.Grade || ''}`);
            if (r.item.Icon) {
              const img = document.createElement('img');
              img.src = r.item.Icon;
              ib.appendChild(img);
            }
            row.appendChild(ib);
            const info = bEl('div', 'avatar-slot-info');
            info.appendChild(bEl('div', 'avatar-slot-type', r.label));
            info.appendChild(bEl('div', `avatar-slot-name grade-text-${r.item.Grade || ''}`, r.item.Name));
            row.appendChild(info);
            attachTip(row, r.item.Name, r.item.Tooltip);
          } else {
            row.appendChild(bEl('div', 'avatar-mini-icon empty-icon', '-'));
            const info = bEl('div', 'avatar-slot-info');
            info.appendChild(bEl('div', 'avatar-slot-type', r.label));
            info.appendChild(bEl('div', 'avatar-slot-name muted', '-'));
            row.appendChild(info);
          }
          leftCol.appendChild(row);
        }
        layout.appendChild(leftCol);

        // 중앙: 캐릭터 이미지
        const centerCol = bEl('div', 'avatar-center-stage');
        if (d.profiles?.CharacterImage) {
          const img = document.createElement('img');
          img.src = d.profiles.CharacterImage;
          img.alt = d.profiles.CharacterName || '캐릭터';
          img.className = 'avatar-full-img';
          centerCol.appendChild(img);
        } else {
          centerCol.appendChild(bEl('span', 'portrait-placeholder', '캐릭터 이미지 없음'));
        }
        layout.appendChild(centerCol);

        // 우: 염색 정보
        const rightCol = bEl('div', 'avatar-dye-panel');
        rightCol.appendChild(bEl('div', 'avatar-dye-title', `🎨 염색 정보 (${dyedItems.length}개)`));
        if (!dyedItems.length) {
          rightCol.appendChild(bEl('div', 'avatar-dye-empty', '염색된 아바타가 없습니다.'));
        } else {
          for (const entry of dyedItems) {
            const box = bEl('div', 'dye-item-card');
            const head = bEl('div', 'dye-item-head');
            if (entry.item.Icon) {
              const ib = bEl('div', `avatar-mini-icon grade-${entry.item.Grade || ''}`);
              const img = document.createElement('img');
              img.src = entry.item.Icon;
              ib.appendChild(img);
              head.appendChild(ib);
            }
            const hInfo = bEl('div', 'avatar-slot-info');
            const tLine = bEl('div', 'avatar-slot-type');
            tLine.appendChild(document.createTextNode(entry.item.Type + ' '));
            if (entry.item.IsInner) tLine.appendChild(bEl('span', 'badge', '덧입기'));
            hInfo.appendChild(tLine);
            hInfo.appendChild(bEl('div', `avatar-slot-name grade-text-${entry.item.Grade || ''}`, entry.item.Name));
            head.appendChild(hInfo);
            box.appendChild(head);

            for (const dye of entry.dyes) {
              const dr = bEl('div', 'dye-part-row');
              dr.appendChild(bEl('span', 'dye-part-name', dye.part));
              const sw = bEl('span', 'dye-swatch');
              sw.style.background = dye.hex;
              dr.appendChild(sw);
              const hexBtn = bEl('button', 'dye-hex-btn', dye.hex);
              hexBtn.type = 'button';
              hexBtn.title = '클릭하여 색상 코드 복사';
              hexBtn.addEventListener('click', () => {
                navigator.clipboard?.writeText(dye.hex);
                hexBtn.textContent = '복사됨!';
                setTimeout(() => (hexBtn.textContent = dye.hex), 900);
              });
              dr.appendChild(hexBtn);
              dr.appendChild(bEl('span', 'dye-sheen', dye.sheen));
              box.appendChild(dr);
            }
            rightCol.appendChild(box);
          }
        }
        layout.appendChild(rightCol);

        avCard.appendChild(layout);
        betaContent.appendChild(avCard);
      }

      // 7.5) 【효과 영수증】 + 단일 스킬 예상 데미지 계산기 (조건부 하/중/상 서포터)
      if (d.profiles || d.equipment || d.engravings || d.arkGrid || d.combatSkills) {
        const receipt = {
          baseAtkFlat: 0,
          baseAtkPct: 0,
          atkFlat: 0,
          atkPct: 0,
          atkAmp: 0,
          mainStat: 0,
          addDmgPct: 0,
          evoDmgPct: 0,
          dmgIncPct: 0,
          bossDmgPct: 0,
          allDmgPct: 0,
          skillDmgPct: 0,
          skillPowerPct: 0,
          critRatePct: 0,
          critDmgPct: 0,
          critResReducePct: 0,
          cdrPct: 0,
          atkSpdPct: 0,
          moveSpdPct: 0,
          hpFlat: 0,
          manaFlat: 0,
          stigmaPct: 0,
          allyAtkPct: 0,
          allyDmgPct: 0,
        };

        const addMatch = (text, regex, key) => {
          for (const m of text.matchAll(regex)) {
            const val = parseFloat(String(m[1]).replace(/,/g, ''));
            if (Number.isFinite(val)) receipt[key] += val;
          }
        };

        const collectFromText = (raw) => {
          const clean = String(raw || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
          addMatch(clean, /기본\s*공격력\s*\+?([\d,.]+)%/g, 'baseAtkPct');
          addMatch(clean, /기본\s*공격력\s*\+([\d,]+)(?!\s*%)/g, 'baseAtkFlat');
          addMatch(clean, /공격\s*증폭력\s*\+([\d,]+)/g, 'atkAmp');
          addMatch(clean, /(?<!기본\s)공격력\s*\+?([\d,.]+)%/g, 'atkPct');
          addMatch(clean, /(?<!기본\s)공격력\s*\+([\d,]+)(?!\s*%)/g, 'atkFlat');
          addMatch(clean, /추가\s*피해\s*\+?([\d,.]+)%/g, 'addDmgPct');
          addMatch(clean, /진화형\s*피해\s*\+?([\d,.]+)%/g, 'evoDmgPct');
          addMatch(clean, /적에게\s*주는\s*피해가?\s*\+?([\d,.]+)%/g, 'dmgIncPct');
          addMatch(clean, /모든\s*피해량\s*\+?([\d,.]+)%/g, 'allDmgPct');
          addMatch(clean, /보스\s*피해\s*\+?([\d,.]+)%/g, 'bossDmgPct');
          addMatch(clean, /스킬\s*피해\s*\+?([\d,.]+)%/g, 'skillDmgPct');
          addMatch(clean, /스킬\s*위력\s*\+?([\d,.]+)%/g, 'skillPowerPct');
          addMatch(clean, /치명타\s*적중률[이가]?\s*(?:추가로\s*)?\+?([\d,.]+)%/g, 'critRatePct');
          addMatch(clean, /치명타\s*피해[가량이]*\s*\+?([\d,.]+)%/g, 'critDmgPct');
          addMatch(clean, /치명타\s*저항률[이가]?\s*([\d,.]+)%\s*감소/g, 'critResReducePct');
          addMatch(clean, /재사용\s*대기시간\s*([\d,.]+)%\s*감소/g, 'cdrPct');
          addMatch(clean, /공격\s*속도[가]?\s*\+?([\d,.]+)%/g, 'atkSpdPct');
          addMatch(clean, /이동\s*속도[가]?\s*\+?([\d,.]+)%/g, 'moveSpdPct');
          addMatch(clean, /생명\s*활성력\s*\+([\d,]+)/g, 'hpFlat');
          addMatch(clean, /최대\s*마나\s*\+?([\d,]+)/g, 'manaFlat');
          addMatch(clean, /낙인력\s*\+?([\d,.]+)%/g, 'stigmaPct');
          addMatch(clean, /아군\s*공격\s*강화\s*\+?([\d,.]+)%/g, 'allyAtkPct');
          addMatch(clean, /아군\s*피해\s*강화\s*\+?([\d,.]+)%/g, 'allyDmgPct');
        };

        // 1) profiles.Stats에서 공격력/치명 추출
        const profileAtk = parseNum(d.profiles?.Stats?.find((s) => s.Type === '공격력')?.Value || 0);
        const profileCrit = parseNum(d.profiles?.Stats?.find((s) => s.Type === '치명')?.Value || 0);
        if (profileCrit > 0) receipt.critRatePct += profileCrit * 0.03578;

        // 2) 장비 / 장신구 툴팁 수집
        for (const item of d.equipment || []) {
          try {
            const tip = JSON.parse(item.Tooltip || '{}');
            for (const v of Object.values(tip)) {
              if (!v) continue;
              if (v.type === 'ItemPartBox' && v.value?.Element_001) collectFromText(v.value.Element_001);
              else if (typeof v.value === 'string') collectFromText(v.value);
            }
          } catch {}
        }

        // 3) 각인 효과 수집 (스택형 풀스택 + 백/헤드/차지/홀딩 조건부 지원)
        let adrenAtkPerStack = 0;
        let adrenMaxStacks = 0;
        const parsedEngravings = [];
        let engBaseDmgMult = 1;
        for (const ef of d.engravings?.Effects || []) {
          const desc = String(ef.Description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
          const eName = ef.Name || '';
          if (/아드레날린/.test(eName)) {
            const perM = desc.match(/공격력이\s*([\d,.]+)%/);
            const maxM = desc.match(/최대\s*(\d+)\s*중첩/);
            const critM = desc.match(/치명타\s*적중률이\s*추가로\s*([\d,.]+)%/);
            if (perM) adrenAtkPerStack = parseFloat(perM[1]);
            if (maxM) adrenMaxStacks = parseInt(maxM[1], 10);
            if (perM && maxM) receipt.atkPct += adrenAtkPerStack * adrenMaxStacks;
            if (critM) receipt.critRatePct += parseFloat(critM[1]);
          } else if (/예리한\s*둔기/.test(eName)) {
            const cdM = desc.match(/치명타\s*피해[가량이]*\s*([\d,.]+)%/);
            if (cdM) receipt.critDmgPct += parseFloat(cdM[1]);
          } else if (/원한/.test(eName)) {
            const bm = desc.match(/주는\s*피해[가량이]*\s*([\d,.]+)%/);
            if (bm) {
              const val = parseFloat(bm[1]);
              engBaseDmgMult *= 1 + val / 100;
              parsedEngravings.push({ name: '원한', kind: 'always', pct: val });
            }
          } else if (/기습의\s*대가/.test(eName)) {
            const baseM = desc.match(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
            const backM = desc.match(/백\s*어택\s*성공\s*시\s*피해[가량이]*\s*(?:추가로\s*)?([\d,.]+)%\s*(?:추가로\s*)?증가/);
            if (baseM) {
              engBaseDmgMult *= 1 + parseFloat(baseM[1]) / 100;
              parsedEngravings.push({ name: '기습(기본)', kind: 'always', pct: parseFloat(baseM[1]) });
            }
            if (backM) parsedEngravings.push({ name: '기습(백어택)', kind: 'back', pct: parseFloat(backM[1]) });
          } else if (/결투의\s*대가/.test(eName)) {
            const baseM = desc.match(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
            const headM = desc.match(/헤드\s*어택\s*성공\s*시\s*피해[가량이]*\s*(?:추가로\s*)?([\d,.]+)%\s*(?:추가로\s*)?증가/);
            if (baseM) {
              engBaseDmgMult *= 1 + parseFloat(baseM[1]) / 100;
              parsedEngravings.push({ name: '결투(기본)', kind: 'always', pct: parseFloat(baseM[1]) });
            }
            if (headM) parsedEngravings.push({ name: '결투(헤드어택)', kind: 'head', pct: parseFloat(headM[1]) });
          } else if (/타격의\s*대가/.test(eName)) {
            const baseM = desc.match(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
            const hitM = desc.match(/백\s*어택\s*및\s*헤드\s*어택[^.]{0,30}?피해[가량이]*\s*(?:추가로\s*)?([\d,.]+)%\s*(?:추가로\s*)?증가/);
            if (baseM) {
              engBaseDmgMult *= 1 + parseFloat(baseM[1]) / 100;
              parsedEngravings.push({ name: '타대(기본)', kind: 'always', pct: parseFloat(baseM[1]) });
            }
            if (hitM) parsedEngravings.push({ name: '타대(비방향)', kind: 'nonpos', pct: parseFloat(hitM[1]) });
          } else if (/슈퍼\s*차지/.test(eName)) {
            const dm = desc.match(/피해[가량이]*\s*([\d,.]+)%\s*증가/);
            if (dm) parsedEngravings.push({ name: '슈퍼 차지', kind: 'charge', pct: parseFloat(dm[1]) });
          } else if (/속전속결/.test(eName)) {
            const dm = desc.match(/피해[가량이]*\s*([\d,.]+)%\s*증가/);
            if (dm) parsedEngravings.push({ name: '속전속결', kind: 'holdcast', pct: parseFloat(dm[1]) });
          } else if (/돌격대장|질량\s*증가|저주받은\s*인형|안정된\s*상태|바리케이드|에테르\s*포식자/.test(eName)) {
            const dm = desc.match(/피해[가량이]*\s*([\d,.]+)%\s*증가/);
            if (dm) {
              const val = parseFloat(dm[1]);
              engBaseDmgMult *= 1 + val / 100;
              parsedEngravings.push({ name: eName, kind: 'always', pct: val });
            }
            const am = desc.match(/공격력이\s*([\d,.]+)%\s*증가/);
            if (am) receipt.atkPct += parseFloat(am[1]);
          } else {
            collectFromText(ef.Description || '');
          }
        }
        const engDmgMult = engBaseDmgMult;

        // 3.5) 전직업 아크 패시브 Styles 정밀 파서 + 분화/특수 래퍼 스킬 확장
        const getSkillTypeTag = (sk) => {
          if (!sk?.Tooltip) return '';
          try {
            const tip = JSON.parse(sk.Tooltip);
            return String(tip.Element_001?.value?.level || '').replace(/<[^>]+>/g, ' ').replace(/[\[\]]/g, '').replace(/\s+/g, ' ').trim();
          } catch {
            return '';
          }
        };
        const className = d.profiles?.CharacterClassName || '';
        const skillMatchesType = (sk, tok) => {
          const t = String(tok || '').trim();
          if (!t) return false;
          if (t === '전체' || t === '모든') return sk?.SkillType !== 101;
          if (t === '차원술사' && className === '차원술사') return sk?.SkillType !== 101;
          const tag = getSkillTypeTag(sk);
          return !!tag && tag.includes(t);
        };
        const expandedSkills = (() => {
          const list = Array.isArray(d.combatSkills) ? [...d.combatSkills] : [];
          const hasKwonwang = (d.arkPassive?.Styles || []).some((s) => s.IsLearned && /권왕파천무/.test(s.Name || ''));
          if (hasKwonwang) {
            const wIdx = list.findIndex((s) => /권왕십이식/.test(s.Name || '') && !/[:：]/.test(s.Name || ''));
            if (wIdx !== -1) {
              const w = list[wIdx];
              const base = {
                Level: w.Level || 1,
                Icon: w.Icon || '',
                SkillType: 102,
                DamageGem: w.DamageGem || null,
                HasteGem: w.HasteGem || null,
                Tripods: [],
                Tooltip: w.Tooltip || '',
                _isVirtualBranch: true,
                _baseDmgMissing: true,
              };
              const branches = [];
              if (!list.some((s) => /권왕십이식\s*[:：]\s*낙화/.test(s.Name || ''))) branches.push({ ...base, Name: '권왕십이식 : 낙화' });
              if (!list.some((s) => /권왕십이식\s*[:：]\s*풍랑/.test(s.Name || ''))) branches.push({ ...base, Name: '권왕십이식 : 풍랑' });
              if (branches.length) list.splice(wIdx + 1, 0, ...branches);
            }
          }
          return list;
        })();

        const arkStyles = {
          globalDmgMults: [],
          globalAtkPct: 0,
          globalCritPct: 0,
          globalCritDmgPct: 0,
          globalAtkSpdPct: 0,
          typedBonuses: [],
          namedBonuses: [],
          perSecCdr: 0,
          notes: [],
        };
        const allSkillNamesForStyles = expandedSkills.map((s) => s.Name).filter((n) => n && n.length >= 2);
        for (const sty of (d.arkPassive?.Styles || []).filter((s) => s.IsLearned)) {
          let clean = '';
          try {
            const tip = JSON.parse(sty.Tooltip || '{}');
            clean = String(tip.Element_002?.value || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          } catch {
            clean = String(sty.Tooltip || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          }
          if (!clean) continue;
          const styName = sty.Name || '';
          if (/일격필살\s*I\b|일격필살\s*II\b/.test(styName)) {
            const m = clean.match(/구슬\s*당[^.]{0,20}?([\d,.]+)%\s*(?:더\s*)?증가/);
            if (m) {
              const hasExtraOrb = (d.arkPassive?.Styles || []).some((s) => s.IsLearned && /구슬\s*증가/.test(s.Name || ''));
              const extraOrbs = hasExtraOrb ? 3 : 2;
              const pct = parseFloat(m[1]) * extraOrbs;
              arkStyles.typedBonuses.push({ name: `${styName} (추가 ${extraOrbs}구슬)`, types: ['오의'], kind: 'dmg', pct, requireFullStack: true });
              arkStyles.notes.push(`${styName}: 오의 스킬 +${pct.toFixed(1)}% (구슬 ${extraOrbs}개 추가 소모 기준)`);
            }
            continue;
          }
          if (/구슬의\s*축복/.test(styName)) {
            const m = clean.match(/오의\s*스킬\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
            if (m) arkStyles.typedBonuses.push({ name: styName, types: ['오의'], kind: 'dmg', pct: parseFloat(m[1]) });
            const zm = clean.match(/다음\s*사용하는\s*오의\s*스킬의\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
            if (zm) {
              arkStyles.typedBonuses.push({ name: '구슬의 축복 Z버프 (아덴)', types: ['오의'], kind: 'dmg', pct: parseFloat(zm[1]), requireIdentity: true });
              arkStyles.notes.push(`구슬의 축복 Z버프(아덴 ON): 오의 스킬 +${zm[1]}%`);
            }
            continue;
          }
          if (/라이플\s*냉각/.test(styName)) {
            const cdM = clean.match(/([\d.]+)\s*초\s*감소/);
            if (cdM) arkStyles.perSecCdr = parseFloat(cdM[1]);
            arkStyles.notes.push(`라이플 냉각 (${arkStyles.perSecCdr}초/초 쿨감)`);
          }
          if (/일발필중/.test(styName)) {
            const m = clean.match(/최대\s*([\d,.]+)%\s*증가/);
            if (m) {
              const pct = parseFloat(m[1]);
              arkStyles.namedBonuses.push({ name: `${styName} (20스택)`, skillPattern: '로즈 블로섬', kind: 'dmg', pct, requireFullStack: true });
              arkStyles.notes.push(`일발필중: 로즈 블로섬 +${pct}% (20스택)`);
            }
            continue;
          }
          if (/권왕파천무/.test(styName)) {
            arkStyles.namedBonuses.push({ name: '권왕파천무 (낙화 치적)', skillPattern: '권왕십이식 : 낙화', kind: 'crit', pct: 15 });
            arkStyles.namedBonuses.push({ name: '권왕파천무 (충격 100기준)', skillPattern: '권왕십이식 : 낙화', kind: 'dmg', pct: 400, requireFullStack: true });
            arkStyles.notes.push('권왕파천무: 낙화 분화 (치적 +15%, 충격에너지 100 기준 +400%)');
            continue;
          }
          if (/권왕십이식\s*[:：]\s*풍랑/.test(styName)) {
            const gM = clean.match(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
            if (gM) arkStyles.globalDmgMults.push({ name: styName, pct: parseFloat(gM[1]) });
            arkStyles.namedBonuses.push({ name: '풍랑 치적', skillPattern: '권왕십이식 : 풍랑', kind: 'crit', pct: 15 });
            arkStyles.namedBonuses.push({ name: '풍랑 (충격 100기준)', skillPattern: '권왕십이식 : 풍랑', kind: 'dmg', pct: 400, requireFullStack: true });
            arkStyles.notes.push('풍랑 분화 (전역 +8%, 치적 +15%, 충격에너지 100 기준 +400%)');
            continue;
          }
          if (/권왕십이식\s*[:：]\s*낙화\s*강화/.test(styName)) {
            const m = clean.match(/피해[가량이]*\s*([\d,.]+)%\s*증가/);
            if (m) {
              arkStyles.namedBonuses.push({ name: styName, skillPattern: '권왕십이식 : 낙화', kind: 'dmg', pct: parseFloat(m[1]) });
              arkStyles.notes.push(`낙화 강화: 낙화 +${m[1]}%`);
            }
            continue;
          }
          if (/충격\s*발산/.test(styName)) {
            const m = clean.match(/피해[가량이]*\s*([\d,.]+)%\s*증가/);
            if (m) {
              arkStyles.typedBonuses.push({ name: `${styName} (풀스택)`, types: ['충격'], kind: 'dmg', pct: parseFloat(m[1]), requireFullStack: true });
              arkStyles.notes.push(`충격 발산: 충격 스킬 +${m[1]}% (풀스택)`);
            }
            continue;
          }
          if (/마력\s*충전/.test(styName)) {
            const m = clean.match(/공격력이\s*([\d,.]+)%\s*증가/);
            if (m) {
              arkStyles.globalAtkPct += parseFloat(m[1]);
              arkStyles.notes.push(`마력 충전: 공격력 +${m[1]}%`);
            }
            continue;
          }
          if (/응집되는\s*마력/.test(styName)) {
            const perM = clean.match(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
            const maxM = clean.match(/최대\s*(\d+)\s*중첩/);
            if (perM && maxM) {
              const total = parseFloat(perM[1]) * parseInt(maxM[1], 10);
              arkStyles.globalDmgMults.push({ name: `${styName} (${maxM[1]}스택)`, pct: total });
              arkStyles.notes.push(`마력 가속 ${maxM[1]}스택: +${total}%`);
            }
            const tail = clean.split('중첩 시')[1] || '';
            const tailM = tail.match(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
            if (tailM) arkStyles.globalDmgMults.push({ name: styName, pct: parseFloat(tailM[1]) });
            continue;
          }
          if (/침식/.test(styName) && /혼돈\s*결정/.test(clean)) {
            const gM = clean.match(/^[^.]*적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
            if (gM) arkStyles.globalDmgMults.push({ name: styName, pct: parseFloat(gM[1]) });
            const stackM = clean.match(/1\s*스택당\s*([가-힣]+)\s*스킬의\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
            const cntM = clean.match(/(\d+)\s*회\s*획득/);
            if (stackM && cntM) {
              const pct = parseFloat(stackM[2]) * parseInt(cntM[1], 10);
              arkStyles.typedBonuses.push({ name: `${styName} (${cntM[1]}스택)`, types: [stackM[1]], kind: 'dmg', pct, requireFullStack: true });
              arkStyles.notes.push(`혼돈 결정 ${cntM[1]}스택: ${stackM[1]} 스킬 +${pct.toFixed(1)}%`);
            }
            continue;
          }
          if (/처형식/.test(styName)) {
            const m = clean.match(/블러드\s*제노사이드의\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
            if (m) {
              arkStyles.namedBonuses.push({ name: styName, skillPattern: '블러드 제노사이드', kind: 'dmg', pct: parseFloat(m[1]) });
              arkStyles.notes.push(`처형식: 블러드 제노사이드 +${m[1]}%`);
            }
            continue;
          }
          for (const rawSent of clean.split(/(?<=[.!?])\s+/)) {
            const sent = rawSent.trim();
            if (!sent || /무력화\s*피해|마나\s*소모|실드량|보호막|받는\s*피해|기본\s*공격|수라결\s*기본|피격/.test(sent)) continue;
            let matchedNamed = false;
            for (const sName of allSkillNamesForStyles) {
              if (/[:：]/.test(sName)) continue;
              const esc = sName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const dm = sent.match(new RegExp(`${esc}(?:의)?\\s*(?:스킬(?:의)?\\s*)?피해[가량이]*\\s*([\\d,.]+)%\\s*(?:추가로\\s*)?증가`));
              if (dm) {
                arkStyles.namedBonuses.push({ name: styName, skillPattern: sName, kind: 'dmg', pct: parseFloat(dm[1]) });
                matchedNamed = true;
              }
              const cm = sent.match(new RegExp(`${esc}(?:의)?\\s*치명타\\s*적중률[이가]*\\s*([\\d,.]+)%\\s*(?:추가로\\s*)?증가`));
              if (cm) {
                arkStyles.namedBonuses.push({ name: styName, skillPattern: sName, kind: 'crit', pct: parseFloat(cm[1]) });
                matchedNamed = true;
              }
            }
            if (matchedNamed) continue;
            let cTD = false, cTC = false, cTCD = false;
            for (const m of sent.matchAll(/([가-힣]+)(?:\s*및\s*([가-힣]+))?\s*스킬(?:의|로)?\s*(?:적에게\s*주는\s*)?피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
              const types = [m[1], m[2]].filter(Boolean);
              if (types.some((t) => /^(전체|모든)$/.test(t))) arkStyles.globalDmgMults.push({ name: styName, pct: parseFloat(m[3]) });
              else arkStyles.typedBonuses.push({ name: styName, types, kind: 'dmg', pct: parseFloat(m[3]) });
              cTD = true;
            }
            for (const m of sent.matchAll(/([가-힣]+)(?:\s*및\s*([가-힣]+))?\s*스킬(?:의)?\s*치명타\s*적중률[이가]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
              arkStyles.typedBonuses.push({ name: styName, types: [m[1], m[2]].filter(Boolean), kind: 'crit', pct: parseFloat(m[3]) });
              cTC = true;
            }
            for (const m of sent.matchAll(/([가-힣]+)(?:\s*및\s*([가-힣]+))?\s*스킬(?:의)?\s*치명타\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
              arkStyles.typedBonuses.push({ name: styName, types: [m[1], m[2]].filter(Boolean), kind: 'critDmg', pct: parseFloat(m[3]) });
              cTCD = true;
            }
            if (!cTD) {
              const cleanedNoAwak = sent.replace(/각성기[^.]{0,20}피해[가량이]*\s*[\d,.]+%\s*증가/g, '');
              for (const m of cleanedNoAwak.matchAll(/적에게\s*주는\s*(?:모든\s*)?피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
                arkStyles.globalDmgMults.push({ name: styName, pct: parseFloat(m[1]) });
              }
              for (const m of cleanedNoAwak.matchAll(/모든\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
                if (!/적에게\s*주는\s*모든/.test(cleanedNoAwak)) arkStyles.globalDmgMults.push({ name: styName, pct: parseFloat(m[1]) });
              }
            }
            if (!cTC) {
              for (const m of sent.matchAll(/(?<![가-힣]\s)치명타\s*적중률[이가]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
                arkStyles.globalCritPct += parseFloat(m[1]);
              }
            }
            if (!cTCD) {
              for (const m of sent.matchAll(/(?<![가-힣]\s)치명타\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
                arkStyles.globalCritDmgPct += parseFloat(m[1]);
              }
            }
            for (const m of sent.matchAll(/시전\s*속도[가]*\s*([\d,.]+)%\s*증가/g)) arkStyles.globalAtkSpdPct += parseFloat(m[1]);
          }
        }
        const arkStyleDmgPctEq = (arkStyles.globalDmgMults.reduce((acc, x) => acc * (1 + x.pct / 100), 1) - 1) * 100;
        const arkStyleCrit = arkStyles.globalCritPct;
        const arkStyleCritDmg = arkStyles.globalCritDmgPct;
        const arkCooldownPerSec = arkStyles.perSecCdr;
        const arkStyleNotes = arkStyles.notes;
        receipt.atkPct += arkStyles.globalAtkPct;
        receipt.atkSpdPct += arkStyles.globalAtkSpdPct;
        receipt.dmgIncPct += (engDmgMult - 1) * 100 + arkStyleDmgPctEq;
        receipt.critRatePct += arkStyleCrit;
        receipt.critDmgPct += arkStyleCritDmg;

        // 4) 아크 그리드 효과 수집 (Effects + 질서/혼돈 해·달·별 코어 스킬명별/트포별/유형별/전역 정밀 분리)
        for (const ef of d.arkGrid?.Effects || []) {
          collectFromText(ef.Tooltip || '');
        }
        const sortedAllSkillNames = [...new Set(expandedSkills.map((s) => s.Name).filter((n) => n && n.length >= 2))].sort((a, b) => b.length - a.length);
        const arkGridParsed = {
          atkFlat: 0,
          atkPct: 0,
          dmgIncPct: 0,
          bossDmgPct: 0,
          critHitDmgIncPct: 0,
          typedRules: [],
          skillRules: [],
          summary: [],
        };
        for (const sl of d.arkGrid?.Slots || []) {
          const pt = Number(sl.Point || 0);
          if (!pt || !sl.Tooltip) continue;
          let body = '';
          try {
            const tip = JSON.parse(sl.Tooltip);
            for (const v of Object.values(tip)) {
              if (!v || v.type !== 'ItemPartBox') continue;
              const h = String(v.value?.Element_000 || '').replace(/<[^>]+>/g, ' ').trim();
              if (/코어\s*옵션/.test(h)) {
                body = String(v.value?.Element_001 || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').trim();
                break;
              }
            }
          } catch {}
          if (!body) continue;
          const blocks = body.split(/(?=\[\d+P\])/);
          const activeTexts = [];
          for (const blk of blocks) {
            const m = blk.match(/^\[(\d+)P\]\s*([\s\S]*)/);
            if (m && Number(m[1]) <= pt) activeTexts.push(m[2].trim());
          }
          if (!activeTexts.length) continue;
          const coreLabel = `${sl.Name?.split(':')[1]?.trim() || sl.Name} ${pt}P`;
          arkGridParsed.summary.push(`${sl.Name?.split(':')[0]?.trim() || sl.Name} ${pt}P`);
          for (const txt of activeTexts) {
            for (const rawLine of txt.split(/\n+|(?<=[.!?])\s+/)) {
              const line = rawLine.trim();
              if (!line) continue;
              if (/^※|화상의\s*피해량|전용$|활성화\s*필요|경직\s*면역|마나\s*소모|실드|보호막|공격\s*속도\s*증가량의/.test(line) && !/피해량이?\s*[\d,.]+%\s*(증가|감소)/.test(line)) continue;
              const bodyLine = line.replace(/^'[^']+'\s*:\s*/, '');
              const tpCondMatch = bodyLine.match(/'([^']+)'\s*트라이포드\s*적용\s*시/);
              const reqTripod = tpCondMatch ? tpCondMatch[1].trim() : null;

              const matchedSkills = [];
              let scanStr = bodyLine;
              for (const sName of sortedAllSkillNames) {
                if (scanStr.includes(sName)) {
                  matchedSkills.push(sName);
                  scanStr = scanStr.split(sName).join(' __SK__ ');
                }
              }
              const clauses = bodyLine.split(/(?:하지만|그러나|,\s*그리고)\s*/);
              let handledBySkill = false;
              for (const clause of clauses) {
                const cSkills = [];
                let cScan = clause;
                for (const sName of sortedAllSkillNames) {
                  if (cScan.includes(sName)) {
                    cSkills.push(sName);
                    cScan = cScan.split(sName).join(' __SK__ ');
                  }
                }
                const targetSkills = cSkills.length ? cSkills : (clauses.length === 1 ? matchedSkills : []);
                if (!targetSkills.length) continue;
                const cdM = clause.match(/재사용\s*대기시간이?\s*([\d,.]+)\s*초\s*감소/);
                if (cdM) {
                  for (const sName of targetSkills) {
                    arkGridParsed.skillRules.push({ skillName: sName, tripod: reqTripod, kind: 'cdr', val: parseFloat(cdM[1]), source: coreLabel });
                  }
                }
                for (const m of clause.matchAll(/치명타(?:로)?\s*(?:적중\s*)?시\s*적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?(증가|감소)/g)) {
                  const val = parseFloat(m[1]) * (m[2] === '감소' ? -1 : 1);
                  for (const sName of targetSkills) {
                    arkGridParsed.skillRules.push({ skillName: sName, tripod: reqTripod, kind: 'critHitDmg', val, source: coreLabel });
                  }
                  handledBySkill = true;
                }
                const cNoCrit = clause.replace(/치명타(?:로)?\s*(?:적중\s*)?시\s*적에게\s*주는\s*피해[가량이]*\s*[\d,.]+%\s*(?:추가로\s*)?(?:증가|감소)/g, '');
                for (const m of cNoCrit.matchAll(/(?:적에게\s*주는\s*)?피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?(증가|감소)/g)) {
                  const val = parseFloat(m[1]) * (m[2] === '감소' ? -1 : 1);
                  for (const sName of targetSkills) {
                    arkGridParsed.skillRules.push({ skillName: sName, tripod: reqTripod, kind: 'dmg', val, source: coreLabel });
                  }
                  handledBySkill = true;
                }
              }
              if (handledBySkill) continue;

              let handledType = false;
              for (const m of bodyLine.matchAll(/([가-힣]+)\s*스킬[이가의]*\s*치명타(?:로)?\s*(?:적중\s*)?시\s*적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?(증가|감소)/g)) {
                arkGridParsed.typedRules.push({ types: [m[1]], kind: 'critHitDmg', pct: parseFloat(m[2]) * (m[3] === '감소' ? -1 : 1), source: coreLabel });
                handledType = true;
              }
              for (const m of bodyLine.matchAll(/([가-힣]+)\s*스킬(?:의)?\s*치명타\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?(증가|감소)/g)) {
                arkGridParsed.typedRules.push({ types: [m[1]], kind: 'critDmg', pct: parseFloat(m[2]) * (m[3] === '감소' ? -1 : 1), source: coreLabel });
                handledType = true;
              }
              for (const m of bodyLine.matchAll(/([가-힣]+)\s*스킬(?:의)?\s*(?:적에게\s*주는\s*)?피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?(증가|감소)/g)) {
                arkGridParsed.typedRules.push({ types: [m[1]], kind: 'dmg', pct: parseFloat(m[2]) * (m[3] === '감소' ? -1 : 1), source: coreLabel });
                handledType = true;
              }
              if (handledType) continue;

              for (const m of bodyLine.matchAll(/공격력이\s*([\d,]+)\s*증가/g)) arkGridParsed.atkFlat += parseNum(m[1]);
              for (const m of bodyLine.matchAll(/추가로\s*([\d,]+)\s*증가/g)) arkGridParsed.atkFlat += parseNum(m[1]);
              for (const m of bodyLine.matchAll(/공격력이\s*([\d,.]+)%\s*증가/g)) arkGridParsed.atkPct += parseFloat(m[1]);
              for (const m of bodyLine.matchAll(/치명타\s*시\s*적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
                arkGridParsed.critHitDmgIncPct += parseFloat(m[1]);
              }
              for (const m of bodyLine.matchAll(/보스\s*이상\s*적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
                arkGridParsed.bossDmgPct += parseFloat(m[1]);
              }
              const cleanGen = bodyLine
                .replace(/치명타\s*시\s*적에게\s*주는\s*피해[가량이]*\s*[\d,.]+%\s*(?:추가로\s*)?증가/g, '')
                .replace(/보스\s*이상\s*적에게\s*주는\s*피해[가량이]*\s*[\d,.]+%\s*(?:추가로\s*)?증가/g, '');
              for (const m of cleanGen.matchAll(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
                const val = parseFloat(m[1]);
                if (Number.isFinite(val)) arkGridParsed.dmgIncPct += val;
              }
            }
          }
        }
        receipt.atkFlat += arkGridParsed.atkFlat;
        receipt.atkPct += arkGridParsed.atkPct;
        receipt.bossDmgPct += arkGridParsed.bossDmgPct;
        receipt.dmgIncPct += arkGridParsed.dmgIncPct;
        const arkGridSummary = arkGridParsed.summary;
        const arkGridDmgIncPct = arkGridParsed.dmgIncPct;
        const arkGridCritHitDmgPct = arkGridParsed.critHitDmgIncPct;

        const applyArkGridToSkill = (sk) => {
          let mult = 1;
          let critDmgAdd = 0;
          let critHitDmgAdd = 0;
          let cdrFlat = 0;
          const labels = [];
          if (!sk) return { mult, critDmgAdd, critHitDmgAdd, cdrFlat, labels };
          const selectedTripods = new Set((sk.Tripods || []).filter((t) => t.IsSelected).map((t) => String(t.Name || '').trim()));
          for (const r of arkGridParsed.typedRules) {
            if (r.types.some((t) => skillMatchesType(sk, t))) {
              if (r.kind === 'dmg') mult *= 1 + r.pct / 100;
              else if (r.kind === 'critDmg') critDmgAdd += r.pct;
              else if (r.kind === 'critHitDmg') critHitDmgAdd += r.pct;
            }
          }
          for (const r of arkGridParsed.skillRules) {
            if (r.skillName !== sk.Name) continue;
            if (r.tripod && !selectedTripods.has(r.tripod)) continue;
            if (r.kind === 'dmg') {
              mult *= 1 + r.val / 100;
              labels.push(`${r.source} ${r.tripod ? `[${r.tripod}] ` : ''}${r.val >= 0 ? '+' : ''}${r.val}%`);
            } else if (r.kind === 'critHitDmg') {
              critHitDmgAdd += r.val;
              labels.push(`${r.source} 치명타적주피 ${r.val >= 0 ? '+' : ''}${r.val}%`);
            } else if (r.kind === 'cdr') {
              cdrFlat += r.val;
              labels.push(`${r.source} 쿨감-${r.val}s`);
            }
          }
          return { mult, critDmgAdd, critHitDmgAdd, cdrFlat, labels };
        };

        // 5) 스킬 보석(DamageGem/HasteGem) 공용 효과 수집
        for (const s of d.combatSkills || []) {
          for (const gem of [s.DamageGem, s.HasteGem]) {
            if (!gem?.Tooltip) continue;
            try {
              const tip = JSON.parse(gem.Tooltip);
              const shared = tip.Element_008?.value?.Element_001;
              if (shared) collectFromText(shared);
            } catch {}
          }
        }

        const receiptCard = bEl('section', 'card');
        tagSection(receiptCard, 'receipt', '효과 영수증 · DPS');
        receiptCard.appendChild(bEl('h3', 'card-title', '【효과 영수증】 & 단일 스킬 예상 데미지 계산기'));

        const split = bEl('div', 'receipt-split');

        // 좌: 영수증
        const recBox = bEl('div', 'receipt-box');
        recBox.appendChild(bEl('div', 'receipt-title', '【효과 영수증】'));
        const rows = [
          ['공격 증폭력', `+${Math.round(receipt.atkAmp).toLocaleString('ko-KR')}`, 'blue', receipt.atkAmp],
          ['공격력 (+)', `+${Math.round(receipt.atkFlat).toLocaleString('ko-KR')}`, 'blue', receipt.atkFlat],
          ['기본 공격력 (%)', `+${receipt.baseAtkPct.toFixed(2)}%`, 'blue', receipt.baseAtkPct],
          ['기본 공격력 (+)', `+${Math.round(receipt.baseAtkFlat).toLocaleString('ko-KR')}`, 'blue', receipt.baseAtkFlat],
          ['생명 활성력', `+${Math.round(receipt.hpFlat).toLocaleString('ko-KR')}`, 'blue', receipt.hpFlat],
          ['스킬 위력', `${receipt.skillPowerPct.toFixed(2)}%`, 'blue', receipt.skillPowerPct],
          ['스킬 피해', `${receipt.skillDmgPct.toFixed(2)}%`, 'blue', receipt.skillDmgPct],
          ['공격 속도', `+${receipt.atkSpdPct.toFixed(2)}%`, 'blue', receipt.atkSpdPct],
          ['이동 속도', `+${receipt.moveSpdPct.toFixed(2)}%`, 'blue', receipt.moveSpdPct],
          ['재사용 대기시간 감소', `${receipt.cdrPct.toFixed(2)}%`, 'blue', receipt.cdrPct],
          ['최대 마나', `+${Math.round(receipt.manaFlat)}`, 'blue', receipt.manaFlat],
          ['공격력 (%)', `+${receipt.atkPct.toFixed(2)}%`, 'red', receipt.atkPct],
          ['모든 피해량', `${receipt.allDmgPct.toFixed(2)}%`, 'red', receipt.allDmgPct],
          ['보스 피해', `${receipt.bossDmgPct.toFixed(2)}%`, 'red', receipt.bossDmgPct],
          ['적에게 주는 피해', `${receipt.dmgIncPct.toFixed(2)}%`, 'red', receipt.dmgIncPct],
          ['추가 피해', `${receipt.addDmgPct.toFixed(2)}%`, 'red', receipt.addDmgPct],
          ['진화형 피해', `${receipt.evoDmgPct.toFixed(2)}%`, 'red', receipt.evoDmgPct],
          ['치명타 저항률 감소', `${receipt.critResReducePct.toFixed(2)}%`, 'red', receipt.critResReducePct],
          ['치명타 적중률', `${receipt.critRatePct.toFixed(2)}%`, 'red', receipt.critRatePct],
          ...(receipt.critRatePct > 100
            ? [['↳ 다중 치명타 발생 확률', `${(receipt.critRatePct - 100).toFixed(2)}%`, 'red', 1]]
            : []),
          ['치명타 피해', `${receipt.critDmgPct.toFixed(2)}%`, 'red', receipt.critDmgPct],
          ['낙인력', `${receipt.stigmaPct.toFixed(2)}%`, 'green', receipt.stigmaPct],
          ['아군 공격 강화', `${receipt.allyAtkPct.toFixed(2)}%`, 'green', receipt.allyAtkPct],
          ['아군 피해 강화', `${receipt.allyDmgPct.toFixed(2)}%`, 'green', receipt.allyDmgPct],
        ].filter((r) => Math.abs(r[3]) > 0.001);

        for (const [k, v, cls] of rows) {
          const r = bEl('div', 'receipt-row');
          r.appendChild(bEl('span', 'receipt-k', k));
          r.appendChild(bEl('strong', `receipt-v ${cls}`, v));
          recBox.appendChild(r);
        }
        split.appendChild(recBox);

        // 우: 단일 스킬 예상 데미지 계산기 (풀스택 · 치/특/기/신 파라미터 · 1분 DPS · 조건부 쿨감)
        const calcBox = bEl('div', 'calc-box');
        calcBox.appendChild(bEl('div', 'receipt-title', '스킬 예상 데미지 & 1분 DPS 계산기'));

        const skillTypeTag = (st) => {
          if (st === 1) return '[초각성] ';
          if (st === 100) return '[각성기] ';
          if (st === 101) return '[초각성기] ';
          if (st === 102) return '[특수] ';
          return '';
        };
        const skillCandidates = expandedSkills.filter(
          (s) =>
            s.Level > 1 ||
            s.DamageGem ||
            s.HasteGem ||
            (s.Tripods || []).some((t) => t.IsSelected) ||
            s.SkillType === 102 ||
            s._isVirtualBranch
        );
        const defaultSkill =
          skillCandidates.find((s) => s._isVirtualBranch) ||
          skillCandidates.find((s) => s.DamageGem) ||
          skillCandidates[0];

        const supPresets = {
          none: { label: '노버프', atkBuff: 0, stigma: 0, allyDmg: 0, note: '솔플 / 버프 없음' },
          low: { label: '하 서폿', atkBuff: 20, stigma: 8, allyDmg: 6, note: '공증 +20% · 낙인 +8% · 아피강 +6%' },
          mid: { label: '중 서폿', atkBuff: 32, stigma: 10, allyDmg: 12, note: '공증 +32% · 낙인 +10% · 아피강 +12%' },
          high: { label: '상 서폿', atkBuff: 45, stigma: 12, allyDmg: 18, note: '공증 +45% · 낙인 +12% · 아피강 +18%' },
        };
        let activeSupKey = 'mid';

        // 아크 패시브 Stats 초기값 (치명/특화/기량/신속 포인트)
        const getStatPt = (name) => {
          const apSt = d.arkPassive?.Stats?.find((x) => x.Name === name);
          if (apSt) return Number(apSt.Point || 0);
          const pfSt = d.profiles?.Stats?.find((x) => x.Type === name);
          return pfSt ? Math.round(parseNum(pfSt.Value) / 100) : 0;
        };
        const basePts = {
          치명: getStatPt('치명'),
          특화: getStatPt('특화'),
          기량: getStatPt('기량'),
          신속: getStatPt('신속'),
        };
        const statPts = { ...basePts };

        let selectedSkillName = defaultSkill?.Name || '';
        const skillGrid = bEl('div', 'calc-skill-grid');
        skillGrid.setAttribute('role', 'group');
        skillGrid.setAttribute('aria-label', '분석할 스킬 선택');

        const selectedSkillLabel = bEl('div', 'calc-selected-skill');
        const formatSkillSummary = (sk) => {
          if (!sk) return '-';
          const parts = [`${skillTypeTag(sk.SkillType)}${sk.Name}`, `Lv.${sk.Level}`];
          if (sk.DamageGem) parts.push(`피해 ${gemLvl(sk.DamageGem.Level)}`);
          if (sk.HasteGem) parts.push(`가속 ${gemLvl(sk.HasteGem.Level)}`);
          return parts.join(' · ');
        };
        selectedSkillLabel.textContent = formatSkillSummary(defaultSkill);

        const skillBtns = [];
        for (const sk of skillCandidates) {
          const isSel = sk === defaultSkill;
          const btn = bEl('button', `calc-skill-btn ${isSel ? 'active' : ''}`);
          btn.type = 'button';
          btn.dataset.skillName = sk.Name;
          btn.setAttribute('aria-label', formatSkillSummary(sk));
          btn.setAttribute('aria-pressed', String(isSel));

          if (sk.Icon) {
            const img = document.createElement('img');
            img.src = sk.Icon;
            img.alt = sk.Name;
            img.loading = 'lazy';
            btn.appendChild(img);
          } else {
            btn.appendChild(bEl('span', 'calc-skill-fallback', String(sk.Name || '?').slice(0, 2)));
          }

          if (sk.DamageGem) {
            btn.appendChild(bEl('span', 'calc-skill-gem dmg', String(sk.DamageGem.Level || '').replace(/\D/g, '') || '피'));
          } else if (sk.HasteGem) {
            btn.appendChild(bEl('span', 'calc-skill-gem haste', String(sk.HasteGem.Level || '').replace(/\D/g, '') || '가'));
          }

          const tipLines = [
            `레벨: Lv.${sk.Level}`,
            ...(sk.DamageGem ? [`피해 보석: ${gemLvl(sk.DamageGem.Level)}`] : []),
            ...(sk.HasteGem ? [`가속 보석: ${gemLvl(sk.HasteGem.Level)}`] : []),
            ...((sk.Tripods || []).filter((t) => t.IsSelected).map((t) => `트포: ${t.Name}`)),
          ];
          btn.title = `${formatSkillSummary(sk)}${tipLines.length ? '\n' + tipLines.join('\n') : ''}`;
          if (typeof bindTooltip === 'function') {
            bindTooltip(btn, `${skillTypeTag(sk.SkillType)}${sk.Name}`, tipLines);
          }

          btn.addEventListener('click', () => {
            selectedSkillName = sk.Name;
            for (const b of skillBtns) {
              const on = b === btn;
              b.classList.toggle('active', on);
              b.setAttribute('aria-pressed', String(on));
            }
            selectedSkillLabel.textContent = formatSkillSummary(sk);
            renderCalc();
          });

          skillBtns.push(btn);
          skillGrid.appendChild(btn);
        }
        calcBox.appendChild(skillGrid);
        calcBox.appendChild(selectedSkillLabel);

        // 치명 / 특화 / 기량 / 신속 파라미터 입력 바
        const statBar = bEl('div', 'calc-param-grid');
        const statSumBadge = bEl('span', 'badge gold', '');
        const makePtInput = (label) => {
          const wrap = bEl('label', 'calc-param-item');
          wrap.appendChild(bEl('span', '', label));
          const inp = document.createElement('input');
          inp.type = 'number';
          inp.min = '0';
          inp.max = '40';
          inp.step = '1';
          inp.value = String(statPts[label]);
          inp.addEventListener('input', () => {
            statPts[label] = Math.max(0, Number(inp.value) || 0);
            renderCalc();
          });
          wrap.appendChild(inp);
          return wrap;
        };
        statBar.append(makePtInput('치명'), makePtInput('특화'), makePtInput('기량'), makePtInput('신속'));
        calcBox.appendChild(statBar);

        // 토글 & 조건부 쿨감 파라미터
        const optBar = bEl('div', 'calc-opt-row');
        const fullStackCb = document.createElement('input');
        fullStackCb.type = 'checkbox';
        fullStackCb.checked = true;
        const fullStackLbl = bEl('label', 'clear-toggle');
        fullStackLbl.append(fullStackCb, bEl('span', '', '풀스택 (아드6·20스택)'));

        const arkCb = document.createElement('input');
        arkCb.type = 'checkbox';
        arkCb.checked = true;
        const arkLbl = bEl('label', 'clear-toggle');
        arkLbl.append(arkCb, bEl('span', '', '아크 패시브 적용'));

        const flatCdWrap = bEl('label', 'calc-inline-num');
        flatCdWrap.appendChild(bEl('span', '', '조건부 쿨감(초):'));
        const flatCdInp = document.createElement('input');
        flatCdInp.type = 'number';
        flatCdInp.min = '0';
        flatCdInp.max = '20';
        flatCdInp.step = '0.5';
        // 사냥의 시간(건슬 사시) 기본값: 로즈 사용 시 2초 쿨감
        flatCdInp.value = d.arkPassive?.Title?.includes('사냥의 시간') ? '2' : '0';
        flatCdWrap.appendChild(flatCdInp);

        const perSecCdWrap = bEl('label', 'calc-inline-num');
        perSecCdWrap.appendChild(bEl('span', '', '지속 쿨감(초/초):'));
        const perSecCdInp = document.createElement('input');
        perSecCdInp.type = 'number';
        perSecCdInp.min = '0';
        perSecCdInp.max = '2';
        perSecCdInp.step = '0.05';
        perSecCdInp.value = String(arkCooldownPerSec || 0);
        perSecCdWrap.appendChild(perSecCdInp);

        // 아이덴티티(아덴) ON/OFF 토글 + 직업별 기본 참고 % (단일 스킬은 토글 적용, 전 스킬 1분 DPS는 항상 ON 기준)
        const hasExplicitIdentityStyle = arkStyles.typedBonuses.some((b) => b.requireIdentity) || arkStyles.namedBonuses.some((b) => b.requireIdentity);
        const getDefaultIdentityPct = (cls) => {
          if (hasExplicitIdentityStyle) return 0; // 아크 패시브 Z버프(구슬의 축복 등) 직접 반영 시 중복 방지
          if (['바드', '홀리나이트', '도화가', '발키리'].includes(cls)) return 0;
          if (['소울이터', '기공사'].includes(cls)) return 30;
          if (['브레이커', '슬레이어', '소서리스'].includes(cls)) return 25;
          if (['버서커', '데모닉', '스카우터', '블레이드', '리퍼'].includes(cls)) return 20;
          if (['건슬링어', '데빌헌터'].includes(cls)) return 0;
          return 15;
        };
        const identityCb = document.createElement('input');
        identityCb.type = 'checkbox';
        identityCb.checked = true;
        const identityLbl = bEl('label', 'clear-toggle');
        identityLbl.append(identityCb, bEl('span', '', '아덴 ON'));

        const idPctWrap = bEl('label', 'calc-inline-num');
        idPctWrap.appendChild(bEl('span', '', '아덴 증뎀(%):'));
        const idPctInp = document.createElement('input');
        idPctInp.type = 'number';
        idPctInp.min = '0';
        idPctInp.max = '100';
        idPctInp.step = '1';
        idPctInp.value = String(getDefaultIdentityPct(d.profiles?.CharacterClassName));
        idPctWrap.appendChild(idPctInp);

        optBar.append(fullStackLbl, arkLbl, identityLbl, idPctWrap, flatCdWrap, perSecCdWrap, statSumBadge);
        calcBox.appendChild(optBar);

        const supRow = bEl('div', 'filter-pills');
        supRow.style.marginTop = '4px';
        const supNote = bEl('p', 'message', '');
        supNote.style.marginTop = '2px';
        const resultArea = bEl('div', 'calc-result');

        const parseSkillGemDmg = (skill) => {
          const tip = skill?.DamageGem?.Tooltip;
          if (!tip) return 0;
          try {
            const parsed = JSON.parse(tip);
            const eff = String(parsed.Element_006?.value?.Element_001 || '').replace(/<[^>]+>/g, ' ');
            const m = eff.match(/피해량\s*([\d,.]+)%/);
            return m ? parseFloat(m[1]) : 0;
          } catch {
            return 0;
          }
        };

        const parseSkillGemCdr = (skill) => {
          const tip = skill?.HasteGem?.Tooltip;
          if (!tip) return 0;
          try {
            const parsed = JSON.parse(tip);
            const eff = String(parsed.Element_007?.value?.Element_001 || '').replace(/<[^>]+>/g, ' ');
            const m = eff.match(/재사용\s*대기시간\s*([\d,.]+)%\s*감소/);
            return m ? parseFloat(m[1]) : 0;
          } catch {
            return 0;
          }
        };

        const parseSkillAttackMeta = (sk) => {
          const meta = { atkType: 'none', isCharge: false, isHolding: false, isCasting: false };
          if (!sk?.Tooltip) return meta;
          let cleanAll = '';
          try {
            const tip = JSON.parse(sk.Tooltip);
            const titleName = String(tip.Element_001?.value?.name || '').replace(/<[^>]+>/g, ' ');
            if (/차지/.test(titleName)) meta.isCharge = true;
            if (/홀딩/.test(titleName)) meta.isHolding = true;
            if (/캐스팅/.test(titleName)) meta.isCasting = true;
            cleanAll = JSON.stringify(tip).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
          } catch {
            cleanAll = String(sk.Tooltip).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
          }
          if (/공격\s*타입\s*:\s*백\s*어택/.test(cleanAll)) meta.atkType = 'back';
          else if (/공격\s*타입\s*:\s*헤드\s*어택/.test(cleanAll)) meta.atkType = 'head';
          if (/차지\s*스킬|차징/.test(cleanAll)) meta.isCharge = true;
          if (/홀딩\s*스킬/.test(cleanAll)) meta.isHolding = true;
          if (/캐스팅\s*스킬/.test(cleanAll)) meta.isCasting = true;
          return meta;
        };

        const getConditionalEngAdjust = (sk) => {
          const meta = parseSkillAttackMeta(sk);
          let mult = 1;
          let critAdd = 0;
          const labels = [];
          if (meta.atkType === 'back') {
            mult *= 1.05;
            critAdd += 10;
            labels.push('백어택(+5%/치적+10%)');
          } else if (meta.atkType === 'head') {
            mult *= 1.2;
            labels.push('헤드어택(+20%)');
          }
          for (const eg of parsedEngravings) {
            if (eg.kind === 'always') continue;
            if (eg.kind === 'back' && meta.atkType === 'back') {
              mult *= 1 + eg.pct / 100;
              labels.push(`${eg.name}(+${eg.pct}%)`);
            } else if (eg.kind === 'head' && meta.atkType === 'head') {
              mult *= 1 + eg.pct / 100;
              labels.push(`${eg.name}(+${eg.pct}%)`);
            } else if (eg.kind === 'nonpos' && meta.atkType === 'none') {
              mult *= 1 + eg.pct / 100;
              labels.push(`${eg.name}(+${eg.pct}%)`);
            } else if (eg.kind === 'charge' && meta.isCharge) {
              mult *= 1 + eg.pct / 100;
              labels.push(`${eg.name}(+${eg.pct}%)`);
            } else if (eg.kind === 'holdcast' && (meta.isHolding || meta.isCasting)) {
              mult *= 1 + eg.pct / 100;
              labels.push(`${eg.name}(+${eg.pct}%)`);
            }
          }
          return { meta, mult, critAdd, labels };
        };

        const parseSkillTripodBonus = (skill) => {
          let dmgPct = 0;
          let extraHitMult = 1;
          let critPct = 0;
          let critDmgPct = 0;
          let cdrPct = 0;
          for (const t of skill?.Tripods || []) {
            if (!t.IsSelected || !t.Tooltip) continue;
            const clean = String(t.Tooltip).replace(/<[^>]+>/g, ' ');
            for (const m of clean.matchAll(/피해[가량]*\s*([\d,.]+)%\s*증가/g)) dmgPct += parseFloat(m[1]);
            for (const m of clean.matchAll(/기본\s*피해량의\s*([\d,.]+)%\s*(?:에\s*해당하는\s*)?추가\s*피해/g)) {
              extraHitMult *= 1 + parseFloat(m[1]) / 100;
            }
            for (const m of clean.matchAll(/치명타\s*적중률[이가]?\s*([\d,.]+)%\s*증가/g)) critPct += parseFloat(m[1]);
            for (const m of clean.matchAll(/치명타\s*피해[가량이]*\s*([\d,.]+)%\s*증가/g)) critDmgPct += parseFloat(m[1]);
            for (const m of clean.matchAll(/재사용\s*대기시간[이]?\s*([\d,.]+)%\s*감소/g)) cdrPct += parseFloat(m[1]);
          }
          return { dmgPct, extraHitMult, critPct, critDmgPct, cdrPct };
        };

        const parseSkillBaseDmg = (skill) => {
          if (!skill?.Tooltip) return 0;
          let body = '';
          try {
            const tip = JSON.parse(skill.Tooltip);
            for (const v of Object.values(tip)) {
              if (!v) continue;
              if (v.type === 'SingleTextBox' || v.type === 'MultiTextBox' || v.type === 'TooltipGroup') {
                const str = typeof v.value === 'string' ? v.value : JSON.stringify(v.value || '');
                const clean = str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                if (/[\d,]{4,}\s*의\s*(?:추가\s*)?피해/.test(clean)) {
                  body = clean;
                  break; // 현재 레벨 본문 박스만 사용
                }
              }
            }
          } catch {
            body = String(skill.Tooltip).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
          }
          if (!body) return 0;
          const perfectMatch = body.match(/퍼펙트\s*존\s*성공\s*시\s*([\d,]{4,})\s*의\s*(?:추가\s*)?피해/);
          if (perfectMatch) return parseNum(perfectMatch[1]);
          const listRe = /((?:\d{1,3}(?:,\d{3})+)(?:\s*,\s*\d{1,3}(?:,\d{3})+)*)\s*의\s*(?:추가\s*)?피해/g;
          let listSum = 0;
          const withoutList = body.replace(listRe, (_, nums) => {
            for (const n of nums.match(/\d{1,3}(?:,\d{3})+/g) || []) listSum += parseNum(n);
            return ' ';
          });
          const maxTotalMatch = withoutList.match(/(?:총|최대)\s*([\d,]{4,})\s*의\s*(?:추가\s*)?피해/);
          if (maxTotalMatch && listSum === 0) return parseNum(maxTotalMatch[1]);
          let total = listSum;
          const rest = withoutList.replace(/(\d+)\s*회[^.]{0,20}?각각\s*([\d,]{4,})\s*의\s*(?:추가\s*)?피해/g, (_, cnt, dmg) => {
            total += Number(cnt) * parseNum(dmg);
            return ' ';
          });
          for (const m of rest.matchAll(/([\d,]{4,})\s*의\s*(?:추가\s*)?피해/g)) {
            total += parseNum(m[1]);
          }
          return total;
        };

        const parseSkillBaseCd = (skill) => {
          if (!skill?.Tooltip) return 15;
          const clean = String(skill.Tooltip).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
          const mmss = clean.match(/재사용\s*대기시간\s*(\d+)\s*분\s*([\d.]+)?\s*초?/);
          if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2] || 0);
          const m = clean.match(/재사용\s*대기시간\s*([\d.]+)\s*초/);
          return m ? Number(m[1]) : 15;
        };

        const manualBaseWrap = bEl('label', 'calc-inline-num');
        manualBaseWrap.style.marginTop = '6px';
        manualBaseWrap.appendChild(bEl('span', '', 'API 기본 데미지 미제공 — 직접 입력:'));
        const manualBaseInp = document.createElement('input');
        manualBaseInp.type = 'number';
        manualBaseInp.min = '0';
        manualBaseInp.step = '100000';
        manualBaseInp.placeholder = '예: 12000000';
        manualBaseInp.style.width = '140px';
        manualBaseInp.addEventListener('input', () => renderCalc());
        manualBaseWrap.appendChild(manualBaseInp);
        manualBaseWrap.hidden = true;
        calcBox.appendChild(manualBaseWrap);

        const renderCalc = () => {
          const skill = skillCandidates.find((s) => s.Name === selectedSkillName) || defaultSkill;
          const sup = supPresets[activeSupKey];
          const useFullStack = fullStackCb.checked;
          const useArk = arkCb.checked;
          const totalPts = statPts.치명 + statPts.특화 + statPts.기량 + statPts.신속;
          statSumBadge.textContent = `특성 합 ${totalPts}pt`;
          supNote.textContent = `서포터 버프 가정: ${sup.note}`;
          resultArea.innerHTML = '';

          if (!skill) {
            resultArea.appendChild(bEl('div', 'message', '선택할 수 있는 전투 스킬이 없습니다.'));
            return;
          }

          const rawApiDmg = parseSkillBaseDmg(skill);
          manualBaseWrap.hidden = rawApiDmg > 0;
          const manualBaseVal = Math.max(0, Number(manualBaseInp.value) || 0);

          // 특정 스킬에 대한 아크 패시브(전역/유형별/이름별) 곱연산 배율 계산기
          const getSkillArkAdjust = (targetSkill, isIdentityOn = identityCb.checked) => {
            let mult = 1;
            let critAdd = 0;
            let critDmgAdd = 0;
            const appliedLabels = [];
            if (!useArk) return { mult, critAdd, critDmgAdd, appliedLabels };
            for (const gm of arkStyles.globalDmgMults) {
              mult *= 1 + gm.pct / 100;
            }
            for (const tb of arkStyles.typedBonuses) {
              if (tb.requireFullStack && !useFullStack) continue;
              if (tb.requireIdentity && !isIdentityOn) continue;
              if (tb.types.some((t) => skillMatchesType(targetSkill, t))) {
                if (tb.kind === 'dmg') {
                  mult *= 1 + tb.pct / 100;
                  appliedLabels.push(`${tb.name} +${tb.pct}%`);
                } else if (tb.kind === 'crit') {
                  critAdd += tb.pct;
                  appliedLabels.push(`${tb.name} 치적 +${tb.pct}%`);
                } else if (tb.kind === 'critDmg') {
                  critDmgAdd += tb.pct;
                  appliedLabels.push(`${tb.name} 치피 +${tb.pct}%`);
                }
              }
            }
            const tNorm = String(targetSkill.Name || '').replace(/\s+/g, '');
            for (const nb of arkStyles.namedBonuses) {
              if (nb.requireFullStack && !useFullStack) continue;
              if (nb.requireIdentity && !isIdentityOn) continue;
              if (tNorm.includes(String(nb.skillPattern || '').replace(/\s+/g, ''))) {
                if (nb.kind === 'dmg') {
                  mult *= 1 + nb.pct / 100;
                  appliedLabels.push(`${nb.name} +${nb.pct}%`);
                } else if (nb.kind === 'crit') {
                  critAdd += nb.pct;
                  appliedLabels.push(`${nb.name} 치적 +${nb.pct}%`);
                } else if (nb.kind === 'critDmg') {
                  critDmgAdd += nb.pct;
                  appliedLabels.push(`${nb.name} 치피 +${nb.pct}%`);
                }
              }
            }
            return { mult, critAdd, critDmgAdd, appliedLabels };
          };

          // 치명 / 특화 / 기량 / 신속 변화량 반영 (기본 포인트일 때는 1.00 유지 — 인게임 툴팁 중복 반영 방지)
          const deltaCritVal = (statPts.치명 - basePts.치명) * 100;
          const specScale = 1 + (statPts.특화 - basePts.특화) * 0.012;
          const dexScale = 1 + (statPts.기량 - basePts.기량) * 0.015;
          const swiftVal = statPts.신속 * 100;
          const swiftCdrPct = Math.min(40, swiftVal * 0.0215);

          // 풀스택 미체크 시 아드레날린 공격력/치적 차감, 각인/아크패시브는 모두 곱연산!
          const adjAtkPct = receipt.atkPct - (!useFullStack ? adrenAtkPerStack * adrenMaxStacks : 0) - (!useArk ? arkStyles.globalAtkPct : 0);
          const arkAdj = getSkillArkAdjust(skill);
          const engCond = getConditionalEngAdjust(skill);

          const tripod = parseSkillTripodBonus(skill);
          const gemDmgPct = parseSkillGemDmg(skill);
          const gemCdrPct = parseSkillGemCdr(skill);

          // 공식 기반 공격력 계산
          const pureAtk = profileAtk > 0 ? profileAtk : 50000;
          const baseAtk = pureAtk * (1 + receipt.baseAtkPct / 100) + receipt.baseAtkFlat;
          const finalAtk = (baseAtk + receipt.atkFlat) * (1 + (adjAtkPct + sup.atkBuff) / 100);

          const rawTooltipDmg = rawApiDmg > 0 ? rawApiDmg : manualBaseVal > 0 ? manualBaseVal : pureAtk * 6.5;
          const scaledByAtk = rawTooltipDmg * (finalAtk / Math.max(pureAtk, 1));

          const tripodMult = (1 + tripod.dmgPct / 100) * tripod.extraHitMult;
          const gemMult = 1 + gemDmgPct / 100;
          const addMult = 1 + receipt.addDmgPct / 100;
          const evoMult = 1 + receipt.evoDmgPct / 100;
          const agSkill = applyArkGridToSkill(skill);
          const dmgIncMult = engDmgMult * engCond.mult * (1 + arkGridDmgIncPct / 100) * arkAdj.mult * agSkill.mult;
          const allBossMult =
            (1 + receipt.allDmgPct / 100) *
            (1 + receipt.bossDmgPct / 100) *
            (1 + receipt.skillPowerPct / 100) *
            (1 + receipt.skillDmgPct / 100) *
            specScale *
            dexScale;
          const supMult = (1 + sup.stigma / 100) * (1 + sup.allyDmg / 100);
          const idPct = Math.max(0, Number(idPctInp.value) || 0);
          const idMultSingle = identityCb.checked ? 1 + idPct / 100 : 1;
          const idMultAllDps = 1 + idPct / 100; // 전 스킬 1분 DPS는 항상 아덴 ON 기준

          const critHitDmgMult = 1 + (arkGridCritHitDmgPct + agSkill.critHitDmgAdd) / 100;
          const nonCritDmg = scaledByAtk * tripodMult * gemMult * addMult * evoMult * dmgIncMult * allBossMult * supMult * idMultSingle;
          const adjCritDmgPct = receipt.critDmgPct + tripod.critDmgPct + arkAdj.critDmgAdd + agSkill.critDmgAdd - (!useArk ? arkStyleCritDmg : 0);
          const critMult = 2 + adjCritDmgPct / 100;
          const critDmg = nonCritDmg * critMult * critHitDmgMult;
          const multiCritDmg = critDmg * 1.5;

          const baseCritRate = receipt.critRatePct + receipt.critResReducePct + tripod.critPct + arkAdj.critAdd + engCond.critAdd + deltaCritVal * 0.03578;
          const totalCritRate = Math.max(0, baseCritRate - (!useArk ? arkStyleCrit : 0) - (!useFullStack ? 20 : 0));
          const pCrit = Math.min(1, totalCritRate / 100);
          const multiCritRate = Math.max(0, totalCritRate - 100);
          const pMulti = Math.min(1, multiCritRate / 100);

          // 유효 쿨타임 & 1분 DPS (전부 적중 가정)
          const rawCd = parseSkillBaseCd(skill);
          const pctCdrMult = (1 - swiftCdrPct / 100) * (1 - gemCdrPct / 100) * (1 - tripod.cdrPct / 100);
          const flatCd = Math.max(0, Number(flatCdInp.value) || 0) + agSkill.cdrFlat;
          const perSecCd = Math.max(0, Number(perSecCdInp.value) || 0);
          const afterPctCd = Math.max(1, rawCd * pctCdrMult - flatCd);
          const effectiveCd = Math.max(1, afterPctCd / (1 + perSecCd));
          const castsPerMin = 60 / effectiveCd;

          const expectedHitDmg =
            (1 - pCrit) * nonCritDmg +
            pCrit * (1 - pMulti) * critDmg +
            pCrit * pMulti * multiCritDmg;
          const dps1Min = (expectedHitDmg * castsPerMin) / 60;

          const computeSkillMetrics = (targetSkill) => {
            const tp = parseSkillTripodBonus(targetSkill);
            const gDmgPct = parseSkillGemDmg(targetSkill);
            const gCdrPct = parseSkillGemCdr(targetSkill);
            const rawDmg = parseSkillBaseDmg(targetSkill);
            const baseDmg = rawDmg > 0 ? rawDmg : 0;

            const tArk = getSkillArkAdjust(targetSkill, true);
            const tEng = getConditionalEngAdjust(targetSkill);
            const tAg = applyArkGridToSkill(targetSkill);
            const scaled = baseDmg * (finalAtk / Math.max(pureAtk, 1));
            const tpMult = (1 + tp.dmgPct / 100) * tp.extraHitMult;
            const gMult = 1 + gDmgPct / 100;
            const dIncMult = engDmgMult * tEng.mult * (1 + arkGridDmgIncPct / 100) * tArk.mult * tAg.mult;

            const nc = scaled * tpMult * gMult * addMult * evoMult * dIncMult * allBossMult * supMult * idMultAllDps;
            const cDmgPct = receipt.critDmgPct + tp.critDmgPct + tArk.critDmgAdd + tAg.critDmgAdd - (!useArk ? arkStyleCritDmg : 0);
            const cMult = 2 + cDmgPct / 100;
            const cDmg = nc * cMult * (1 + (arkGridCritHitDmgPct + tAg.critHitDmgAdd) / 100);
            const mcDmg = cDmg * 1.5;

            const cRate = Math.max(0, receipt.critRatePct + receipt.critResReducePct + tp.critPct + tArk.critAdd + tEng.critAdd + deltaCritVal * 0.03578 - (!useArk ? arkStyleCrit : 0) - (!useFullStack ? 20 : 0));
            const pC = Math.min(1, cRate / 100);
            const mRate = Math.max(0, cRate - 100);
            const pM = Math.min(1, mRate / 100);

            const rCd = parseSkillBaseCd(targetSkill);
            const pCdrMult = (1 - swiftCdrPct / 100) * (1 - gCdrPct / 100) * (1 - tp.cdrPct / 100);
            const aPctCd = Math.max(1, rCd * pCdrMult - flatCd - tAg.cdrFlat);
            const effCd = Math.max(1, aPctCd / (1 + perSecCd));
            const casts = 60 / effCd;
            const expHit = (1 - pC) * nc + pC * (1 - pM) * cDmg + pC * pM * mcDmg;
            const dps = (expHit * casts) / 60;
            const total1Min = expHit * casts;
            return { skill: targetSkill, dps, total1Min, effCd, casts, nc, cDmg, mcDmg, cRate, mRate, expHit };
          };

          // 전체 스킬(일반 활성 + 초각성 스킬 + 특수 스킬) 1분 전체 DPS — 각성기/초각성기는 중복 장착 불가·장쿨이므로 제외
          const rotationSkills = skillCandidates.filter(
            (sk) => sk.SkillType !== 100 && sk.SkillType !== 101 && (sk.Level > 1 || sk.DamageGem || sk.HasteGem || sk.SkillType === 102)
          );
          const allMetrics = rotationSkills
            .map((sk) => computeSkillMetrics(sk))
            .filter((m) => m.dps > 0)
            .sort((a, b) => b.dps - a.dps);
          const totalAllDps = allMetrics.reduce((sum, m) => sum + m.dps, 0);
          const totalAll1Min = allMetrics.reduce((sum, m) => sum + m.total1Min, 0);
          const topShareText = allMetrics
            .slice(0, 5)
            .map((m) => `${m.skill.Name} ${totalAllDps > 0 ? ((m.dps / totalAllDps) * 100).toFixed(0) : 0}%`)
            .join(' · ');

          const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
          const fmtKorDmg = (n) => {
            const v = Math.max(0, Math.round(n));
            const eok = Math.floor(v / 100000000);
            const man = Math.floor((v % 100000000) / 10000);
            const cheon = Math.floor((v % 10000) / 1000);
            const rest = v % 1000;
            const parts = [];
            if (eok > 0) parts.push(`${eok.toLocaleString('ko-KR')}억`);
            if (man > 0) parts.push(`${man.toLocaleString('ko-KR')}만`);
            if (cheon > 0) parts.push(`${cheon}천`);
            if (!parts.length) return `${rest}`;
            return parts.join(' ');
          };
          const cards = [
            ['치명타 확률', `${Math.min(100, totalCritRate).toFixed(1)}%${multiCritRate > 0 ? ` (다중 ${multiCritRate.toFixed(1)}%)` : ''}`, 'gold'],
            ['일반 데미지', fmtKorDmg(nonCritDmg), ''],
            ['치명타 데미지', fmtKorDmg(critDmg), 'crit'],
            ['다중(치치명타) 데미지', fmtKorDmg(multiCritDmg), 'multi'],
            ['선택 스킬 1분 DPS', fmtKorDmg(dps1Min), 'dps'],
            ['유효 쿨타임 / 1분 횟수', `${effectiveCd.toFixed(1)}초 / ${castsPerMin.toFixed(1)}회`, ''],
            ['전 스킬 1분 전체 DPS', fmtKorDmg(totalAllDps), 'dps'],
            ['전 스킬 1분 총 누적 딜', fmtKorDmg(totalAll1Min), 'gold'],
          ];
          const kGrid = bEl('div', 'calc-kpi-grid');
          for (const [k, v, cls] of cards) {
            const box = bEl('div', `calc-kpi ${cls}`);
            box.appendChild(bEl('span', 'beta-kv-k', k));
            box.appendChild(bEl('strong', 'calc-kpi-val', v));
            kGrid.appendChild(box);
          }
          resultArea.appendChild(kGrid);

          const breakdown = bEl('div', 'calc-breakdown');
          [
            `최종 공격력: ${fmt(finalAtk)} (기준 ${fmt(pureAtk)} × 기본공증 ${(1 + receipt.baseAtkPct / 100).toFixed(2)} × 공증 ${(1 + (adjAtkPct + sup.atkBuff) / 100).toFixed(2)})`,
            `피해 배율(곱연산): 트포 ×${tripodMult.toFixed(2)} · 보석 ×${gemMult.toFixed(2)} · 추피 ×${addMult.toFixed(2)} · 진피 ×${evoMult.toFixed(2)} · 적주피/각인/아크 ×${dmgIncMult.toFixed(2)}`,
            `특성/서폿/아덴: 특화 ×${specScale.toFixed(2)} · 기량 ×${dexScale.toFixed(2)} · 서폿 ×${supMult.toFixed(2)} · 아덴(단일 ${identityCb.checked ? 'ON' : 'OFF'}) ×${idMultSingle.toFixed(2)} / 전체DPS 항상 ×${idMultAllDps.toFixed(2)} · 치피 ×${critMult.toFixed(2)}`,
            `쿨타임: 기본 ${rawCd}s → 신속-${swiftCdrPct.toFixed(1)}% · 가속보석-${gemCdrPct.toFixed(1)}% · 트포-${tripod.cdrPct.toFixed(1)}% · 조건부-${flatCd}s · 지속-${perSecCd}s/s = ${effectiveCd.toFixed(2)}s`,
            ...(rawApiDmg <= 0
              ? [`⚠️ API 기본 데미지 미제공 스킬 — ${manualBaseVal > 0 ? `직접 입력값 ${fmt(manualBaseVal)}` : `임시 추정값(공격력×6.5 = ${fmt(pureAtk * 6.5)})`} 사용 중`]
              : []),
            ...(engCond.labels.length ? [`조건부 공격/각인 적용: ${engCond.labels.join(' · ')}`] : []),
            ...(arkAdj.appliedLabels.length ? [`선택 스킬(${skill.Name}) 아크 패시브 전용 적용: ${arkAdj.appliedLabels.join(' · ')}`] : []),
            ...(topShareText ? [`1분 전체 DPS 기여도 TOP 5 (각성기/초각성기 제외 ${allMetrics.length}개 스킬): ${topShareText}`] : []),
            ...(arkGridSummary.length ? [`아크 그리드 활성(운명 포함): ${arkGridSummary.join(' · ')} (전역 치명타적주피 +${arkGridCritHitDmgPct.toFixed(2)}%${agSkill.labels.length ? ` · 선택 스킬 전용: ${agSkill.labels.join(' / ')}` : ''})`] : []),
            ...(arkStyleNotes.length ? [`아크 패시브 감지: ${arkStyleNotes.join(', ')}`] : []),
          ].forEach((line) => breakdown.appendChild(bEl('div', '', line)));
          resultArea.appendChild(breakdown);
        };

        for (const [key, info] of Object.entries(supPresets)) {
          const btn = bEl('button', `pill ${key === activeSupKey ? 'active' : ''}`, info.label);
          btn.type = 'button';
          btn.addEventListener('click', () => {
            activeSupKey = key;
            supRow.querySelectorAll('.pill').forEach((b) => b.classList.toggle('active', b === btn));
            renderCalc();
          });
          supRow.appendChild(btn);
        }
        fullStackCb.addEventListener('change', renderCalc);
        arkCb.addEventListener('change', renderCalc);
        identityCb.addEventListener('change', renderCalc);
        idPctInp.addEventListener('input', renderCalc);
        flatCdInp.addEventListener('input', renderCalc);
        perSecCdInp.addEventListener('input', renderCalc);
        calcBox.appendChild(supRow);
        calcBox.appendChild(supNote);
        calcBox.appendChild(resultArea);
        renderCalc();

        split.appendChild(calcBox);
        receiptCard.appendChild(split);
        betaContent.appendChild(receiptCard);
      }

      // 9) 원본 응답 상태 요약 (관리자 전용, 수집형 탭은 상단 원정대 공유 띠로 이동해 제거)
      if (window.authState?.isAdmin) {
        const rawCard = bEl('section', 'card');
        tagSection(rawCard, 'apistatus', 'API 상태');
        rawCard.appendChild(bEl('h3', 'card-title', 'API 섹션별 상태'));
        const sGrid = bEl('div', 'status-grid');
        for (const [k, m] of Object.entries(meta)) {
          const cell = bEl('div', 'status-cell');
          cell.appendChild(bEl('span', '', k));
          cell.appendChild(bEl('span', `badge ${m.status === 'ok' ? 'green' : m.status === 'null' ? '' : 'warn'}`, m.status));
          sGrid.appendChild(cell);
        }
        rawCard.appendChild(sGrid);
        betaContent.appendChild(rawCard);
      }

      betaContent.classList.remove('is-loading');
      applyBetaSubtabs();
    } catch (err) {
      if (reqId !== loadReqSeq) return;
      betaContent.classList.remove('is-loading');
      // 이전 캐릭터 화면 및 덱 선택은 그대로 유지하고 오류 문구만 표시
      showBetaStatus(`조회 오류 (${target}): ${err.message}`, true);
    }
  }

  if (betaForm) {
    betaForm.addEventListener('submit', (e) => {
      e.preventDefault();
      loadBetaRoster(betaInput.value);
    });
  }

  // ==================== 캐릭터별 상황 (전체 공개 + 검색) ====================
  const betaRaidContent = document.getElementById('beta-raid-content');
  const betaRaidMsg = document.getElementById('beta-raid-msg');
  const betaRaidRefresh = document.getElementById('beta-raid-refresh');
  const betaRaidSearch = document.getElementById('beta-raid-search');
  const betaRaidMemberFilter = document.getElementById('beta-raid-member-filter');
  let cachedPoolChars = [];
  let cachedRunsMap = new Map();
  let cachedActiveCount = 0;
  let cachedPartiesCount = 0;

  const RAID_CHECKS = [
    { label: '벨가르딘 나메', ilvl: 1790, cp: 8800 },
    { label: '벨가르딘 마스터', ilvl: 1765, cp: 5700 },
    { label: '벨가르딘 하드', ilvl: 1740, cp: 3400 },
    { label: '세르카 나메', ilvl: 1765, cp: 6900 },
    { label: '세르카 마스터', ilvl: 1740, cp: 4400 },
    { label: '세르카 하드', ilvl: 1715, cp: 2650 },
    { label: '성당 마스터', ilvl: 1740, cp: 3900 },
    { label: '성당 하드', ilvl: 1715, cp: 2350 },
  ];

  function qualifies(char, check) {
    const ilvl = parseNum(char.item_avg_level);
    if (ilvl < check.ilvl) return false;
    const cp = char.combat_power ? parseNum(char.combat_power) : null;
    if (cp !== null && cp > 0 && cp < check.cp) return false;
    return true;
  }

  async function renderBetaRaid() {
    if (!betaRaidContent) return;
    betaRaidContent.innerHTML = '';
    betaRaidMsg.textContent = '최신 멤버/파티 데이터 분석 중...';

    try {
      const wk = typeof getClientWeekKey === 'function' ? getClientWeekKey() : '';
      const [mRes, pRes] = await Promise.all([
        fetch('/api/members', { cache: 'no-store' }),
        fetch(`/api/parties?week=${encodeURIComponent(wk)}`, { cache: 'no-store' }),
      ]);
      const members = mRes.ok ? (await mRes.json()).members || [] : [];
      const parties = pRes.ok ? (await pRes.json()).parties || [] : [];
      const activeMembers = members.filter((m) => m.is_active !== false);

      const runsMap = new Map();
      for (const p of parties) {
        for (const s of p.slots || []) {
          runsMap.set(s.character_name, (runsMap.get(s.character_name) || 0) + 1);
        }
      }

      const poolChars = [];
      for (const m of activeMembers) {
        for (const c of m.characters || []) {
          if (parseNum(c.item_avg_level) >= 1700) {
            poolChars.push({ ...c, nickname: m.nickname, role: typeof guessRole === 'function' ? guessRole(c.character_class_name) : '딜러' });
          }
        }
      }
      poolChars.sort((a, b) => parseNum(b.item_avg_level) - parseNum(a.item_avg_level));

      betaRaidMsg.textContent = `ON 원정대 ${activeMembers.length}명 · 1,700+ 캐릭터 ${poolChars.length}명 · 이번주 파티 ${parties.length}개 기준`;

      cachedPoolChars = poolChars;
      cachedRunsMap = runsMap;
      cachedActiveCount = activeMembers.length;
      cachedPartiesCount = parties.length;

      if (betaRaidMemberFilter) {
        const prev = betaRaidMemberFilter.value;
        betaRaidMemberFilter.innerHTML = '';
        const allOpt = bEl('option', '', '전체 원정대');
        allOpt.value = '';
        betaRaidMemberFilter.appendChild(allOpt);
        for (const m of activeMembers) {
          const opt = bEl('option', '', m.nickname);
          opt.value = m.nickname;
          if (m.nickname === prev) opt.selected = true;
          betaRaidMemberFilter.appendChild(opt);
        }
      }

      drawBetaRaidContent();
    } catch (err) {
      betaRaidMsg.textContent = `분석 오류: ${err.message}`;
    }
  }

  function drawBetaRaidContent() {
    if (!betaRaidContent) return;
    betaRaidContent.innerHTML = '';
    const q = (betaRaidSearch?.value || '').trim().toLowerCase();
    const memberFilter = betaRaidMemberFilter?.value || '';

    const filtered = cachedPoolChars.filter((c) => {
      if (memberFilter && c.nickname !== memberFilter) return false;
      if (!q) return true;
      return (
        c.character_name.toLowerCase().includes(q) ||
        (c.character_class_name || '').toLowerCase().includes(q) ||
        (c.nickname || '').toLowerCase().includes(q)
      );
    });

    betaRaidMsg.textContent = `ON 원정대 ${cachedActiveCount}명 · 표시 ${filtered.length}/${cachedPoolChars.length}명 · 이번주 파티 ${cachedPartiesCount}개`;

    // 1) 콘텐츠별 입장 가능 인원 카드
    const summaryCard = bEl('section', 'card');
    summaryCard.appendChild(bEl('h3', 'card-title', '콘텐츠별 입장 가능 인원 (Lv + 전투력 컷)'));
    const sGrid = bEl('div', 'grid-3');
    for (const chk of RAID_CHECKS) {
      const okChars = filtered.filter((c) => qualifies(c, chk));
      const sups = okChars.filter((c) => c.role === '서포터').length;
      const dps = okChars.length - sups;
      const box = bEl('div', 'kpi-box');
      box.appendChild(bEl('div', 'kpi-label', `${chk.label} (Lv.${chk.ilvl} / ${chk.cp.toLocaleString('ko-KR')})`));
      box.appendChild(bEl('div', 'kpi-value gold', `${okChars.length}명 (딜 ${dps} / 서폿 ${sups})`));
      sGrid.appendChild(box);
    }
    summaryCard.appendChild(sGrid);
    betaRaidContent.appendChild(summaryCard);

    // 2) 캐릭터별 매트릭스
    const matCard = bEl('section', 'card');
    matCard.appendChild(bEl('h3', 'card-title', `캐릭터별 전투력 & 입장 가능 표 (${filtered.length}명)`));
    const wrap = bEl('div', 'table-wrap');
    const table = bEl('table');
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    ['별명', '캐릭터', '직업', '역할', '아이템 Lv', '전투력', '주간', '가능 최고'].forEach((h) => hr.appendChild(bEl('th', '', h)));
    thead.appendChild(hr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (const c of filtered) {
      const tr = document.createElement('tr');
      const tdNick = document.createElement('td');
      if (typeof makeRosterTag === 'function') tdNick.appendChild(makeRosterTag(c.nickname));
      else tdNick.textContent = c.nickname;
      tr.appendChild(tdNick);
      const tdName = bEl('td');
      const nameBtn = bEl('button', 'dye-hex-btn', c.character_name);
      nameBtn.type = 'button';
      nameBtn.style.fontFamily = 'inherit';
      nameBtn.style.fontWeight = '700';
      nameBtn.title = '원정대 조회 탭에서 상세 보기';
      nameBtn.addEventListener('click', () => {
        if (typeof window.openRosterView === 'function') window.openRosterView(c.character_name);
      });
      tdName.appendChild(nameBtn);
      tr.appendChild(tdName);
      const tdCls = bEl('td');
      tdCls.appendChild(makeClassBadge(c.character_class_name, 18));
      tr.appendChild(tdCls);
      tr.appendChild(bEl('td', '', c.role === '서포터' ? '서폿' : '딜'));
      tr.appendChild(bEl('td', 'beta-ilvl-hl', c.item_avg_level));
      tr.appendChild(bEl('td', `beta-cp-hl ${c.combat_power ? '' : 'muted'}`, c.combat_power || '미수신'));
      tr.appendChild(bEl('td', '', `${cachedRunsMap.get(c.character_name) || 0}/2`));
      const best = RAID_CHECKS.find((chk) => qualifies(c, chk));
      tr.appendChild(bEl('td', '', best ? best.label : '컷 미달'));
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    matCard.appendChild(wrap);
    betaRaidContent.appendChild(matCard);
  }

  if (betaRaidSearch) betaRaidSearch.addEventListener('input', drawBetaRaidContent);
  if (betaRaidMemberFilter) betaRaidMemberFilter.addEventListener('change', drawBetaRaidContent);

  if (betaRaidRefresh) {
    betaRaidRefresh.addEventListener('click', renderBetaRaid);
  }

  // 상단 내비 연동 및 외부 진입점 연결
  window.loadProfileRoster = function (characterName) {
    const target = String(characterName || '').trim();
    if (!target || !profileMount) return;
    mountBetaInto(profileMount);
    if (activeBetaSubtab === 'receipt') activeBetaSubtab = 'profile';
    // 내 정보 진입 시 항상 최신 원정대/전투정보실 정보 갱신 요청 (이전 화면은 유지한 채 비동기 갱신)
    loadBetaRoster(target);
  };

  window.loadProfileDps = function (characterName) {
    const target = String(characterName || '').trim();
    if (!target || !dpsMount) return;
    mountBetaInto(dpsMount);
    activeBetaSubtab = 'receipt';
    loadBetaRoster(target);
  };

  window.openRosterView = function (characterName) {
    mountBetaInto(rosterBetaMount);
    if (typeof window.switchView === 'function') window.switchView('roster-beta');
    else {
      document.querySelectorAll('.nav-link').forEach((b) => b.classList.toggle('active', b.dataset.view === 'roster-beta'));
      document.querySelectorAll('.view-section').forEach((s) => s.classList.toggle('active', s.id === 'view-roster-beta'));
    }
    betaLoadedOnce = true;
    loadBetaRoster(characterName || betaInput.value || '실험용거너쥐');
  };

  document.getElementById('nav-roster-beta')?.addEventListener('click', () => {
    mountBetaInto(rosterBetaMount);
    if (!betaLoadedOnce) {
      betaLoadedOnce = true;
      loadBetaRoster(betaInput.value || '실험용거너쥐');
    } else {
      renderQuickChips();
      applyBetaSubtabs();
    }
  });
  window.renderBetaRaid = renderBetaRaid;
  document.getElementById('nav-raid-beta')?.addEventListener('click', renderBetaRaid);
})();
