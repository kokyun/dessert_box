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

export function calculateSkillDamage(armory, skillQuery, supportKey = 'mid') {
  const d = armory || {};
  const skills = Array.isArray(d.combatSkills) ? d.combatSkills : [];
  const q = String(skillQuery || '').trim().toLowerCase().replace(/\s+/g, '');

  const skill =
    skills.find((s) => String(s.Name || '').toLowerCase().replace(/\s+/g, '') === q) ||
    skills.find((s) => String(s.Name || '').toLowerCase().replace(/\s+/g, '').includes(q)) ||
    skills.find((s) => s.DamageGem) ||
    skills[0];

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
    dmgIncPct: 0,
    bossDmgPct: 0,
    allDmgPct: 0,
    skillDmgPct: 0,
    skillPowerPct: 0,
    critRatePct: 0,
    critDmgPct: 0,
    critResReducePct: 0,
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
    addMatch(clean, /(?<!기본\s)공격력\s*\+?([\d,.]+)%/g, 'atkPct');
    addMatch(clean, /(?<!기본\s)공격력\s*\+([\d,]+)(?!\s*%)/g, 'atkFlat');
    addMatch(clean, /추가\s*피해\s*\+?([\d,.]+)%/g, 'addDmgPct');
    addMatch(clean, /진화형\s*피해\s*\+?([\d,.]+)%/g, 'evoDmgPct');
    addMatch(clean, /적에게\s*주는\s*피해[가량이]*\s*\+?([\d,.]+)%/g, 'dmgIncPct');
    addMatch(clean, /모든\s*피해량[이]?\s*\+?([\d,.]+)%/g, 'allDmgPct');
    addMatch(clean, /보스(?:.*?)피해[가량이]*\s*\+?([\d,.]+)%/g, 'bossDmgPct');
    addMatch(clean, /스킬\s*피해[가량이]*\s*\+?([\d,.]+)%/g, 'skillDmgPct');
    addMatch(clean, /스킬\s*위력[이]?\s*\+?([\d,.]+)%/g, 'skillPowerPct');
    addMatch(clean, /치명타\s*적중률[이가]?\s*(?:추가로\s*)?\+?([\d,.]+)%/g, 'critRatePct');
    // 예리한 둔기("치명타 피해량이 48.00% 증가")까지 정확히 매칭!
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

  for (const ef of d.engravings?.Effects || []) {
    const desc = String(ef.Description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    if (/아드레날린/.test(ef.Name)) {
      const perM = desc.match(/공격력이\s*([\d,.]+)%/);
      const maxM = desc.match(/최대\s*(\d+)\s*중첩/);
      const critM = desc.match(/치명타\s*적중률이\s*추가로\s*([\d,.]+)%/);
      if (perM && maxM) receipt.atkPct += parseFloat(perM[1]) * parseInt(maxM[1], 10);
      if (critM) receipt.critRatePct += parseFloat(critM[1]);
    } else if (/예리한\s*둔기/.test(ef.Name)) {
      const cdM = desc.match(/치명타\s*피해[가량이]*\s*([\d,.]+)%/);
      if (cdM) receipt.critDmgPct += parseFloat(cdM[1]);
    } else {
      collectFromText(ef.Description || '');
    }
  }

  let arkRose20StackBonus = 0;
  for (const sty of d.arkPassive?.Styles || []) {
    if (!sty.IsLearned) continue;
    try {
      const tip = JSON.parse(sty.Tooltip || '{}');
      const clean = String(tip.Element_002?.value || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (/일발필중/.test(sty.Name)) {
        const m = clean.match(/최대\s*([\d,.]+)%\s*증가/);
        if (m) arkRose20StackBonus = parseFloat(m[1]);
        continue;
      }
      for (const m of clean.matchAll(/적에게\s*주는\s*피해가?\s*([\d,.]+)%\s*증가/g)) receipt.dmgIncPct += parseFloat(m[1]);
      for (const m of clean.matchAll(/치명타\s*적중률이?\s*([\d,.]+)%\s*증가/g)) receipt.critRatePct += parseFloat(m[1]);
      for (const m of clean.matchAll(/치명타\s*피해가?\s*([\d,.]+)%\s*증가/g)) receipt.critDmgPct += parseFloat(m[1]);
      for (const m of clean.matchAll(/라이플\s*스킬의\s*피해량이?\s*([\d,.]+)%\s*증가/g)) receipt.skillDmgPct += parseFloat(m[1]);
    } catch {}
  }

  for (const ef of d.arkGrid?.Effects || []) collectFromText(ef.Tooltip || '');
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

  // 트라이포드 & 피해 보석
  let tpDmg = 0;
  let tpCrit = 0;
  let tpCritDmg = 0;
  for (const t of skill.Tripods || []) {
    if (!t.IsSelected || !t.Tooltip) continue;
    const clean = String(t.Tooltip).replace(/<[^>]+>/g, ' ');
    for (const m of clean.matchAll(/피해[가량]*\s*([\d,.]+)%\s*증가/g)) tpDmg += parseFloat(m[1]);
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

  const baseSkillClean = String(skill.Tooltip || '').replace(/<[^>]+>/g, ' ').replace(/,/g, '');
  const baseSkillMatch = baseSkillClean.match(/(\d{4,})\s*의\s*피해를/);
  const pureAtk = profileAtk > 0 ? profileAtk : 50000;
  const rawTooltipDmg = baseSkillMatch ? Number(baseSkillMatch[1]) : pureAtk * 6.5;

  const sup = SUPPORT_PRESETS[supportKey] || SUPPORT_PRESETS.mid;
  const baseAtk = pureAtk * (1 + receipt.baseAtkPct / 100) + receipt.baseAtkFlat;
  const finalAtk = (baseAtk + receipt.atkFlat) * (1 + (receipt.atkPct + sup.atkBuff) / 100);
  const scaledByAtk = rawTooltipDmg * (finalAtk / Math.max(pureAtk, 1));

  const roseStackMult = arkRose20StackBonus > 0 ? 1 + arkRose20StackBonus / 100 : 1;
  const nonCritDmg =
    scaledByAtk *
    (1 + tpDmg / 100) *
    (1 + gemDmg / 100) *
    (1 + receipt.addDmgPct / 100) *
    (1 + receipt.evoDmgPct / 100) *
    (1 + receipt.dmgIncPct / 100) *
    roseStackMult *
    (1 + receipt.allDmgPct / 100) *
    (1 + receipt.bossDmgPct / 100) *
    (1 + receipt.skillPowerPct / 100) *
    (1 + receipt.skillDmgPct / 100) *
    (1 + sup.stigma / 100) *
    (1 + sup.allyDmg / 100);

  const totalCritDmgPct = receipt.critDmgPct + tpCritDmg;
  const critMult = 2 + totalCritDmgPct / 100;
  const critDmg = nonCritDmg * critMult;
  const multiCritDmg = critDmg * 1.5;

  const totalCritRate = receipt.critRatePct + receipt.critResReducePct + tpCrit;
  const multiCritRate = Math.max(0, totalCritRate - 100);

  return {
    skillName: skill.Name,
    skillLevel: skill.Level,
    support: sup,
    nonCritDmg,
    critDmg,
    multiCritDmg,
    critRate: Math.min(100, totalCritRate),
    multiCritRate,
    critDmgPct: totalCritDmgPct,
    finalAtk,
  };
}
