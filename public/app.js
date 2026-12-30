const state = {
  characterName: '실험용거너쥐',
  siblings: [],
  armory: null,
  armoryMeta: {},
  armorySource: '',
  serverFilter: '전체',
  sortBy: 'ilvl_desc',
  activeTab: 'roster',
  expandedCollectibles: new Set(),
};

const statusEl = document.getElementById('status');
const form = document.getElementById('search-form');
const input = document.getElementById('character-input');
const searchBtn = document.getElementById('search-btn');
const messageEl = document.getElementById('message');
const heroSection = document.getElementById('hero-section');
const apiNotice = document.getElementById('api-notice');
const tooltipEl = document.getElementById('tooltip');

function parseItemLevel(levelStr) {
  return Number(String(levelStr || '0').replace(/,/g, '')) || 0;
}

function getTierClass(ilvl) {
  if (ilvl >= 1700) return 'tier-top';
  if (ilvl >= 1640) return 'tier-ancient';
  if (ilvl >= 1580) return 'tier-relic';
  return 'tier-low';
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

// 안전한 리치 텍스트 파서 (로스트아크 API의 HTML/FONT 컬러만 허용)
function appendSafeRichText(container, rawHtml) {
  if (!rawHtml) return;
  const parser = new DOMParser();
  const doc = parser.parseFromString(String(rawHtml), 'text/html');

  function walk(node, target) {
    if (node.nodeType === Node.TEXT_NODE) {
      target.appendChild(document.createTextNode(node.textContent));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const tag = node.tagName.toUpperCase();
    if (tag === 'BR') {
      target.appendChild(document.createElement('br'));
      return;
    }
    if (tag === 'IMG') {
      const src = node.getAttribute('src') || '';
      if (src.startsWith('https://cdn-lostark.game.onstove.com/')) {
        const img = document.createElement('img');
        img.src = src;
        img.style.width = '14px';
        img.style.height = '14px';
        img.style.verticalAlign = 'middle';
        img.style.margin = '0 2px';
        target.appendChild(img);
      }
      return;
    }
    if (tag === 'FONT' || tag === 'SPAN' || tag === 'P' || tag === 'B' || tag === 'STRONG' || tag === 'EM') {
      const wrapper = document.createElement(tag === 'P' ? 'div' : tag === 'B' || tag === 'STRONG' ? 'strong' : 'span');
      const color = node.getAttribute('color');
      if (color && /^#[0-9a-fA-F]{3,8}$/.test(color)) {
        wrapper.style.color = color;
      }
      const size = node.getAttribute('size');
      if (size && /^\d+$/.test(size)) {
        wrapper.style.fontSize = `${Math.min(Math.max(Number(size), 11), 16)}px`;
      }
      for (const child of node.childNodes) walk(child, wrapper);
      target.appendChild(wrapper);
      return;
    }
    for (const child of node.childNodes) walk(child, target);
  }

  for (const child of doc.body.childNodes) walk(child, container);
}

// 로스트아크 Tooltip JSON 파싱
function extractTooltipLines(rawTooltip) {
  const lines = [];
  if (!rawTooltip) return lines;
  if (typeof rawTooltip === 'string') {
    const trimmed = rawTooltip.trim();
    if (!trimmed.startsWith('{')) {
      return [trimmed];
    }
    try {
      const parsed = JSON.parse(trimmed);
      for (const val of Object.values(parsed)) {
        if (!val || typeof val !== 'object') continue;
        if (val.type === 'NameTagBox' || val.type === 'ItemTitle') {
          if (val.value?.leftStr0) lines.push(val.value.leftStr0);
          if (val.value?.leftStr1) lines.push(val.value.leftStr1);
          if (val.value?.leftStr2) lines.push(val.value.leftStr2);
          if (val.value?.qualityValue !== undefined && val.value.qualityValue >= 0) {
            lines.push(`품질: ${val.value.qualityValue}`);
          }
          if (typeof val.value === 'string') lines.push(val.value);
        } else if (val.type === 'ItemPartBox') {
          if (val.value?.Element_000) lines.push(val.value.Element_000);
          if (val.value?.Element_001) lines.push(val.value.Element_001);
        } else if (val.type === 'IndentStringGroup' && val.value) {
          for (const sub of Object.values(val.value)) {
            if (sub?.topStr) lines.push(sub.topStr);
            if (sub?.contentStr) {
              for (const c of Object.values(sub.contentStr)) {
                if (c?.contentStr) lines.push(c.contentStr);
              }
            }
          }
        } else if (val.type === 'SingleTextBox' || val.type === 'MultiTextBox') {
          if (typeof val.value === 'string') lines.push(val.value);
        }
      }
    } catch {
      lines.push(rawTooltip);
    }
  }
  return lines.filter(Boolean).slice(0, 18);
}

// 마우스오버 툴팁 바인딩
function bindTooltip(node, title, htmlLines = [], plainText = '') {
  node.addEventListener('mouseenter', (e) => {
    tooltipEl.innerHTML = '';
    if (title) {
      const t = el('div', 'tooltip-title');
      appendSafeRichText(t, title);
      tooltipEl.appendChild(t);
    }
    if (plainText) {
      const p = el('div', 'tooltip-block');
      appendSafeRichText(p, plainText);
      tooltipEl.appendChild(p);
    }
    for (const line of htmlLines) {
      const b = el('div', 'tooltip-block');
      appendSafeRichText(b, line);
      tooltipEl.appendChild(b);
    }
    tooltipEl.hidden = false;
    moveTooltip(e);
  });
  node.addEventListener('mousemove', moveTooltip);
  node.addEventListener('mouseleave', () => {
    tooltipEl.hidden = true;
  });
}

function moveTooltip(e) {
  const pad = 14;
  const rect = tooltipEl.getBoundingClientRect();
  let x = e.clientX + pad;
  let y = e.clientY + pad;
  if (x + rect.width > window.innerWidth - 10) x = e.clientX - rect.width - pad;
  if (y + rect.height > window.innerHeight - 10) y = window.innerHeight - rect.height - 10;
  tooltipEl.style.left = `${Math.max(8, x)}px`;
  tooltipEl.style.top = `${Math.max(8, y)}px`;
}

function makeEmpty(title, desc) {
  const box = el('div', 'empty-state');
  box.appendChild(el('strong', '', title));
  box.appendChild(document.createTextNode(desc));
  return box;
}

async function checkHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    const apiState = data.hasApiKey ? 'API 연결 가능' : 'API 키 없음';
    statusEl.textContent = `DB: ${data.db} · ${apiState}`;
  } catch {
    statusEl.textContent = '서버 연결 실패';
  }
}

