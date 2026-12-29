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

  function analyzeState(curSlots) {
    let t1 = 0;
    let t2Plus = 0;
    let optT2Plus = 0;
    let optT1 = 0;
    let grdT2Plus = 0;
    let grdT1 = 0;

    const pOptT2Plus = 0.045 + 0.07;
    const pGrdT2Plus = 0.055 + 0.105;

    for (const sl of curSlots) {
      const o = OPT_BY_KEY[sl.opt] || OPTIONS[6];
      const g = GRD_BY_KEY[sl.grd] || GRADES[4];
      if (o.tier === 1) { t1++; optT1++; }
      if (o.tier <= 2) { t2Plus++; optT2Plus++; }
      if (g.tier === 1) { t1++; grdT1++; }
      if (g.tier <= 2) { t2Plus++; grdT2Plus++; }
    }

    const binomAtLeast = (p, k) => {
      let sum = 0;
      const fact = [1, 1, 2, 6];
      for (let i = k; i <= 3; i++) {
        sum += (fact[3] / (fact[i] * fact[3 - i])) * Math.pow(p, i) * Math.pow(1 - p, 3 - i);
      }
      return sum;
    };

    const pOpt = binomAtLeast(pOptT2Plus, optT2Plus) * (optT1 > 0 ? Math.pow(0.045 / pOptT2Plus, optT1) : 1);
    const pGrd = binomAtLeast(pGrdT2Plus, grdT2Plus) * (grdT1 > 0 ? Math.pow(0.055 / pGrdT2Plus, grdT1) : 1);
    const equivProb = Math.max(1e-9, Math.min(1, pOpt * pGrd));
    const expectedValue = (1 / equivProb) * Math.max(1, prices[mode].corePrice);

    let verdict = 'reinfuse';
    let label = '재주입';
    if (t2Plus === 6) {
      verdict = 'bis';
      label = '종결';
    } else if (optT2Plus === 1 && t1 >= 1 && t2Plus >= 3 && t1 < 2) {
      verdict = 'maybe';
      label = '애매 (비추)';
    } else if (t1 >= 2 || t2Plus >= 3 || optT2Plus >= 2) {
      verdict = 'reroll';
      label = '리롤 추천';
    }

    return { verdict, label, t1, t2Plus, optT2Plus, expectedValue };
  }

  function render() {
    if (!rootEl) return;
    rootEl.innerHTML = '';
    if (!window.authState?.isAdmin) return;

    const p = prices[mode];
    const res = analyzeState(slots);

    // 1) 직관적 판정 + 가치 KPI 카드 (설명 제거, 핵심만 크게)
    const heroCard = mEl('section', `card magic-verdict-card is-${res.verdict}`);
    const heroRow = mEl('div', 'magic-hero-row');

    const badgeBox = mEl('div', `magic-big-verdict is-${res.verdict}`, res.label);

    const kpis = mEl('div', 'magic-hero-kpis');
    const vBox = mEl('div', 'magic-kpi-box');
    vBox.append(mEl('div', 'magic-kpi-lbl', '현재 가치'), mEl('div', 'magic-kpi-val', fmtGold(res.expectedValue)));
    const sBox = mEl('div', 'magic-kpi-box');
    sBox.append(
      mEl('div', 'magic-kpi-lbl', '핵심 개수'),
      mEl('div', 'magic-kpi-val', `상+ ${res.t2Plus}/6`),
      mEl('div', 'magic-kpi-sub', `최상 ${res.t1} · 옵션 상+ ${res.optT2Plus}`)
    );
    kpis.append(vBox, sBox);

    heroRow.append(badgeBox, kpis);
    heroCard.appendChild(heroRow);
    rootEl.appendChild(heroCard);

    // 2) 부위/시세 + 3줄 선택 카드
    const card = mEl('section', 'card');
    const head = mEl('div', 'card-title');
    head.appendChild(mEl('span', '', '마력주입 리롤 추천 · 가치 측정'));
    head.appendChild(mEl('span', `badge ${p.live ? 'green' : 'gold'}`, p.live ? 'API 시세' : '기본 시세'));
    card.appendChild(head);

    const topBar = mEl('div', 'magic-top-controls');
    const pills = mEl('div', 'filter-pills');
    [
      ['accessory', '장신구 (리롤 5만G)'],
      ['relic', '보구 (리롤 15만G)'],
    ].forEach(([k, txt]) => {
      const b = mEl('button', `pill ${mode === k ? 'active' : ''}`, txt);
      b.type = 'button';
      b.addEventListener('click', () => {
        mode = k;
        render();
      });
      pills.appendChild(b);
    });

    const priceInputs = mEl('div', 'magic-price-inputs');
    const mkNum = (lbl, val, onChg) => {
      const w = mEl('label', 'magic-num-field');
      w.appendChild(mEl('span', 'muted', lbl));
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '0';
      inp.value = String(val);
      inp.style.width = '104px';
      inp.addEventListener('change', () => {
        onChg(Math.max(0, Number(inp.value) || 0));
        render();
      });
      w.appendChild(inp);
      return w;
    };
    priceInputs.append(
      mkNum(mode === 'accessory' ? '장신구 마력핵(G)' : '보구 마력핵(G)', p.corePrice, (v) => (p.corePrice = v)),
      mkNum('리롤권 가치(G)', p.rerollPrice, (v) => (p.rerollPrice = v))
    );
    topBar.append(pills, priceInputs);
    card.appendChild(topBar);

    const grid = mEl('div', 'magic-slots-grid');
    slots.forEach((sl, idx) => {
      const o = OPT_BY_KEY[sl.opt] || OPTIONS[0];
      const g = GRD_BY_KEY[sl.grd] || GRADES[0];

      const row = mEl('div', 'magic-slot-row');
      row.appendChild(mEl('div', 'magic-slot-idx', `${idx + 1}줄`));

      const optWrap = mEl('div', 'magic-slot-cell');
      const optHead = mEl('div', 'magic-cell-head');
      optHead.append(mEl('span', `mi-grade-pill ${o.cls}`, o.tag), mEl('span', 'muted', `${(o.prob * 100).toFixed(1)}%`));
      const optSel = document.createElement('select');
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
      optWrap.append(optHead, optSel);

      const grdWrap = mEl('div', 'magic-slot-cell');
      const grdHead = mEl('div', 'magic-cell-head');
      grdHead.append(mEl('span', `mi-grade-pill ${g.cls}`, g.tag), mEl('span', 'muted', `${(g.prob * 100).toFixed(1)}%`));
      const grdSel = document.createElement('select');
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
      grdWrap.append(grdHead, grdSel);

      row.append(optWrap, grdWrap);
      grid.appendChild(row);
    });
    card.appendChild(grid);
    card.appendChild(mEl('div', 'message', '기준: 리롤(최상 2+ / 상+ 3+ / 옵션 상상+) · 애매(옵션 1줄+상상최상) · 종결(상+ 6/6)'));
    rootEl.appendChild(card);
  }

  async function loadMagicView() {
    render();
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
        render();
      }
    } catch {}
  }

  window.loadMagicView = loadMagicView;
  if (navBtn) navBtn.addEventListener('click', loadMagicView);
})();
