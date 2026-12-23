import { isAdminRequest } from '../../lib/auth.js';
import { callGemini } from '../../lib/gemini.js';
import { listMembersWithCharacters, listPartiesByWeek, requireDb } from '../../lib/store.js';
import { getLostArkWeekKey, parseItemLevel } from '../../lib/week.js';

const LOSTARK_API_BASE = 'https://developer-lostark.game.onstove.com';

const RAID_RULES_TEXT = `
로스트아크 2부 파티 생성 규칙 (반드시 준수):
1. 가능한 레이드/난이도 (노말 제외, 솔플 전용):
   - 벨가르딘 (8인, 1파티 4명 + 2파티 4명): 하드(Lv.1740/전투력3400), 마스터(Lv.1765/전투력5700), 나이트메어(Lv.1790/전투력8800)
   - 세르카 (4인, 1파티 4명): 하드(Lv.1715/전투력2650), 마스터(Lv.1740/전투력4400), 나이트메어(Lv.1765/전투력6900)
   - 지평의 성당 (4인, 1파티 4명): 하드(Lv.1715/전투력2350), 마스터(Lv.1740/전투력3900)
2. 1원정대(별명)당 한 공대에 중복 캐릭터 배치 불가.
3. 1원정대당 주간 최대 서로 다른 6캐릭 제한.
4. 캐릭터당 주간 최대 2회 제한.
5. 한 캐릭터가 같은 레이드(벨가르딘/세르카/지평의 성당) 중복 입장 불가.
6. 4인 파티당 딜러 3명 + 서포터 1명(바드, 홀리나이트, 도화가, 발키리) 구성 권장.
7. 스트라이커와 워로드는 같은 파티에 함께 배치 시 우선 추천.
8. 반드시 아래 제공된 등록 캐릭터 목록에 실제 존재하는 캐릭터만 사용.
`;

function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function handlePartyChat(env, db, body) {
  const userMessage = String(body.message || '').trim();
  if (!userMessage) {
    return Response.json({ error: '요청 문장을 입력하세요.' }, { status: 400 });
  }

  const weekKey = body.weekKey || getLostArkWeekKey();
  const [members, parties] = await Promise.all([
    listMembersWithCharacters(db),
    listPartiesByWeek(db, weekKey),
  ]);

  const compactRoster = members.map((m) => ({
    nickname: m.nickname,
    chars: (m.characters || [])
      .filter((c) => parseItemLevel(c.item_avg_level) >= 1700)
      .slice(0, 12)
      .map((c) => ({
        name: c.character_name,
        cls: c.character_class_name,
        ilvl: c.item_avg_level,
        server: c.server_name,
      })),
  }));

  const compactParties = parties.map((p) => ({
    raid_name: p.raid_name,
    difficulty: p.difficulty,
    title: p.title,
    is_cleared: p.is_cleared,
    slots: (p.slots || []).map((s) => ({
      team_no: s.team_no,
      role: s.role,
      member_nickname: s.member_nickname,
      character_name: s.character_name,
    })),
  }));

  const result = await callGemini(env, {
    json: true,
    temperature: 0.2,
    system: `너는 로스트아크 5인 고정팟 '간식창고'의 AI 파티 편성 도우미다. 반드시 한국어 JSON만 반환하라.\n${RAID_RULES_TEXT}`,
    prompt: `
사용자 요청: "${userMessage}"

현재 주차: ${weekKey}
등록된 원정대/캐릭터(1700+): ${JSON.stringify(compactRoster)}
이미 생성된 이번주 파티: ${JSON.stringify(compactParties)}

아래 JSON 스키마로만 답하라:
{
  "reply": "사용자에게 보여줄 짧고 친절한 설명 (규칙 위반/인원 부족 시 명확히 안내)",
  "partiesToCreate": [
    {
      "raid_name": "벨가르딘 | 세르카 | 지평의 성당",
      "difficulty": "하드 | 마스터 | 나이트메어",
      "title": "1공대",
      "max_size": 8,
      "scheduled_at": "",
      "note": "",
      "slots": [
        {
          "team_no": 1,
          "role": "딜러 | 서포터",
          "member_nickname": "원정대 별칭",
          "character_name": "캐릭명",
          "character_class_name": "직업",
          "server_name": "서버",
          "item_avg_level": "1,770.00"
        }
      ]
    }
  ]
}
`.trim(),
  });

  return Response.json({ ok: true, model: result.model, ...result.data });
}