async function loadCharacter(name) {
  const targetName = name.trim();
  if (!targetName) return;

  state.characterName = targetName;
  input.value = targetName;
  searchBtn.disabled = true;
  messageEl.textContent = `${targetName} 원정대 및 전투정보실 조회 중...`;

  try {
    const [rosterRes, armoryRes] = await Promise.all([
      fetch(`/api/roster/${encodeURIComponent(targetName)}`),
      fetch(`/api/armory/${encodeURIComponent(targetName)}`),
    ]);

    const rosterJson = await rosterRes.json();
    const armoryJson = await armoryRes.json();

    if (rosterRes.ok && Array.isArray(rosterJson.siblings)) {
      state.siblings = rosterJson.siblings;
    } else {
      state.siblings = [];
    }

    if (armoryRes.ok) {
      state.armory = armoryJson.data || {};
      state.armoryMeta = armoryJson.meta || {};
      state.armorySource = armoryJson.source || '';
    } else {
      state.armory = null;
      state.armoryMeta = {};
    }

    const okParts = Object.values(state.armoryMeta).filter((m) => m.status === 'ok').length;
    const totalParts = Object.keys(state.armoryMeta).length;
    messageEl.textContent = `조회 완료 · 원정대 ${state.siblings.length}명 · 전투정보실 응답 ${okParts}/${totalParts}개 섹션`;
    renderAll();
  } catch (err) {
    messageEl.textContent = `조회 오류: ${err.message}`;
  } finally {
    searchBtn.disabled = false;
  }
}

function renderAll() {
  renderHero();
  renderNotice();
  updateTabCounts();
  renderRoster();
  renderProfile();
  renderEquipment();
  renderEngraving();
  renderGemCard();
  renderSkills();
  renderAvatars();
  renderCollectibles();
  renderColosseums();
  renderRaw();
}

function updateTabCounts() {
  const a = state.armory || {};
  document.getElementById('count-roster').textContent = state.siblings.length;
  document.getElementById('count-equipment').textContent = Array.isArray(a.equipment) ? a.equipment.length : 0;
  document.getElementById('count-skills').textContent = Array.isArray(a.combatSkills) ? a.combatSkills.length : 0;
  document.getElementById('count-avatars').textContent = Array.isArray(a.avatars) ? a.avatars.length : 0;
  document.getElementById('count-collectibles').textContent = Array.isArray(a.collectibles) ? a.collectibles.length : 0;
}

function renderHero() {
  const p = state.armory?.profiles;
  const self = state.siblings.find((c) => c.CharacterName === state.characterName);
  if (!self && !p) {
    heroSection.hidden = true;
    return;
  }
  heroSection.hidden = false;

  const portraitEl = document.getElementById('hero-portrait');
  portraitEl.innerHTML = '';
  if (p?.CharacterImage) {
    const img = document.createElement('img');
    img.src = p.CharacterImage;
    img.alt = p.CharacterName || state.characterName;
    portraitEl.appendChild(img);
  } else {
    portraitEl.appendChild(el('span', 'portrait-placeholder', self?.CharacterClassName || '이미지 없음'));
  }

  const badges = document.getElementById('hero-badges');
  badges.innerHTML = '';
  const server = p?.ServerName || self?.ServerName || '-';
  const cls = p?.CharacterClassName || self?.CharacterClassName || '-';
  badges.appendChild(el('span', 'badge gold', server));
  badges.appendChild(el('span', 'badge blue', cls));
  if (p?.Title) badges.appendChild(el('span', 'badge', p.Title));
  if (p?.GuildName) badges.appendChild(el('span', 'badge green', `길드: ${p.GuildName}`));

  document.getElementById('hero-name').textContent = p?.CharacterName || self?.CharacterName || state.characterName;
  document.getElementById('hero-sub').textContent = p
    ? `전투 Lv.${p.CharacterLevel} · 원정대 Lv.${p.ExpeditionLevel} · 아이템 Lv.${p.ItemAvgLevel} / 전투력 ${p.CombatPower ?? '-'}`
    : `전투 Lv.${self?.CharacterLevel ?? '-'} · 아이템 Lv.${self?.ItemAvgLevel ?? '-'} / 전투력 ${self?.CombatPower ?? '-'} (상세 프로필 미응답)`;

  const metaGrid = document.getElementById('hero-meta-grid');
  metaGrid.innerHTML = '';
  if (p) {
    const pairs = [
      ['영지', p.TownName ? `${p.TownName} (Lv.${p.TownLevel})` : '-'],
      ['길드 직위', p.GuildMemberGrade || '-'],
      ['PvP', p.PvpGradeName || '-'],
      ['스킬 포인트', `${p.UsingSkillPoint ?? 0} / ${p.TotalSkillPoint ?? 0}`],
    ];
    for (const [k, v] of pairs) {
      const span = el('span');
      span.appendChild(document.createTextNode(`${k}: `));
      span.appendChild(el('strong', '', v));
      metaGrid.appendChild(span);
    }
  }

  const statsEl = document.getElementById('hero-stats');
  statsEl.innerHTML = '';
  const ilvls = state.siblings.map((c) => parseItemLevel(c.ItemAvgLevel));
  const maxIlvl = ilvls.length ? Math.max(...ilvls) : 0;
  const over1700 = ilvls.filter((v) => v >= 1700).length;
  const over1640 = ilvls.filter((v) => v >= 1640).length;
  const servers = new Set(state.siblings.map((c) => c.ServerName)).size;

  const kpis = [
    ['원정대 캐릭터', `${state.siblings.length}명`, ''],
    ['최고 아이템 레벨', maxIlvl ? maxIlvl.toLocaleString('ko-KR', { minimumFractionDigits: 2 }) : '-', 'gold'],
    ['1700+ / 1640+', `${over1700} / ${over1640}`, ''],
    ['보유 서버', `${servers}개`, ''],
  ];
  for (const [label, value, clsName] of kpis) {
    const box = el('div', 'kpi-box');
    box.appendChild(el('div', 'kpi-label', label));
    box.appendChild(el('div', `kpi-value ${clsName}`, value));
    statsEl.appendChild(box);
  }
}

