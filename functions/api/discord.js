import { calculateSkillDamage, fmtKorDmg } from '../../lib/damage_calc.js';
import { listPartiesByWeek, requireDb, syncPartyClearToTodos } from '../../lib/store.js';
import { getLostArkWeekKey } from '../../lib/week.js';
import { onRequestPost as guideSearchPost } from './guide-search.js';

const LOSTARK_API_BASE = 'https://developer-lostark.game.onstove.com';

async function fetchArmoryForCalc(characterName, apiKey) {
  const enc = encodeURIComponent(characterName);
  const parts = [
    ['profiles', 'profiles'],
    ['equipment', 'equipment'],
    ['engravings', 'engravings'],
    ['arkPassive', 'arkpassive'],
    ['arkGrid', 'arkgrid'],
    ['combatSkills', 'combat-skills'],
  ];
  const entries = await Promise.all(
    parts.map(async ([key, path]) => {
      try {
        const res = await fetch(`${LOSTARK_API_BASE}/armories/characters/${enc}/${path}`, {
          headers: { accept: 'application/json', authorization: `bearer ${apiKey}` },
        });
        if (!res.ok) return [key, null];
        const text = await res.text();
        if (!text || text.trim() === 'null' || text.trim().startsWith('<')) return [key, null];
        return [key, JSON.parse(text)];
      } catch {
        return [key, null];
      }
    })
  );
  return Object.fromEntries(entries);
}

function hexToBytes(hex) {
  const clean = String(hex || '').trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function verifyDiscordSignature(request, rawBody, publicKeyHex) {
  const signatureHex = request.headers.get('x-signature-ed25519');
  const timestamp = request.headers.get('x-signature-timestamp');
  if (!signatureHex || !timestamp || !publicKeyHex) return false;

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      hexToBytes(publicKeyHex),
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    const data = new TextEncoder().encode(timestamp + rawBody);
    return await crypto.subtle.verify('Ed25519', key, hexToBytes(signatureHex), data);
  } catch {
    return false;
  }
}

const SITE_URL = 'https://laorskt.pages.dev';

// 원정대 이름 정렬: 영문(a->z) 먼저, 한글(ㄱ->ㅎ) 나중
function compareRosterName(a, b) {
  const nameA = String(a || '').trim();
  const nameB = String(b || '').trim();
  const isEnA = /^[A-Za-z0-9]/.test(nameA);
  const isEnB = /^[A-Za-z0-9]/.test(nameB);
  if (isEnA !== isEnB) return isEnA ? -1 : 1;
  if (isEnA && isEnB) {
    return nameA.localeCompare(nameB, 'en', { sensitivity: 'base' });
  }
  return nameA.localeCompare(nameB, 'ko');
}

// 한글(전각)=2, 영문/숫자(반각)=1 기준 표시 폭 계산 및 정렬 패딩
function displayWidth(str) {
  let w = 0;
  for (const ch of String(str || '')) {
    const code = ch.codePointAt(0);
    w += code > 0x7f ? 2 : 1;
  }
  return w;
}

function padDisplay(str, targetWidth) {
  const s = String(str || '');
  const pad = Math.max(0, targetWidth - displayWidth(s));
  return s + ' '.repeat(pad);
}

function getDiffMeta(difficulty) {
  if (difficulty === '나이트메어') return { color: 0xe04f7b, emoji: '🔥' };
  if (difficulty === '마스터') return { color: 0x9b6dff, emoji: '💜' };
  if (difficulty === '하드') return { color: 0xf0c26b, emoji: '⚔️' };
  return { color: 0x6aa6ff, emoji: '🎯' };
}

function formatAlignedTeam(slots) {
  if (!slots.length) return '```\n(빈 파티)\n```';
  const rows = slots.map((s) => ({
    roleIcon: s.role === '서포터' ? '🛡' : '⚔',
    nick: String(s.member_nickname || '-'),
    cls: String(s.character_class_name || '-'),
    char: String(s.character_name || '-'),
  }));
  const nickW = Math.max(...rows.map((r) => displayWidth(r.nick)), 2);
  const clsW = Math.max(...rows.map((r) => displayWidth(r.cls)), 2);
  const lines = rows.map(
    (r) => `${r.roleIcon} ${padDisplay(r.nick, nickW)} / ${padDisplay(r.cls, clsW)} / ${r.char}`
  );
  return '```\n' + lines.join('\n') + '\n```';
}

