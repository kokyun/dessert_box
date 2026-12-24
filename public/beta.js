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
  const betaQuick = document.getElementById('beta-roster-quick');
  let betaLoadedOnce = false;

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
    betaInput.value = target;
    betaMsg.textContent = `${target} 전체 API 데이터 조회 중...`;
    betaContent.innerHTML = '';
    renderQuickChips();

    try {
      const [rRes, aRes] = await Promise.all([
        fetch(`/api/roster/${encodeURIComponent(target)}`),
        fetch(`/api/armory/${encodeURIComponent(target)}`),
      ]);
      const rJson = await rRes.json();
      const aJson = await aRes.json();
      const d = aJson.data || {};
      const meta = aJson.meta || {};
      const okParts = Object.entries(meta).filter(([, m]) => m.status === 'ok').map(([k]) => k);
      betaMsg.textContent = `원정대 ${(rJson.siblings || []).length}명 · 응답된 API 섹션 ${okParts.length}개 (${okParts.join(', ')})`;

      // 1) 프로필
      if (d.profiles) {
        const p = d.profiles;
        const card = bEl('section', 'card');
        card.appendChild(bEl('h3', 'card-title', '프로필 (2부 전체 필드)'));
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

        const kv = makeKvGrid([
          ['전투 레벨', p.CharacterLevel],
          ['원정대 레벨', p.ExpeditionLevel],
          ['명예 포인트', p.HonorPoint],
          ['칭호', p.Title],
          ['길드', p.GuildName ? `${p.GuildName}${p.GuildMemberGrade ? ` (${p.GuildMemberGrade})` : ''}` : null],
          ['영지', p.TownName ? `${p.TownName} (Lv.${p.TownLevel})` : null],
          ['스킬 포인트', p.TotalSkillPoint ? `${p.UsingSkillPoint ?? 0} / ${p.TotalSkillPoint}` : null],
          ['장식(Symbol)', p.Decorations?.Symbol],
          ['엠블럼(Emblems)', Array.isArray(p.Decorations?.Emblems) ? p.Decorations.Emblems.join(', ') : p.Decorations?.Emblems],
        ]);
        if (kv) right.appendChild(kv);
        top.appendChild(right);
        card.appendChild(top);

        if (Array.isArray(p.Stats) && p.Stats.length) {
          const row = bEl('div', 'filter-pills');
          row.style.marginTop = '12px';
          for (const st of p.Stats) {
            const chip = bEl('span', 'badge gold', `${st.Type}: ${st.Value}`);
            if (Array.isArray(st.Tooltip) && st.Tooltip.length && typeof bindTooltip === 'function') {
              bindTooltip(chip, `${st.Type} (${st.Value})`, st.Tooltip);
            }
            row.appendChild(chip);
          }
          card.appendChild(row);
        }
        if (Array.isArray(p.Tendencies) && p.Tendencies.length) {
          const row = bEl('div', 'filter-pills');
          row.style.marginTop = '8px';
          for (const t of p.Tendencies) {
            row.appendChild(bEl('span', 'badge blue', `${t.Type}: ${t.Point}/${t.MaxPoint}`));
          }
          card.appendChild(row);
        }
        betaContent.appendChild(card);
      }

      // 2) 아크 패시브 (2부 Title / Icon / Styles / Stats)
      if (d.arkPassive) {
        const ap = d.arkPassive;
        const card = bEl('section', 'card');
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

        const ACCESSORY_TYPES = new Set(['목걸이', '귀걸이', '반지', '팔찌', '어빌리티 스톤', '인장', '성물', '보주', '나침반', '부적', '문장']);
        const gearList = d.equipment.filter((x) => !ACCESSORY_TYPES.has(x.Type));
        const accList = d.equipment.filter((x) => ACCESSORY_TYPES.has(x.Type));

        const renderEquipGroup = (title, list, isAccessory) => {
          if (!list.length) return;
          const card = bEl('section', 'card');
          card.appendChild(bEl('h3', 'card-title', `${title} (${list.length}개)`));
          const grid = bEl('div', 'grid-3');
          for (const item of list) {
            const g = parseGrowth(item);
            const box = bEl('div', 'item-card beta-equip-card');
            box.style.alignItems = 'flex-start';
            const iconBox = bEl('div', `icon-box grade-${item.Grade || ''}`);
            if (item.Icon) {
              const img = document.createElement('img');
              img.src = item.Icon;
              iconBox.appendChild(img);
            }
            if (item.EnhanceLevel > 0) iconBox.appendChild(bEl('span', 'icon-badge', `+${item.EnhanceLevel}`));
            else if (item.EnchantLevel > 0) iconBox.appendChild(bEl('span', 'icon-badge', `주입${item.EnchantLevel}`));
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

        renderEquipGroup('장비 (슬롯 재련 · 연마)', gearList, false);
        renderEquipGroup('장신구 · 특수 (마력 주입 · 연마)', accList, true);
      }

      // 6) 스킬 + DamageGem / HasteGem 통합
      if (Array.isArray(d.combatSkills) && d.combatSkills.length) {
        const gems = [];
        for (const s of d.combatSkills) {
          if (s.DamageGem) gems.push({ slot: '피해', cls: 'gem-damage', skill: s.Name, gem: s.DamageGem });
          if (s.HasteGem) gems.push({ slot: '가속', cls: 'gem-haste', skill: s.Name, gem: s.HasteGem });
        }
        if (gems.length) {
          const gCard = bEl('section', 'card');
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

      // 7) 아바타
      if (Array.isArray(d.avatars) && d.avatars.length) {
        const card = bEl('section', 'card');
        card.appendChild(bEl('h3', 'card-title', `아바타 (${d.avatars.length}개)`));
        const grid = bEl('div', 'grid-3');
        for (const av of d.avatars) {
          const box = bEl('div', 'item-card');
          const iconBox = bEl('div', `icon-box grade-${av.Grade || ''}`);
          if (av.Icon) {
            const img = document.createElement('img');
            img.src = av.Icon;
            iconBox.appendChild(img);
          }
          box.appendChild(iconBox);
          const body = bEl('div', 'item-body');
          body.appendChild(bEl('div', 'item-type', `${av.Type} · ${av.IsInner ? '속옷/본체' : '외형'}${av.IsSet ? ' · 세트' : ''}`));
          body.appendChild(bEl('div', 'item-name', av.Name));
          box.appendChild(body);
          attachTip(box, av.Name, av.Tooltip);
          grid.appendChild(box);
        }
        card.appendChild(grid);
        betaContent.appendChild(card);
      }

      // 8) 수집형 포인트
      if (Array.isArray(d.collectibles) && d.collectibles.length) {
        const card = bEl('section', 'card');
        card.appendChild(bEl('h3', 'card-title', `수집형 포인트 (${d.collectibles.length}종)`));
        const grid = bEl('div', 'grid-3');
        for (const col of d.collectibles) {
          const pct = col.MaxPoint ? Math.round((col.Point / col.MaxPoint) * 1000) / 10 : 0;
          const box = bEl('div', 'item-card');
          if (col.Icon) {
            const iconBox = bEl('div', 'collectible-icon');
            const img = document.createElement('img');
            img.src = col.Icon;
            iconBox.appendChild(img);
            box.appendChild(iconBox);
          }
          const body = bEl('div', 'item-body');
          body.appendChild(bEl('div', 'item-name', col.Type));
          body.appendChild(bEl('div', 'item-sub', `${col.Point} / ${col.MaxPoint} (${pct}%)`));
          box.appendChild(body);
          grid.appendChild(box);
        }
        card.appendChild(grid);
        betaContent.appendChild(card);
      }

      // 9) 원본 응답 상태 요약
      const rawCard = bEl('section', 'card');
      rawCard.appendChild(bEl('h3', 'card-title', 'API 섹션별 상태 (베타)'));
      const sGrid = bEl('div', 'status-grid');
      for (const [k, m] of Object.entries(meta)) {
        const cell = bEl('div', 'status-cell');
        cell.appendChild(bEl('span', '', k));
        cell.appendChild(bEl('span', `badge ${m.status === 'ok' ? 'green' : m.status === 'null' ? '' : 'warn'}`, m.status));
        sGrid.appendChild(cell);
      }
      rawCard.appendChild(sGrid);
      betaContent.appendChild(rawCard);
    } catch (err) {
      betaMsg.textContent = `조회 오류: ${err.message}`;
    }
  }

  if (betaForm) {
    betaForm.addEventListener('submit', (e) => {
      e.preventDefault();
      loadBetaRoster(betaInput.value);
    });
  }

  // ==================== 레이드(베타) ====================
  const betaRaidContent = document.getElementById('beta-raid-content');
  const betaRaidMsg = document.getElementById('beta-raid-msg');
  const betaRaidRefresh = document.getElementById('beta-raid-refresh');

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
        fetch('/api/members'),
        fetch(`/api/parties?week=${encodeURIComponent(wk)}`),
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

      // 1) 콘텐츠별 입장 가능 인원 카드
      const summaryCard = bEl('section', 'card');
      summaryCard.appendChild(bEl('h3', 'card-title', '콘텐츠별 입장 가능 인원 (Lv + 전투력 컷)'));
      const sGrid = bEl('div', 'grid-3');
      for (const chk of RAID_CHECKS) {
        const okChars = poolChars.filter((c) => qualifies(c, chk));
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
      matCard.appendChild(bEl('h3', 'card-title', '캐릭터별 전투력 & 입장 가능 표'));
      const wrap = bEl('div', 'table-wrap');
      const table = bEl('table');
      const thead = document.createElement('thead');
      const hr = document.createElement('tr');
      ['별명', '캐릭터', '직업', '역할', '아이템 Lv', '전투력', '주간', '가능 최고'].forEach((h) => hr.appendChild(bEl('th', '', h)));
      thead.appendChild(hr);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      for (const c of poolChars) {
        const tr = document.createElement('tr');
        const tdNick = document.createElement('td');
        if (typeof makeRosterTag === 'function') tdNick.appendChild(makeRosterTag(c.nickname));
        else tdNick.textContent = c.nickname;
        tr.appendChild(tdNick);
        tr.appendChild(bEl('td', '', c.character_name));
        const tdCls = bEl('td');
        tdCls.appendChild(makeClassBadge(c.character_class_name, 18));
        tr.appendChild(tdCls);
        tr.appendChild(bEl('td', '', c.role === '서포터' ? '서폿' : '딜'));
        tr.appendChild(bEl('td', 'beta-ilvl-hl', c.item_avg_level));
        tr.appendChild(bEl('td', `beta-cp-hl ${c.combat_power ? '' : 'muted'}`, c.combat_power || '미수신'));
        tr.appendChild(bEl('td', '', `${runsMap.get(c.character_name) || 0}/2`));
        const best = RAID_CHECKS.find((chk) => qualifies(c, chk));
        tr.appendChild(bEl('td', '', best ? best.label : '컷 미달'));
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      wrap.appendChild(table);
      matCard.appendChild(wrap);
      betaRaidContent.appendChild(matCard);
    } catch (err) {
      betaRaidMsg.textContent = `분석 오류: ${err.message}`;
    }
  }

  if (betaRaidRefresh) {
    betaRaidRefresh.addEventListener('click', renderBetaRaid);
  }

  // 베타 네비 클릭 시 자동 로드
  document.getElementById('nav-roster-beta')?.addEventListener('click', () => {
    if (!betaLoadedOnce) {
      betaLoadedOnce = true;
      loadBetaRoster(betaInput.value || '실험용거너쥐');
    } else {
      renderQuickChips();
    }
  });
  document.getElementById('nav-raid-beta')?.addEventListener('click', renderBetaRaid);
})();