function renderNotice() {
  const entries = Object.entries(state.armoryMeta);
  const missing = entries.filter(([, m]) => m.status !== 'ok').map(([k, m]) => `${k}(${m.status})`);
  if (!missing.length) {
    apiNotice.hidden = true;
    return;
  }
  apiNotice.hidden = false;
  apiNotice.textContent = `일부 전투정보실 API 항목이 비어 있거나 응답 오류를 반환했습니다 (원정대·수집형 포인트 등 응답된 데이터는 정상 표시됩니다): ${missing.join(', ')}`;
}

function renderRoster() {
  const panel = document.getElementById('panel-roster');
  panel.innerHTML = '';

  if (!state.siblings.length) {
    panel.appendChild(makeEmpty('원정대 정보가 없습니다.', '캐릭터명을 확인하고 다시 조회해보세요.'));
    return;
  }

  const servers = ['전체', ...new Set(state.siblings.map((c) => c.ServerName))];
  const toolbar = el('div', 'toolbar');
  const pills = el('div', 'filter-pills');
  for (const s of servers) {
    const count = s === '전체' ? state.siblings.length : state.siblings.filter((c) => c.ServerName === s).length;
    const btn = el('button', `pill ${state.serverFilter === s ? 'active' : ''}`, `${s} (${count})`);
    btn.addEventListener('click', () => {
      state.serverFilter = s;
      renderRoster();
    });
    pills.appendChild(btn);
  }
  toolbar.appendChild(pills);

  const select = document.createElement('select');
  select.className = 'control';
  [
    ['ilvl_desc', '아이템 레벨 높은순'],
    ['ilvl_asc', '아이템 레벨 낮은순'],
    ['lvl_desc', '전투 레벨 높은순'],
    ['name_asc', '캐릭터명 가나다순'],
  ].forEach(([val, label]) => {
    const opt = el('option', '', label);
    opt.value = val;
    if (state.sortBy === val) opt.selected = true;
    select.appendChild(opt);
  });
  select.addEventListener('change', () => {
    state.sortBy = select.value;
    renderRoster();
  });
  toolbar.appendChild(select);
  panel.appendChild(toolbar);

  let list = [...state.siblings];
  if (state.serverFilter !== '전체') {
    list = list.filter((c) => c.ServerName === state.serverFilter);
  }
  list.sort((a, b) => {
    if (state.sortBy === 'ilvl_desc') return parseItemLevel(b.ItemAvgLevel) - parseItemLevel(a.ItemAvgLevel);
    if (state.sortBy === 'ilvl_asc') return parseItemLevel(a.ItemAvgLevel) - parseItemLevel(b.ItemAvgLevel);
    if (state.sortBy === 'lvl_desc') return (b.CharacterLevel || 0) - (a.CharacterLevel || 0);
    return a.CharacterName.localeCompare(b.CharacterName, 'ko');
  });

  const maxIlvl = Math.max(...state.siblings.map((c) => parseItemLevel(c.ItemAvgLevel)), 1);
  const grid = el('div', 'roster-grid');
  for (const c of list) {
    const ilvl = parseItemLevel(c.ItemAvgLevel);
    const card = el('div', `char-card ${c.CharacterName === state.characterName ? 'selected' : ''}`);

    const top = el('div', 'char-card-top');
    top.appendChild(el('div', 'char-name', c.CharacterName));
    top.appendChild(el('div', `char-ilvl ${getTierClass(ilvl)}`, c.ItemAvgLevel));
    card.appendChild(top);

    const meta = el('div', 'char-meta');
    meta.appendChild(el('span', '', `${c.ServerName} · ${c.CharacterClassName}`));
    meta.appendChild(el('span', '', `Lv.${c.CharacterLevel}`));
    card.appendChild(meta);

    const bar = el('div', 'tier-bar');
    const fill = el('span');
    fill.style.width = `${Math.max(2, Math.min(100, (ilvl / maxIlvl) * 100))}%`;
    bar.appendChild(fill);
    card.appendChild(bar);

    bindTooltip(card, c.CharacterName, [
      `서버: ${c.ServerName}`,
      `직업: ${c.CharacterClassName}`,
      `전투 레벨: ${c.CharacterLevel}`,
      `아이템 레벨: ${c.ItemAvgLevel}`,
      `<FONT COLOR='#93a0b8'>클릭하면 이 캐릭터의 전투정보실을 불러옵니다.</FONT>`,
    ]);

    card.addEventListener('click', () => loadCharacter(c.CharacterName));
    grid.appendChild(card);
  }
  panel.appendChild(grid);
}

