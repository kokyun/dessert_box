// 공유 데미지 계산 엔진 (웹 원정대 조회 & 디코봇 /p-damage 동일 공식)
export const SUPPORT_PRESETS = {
  none: { label: '없음 (노버프)', short: '없', atkBuff: 0, stigma: 0, allyDmg: 0 },
  low: { label: '하 서폿', short: '하', atkBuff: 20, stigma: 8, allyDmg: 6 },
  mid: { label: '중 서폿', short: '중', atkBuff: 32, stigma: 10, allyDmg: 12 },
  high: { label: '상 서폿', short: '상', atkBuff: 45, stigma: 12, allyDmg: 18 },
};

export function parseNum(v) {
  const n = Number(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

export function fmtKorDmg(n) {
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
}

// 스킬 JSON 툴팁에서 현재 레벨 본문의 실제 총 데미지를 정확히 추출 (다음 레벨 미리보기 중복 합산 방지)
export function parseSkillTotalBaseDmg(skill) {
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
          break; // 반드시 첫 번째(현재 레벨) 설명 박스만 사용
        }
      }
    }
  } catch {
    body = String(skill.Tooltip).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  }
  if (!body) return 0;

  // 콤마로 나열된 다단히트 피해 합산 (예: "1,564,666 , 2,348,543 , 3,913,725 , 7,828,991 의 피해")
  const listRe = /((?:\d{1,3}(?:,\d{3})+)(?:\s*,\s*\d{1,3}(?:,\d{3})+)*)\s*의\s*(?:추가\s*)?피해/g;
  const parseListSum = (txt) => {
    let sum = 0;
    const stripped = txt.replace(listRe, (_, nums) => {
      for (const n of nums.match(/\d{1,3}(?:,\d{3})+/g) || []) sum += parseNum(n);
      return ' ';
    });
    return { sum, stripped };
  };

  // 퍼펙트 존 성공 시 데미지가 있으면 실패 데미지 대신 성공 데미지를 사용
  const perfectMatch = body.match(/퍼펙트\s*존\s*성공\s*시\s*([\d,]{4,})\s*의\s*(?:추가\s*)?피해/);
  if (perfectMatch) {
    return parseNum(perfectMatch[1]);
  }

  // "총/최대 X의 피해" (단일 숫자) 패턴이 있으면 총합 직접 사용
  // 단, "총 4 회 공격하여 ... A , B , C , D 의 피해" 처럼 뒤에 콤마 목록이 있으면 콤마 합산을 사용!
  const listInBody = parseListSum(body);
  const maxTotalMatch = listInBody.stripped.match(/(?:총|최대)\s*([\d,]{4,})\s*의\s*(?:추가\s*)?피해/);
  if (maxTotalMatch && listInBody.sum === 0) {
    return parseNum(maxTotalMatch[1]);
  }

  let total = listInBody.sum;
  // "N회 ... 각각 X의 피해" 처리
  const rest = listInBody.stripped.replace(/(\d+)\s*회[^.]{0,20}?각각\s*([\d,]{4,})\s*의\s*(?:추가\s*)?피해/g, (_, cnt, dmg) => {
    total += Number(cnt) * parseNum(dmg);
    return ' ';
  });

  // 남은 "X의 피해" / "X의 추가 피해" 전부 합산
  for (const m of rest.matchAll(/([\d,]{4,})\s*의\s*(?:추가\s*)?피해/g)) {
    total += parseNum(m[1]);
  }
  return total;
}