async function handleUpdateSummary(env, db) {
  if (!env.LOSTARK_API_KEY) {
    return Response.json({ error: 'LOSTARK_API_KEY가 설정되지 않았습니다.' }, { status: 500 });
  }

  // 1) 최신 업데이트 공지 찾기
  const noticesRes = await fetch(`${LOSTARK_API_BASE}/news/notices`, {
    headers: { accept: 'application/json', authorization: `bearer ${env.LOSTARK_API_KEY}` },
  });
  const notices = noticesRes.ok ? await noticesRes.json() : [];
  const updateNotice = (notices || []).find((n) => String(n.Title || '').includes('업데이트 내역 안내'));
  if (!updateNotice) {
    return Response.json({ error: '최신 업데이트 내역 공지를 찾지 못했습니다.' }, { status: 404 });
  }

  // 2) 공지 본문 텍스트 추출
  const htmlRes = await fetch(updateNotice.Link);
  const rawHtml = await htmlRes.text();
  const fullText = stripHtml(rawHtml);

  // 3) 우리 파티원(별명)별 상위 6개 캐릭터/직업 추출
  const members = await listMembersWithCharacters(db);
  const memberTop6 = members.map((m) => {
    const topChars = (m.characters || [])
      .sort((a, b) => parseItemLevel(b.item_avg_level) - parseItemLevel(a.item_avg_level))
      .slice(0, 6)
      .map((c) => ({
        characterName: c.character_name,
        className: c.character_class_name,
        itemLevel: c.item_avg_level,
      }));
    return { nickname: m.nickname, top6: topChars };
  });

  // 본문 길이 제한
  const truncatedText = fullText.slice(0, 32000);

  const result = await callGemini(env, {
    json: true,
    temperature: 0.2,
    system:
      '너는 로스트아크 패치 노트를 유저들이 한눈에 이해하게 초간단으로 요약해주는 분석가다. 어려운 수치 나열 대신 핵심만 쉽고 짧게 한국어 JSON으로 반환하라.',
    prompt: `
아래는 로스트아크 공식 공지 "${updateNotice.Title}" 본문이다.
우리 파티원별 상위 6개 캐릭터/직업 목록:
${JSON.stringify(memberTop6)}

반드시 파티원 별명(nickname)별로 구분해서, 각 멤버의 상위 6개 캐릭터 직업에 해당하는 업데이트(특히 밸런스, 시너지, 주력 스킬, 엔드 콘텐츠 변경)를 매우 쉽고 간단하게 게시판 형식으로 정리하라.
본문에 해당 직업 언급이 전혀 없으면 verdict를 "변동없음"으로 두고 억지로 지어내지 마라.

아래 JSON 스키마로만 답하라:
{
  "headline": "이번주 패치 한 줄 핵심 요약 (40자 이내)",
  "overallHighlights": [
    "전체 공통 핵심 변경점 1 (쉬운 말로 1줄)",
    "전체 공통 핵심 변경점 2"
  ],
  "balanceSummary": "우리 파티 기준 밸런스 총평 (2문장 이내, 매우 쉽게)",
  "memberNotices": [
    {
      "nickname": "별명",
      "summary": "이 별명 유저의 상위 6캐릭 기준 한 줄 총평",
      "characters": [
        {
          "characterName": "캐릭명",
          "className": "직업명",
          "verdict": "버프 | 너프 | 조정 | 변동없음",
          "oneLiner": "한 줄 결론 (예: 치적 시너지 소폭 하향)",
          "details": ["쉬운 요약 항목 1", "쉬운 요약 항목 2"]
        }
      ]
    }
  ]
}

[공지 본문]
${truncatedText}
`.trim(),
  });

  const summary = result.data || {};
  const saved = await db
    .prepare(
      `INSERT INTO update_posts (notice_title, notice_date, notice_url, summary_headline, summary_json)
       VALUES (?, ?, ?, ?, ?)
       RETURNING id, notice_title, notice_date, notice_url, summary_headline, summary_json, created_at`
    )
    .bind(
      updateNotice.Title,
      updateNotice.Date || '',
      updateNotice.Link || '',
      summary.headline || updateNotice.Title,
      JSON.stringify({ ...summary, memberTop6, model: result.model })
    )
    .first();

  return Response.json({
    ok: true,
    post: {
      ...saved,
      summary: { ...summary, memberTop6, model: result.model },
    },
  });
}

export async function onRequestPost({ env, request }) {
  const isAdmin = await isAdminRequest(request, env);
  if (!isAdmin) {
    return Response.json({ error: 'AI 기능은 관리자만 사용할 수 있습니다.', code: 'UNAUTHORIZED' }, { status: 401 });
  }

  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.', code: 'DB_NOT_BOUND' }, { status: 503 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 JSON 요청입니다.' }, { status: 400 });
  }

  try {
    if (body.action === 'party_chat') {
      return await handlePartyChat(env, db, body);
    }
    if (body.action === 'update_summary') {
      return await handleUpdateSummary(env, db);
    }
    return Response.json({ error: '지원하지 않는 AI action입니다.' }, { status: 400 });
  } catch (err) {
    return Response.json({ error: `AI 처리 오류: ${err.message}` }, { status: 500 });
  }
}