function renderProfile() {
  const panel = document.getElementById('panel-profile');
  panel.innerHTML = '';
  const p = state.armory?.profiles;
  if (!p) {
    panel.appendChild(makeEmpty('프로필 데이터가 없습니다.', '현재 로스트아크 API에서 profiles 항목이 null을 반환했습니다.'));
    return;
  }

  const grid = el('div', 'grid-2');

  const statsCard = el('div', 'card');
  statsCard.appendChild(el('h3', 'card-title', '전투 특성 & 기본 능력치'));

  const powerRow = el('div', 'stat-row');
  powerRow.appendChild(el('span', '', '템레벨 / 전투력'));
  powerRow.appendChild(el('span', 'val', `${p.ItemAvgLevel ?? '-'} / ${p.CombatPower ?? '-'}`));
  statsCard.appendChild(powerRow);

  const statOrder = ['치명', '특화', '신속', '기량', '공격력', '최대 생명력'];
  const sortedStats = [...(p.Stats || [])].sort((a, b) => {
    const ia = statOrder.indexOf(a.Type);
    const ib = statOrder.indexOf(b.Type);
    if (ia === -1 && ib === -1) return 0;
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
  for (const s of sortedStats) {
    const row = el('div', 'stat-row');
    row.appendChild(el('span', '', s.Type));
    row.appendChild(el('span', 'val', s.Value));
    bindTooltip(row, `${s.Type} (${s.Value})`, s.Tooltip || []);
    statsCard.appendChild(row);
  }
  grid.appendChild(statsCard);

  const tendCard = el('div', 'card');
  tendCard.appendChild(el('h3', 'card-title', '성향'));
  for (const t of p.Tendencies || []) {
    const wrap = el('div', 'progress-wrap');
    const head = el('div', 'progress-head');
    head.appendChild(el('span', '', t.Type));
    head.appendChild(el('strong', '', `${t.Point} / ${t.MaxPoint}`));
    wrap.appendChild(head);
    const track = el('div', 'progress-track');
    const fill = el('div', 'progress-fill');
    fill.style.width = `${t.MaxPoint ? Math.min(100, (t.Point / t.MaxPoint) * 100) : 0}%`;
    track.appendChild(fill);
    wrap.appendChild(track);
    tendCard.appendChild(wrap);
  }
  if (p.HonorPoint !== undefined) {
    const hp = el('div', 'stat-row');
    hp.appendChild(el('span', '', '명예 포인트'));
    hp.appendChild(el('span', 'val', String(p.HonorPoint)));
    tendCard.appendChild(hp);
  }
  grid.appendChild(tendCard);

  panel.appendChild(grid);
}

function extractSlotSummary(rawTooltip) {
  if (!rawTooltip || typeof rawTooltip !== 'string') return '';
  const plain = rawTooltip
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
  const parts = [];
  const ilvlMatch = plain.match(/아이템 레벨\s*([0-9,]+)/);
  if (ilvlMatch) parts.push(`Lv.${ilvlMatch[1]}`);
  const refineMatch = plain.match(/\[재련\]\s*(\d+단계)/);
  if (refineMatch) parts.push(`재련 ${refineMatch[1]}`);
  const magicMatch = plain.match(/\[마력 주입\]\s*위상\s*(\d+단계)/);
  if (magicMatch) parts.push(`마력 주입 ${magicMatch[1]}`);
  const polishMatch = plain.match(/\[연마\]\s*(\d+단계)/);
  if (polishMatch) parts.push(`연마 ${polishMatch[1]}`);
  return parts.join(' · ');
}

function renderEquipment() {
  const panel = document.getElementById('panel-equipment');
  panel.innerHTML = '';
  const items = state.armory?.equipment;
  if (!Array.isArray(items) || !items.length) {
    panel.appendChild(makeEmpty('장비 데이터가 없습니다.', '현재 로스트아크 API에서 equipment 항목이 비어 있습니다.'));
    return;
  }

  const NEW_SLOTS = new Set(['완갑', '허리띠', '성물', '인장']);
  const GEAR_ORDER = ['무기', '완갑', '투구', '견갑', '상의', '하의', '장갑', '허리띠'];
  const ACC_ORDER = ['성물', '인장', '목걸이', '귀걸이', '반지', '팔찌', '보주'];

  const gearItems = [];
  const accItems = [];
  const otherItems = [];

  for (const item of items) {
    if (GEAR_ORDER.includes(item.Type)) gearItems.push(item);
    else if (ACC_ORDER.includes(item.Type)) accItems.push(item);
    else otherItems.push(item);
  }

  gearItems.sort((a, b) => GEAR_ORDER.indexOf(a.Type) - GEAR_ORDER.indexOf(b.Type));
  accItems.sort((a, b) => ACC_ORDER.indexOf(a.Type) - ACC_ORDER.indexOf(b.Type));

  const renderGroup = (title, groupItems) => {
    if (!groupItems.length) return;
    const card = el('div', 'card');
    card.appendChild(el('h3', 'card-title', `${title} (${groupItems.length}개)`));
    const grid = el('div', 'grid-3');

    for (const item of groupItems) {
      const itemCard = el('div', 'item-card');
      const iconBox = el('div', `icon-box grade-${item.Grade || ''}`);
      if (item.Icon) {
        const img = document.createElement('img');
        img.src = item.Icon;
        img.alt = item.Name;
        iconBox.appendChild(img);
      }
      itemCard.appendChild(iconBox);

      const body = el('div', 'item-body');
      const typeRow = el('div', 'item-type');
      typeRow.appendChild(document.createTextNode(`${item.Type} · ${item.Grade || ''}`));
      if (NEW_SLOTS.has(item.Type)) {
        const badge = el('span', 'badge blue', '신규');
        badge.style.marginLeft = '6px';
        badge.style.fontSize = '10px';
        badge.style.padding = '1px 6px';
        typeRow.appendChild(badge);
      }
      body.appendChild(typeRow);
      body.appendChild(el('div', 'item-name', item.Name));

      const slotSummary = extractSlotSummary(item.Tooltip);
      if (slotSummary) {
        body.appendChild(el('div', 'item-sub', slotSummary));
      }
      itemCard.appendChild(body);

      const lines = extractTooltipLines(item.Tooltip);
      bindTooltip(itemCard, item.Name, lines);
      grid.appendChild(itemCard);
    }

    card.appendChild(grid);
    panel.appendChild(card);
  };

  renderGroup('장비 (무기 · 방어구)', gearItems);
  renderGroup('보구 · 장신구', [...accItems, ...otherItems]);
}

function renderEngraving() {
  const panel = document.getElementById('panel-engraving');
  panel.innerHTML = '';
  const eng = state.armory?.engravings;
  const ark = state.armory?.arkPassive;

  if (!eng && !ark) {
    panel.appendChild(makeEmpty('각인 · 아크패시브 데이터가 없습니다.', '현재 API에서 engravings / arkpassive 항목이 비어 있습니다.'));
    return;
  }

  if (eng) {
    const card = el('div', 'card');
    card.appendChild(el('h3', 'card-title', '각인'));
    const list = eng.ArkPassiveEffects || eng.Effects || [];
    const grid = el('div', 'grid-2');
    for (const e of list) {
      const row = el('div', 'stat-row');
      row.appendChild(el('span', '', e.Name || e.Grade || '-'));
      row.appendChild(el('span', 'val', e.Level !== undefined ? `Lv.${e.Level}` : e.Grade || ''));
      bindTooltip(row, e.Name, [e.Description || '']);
      grid.appendChild(row);
    }
    card.appendChild(grid);
    panel.appendChild(card);
  }

  if (ark) {
    const card = el('div', 'card');
    card.appendChild(el('h3', 'card-title', `아크 패시브 (${ark.IsArkPassive ? '활성' : '비활성'})`));
    if (Array.isArray(ark.Points)) {
      const rowWrap = el('div', 'filter-pills');
      rowWrap.style.marginBottom = '12px';
      for (const pt of ark.Points) {
        rowWrap.appendChild(el('span', 'badge gold', `${pt.Name}: ${pt.Value}`));
      }
      card.appendChild(rowWrap);
    }
    const grid = el('div', 'grid-3');
    for (const ef of ark.Effects || []) {
      const box = el('div', 'item-card');
      const iconBox = el('div', 'icon-box');
      if (ef.Icon) {
        const img = document.createElement('img');
        img.src = ef.Icon;
        iconBox.appendChild(img);
      }
      box.appendChild(iconBox);
      const body = el('div', 'item-body');
      body.appendChild(el('div', 'item-type', ef.Name || ''));
      body.appendChild(el('div', 'item-name', ef.Description?.replace(/<[^>]+>/g, '') || ''));
      box.appendChild(body);
      bindTooltip(box, ef.Name, extractTooltipLines(ef.ToolTip || ef.Tooltip));
      grid.appendChild(box);
    }
    card.appendChild(grid);
    panel.appendChild(card);
  }
}

function formatGemLevel(level) {
  const s = String(level ?? '').trim();
  if (!s) return '';
  return /^Lv\./i.test(s) ? s : `Lv.${s}`;
}

function collectGemsFromSkills(skills) {
  const out = [];
  if (!Array.isArray(skills)) return out;
  for (const s of skills) {
    if (s.DamageGem) {
      out.push({ slotType: '피해', slotKey: 'damage', skillName: s.Name, skillIcon: s.Icon, gem: s.DamageGem });
    }
    if (s.HasteGem) {
      out.push({ slotType: '가속', slotKey: 'haste', skillName: s.Name, skillIcon: s.Icon, gem: s.HasteGem });
    }
  }
  return out;
}

function renderGemCard() {
  const panel = document.getElementById('panel-gem-card');
  panel.innerHTML = '';
  const gems = state.armory?.gems;
  const skillGems = collectGemsFromSkills(state.armory?.combatSkills);
  const cards = state.armory?.cards;

  if (!gems?.Gems?.length && !skillGems.length && !cards) {
    panel.appendChild(makeEmpty('보석 · 카드 데이터가 없습니다.', '현재 API에서 gems / cards 항목이 비어 있거나 JSON이 아닌 응답을 반환했습니다.'));
    return;
  }

  if (gems?.Gems?.length) {
    const card = el('div', 'card');
    card.appendChild(el('h3', 'card-title', `보석 (${gems.Gems.length}개)`));
    const grid = el('div', 'grid-3');
    for (const g of gems.Gems) {
      const box = el('div', 'item-card');
      const iconBox = el('div', `icon-box grade-${g.Grade || ''}`);
      if (g.Icon) {
        const img = document.createElement('img');
        img.src = g.Icon;
        iconBox.appendChild(img);
      }
      iconBox.appendChild(el('span', 'icon-badge', formatGemLevel(g.Level)));
      box.appendChild(iconBox);
      const body = el('div', 'item-body');
      body.appendChild(el('div', 'item-type', g.Grade || '보석'));
      const nameDiv = el('div', 'item-name');
      appendSafeRichText(nameDiv, g.Name);
      body.appendChild(nameDiv);
      box.appendChild(body);
      bindTooltip(box, g.Name, extractTooltipLines(g.Tooltip));
      grid.appendChild(box);
    }
    card.appendChild(grid);
    panel.appendChild(card);
  } else if (skillGems.length) {
    const dmgCount = skillGems.filter((x) => x.slotKey === 'damage').length;
    const hasteCount = skillGems.filter((x) => x.slotKey === 'haste').length;
    const card = el('div', 'card');
    card.appendChild(el('h3', 'card-title', `장착 보석 (${skillGems.length}개 · 피해 ${dmgCount} / 가속 ${hasteCount})`));
    const grid = el('div', 'grid-3');
    for (const entry of skillGems) {
      const g = entry.gem;
      const box = el('div', 'item-card');
      const iconBox = el('div', `icon-box grade-${g.Grade || ''}`);
      if (g.Icon) {
        const img = document.createElement('img');
        img.src = g.Icon;
        iconBox.appendChild(img);
      }
      iconBox.appendChild(el('span', 'icon-badge', formatGemLevel(g.Level)));
      box.appendChild(iconBox);
      const body = el('div', 'item-body');
      body.appendChild(el('div', 'item-type', `${entry.slotType} 슬롯 · ${g.Grade || '보석'}`));
      body.appendChild(el('div', 'item-name', entry.skillName));
      const sub = el('div', 'item-sub');
      appendSafeRichText(sub, g.Name);
      body.appendChild(sub);
      box.appendChild(body);
      bindTooltip(box, `${entry.skillName} (${entry.slotType})`, extractTooltipLines(g.Tooltip));
      grid.appendChild(box);
    }
    card.appendChild(grid);
    panel.appendChild(card);
  }

  if (cards?.Cards?.length) {
    const card = el('div', 'card');
    card.appendChild(el('h3', 'card-title', '장착 카드'));
    const deck = el('div', 'card-deck');
    for (const c of cards.Cards) {
      const slot = el('div', 'card-slot');
      if (c.Icon) {
        const img = document.createElement('img');
        img.src = c.Icon;
        slot.appendChild(img);
      }
      slot.appendChild(el('div', 'awake', '★'.repeat(c.AwakeCount || 0) + '☆'.repeat(Math.max(0, (c.AwakeTotal || 5) - (c.AwakeCount || 0)))));
      slot.appendChild(el('div', 'item-name', c.Name));
      bindTooltip(slot, c.Name, extractTooltipLines(c.Tooltip));
      deck.appendChild(slot);
    }
    card.appendChild(deck);
    panel.appendChild(card);
  }
}

function renderSkills() {
  const panel = document.getElementById('panel-skills');
  panel.innerHTML = '';
  const skills = state.armory?.combatSkills;
  if (!Array.isArray(skills) || !skills.length) {
    panel.appendChild(makeEmpty('스킬 데이터가 없습니다.', '현재 API에서 combat-skills 항목이 비어 있습니다.'));
    return;
  }

  const active = skills.filter(
    (s) => s.Level > 1 || s.Rune || s.DamageGem || s.HasteGem || (s.Tripods || []).some((t) => t.IsSelected)
  );
  const list = active.length ? active : skills;

  const card = el('div', 'card');
  card.appendChild(el('h3', 'card-title', `전투 스킬 (${list.length} / 전체 ${skills.length})`));
  const grid = el('div', 'grid-2');

  for (const s of list) {
    const box = el('div', 'item-card');
    box.style.alignItems = 'flex-start';
    const iconBox = el('div', 'icon-box');
    if (s.Icon) {
      const img = document.createElement('img');
      img.src = s.Icon;
      iconBox.appendChild(img);
    }
    iconBox.appendChild(el('span', 'icon-badge', `Lv.${s.Level}`));
    box.appendChild(iconBox);

    const body = el('div', 'item-body');
    body.appendChild(el('div', 'item-name', s.Name));
    if (s.Rune) {
      body.appendChild(el('div', 'item-sub', `룬: ${s.Rune.Name} (${s.Rune.Grade})`));
    }
    const tripods = (s.Tripods || []).filter((t) => t.IsSelected);
    if (tripods.length) {
      const wrap = el('div', 'skill-tripods');
      for (const t of tripods) {
        const chip = el('span', 'tripod-chip');
        if (t.Icon) {
          const img = document.createElement('img');
          img.src = t.Icon;
          chip.appendChild(img);
        }
        chip.appendChild(document.createTextNode(t.Name));
        bindTooltip(chip, t.Name, [t.Tooltip || '']);
        wrap.appendChild(chip);
      }
      body.appendChild(wrap);
    }
    const skillGems = [];
    if (s.DamageGem) skillGems.push({ label: '피해', cls: 'gem-damage', gem: s.DamageGem });
    if (s.HasteGem) skillGems.push({ label: '가속', cls: 'gem-haste', gem: s.HasteGem });
    if (skillGems.length) {
      const gemWrap = el('div', 'skill-tripods');
      for (const entry of skillGems) {
        const chip = el('span', `tripod-chip ${entry.cls}`);
        if (entry.gem.Icon) {
          const img = document.createElement('img');
          img.src = entry.gem.Icon;
          chip.appendChild(img);
        }
        chip.appendChild(document.createTextNode(`${entry.label} ${formatGemLevel(entry.gem.Level)}`));
        bindTooltip(chip, `${entry.label} · ${entry.gem.Name}`, extractTooltipLines(entry.gem.Tooltip));
        gemWrap.appendChild(chip);
      }
      body.appendChild(gemWrap);
    }
    box.appendChild(body);
    bindTooltip(box, s.Name, extractTooltipLines(s.Tooltip));
    grid.appendChild(box);
  }
  card.appendChild(grid);
  panel.appendChild(card);
}

function renderAvatars() {
  const panel = document.getElementById('panel-avatars');
  panel.innerHTML = '';
  const avatars = state.armory?.avatars;
  if (!Array.isArray(avatars) || !avatars.length) {
    panel.appendChild(makeEmpty('아바타 데이터가 없습니다.', '현재 API에서 avatars 항목이 비어 있습니다.'));
    return;
  }

  const card = el('div', 'card');
  card.appendChild(el('h3', 'card-title', `장착 아바타 (${avatars.length}개)`));
  const grid = el('div', 'grid-3');
  for (const av of avatars) {
    const box = el('div', 'item-card');
    const iconBox = el('div', `icon-box grade-${av.Grade || ''}`);
    if (av.Icon) {
      const img = document.createElement('img');
      img.src = av.Icon;
      iconBox.appendChild(img);
    }
    box.appendChild(iconBox);
    const body = el('div', 'item-body');
    body.appendChild(el('div', 'item-type', `${av.Type} · ${av.IsInner ? '속옷/본체' : '덧입기/외형'}`));
    body.appendChild(el('div', 'item-name', av.Name));
    box.appendChild(body);
    bindTooltip(box, av.Name, extractTooltipLines(av.Tooltip));
    grid.appendChild(box);
  }
  card.appendChild(grid);
  panel.appendChild(card);
}

function renderCollectibles() {
  const panel = document.getElementById('panel-collectibles');
  panel.innerHTML = '';
  const list = state.armory?.collectibles;
  if (!Array.isArray(list) || !list.length) {
    panel.appendChild(makeEmpty('수집형 포인트 데이터가 없습니다.', 'API 응답이 비어 있습니다.'));
    return;
  }

  const totalCur = list.reduce((sum, x) => sum + (x.Point || 0), 0);
  const totalMax = list.reduce((sum, x) => sum + (x.MaxPoint || 0), 0);
  const summary = el('div', 'card');
  summary.appendChild(el('h3', 'card-title', `수집형 포인트 전체 요약 (${list.length}종 · ${totalMax ? ((totalCur / totalMax) * 100).toFixed(1) : 0}%)`));
  const sub = el('p', 'message', '카드를 클릭하면 지역/항목별 상세 현황을 펼칠 수 있고, 마우스를 올리면 툴팁 요약이 표시됩니다.');
  sub.style.marginTop = '0';
  summary.appendChild(sub);
  panel.appendChild(summary);

  const grid = el('div', 'grid-3');
  for (const col of list) {
    const pct = col.MaxPoint ? Math.round((col.Point / col.MaxPoint) * 1000) / 10 : 0;
    const isDone = col.Point >= col.MaxPoint && col.MaxPoint > 0;
    const card = el('div', 'collectible-card');

    const head = el('div', 'collectible-head');
    const iconBox = el('div', 'collectible-icon');
    if (col.Icon) {
      const img = document.createElement('img');
      img.src = col.Icon;
      img.alt = col.Type;
      iconBox.appendChild(img);
    }
    head.appendChild(iconBox);
    const meta = el('div');
    meta.appendChild(el('div', 'collectible-title', col.Type));
    meta.appendChild(el('div', 'collectible-score', `${col.Point} / ${col.MaxPoint} (${pct}%)`));
    head.appendChild(meta);
    card.appendChild(head);

    const track = el('div', 'progress-track');
    const fill = el('div', `progress-fill ${isDone ? 'done' : ''}`);
    fill.style.width = `${Math.min(100, pct)}%`;
    track.appendChild(fill);
    card.appendChild(track);

    const incomplete = (col.CollectiblePoints || []).filter((pt) => pt.Point < pt.MaxPoint);
    bindTooltip(
      card,
      `${col.Type} (${col.Point}/${col.MaxPoint})`,
      incomplete.slice(0, 10).map((pt) => `${pt.PointName}: ${pt.Point}/${pt.MaxPoint}`)
        .concat(incomplete.length > 10 ? [`... 외 ${incomplete.length - 10}곳 미완료`] : [])
        .concat(!incomplete.length ? ['<FONT COLOR="#f0c26b">모든 항목 100% 완료!</FONT>'] : [])
    );

    if (state.expandedCollectibles.has(col.Type)) {
      const details = el('div', 'collectible-details');
      for (const pt of col.CollectiblePoints || []) {
        const done = pt.Point >= pt.MaxPoint;
        const row = el('div', `point-row ${done ? 'done' : ''}`);
        row.appendChild(el('span', '', `${done ? '✓ ' : ''}${pt.PointName}`));
        row.appendChild(el('span', '', `${pt.Point} / ${pt.MaxPoint}`));
        details.appendChild(row);
      }
      card.appendChild(details);
    }

    card.addEventListener('click', () => {
      if (state.expandedCollectibles.has(col.Type)) {
        state.expandedCollectibles.delete(col.Type);
      } else {
        state.expandedCollectibles.add(col.Type);
      }
      renderCollectibles();
    });

    grid.appendChild(card);
  }
  panel.appendChild(grid);
}

function renderColosseums() {
  const panel = document.getElementById('panel-colosseums');
  panel.innerHTML = '';
  const info = state.armory?.colosseums;
  const seasons = info?.Colosseums;
  if (!Array.isArray(seasons) || !seasons.length) {
    panel.appendChild(makeEmpty('증명의 전장 기록이 없습니다.', 'API 응답이 비어 있습니다.'));
    return;
  }

  const card = el('div', 'card');
  card.appendChild(el('h3', 'card-title', `증명의 전장 시즌 기록 (${seasons.length}개 시즌)`));
  const wrap = el('div', 'table-wrap');
  const table = el('table');
  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  ['시즌', '경쟁전', '섬멸전', '대장전', '협력전', '난투전'].forEach((h) => hr.appendChild(el('th', '', h)));
  thead.appendChild(hr);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (const s of [...seasons].reverse()) {
    const tr = document.createElement('tr');
    const fmt = (obj) => {
      if (!obj) return '-';
      const parts = [];
      if (obj.PlayCount !== undefined) parts.push(`${obj.PlayCount}전`);
      if (obj.VictoryCount !== undefined) parts.push(`${obj.VictoryCount}승`);
      if (obj.Rank !== undefined && obj.Rank !== null) parts.push(`${obj.Rank}위`);
      if (obj.Mmr !== undefined && obj.Mmr !== null) parts.push(`MMR ${obj.Mmr}`);
      return parts.join(' ') || '기록 있음';
    };
    [s.SeasonName, fmt(s.Competitive), fmt(s.TeamDeathmatch), fmt(s.TeamElimination), fmt(s.CoOpBattle), fmt(s.OneDeathmatch)].forEach((v) =>
      tr.appendChild(el('td', '', v))
    );
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  wrap.appendChild(table);
  card.appendChild(wrap);
  panel.appendChild(card);
}

function renderRaw() {
  const panel = document.getElementById('panel-raw');
  panel.innerHTML = '';
  if (!window.authState?.isAdmin) {
    return;
  }

  const statusCard = el('div', 'card');
  statusCard.appendChild(el('h3', 'card-title', `API 응답 상태 (source: ${state.armorySource || '-'})`));
  const grid = el('div', 'status-grid');
  for (const [k, m] of Object.entries(state.armoryMeta)) {
    const cell = el('div', 'status-cell');
    cell.appendChild(el('span', '', k));
    const badgeCls = m.status === 'ok' ? 'green' : m.status === 'null' ? '' : 'warn';
    cell.appendChild(el('span', `badge ${badgeCls}`, m.status));
    grid.appendChild(cell);
  }
  statusCard.appendChild(grid);
  panel.appendChild(statusCard);

  const jsonCard = el('div', 'card');
  jsonCard.appendChild(el('h3', 'card-title', '원본 JSON (siblings + armory)'));
  const pre = el('pre', 'raw-pre', JSON.stringify({ siblings: state.siblings, armory: state.armory }, null, 2));
  jsonCard.appendChild(pre);
  panel.appendChild(jsonCard);
}

// 상위 내비게이션 전환 + 브라우저 History API 라우터 (새로고침 시 현재 메뉴 유지)
const VIEW_ROUTES = {
  profile: '/',
  todo: '/todo',
  growth: '/growth',
  dps: '/dps',
  updates: '/updates',
  party: '/parties',
  'raid-beta': '/characters',
  'roster-beta': '/roster',
  guides: '/guides',
  'guide-search': '/guide-search',
  album: '/album',
  suggestions: '/suggestions',
  magic: '/magic',
  downloads: '/downloads',
  'admin-usage': '/admin-usage',
  'admin-users': '/admin-users',
};

const ROUTE_TO_VIEW = Object.fromEntries(
  Object.entries(VIEW_ROUTES).map(([view, path]) => [path, view])
);

function getViewFromPath(pathname) {
  const clean = String(pathname || '/').replace(/\/+$/, '') || '/';
  return ROUTE_TO_VIEW[clean] || 'profile';
}

function syncNavGroupHighlight() {
  document.querySelectorAll('.nav-group').forEach((grp) => {
    grp.classList.toggle('has-active', Boolean(grp.querySelector('.nav-link.active')));
  });
}

// ==================== 테마 (Dark / Light) 전환 ====================
(function () {
  const THEME_KEY = 'laorskt_theme';
  const btn = document.getElementById('theme-toggle-btn');

  function applyTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    try {
      localStorage.setItem(THEME_KEY, t);
    } catch {}
    if (btn) {
      btn.textContent = t === 'light' ? '🌙' : '☀️';
      btn.title = t === 'light' ? '다크 모드로 전환' : '라이트 모드로 전환';
    }
  }

  let initial = 'dark';
  try {
    initial = localStorage.getItem(THEME_KEY) || 'dark';
  } catch {}
  applyTheme(initial);

  if (btn) {
    btn.addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      applyTheme(cur === 'light' ? 'dark' : 'light');
    });
  }
})();