// 아크 그리드 슬롯(질서/혼돈 해·달·별) 활성 포인트(10P~20P) 및 '운명' 옵션 정밀 파서
// — 스킬명별 / 트포 조건별 / 스킬 유형별 / 전역 옵션을 각각 분리해 해당 직업·스킬에만 정확히 적용!
export function parseArkGridActive(arkGrid, allSkillNames = []) {
  const res = {
    atkFlat: 0,
    atkPct: 0,
    globalDmgMult: 1,
    dmgIncPct: 0,
    bossDmgPct: 0,
    critHitDmgIncPct: 0,
    // typed: [{ types: string[], kind: 'dmg'|'critDmg'|'critHitDmg', pct: number, source }]
    typedRules: [],
    // skillRules: [{ skillName: string, tripod?: string, kind: 'dmg'|'critDmg'|'critHitDmg'|'cdr', val: number, source }]
    skillRules: [],
    summary: [],
  };
  if (!Array.isArray(arkGrid?.Slots)) return res;

  // 긴 스킬명부터 매칭 ("권왕십이식 : 낙화"가 "권왕십이식"보다 먼저!)
  const sortedNames = [...new Set(allSkillNames.filter((n) => n && n.length >= 2))].sort((a, b) => b.length - a.length);

  for (const sl of arkGrid.Slots) {
    const pt = Number(sl.Point || 0);
    if (!pt || !sl.Tooltip) continue;
    let body = '';
    try {
      const tip = JSON.parse(sl.Tooltip);
      for (const v of Object.values(tip)) {
        if (!v || v.type !== 'ItemPartBox') continue;
        const h = String(v.value?.Element_000 || '').replace(/<[^>]+>/g, ' ').trim();
        if (/코어\s*옵션/.test(h)) {
          body = String(v.value?.Element_001 || '')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<[^>]+>/g, ' ')
            .replace(/[ \t]+/g, ' ')
            .trim();
          break;
        }
      }
    } catch {}
    if (!body) continue;

    // 전용 제한/각주 줄 제거 후 [10P] ~ [20P] 블록 분리
    const blocks = body.split(/(?=\[\d+P\])/);
    const activeTexts = [];
    for (const blk of blocks) {
      const m = blk.match(/^\[(\d+)P\]\s*([\s\S]*)/);
      if (!m) continue;
      if (Number(m[1]) <= pt) activeTexts.push(m[2].trim());
    }
    if (!activeTexts.length) continue;
    const coreLabel = `${sl.Name?.split(':')[1]?.trim() || sl.Name} ${pt}P`;
    res.summary.push(`${sl.Name?.split(':')[0]?.trim() || sl.Name} ${pt}P`);

    for (const txt of activeTexts) {
      // 문장/줄 단위 분리 (운명 정의 라인과 일반 라인 모두 독립 처리)
      const lines = txt.split(/\n+|(?<=[.!?])\s+/).map((l) => l.trim()).filter(Boolean);
      for (const line of lines) {
        if (/^※|화상의\s*피해량|전용$|활성화\s*필요|경직\s*면역|마나\s*소모|실드|보호막|공격\s*속도\s*증가량의/.test(line) && !/피해량이?\s*[\d,.]+%\s*(증가|감소)/.test(line)) {
          continue;
        }

        // '운명: ...' : 이후 본문만 추출
        const bodyLine = line.replace(/^'[^']+'\s*:\s*/, '');

        // 'X' 트라이포드 적용 시 조건부 파싱
        const tpCondMatch = bodyLine.match(/'([^']+)'\s*트라이포드\s*적용\s*시/);
        const reqTripod = tpCondMatch ? tpCondMatch[1].trim() : null;

        // 1) "A, B 및 C" 등 절 내 포함된 모든 스킬명 탐지 (단, '스킬명' 앞부분이 중복 매칭되지 않게 긴 순)
        const matchedSkills = [];
        let scanStr = bodyLine;
        for (const sName of sortedNames) {
          if (scanStr.includes(sName)) {
            matchedSkills.push(sName);
            scanStr = scanStr.split(sName).join(' __SK__ ');
          }
        }

        // 2) 감소/증가 절 단위 처리 ("A 피해량이 50.0% 감소하지만 ... B가 적에게 주는 피해가 100.0% 증가")
        // '하지만', '고,' 등으로 나뉜 경우 스킬명별로 독립 판정
        const clauses = bodyLine.split(/(?:하지만|그러나|,\s*그리고)\s*/);
        let handledBySkill = false;
        for (const clause of clauses) {
          const cSkills = [];
          let cScan = clause;
          for (const sName of sortedNames) {
            if (cScan.includes(sName)) {
              cSkills.push(sName);
              cScan = cScan.split(sName).join(' __SK__ ');
            }
          }
          // 절 안에 스킬명이 없고 전체 라인에 있으면 (예: "연환파신권 ... 피해량이 12% 증가") 라인 스킬 상속
          const targetSkills = cSkills.length ? cSkills : (clauses.length === 1 ? matchedSkills : []);
          if (!targetSkills.length) continue;

          // 재사용 대기시간 감소 (초)
          const cdM = clause.match(/재사용\s*대기시간이?\s*([\d,.]+)\s*초\s*감소/);
          if (cdM) {
            for (const sName of targetSkills) {
              res.skillRules.push({ skillName: sName, tripod: reqTripod, kind: 'cdr', val: parseFloat(cdM[1]), source: coreLabel });
            }
          }

          // 치명타 시 적에게 주는 피해 증가/감소
          for (const m of clause.matchAll(/치명타(?:로)?\s*(?:적중\s*)?시\s*적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?(증가|감소)/g)) {
            const val = parseFloat(m[1]) * (m[2] === '감소' ? -1 : 1);
            for (const sName of targetSkills) {
              res.skillRules.push({ skillName: sName, tripod: reqTripod, kind: 'critHitDmg', val, source: coreLabel });
            }
            handledBySkill = true;
          }

          // 일반 피해량 / 적에게 주는 피해 증가/감소 (치명타 시 제외)
          const cNoCrit = clause.replace(/치명타(?:로)?\s*(?:적중\s*)?시\s*적에게\s*주는\s*피해[가량이]*\s*[\d,.]+%\s*(?:추가로\s*)?(?:증가|감소)/g, '');
          for (const m of cNoCrit.matchAll(/(?:적에게\s*주는\s*)?피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?(증가|감소)/g)) {
            const val = parseFloat(m[1]) * (m[2] === '감소' ? -1 : 1);
            for (const sName of targetSkills) {
              res.skillRules.push({ skillName: sName, tripod: reqTripod, kind: 'dmg', val, source: coreLabel });
            }
            handledBySkill = true;
          }
        }
        if (handledBySkill) continue;

        // 3) 스킬 유형별 (예: "충격 스킬의 피해량이 1.5% 증가", "오의 스킬의 치명타 피해량이 16.5% 증가")
        let handledType = false;
        for (const m of bodyLine.matchAll(/([가-힣]+)\s*스킬[이가의]*\s*치명타(?:로)?\s*(?:적중\s*)?시\s*적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?(증가|감소)/g)) {
          const val = parseFloat(m[2]) * (m[3] === '감소' ? -1 : 1);
          res.typedRules.push({ types: [m[1]], kind: 'critHitDmg', pct: val, source: coreLabel });
          handledType = true;
        }
        for (const m of bodyLine.matchAll(/([가-힣]+)\s*스킬(?:의)?\s*치명타\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?(증가|감소)/g)) {
          const val = parseFloat(m[2]) * (m[3] === '감소' ? -1 : 1);
          res.typedRules.push({ types: [m[1]], kind: 'critDmg', pct: val, source: coreLabel });
          handledType = true;
        }
        for (const m of bodyLine.matchAll(/([가-힣]+)\s*스킬(?:의)?\s*(?:적에게\s*주는\s*)?피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?(증가|감소)/g)) {
          const val = parseFloat(m[2]) * (m[3] === '감소' ? -1 : 1);
          res.typedRules.push({ types: [m[1]], kind: 'dmg', pct: val, source: coreLabel });
          handledType = true;
        }
        if (handledType) continue;

        // 4) 전역 혼돈 코어 (공격력 / 치명타 시 적주피 / 보스 적주피 / 일반 적주피)
        for (const m of bodyLine.matchAll(/공격력이\s*([\d,]+)\s*증가/g)) res.atkFlat += parseNum(m[1]);
        for (const m of bodyLine.matchAll(/추가로\s*([\d,]+)\s*증가/g)) res.atkFlat += parseNum(m[1]);
        for (const m of bodyLine.matchAll(/공격력이\s*([\d,.]+)%\s*증가/g)) res.atkPct += parseFloat(m[1]);
        for (const m of bodyLine.matchAll(/치명타\s*시\s*적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
          res.critHitDmgIncPct += parseFloat(m[1]);
        }
        for (const m of bodyLine.matchAll(/보스\s*이상\s*적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
          res.bossDmgPct += parseFloat(m[1]);
        }
        const cleanedForGen = bodyLine
          .replace(/치명타\s*시\s*적에게\s*주는\s*피해[가량이]*\s*[\d,.]+%\s*(?:추가로\s*)?증가/g, '')
          .replace(/보스\s*이상\s*적에게\s*주는\s*피해[가량이]*\s*[\d,.]+%\s*(?:추가로\s*)?증가/g, '');
        for (const m of cleanedForGen.matchAll(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
          const val = parseFloat(m[1]);
          if (Number.isFinite(val)) {
            res.dmgIncPct += val;
            res.globalDmgMult *= 1 + val / 100;
          }
        }
      }
    }
  }
  return res;
}

// 특정 스킬에 대한 아크 그리드 규칙 적용 (곱연산 분리)
export function applyArkGridToSkill(arkGridParsed, skill, className = '') {
  let mult = 1;
  let critDmgAdd = 0;
  let critHitDmgAdd = 0;
  let cdrFlat = 0;
  const labels = [];
  if (!arkGridParsed || !skill) return { mult, critDmgAdd, critHitDmgAdd, cdrFlat, labels };

  const selectedTripods = new Set((skill.Tripods || []).filter((t) => t.IsSelected).map((t) => String(t.Name || '').trim()));

  for (const r of arkGridParsed.typedRules || []) {
    if (r.types.some((t) => skillMatchesType(skill, t, className))) {
      if (r.kind === 'dmg') {
        mult *= 1 + r.pct / 100;
      } else if (r.kind === 'critDmg') {
        critDmgAdd += r.pct;
      } else if (r.kind === 'critHitDmg') {
        critHitDmgAdd += r.pct;
      }
    }
  }

  for (const r of arkGridParsed.skillRules || []) {
    if (r.skillName !== skill.Name) continue;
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
}

// 스킬 공격 타입(백 어택 / 헤드 어택) 및 차지/홀딩/캐스팅 판별
export function getSkillAttackMeta(skill) {
  const meta = { atkType: 'none', isCharge: false, isHolding: false, isCasting: false };
  if (!skill?.Tooltip) return meta;
  let cleanAll = '';
  try {
    const tip = JSON.parse(skill.Tooltip);
    const titleName = String(tip.Element_001?.value?.name || '').replace(/<[^>]+>/g, ' ');
    if (/차지/.test(titleName)) meta.isCharge = true;
    if (/홀딩/.test(titleName)) meta.isHolding = true;
    if (/캐스팅/.test(titleName)) meta.isCasting = true;
    cleanAll = JSON.stringify(tip).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  } catch {
    cleanAll = String(skill.Tooltip).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  }
  if (/공격\s*타입\s*:\s*백\s*어택/.test(cleanAll)) meta.atkType = 'back';
  else if (/공격\s*타입\s*:\s*헤드\s*어택/.test(cleanAll)) meta.atkType = 'head';
  if (/차지\s*스킬|차징/.test(cleanAll)) meta.isCharge = true;
  if (/홀딩\s*스킬/.test(cleanAll)) meta.isHolding = true;
  if (/캐스팅\s*스킬/.test(cleanAll)) meta.isCasting = true;
  return meta;
}

// 스킬 JSON 툴팁에서 스킬 분류 태그 (예: "충격 스킬", "라이플 스탠스", "오의 스킬") 추출
export function getSkillTypeTag(skill) {
  if (!skill?.Tooltip) return '';
  try {
    const tip = JSON.parse(skill.Tooltip);
    const raw = String(tip.Element_001?.value?.level || '');
    return raw.replace(/<[^>]+>/g, ' ').replace(/[\[\]]/g, '').replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
}

export function skillMatchesType(skill, typeToken, className = '') {
  const tok = String(typeToken || '').trim();
  if (!tok) return false;
  if (tok === '전체' || tok === '모든') return skill?.SkillType !== 101;
  if (tok === '차원술사' && className === '차원술사') return skill?.SkillType !== 101;
  const tag = getSkillTypeTag(skill);
  if (!tag) return false;
  return tag.includes(tok);
}

// 분화/특수 래퍼 스킬 확장 (예: 브레이커 권왕파천무 권왕십이식 → 낙화 / 풍랑)
export function expandSpecialSkills(skills, arkPassive) {
  const list = Array.isArray(skills) ? [...skills] : [];
  const learned = (arkPassive?.Styles || []).filter((s) => s.IsLearned);
  const hasKwonwang = learned.some((s) => /권왕파천무/.test(s.Name || ''));
  if (hasKwonwang) {
    const wrapperIdx = list.findIndex((s) => /권왕십이식/.test(s.Name || '') && !/[:：]/.test(s.Name || ''));
    if (wrapperIdx !== -1) {
      const w = list[wrapperIdx];
      const baseFields = {
        Level: w.Level || 1,
        Icon: w.Icon || '',
        SkillType: 102,
        DamageGem: w.DamageGem || null,
        HasteGem: w.HasteGem || null,
        Tripods: [],
        Tooltip: w.Tooltip || '',
        _isVirtualBranch: true,
        _parentName: w.Name,
        _baseDmgMissing: true,
      };
      const hasNakhwa = list.some((s) => /권왕십이식\s*[:：]\s*낙화/.test(s.Name || ''));
      const hasPunglang = list.some((s) => /권왕십이식\s*[:：]\s*풍랑/.test(s.Name || ''));
      const branches = [];
      if (!hasNakhwa) branches.push({ ...baseFields, Name: '권왕십이식 : 낙화' });
      if (!hasPunglang) branches.push({ ...baseFields, Name: '권왕십이식 : 풍랑' });
      if (branches.length) {
        list.splice(wrapperIdx + 1, 0, ...branches);
      }
    }
  }
  return list;
}

// 전직업 아크 패시브(Styles) 정밀 파서: 전역 / 스킬 유형별 / 특정 스킬별 / 스택·특수 규칙 분리
export function parseArkPassiveStyles(arkPassive, skills = [], className = '') {
  const res = {
    globalDmgMults: [], // [{ name, pct }]
    globalAtkPct: 0,
    globalCritPct: 0,
    globalCritDmgPct: 0,
    globalAtkSpdPct: 0,
    typedBonuses: [], // [{ name, types: string[], kind: 'dmg'|'crit'|'critDmg', pct }]
    namedBonuses: [], // [{ name, skillPattern: string, kind: 'dmg'|'crit'|'critDmg', pct, requireFullStack? }]
    perSecCdr: 0,
    notes: [],
  };
  const learned = (arkPassive?.Styles || []).filter((s) => s.IsLearned);
  const allSkillNames = skills.map((s) => s.Name).filter((n) => n && n.length >= 2);

  for (const sty of learned) {
    let clean = '';
    try {
      const tip = JSON.parse(sty.Tooltip || '{}');
      clean = String(tip.Element_002?.value || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    } catch {
      clean = String(sty.Tooltip || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    if (!clean) continue;
    const styName = sty.Name || '';

    // --- 특수 직업별 규칙 우선 처리 ---
    if (/일격필살\s*I\b|일격필살\s*II\b/.test(styName)) {
      const m = clean.match(/구슬\s*당[^.]{0,20}?([\d,.]+)%\s*(?:더\s*)?증가/);
      if (m) {
        const perOrb = parseFloat(m[1]);
        const hasExtraOrb = learned.some((s) => /구슬\s*증가/.test(s.Name || ''));
        const extraOrbs = hasExtraOrb ? 3 : 2;
        const pct = perOrb * extraOrbs;
        res.typedBonuses.push({ name: `${styName} (추가 ${extraOrbs}구슬)`, types: ['오의'], kind: 'dmg', pct, requireFullStack: true });
        res.notes.push(`${styName}: 오의 스킬 +${pct.toFixed(1)}% (구슬 ${extraOrbs}개 추가 소모 기준)`);
      }
      continue;
    }
    if (/구슬의\s*축복/.test(styName)) {
      const m = clean.match(/오의\s*스킬\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
      if (m) res.typedBonuses.push({ name: styName, types: ['오의'], kind: 'dmg', pct: parseFloat(m[1]) });
      const zm = clean.match(/다음\s*사용하는\s*오의\s*스킬의\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
      if (zm) {
        res.typedBonuses.push({ name: '구슬의 축복 Z버프 (아덴)', types: ['오의'], kind: 'dmg', pct: parseFloat(zm[1]), requireIdentity: true });
        res.notes.push(`구슬의 축복 Z버프(아덴 ON): 오의 스킬 +${zm[1]}%`);
      }
      continue;
    }
    if (/라이플\s*냉각/.test(styName)) {
      const cdM = clean.match(/([\d.]+)\s*초\s*감소/);
      if (cdM) res.perSecCdr = parseFloat(cdM[1]);
      res.notes.push(`라이플 냉각 (${res.perSecCdr}초/초 쿨감)`);
    }
    if (/일발필중/.test(styName)) {
      const m = clean.match(/최대\s*([\d,.]+)%\s*증가/);
      if (m) {
        const pct = parseFloat(m[1]);
        res.namedBonuses.push({ name: `${styName} (20스택)`, skillPattern: '로즈 블로섬', kind: 'dmg', pct, requireFullStack: true });
        res.notes.push(`일발필중: 로즈 블로섬 +${pct}% (20스택)`);
      }
      continue;
    }
    if (/권왕파천무/.test(styName)) {
      res.namedBonuses.push({ name: '권왕파천무 (낙화 치적)', skillPattern: '권왕십이식 : 낙화', kind: 'crit', pct: 15 });
      res.namedBonuses.push({ name: '권왕파천무 (충격 100기준)', skillPattern: '권왕십이식 : 낙화', kind: 'dmg', pct: 400, requireFullStack: true });
      res.notes.push('권왕파천무: 낙화 분화 (치적 +15%, 충격에너지 100 기준 +400%)');
      continue;
    }
    if (/권왕십이식\s*[:：]\s*풍랑/.test(styName)) {
      const gM = clean.match(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
      if (gM) res.globalDmgMults.push({ name: styName, pct: parseFloat(gM[1]) });
      res.namedBonuses.push({ name: '풍랑 치적', skillPattern: '권왕십이식 : 풍랑', kind: 'crit', pct: 15 });
      res.namedBonuses.push({ name: '풍랑 (충격 100기준)', skillPattern: '권왕십이식 : 풍랑', kind: 'dmg', pct: 400, requireFullStack: true });
      res.notes.push('풍랑 분화 (전역 +8%, 치적 +15%, 충격에너지 100 기준 +400%)');
      continue;
    }
    if (/권왕십이식\s*[:：]\s*낙화\s*강화/.test(styName)) {
      const m = clean.match(/피해[가량이]*\s*([\d,.]+)%\s*증가/);
      if (m) {
        const pct = parseFloat(m[1]);
        res.namedBonuses.push({ name: styName, skillPattern: '권왕십이식 : 낙화', kind: 'dmg', pct });
        res.notes.push(`낙화 강화: 낙화 +${pct}%`);
      }
      continue;
    }
    if (/충격\s*발산/.test(styName)) {
      const m = clean.match(/피해[가량이]*\s*([\d,.]+)%\s*증가/);
      if (m) {
        res.typedBonuses.push({ name: `${styName} (풀스택)`, types: ['충격'], kind: 'dmg', pct: parseFloat(m[1]), requireFullStack: true });
        res.notes.push(`충격 발산: 충격 스킬 +${m[1]}% (풀스택)`);
      }
      continue;
    }
    if (/마력\s*충전/.test(styName)) {
      const m = clean.match(/공격력이\s*([\d,.]+)%\s*증가/);
      if (m) {
        res.globalAtkPct += parseFloat(m[1]);
        res.notes.push(`마력 충전: 공격력 +${m[1]}%`);
      }
      continue;
    }
    if (/응집되는\s*마력/.test(styName)) {
      const perM = clean.match(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
      const maxM = clean.match(/최대\s*(\d+)\s*중첩/);
      if (perM && maxM) {
        const total = parseFloat(perM[1]) * parseInt(maxM[1], 10);
        res.globalDmgMults.push({ name: `${styName} (${maxM[1]}스택)`, pct: total });
        res.notes.push(`마력 가속 ${maxM[1]}스택: +${total}%`);
      }
      const tail = clean.split('중첩 시')[1] || '';
      const tailM = tail.match(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
      if (tailM) res.globalDmgMults.push({ name: styName, pct: parseFloat(tailM[1]) });
      continue;
    }
    if (/침식/.test(styName) && /혼돈\s*결정/.test(clean)) {
      const gM = clean.match(/^[^.]*적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
      if (gM) res.globalDmgMults.push({ name: styName, pct: parseFloat(gM[1]) });
      const stackM = clean.match(/1\s*스택당\s*([가-힣]+)\s*스킬의\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
      const cntM = clean.match(/(\d+)\s*회\s*획득/);
      if (stackM && cntM) {
        const pct = parseFloat(stackM[2]) * parseInt(cntM[1], 10);
        res.typedBonuses.push({ name: `${styName} (${cntM[1]}스택)`, types: [stackM[1]], kind: 'dmg', pct, requireFullStack: true });
        res.notes.push(`혼돈 결정 ${cntM[1]}스택: ${stackM[1]} 스킬 +${pct.toFixed(1)}%`);
      }
      continue;
    }
    if (/처형식/.test(styName)) {
      const m = clean.match(/블러드\s*제노사이드의\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
      if (m) {
        res.namedBonuses.push({ name: styName, skillPattern: '블러드 제노사이드', kind: 'dmg', pct: parseFloat(m[1]) });
        res.notes.push(`처형식: 블러드 제노사이드 +${m[1]}%`);
      }
      continue;
    }

    // --- 범용 문장 단위 파서 ---
    const sentences = clean.split(/(?<=[.!?])\s+/);
    for (const rawSent of sentences) {
      const sent = rawSent.trim();
      if (!sent) continue;
      // 무력화 / 마나 / 실드 / 보호막 / 받는 피해 감소 / 기본 공격 / 각성기 전용 문장 스킵
      if (/무력화\s*피해|마나\s*소모|실드량|보호막|받는\s*피해|기본\s*공격|수라결\s*기본|피격/.test(sent)) continue;

      let matchedNamed = false;
      for (const sName of allSkillNames) {
        if (/[:：]/.test(sName)) continue;
        const esc = sName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const dm = sent.match(new RegExp(`${esc}(?:의)?\\s*(?:스킬(?:의)?\\s*)?피해[가량이]*\\s*([\\d,.]+)%\\s*(?:추가로\\s*)?증가`));
        if (dm) {
          res.namedBonuses.push({ name: styName, skillPattern: sName, kind: 'dmg', pct: parseFloat(dm[1]) });
          matchedNamed = true;
        }
        const cm = sent.match(new RegExp(`${esc}(?:의)?\\s*치명타\\s*적중률[이가]*\\s*([\\d,.]+)%\\s*(?:추가로\\s*)?증가`));
        if (cm) {
          res.namedBonuses.push({ name: styName, skillPattern: sName, kind: 'crit', pct: parseFloat(cm[1]) });
          matchedNamed = true;
        }
      }
      if (matchedNamed) continue;

      // 스킬 유형별 보너스 (예: "충격 스킬 피해량이 61.0% 증가", "핸드건 및 라이플 스킬의 치명타 피해가 17.0% 증가")
      let consumedTypeDmg = false;
      let consumedTypeCrit = false;
      let consumedTypeCritDmg = false;
      for (const m of sent.matchAll(/([가-힣]+)(?:\s*및\s*([가-힣]+))?\s*스킬(?:의|로)?\s*(?:적에게\s*주는\s*)?피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
        const types = [m[1], m[2]].filter(Boolean);
        // "전체 스킬", "모든 스킬"은 전역 처리
        if (types.some((t) => /^(전체|모든)$/.test(t))) {
          res.globalDmgMults.push({ name: styName, pct: parseFloat(m[3]) });
        } else {
          res.typedBonuses.push({ name: styName, types, kind: 'dmg', pct: parseFloat(m[3]) });
        }
        consumedTypeDmg = true;
      }
      for (const m of sent.matchAll(/([가-힣]+)(?:\s*및\s*([가-힣]+))?\s*스킬(?:의)?\s*치명타\s*적중률[이가]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
        const types = [m[1], m[2]].filter(Boolean);
        res.typedBonuses.push({ name: styName, types, kind: 'crit', pct: parseFloat(m[3]) });
        consumedTypeCrit = true;
      }
      for (const m of sent.matchAll(/([가-힣]+)(?:\s*및\s*([가-힣]+))?\s*스킬(?:의)?\s*치명타\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
        const types = [m[1], m[2]].filter(Boolean);
        res.typedBonuses.push({ name: styName, types, kind: 'critDmg', pct: parseFloat(m[3]) });
        consumedTypeCritDmg = true;
      }

      // 전역 적에게 주는 피해 / 모든 피해량
      if (!consumedTypeDmg) {
        const cleanedNoAwak = sent.replace(/각성기[^.]{0,20}피해[가량이]*\s*[\d,.]+%\s*증가/g, '');
        for (const m of cleanedNoAwak.matchAll(/적에게\s*주는\s*(?:모든\s*)?피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
          res.globalDmgMults.push({ name: styName, pct: parseFloat(m[1]) });
        }
        for (const m of cleanedNoAwak.matchAll(/모든\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
          if (!/적에게\s*주는\s*모든/.test(cleanedNoAwak)) {
            res.globalDmgMults.push({ name: styName, pct: parseFloat(m[1]) });
          }
        }
      }
      // 전역 치적 / 치피 / 시전 속도
      if (!consumedTypeCrit) {
        for (const m of sent.matchAll(/(?<![가-힣]\s)치명타\s*적중률[이가]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
          res.globalCritPct += parseFloat(m[1]);
        }
      }
      if (!consumedTypeCritDmg) {
        for (const m of sent.matchAll(/(?<![가-힣]\s)치명타\s*피해[가량이]*\s*([\d,.]+)%\s*(?:추가로\s*)?증가/g)) {
          res.globalCritDmgPct += parseFloat(m[1]);
        }
      }
      for (const m of sent.matchAll(/시전\s*속도[가]*\s*([\d,.]+)%\s*증가/g)) {
        res.globalAtkSpdPct += parseFloat(m[1]);
      }
    }
  }
  return res;
}

export function calculateSkillDamage(armory, skillQuery, supportKey = 'mid') {
  const d = armory || {};
  const skills = expandSpecialSkills(Array.isArray(d.combatSkills) ? d.combatSkills : [], d.arkPassive);
  const className = d.profiles?.CharacterClassName || '';
  const q = String(skillQuery || '').trim().toLowerCase().replace(/\s+/g, '');

  let skill = null;
  if (q) {
    skill =
      skills.find((s) => String(s.Name || '').toLowerCase().replace(/\s+/g, '') === q) ||
      skills.find((s) => String(s.Name || '').toLowerCase().replace(/\s+/g, '').includes(q));
  }
  if (!skill) {
    const gemSkills = skills.filter((s) => s.DamageGem);
    const pool = gemSkills.length ? gemSkills : skills;
    skill = [...pool].sort((a, b) => parseSkillTotalBaseDmg(b) - parseSkillTotalBaseDmg(a))[0];
  }

  if (!skill) {
    return { error: '스킬 정보를 찾을 수 없습니다.' };
  }

  const receipt = {
    baseAtkFlat: 0,
    baseAtkPct: 0,
    atkFlat: 0,
    atkPct: 0,
    addDmgPct: 0,
    evoDmgPct: 0,
    bossDmgPct: 0,
    allDmgPct: 0,
    skillDmgPct: 0,
    skillPowerPct: 0,
    critRatePct: 0,
    critDmgPct: 0,
    critResReducePct: 0,
  };
  let dmgMult = 1; // 곱연산 적주피/각인/아크패시브 배율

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
    addMatch(clean, /(?<!기본\s)공격력\s*\+?([\d,.]+)%/g, 'atkPct');
    addMatch(clean, /(?<!기본\s)공격력\s*\+([\d,]+)(?!\s*%)/g, 'atkFlat');
    addMatch(clean, /추가\s*피해\s*\+?([\d,.]+)%/g, 'addDmgPct');
    addMatch(clean, /진화형\s*피해\s*\+?([\d,.]+)%/g, 'evoDmgPct');
    for (const m of clean.matchAll(/적에게\s*주는\s*피해[가량이]*\s*\+?([\d,.]+)%/g)) {
      const val = parseFloat(String(m[1]).replace(/,/g, ''));
      if (Number.isFinite(val)) dmgMult *= 1 + val / 100;
    }
    addMatch(clean, /모든\s*피해량[이]?\s*\+?([\d,.]+)%/g, 'allDmgPct');
    addMatch(clean, /보스(?:.*?)피해[가량이]*\s*\+?([\d,.]+)%/g, 'bossDmgPct');
    addMatch(clean, /스킬\s*피해[가량이]*\s*\+?([\d,.]+)%/g, 'skillDmgPct');
    addMatch(clean, /스킬\s*위력[이]?\s*\+?([\d,.]+)%/g, 'skillPowerPct');
    addMatch(clean, /치명타\s*적중률[이가]?\s*(?:추가로\s*)?\+?([\d,.]+)%/g, 'critRatePct');
    addMatch(clean, /치명타\s*피해[가량이]*\s*\+?([\d,.]+)%/g, 'critDmgPct');
    addMatch(clean, /치명타\s*저항률[이가]?\s*([\d,.]+)%\s*감소/g, 'critResReducePct');
  };

  const profileAtk = parseNum(d.profiles?.Stats?.find((s) => s.Type === '공격력')?.Value || 0);
  const profileCrit = parseNum(d.profiles?.Stats?.find((s) => s.Type === '치명')?.Value || 0);
  if (profileCrit > 0) receipt.critRatePct += profileCrit * 0.03578;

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

  // 공격 타입 판별 (백 어택 / 헤드 어택 기본 효과 자동 적용)
  const atkMeta = getSkillAttackMeta(skill);
  const appliedEngravings = [];
  if (atkMeta.atkType === 'back') {
    dmgMult *= 1.05;
    receipt.critRatePct += 10;
    appliedEngravings.push('백어택(피해+5%/치적+10%)');
  } else if (atkMeta.atkType === 'head') {
    dmgMult *= 1.2;
    appliedEngravings.push('헤드어택(피해+20%)');
  }

  // 각인: 각 각인별 딜 증가는 곱연산, 아드레날린은 풀스택 공증+치적, 예리한 둔기는 치피 합연산, 백/헤드/차지/홀딩 조건부 반영
  for (const ef of d.engravings?.Effects || []) {
    const desc = String(ef.Description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const eName = ef.Name || '';
    if (/아드레날린/.test(eName)) {
      const perM = desc.match(/공격력이\s*([\d,.]+)%/);
      const maxM = desc.match(/최대\s*(\d+)\s*중첩/);
      const critM = desc.match(/치명타\s*적중률이\s*추가로\s*([\d,.]+)%/);
      if (perM && maxM) {
        const atkVal = parseFloat(perM[1]) * parseInt(maxM[1], 10);
        receipt.atkPct += atkVal;
        appliedEngravings.push(`아드레날린(공+${atkVal.toFixed(1)}%)`);
      }
      if (critM) receipt.critRatePct += parseFloat(critM[1]);
    } else if (/예리한\s*둔기/.test(eName)) {
      const cdM = desc.match(/치명타\s*피해[가량이]*\s*([\d,.]+)%/);
      if (cdM) {
        receipt.critDmgPct += parseFloat(cdM[1]);
        appliedEngravings.push(`예둔(치피+${cdM[1]}%)`);
      }
    } else if (/원한/.test(eName)) {
      const bm = desc.match(/주는\s*피해[가량이]*\s*([\d,.]+)%/);
      if (bm) {
        dmgMult *= 1 + parseFloat(bm[1]) / 100;
        appliedEngravings.push(`원한(+${bm[1]}%)`);
      }
    } else if (/기습의\s*대가/.test(eName)) {
      const baseM = desc.match(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
      const backM = desc.match(/백\s*어택\s*성공\s*시\s*피해[가량이]*\s*(?:추가로\s*)?([\d,.]+)%\s*(?:추가로\s*)?증가/);
      let tot = 1;
      if (baseM) {
        dmgMult *= 1 + parseFloat(baseM[1]) / 100;
        tot *= 1 + parseFloat(baseM[1]) / 100;
      }
      if (atkMeta.atkType === 'back' && backM) {
        dmgMult *= 1 + parseFloat(backM[1]) / 100;
        tot *= 1 + parseFloat(backM[1]) / 100;
      }
      appliedEngravings.push(`기습(×${tot.toFixed(2)}${atkMeta.atkType === 'back' ? '·백적용' : ''})`);
    } else if (/결투의\s*대가/.test(eName)) {
      const baseM = desc.match(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
      const headM = desc.match(/헤드\s*어택\s*성공\s*시\s*피해[가량이]*\s*(?:추가로\s*)?([\d,.]+)%\s*(?:추가로\s*)?증가/);
      let tot = 1;
      if (baseM) {
        dmgMult *= 1 + parseFloat(baseM[1]) / 100;
        tot *= 1 + parseFloat(baseM[1]) / 100;
      }
      if (atkMeta.atkType === 'head' && headM) {
        dmgMult *= 1 + parseFloat(headM[1]) / 100;
        tot *= 1 + parseFloat(headM[1]) / 100;
      }
      appliedEngravings.push(`결투(×${tot.toFixed(2)}${atkMeta.atkType === 'head' ? '·헤드적용' : ''})`);
    } else if (/타격의\s*대가/.test(eName)) {
      const baseM = desc.match(/적에게\s*주는\s*피해[가량이]*\s*([\d,.]+)%\s*증가/);
      const hitM = desc.match(/백\s*어택\s*및\s*헤드\s*어택[^.]{0,30}?피해[가량이]*\s*(?:추가로\s*)?([\d,.]+)%\s*(?:추가로\s*)?증가/);
      if (baseM) dmgMult *= 1 + parseFloat(baseM[1]) / 100;
      if (atkMeta.atkType === 'none' && hitM) dmgMult *= 1 + parseFloat(hitM[1]) / 100;
      appliedEngravings.push(`타대${atkMeta.atkType === 'none' ? '(비방향적용)' : '(기본만)'}`);
    } else if (/슈퍼\s*차지/.test(eName)) {
      const dm = desc.match(/피해[가량이]*\s*([\d,.]+)%\s*증가/);
      if (dm && atkMeta.isCharge) {
        dmgMult *= 1 + parseFloat(dm[1]) / 100;
        appliedEngravings.push(`슈차(+${dm[1]}%)`);
      }
    } else if (/속전속결/.test(eName)) {
      const dm = desc.match(/피해[가량이]*\s*([\d,.]+)%\s*증가/);
      if (dm && (atkMeta.isHolding || atkMeta.isCasting)) {
        dmgMult *= 1 + parseFloat(dm[1]) / 100;
        appliedEngravings.push(`속전(+${dm[1]}%)`);
      }
    } else if (/돌격대장|질량\s*증가|저주받은\s*인형|안정된\s*상태|바리케이드|에테르\s*포식자/.test(eName)) {
      const dm = desc.match(/피해[가량이]*\s*([\d,.]+)%\s*증가/);
      if (dm) {
        dmgMult *= 1 + parseFloat(dm[1]) / 100;
        appliedEngravings.push(`${eName}(+${dm[1]}%)`);
      }
      const am = desc.match(/공격력이\s*([\d,.]+)%\s*증가/);
      if (am) {
        receipt.atkPct += parseFloat(am[1]);
        appliedEngravings.push(`${eName}(공+${am[1]}%)`);
      }
    } else {
      collectFromText(ef.Description || '');
    }
  }

  // 전직업 아크 패시브 Styles 적용
  const arkStyles = parseArkPassiveStyles(d.arkPassive, skills, className);
  receipt.atkPct += arkStyles.globalAtkPct;
  receipt.critRatePct += arkStyles.globalCritPct;
  receipt.critDmgPct += arkStyles.globalCritDmgPct;
  for (const gm of arkStyles.globalDmgMults) {
    dmgMult *= 1 + gm.pct / 100;
  }
  for (const tb of arkStyles.typedBonuses) {
    if (tb.types.some((t) => skillMatchesType(skill, t, className))) {
      if (tb.kind === 'dmg') dmgMult *= 1 + tb.pct / 100;
      else if (tb.kind === 'crit') receipt.critRatePct += tb.pct;
      else if (tb.kind === 'critDmg') receipt.critDmgPct += tb.pct;
    }
  }
  const sNameNorm = String(skill.Name || '').replace(/\s+/g, '');
  for (const nb of arkStyles.namedBonuses) {
    if (sNameNorm.includes(String(nb.skillPattern || '').replace(/\s+/g, ''))) {
      if (nb.kind === 'dmg') dmgMult *= 1 + nb.pct / 100;
      else if (nb.kind === 'crit') receipt.critRatePct += nb.pct;
      else if (nb.kind === 'critDmg') receipt.critDmgPct += nb.pct;
    }
  }

  for (const ef of d.arkGrid?.Effects || []) collectFromText(ef.Tooltip || '');
  const arkGridSlots = parseArkGridActive(d.arkGrid, skills.map((s) => s.Name));
  receipt.atkFlat += arkGridSlots.atkFlat;
  receipt.atkPct += arkGridSlots.atkPct;
  receipt.bossDmgPct += arkGridSlots.bossDmgPct;
  if (arkGridSlots.dmgIncPct > 0) dmgMult *= 1 + arkGridSlots.dmgIncPct / 100;
  const arkGridSkill = applyArkGridToSkill(arkGridSlots, skill, className);
  dmgMult *= arkGridSkill.mult;
  receipt.critDmgPct += arkGridSkill.critDmgAdd;
  const critHitDmgMult = 1 + (arkGridSlots.critHitDmgIncPct + arkGridSkill.critHitDmgAdd) / 100;
  for (const s of skills) {
    for (const gem of [s.DamageGem, s.HasteGem]) {
      if (!gem?.Tooltip) continue;
      try {
        const tip = JSON.parse(gem.Tooltip);
        const shared = tip.Element_008?.value?.Element_001;
        if (shared) collectFromText(shared);
      } catch {}
    }
  }

  // 트라이포드 & 피해 보석 (추가타 트포: "기본 피해량의 X% 에 해당하는 추가 피해" 포함)
  let tpDmg = 0;
  let tpExtraHitMult = 1;
  let tpCrit = 0;
  let tpCritDmg = 0;
  for (const t of skill.Tripods || []) {
    if (!t.IsSelected || !t.Tooltip) continue;
    const clean = String(t.Tooltip).replace(/<[^>]+>/g, ' ');
    for (const m of clean.matchAll(/피해[가량]*\s*([\d,.]+)%\s*증가/g)) tpDmg += parseFloat(m[1]);
    for (const m of clean.matchAll(/기본\s*피해량의\s*([\d,.]+)%\s*(?:에\s*해당하는\s*)?추가\s*피해/g)) {
      tpExtraHitMult *= 1 + parseFloat(m[1]) / 100;
    }
    for (const m of clean.matchAll(/치명타\s*적중률[이가]?\s*([\d,.]+)%\s*증가/g)) tpCrit += parseFloat(m[1]);
    for (const m of clean.matchAll(/치명타\s*피해[가량이]*\s*([\d,.]+)%\s*증가/g)) tpCritDmg += parseFloat(m[1]);
  }

  let gemDmg = 0;
  if (skill.DamageGem?.Tooltip) {
    try {
      const tip = JSON.parse(skill.DamageGem.Tooltip);
      const eff = String(tip.Element_006?.value?.Element_001 || '').replace(/<[^>]+>/g, ' ');
      const m = eff.match(/피해량\s*([\d,.]+)%/);
      if (m) gemDmg = parseFloat(m[1]);
    } catch {}
  }

  const pureAtk = profileAtk > 0 ? profileAtk : 50000;
  const rawTooltipDmg = parseSkillTotalBaseDmg(skill);
  const effectiveBaseDmg = rawTooltipDmg > 0 ? rawTooltipDmg : pureAtk * 6.5;

  const sup = SUPPORT_PRESETS[supportKey] || SUPPORT_PRESETS.mid;
  const baseAtk = pureAtk * (1 + receipt.baseAtkPct / 100) + receipt.baseAtkFlat;
  const finalAtk = (baseAtk + receipt.atkFlat) * (1 + (receipt.atkPct + sup.atkBuff) / 100);
  const scaledByAtk = effectiveBaseDmg * (finalAtk / Math.max(pureAtk, 1));

  const nonCritDmg =
    scaledByAtk *
    (1 + tpDmg / 100) *
    tpExtraHitMult *
    (1 + gemDmg / 100) *
    (1 + receipt.addDmgPct / 100) *
    (1 + receipt.evoDmgPct / 100) *
    dmgMult *
    (1 + receipt.allDmgPct / 100) *
    (1 + receipt.bossDmgPct / 100) *
    (1 + receipt.skillPowerPct / 100) *
    (1 + receipt.skillDmgPct / 100) *
    (1 + sup.stigma / 100) *
    (1 + sup.allyDmg / 100);

  const totalCritDmgPct = receipt.critDmgPct + tpCritDmg;
  const critMult = 2 + totalCritDmgPct / 100;
  const critDmg = nonCritDmg * critMult * critHitDmgMult;
  const multiCritDmg = critDmg * 1.5;

  const totalCritRate = receipt.critRatePct + receipt.critResReducePct + tpCrit;
  const multiCritRate = Math.max(0, totalCritRate - 100);

  return {
    skillName: skill.Name,
    skillLevel: skill.Level,
    support: sup,
    rawTooltipDmg: effectiveBaseDmg,
    baseDmgMissing: rawTooltipDmg <= 0,
    nonCritDmg,
    critDmg,
    multiCritDmg,
    critRate: Math.min(100, totalCritRate),
    multiCritRate,
    critDmgPct: totalCritDmgPct,
    dmgMult,
    finalAtk,
    atkType: atkMeta.atkType,
    appliedEngravings,
    arkGridApplied: arkGridSkill.labels,
    arkNotes: arkStyles.notes,
  };
}