function buildPartyMessage(parties, weekKey, bannerText = '') {
  const total = parties.length;
  const clearedCount = parties.filter((p) => p.is_cleared).length;
  const nextParty = parties.find((p) => !p.is_cleared);
  const siteLinkField = {
    name: '\u200b',
    value: `🔗 [간식창고 웹사이트 바로가기](${SITE_URL})`,
    inline: false,
  };

  if (!total) {
    return {
      content: bannerText || undefined,
      embeds: [
        {
          title: '📭 이번주 등록된 레이드 파티가 없습니다',
          description: '웹사이트에서 파티를 생성해 주세요.',
          color: 0x64748b,
          fields: [siteLinkField],
          footer: { text: `간식창고 · ${weekKey} 주차` },
        },
      ],
      components: [],
    };
  }

  if (!nextParty) {
    return {
      content: bannerText || undefined,
      embeds: [
        {
          title: '🏆 이번주 모든 레이드 파티 클리어 완료!',
          description: `진행률: **${clearedCount} / ${total}**\n모두 수고하셨습니다!`,
          color: 0x4cd495,
          fields: [siteLinkField],
          footer: { text: `간식창고 · ${weekKey} 주차` },
        },
      ],
      components: [],
    };
  }

  const diffMeta = getDiffMeta(nextParty.difficulty);
  const teamCount = Math.max(1, Math.ceil((nextParty.max_size || 8) / 4));
  const fields = [];
  for (let t = 1; t <= teamCount; t++) {
    const tSlots = (nextParty.slots || [])
      .filter((s) => Number(s.team_no || 1) === t)
      .sort((a, b) => compareRosterName(a.member_nickname || a.character_name, b.member_nickname || b.character_name));
    fields.push({
      name: `${t}파티`,
      value: formatAlignedTeam(tSlots),
      inline: false,
    });
  }
  fields.push(siteLinkField);

  const descParts = [`진행률: **${clearedCount} / ${total}** (${clearedCount + 1}번째)`];
  if (nextParty.scheduled_at) descParts.push(`📅 **${nextParty.scheduled_at}**`);
  if (nextParty.note) descParts.push(`📝 ${nextParty.note}`);

  return {
    content: bannerText || undefined,
    embeds: [
      {
        title: `${diffMeta.emoji} [${nextParty.difficulty}] ${nextParty.raid_name} · ${nextParty.title}`,
        description: descParts.join('  ·  '),
        color: diffMeta.color,
        fields,
        footer: { text: `간식창고 · ${weekKey} 주차` },
      },
    ],
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 3,
            label: '✅ 클리어 → 다음 파티',
            custom_id: `pnext:${nextParty.id}`,
          },
        ],
      },
    ],
  };
}