window.refreshAllData = function () {
  if (typeof window.loadPartyData === 'function') window.loadPartyData();
  else if (typeof loadPartyData === 'function') loadPartyData();
  if (typeof window.renderBetaRaid === 'function') window.renderBetaRaid();
  if (typeof window.loadTodosView === 'function') {
    const todoView = document.getElementById('view-todo');
    if (todoView?.classList.contains('active')) window.loadTodosView();
  }
};

function switchView(viewName, opts = {}) {
  const { push = true, replace = false } = opts;
  // 인증 응답이 도착한 이후에만 권한 리다이렉트를 수행 (새로고침 시 현재 URL 유지)
  if (window.authState?.loaded) {
    const isAdmin = Boolean(window.authState?.isAdmin);
    const isPrivateOnly = Boolean(window.authState?.user?.is_private && !isAdmin);
    if (isPrivateOnly && ['party', 'album'].includes(viewName)) {
      viewName = 'profile';
    }
    if (!isAdmin && ['admin-usage', 'admin-users'].includes(viewName)) {
      viewName = 'profile';
    }
  }
  document.querySelectorAll('.nav-link').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === viewName);
  });
  document.querySelectorAll('.view-section').forEach((s) => {
    s.classList.toggle('active', s.id === `view-${viewName}`);
  });
  syncNavGroupHighlight();
  document.querySelectorAll('.nav-group.open').forEach((g) => g.classList.remove('open'));
  const targetPath = VIEW_ROUTES[viewName] || '/';
  const currentPath = String(window.location.pathname || '/').replace(/\/+$/, '') || '/';
  if (push && currentPath !== targetPath) {
    window.history.pushState({ view: viewName }, '', targetPath);
  } else if (replace && currentPath !== targetPath) {
    window.history.replaceState({ view: viewName }, '', targetPath);
  }
  // 탭 전환 시 최신 원정대·파티·숨김·부계정 상태 자동 동기화
  if (viewName === 'party') {
    if (typeof window.loadPartyData === 'function') window.loadPartyData();
    else if (typeof loadPartyData === 'function') loadPartyData();
  } else if (viewName === 'raid-beta') {
    if (typeof window.renderBetaRaid === 'function') window.renderBetaRaid();
  } else if (viewName === 'todo') {
    if (typeof window.loadTodosView === 'function') window.loadTodosView();
  } else if (viewName === 'album') {
    if (typeof window.loadAlbumView === 'function') window.loadAlbumView();
  } else if (viewName === 'suggestions') {
    if (typeof window.loadSuggestionsView === 'function') window.loadSuggestionsView();
  } else if (viewName === 'magic') {
    if (typeof window.loadMagicView === 'function') window.loadMagicView();
  } else if (viewName === 'downloads') {
    if (typeof window.loadDownloadsView === 'function') window.loadDownloadsView();
  } else if (viewName === 'growth') {
    if (typeof window.loadGrowthView === 'function') window.loadGrowthView();
  } else if (viewName === 'admin-usage') {
    if (typeof window.loadAdminUsageView === 'function') window.loadAdminUsageView();
  } else if (viewName === 'admin-users') {
    if (typeof window.loadAdminUsersView === 'function') window.loadAdminUsersView();
  }
}

