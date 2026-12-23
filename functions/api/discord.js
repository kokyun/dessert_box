import { listPartiesByWeek, requireDb } from '../../lib/store.js';
import { getLostArkWeekKey } from '../../lib/week.js';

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

function buildPartyMessage(parties, weekKey, bannerText = '') {
  const total = parties.length;
  const clearedCount = parties.filter((p) => p.is_cleared).length;
  const nextParty = parties.find((p) => !p.is_cleared);

  if (!total) {
    return {
      content: bannerText || undefined,
      embeds: [
        {
          title: '이번주 등록된 레이드 파티가 없습니다.',
          description: '웹 페이지(https://laorskt.pages.dev)에서 먼저 파티를 만들어 주세요.',
          color: 0x93a0b8,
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
          description: `진행률: **${clearedCount} / ${total}**\n수고하셨습니다!`,
          color: 0x4cd495,
          footer: { text: `간식창고 · ${weekKey} 주차` },
        },
      ],
      components: [],
    };
  }

  const isCompanion = Number(nextParty.max_size) === 1;
  const teamCount = isCompanion ? 1 : Math.max(1, Math.ceil((nextParty.max_size || 8) / 4));
  const fields = [];
  for (let t = 1; t <= teamCount; t++) {
    const tSlots = (nextParty.slots || [])
      .filter((s) => Number(s.team_no || 1) === t)
      .sort((a, b) => compareRosterName(a.member_nickname || a.character_name, b.member_nickname || b.character_name));
    const lines = tSlots.length
      ? tSlots.map((s) => `${s.member_nickname || '-'}/${s.character_class_name || '-'}/${s.character_name}`)
      : [isCompanion ? '(미배정)' : '(빈 파티)'];
    fields.push({
      name: isCompanion ? '동료레이드 (1인)' : `${t}파티`,
      value: lines.join('\n'),
      inline: teamCount > 1,
    });
  }

  const descParts = [`진행률: **${clearedCount} / ${total}** (${clearedCount + 1}번째)`];
  if (nextParty.scheduled_at) descParts.push(`일정: **${nextParty.scheduled_at}**`);
  if (nextParty.note) descParts.push(`메모: ${nextParty.note}`);

  return {
    content: bannerText || undefined,
    embeds: [
      {
        title: `[${isCompanion ? '동료 · ' : ''}${nextParty.difficulty}] ${nextParty.raid_name} · ${nextParty.title}`,
        description: descParts.join('  |  '),
        color: 0xf0c26b,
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
            label: '클리어 → 다음 파티',
            custom_id: `pnext:${nextParty.id}`,
          },
        ],
      },
    ],
  };
}

export async function onRequestPost({ request, env }) {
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