export async function onRequestPost({ request, env, waitUntil }) {
  const publicKey = env.DISCORD_PUBLIC_KEY;
  if (!publicKey) {
    return Response.json({ error: 'DISCORD_PUBLIC_KEY가 설정되지 않았습니다.' }, { status: 500 });
  }

  const rawBody = await request.text();
  const valid = await verifyDiscordSignature(request, rawBody, publicKey);
  if (!valid) {
    return new Response('Invalid request signature', { status: 401 });
  }

  const interaction = JSON.parse(rawBody);

  // PING (Discord Endpoint 검증용)
  if (interaction.type === 1) {
    return Response.json({ type: 1 });
  }

  const db = requireDb(env);
  if (!db) {
    return Response.json({
      type: 4,
      data: { content: 'DB가 연결되지 않았습니다.' },
    });
  }

  const weekKey = getLostArkWeekKey();

  // 슬래시 명령어 (/pstart, /pnext) — 동료레이드(max_size === 1)는 디코봇 리스트에서 제외
  if (interaction.type === 2) {
    const cmd = interaction.data?.name;

    if (cmd === 'pstart') {
      const parties = (await listPartiesByWeek(db, weekKey)).filter((p) => Number(p.max_size) !== 1);
      return Response.json({
        type: 4,
        data: buildPartyMessage(parties, weekKey),
      });
    }

    if (cmd === 'pnext') {
      const before = (await listPartiesByWeek(db, weekKey)).filter((p) => Number(p.max_size) !== 1);
      const current = before.find((p) => !p.is_cleared);
      if (!current) {
        return Response.json({
          type: 4,
          data: buildPartyMessage(before, weekKey, '이미 이번주 모든 파티가 클리어 상태입니다!'),
        });
      }
      await db.prepare('UPDATE parties SET is_cleared = 1 WHERE id = ?').bind(current.id).run();
      await syncPartyClearToTodos(db, current.id, true);
      const after = (await listPartiesByWeek(db, weekKey)).filter((p) => Number(p.max_size) !== 1);
      return Response.json({
        type: 4,
        data: buildPartyMessage(
          after,
          weekKey,
          `✅ **[${current.difficulty}] ${current.raid_name} · ${current.title}** 클리어 처리 완료!`
        ),
      });
    }

    if (cmd === 'p-damage') {
      if (!env.LOSTARK_API_KEY) {
        return Response.json({ type: 4, data: { content: '서버에 LOSTARK_API_KEY가 설정되지 않았습니다.' } });
      }
      const opts = Object.fromEntries((interaction.data?.options || []).map((o) => [o.name, o.value]));
      const characterName = String(opts.character || '').trim();
      const skillQuery = String(opts.skill || '').trim();
      const supRaw = String(opts.support || 'mid').trim();
      const supMap = { 없: 'none', none: 'none', 하: 'low', low: 'low', 중: 'mid', mid: 'mid', 상: 'high', high: 'high' };
      const supKey = supMap[supRaw] || 'mid';

      const armory = await fetchArmoryForCalc(characterName, env.LOSTARK_API_KEY);
      if (!armory.combatSkills?.length) {
        return Response.json({
          type: 4,
          data: {
            content: `❌ **${characterName}** 캐릭터의 전투정보실을 불러오지 못했습니다.`,
            embeds: [{ description: `🔗 [간식창고 웹사이트 바로가기](${SITE_URL})`, color: 0xf27474 }],
          },
        });
      }

      const calc = calculateSkillDamage(armory, skillQuery, supKey);
      if (calc.error) {
        return Response.json({ type: 4, data: { content: `❌ ${calc.error}` } });
      }

      const critLine = calc.multiCritRate > 0
        ? `${calc.critRate.toFixed(1)}% (다중 ${calc.multiCritRate.toFixed(1)}%)`
        : `${calc.critRate.toFixed(1)}%`;
      const table = [
        '```',
        `치명타 적중률 : ${critLine}`,
        `노치명 딜     : ${fmtKorDmg(calc.nonCritDmg)}`,
        `치명 딜       : ${fmtKorDmg(calc.critDmg)}`,
        `치치명 딜     : ${fmtKorDmg(calc.multiCritDmg)}`,
        '```',
      ].join('\n');

      return Response.json({
        type: 4,
        data: {
          embeds: [
            {
              title: `💥 ${characterName} · ${calc.skillName} (Lv.${calc.skillLevel})`,
              description: `서포터: **${calc.support.label}**  ·  치피 **+${calc.critDmgPct.toFixed(1)}%**`,
              color: 0xff8c42,
              fields: [
                { name: '예상 데미지 (풀스택 · 웹 기준)', value: table, inline: false },
                { name: '\u200b', value: `🔗 [간식창고 웹사이트 바로가기](${SITE_URL})`, inline: false },
              ],
              footer: { text: `간식창고 · ${weekKey} 주차` },
            },
          ],
        },
      });
    }

    // /p-upload (스크린샷/이미지 업로드 -> R2 + D1 공대앨범)
    if (cmd === 'p-upload' || cmd === 'upload') {
      if (!env?.ALBUM_BUCKET) {
        return Response.json({
          type: 4,
          data: {
            content: '⚠️ 서버에 Cloudflare R2 버킷(`ALBUM_BUCKET`)이 아직 연결되지 않았습니다. 관리자에게 R2 연결을 요청하세요.',
          },
        });
      }

      const opts = interaction.data?.options || [];
      const optMap = Object.fromEntries(opts.map((o) => [o.name, o.value]));
      const attachOpt = opts.find((o) => o.type === 11) || opts.find((o) => o.name === 'image');
      const attId = attachOpt?.value;
      const att = attId ? interaction.data?.resolved?.attachments?.[attId] : null;
      if (!att?.url) {
        return Response.json({
          type: 4,
          data: { content: '❌ 이미지 파일이 첨부되지 않았습니다. `/p-upload` 명령어에 스크린샷을 첨부해 주세요.' },
        });
      }

      const contentType = String(att.content_type || 'image/png').toLowerCase();
      const filename = String(att.filename || 'discord-photo.png').trim();
      if (!contentType.startsWith('image/') && !/\.(png|jpe?g|webp|gif)$/i.test(filename)) {
        return Response.json({
          type: 4,
          data: { content: '❌ 이미지 파일(png, jpg, webp, gif)만 업로드할 수 있습니다.' },
        });
      }
      if (Number(att.size || 0) > 15 * 1024 * 1024) {
        return Response.json({
          type: 4,
          data: { content: '❌ 이미지 크기는 15MB 이하만 업로드할 수 있습니다.' },
        });
      }

      const uploaderName =
        interaction.member?.nick ||
        interaction.member?.user?.global_name ||
        interaction.member?.user?.username ||
        interaction.user?.global_name ||
        interaction.user?.username ||
        '디코유저';
      const caption = String(optMap.caption || optMap.memo || '').trim().slice(0, 120);

      try {
        const imgRes = await fetch(att.url);
        if (!imgRes.ok) {
          return Response.json({ type: 4, data: { content: '❌ 디스코드에서 이미지를 내려받지 못했습니다.' } });
        }
        const bytes = await imgRes.arrayBuffer();
        const extMatch = filename.match(/\.(png|jpe?g|webp|gif)$/i);
        const ext = extMatch ? extMatch[1].toLowerCase() : 'png';
        const r2Key = `album/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const finalCt = contentType.startsWith('image/') ? contentType : `image/${ext === 'jpg' ? 'jpeg' : ext}`;

        await env.ALBUM_BUCKET.put(r2Key, bytes, { httpMetadata: { contentType: finalCt } });

        const inserted = await db
          .prepare(
            'INSERT INTO album_photos (r2_key, content_type, filename, caption, uploader_name, source) VALUES (?, ?, ?, ?, ?, ?) RETURNING id'
          )
          .bind(r2Key, finalCt, filename, caption, uploaderName, 'discord')
          .first();

        const photoUrl = `${SITE_URL}/api/album/file/${inserted.id}`;
        return Response.json({
          type: 4,
          data: {
            embeds: [
              {
                title: '📸 공대앨범에 사진이 등록되었습니다!',
                description: [
                  `업로더: **${uploaderName}**`,
                  caption ? `메모: ${caption}` : '',
                  `\n🔗 [공대앨범 바로가기](${SITE_URL}/album)`,
                ]
                  .filter(Boolean)
                  .join('\n'),
                color: 0xf0c26b,
                thumbnail: { url: photoUrl },
                footer: { text: '간식창고 · 공대앨범' },
              },
            ],
          },
        });
      } catch (err) {
        return Response.json({
          type: 4,
          data: { content: `❌ 업로드 오류: ${err.message}` },
        });
      }
    }

    // /p-release (간식창고 기능 위주 릴리즈 노트)
    if (cmd === 'p-release' || cmd === 'release') {
      return Response.json({
        type: 4,
        data: {
          embeds: [
            {
              title: '🍪 간식창고 업데이트 릴리즈 노트',
              description: `우리 공대 전용 올인원 로스트아크 웹 허브 · [웹사이트 바로가기](${SITE_URL})`,
              color: 0xf0c26b,
              fields: [
                {
                  name: '1️⃣ 내 정보 & 원정대 관리',
                  value: [
                    '• **원정대 공유 띠 + 원형 캐러셀**로 빠른 캐릭터 전환',
                    '• **부계정 검색·통합 관리**: 본계정과 한 원정대로 자동 병합 (`sub_account_id`로 해제 시 DB 즉시 정리)',
                    '• **캐릭터 숨김/복구**: 캐러셀·오늘 할일·레이드·캐릭현황·자동파티 일괄 반영',
                    '• **DPS 계산기**: 아크패시브/그리드·보석·각인·스킬 분화 반영 + 스킬 아이콘 UI',
                  ].join('\n'),
                  inline: false,
                },
                {
                  name: '2️⃣ 오늘 할일 (/todo)',
                  value: [
                    '• 2부 신들의 전쟁 기준 **일간 / 주간 / 캐릭별** 색상 구분 보드',
                    '• **정사각형 썸네일 + 좌상단 체크박스** (의뢰 · 가프 · 벨가르딘 · 세르카 · 지평의성당)',
                    '• **모험섬 보상** 일간(06:00 KST) 자동 초기화 및 `?` 가이드 툴팁',
                    '• **레이드 파티 양방향 연동**: 웹·디코 파티 완료 시 자동 체크, 체크 해제 즉시 파티 후보 반영',
                  ].join('\n'),
                  inline: false,
                },
                {
                  name: '3️⃣ 레이드 & 파티 매칭',
                  value: [
                    '• **주 3회 입장 / 2회 골드 제한** 반영 (상위 골드 레이드 남음 경고 · 3번째 비골드 표시)',
                    '• **2중 중복 체크**: 예정 레이드 편성 + 오늘 할일 완료 캐릭터 자동 제외 + 제외 사유 배너',
                    '• **AI 파티 자동 생성**(관리자): 라이브 전투력/역할 비율 반영 + 로그 제공',
                    '• 만들어진 공대 슬롯 클릭 시 즉시 캐릭터 교체, 매주 수요일 자동 초기화',
                  ].join('\n'),
                  inline: false,
                },
                {
                  name: '4️⃣ 놀이터 (공대앨범 · AI 공략 · 유튜브)',
                  value: [
                    '• **공대앨범**(`/album`): `/p-upload` 또는 웹 `+` 카드 업로드, **폴라로이드 모달**(85vw·겹침 레이어·자연스러운 넘김·바람 애니메이션·독립 손글씨·다운로드·관리자/본인 삭제)',
                    '• **AI 공략 검색**(`/guide-search`): 유튜브 자막·인벤 본문 기반 실제 사이클/스킬트리/기믹 정리 + 구글형 최근 검색',
                    '• **공략 유튜브**(`/guides`): 최근 **7일 이내 + 조회수 5,000+** 자동 수집',
                  ].join('\n'),
                  inline: false,
                },
                {
                  name: '5️⃣ 디스코드 봇 & 관리자 / 편의 기능',
                  value: [
                    '• `/pstart` · `/pnext` · `/p-damage` · `/p-guide`(AI 요약) · `/p-upload`(앨범) · `/p-release` · `/p-help`',
                    '• **Dark / Light 테마 전환**, 무제한 자동로그인, 디스코드 링크 미리보기 지원',
                    '• **관리자 전용**: 사용량 통계(`/admin-usage`, **Gemini AI 실측 토큰**·90% 경고 메일) · 회원 관리(`/admin-users`)',
                  ].join('\n'),
                  inline: false,
                },
              ],
              footer: { text: `간식창고 · ${SITE_URL}` },
            },
          ],
        },
      });
    }

    // /p-guide (AI 공략 검색 -> 요약 답변만 반환, 3초 타임아웃 방지를 위해 Deferred 응답 사용)
    if (cmd === 'p-guide' || cmd === 'guide') {
      const opts = interaction.data?.options || [];
      const optMap = Object.fromEntries(opts.map((o) => [o.name, o.value]));
      const query = String(optMap.query || optMap.q || '').trim();
      if (!query) {
        return Response.json({
          type: 4,
          data: { content: '❌ 검색할 공략 질문을 입력해 주세요. 예: `/p-guide query:세르카 마스터 공략`' },
        });
      }

      const appId = interaction.application_id;
      const token = interaction.token;
      const webhookUrl = `https://discord.com/api/v10/webhooks/${appId}/${token}/messages/@original`;

      const job = (async () => {
        try {
          const fakeReq = new Request('https://laorskt.pages.dev/api/guide-search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query }),
          });
          const res = await guideSearchPost({ env, request: fakeReq });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data?.aiSummary) {
            await fetch(webhookUrl, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                content: `❌ 공략 검색 실패: ${data?.error || '잠시 후 다시 시도해 주세요.'}`,
              }),
            });
            return;
          }

          const ai = data.aiSummary;
          const trim = (s, max) => {
            const t = String(s || '').trim();
            return t.length > max ? `${t.slice(0, max - 1)}…` : t;
          };

          const fields = [];
          if (Array.isArray(ai.highlights) && ai.highlights[0]?.content) {
            fields.push({
              name: trim(ai.highlights[0].title || '핵심 정리', 250),
              value: '```\n' + trim(ai.highlights[0].content, 980) + '\n```',
              inline: false,
            });
          } else if (Array.isArray(ai.steps) && ai.steps.length) {
            const bullets = ai.steps
              .slice(0, 4)
              .map((st) => `• **${trim(st.title, 40)}**: ${trim(st.detail, 180)}`)
              .join('\n');
            if (bullets) {
              fields.push({ name: '핵심 포인트', value: trim(bullets, 1000), inline: false });
            }
          }
          if (Array.isArray(ai.tips) && ai.tips.length) {
            fields.push({
              name: '실전 팁',
              value: trim(ai.tips.slice(0, 3).map((t) => `• ${t}`).join('\n'), 1000),
              inline: false,
            });
          }
          fields.push({
            name: '\u200b',
            value: `🔗 [웹에서 영상·인벤 원문 포함 자세히 보기](${SITE_URL}/guide-search)`,
            inline: false,
          });

          await fetch(webhookUrl, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              embeds: [
                {
                  title: `✨ ${trim(ai.headline || `${data.keyword} 공략 요약`, 240)}`,
                  description: trim(ai.overview || '', 1200),
                  color: 0x6aa6ff,
                  fields,
                  footer: {
                    text: `질문: ${trim(query, 80)}${data.model ? ` · ${data.model}` : ''}`,
                  },
                },
              ],
            }),
          });
        } catch (err) {
          await fetch(webhookUrl, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: `❌ AI 공략 검색 오류: ${err.message}` }),
          });
        }
      })();

      if (typeof waitUntil === 'function') {
        waitUntil(job);
      } else {
        await job;
      }

      // 3초 타임아웃 방지를 위한 즉시 Deferred 응답 ("봇이 생각 중...")
      return Response.json({ type: 5 });
    }

    // /p-help (디스코드 봇 명령어 전체 안내)
    if (cmd === 'p-help' || cmd === 'help') {
      return Response.json({
        type: 4,
        data: {
          embeds: [
            {
              title: '📖 간식창고 디스코드 봇 명령어 안내',
              description: `로스트아크 공대 관리 봇입니다. 아래 명령어를 입력해 바로 사용할 수 있습니다.`,
              color: 0xf0c26b,
              fields: [
                {
                  name: '⚔️ 레이드 파티 관리',
                  value: [
                    '`/pstart` — 이번주 레이드 파티 목록 조회 (동료 레이드 제외)',
                    '`/pnext` — 클리어 버튼으로 다음 파티 진행 · 클리어 처리',
                  ].join('\n'),
                  inline: false,
                },
                {
                  name: '💥 딜 계산기',
                  value: '`/p-damage` — 캐릭터 · 스킬 · 서폿 상태(없/하/중/상) 입력 시 예상 데미지 조회',
                  inline: false,
                },
                {
                  name: '✨ AI 공략 검색',
                  value: '`/p-guide query:<질문>` — 유튜브 자막·인벤 본문 기반 AI 공략 요약 답변 즉시 확인',
                  inline: false,
                },
                {
                  name: '📸 공대앨범',
                  value: '`/p-upload image:<첨부> [caption:<메모>]` — 스크린샷 복붙/첨부로 공대앨범에 바로 업로드',
                  inline: false,
                },
                {
                  name: '📢 기타',
                  value: [
                    '`/p-release` — 간식창고 기능 릴리즈 노트 보기',
                    '`/p-help` — 지금 보시는 명령어 안내 보기',
                  ].join('\n'),
                  inline: false,
                },
                {
                  name: '\u200b',
                  value: `🔗 [간식창고 웹사이트](${SITE_URL}) · [공대앨범](${SITE_URL}/album) · [AI 공략 검색](${SITE_URL}/guide-search)`,
                  inline: false,
                },
              ],
              footer: { text: `간식창고 · ${weekKey} 주차` },
            },
          ],
        },
      });
    }

    return Response.json({
      type: 4,
      data: { content: `알 수 없는 명령어입니다: /${cmd}` },
    });
  }

  // 버튼 클릭 (pnext:<partyId>)
  if (interaction.type === 3) {
    const customId = interaction.data?.custom_id || '';
    if (customId.startsWith('pnext:')) {
      const partyId = Number(customId.slice('pnext:'.length));
      const before = (await listPartiesByWeek(db, weekKey)).filter((p) => Number(p.max_size) !== 1);
      const target = before.find((p) => p.id === partyId) || before.find((p) => !p.is_cleared);

      let banner = '';
      if (target && !target.is_cleared) {
        await db.prepare('UPDATE parties SET is_cleared = 1 WHERE id = ?').bind(target.id).run();
        await syncPartyClearToTodos(db, target.id, true);
        banner = `✅ **[${target.difficulty}] ${target.raid_name} · ${target.title}** 클리어 처리 완료!`;
      }
      const after = (await listPartiesByWeek(db, weekKey)).filter((p) => Number(p.max_size) !== 1);
      return Response.json({
        type: 7,
        data: buildPartyMessage(after, weekKey, banner),
      });
    }
  }

  return Response.json({ type: 4, data: { content: '지원하지 않는 요청입니다.' } });
}