window.switchView = switchView;

// 드롭다운 그룹 버튼 클릭 토글 (모바일/터치 대응)
document.querySelectorAll('.nav-group-btn').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const grp = btn.closest('.nav-group');
    const willOpen = !grp.classList.contains('open');
    document.querySelectorAll('.nav-group.open').forEach((g) => g.classList.remove('open'));
    if (willOpen) grp.classList.add('open');
  });
});
document.addEventListener('click', () => {
  document.querySelectorAll('.nav-group.open').forEach((g) => g.classList.remove('open'));
});

let suppressRoutePush = false;
document.querySelectorAll('.nav-link').forEach((btn) => {
  btn.addEventListener('click', () => {
    switchView(btn.dataset.view, { push: !suppressRoutePush });
  });
});

function syncRouteFromLocation() {
  const targetView = getViewFromPath(window.location.pathname);
  const btn = document.querySelector(`.nav-link[data-view="${targetView}"]`);
  if (btn && targetView !== 'party') {
    suppressRoutePush = true;
    try {
      btn.click();
    } finally {
      suppressRoutePush = false;
    }
  } else {
    switchView(targetView, { push: false });
  }
}

window.addEventListener('popstate', syncRouteFromLocation);
// 모든 탭 스크립트(party/ai/beta/todo)의 click 리스너가 등록된 뒤 현재 경로 복원
setTimeout(syncRouteFromLocation, 0);

window.openRosterView = function (characterName) {
  switchView('roster');
  if (characterName) loadCharacter(characterName);
};

const heroAddMemberBtn = document.getElementById('hero-add-member-btn');
if (heroAddMemberBtn) {
  heroAddMemberBtn.addEventListener('click', () => {
    if (!state.siblings.length) return;
    if (window.addRosterToPartyPool) {
      window.addRosterToPartyPool(state.characterName, state.siblings);
    }
  });
}

// 탭 전환
document.getElementById('tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab');
  if (!btn) return;
  const tab = btn.dataset.tab;
  state.activeTab = tab;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${tab}`));
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  loadCharacter(input.value);
});

window.onRawAuthChanged = () => renderRaw();

checkHealth();
loadCharacter('실험용거너쥐');
