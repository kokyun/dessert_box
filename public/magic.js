// ==================== 관리자 전용: 마력주입 리롤 추천 & 가치 측정기 ====================
(function () {
  const navBtn = document.getElementById('nav-magic');
  const rootEl = document.getElementById('magic-root');

  const OPTIONS = [
    { key: 'skill_power', label: '스킬 위력', prob: 0.045, tier: 1, tag: '최상', cls: 'mi-t1' },
    { key: 'skill_dmg', label: '스킬 피해', prob: 0.070, tier: 2, tag: '상', cls: 'mi-t2' },
    { key: 'base_atk', label: '기본 공격력', prob: 0.105, tier: 3, tag: '중', cls: 'mi-t3' },
    { key: 'main_stat', label: '힘/민/지', prob: 0.180, tier: 4, tag: '하', cls: 'mi-t4' },
    { key: 'max_mp', label: '최대 마나', prob: 0.200, tier: 5, tag: '최하', cls: 'mi-t5' },
    { key: 'pdef', label: '물리 방어력', prob: 0.200, tier: 5, tag: '최하', cls: 'mi-t5' },
    { key: 'mdef', label: '마법 방어력', prob: 0.200, tier: 5, tag: '최하', cls: 'mi-t5' },
  ];

  const GRADES = [
    { key: 't1', label: '최상급', prob: 0.055, tier: 1, tag: '최상', cls: 'mi-t1' },
    { key: 't2', label: '상급', prob: 0.105, tier: 2, tag: '상', cls: 'mi-t2' },
    { key: 't3', label: '중급', prob: 0.240, tier: 3, tag: '중', cls: 'mi-t3' },
    { key: 't4', label: '하급', prob: 0.280, tier: 4, tag: '하', cls: 'mi-t4' },
    { key: 't5', label: '최하급', prob: 0.320, tier: 5, tag: '최하', cls: 'mi-t5' },
  ];

  const OPT_BY_KEY = Object.fromEntries(OPTIONS.map((o) => [o.key, o]));
  const GRD_BY_KEY = Object.fromEntries(GRADES.map((g) => [g.key, g]));

  let mode = 'accessory'; // 'accessory' | 'relic'
  let prices = {
    accessory: { corePrice: 239, rerollPrice: 50000, live: false },
    relic: { corePrice: 683, rerollPrice: 150000, live: false },
  };
  let slots = [
    { opt: 'skill_power', grd: 't3' },
    { opt: 'skill_dmg', grd: 't2' },
    { opt: 'base_atk', grd: 't4' },
  ];
  let rosterChars = [];
  let selectedChar = '';
  let loadedParts = []; // [{ label, type, isRelic, lines: [{ opt, grd }] }]
  let selectedPartIdx = -1;
  let loadStatus = '';

  function mEl(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function fmtGold(v) {
    const n = Math.round(Number(v) || 0);
    if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(2)}억 G`;
    if (n >= 10_000) return `${Math.round(n / 10_000).toLocaleString('ko-KR')}만 G`;
    return `${n.toLocaleString('ko-KR')} G`;
  }

  // 정확한 3줄 누적 점수 분포 사전 계산 (옵션/등급 실제 확률 기반, 1회만 계산)
  const OPT_P_BY_TIER = { 1: 0.045, 2: 0.070, 3: 0.105, 4: 0.180, 5: 0.600 };
  const OPT_SCORE_BY_TIER = { 1: 4.0, 2: 3.0, 3: 1.5, 4: 0.7, 5: 0.0 };
  const GRD_P_BY_TIER = { 1: 0.055, 2: 0.105, 3: 0.240, 4: 0.280, 5: 0.320 };
  const GRD_SCORE_BY_TIER = { 1: 3.5, 2: 2.5, 3: 1.0, 4: 0.4, 5: 0.0 };

  const SCORE_DIST = (() => {
    const lineDist = new Map();
    for (let ot = 1; ot <= 5; ot++) {
      for (let gt = 1; gt <= 5; gt++) {
        const sc = Math.round((OPT_SCORE_BY_TIER[ot] + GRD_SCORE_BY_TIER[gt]) * 10);
        lineDist.set(sc, (lineDist.get(sc) || 0) + OPT_P_BY_TIER[ot] * GRD_P_BY_TIER[gt]);
      }
    }
    let dist = new Map([[0, 1]]);
    for (let k = 0; k < 3; k++) {
      const next = new Map();
      for (const [s1, p1] of dist.entries()) {
        for (const [s2, p2] of lineDist.entries()) {
          const ns = s1 + s2;
          next.set(ns, (next.get(ns) || 0) + p1 * p2);
        }
      }
      dist = next;
    }
    return [...dist.entries()];
  })();

  function analyzeState(curSlots) {
    let t1 = 0;
    let t2Plus = 0;
    let optT2Plus = 0;
    let totalScoreInt = 0;

    for (const sl of curSlots) {
      const o = OPT_BY_KEY[sl.opt] || OPTIONS[6];
      const g = GRD_BY_KEY[sl.grd] || GRADES[4];
      if (o.tier === 1) t1++;
      if (o.tier <= 2) { t2Plus++; optT2Plus++; }
      if (g.tier === 1) t1++;
      if (g.tier <= 2) t2Plus++;
      totalScoreInt += Math.round((OPT_SCORE_BY_TIER[o.tier] + GRD_SCORE_BY_TIER[g.tier]) * 10);
    }

    let pAtLeast = 0;
    for (const [s, p] of SCORE_DIST) {
      if (s >= totalScoreInt) pAtLeast += p;
    }
    const equivProb = Math.max(1e-9, Math.min(1, pAtLeast));
    const expectedRolls = 1 / equivProb;
    const expectedValue = expectedRolls * Math.max(1, prices[mode].corePrice);

    let verdict = 'reinfuse';
    let label = '재주입';
    const isStrongReroll = t2Plus >= 3 && (t1 >= 2 || optT2Plus >= 2);
    const isMaybe =
      (t1 >= 2 && t2Plus < 3) ||
      (optT2Plus >= 2 && t2Plus < 3) ||
      (optT2Plus === 1 && t1 >= 1 && t2Plus >= 3);

    if (t2Plus === 6) {
      verdict = 'bis';
      label = '종결';
    } else if (isStrongReroll) {
      verdict = 'reroll';
      label = '리롤 추천';
    } else if (isMaybe) {
      verdict = 'maybe';
      label = '애매 (비추)';
    }

    // 등급과 예상 가치는 항상 같은 방향으로 단조 일치 (SSS: 최상3+상3 이상 = 10만회+)
    let tier = 'C';
    let tierCls = 'tier-c';
    if (expectedRolls >= 100000) { tier = 'SSS'; tierCls = 'tier-sss'; }
    else if (expectedRolls >= 5000) { tier = 'SS'; tierCls = 'tier-ss'; }
    else if (expectedRolls >= 250) { tier = 'S'; tierCls = 'tier-s'; }
    else if (expectedRolls >= 30) { tier = 'A'; tierCls = 'tier-a'; }
    else if (expectedRolls >= 7) { tier = 'B'; tierCls = 'tier-b'; }

    // 리롤 추천/애매 시: 뜨기 어려운 조건(옵션 11.5% > 등급 16.0%) 및 현재 낮은 티어 우선으로 리롤 추천 % 산출
    let rerollRecs = [];
    if (verdict === 'reroll' || verdict === 'maybe') {
      const pValidOpt = 0.045 + 0.07; // 11.5% (더 어려움)
      const pValidGrd = 0.055 + 0.105; // 16.0%
      const tierWeight = (t) => (t >= 5 ? 1.5 : t === 4 ? 1.25 : 1.0);
      const raw = [];
      curSlots.forEach((sl, idx) => {
        const o = OPT_BY_KEY[sl.opt] || OPTIONS[6];
        const g = GRD_BY_KEY[sl.grd] || GRADES[4];
        if (o.tier >= 3) {
          raw.push({
            idx,
            kind: 'opt',
            label: `${idx + 1}줄 옵션`,
            current: o.label,
            hitPct: pValidOpt * 100,
            weight: (1 / pValidOpt) * tierWeight(o.tier),
          });
        }
        if (g.tier >= 3) {
          raw.push({
            idx,
            kind: 'grd',
            label: `${idx + 1}줄 등급`,
            current: g.label,
            hitPct: pValidGrd * 100,
            weight: (1 / pValidGrd) * tierWeight(g.tier),
          });
        }
      });
      const totalW = raw.reduce((s, x) => s + x.weight, 0);
      if (totalW > 0) {
        rerollRecs = raw
          .map((x) => ({ ...x, recPct: Math.round((x.weight / totalW) * 100) }))
          .sort((a, b) => b.weight - a.weight);
      }
    }

    return { verdict, label, tier, tierCls, expectedValue, rerollRecs };
  }

  const OPT_TEXT_MAP = [
    [/스킬\s*위력/, 'skill_power'],
    [/스킬\s*피해/, 'skill_dmg'],
    [/기본\s*공격력/, 'base_atk'],
    [/힘|민첩|지능/, 'main_stat'],
    [/최대\s*마나/, 'max_mp'],
    [/물리\s*방어력/, 'pdef'],
    [/마법\s*방어력/, 'mdef'],
  ];
  const COLOR_GRD_MAP = {
    '#fe9600': 't1',
    '#ce43fc': 't2',
    '#00b5ff': 't3',
    '#91fe02': 't4',
    '#ffffff': 't5',
  };

  function parseArmoryMagicParts(equipment) {
    const out = [];
    const counts = {};
    const validTypes = new Set(['성물', '인장', '목걸이', '귀걸이', '반지', '팔찌']);
    for (const item of equipment || []) {
      if (!validTypes.has(item.Type)) continue;
      let lines = [];
      try {
        const tip = JSON.parse(item.Tooltip || '{}');
        for (const v of Object.values(tip)) {
          if (!v || v.type !== 'ItemPartBox') continue;
          const h = String(v.value?.Element_000 || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          if (!h.includes('마력 주입 효과')) continue;
          const rawB = String(v.value?.Element_001 || '');
          for (const part of rawB.split(/<br\s*\/?>/i)) {
            const clean = part.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            if (!clean) continue;
            const cm = part.match(/COLOR=['"](#[0-9a-fA-F]{6})['"]/i);
            const grd = (cm && COLOR_GRD_MAP[cm[1].toLowerCase()]) || 't5';
            let opt = 'max_mp';
            for (const [re, key] of OPT_TEXT_MAP) {
              if (re.test(clean)) { opt = key; break; }
            }
            lines.push({ opt, grd });
          }
        }
      } catch {}
      if (!lines.length) continue;
      while (lines.length < 3) lines.push({ opt: 'max_mp', grd: 't5' });
      counts[item.Type] = (counts[item.Type] || 0) + 1;
      const dupIdx = counts[item.Type];
      const label = ['귀걸이', '반지'].includes(item.Type) ? `${item.Type}${dupIdx}` : item.Type;
      out.push({
        label,
        type: item.Type,
        isRelic: item.Type === '성물' || item.Type === '인장',
        lines: lines.slice(0, 3),
      });
    }
    const order = { 성물: 0, 인장: 1, 목걸이: 2, 귀걸이: 3, 반지: 4, 팔찌: 5 };
    out.sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9));
    return out;
  }

  async function loadCharacterParts(charName) {
    if (!charName) return;
    selectedChar = charName;
    loadStatus = '불러오는 중...';
    loadedParts = [];
    selectedPartIdx = -1;
    render();
    try {
      const res = await fetch(`/api/armory/${encodeURIComponent(charName)}`, { cache: 'no-store' });
      if (!res.ok) {
        loadStatus = '조회 실패';
        render();
        return;
      }
      const json = await res.json();
      const equip = json?.data?.equipment || [];
      loadedParts = parseArmoryMagicParts(equip);
      loadStatus = loadedParts.length ? '' : '마력주입 부위 없음';
      if (loadedParts.length) {
        selectedPartIdx = 0;
        slots = loadedParts[0].lines.map((l) => ({ ...l }));
        mode = loadedParts[0].isRelic ? 'relic' : 'accessory';
      }
    } catch {
      loadStatus = '오류';
    }
    render();
  }

  async function loadRosterChars() {
    const mainName = window.authState?.user?.main_character_name;
    if (!mainName) return;
    try {
      const res = await fetch(`/api/roster/${encodeURIComponent(mainName)}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const parseI = (v) => parseFloat(String(v || '0').replace(/,/g, '')) || 0;
      rosterChars = (Array.isArray(data?.siblings) ? data.siblings : [])
        .slice()
        .sort((a, b) => parseI(b.ItemAvgLevel) - parseI(a.ItemAvgLevel));
      if (!selectedChar && rosterChars.length) {
        selectedChar = rosterChars[0].CharacterName;
      }
      render();
    } catch {}
  }

  function render() {
    if (!rootEl) return;
    rootEl.innerHTML = '';

    const p = prices[mode];
    const res = analyzeState(slots);

    // 1) 직관적 판정 + 가치 KPI 카드 (설명 제거, 핵심만 크게)
    const heroCard = mEl('section', `card magic-verdict-card is-${res.verdict}`);
    const heroRow = mEl('div', 'magic-hero-row');

    const verdictWrap = mEl('div', 'magic-verdict-group');
    verdictWrap.appendChild(mEl('span', `mi-tier-badge magic-hero-tier ${res.tierCls}`, res.tier));
    verdictWrap.appendChild(mEl('div', `magic-big-verdict is-${res.verdict}`, res.label));

    const kpis = mEl('div', 'magic-hero-kpis');
    const vBox = mEl('div', `magic-kpi-box magic-value-box ${res.tierCls}`);
    vBox.append(
      mEl('div', 'magic-kpi-lbl', '현재 가치'),
      mEl('div', `magic-kpi-val magic-value-text ${res.tierCls}`, fmtGold(res.expectedValue))
    );
    kpis.appendChild(vBox);

    heroRow.append(verdictWrap, kpis);
    heroCard.appendChild(heroRow);
    rootEl.appendChild(heroCard);

    // 2) 부위 + 3줄 선택 카드 (군더더기 없이 추천·측정만)
    const card = mEl('section', 'card');
    const head = mEl('div', 'card-title');
    head.appendChild(mEl('span', '', '마력주입 리롤 추천 · 가치 측정'));
    const pills = mEl('div', 'filter-pills');
    [
      ['accessory', '장신구'],
      ['relic', '보구'],
    ].forEach(([k, txt]) => {
      const b = mEl('button', `pill ${mode === k ? 'active' : ''}`, txt);
      b.type = 'button';
      b.addEventListener('click', () => {
        mode = k;
        render();
      });
      pills.appendChild(b);
    });
    head.appendChild(pills);
    card.appendChild(head);

    // 내 원정대 캐릭터 불러오기 바
    if (rosterChars.length || loadStatus) {
      const loadBar = mEl('div', 'magic-load-bar');
      if (rosterChars.length) {
        const cSel = document.createElement('select');
        cSel.className = 'magic-char-select';
        for (const c of rosterChars) {
          const op = document.createElement('option');
          op.value = c.CharacterName;
          op.textContent = `${c.CharacterName} (${c.CharacterClassName} · ${c.ItemAvgLevel})`;
          if (c.CharacterName === selectedChar) op.selected = true;
          cSel.appendChild(op);
        }
        cSel.addEventListener('change', () => loadCharacterParts(cSel.value));
        const loadBtn = mEl('button', 'btn-secondary', '불러오기');
        loadBtn.type = 'button';
        loadBtn.addEventListener('click', () => loadCharacterParts(cSel.value));
        loadBar.append(cSel, loadBtn);
      }
      if (loadedParts.length) {
        const pWrap = mEl('div', 'filter-pills');
        loadedParts.forEach((pt, idx) => {
          const pb = mEl('button', `pill ${idx === selectedPartIdx ? 'active' : ''}`, pt.label);
          pb.type = 'button';
          pb.addEventListener('click', () => {
            selectedPartIdx = idx;
            slots = pt.lines.map((l) => ({ ...l }));
            mode = pt.isRelic ? 'relic' : 'accessory';
            render();
          });
          pWrap.appendChild(pb);
        });
        loadBar.appendChild(pWrap);
      } else if (loadStatus) {
        loadBar.appendChild(mEl('span', 'muted', loadStatus));
      }
      card.appendChild(loadBar);
    }

    const grid = mEl('div', 'mi-drum-wrap');
    const topRec = res.rerollRecs?.[0] || null;

    // 리롤 대상 추천 요약 바 (가장 높은 %를 1순위로 선정)
    if (res.rerollRecs?.length) {
      const recBar = mEl('div', 'magic-rec-bar');
      recBar.appendChild(
        mEl(
          'div',
          'magic-rec-top',
          `🎯 1순위 리롤 추천: ${topRec.label} (${topRec.current}) · 추천도 ${topRec.recPct}%`
        )
      );
      const pillsRow = mEl('div', 'magic-rec-list');
      res.rerollRecs.forEach((rc, rIdx) => {
        pillsRow.appendChild(
          mEl(
            'span',
            `badge ${rIdx === 0 ? 'green' : ''}`,
            `${rIdx === 0 ? '★ ' : ''}${rc.label} ${rc.recPct}%`
          )
        );
      });
      recBar.appendChild(pillsRow);
      card.appendChild(recBar);
    }

    slots.forEach((sl, idx) => {
      const o = OPT_BY_KEY[sl.opt] || OPTIONS[0];
      const g = GRD_BY_KEY[sl.grd] || GRADES[0];
      const isTopOpt = topRec && topRec.idx === idx && topRec.kind === 'opt';
      const isTopGrd = topRec && topRec.idx === idx && topRec.kind === 'grd';
      const optRec = (res.rerollRecs || []).find((r) => r.idx === idx && r.kind === 'opt');
      const grdRec = (res.rerollRecs || []).find((r) => r.idx === idx && r.kind === 'grd');

      const row = mEl('div', 'mi-drum-row');

      // 왼쪽 리롤 원형 아이콘 (옵션)
      const optDial = mEl('div', `mi-drum-dial ${isTopOpt ? 'is-top' : optRec ? 'is-cand' : ''}`, '↻');
      if (isTopOpt) optDial.title = `1순위 리롤 추천 (${optRec.recPct}%)`;
      else if (optRec) optDial.title = `리롤 후보 (${optRec.recPct}%)`;

      // 왼쪽 칸 (옵션) — 최상(tier 1)일 때만 연두색/청록 발광 배경!
      const optCell = mEl(
        'div',
        `mi-drum-cell is-opt ${o.tier === 1 ? 'is-top-grade' : ''} ${isTopOpt ? 'is-reroll-target' : ''}`
      );
      const optSel = document.createElement('select');
      optSel.className = `mi-drum-select ${o.cls}`;
      for (const item of OPTIONS) {
        const op = document.createElement('option');
        op.value = item.key;
        op.textContent = item.label;
        if (item.key === sl.opt) op.selected = true;
        optSel.appendChild(op);
      }
      optSel.addEventListener('change', () => {
        slots[idx].opt = optSel.value;
        render();
      });
      optCell.appendChild(optSel);
      if (isTopOpt) optCell.appendChild(mEl('span', 'mi-drum-rec-tag is-top', `1순위 ${optRec.recPct}%`));
      else if (optRec) optCell.appendChild(mEl('span', 'mi-drum-rec-tag', `${optRec.recPct}%`));

      // 오른쪽 칸 (등급) — 최상(tier 1)일 때만 연두색/청록 발광 배경!
      const grdCell = mEl(
        'div',
        `mi-drum-cell is-grd ${g.tier === 1 ? 'is-top-grade' : ''} ${isTopGrd ? 'is-reroll-target' : ''}`
      );
      const grdSel = document.createElement('select');
      grdSel.className = `mi-drum-select ${g.cls}`;
      for (const item of GRADES) {
        const op = document.createElement('option');
        op.value = item.key;
        op.textContent = item.label;
        if (item.key === sl.grd) op.selected = true;
        grdSel.appendChild(op);
      }
      grdSel.addEventListener('change', () => {
        slots[idx].grd = grdSel.value;
        render();
      });
      grdCell.appendChild(grdSel);
      if (isTopGrd) grdCell.appendChild(mEl('span', 'mi-drum-rec-tag is-top', `1순위 ${grdRec.recPct}%`));
      else if (grdRec) grdCell.appendChild(mEl('span', 'mi-drum-rec-tag', `${grdRec.recPct}%`));

      // 오른쪽 리롤 원형 아이콘 (등급)
      const grdDial = mEl('div', `mi-drum-dial ${isTopGrd ? 'is-top' : grdRec ? 'is-cand' : ''}`, '↻');
      if (isTopGrd) grdDial.title = `1순위 리롤 추천 (${grdRec.recPct}%)`;
      else if (grdRec) grdDial.title = `리롤 후보 (${grdRec.recPct}%)`;

      row.append(optDial, optCell, grdCell, grdDial);
      grid.appendChild(row);
    });
    card.appendChild(grid);

    // 관리자 전용: 리롤권 기준 가격 설정 (일반 회원은 숨김)
    if (window.authState?.isAdmin) {
      const adminBar = mEl('form', 'magic-load-bar');
      adminBar.style.marginTop = '12px';
      adminBar.style.marginBottom = '0';
      adminBar.appendChild(mEl('span', 'badge green', '관리자'));

      const mkAdminNum = (lbl, val) => {
        const w = mEl('label', 'magic-num-field');
        w.appendChild(mEl('span', 'muted', lbl));
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.min = '0';
        inp.value = String(val);
        inp.style.width = '104px';
        w.appendChild(inp);
        return { wrap: w, inp };
      };
      const accR = mkAdminNum('장신구 리롤권(G)', prices.accessory.rerollPrice);
      const relR = mkAdminNum('보구 리롤권(G)', prices.relic.rerollPrice);
      const saveBtn = mEl('button', 'btn-secondary', '기준가 저장');
      saveBtn.type = 'submit';
      adminBar.append(accR.wrap, relR.wrap, saveBtn);
      adminBar.addEventListener('submit', async (e) => {
        e.preventDefault();
        const aVal = Math.max(0, Number(accR.inp.value) || 0);
        const rVal = Math.max(0, Number(relR.inp.value) || 0);
        saveBtn.disabled = true;
        try {
          const r = await fetch('/api/magic-prices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ accessory_reroll: aVal, relic_reroll: rVal }),
          });
          if (r.ok) {
            prices.accessory.rerollPrice = aVal;
            prices.relic.rerollPrice = rVal;
            render();
          }
        } finally {
          saveBtn.disabled = false;
        }
      });
      card.appendChild(adminBar);
    }

    rootEl.appendChild(card);

    // 3) 하단 참고용 확률표 (시선 분산 없도록 작고 차분하게 배치)
    const probCard = mEl('section', 'card mi-prob-card');
    probCard.appendChild(mEl('div', 'mi-prob-heading', '참고 · 마력주입 확률표'));
    const probGrid = mEl('div', 'mi-prob-grid');

    const buildProbTable = (title, rows) => {
      const box = mEl('div', 'mi-prob-box');
      box.appendChild(mEl('div', 'mi-prob-title', title));
      const tbl = mEl('table', 'mi-prob-table');
      const tbody = document.createElement('tbody');
      for (const item of rows) {
        const tr = document.createElement('tr');
        const tdName = mEl('td', '', item.label);
        const tdTag = document.createElement('td');
        tdTag.appendChild(mEl('span', `mi-prob-tag ${item.cls}`, item.tag));
        const tdPct = mEl('td', 'mi-prob-pct', `${(item.prob * 100).toFixed(1)}%`);
        tr.append(tdName, tdTag, tdPct);
        tbody.appendChild(tr);
      }
      tbl.appendChild(tbody);
      box.appendChild(tbl);
      return box;
    };

    probGrid.append(buildProbTable('옵션 확률', OPTIONS), buildProbTable('등급 확률', GRADES));
    probCard.appendChild(probGrid);
    rootEl.appendChild(probCard);
  }

  async function loadMagicView() {
    render();
    loadRosterChars();
    try {
      const res = await fetch('/api/magic-prices', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data?.accessory?.core?.minPrice) {
          prices.accessory.corePrice = data.accessory.core.minPrice;
          prices.accessory.live = !data.accessory.core.fallback;
        }
        if (data?.relic?.core?.minPrice) {
          prices.relic.corePrice = data.relic.core.minPrice;
          prices.relic.live = !data.relic.core.fallback;
        }
        if (data?.accessory?.rerollGold) prices.accessory.rerollPrice = Number(data.accessory.rerollGold);
        if (data?.relic?.rerollGold) prices.relic.rerollPrice = Number(data.relic.rerollGold);
        render();
      }
    } catch {}
  }

  window.loadMagicView = loadMagicView;
  if (navBtn) navBtn.addEventListener('click', loadMagicView);
})();
