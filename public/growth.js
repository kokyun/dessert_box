// ==================== 내 정보 > 성장 추천 (로아업 레퍼런스 · 골드 대비 효율 & 원정대/노력형 비교) ====================
(function () {
  const navBtn = document.getElementById('nav-growth');
  const rootEl = document.getElementById('growth-root');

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
  const DECK_META_LS_KEY = 'laorskt_deck_meta_v1';

  function loadDeckMetaMap() {
    try {
      return JSON.parse(localStorage.getItem(DECK_META_LS_KEY) || '{}') || {};
    } catch {
      return {};
    }
  }

  function saveDeckMeta(profile) {
    if (!profile?.CharacterName) return;
    const map = loadDeckMetaMap();
    map[profile.CharacterName] = {
      img: profile.CharacterImage || map[profile.CharacterName]?.img || '',
      cp: profile.CombatPower || map[profile.CharacterName]?.cp || '',
    };
    try {
      localStorage.setItem(DECK_META_LS_KEY, JSON.stringify(map));
    } catch {}
  }

  function makeClassBadge(className, size = 14) {
    const wrap = gEl('span', 'beta-class-wrap');
    const slug = CLASS_EMBLEMS[className];
    if (slug) {
      const img = document.createElement('img');
      img.src = `${EMBLEM_BASE}${slug}.png`;
      img.alt = className || '';
      img.className = 'beta-class-emblem';
      img.style.width = `${size}px`;
      img.style.height = `${size}px`;
      wrap.appendChild(img);
    }
    wrap.appendChild(gEl('span', '', className || ''));
    return wrap;
  }

  function buildCharCarousel(siblings, currentName) {
    const deck = gEl('div', 'beta-char-deck');
    deck.setAttribute('role', 'group');
    deck.setAttribute('aria-label', '성장 추천 캐릭터 선택');
    if (!Array.isArray(siblings) || !siblings.length) return deck;

    const metaMap = loadDeckMetaMap();
    const n = siblings.length;
    const curIdx = Math.max(0, siblings.findIndex((c) => c.CharacterName === currentName));

    const stepChar = (delta) => {
      if (n <= 1) return;
      const nextIdx = (curIdx + delta + n) % n;
      const nextName = siblings[nextIdx]?.CharacterName;
      if (nextName && nextName !== selectedChar) loadChar(nextName);
    };

    const wrap = gEl('div', 'beta-carousel-wrap');
    const leftBtn = gEl('button', 'beta-carousel-arrow left', '<');
    leftBtn.type = 'button';
    leftBtn.setAttribute('aria-label', '이전 캐릭터');
    leftBtn.addEventListener('click', () => stepChar(-1));

    const rightBtn = gEl('button', 'beta-carousel-arrow right', '>');
    rightBtn.type = 'button';
    rightBtn.setAttribute('aria-label', '다음 캐릭터');
    rightBtn.addEventListener('click', () => stepChar(1));

    const viewport = gEl('div', 'beta-carousel-viewport beta-carousel-center');
    const stage = gEl('div', 'beta-deck-center-track is-infinite');

    const cardEls = [];
    const prefersReducedMotion = () =>
      Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const isCompactNow = () => deck.classList.contains('is-compact') || window.innerWidth <= 760;
    const getCardStepPx = () => (isCompactNow() ? 174 : 254);

    let dragStartX = null;
    let movedDuringDrag = false;
    let capturedPointerId = null;
    let snapTimer = null;

    const layoutInfinite = (offsetPx = 0, animate = false) => {
      const stepPx = getCardStepPx();
      const isCompact = isCompactNow();
      const maxScale = isCompact ? 1.06 : 1.5;
      const minScale = isCompact ? 0.9 : 0.86;
      const spanPx = n * stepPx;
      let closestCard = null;
      let closestName = '';
      let minDist = Infinity;

      cardEls.forEach(({ el, name }, i) => {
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

    for (const c of siblings) {
      const isCenter = c.CharacterName === currentName;
      const meta = metaMap[c.CharacterName] || {};
      const card = gEl('button', `beta-deck-card is-abs ${isCenter ? 'active is-center' : ''}`);
      card.type = 'button';
      if (isCenter) card.setAttribute('aria-current', 'true');

      const thumb = gEl('div', 'beta-deck-thumb');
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
          thumb.appendChild(gEl('span', 'beta-deck-thumb-fallback', String(c.CharacterClassName || '?').slice(0, 1)));
        }
      }
      card.appendChild(thumb);

      const info = gEl('div', 'beta-deck-info');
      info.appendChild(gEl('div', 'beta-deck-name', c.CharacterName));
      const clsLine = gEl('div', 'beta-deck-class');
      clsLine.appendChild(makeClassBadge(c.CharacterClassName, 14));
      info.appendChild(clsLine);
      const statLine = gEl('div', 'beta-deck-stats');
      statLine.appendChild(
        gEl('span', 'beta-deck-cp', meta.cp ? `전투력 ${meta.cp}` : `Lv.${String(c.ItemAvgLevel || '').replace(/\.00$/, '')}`)
      );
      info.appendChild(statLine);
      card.appendChild(info);

      card.addEventListener('click', (e) => {
        if (movedDuringDrag) {
          e.preventDefault();
          return;
        }
        if (c.CharacterName !== selectedChar) loadChar(c.CharacterName);
      });
      cardEls.push({ el: card, name: c.CharacterName });
      stage.appendChild(card);
    }

    if (n > 1) {
      viewport.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (snapTimer) { clearTimeout(snapTimer); snapTimer = null; }
        dragStartX = e.clientX;
        movedDuringDrag = false;
        capturedPointerId = e.pointerId;
        viewport.classList.add('is-dragging');
      });
      viewport.addEventListener('pointermove', (e) => {
        if (dragStartX === null) return;
        const dx = e.clientX - dragStartX;
        if (Math.abs(dx) > 8) {
          if (!movedDuringDrag && capturedPointerId !== null) {
            try { viewport.setPointerCapture(capturedPointerId); } catch {}
          }
          movedDuringDrag = true;
        }
        layoutInfinite(dx, false);
      });
      const endDrag = (e) => {
        if (dragStartX === null) return;
        const dx = (e.clientX ?? dragStartX) - dragStartX;
        dragStartX = null;
        capturedPointerId = null;
        viewport.classList.remove('is-dragging');
        if (!movedDuringDrag) { layoutInfinite(0, false); return; }

        const stepPx = getCardStepPx();
        let delta = -Math.round(dx / stepPx);
        if (delta === 0 && Math.abs(dx) >= 45) delta = dx < 0 ? 1 : -1;
        const targetName = layoutInfinite(-delta * stepPx, true);
        if (delta !== 0 && targetName && targetName !== selectedChar) {
          snapTimer = setTimeout(() => { snapTimer = null; loadChar(targetName); }, 215);
        } else {
          snapTimer = setTimeout(() => { snapTimer = null; layoutInfinite(0, true); }, 220);
        }
      };
      viewport.addEventListener('pointerup', endDrag);
      viewport.addEventListener('pointercancel', endDrag);
    }

    const currentY = window.scrollY || document.documentElement.scrollTop || 0;
    if (currentY > 260) deck.classList.add('is-compact');
    layoutInfinite(0, false);
    deck._relayout = () => layoutInfinite(0, true);
    activeDeckEl = deck;
    viewport.appendChild(stage);
    if (n > 1) wrap.append(leftBtn, viewport, rightBtn);
    else wrap.appendChild(viewport);
    deck.appendChild(wrap);
    return deck;
  }

  let activeDeckEl = null;
  let isCompactDeck = false;
  let lastCompactToggleAt = 0;
  window.addEventListener(
    'scroll',
    () => {
      if (!activeDeckEl || !document.getElementById('view-growth')?.classList.contains('active')) return;
      const now = Date.now();
      if (now - lastCompactToggleAt < 220) return;
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      if (!isCompactDeck && y > 260) {
        isCompactDeck = true;
        lastCompactToggleAt = now;
        activeDeckEl.classList.add('is-compact');
        activeDeckEl._relayout?.();
      } else if (isCompactDeck && y < 40) {
        isCompactDeck = false;
        lastCompactToggleAt = now;
        activeDeckEl.classList.remove('is-compact');
        activeDeckEl._relayout?.();
      }
    },
    { passive: true }
  );

  let rosterChars = [];
  let selectedChar = '';
  let armoryData = null;
  let activeFilter = 'all'; // 'all' | 'polish' | 'hone' | 'magic' | 'engrave'
  let goalMode = 'cp'; // 'cp' (전투력) | 'ilvl' (템렙/입장컷)
  let budgetMax = 0; // 0 = 전체, otherwise max gold
  let liveCorePrices = { accessory: 239, relic: 683 };
  let top6AllChars = [];
  let engrUsageMap = {}; // { [engrName]: countAmongTop6 }
  let engrLoadedFor = '';
  let loading = false;
  let statusMsg = '';

  function gEl(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function parseNum(v) {
    return parseFloat(String(v || '0').replace(/,/g, '')) || 0;
  }

  function fmtGold(v) {
    const n = Math.round(Number(v) || 0);
    if (n <= 0) return '0 G (노력형)';
    if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(2)}억 G`;
    if (n >= 10_000) return `${Math.round(n / 10_000).toLocaleString('ko-KR')}만 G`;
    return `${n.toLocaleString('ko-KR')} G`;
  }

  function stripHtml(s) {
    return String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function parseGearGrowth(item) {
    let honeLv = Number(item.EnhanceLevel) || 0;
    let polishLv = Number(item.EnhanceTier) || 0;
    try {
      const tip = JSON.parse(item.Tooltip || '{}');
      for (const v of Object.values(tip)) {
        if (!v || v.type !== 'ItemPartBox') continue;
        const h = stripHtml(v.value?.Element_000 || '');
        if (h.includes('[재련]')) {
          const m = h.match(/(\d+)\s*단계/);
          if (m) honeLv = Number(m[1]);
        } else if (h.includes('[연마]')) {
          const m = h.match(/(\d+)\s*단계/);
          if (m) polishLv = Number(m[1]);
        }
      }
    } catch {}
    return { honeLv, polishLv };
  }

  const MI_COLOR_TIER = {
    '#fe9600': 1,
    '#ce43fc': 2,
    '#00b5ff': 3,
    '#91fe02': 4,
    '#ffffff': 5,
  };

  function parseMagicInfo(item) {
    let phase = Number(item.EnchantLevel) || 0;
    const lines = [];
    try {
      const tip = JSON.parse(item.Tooltip || '{}');
      for (const v of Object.values(tip)) {
        if (!v || v.type !== 'ItemPartBox') continue;
        const h = stripHtml(v.value?.Element_000 || '');
        const b = String(v.value?.Element_001 || '');
        if (h.includes('[마력 주입]') || h.includes('위상')) {
          const pm = h.match(/(\d+)\s*단계/) || stripHtml(b).match(/(\d+)\s*단계/);
          if (pm) phase = Number(pm[1]);
        }
        if (h.includes('마력 주입 효과')) {
          for (const part of b.split(/<br\s*\/?>/i)) {
            const clean = stripHtml(part);
            if (!clean) continue;
            const cm = part.match(/COLOR=['"](#[0-9a-fA-F]{6})['"]/i);
            const gt = (cm && MI_COLOR_TIER[cm[1].toLowerCase()]) || 5;
            let ot = 5;
            if (/스킬\s*위력/.test(clean)) ot = 1;
            else if (/스킬\s*피해/.test(clean)) ot = 2;
            else if (/기본\s*공격력/.test(clean)) ot = 3;
            else if (/힘|민첩|지능/.test(clean)) ot = 4;
            lines.push({ text: clean, ot, gt });
          }
        }
      }
    } catch {}
    return { phase, lines };
  }

  function gradeBgClass(grade) {
    const g = String(grade || '');
    if (g.includes('에스더')) return 'grade-esther';
    if (g.includes('고대')) return 'grade-ancient';
    if (g.includes('유물')) return 'grade-relic';
    if (g.includes('전설')) return 'grade-legend';
    if (g.includes('영웅')) return 'grade-epic';
    if (g.includes('희귀')) return 'grade-rare';
    if (g.includes('고급')) return 'grade-uncommon';
    return '';
  }

  function analyzeCharacter(data, siblings) {
    const profile = data?.profile || {};
    const equip = Array.isArray(data?.equipment) ? data.equipment : [];
    const engravings = data?.engravings || {};

    const rosterCount = Math.max(1, Array.isArray(siblings) ? siblings.length : 1);
    const activeRosterCount = Math.max(
      1,
      (Array.isArray(siblings) ? siblings : []).filter((c) => parseNum(c.ItemAvgLevel) >= 1640).length || rosterCount
    );
    const combatPower = parseNum(profile.CombatPower);
    const ilvl = parseNum(profile.ItemAvgLevel);

    const items = [];

    // 0) 장비 연마 (템렙 + 전투력 동시 상승 — 최저 2부위)
    const polishable = equip
      .filter((e) => ['무기', '투구', '어깨', '상의', '하의', '장갑', '허리띠'].includes(e.Type))
      .map((item) => ({ ...item, g: parseGearGrowth(item) }))
      .sort((a, b) => a.g.polishLv - b.g.polishLv);
    polishable
      .filter((p) => p.g.polishLv < 20)
      .slice(0, 2)
      .forEach((p, idx) => {
        const pLv = p.g.polishLv;
        const cost = pLv < 6 ? 25000 : pLv < 12 ? 60000 : 140000;
        items.push({
          id: `polish_${p.Type}`,
          cat: 'polish',
          catLabel: '연마',
          menuPath: '인게임 [연마]',
          effectTag: '전투력+템렙',
          chanceTag: '확정',
          scopeLabel: '캐릭',
          icon: p.Icon || '',
          grade: p.Grade || '',
          cornerBadge: `연마${pLv}`,
          title: `${p.Type} · 연마 ${pLv} → ${pLv + 1}단계`,
          meta: `현재 연마 ${pLv}단계`,
          costGold: cost,
          effScore: goalMode === 'ilvl' ? 100 - idx * 3 : 89 - idx * 3,
        });
      });

    // 1) 슬롯 재련 누락(0단계, 허리띠 포함) — 부위별 1개씩 개별 표시
    const zeroHoneParts = polishable.filter((p) => p.g.honeLv === 0);
    zeroHoneParts.forEach((z, idx) => {
      items.push({
        id: `hone_zero_${z.Type}`,
        cat: 'hone',
        catLabel: '재련',
        menuPath: '인게임 [재련]',
        effectTag: '전투력만',
        chanceTag: '확률',
        scopeLabel: '누락 0단',
        icon: z.Icon || '',
        grade: z.Grade || '',
        cornerBadge: '0단',
        title: `${z.Type} · 슬롯 재련 0 → 1단계`,
        meta: `${z.Type} 현재 0단계`,
        costGold: 15000,
        effScore: goalMode === 'ilvl' ? 40 - idx : 98 - idx,
      });
    });

    // 2) 무기 슬롯 재련 (2부 대격변 기준 — 품질 없음, 프로필 [재련] 단계와 동일)
    const weapon = equip.find((e) => e.Type === '무기');
    if (weapon) {
      const wg = parseGearGrowth(weapon);
      if (wg.honeLv > 0) {
        const nextLv = wg.honeLv + 1;
        const cost = wg.honeLv < 10 ? 80000 : wg.honeLv < 16 ? 180000 : 380000;
        const eff = 1.6 / (cost / 100000);
        items.push({
          id: 'hone_weapon',
          cat: 'hone',
          catLabel: '재련',
          menuPath: '인게임 [재련]',
          effectTag: '전투력만',
          chanceTag: '확률',
          scopeLabel: '캐릭',
          icon: weapon.Icon || '',
          grade: weapon.Grade || '',
          cornerBadge: `${wg.honeLv}단`,
          title: `무기 · 슬롯 재련 ${wg.honeLv} → ${nextLv}단계`,
          meta: wg.polishLv > 0 ? `연마 ${wg.polishLv}단계 · 슬롯 재련 ${wg.honeLv}단계` : `슬롯 재련 ${wg.honeLv}단계`,
          costGold: cost,
          effScore: goalMode === 'ilvl' ? 30 : Math.max(38, Math.min(84, Math.round(42 + eff * 19))),
        });
      }
    }

    // 3) 방어구/허리띠 슬롯 재련 (1단계 이상 중 최저 2부위)
    const armors = equip
      .filter((e) => ['투구', '어깨', '상의', '하의', '장갑', '허리띠'].includes(e.Type))
      .map((a) => ({ ...a, g: parseGearGrowth(a) }))
      .filter((a) => a.g.honeLv > 0)
      .sort((a, b) => a.g.honeLv - b.g.honeLv);
    armors.slice(0, 2).forEach((a, idx) => {
      const nextLv = a.g.honeLv + 1;
      const cost = a.g.honeLv < 10 ? 55000 : a.g.honeLv < 16 ? 130000 : 280000;
      const eff = 0.7 / (cost / 100000);
      items.push({
        id: `hone_armor_${a.Type}`,
        cat: 'hone',
        catLabel: '재련',
        menuPath: '인게임 [재련]',
        effectTag: '전투력만',
        chanceTag: '확률',
        scopeLabel: '캐릭',
        icon: a.Icon || '',
        grade: a.Grade || '',
        cornerBadge: `${a.g.honeLv}단`,
        title: `${a.Type} · 슬롯 재련 ${a.g.honeLv} → ${nextLv}단계`,
        meta: a.g.polishLv > 0 ? `연마 ${a.g.polishLv}단계 · 슬롯 재련 ${a.g.honeLv}단계` : `슬롯 재련 ${a.g.honeLv}단계`,
        costGold: cost,
        effScore: goalMode === 'ilvl' ? 24 - idx : Math.max(30, Math.min(72, Math.round(34 + eff * 17))) - idx * 2,
      });
    });

    // 4) 마력주입 (빈 슬롯 / 8단계 미만 위상 균등화 / 옵션 개선) — 실시간 마력핵 시세 반영
    const miTypes = new Set(['성물', '인장', '목걸이', '귀걸이', '반지', '팔찌']);
    const miCounts = {};
    const magicParts = equip
      .filter((e) => miTypes.has(e.Type))
      .map((item) => {
        miCounts[item.Type] = (miCounts[item.Type] || 0) + 1;
        const label = ['귀걸이', '반지'].includes(item.Type) ? `${item.Type}${miCounts[item.Type]}` : item.Type;
        const mi = parseMagicInfo(item);
        const t1 = mi.lines.filter((l) => l.ot === 1).length + mi.lines.filter((l) => l.gt === 1).length;
        const t2Plus = mi.lines.filter((l) => l.ot <= 2).length + mi.lines.filter((l) => l.gt <= 2).length;
        const optT2Plus = mi.lines.filter((l) => l.ot <= 2).length;
        return {
          type: item.Type,
          label,
          icon: item.Icon || '',
          grade: item.Grade || '',
          isRelic: item.Type === '성물' || item.Type === '인장',
          phase: mi.phase,
          lines: mi.lines,
          t1,
          t2Plus,
          optT2Plus,
        };
      });
    const avgPhase = magicParts.length ? magicParts.reduce((s, p) => s + p.phase, 0) / magicParts.length : 0;

    // 미주입 슬롯 — 퉁치지 않고 부위별 1개씩 개별 표시
    const emptyParts = magicParts.filter((p) => p.lines.length === 0);
    emptyParts.forEach((p, idx) => {
      const coreP = p.isRelic ? liveCorePrices.relic : liveCorePrices.accessory;
      items.push({
        id: `magic_empty_${p.label}`,
        cat: 'magic',
        catLabel: '마력주입',
        menuPath: '인게임 [마력 주입]',
        effectTag: '전투력만',
        chanceTag: '확률',
        scopeLabel: p.isRelic ? '보구 · 빈칸' : '장신구 · 빈칸',
        icon: p.icon,
        grade: p.grade,
        cornerBadge: '빈칸',
        title: `${p.label} · 마력주입 미주입`,
        meta: `${p.label} 슬롯 · 마력핵 ${coreP.toLocaleString('ko-KR')}G`,
        costGold: Math.round(coreP * 10 + 3000),
        effScore: goalMode === 'ilvl' ? 35 - idx : 99 - idx * 0.5,
      });
    });

    const lowPhaseParts = magicParts
      .filter((p) => p.lines.length > 0 && p.phase < 8)
      .sort((a, b) => a.phase - b.phase);
    lowPhaseParts.slice(0, 3).forEach((p, idx) => {
      const coreP = p.isRelic ? liveCorePrices.relic : liveCorePrices.accessory;
      items.push({
        id: `magic_phase_${p.label}`,
        cat: 'magic',
        catLabel: '마력주입',
        menuPath: '인게임 [마력 주입]',
        effectTag: '전투력만',
        chanceTag: '확률',
        scopeLabel: p.isRelic ? '보구' : '장신구',
        icon: p.icon,
        grade: p.grade,
        cornerBadge: `${p.phase}단`,
        title: `${p.label} · 위상 ${p.phase} → ${Math.min(8, p.phase + 1)}단계`,
        meta: `평균 위상 ${avgPhase.toFixed(1)}단계 · 마력핵 ${coreP.toLocaleString('ko-KR')}G`,
        costGold: Math.round(coreP * (p.isRelic ? 100 : 120)),
        effScore: goalMode === 'ilvl' ? 25 - idx : 85 - idx * 3,
      });
    });

    const weakParts = magicParts
      .filter((p) => p.lines.length > 0 && !(p.t2Plus >= 3 && (p.t1 >= 2 || p.optT2Plus >= 2)))
      .sort((a, b) => a.t2Plus - b.t2Plus || a.t1 - b.t1);
    weakParts.slice(0, 2).forEach((p, idx) => {
      const coreP = p.isRelic ? liveCorePrices.relic : liveCorePrices.accessory;
      items.push({
        id: `magic_opt_${p.label}`,
        cat: 'magic',
        catLabel: '마력주입',
        menuPath: '인게임 [마력 주입]',
        effectTag: '전투력만',
        chanceTag: '확률',
        scopeLabel: p.isRelic ? '보구' : '장신구',
        icon: p.icon,
        grade: p.grade,
        cornerBadge: `${p.t2Plus}/6`,
        title: `${p.label} · 마력주입 옵션`,
        meta: `유효 ${p.t2Plus}/6 · 최상 ${p.t1}`,
        costGold: Math.round(coreP * (p.isRelic ? 160 : 180)),
        effScore: goalMode === 'ilvl' ? 15 - idx : 56 - idx * 4,
      });
    });

    // 5) 유물 각인서 (원정대 최상위 6캐릭 중복 수에 따라 비용 분할 · 효율 N배!)
    const arkEngr = Array.isArray(engravings?.ArkPassiveEffects) ? engravings.ArkPassiveEffects : [];
    const incompleteEngr = arkEngr
      .filter((e) => Number(e.Level || 0) < 4)
      .map((e) => {
        const name = e.Name || '핵심 각인';
        const shareCount = Math.max(1, engrUsageMap[name] || 1);
        const totalCost = 220000;
        const perCharCost = Math.round(totalCost / shareCount);
        return { ...e, name, shareCount, totalCost, perCharCost };
      })
      .sort((a, b) => b.shareCount - a.shareCount);
    incompleteEngr.slice(0, 3).forEach((e, idx) => {
      const eff = (1.1 / (e.perCharCost / 100000));
      items.push({
        id: `engrave_relic_${e.name}`,
        cat: 'engrave',
        catLabel: '각인서',
        menuPath: '인게임 [각인]',
        effectTag: '전투력만',
        chanceTag: '확정',
        scopeLabel: `상위6 중 ${e.shareCount}캐릭`,
        icon: '',
        grade: '유물',
        cornerBadge: `×${e.shareCount}`,
        title: `유물 각인서 · ${e.name}`,
        meta: `효율 ${e.shareCount}배 · 1캐릭당 ${fmtGold(e.perCharCost)} (총 ${fmtGold(e.totalCost)} ÷ ${e.shareCount})`,
        costGold: e.perCharCost,
        effScore: goalMode === 'ilvl' ? 20 - idx : Math.min(97, Math.round(50 + eff * 14)) - idx,
      });
    });

    items.sort((a, b) => b.effScore - a.effScore);
    const top10 = items.slice(0, 10);

    return {
      profile,
      combatPower,
      ilvl,
      rosterCount,
      activeRosterCount,
      avgPhase,
      items: top10,
    };
  }

  function tierBadgeCls(t) {
    if (t === 'SS') return 'tier-ss';
    if (t === 'S') return 'tier-s';
    if (t === 'A') return 'tier-a';
    if (t === 'B') return 'tier-b';
    return 'tier-c';
  }

  function makeThumb(item, sizeCls = '') {
    const box = gEl('div', `growth-thumb ${gradeBgClass(item.grade)} ${sizeCls}`);
    if (item.icon) {
      const img = document.createElement('img');
      img.src = item.icon;
      img.alt = item.title;
      box.appendChild(img);
    } else {
      box.appendChild(gEl('span', 'growth-thumb-fallback', item.cat === 'engrave' ? '각인' : item.catLabel));
    }
    if (item.cornerBadge) {
      box.appendChild(gEl('span', 'growth-thumb-badge', item.cornerBadge));
    }
    return box;
  }

  function render() {
    if (!rootEl) return;
    rootEl.innerHTML = '';

    // 헤더 카드
    const headCard = gEl('section', 'card');
    const titleRow = gEl('div', 'card-title');
    titleRow.appendChild(gEl('span', '', '내 원정대 전투력 성장 추천'));
    const controls = gEl('div', 'growth-controls');
    const goalPills = gEl('div', 'filter-pills');
    [
      ['cp', '전투력 올리기'],
      ['ilvl', '템렙(입장컷)'],
    ].forEach(([k, txt]) => {
      const b = gEl('button', `pill ${goalMode === k ? 'active' : ''}`, txt);
      b.type = 'button';
      b.addEventListener('click', () => {
        goalMode = k;
        render();
      });
      goalPills.appendChild(b);
    });
    const refreshBtn = gEl('button', 'btn-secondary', '↻ 새로고침');
    refreshBtn.type = 'button';
    refreshBtn.addEventListener('click', () => loadChar(selectedChar || rosterChars[0]?.CharacterName));
    controls.append(goalPills, refreshBtn);
    titleRow.appendChild(controls);
    headCard.appendChild(titleRow);

    if (!window.authState?.user) {
      headCard.appendChild(gEl('p', 'muted', '로그인하면 내 원정대 캐릭터의 재련 · 마력주입 · 유물 각인서를 분석해 효율 순으로 추천합니다.'));
      rootEl.appendChild(headCard);
      return;
    }

    if (statusMsg) headCard.appendChild(gEl('p', 'muted', statusMsg));
    rootEl.appendChild(headCard);

    if (rosterChars.length) {
      rootEl.appendChild(buildCharCarousel(rosterChars, selectedChar || rosterChars[0].CharacterName));
    }

    if (loading || !armoryData) return;

    const report = analyzeCharacter(armoryData, rosterChars);
    const topItem = report.items[0];

    // 1725+ 전용 "이렇게만 하세요" 따라잡기 가이드
    if (report.ilvl < 1725) {
      const gate = gEl('section', 'card growth-gate-card');
      gate.append(
        gEl('div', 'card-title', '1725+ 따라잡기 가이드'),
        gEl('p', 'muted', `현재 ${selectedChar} · Lv.${report.ilvl} — 1725 이상 캐릭터에서 단계별 체크리스트가 열립니다.`)
      );
      rootEl.appendChild(gate);
    } else {
      const equip = Array.isArray(armoryData?.equipment) ? armoryData.equipment : [];
      const gearTypes = new Set(['무기', '투구', '어깨', '상의', '하의', '장갑', '허리띠']);
      const gearRows = equip.filter((e) => gearTypes.has(e.Type)).map((e) => ({ type: e.Type, g: parseGearGrowth(e) }));
      const zeroHone = gearRows.filter((x) => x.g.honeLv === 0);
      const lowPolish = gearRows.slice().sort((a, b) => a.g.polishLv - b.g.polishLv)[0];
      const lowHone = gearRows.slice().sort((a, b) => a.g.honeLv - b.g.honeLv)[0];

      const miTypes = new Set(['성물', '인장', '목걸이', '귀걸이', '반지', '팔찌']);
      const miRows = equip.filter((e) => miTypes.has(e.Type)).map((e) => ({ type: e.Type, mi: parseMagicInfo(e) }));
      const emptyMi = miRows.filter((x) => x.mi.lines.length === 0);
      const under8Mi = miRows.filter((x) => x.mi.phase < 8).sort((a, b) => a.mi.phase - b.mi.phase);

      const arkEngr = Array.isArray(armoryData?.engravings?.ArkPassiveEffects) ? armoryData.engravings.ArkPassiveEffects : [];
      const leftEngr = arkEngr.filter((e) => Number(e.Level || 0) < 4);

      const steps = [
        {
          no: 1,
          menu: '[재련]',
          title: '0단계 누락 슬롯 채우기 (허리띠 포함)',
          done: zeroHone.length === 0,
          now: zeroHone.length === 0 ? '완료' : zeroHone.map((x) => x.type).join(', '),
        },
        {
          no: 2,
          menu: '[마력 주입]',
          title: '빈 슬롯 8부위 전부 기본 주입',
          done: emptyMi.length === 0,
          now: emptyMi.length === 0 ? '완료' : emptyMi.map((x) => x.type).join(', '),
        },
        {
          no: 3,
          menu: '[연마]',
          title: '장비 연마 최저 부위 올리기 (전투력+템렙)',
          done: Boolean(lowPolish && lowPolish.g.polishLv >= 10),
          now: lowPolish ? `${lowPolish.type} 연마 ${lowPolish.g.polishLv}단계` : '-',
        },
        {
          no: 4,
          menu: '[마력 주입]',
          title: '전 부위 위상 8단계 균등 맞추기',
          done: miRows.length > 0 && under8Mi.length === 0,
          now: under8Mi.length ? `${under8Mi[0].type} ${under8Mi[0].mi.phase}단계 (${under8Mi.length}부위 남음)` : '전 부위 8단계+',
        },
        {
          no: 5,
          menu: '[재련]',
          title: '무기 우선 → 최저 부위 슬롯 균등 재련',
          done: Boolean(lowHone && lowHone.g.honeLv >= 16),
          now: lowHone ? `${lowHone.type} ${lowHone.g.honeLv}단계` : '-',
        },
        {
          no: 6,
          menu: '[각인]',
          title: `유물 각인서 (원정대 ×${report.activeRosterCount}캐릭 공유)`,
          done: arkEngr.length > 0 && leftEngr.length === 0,
          now: leftEngr.length ? `미완료 ${leftEngr.length}종` : '완료',
        },
      ];

      let nextIdx = steps.findIndex((s) => !s.done);
      const guideCard = gEl('section', 'card growth-roadmap-card');
      const doneCount = steps.filter((s) => s.done).length;
      guideCard.appendChild(gEl('div', 'card-title', `1725+ 따라잡기 가이드 · ${doneCount}/${steps.length} 완료`));
      const list = gEl('div', 'growth-steps');
      steps.forEach((st, i) => {
        const isCurrent = i === nextIdx;
        const row = gEl('div', `growth-step-row ${st.done ? 'is-done' : isCurrent ? 'is-current' : ''}`);
        row.append(
          gEl('span', 'growth-step-num', st.done ? '✓' : `STEP ${st.no}`),
          gEl('span', 'growth-menu-chip', st.menu),
          gEl('strong', 'growth-step-title', st.title),
          gEl('span', 'growth-step-now', isCurrent ? `👉 ${st.now}` : st.now)
        );
        list.appendChild(row);
      });
      guideCard.appendChild(list);
      rootEl.appendChild(guideCard);
    }

    // 1순위 추천 히어로 배너 (큰 썸네일 + 핵심 수치만!)
    if (topItem) {
      const hero = gEl('section', 'card growth-hero-card');
      const heroLeft = gEl('div', 'growth-hero-left');
      heroLeft.appendChild(makeThumb(topItem, 'is-lg'));
      const heroInfo = gEl('div', 'growth-hero-info');
      const badges = gEl('div', 'growth-item-top');
      badges.append(
        gEl('span', 'growth-rank', '1순위 추천'),
        gEl('span', 'growth-menu-chip', topItem.menuPath),
        gEl('span', `growth-effect-chip ${topItem.effectTag === '전투력+템렙' ? 'is-both' : ''}`, topItem.effectTag),
        gEl('span', `growth-chance-chip ${topItem.chanceTag === '확정' ? 'is-sure' : ''}`, topItem.chanceTag),
        gEl('span', `growth-scope-chip ${topItem.cat === 'engrave' ? 'is-roster' : ''}`, topItem.scopeLabel)
      );
      heroInfo.append(
        badges,
        gEl('div', 'growth-hero-title', topItem.title),
        gEl('div', 'muted', topItem.meta)
      );
      heroLeft.appendChild(heroInfo);

      const heroRight = gEl('div', 'growth-hero-right');
      heroRight.append(
        gEl('div', 'growth-kpi-lbl', '예상 비용'),
        gEl('div', 'growth-hero-cost', fmtGold(topItem.costGold)),
        gEl('div', 'growth-gain', `전투력 ${report.combatPower ? report.combatPower.toLocaleString('ko-KR') : '-'}`)
      );
      hero.append(heroLeft, heroRight);
      rootEl.appendChild(hero);
    }

    // 필터 + 썸네일 효율 카드 그리드
    const listCard = gEl('section', 'card');
    const listHead = gEl('div', 'card-title');
    listHead.appendChild(gEl('span', '', `스펙업 효율 순위 (${report.items.length}개)`));

    const pills = gEl('div', 'filter-pills');
    [
      ['all', '전체'],
      ['polish', '연마'],
      ['hone', '재련'],
      ['magic', '마력주입'],
      ['engrave', '유물 각인서'],
    ].forEach(([k, txt]) => {
      const b = gEl('button', `pill ${activeFilter === k ? 'active' : ''}`, txt);
      b.type = 'button';
      b.addEventListener('click', () => {
        activeFilter = k;
        render();
      });
      pills.appendChild(b);
    });
    const budgetPills = gEl('div', 'filter-pills');
    [
      [0, '전체 예산'],
      [50000, '5만G↓'],
      [150000, '15만G↓'],
      [500000, '50만G↓'],
    ].forEach(([val, txt]) => {
      const b = gEl('button', `pill ${budgetMax === val ? 'active' : ''}`, txt);
      b.type = 'button';
      b.addEventListener('click', () => {
        budgetMax = val;
        render();
      });
      budgetPills.appendChild(b);
    });
    const headFilters = gEl('div', 'growth-controls');
    headFilters.append(pills, budgetPills);
    listHead.appendChild(headFilters);
    listCard.appendChild(listHead);

    const filtered = report.items.filter(
      (it) => (activeFilter === 'all' || it.cat === activeFilter) && (!budgetMax || it.costGold <= budgetMax)
    );
    const grid = gEl('div', 'growth-card-grid');

    filtered.forEach((it, idx) => {
      const card = gEl('div', `growth-v-card ${it.cat === 'engrave' ? 'is-roster' : ''}`);
      card.appendChild(makeThumb(it));

      const body = gEl('div', 'growth-v-body');
      const top = gEl('div', 'growth-item-top');
      top.append(
        gEl('span', 'growth-rank', `${idx + 1}순위`),
        gEl('span', 'growth-menu-chip', it.menuPath),
        gEl('span', `growth-effect-chip ${it.effectTag === '전투력+템렙' ? 'is-both' : ''}`, it.effectTag),
        gEl('span', `growth-chance-chip ${it.chanceTag === '확정' ? 'is-sure' : ''}`, it.chanceTag),
        gEl('span', `growth-scope-chip ${it.cat === 'engrave' ? 'is-roster' : ''}`, it.scopeLabel)
      );
      body.append(
        top,
        gEl('div', 'growth-item-title', it.title),
        gEl('div', 'muted', it.meta)
      );

      const foot = gEl('div', 'growth-v-foot');
      foot.appendChild(gEl('span', 'growth-cost', fmtGold(it.costGold)));
      const barWrap = gEl('div', 'growth-bar-track');
      const barFill = gEl('div', `growth-bar-fill ${tierBadgeCls(it.tier)}`);
      barFill.style.width = `${Math.max(12, Math.min(100, it.effScore))}%`;
      barWrap.appendChild(barFill);

      body.append(foot, barWrap);
      card.appendChild(body);
      grid.appendChild(card);
    });

    listCard.appendChild(grid);
    rootEl.appendChild(listCard);
  }

  async function loadChar(charName) {
    if (!charName) return;
    selectedChar = charName;
    loading = true;
    statusMsg = `${charName} 스펙 분석 중...`;
    render();
    try {
      const res = await fetch(`/api/armory/${encodeURIComponent(charName)}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) {
        statusMsg = '전투정보실 조회 실패';
        armoryData = null;
      } else {
        const json = await res.json();
        armoryData = json?.data || null;
        if (armoryData?.profile) saveDeckMeta(armoryData.profile);
        statusMsg = '';
      }
    } catch {
      statusMsg = '분석 중 오류 발생';
      armoryData = null;
    } finally {
      loading = false;
      render();
    }
  }

  async function loadTop6EngrUsage(allSiblings, mainName) {
    if (engrLoadedFor === mainName && Object.keys(engrUsageMap).length > 0) return;
    const top6 = (Array.isArray(allSiblings) ? allSiblings : [])
      .slice()
      .sort((a, b) => parseNum(b.ItemAvgLevel) - parseNum(a.ItemAvgLevel))
      .slice(0, 6);
    top6AllChars = top6;
    if (!top6.length) return;
    try {
      const results = await Promise.all(
        top6.map((c) =>
          fetch(`/api/armory/${encodeURIComponent(c.CharacterName)}?t=${Date.now()}`, { cache: 'no-store' })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        )
      );
      const map = {};
      for (const r of results) {
        const list = Array.isArray(r?.data?.engravings?.ArkPassiveEffects) ? r.data.engravings.ArkPassiveEffects : [];
        const seen = new Set();
        for (const e of list) {
          const name = String(e?.Name || '').trim();
          if (!name || seen.has(name)) continue;
          seen.add(name);
          map[name] = (map[name] || 0) + 1;
        }
      }
      engrUsageMap = map;
      engrLoadedFor = mainName;
      if (armoryData) render();
    } catch {}
  }

  async function loadGrowthView() {
    render();
    const mainName = window.authState?.user?.main_character_name;
    if (!mainName) return;
    statusMsg = '내 원정대 목록 불러오는 중...';
    render();
    let allSiblings = [];
    try {
      const res = await fetch(`/api/roster/${encodeURIComponent(mainName)}?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        allSiblings = Array.isArray(data?.siblings) ? data.siblings : [];
        rosterChars = allSiblings
          .filter((c) => parseNum(c.ItemAvgLevel) >= 1700)
          .slice()
          .sort((a, b) => parseNum(b.ItemAvgLevel) - parseNum(a.ItemAvgLevel));
      }
    } catch {}
    const target = selectedChar || rosterChars[0]?.CharacterName || mainName;
    try {
      const pr = await fetch(`/api/magic-prices?t=${Date.now()}`, { cache: 'no-store' });
      if (pr.ok) {
        const pd = await pr.json();
        if (pd?.accessory?.core?.minPrice) liveCorePrices.accessory = Number(pd.accessory.core.minPrice);
        if (pd?.relic?.core?.minPrice) liveCorePrices.relic = Number(pd.relic.core.minPrice);
      }
    } catch {}
    await loadChar(target);
    loadTop6EngrUsage(allSiblings, mainName);
  }

  window.loadGrowthView = loadGrowthView;
  if (navBtn) navBtn.addEventListener('click', loadGrowthView);
})();
