// ==================== 놀이터 > 마력주입 시뮬레이터 & 가치 측정기 ====================
(function () {
  const navBtn = document.getElementById('nav-magic');
  const rootEl = document.getElementById('magic-root');

  const OPTIONS = [
    { key: 'skill_power', label: '스킬 위력', prob: 0.045, tier: 1, tag: '최상' },
    { key: 'skill_dmg', label: '스킬 피해', prob: 0.070, tier: 2, tag: '상' },
    { key: 'base_atk', label: '기본 공격력', prob: 0.105, tier: 3, tag: '중' },
    { key: 'main_stat', label: '힘 / 민첩 / 지능', prob: 0.180, tier: 4, tag: '하' },
    { key: 'max_mp', label: '최대 마나', prob: 0.200, tier: 5, tag: '무효' },
    { key: 'pdef', label: '물리 방어력', prob: 0.200, tier: 5, tag: '무효' },
    { key: 'mdef', label: '마법 방어력', prob: 0.200, tier: 5, tag: '무효' },
  ];

  const GRADES = [
    { key: 't1', label: '최상급', prob: 0.055, tier: 1, tag: '최상' },
    { key: 't2', label: '상급', prob: 0.105, tier: 2, tag: '상' },
    { key: 't3', label: '중급', prob: 0.240, tier: 3, tag: '중' },
    { key: 't4', label: '하급', prob: 0.280, tier: 4, tag: '하' },
    { key: 't5', label: '최하급', prob: 0.320, tier: 5, tag: '최하' },
  ];

  const OPT_BY_KEY = Object.fromEntries(OPTIONS.map((o) => [o.key, o]));
  const GRD_BY_KEY = Object.fromEntries(GRADES.map((g) => [g.key, g]));

  // 상태
  let mode = 'accessory'; // 'accessory' | 'relic'
  let prices = {
    accessory: { corePrice: 239, coreAvg: 253, rerollPrice: 50000, live: false },
    relic: { corePrice: 683, coreAvg: 719, rerollPrice: 150000, live: false },
  };
  let infuseExtraGold = 0; // 순수 골드 + 마력핵 수량 조절
  let coreCountPerInfuse = 1;
  let rerollsLeft = 3;
  let slots = [
    { opt: 'skill_power', grd: 't3' },
    { opt: 'skill_dmg', grd: 't2' },
    { opt: 'base_atk', grd: 't4' },
  ];
  let stats = { infuseCount: 0, rerollCount: 0, spentGold: 0 };

  function mEl(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function weightedPick(arr) {
    const r = Math.random();
    let acc = 0;
    for (const item of arr) {
      acc += item.prob;
      if (r <= acc) return item;
    }
    return arr[arr.length - 1];
  }

  function fmtGold(v) {
    const n = Math.round(Number(v) || 0);
    if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(2)}억 G`;
    if (n >= 10_000) return `${Math.round(n / 10_000).toLocaleString('ko-KR')}만 ${(n % 10_000).toLocaleString('ko-KR')} G`.replace(' 0 G', ' G');
    return `${n.toLocaleString('ko-KR')} G`;
  }

  function fmtPct(p) {
    const pct = p * 100;
    if (pct >= 1) return `${pct.toFixed(2)}%`;
    if (pct >= 0.01) return `${pct.toFixed(4)}%`;
    return `${pct.toFixed(6)}%`;
  }

  function getInfuseCost() {
    const p = prices[mode];
    return p.corePrice * coreCountPerInfuse + infuseExtraGold;
  }

  function getRerollCost() {
    return prices[mode].rerollPrice;
  }

  // 현재 상태 분석 & 리롤 추천 & 골드 가치 계산
  function analyzeState(curSlots) {
    let t1Count = 0;
    let t2PlusCount = 0;
    let optT2Plus = 0;
    let optT1 = 0;
    let grdT2Plus = 0;
    let grdT1 = 0;

    // 1) 개별 희귀도 확률 곱 (옵션 3 + 등급 3)
    let jointProb = 1;
    // 2) "유효 조합 기준 가치" 산출을 위한 옵션/등급 2티어+ 확률
    const pOptT2Plus = 0.045 + 0.07; // 11.5%
    const pGrdT2Plus = 0.055 + 0.105; // 16.0%

    for (const sl of curSlots) {
      const o = OPT_BY_KEY[sl.opt] || OPTIONS[6];
      const g = GRD_BY_KEY[sl.grd] || GRADES[4];
      jointProb *= o.prob * g.prob;

      if (o.tier === 1) { t1Count++; optT1++; }
      if (o.tier <= 2) { t2PlusCount++; optT2Plus++; }
      if (g.tier === 1) { t1Count++; grdT1++; }
      if (g.tier <= 2) { t2PlusCount++; grdT2Plus++; }
    }

    // 이항 확률 헬퍼: P(X >= k) out of n=3
    const binomAtLeast = (p, k) => {
      let sum = 0;
      const fact = [1, 1, 2, 6];
      for (let i = k; i <= 3; i++) {
        const comb = fact[3] / (fact[i] * fact[3 - i]);
        sum += comb * Math.pow(p, i) * Math.pow(1 - p, 3 - i);
      }
      return sum;
    };

    // 현재와 동급 이상의 옵션/등급 구성이 나올 확률 (단순하고 직관적인 누적 확률)
    const pOptAtLeast = binomAtLeast(pOptT2Plus, optT2Plus);
    const pGrdAtLeast = binomAtLeast(pGrdT2Plus, grdT2Plus);
    // 옵션 최상(1티어) 개수 추가 가중치 보정
    const pOptT1Factor = optT1 > 0 ? Math.pow(0.045 / pOptT2Plus, optT1) : 1;
    const pGrdT1Factor = grdT1 > 0 ? Math.pow(0.055 / pGrdT2Plus, grdT1) : 1;
    const equivProb = Math.max(1e-9, Math.min(1, pOptAtLeast * pGrdAtLeast * pOptT1Factor * pGrdT1Factor));
    const expectedRolls = 1 / equivProb;

    // 기준 단가: 1회 주입 비용 (최소 1회 리롤 가치와 연동해 현실적인 마력주입 시장 가치 산정)
    const unitCost = Math.max(1, getInfuseCost());
    const estimatedValueGold = expectedRolls * unitCost;

    // 판정 로직 (사용자 기준 100% 반영)
    let verdict = 'reinfuse'; // 'bis' | 'reroll' | 'reinfuse'
    let verdictTitle = '🔄 재주입 권장 (리롤권 아끼기)';
    const reasons = [];

    if (t2PlusCount === 6) {
      verdict = 'bis';
      verdictTitle = '👑 종결! (2등급 이상 6개 모두 달성)';
      reasons.push('옵션 3개 + 등급 3개 모두 상(2등급) 이상으로 완성되었습니다.');
    } else {
      if (t1Count >= 2) reasons.push(`최상(1등급) ${t1Count}개 보유 (2개 이상 기준 충족)`);
      if (t2PlusCount >= 3) reasons.push(`상(2등급) 이상 합계 ${t2PlusCount}개 (3개 이상 기준 충족)`);
      if (optT2Plus >= 2) {
        const label = optT2Plus === 3 ? '상상상' : '상상';
        reasons.push(`옵션이 더 어렵고 현재 옵션이 [${label}] (${optT2Plus}줄 상 이상)`);
      }
      if (reasons.length) {
        verdict = 'reroll';
        verdictTitle = '✨ 리롤권(마력 제어기) 사용 추천!';
      } else {
        reasons.push(`최상 ${t1Count}개 · 상 이상 합계 ${t2PlusCount}개 · 옵션 상 이상 ${optT2Plus}개 (기준 미달)`);
      }
    }

    return {
      t1Count,
      t2PlusCount,
      optT2Plus,
      optT1,
      grdT2Plus,
      grdT1,
      jointProb,
      equivProb,
      expectedRolls,
      estimatedValueGold,
      verdict,
      verdictTitle,
      reasons,
    };
  }

  function doInfuse(silent = false) {
    slots = [0, 1, 2].map(() => ({
      opt: weightedPick(OPTIONS).key,
      grd: weightedPick(GRADES).key,
    }));
    rerollsLeft = 3;
    stats.infuseCount += 1;
    stats.spentGold += getInfuseCost();
    if (!silent) render();
  }

  function doReroll(idx, kind) {
    if (rerollsLeft <= 0) {
      alert('남은 변성(리롤) 횟수가 없습니다. 재주입하세요.');
      return;
    }
    if (kind === 'opt') {
      slots[idx].opt = weightedPick(OPTIONS).key;
    } else {
      slots[idx].grd = weightedPick(GRADES).key;
    }
    rerollsLeft -= 1;
    stats.rerollCount += 1;
    stats.spentGold += getRerollCost();
    render();
  }

  function doAutoInfuse() {
    for (let i = 0; i < 1000; i++) {
      doInfuse(true);
      const res = analyzeState(slots);
      if (res.verdict === 'reroll' || res.verdict === 'bis') break;
    }
    render();
  }

  function tierBadgeClass(tier) {
    if (tier === 1) return 'gold';
    if (tier === 2) return 'green';
    return '';
  }

  function render() {
    if (!rootEl) return;
    rootEl.innerHTML = '';
    const p = prices[mode];
    const analysis = analyzeState(slots);

    // 1) 상단 설정 & 시세 카드
    const topCard = mEl('section', 'card');
    const head = mEl('div', 'card-title');
    head.appendChild(mEl('span', '', '놀이터 · 마력주입 시뮬레이터 & 가치 측정기'));
    head.appendChild(
      mEl('span', `badge ${p.live ? 'green' : 'gold'}`, p.live ? '거래소 실시간 API 반영' : '기본 시세')
    );
    topCard.appendChild(head);

    const modeRow = mEl('div', 'magic-top-controls');
    const modePills = mEl('div', 'filter-pills');
    [
      ['accessory', '장신구 (리롤 5만G)'],
      ['relic', '보구 (리롤 15만G · 3배)'],
    ].forEach(([k, label]) => {
      const b = mEl('button', `pill ${mode === k ? 'active' : ''}`, label);
      b.type = 'button';
      b.addEventListener('click', () => {
        mode = k;
        render();
      });
      modePills.appendChild(b);
    });
    modeRow.appendChild(modePills);

    const priceRow = mEl('div', 'magic-price-inputs');
    const mkNum = (lbl, val, onChange, width = '96px') => {
      const wrap = mEl('label', 'magic-num-field');
      wrap.appendChild(mEl('span', 'muted', lbl));
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '0';
      inp.value = String(val);
      inp.style.width = width;
      inp.addEventListener('change', () => {
        onChange(Math.max(0, Number(inp.value) || 0));
        render();
      });
      wrap.appendChild(inp);
      return wrap;
    };
    priceRow.append(
      mkNum(mode === 'accessory' ? '장신구 마력핵(G)' : '보구 마력핵(G)', p.corePrice, (v) => (p.corePrice = v)),
      mkNum('1회 소모 개수', coreCountPerInfuse, (v) => (coreCountPerInfuse = Math.max(1, v)), '68px'),
      mkNum('추가 골드(G)', infuseExtraGold, (v) => (infuseExtraGold = v)),
      mkNum('리롤권 가치(G)', p.rerollPrice, (v) => (p.rerollPrice = v), '110px')
    );
    modeRow.appendChild(priceRow);
    topCard.appendChild(modeRow);
    rootEl.appendChild(topCard);

    // 2) 판정 배너 + 가치 측정 KPI
    const verdictCard = mEl('section', `card magic-verdict-card is-${analysis.verdict}`);
    const vTitle = mEl('div', 'magic-verdict-title', analysis.verdictTitle);
    const vReasons = mEl('div', 'magic-verdict-reasons');
    for (const r of analysis.reasons) vReasons.appendChild(mEl('div', '', `• ${r}`));

    const kpiRow = mEl('div', 'magic-kpi-row');
    const mkKpi = (label, value, sub = '') => {
      const box = mEl('div', 'magic-kpi-box');
      box.append(mEl('div', 'magic-kpi-lbl', label), mEl('div', 'magic-kpi-val', value));
      if (sub) box.appendChild(mEl('div', 'magic-kpi-sub', sub));
      return box;
    };
    kpiRow.append(
      mkKpi('현재 조합 추정 가치', fmtGold(analysis.estimatedValueGold), `기대 시도 약 ${Math.round(analysis.expectedRolls).toLocaleString('ko-KR')}회`),
      mkKpi('상(2등급) 이상 합계', `${analysis.t2PlusCount} / 6`, `최상 ${analysis.t1Count}개 · 옵션 상+ ${analysis.optT2Plus}줄`),
      mkKpi('동급 이상 등장 확률', fmtPct(analysis.equivProb), `단순 조합 확률 ${fmtPct(analysis.jointProb)}`),
      mkKpi('누적 소모 골드', fmtGold(stats.spentGold), `주입 ${stats.infuseCount}회 · 리롤 ${stats.rerollCount}회`)
    );

    verdictCard.append(vTitle, vReasons, kpiRow);
    rootEl.appendChild(verdictCard);

    // 3) 3줄 마력주입 슬롯 + 액션 버튼
    const slotCard = mEl('section', 'card');
    const sHead = mEl('div', 'card-title');
    sHead.appendChild(mEl('span', '', '마력주입 3줄 슬롯 (직접 선택해 가치 측정 가능)'));
    sHead.appendChild(mEl('span', `badge ${rerollsLeft > 0 ? 'gold' : 'warn'}`, `남은 리롤 ${rerollsLeft} / 3`));
    slotCard.appendChild(sHead);

    const slotGrid = mEl('div', 'magic-slots-grid');
    slots.forEach((sl, idx) => {
      const optObj = OPT_BY_KEY[sl.opt] || OPTIONS[0];
      const grdObj = GRD_BY_KEY[sl.grd] || GRADES[0];

      const row = mEl('div', 'magic-slot-row');
      row.appendChild(mEl('div', 'magic-slot-idx', `${idx + 1}줄`));

      const optWrap = mEl('div', 'magic-slot-cell');
      const optHead = mEl('div', 'magic-cell-head');
      optHead.append(
        mEl('span', `badge ${tierBadgeClass(optObj.tier)}`, `${optObj.tag} · ${(optObj.prob * 100).toFixed(1)}%`),
        mEl('span', 'muted', '옵션')
      );
      const optSel = document.createElement('select');
      for (const o of OPTIONS) {
        const op = document.createElement('option');
        op.value = o.key;
        op.textContent = `${o.label} (${(o.prob * 100).toFixed(1)}%)`;
        if (o.key === sl.opt) op.selected = true;
        optSel.appendChild(op);
      }
      optSel.addEventListener('change', () => {
        slots[idx].opt = optSel.value;
        render();
      });
      const optReroll = mEl('button', 'mini-btn', '종류 리롤');
      optReroll.type = 'button';
      optReroll.disabled = rerollsLeft <= 0;
      optReroll.addEventListener('click', () => doReroll(idx, 'opt'));
      optWrap.append(optHead, optSel, optReroll);

      const grdWrap = mEl('div', 'magic-slot-cell');
      const grdHead = mEl('div', 'magic-cell-head');
      grdHead.append(
        mEl('span', `badge ${tierBadgeClass(grdObj.tier)}`, `${grdObj.tag} · ${(grdObj.prob * 100).toFixed(1)}%`),
        mEl('span', 'muted', '등급')
      );
      const grdSel = document.createElement('select');
      for (const g of GRADES) {
        const op = document.createElement('option');
        op.value = g.key;
        op.textContent = `${g.label} (${(g.prob * 100).toFixed(1)}%)`;
        if (g.key === sl.grd) op.selected = true;
        grdSel.appendChild(op);
      }
      grdSel.addEventListener('change', () => {
        slots[idx].grd = grdSel.value;
        render();
      });
      const grdReroll = mEl('button', 'mini-btn', '등급 리롤');
      grdReroll.type = 'button';
      grdReroll.disabled = rerollsLeft <= 0;
      grdReroll.addEventListener('click', () => doReroll(idx, 'grd'));
      grdWrap.append(grdHead, grdSel, grdReroll);

      row.append(optWrap, grdWrap);
      slotGrid.appendChild(row);
    });
    slotCard.appendChild(slotGrid);

    const actions = mEl('div', 'magic-actions-bar');
    const infuseBtn = mEl('button', 'btn-primary', `⚡ 마력 주입 (${fmtGold(getInfuseCost())})`);
    infuseBtn.type = 'button';
    infuseBtn.addEventListener('click', () => doInfuse(false));

    const autoBtn = mEl('button', 'btn-secondary', '🎯 리롤 추천 뜰 때까지 자동 주입');
    autoBtn.type = 'button';
    autoBtn.addEventListener('click', doAutoInfuse);

    const resetBtn = mEl('button', 'mini-btn danger', '누적 초기화');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => {
      stats = { infuseCount: 0, rerollCount: 0, spentGold: 0 };
      rerollsLeft = 3;
      render();
    });

    actions.append(infuseBtn, autoBtn, resetBtn);
    slotCard.appendChild(actions);
    rootEl.appendChild(slotCard);

    // 4) 확률표 & 리롤 기준 안내
    const infoCard = mEl('section', 'card');
    infoCard.appendChild(mEl('h3', 'card-title', '공식 확률표 · 리롤 추천 기준'));
    const rules = mEl('ul', 'guide-ai-list');
    [
      '종결 기준: 옵션 3개 + 등급 3개 = 총 6개 모두 2등급(상) 이상',
      '리롤권(마력 제어기) 추천: ① 최상(1등급) 2개+ ② 2등급 이상 합계 3개+ ③ 옵션에 상상 / 상상상(2줄+) 등장 시',
      `기본 리롤권 가치: 장신구 ${fmtGold(prices.accessory.rerollPrice)} / 보구 ${fmtGold(prices.relic.rerollPrice)} (장신구의 3배)`,
    ].forEach((t) => rules.appendChild(mEl('li', '', t)));
    infoCard.appendChild(rules);
    rootEl.appendChild(infoCard);
  }

  async function loadMagicView() {
    render();
    try {
      const res = await fetch('/api/magic-prices', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data?.accessory?.core?.minPrice) {
          prices.accessory.corePrice = data.accessory.core.minPrice;
          prices.accessory.coreAvg = data.accessory.core.avgPrice;
          prices.accessory.live = !data.accessory.core.fallback;
        }
        if (data?.relic?.core?.minPrice) {
          prices.relic.corePrice = data.relic.core.minPrice;
          prices.relic.coreAvg = data.relic.core.avgPrice;
          prices.relic.live = !data.relic.core.fallback;
        }
        render();
      }
    } catch {}
  }

  window.loadMagicView = loadMagicView;
  if (navBtn) navBtn.addEventListener('click', loadMagicView);
})();
