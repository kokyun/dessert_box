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
    const getCardStepPx = () => (window.innerWidth <= 760 ? 174 : 254);

    let dragStartX = null;
    let movedDuringDrag = false;
    let capturedPointerId = null;
    let snapTimer = null;

    const layoutInfinite = (offsetPx = 0, animate = false) => {
      const stepPx = getCardStepPx();
      const isCompact = window.innerWidth <= 760;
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

    layoutInfinite(0, false);
    viewport.appendChild(stage);
    if (n > 1) wrap.append(leftBtn, viewport, rightBtn);
    else wrap.appendChild(viewport);
    deck.appendChild(wrap);
    return deck;
  }

  let rosterChars = [];
  let selectedChar = '';
  let armoryData = null;
  let activeFilter = 'all'; // 'all' | 'roster' | 'effort' | 'char_gold'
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

  function parseEnhance(name) {
    const m = String(name || '').match(/^\+(\d+)/);
    return m ? Number(m[1]) : 0;
  }

  function parseTooltipQuality(raw) {
    try {
      const tip = JSON.parse(raw || '{}');
      for (const v of Object.values(tip)) {
        if (v && v.type === 'ItemTitle' && typeof v.value?.qualityValue === 'number' && v.value.qualityValue >= 0) {
          return v.value.qualityValue;
        }
      }
    } catch {}
    return -1;
  }

  const MI_COLOR_TIER = {
    '#fe9600': 1,
    '#ce43fc': 2,
    '#00b5ff': 3,
    '#91fe02': 4,
    '#ffffff': 5,
  };

  function parseMagicInfo(item) {
    let phase = 0;
    const lines = [];
    try {
      const tip = JSON.parse(item.Tooltip || '{}');
      for (const v of Object.values(tip)) {
        if (!v || v.type !== 'ItemPartBox') continue;
        const h = stripHtml(v.value?.Element_000 || '');
        const b = String(v.value?.Element_001 || '');
        if (h.includes('위상')) {
          const pm = stripHtml(b).match(/(\d+)\s*단계/) || h.match(/(\d+)\s*단계/);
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

  function analyzeCharacter(data, siblings) {
    const profile = data?.profile || {};
    const equip = Array.isArray(data?.equipment) ? data.equipment : [];
    const gems = Array.isArray(data?.gems?.Gems) ? data.gems.Gems : Array.isArray(data?.gems) ? data.gems : [];
    const engravings = data?.engravings || {};
    const collectibles = Array.isArray(data?.collectibles) ? data.collectibles : [];
    const cards = data?.cards || {};

    const rosterCount = Math.max(1, Array.isArray(siblings) ? siblings.length : 1);
    const activeRosterCount = Math.max(
      1,
      (Array.isArray(siblings) ? siblings : []).filter((c) => parseNum(c.ItemAvgLevel) >= 1640).length || rosterCount
    );
    const combatPower = parseNum(profile.CombatPower);
    const ilvl = parseNum(profile.ItemAvgLevel);

    // 무기/방어구 분석
    const weapon = equip.find((e) => e.Type === '무기');
    const armors = equip.filter((e) => ['투구', '어깨', '상의', '하의', '장갑'].includes(e.Type));
    const weaponPlus = weapon ? parseEnhance(weapon.Name) : 0;
    const armorAvg = armors.length ? armors.reduce((s, a) => s + parseEnhance(a.Name), 0) / armors.length : 0;
    const weaponQual = weapon ? parseTooltipQuality(weapon.Tooltip) : -1;

    // 보석 분석
    const gemLevels = gems.map((g) => Number(g.Level) || 0).filter((l) => l > 0);
    const minGem = gemLevels.length ? Math.min(...gemLevels) : 0;
    const maxGem = gemLevels.length ? Math.max(...gemLevels) : 0;
    const avgGem = gemLevels.length ? gemLevels.reduce((s, x) => s + x, 0) / gemLevels.length : 0;

    // 마력주입 분석 (성물, 인장, 목걸이, 귀걸이, 반지, 팔찌)
    const miTypes = new Set(['성물', '인장', '목걸이', '귀걸이', '반지', '팔찌']);
    const magicParts = equip
      .filter((e) => miTypes.has(e.Type))
      .map((item) => {
        const mi = parseMagicInfo(item);
        const t1 = mi.lines.filter((l) => l.ot === 1).length + mi.lines.filter((l) => l.gt === 1).length;
        const t2Plus = mi.lines.filter((l) => l.ot <= 2).length + mi.lines.filter((l) => l.gt <= 2).length;
        const optT2Plus = mi.lines.filter((l) => l.ot <= 2).length;
        return { type: item.Type, isRelic: item.Type === '성물' || item.Type === '인장', phase: mi.phase, lines: mi.lines, t1, t2Plus, optT2Plus };
      });
    const avgPhase = magicParts.length ? magicParts.reduce((s, p) => s + p.phase, 0) / magicParts.length : 0;
    const lowPhaseParts = magicParts.filter((p) => p.lines.length > 0 && p.phase < 8);
    const emptyMagicParts = magicParts.filter((p) => p.lines.length === 0);
    const weakMagicParts = magicParts.filter((p) => p.lines.length > 0 && !(p.t2Plus >= 3 && (p.t1 >= 2 || p.optT2Plus >= 2)));

    // 카드 각성 합계
    const cardList = Array.isArray(cards?.Cards) ? cards.Cards : [];
    const totalAwake = cardList.reduce((s, c) => s + (Number(c.AwakeCount) || 0), 0);

    // 수집형 내실 진행도
    let collectPoint = 0;
    let collectMax = 0;
    for (const c of collectibles) {
      collectPoint += Number(c.Point) || 0;
      collectMax += Number(c.MaxPoint) || 0;
    }
    const collectPct = collectMax > 0 ? Math.round((collectPoint / collectMax) * 100) : 0;

    // 유물 각인서 체크
    const arkEngr = Array.isArray(engravings?.ArkPassiveEffects) ? engravings.ArkPassiveEffects : [];
    const relicIncomplete = arkEngr.filter((e) => Number(e.Level || 0) < 4);

    // 추천 항목 구성
    // efficiencyScore: 높을수록 골드 대비 효율 우수 (노력형/원정대 공유 가산 반영)
    const items = [];

    // 1) 노력형 · 원정대 공유 (골드 0)
    items.push({
      id: 'effort_routine',
      scope: 'roster',
      kind: 'effort',
      badge: '노력형 · 원정대',
      title: '일간·주간 숙제 (전선 · 가디언 · 큐브 · 낙원)',
      current: `${activeRosterCount}캐릭 주간 귀속 재화 수급`,
      target: '귀속 재료·보석·카드 경험치 꾸준히 누적',
      costGold: 0,
      gainPct: 1.5,
      gainText: '지속 성장 + 골드 절감 (무한 효율)',
      note: '직접 도는 시간 투자로 재련·보석·마력주입 비용 자체를 줄여주는 0순위 성장',
      effScore: 99,
      tier: 'SS',
    });

    if (collectPct < 85 && collectMax > 0) {
      items.push({
        id: 'effort_collect',
        scope: 'roster',
        kind: 'effort',
        badge: '노력형 · 원정대',
        title: '수집형 내실 (스킬포인트 · 스탯 물약)',
        current: `전체 수집도 ${collectPct}% (${collectPoint}/${collectMax})`,
        target: '핵심 스킬포인트·능력치 물약 구간 우선 달성',
        costGold: 0,
        gainPct: Number(((100 - collectPct) * 0.04).toFixed(2)),
        gainText: `전 캐릭터(${rosterCount}명) 영구 스펙업`,
        note: '거인의심장·오르페우스·이그네아 등 1회 완료 시 원정대 전체 영구 공유',
        effScore: 95,
        tier: 'SS',
      });
    }

    if (totalAwake < 30 && cardList.length > 0) {
      items.push({
        id: 'effort_card',
        scope: 'roster',
        kind: 'effort',
        badge: '노력형 · 원정대',
        title: '카드 세트 각성 · 도감(추피%)',
        current: `장착 카드 ${totalAwake}각`,
        target: totalAwake < 18 ? '18각 우선 달성' : '30각 종결 + 추가피해% 수집',
        costGold: 0,
        gainPct: totalAwake < 18 ? 2.5 : 4.0,
        gainText: `딜 +${totalAwake < 18 ? '2.5%' : '4.0%'} 급 (${rosterCount}캐릭 공유)`,
        note: '시간이 걸리지만 원정대 모든 캐릭터에 동시에 적용되는 대표 장기 내실',
        effScore: totalAwake < 18 ? 93 : 88,
        tier: 'SS',
      });
    }

    // 2) 골드형 · 원정대 공유 (유물 각인서)
    if (arkEngr.length > 0) {
      const targetName = relicIncomplete[0]?.Name || arkEngr[0]?.Name || '핵심 전투 각인';
      const isDone = relicIncomplete.length === 0;
      if (!isDone) {
        const singleCost = 220000;
        const singleGain = 1.1;
        const effPer100k = (singleGain / (singleCost / 100000)) * activeRosterCount;
        items.push({
          id: 'roster_engrave',
          scope: 'roster',
          kind: 'roster_gold',
          badge: `골드 · 원정대 x${activeRosterCount}`,
          title: `유물 각인서 (${targetName} 외 ${relicIncomplete.length}종)`,
          current: `미완료 각인 ${relicIncomplete.length}개`,
          target: '핵심 각인 1~2종 우선 완성',
          costGold: singleCost,
          gainPct: singleGain,
          gainText: `캐릭당 약 +${singleGain}% × ${activeRosterCount}캐릭`,
          note: `한 번 맞추면 원정대 ${activeRosterCount}캐릭 전부 공유되어 장기 효율이 압도적`,
          effScore: Math.min(92, Math.round(52 + effPer100k * 12)),
          tier: activeRosterCount >= 3 ? 'SS' : 'S',
        });
      }
    }

    // 3) 캐릭터 단위 · 골드형
    if (emptyMagicParts.length > 0) {
      const cost = emptyMagicParts.length * 15000;
      items.push({
        id: 'char_magic_fill',
        scope: 'char',
        kind: 'char_gold',
        badge: '캐릭 골드',
        title: `마력주입 빈 슬롯 채우기 (${emptyMagicParts.length}부위)`,
        current: `미주입: ${emptyMagicParts.map((p) => p.type).join(', ')}`,
        target: '8슬롯 전부 기본 주입 완료',
        costGold: cost,
        gainPct: Number((emptyMagicParts.length * 0.9).toFixed(1)),
        gainText: `즉시 전투력·기본옵션 대폭 상승`,
        note: '한 부위 몰아주기보다 빈 슬롯 먼저 채우는 게 효율 1순위',
        effScore: 91,
        tier: 'SS',
      });
    }

    if (lowPhaseParts.length > 0) {
      const targetPart = lowPhaseParts.slice().sort((a, b) => a.phase - b.phase)[0];
      const cost = targetPart.isRelic ? 90000 : 45000;
      items.push({
        id: 'char_magic_phase',
        scope: 'char',
        kind: 'char_gold',
        badge: '캐릭 골드',
        title: `마력주입 위상 균등화 (목표 8단계)`,
        current: `평균 ${avgPhase.toFixed(1)}단계 · 최저 ${targetPart.type} ${targetPart.phase}단계`,
        target: `${targetPart.type} 위상 +1~2단계 (8단계까지 균등)`,
        costGold: cost,
        gainPct: 1.0,
        gainText: '슬롯 기본효과 + 기존 3줄 동시 상승',
        note: '한 부위 11단계보다 8슬롯 고르게 8단계 맞추기가 전투력 효율 우수',
        effScore: 84,
        tier: 'S',
      });
    }

    if (gems.length > 0 && minGem < 10) {
      const nextLv = minGem + 1;
      const cost = nextLv <= 6 ? 25000 : nextLv === 7 ? 75000 : nextLv === 8 ? 220000 : nextLv === 9 ? 650000 : 1800000;
      const gain = nextLv <= 7 ? 0.9 : nextLv === 8 ? 1.1 : nextLv === 9 ? 1.2 : 1.4;
      const eff = (gain / (cost / 100000));
      items.push({
        id: 'char_gem',
        scope: 'char',
        kind: 'char_gold',
        badge: '캐릭 골드',
        title: `보석 레벨업 (${minGem}레벨 → ${nextLv}레벨)`,
        current: `최저 ${minGem}Lv / 평균 ${avgGem.toFixed(1)}Lv / 최고 ${maxGem}Lv`,
        target: `최저 보석 ${nextLv}레벨 1개 업그레이드`,
        costGold: cost,
        gainPct: gain,
        gainText: `딜 약 +${gain}% (되팔기 가능 · 원정대 이동 가능)`,
        note: '현금화(유동성)가 뛰어나 손실 리스크가 적은 대표 투자처',
        effScore: Math.max(40, Math.min(89, Math.round(45 + eff * 20))),
        tier: eff >= 1.0 ? 'S' : eff >= 0.4 ? 'A' : 'B',
      });
    }

    if (weapon && weaponPlus < 25) {
      const cost = weaponPlus < 16 ? 80000 : weaponPlus < 20 ? 220000 : 520000;
      const gain = 1.6;
      const eff = gain / (cost / 100000);
      items.push({
        id: 'char_weapon',
        scope: 'char',
        kind: 'char_gold',
        badge: '캐릭 골드',
        title: `무기 재련 (+${weaponPlus} → +${weaponPlus + 1})`,
        current: `무기 +${weaponPlus} (품질 ${weaponQual >= 0 ? weaponQual : '-'})`,
        target: `+${weaponPlus + 1} 강화 (공격력 상승)`,
        costGold: cost,
        gainPct: gain,
        gainText: `딜 약 +${gain}%`,
        note: '방어구보다 딜 상승 체감이 크지만, 고강화일수록 골드 효율 하락',
        effScore: Math.max(35, Math.min(82, Math.round(42 + eff * 18))),
        tier: eff >= 0.8 ? 'S' : eff >= 0.4 ? 'A' : 'B',
      });
    }

    if (armors.length > 0 && armorAvg < 22) {
      const targetAvg = Math.floor(armorAvg) + 1;
      const cost = targetAvg < 16 ? 55000 : targetAvg < 20 ? 150000 : 340000;
      const gain = 0.7;
      const eff = gain / (cost / 100000);
      items.push({
        id: 'char_armor',
        scope: 'char',
        kind: 'char_gold',
        badge: '캐릭 골드',
        title: `방어구 재련 (평균 +${armorAvg.toFixed(1)} → +${targetAvg})`,
        current: `방어구 5부위 평균 +${armorAvg.toFixed(1)}`,
        target: '상위 레이드 입장컷 맞춤 우선',
        costGold: cost,
        gainPct: gain,
        gainText: `생존 + 주스탯 상승 (입장컷 해제)`,
        note: '입장 레벨컷 직전이 아니면 무기/마력주입/각인서 대비 딜 효율이 낮음',
        effScore: Math.max(30, Math.min(72, Math.round(35 + eff * 16))),
        tier: eff >= 0.6 ? 'A' : 'B',
      });
    }

    if (weakMagicParts.length > 0) {
      const p0 = weakMagicParts[0];
      const cost = p0.isRelic ? 120000 : 50000;
      items.push({
        id: 'char_magic_opt',
        scope: 'char',
        kind: 'char_gold',
        badge: '캐릭 골드',
        title: `마력주입 옵션 개선 (${weakMagicParts.length}부위 미달)`,
        current: `${p0.type} 유효 ${p0.t2Plus}/6 (최상 ${p0.t1})`,
        target: '1·2등급 3개+ & 최상 2개+ (또는 옵션 상+ 2개+)',
        costGold: cost,
        gainPct: 0.8,
        gainText: '기댓값 기반 중장기 스펙업',
        note: '최상 2개 단독은 발사대 수준이므로 재주입 우선, 리롤은 조건 충족 시에만 권장',
        effScore: 52,
        tier: 'B',
      });
    }

    items.sort((a, b) => b.effScore - a.effScore);

    return {
      profile,
      combatPower,
      ilvl,
      rosterCount,
      activeRosterCount,
      avgPhase,
      collectPct,
      totalAwake,
      items,
    };
  }

  function tierBadgeCls(t) {
    if (t === 'SS') return 'tier-ss';
    if (t === 'S') return 'tier-s';
    if (t === 'A') return 'tier-a';
    if (t === 'B') return 'tier-b';
    return 'tier-c';
  }

  function render() {
    if (!rootEl) return;
    rootEl.innerHTML = '';

    // 헤더 카드 (캐릭터 선택 + 새로고침)
    const headCard = gEl('section', 'card');
    const titleRow = gEl('div', 'card-title');
    titleRow.appendChild(gEl('span', '', '내 원정대 전투력 성장 추천'));

    const controls = gEl('div', 'growth-controls');
    const refreshBtn = gEl('button', 'btn-secondary', '↻ 새로고침');
    refreshBtn.type = 'button';
    refreshBtn.addEventListener('click', () => loadChar(selectedChar || rosterChars[0]?.CharacterName));
    controls.appendChild(refreshBtn);
    titleRow.appendChild(controls);
    headCard.appendChild(titleRow);

    if (!window.authState?.user) {
      headCard.appendChild(gEl('p', 'muted', '로그인하면 내 원정대 캐릭터의 실제 스펙을 분석해 효율 순 성장 추천을 제공합니다.'));
      rootEl.appendChild(headCard);
      return;
    }

    headCard.appendChild(
      gEl(
        'p',
        'muted',
        statusMsg || '골드 대비 효율과 원정대 공유/노력형 여부를 함께 비교해 우선순위를 추천합니다. (실제 수치는 추정 기준)'
      )
    );
    rootEl.appendChild(headCard);

    if (rosterChars.length) {
      rootEl.appendChild(buildCharCarousel(rosterChars, selectedChar || rosterChars[0].CharacterName));
    }

    if (loading || !armoryData) return;

    const report = analyzeCharacter(armoryData, rosterChars);
    const topItem = report.items[0];

    // KPI 4장
    const kpiStrip = gEl('div', 'kpi-strip');
    const mkKpi = (lbl, val, sub) => {
      const k = gEl('div', 'kpi');
      k.append(gEl('div', 'kpi-label', lbl), gEl('div', 'kpi-value', val));
      if (sub) k.appendChild(gEl('div', 'muted', sub));
      return k;
    };
    kpiStrip.append(
      mkKpi('선택 캐릭터 전투력', report.combatPower ? report.combatPower.toLocaleString('ko-KR') : '-', `${selectedChar} · Lv.${report.ilvl}`),
      mkKpi('1순위 추천', topItem ? topItem.tier : '-', topItem ? topItem.title.slice(0, 20) : '-'),
      mkKpi('원정대 공유 배율', `× ${report.activeRosterCount}캐릭`, `전체 ${report.rosterCount}명 · 1640+ ${report.activeRosterCount}명`),
      mkKpi('마력주입 평균 위상', `${report.avgPhase.toFixed(1)}단계`, '목표 균등 8단계')
    );
    rootEl.appendChild(kpiStrip);

    // 3분류 비교 카드 (원정대 노력형 vs 원정대 골드형 vs 캐릭터 골드형)
    const cmpCard = gEl('section', 'card');
    cmpCard.appendChild(gEl('div', 'card-title', '성장 방식 비교 · 원정대 공유 vs 노력형 vs 캐릭터 골드'));
    const cmpGrid = gEl('div', 'growth-compare-grid');

    const mkCmp = (cls, tag, title, desc, points) => {
      const box = gEl('div', `growth-cmp-box ${cls}`);
      box.append(gEl('span', 'badge', tag), gEl('h4', 'growth-cmp-title', title), gEl('p', 'muted', desc));
      const ul = gEl('ul', 'growth-cmp-list');
      for (const pt of points) ul.appendChild(gEl('li', '', pt));
      box.appendChild(ul);
      return box;
    };

    cmpGrid.append(
      mkCmp(
        'is-effort',
        '노력형 · 0G · 원정대',
        '내실 · 주간 루틴',
        '골드를 쓰지 않고 시간 투자로 전 캐릭터가 영구 성장합니다.',
        [
          `수집형 내실 현재 ${report.collectPct}%`,
          `카드 장착 각성 ${report.totalAwake}각`,
          '전선·가디언·큐브 귀속 재화 확보 → 골드 절감',
        ]
      ),
      mkCmp(
        'is-roster',
        `골드 · 원정대 ×${report.activeRosterCount}`,
        '원정대 공유 투자',
        `1회 투자 시 1640+ ${report.activeRosterCount}캐릭에 동시에 적용되는 고효율 구간입니다.`,
        [
          '대표: 유물 각인서 (장기 가성비 최상)',
          '배럭 수가 많을수록 실질 단가 급락',
          '되팔기는 불가하지만 계정 자산으로 영구 유지',
        ]
      ),
      mkCmp(
        'is-char',
        '골드 · 캐릭터 개별',
        '개별 스펙업 투자',
        '한 캐릭터에 집중해 전투력·레이드 입장컷을 직접 올립니다.',
        [
          '보석: 되팔기/원정대 이동 가능 (안정성 최상)',
          '마력주입: 빈 슬롯 채우기 → 8단계 균등 → 옵션',
          '재련: 무기 우선, 방어구는 입장컷 기준 투자',
        ]
      )
    );
    cmpCard.appendChild(cmpGrid);
    rootEl.appendChild(cmpCard);

    // 필터 + 효율 순 추천 리스트
    const listCard = gEl('section', 'card');
    const listHead = gEl('div', 'card-title');
    listHead.appendChild(gEl('span', '', '효율 순 성장 추천 리스트'));

    const pills = gEl('div', 'filter-pills');
    [
      ['all', '전체'],
      ['roster', '원정대 공유'],
      ['effort', '노력형 (0G)'],
      ['char_gold', '캐릭터 골드형'],
    ].forEach(([k, txt]) => {
      const b = gEl('button', `pill ${activeFilter === k ? 'active' : ''}`, txt);
      b.type = 'button';
      b.addEventListener('click', () => {
        activeFilter = k;
        render();
      });
      pills.appendChild(b);
    });
    listHead.appendChild(pills);
    listCard.appendChild(listHead);

    const filtered = report.items.filter((it) => {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'roster') return it.scope === 'roster';
      if (activeFilter === 'effort') return it.kind === 'effort';
      if (activeFilter === 'char_gold') return it.kind === 'char_gold';
      return true;
    });

    const stack = gEl('div', 'growth-list');
    filtered.forEach((it, idx) => {
      const row = gEl('div', `growth-item is-${it.kind}`);
      const left = gEl('div', 'growth-item-left');
      const top = gEl('div', 'growth-item-top');
      top.append(
        gEl('span', 'growth-rank', `${idx + 1}순위`),
        gEl('span', `mi-tier-badge ${tierBadgeCls(it.tier)}`, it.tier),
        gEl('span', `growth-kind-badge is-${it.kind}`, it.badge),
        gEl('strong', 'growth-item-title', it.title)
      );
      left.append(
        top,
        gEl('div', 'growth-item-meta', `현재: ${it.current}  →  추천: ${it.target}`),
        gEl('div', 'muted', it.note)
      );

      const right = gEl('div', 'growth-item-right');
      right.append(
        gEl('div', 'growth-cost', fmtGold(it.costGold)),
        gEl('div', 'growth-gain', it.gainText)
      );
      const barWrap = gEl('div', 'growth-bar-track');
      const barFill = gEl('div', `growth-bar-fill ${tierBadgeCls(it.tier)}`);
      barFill.style.width = `${Math.max(12, Math.min(100, it.effScore))}%`;
      barWrap.appendChild(barFill);
      right.appendChild(barWrap);

      row.append(left, right);
      stack.appendChild(row);
    });
    listCard.appendChild(stack);
    rootEl.appendChild(listCard);
  }

  async function loadChar(charName) {
    if (!charName) return;
    selectedChar = charName;
    loading = true;
    statusMsg = `${charName} 스펙 분석 중...`;
    render();
    try {
      const res = await fetch(`/api/armory/${encodeURIComponent(charName)}`, { cache: 'no-store' });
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

  async function loadGrowthView() {
    render();
    const mainName = window.authState?.user?.main_character_name;
    if (!mainName) return;
    if (!rosterChars.length) {
      statusMsg = '내 원정대 목록 불러오는 중...';
      render();
      try {
        const res = await fetch(`/api/roster/${encodeURIComponent(mainName)}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          rosterChars = (Array.isArray(data?.siblings) ? data.siblings : [])
            .slice()
            .sort((a, b) => parseNum(b.ItemAvgLevel) - parseNum(a.ItemAvgLevel));
        }
      } catch {}
    }
    const target = selectedChar || rosterChars[0]?.CharacterName || mainName;
    await loadChar(target);
  }

  window.loadGrowthView = loadGrowthView;
  if (navBtn) navBtn.addEventListener('click', loadGrowthView);
})();
