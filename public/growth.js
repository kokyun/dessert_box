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
  let activeFilter = 'all'; // 'all' | 'hone' | 'gem' | 'magic' | 'engrave'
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
    const gems = Array.isArray(data?.gems?.Gems) ? data.gems.Gems : Array.isArray(data?.gems) ? data.gems : [];
    const engravings = data?.engravings || {};

    const rosterCount = Math.max(1, Array.isArray(siblings) ? siblings.length : 1);
    const activeRosterCount = Math.max(
      1,
      (Array.isArray(siblings) ? siblings : []).filter((c) => parseNum(c.ItemAvgLevel) >= 1640).length || rosterCount
    );
    const combatPower = parseNum(profile.CombatPower);
    const ilvl = parseNum(profile.ItemAvgLevel);

    const items = [];

    // 1) 무기 재련
    const weapon = equip.find((e) => e.Type === '무기');
    const weaponPlus = weapon ? parseEnhance(weapon.Name) : 0;
    const weaponQual = weapon ? parseTooltipQuality(weapon.Tooltip) : -1;
    if (weapon && weaponPlus < 25) {
      const cost = weaponPlus < 16 ? 80000 : weaponPlus < 20 ? 220000 : 520000;
      const gain = 1.6;
      const eff = gain / (cost / 100000);
      items.push({
        id: 'hone_weapon',
        cat: 'hone',
        catLabel: '재련',
        scopeLabel: '캐릭',
        icon: weapon.Icon || '',
        grade: weapon.Grade || '',
        cornerBadge: `+${weaponPlus}`,
        title: `무기 +${weaponPlus} → +${weaponPlus + 1}`,
        current: `품질 ${weaponQual >= 0 ? weaponQual : '-'}`,
        target: `공격력 상승`,
        costGold: cost,
        gainText: `딜 약 +${gain}%`,
        effScore: Math.max(38, Math.min(88, Math.round(44 + eff * 20))),
        tier: eff >= 0.85 ? 'S' : eff >= 0.42 ? 'A' : 'B',
      });
    }

    // 2) 방어구 재련 (가장 강화 낮은 부위 우선)
    const armors = equip
      .filter((e) => ['투구', '어깨', '상의', '하의', '장갑'].includes(e.Type))
      .map((a) => ({ ...a, plus: parseEnhance(a.Name) }))
      .sort((a, b) => a.plus - b.plus);
    if (armors.length > 0 && armors[0].plus < 25) {
      const a0 = armors[0];
      const cost = a0.plus < 16 ? 55000 : a0.plus < 20 ? 150000 : 340000;
      const gain = 0.7;
      const eff = gain / (cost / 100000);
      items.push({
        id: 'hone_armor',
        cat: 'hone',
        catLabel: '재련',
        scopeLabel: '캐릭',
        icon: a0.Icon || '',
        grade: a0.Grade || '',
        cornerBadge: `+${a0.plus}`,
        title: `${a0.Type} +${a0.plus} → +${a0.plus + 1}`,
        current: `최저 방어구`,
        target: `주스탯 · 입장컷`,
        costGold: cost,
        gainText: `딜 약 +${gain}%`,
        effScore: Math.max(30, Math.min(76, Math.round(35 + eff * 18))),
        tier: eff >= 0.65 ? 'A' : 'B',
      });
    }

    // 3) 보석 레벨업 (가장 레벨 낮은 보석 우선, 딜보석 우선 tie-break)
    const sortedGems = gems
      .filter((g) => Number(g.Level) > 0)
      .slice()
      .sort((a, b) => {
        const diff = (Number(a.Level) || 0) - (Number(b.Level) || 0);
        if (diff !== 0) return diff;
        const aDmg = /피해/.test(a.Name || '') ? 0 : 1;
        const bDmg = /피해/.test(b.Name || '') ? 0 : 1;
        return aDmg - bDmg;
      });
    if (sortedGems.length > 0 && Number(sortedGems[0].Level) < 10) {
      const g0 = sortedGems[0];
      const lv = Number(g0.Level) || 0;
      const nextLv = lv + 1;
      const isDmg = /피해/.test(g0.Name || '');
      const cost = nextLv <= 6 ? 25000 : nextLv === 7 ? 75000 : nextLv === 8 ? 220000 : nextLv === 9 ? 650000 : 1800000;
      const gain = nextLv <= 7 ? (isDmg ? 1.0 : 0.7) : nextLv === 8 ? (isDmg ? 1.2 : 0.9) : nextLv === 9 ? (isDmg ? 1.3 : 1.0) : (isDmg ? 1.5 : 1.1);
      const eff = gain / (cost / 100000);
      const gName = stripHtml(g0.Name || '').replace(/\d+레벨\s*/, '');
      items.push({
        id: 'gem_up',
        cat: 'gem',
        catLabel: '보석',
        scopeLabel: '유동 자산',
        icon: g0.Icon || '',
        grade: g0.Grade || '',
        cornerBadge: `${lv}`,
        title: `${gName || '보석'} ${lv} → ${nextLv}레벨`,
        current: `최저 레벨 보석`,
        target: `되팔기·이동 가능`,
        costGold: cost,
        gainText: `딜 약 +${gain}%`,
        effScore: Math.max(42, Math.min(92, Math.round(46 + eff * 20))),
        tier: eff >= 1.1 ? 'SS' : eff >= 0.7 ? 'S' : eff >= 0.35 ? 'A' : 'B',
      });
    }

    // 4) 마력주입 (빈 슬롯 / 8단계 미만 위상 균등화 / 옵션 개선)
    const miTypes = new Set(['성물', '인장', '목걸이', '귀걸이', '반지', '팔찌']);
    const magicParts = equip
      .filter((e) => miTypes.has(e.Type))
      .map((item) => {
        const mi = parseMagicInfo(item);
        const t1 = mi.lines.filter((l) => l.ot === 1).length + mi.lines.filter((l) => l.gt === 1).length;
        const t2Plus = mi.lines.filter((l) => l.ot <= 2).length + mi.lines.filter((l) => l.gt <= 2).length;
        const optT2Plus = mi.lines.filter((l) => l.ot <= 2).length;
        return {
          type: item.Type,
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

    const emptyParts = magicParts.filter((p) => p.lines.length === 0);
    if (emptyParts.length > 0) {
      const p0 = emptyParts[0];
      items.push({
        id: 'magic_empty',
        cat: 'magic',
        catLabel: '마력주입',
        scopeLabel: p0.isRelic ? '보구' : '장신구',
        icon: p0.icon,
        grade: p0.grade,
        cornerBadge: '빈칸',
        title: `${p0.type} 마력주입 채우기`,
        current: `미주입 (${emptyParts.length}부위 남음)`,
        target: `전 부위 기본 주입`,
        costGold: p0.isRelic ? 20000 : 12000,
        gainText: `전투력 즉시 상승`,
        effScore: 96,
        tier: 'SS',
      });
    }

    const lowPhaseParts = magicParts
      .filter((p) => p.lines.length > 0 && p.phase < 8)
      .sort((a, b) => a.phase - b.phase);
    if (lowPhaseParts.length > 0) {
      const p0 = lowPhaseParts[0];
      items.push({
        id: 'magic_phase',
        cat: 'magic',
        catLabel: '마력주입',
        scopeLabel: p0.isRelic ? '보구' : '장신구',
        icon: p0.icon,
        grade: p0.grade,
        cornerBadge: `${p0.phase}단`,
        title: `${p0.type} 위상 ${p0.phase} → ${Math.min(8, p0.phase + 2)}단계`,
        current: `평균 ${avgPhase.toFixed(1)}단계`,
        target: `8단계 균등화`,
        costGold: p0.isRelic ? 90000 : 45000,
        gainText: `기본+옵션 동시 상승`,
        effScore: 86,
        tier: 'S',
      });
    }

    const weakParts = magicParts
      .filter((p) => p.lines.length > 0 && !(p.t2Plus >= 3 && (p.t1 >= 2 || p.optT2Plus >= 2)))
      .sort((a, b) => a.t2Plus - b.t2Plus || a.t1 - b.t1);
    if (weakParts.length > 0) {
      const p0 = weakParts[0];
      items.push({
        id: 'magic_opt',
        cat: 'magic',
        catLabel: '마력주입',
        scopeLabel: p0.isRelic ? '보구' : '장신구',
        icon: p0.icon,
        grade: p0.grade,
        cornerBadge: `${p0.t2Plus}/6`,
        title: `${p0.type} 마력주입 옵션 개선`,
        current: `유효 ${p0.t2Plus}/6 (최상 ${p0.t1})`,
        target: `유효 3+ (최상 2+ / 옵션 상+ 2+)`,
        costGold: p0.isRelic ? 120000 : 50000,
        gainText: `중장기 딜 상승`,
        effScore: 54,
        tier: 'B',
      });
    }

    // 5) 유물 각인서 (원정대 공유!)
    const arkEngr = Array.isArray(engravings?.ArkPassiveEffects) ? engravings.ArkPassiveEffects : [];
    const incompleteEngr = arkEngr.filter((e) => Number(e.Level || 0) < 4);
    if (incompleteEngr.length > 0) {
      const e0 = incompleteEngr[0];
      const singleCost = 220000;
      const singleGain = 1.1;
      const eff = (singleGain / (singleCost / 100000)) * activeRosterCount;
      items.push({
        id: 'engrave_relic',
        cat: 'engrave',
        catLabel: '각인서',
        scopeLabel: `원정대 ×${activeRosterCount}`,
        icon: '',
        grade: '유물',
        cornerBadge: `×${activeRosterCount}`,
        title: `유물 각인서 · ${e0.Name || '핵심 각인'}`,
        current: `미완료 ${incompleteEngr.length}종`,
        target: `${activeRosterCount}캐릭 영구 공유`,
        costGold: singleCost,
        gainText: `캐릭당 +${singleGain}% ×${activeRosterCount}`,
        effScore: Math.min(95, Math.round(54 + eff * 12)),
        tier: activeRosterCount >= 3 ? 'SS' : 'S',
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
    const refreshBtn = gEl('button', 'btn-secondary', '↻ 새로고침');
    refreshBtn.type = 'button';
    refreshBtn.addEventListener('click', () => loadChar(selectedChar || rosterChars[0]?.CharacterName));
    controls.appendChild(refreshBtn);
    titleRow.appendChild(controls);
    headCard.appendChild(titleRow);

    if (!window.authState?.user) {
      headCard.appendChild(gEl('p', 'muted', '로그인하면 내 원정대 캐릭터의 실제 장비·보석·마력주입·각인서를 분석해 효율 순으로 추천합니다.'));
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

    // 1순위 추천 히어로 배너 (큰 썸네일 + 핵심 수치만!)
    if (topItem) {
      const hero = gEl('section', 'card growth-hero-card');
      const heroLeft = gEl('div', 'growth-hero-left');
      heroLeft.appendChild(makeThumb(topItem, 'is-lg'));
      const heroInfo = gEl('div', 'growth-hero-info');
      const badges = gEl('div', 'growth-item-top');
      badges.append(
        gEl('span', 'growth-rank', '1순위 추천'),
        gEl('span', `mi-tier-badge ${tierBadgeCls(topItem.tier)}`, topItem.tier),
        gEl('span', `growth-scope-chip ${topItem.cat === 'engrave' ? 'is-roster' : ''}`, topItem.scopeLabel)
      );
      heroInfo.append(
        badges,
        gEl('div', 'growth-hero-title', topItem.title),
        gEl('div', 'muted', `${topItem.current} → ${topItem.target}`)
      );
      heroLeft.appendChild(heroInfo);

      const heroRight = gEl('div', 'growth-hero-right');
      heroRight.append(
        gEl('div', 'growth-kpi-lbl', '예상 비용 / 상승'),
        gEl('div', 'growth-hero-cost', fmtGold(topItem.costGold)),
        gEl('div', 'growth-gain', `${topItem.gainText} · 전투력 ${report.combatPower ? report.combatPower.toLocaleString('ko-KR') : '-'}`)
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
      ['hone', '재련'],
      ['gem', '보석'],
      ['magic', '마력주입'],
      ['engrave', '각인서'],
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

    const filtered = report.items.filter((it) => activeFilter === 'all' || it.cat === activeFilter);
    const grid = gEl('div', 'growth-card-grid');

    filtered.forEach((it, idx) => {
      const card = gEl('div', `growth-v-card ${it.cat === 'engrave' ? 'is-roster' : ''}`);
      card.appendChild(makeThumb(it));

      const body = gEl('div', 'growth-v-body');
      const top = gEl('div', 'growth-item-top');
      top.append(
        gEl('span', 'growth-rank', `${idx + 1}순위`),
        gEl('span', `mi-tier-badge ${tierBadgeCls(it.tier)}`, it.tier),
        gEl('span', `growth-scope-chip ${it.cat === 'engrave' ? 'is-roster' : ''}`, it.scopeLabel)
      );
      body.append(
        top,
        gEl('div', 'growth-item-title', it.title),
        gEl('div', 'muted', `${it.current} → ${it.target}`)
      );

      const foot = gEl('div', 'growth-v-foot');
      foot.append(
        gEl('span', 'growth-cost', fmtGold(it.costGold)),
        gEl('span', 'growth-gain', it.gainText)
      );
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
