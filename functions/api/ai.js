import { isAdminRequest } from '../../lib/auth.js';
import { callGemini } from '../../lib/gemini.js';
import { fetchInvenByClasses } from '../../lib/inven.js';
import { generateAllPossibleParties, solvePartyRequests } from '../../lib/party_solver.js';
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

function detectExcludedNicknames(message, members) {
  const msg = String(message || '').trim();
  if (!/(빼고|제외|말고|없이)/.test(msg)) return [];
  const lowerMsg = msg.normalize('NFC').toLowerCase();
  const excluded = [];
  for (const m of members || []) {
    const nick = String(m.nickname || '').trim();
    if (!nick) continue;
    const normNick = nick.normalize('NFC').toLowerCase();
    // "별명 빼고", "별명 제외", "별명, 별명 빼고" 패턴 탐지
    if (lowerMsg.includes(normNick)) {
      excluded.push(nick);
    }
  }
  return excluded;
}

async function refreshActiveMembersLive(env, db, members) {
  if (!env?.LOSTARK_API_KEY || !Array.isArray(members)) return { refreshed: 0, updatedCount: 0 };
  const targets = [];
  for (const m of members) {
    if (m.is_active === false) continue;
    for (const c of m.characters || []) {
      if (parseItemLevel(c.item_avg_level) >= 1700 && c.character_name) {
        targets.push(c.character_name);
      }
    }
  }
  const uniqueNames = [...new Set(targets)];
  if (!uniqueNames.length) return { refreshed: 0, updatedCount: 0 };

  const updates = [];
  await Promise.all(
    uniqueNames.map(async (name) => {
      try {
        const res = await fetch(
          `${LOSTARK_API_BASE}/armories/characters/${encodeURIComponent(name)}/profiles`,
          { headers: { accept: 'application/json', authorization: `bearer ${env.LOSTARK_API_KEY}` } }
        );
        if (!res.ok) return;
        const p = await res.json();
        if (!p || !p.CharacterName) return;
        const ilvl = p.ItemAvgLevel ? String(p.ItemAvgLevel) : null;
        const cp = p.CombatPower ? String(p.CombatPower) : null;
        if (ilvl || cp) {
          updates.push({ name, ilvl, cp });
        }
      } catch {
        // 개별 캐릭터 API 오류는 기존 D1 값 유지
      }
    })
  );

  if (updates.length) {
    const stmts = [];
    for (const u of updates) {
      stmts.push(
        db
          .prepare(
            `UPDATE characters
             SET item_avg_level = COALESCE(?, item_avg_level),
                 combat_power = COALESCE(?, combat_power),
                 updated_at = datetime('now')
             WHERE character_name = ?`
          )
          .bind(u.ilvl, u.cp, u.name)
      );
      if (u.ilvl) {
        stmts.push(
          db
            .prepare(`UPDATE party_slots SET item_avg_level = ? WHERE character_name = ?`)
            .bind(u.ilvl, u.name)
        );
      }
    }
    await db.batch(stmts);
  }
  return { refreshed: uniqueNames.length, updatedCount: updates.length };
}

async function handlePartyAutoAll(env, db, body) {
  const weekKey = body.weekKey || getLostArkWeekKey();
  let [members, parties] = await Promise.all([
    listMembersWithCharacters(db, { excludeHidden: true, excludePrivate: true }),
    listPartiesByWeek(db, weekKey),
  ]);

  // 매 실행 시 ON 원정대 1700+ 캐릭터 전투력/아이템 레벨을 실시간 API로 자동 최신화하고 DB·파티에 반영
  const syncInfo = await refreshActiveMembersLive(env, db, members);
  if (syncInfo.updatedCount > 0) {
    [members, parties] = await Promise.all([
      listMembersWithCharacters(db, { excludeHidden: true, excludePrivate: true }),
      listPartiesByWeek(db, weekKey),
    ]);
  }

  const inactiveNicknames = members.filter((m) => m.is_active === false).map((m) => m.nickname);
  const fromBody = Array.isArray(body.excludeNicknames) ? body.excludeNicknames : [];
  const excludeNicknames = [...new Set([...inactiveNicknames, ...fromBody])];
  const { partiesToCreate, notes, logs } = generateAllPossibleParties(members, parties, { excludeNicknames });
  logs.unshift(`실시간 전투력/레벨 자동 최신화: ${syncInfo.updatedCount}/${syncInfo.refreshed}명 DB·파티 반영 완료`);
  const excludeText = excludeNicknames.length ? `\n제외된 원정대: ${excludeNicknames.join(', ')}` : '';
  const reply = partiesToCreate.length
    ? `실시간 전투력 최신화(${syncInfo.updatedCount}명) 후 기존 ${parties.length}개 파티와 겹치지 않게 풀파티 ${partiesToCreate.length}개를 편성했습니다.${excludeText}\n(Lv/전투력 컷 · 1원정대 6캐릭 · 캐릭당 주 2회 · 같은 던전 불가 · 동일 원정대 배제 · 딜3/서폿1 · 스커-워로드 시너지 적용)`
    : `${notes[0] || '생성 가능한 풀파티가 없습니다.'}${excludeText}`;

  return Response.json({
    ok: true,
    model: 'solver(auto-all+live)',
    reply,
    partiesToCreate,
    notes,
    logs,
  });
}

async function handlePartyChat(env, db, body) {
  const userMessage = String(body.message || '').trim();
  if (!userMessage) {
    return Response.json({ error: '요청 문장을 입력하세요.' }, { status: 400 });
  }

  const weekKey = body.weekKey || getLostArkWeekKey();
  const [members, parties] = await Promise.all([
    listMembersWithCharacters(db, { excludeHidden: true, excludePrivate: true }),
    listPartiesByWeek(db, weekKey),
  ]);

  const inactiveNicknames = members.filter((m) => m.is_active === false).map((m) => m.nickname);
  const fromBody = Array.isArray(body.excludeNicknames) ? body.excludeNicknames : [];
  const fromMsg = detectExcludedNicknames(userMessage, members);
  const excludeNicknames = [...new Set([...inactiveNicknames, ...fromBody, ...fromMsg])];

  // "전부/모든/다 짜줘" 요청은 Gemini 호출 없이 바로 전체 풀파티 솔버 실행 (별명 제외 반영!)
  if (/(전부|모두|모든|가능한\s*파티\s*다|다\s*짜|다\s*만들)/.test(userMessage)) {
    return handlePartyAutoAll(db, { weekKey, excludeNicknames });
  }

  // 1) AI는 사용자의 자연어 요청을 레이드/난이도/개수/제외 별명 의도로만 파싱합니다.
  const memberNames = members.map((m) => m.nickname).filter(Boolean);
  const parsed = await callGemini(env, {
    json: true,
    temperature: 0.1,
    system: `너는 로스트아크 2부 파티/동료레이드 생성 요청 파서다. 캐릭터를 직접 고르지 말고, 오직 어떤 레이드/모드(party|companion)/난이도/공대 수/제외할 원정대 별명(excludeNicknames)을 만들지 JSON으로만 추출하라.
등록된 원정대 별명: ${memberNames.join(', ')}
가능한 레이드:
- "벨가르딘" (파티: 하드/마스터/나이트메어, 동료: 노말/하드/마스터)
- "세르카" (파티: 하드/마스터/나이트메어, 동료: 노말/하드/마스터)
- "지평의 성당" (파티: 하드/마스터, 동료: 노말/하드/마스터)
규칙:
- "동료", "동료레이드", "솔로", "솔플", "노말" 언급 시 mode를 "companion"으로 설정하라.
- "성당"은 "지평의 성당"으로 매핑하라.`,
    prompt: `
사용자 요청: "${userMessage}"

아래 JSON 스키마로만 답하라:
{
  "reply": "사용자에게 보여줄 짧은 안내",
  "excludeNicknames": ["제외할 별명1"],
  "requests": [
    {
      "raid_name": "벨가르딘 | 세르카 | 지평의 성당",
      "mode": "party | companion",
      "difficulty": "노말 | 하드 | 마스터 | 나이트메어",
      "count": 1,
      "title": "",
      "scheduled_at": "",
      "note": ""
    }
  ]
}
`.trim(),
  });

  const aiExcludes = Array.isArray(parsed.data?.excludeNicknames) ? parsed.data.excludeNicknames : [];
  const finalExcludes = [...new Set([...excludeNicknames, ...aiExcludes])];
  const requests = Array.isArray(parsed.data?.requests) ? parsed.data.requests : [];
  // 2) 실제 파티 편성은 결정론적 솔버가 100% 규칙 준수하여 생성합니다.
  const { partiesToCreate, notes } = solvePartyRequests(members, parties, requests, {
    excludeNicknames: finalExcludes,
  });

  const summaryLines = [];
  if (parsed.data?.reply) summaryLines.push(parsed.data.reply);
  if (finalExcludes.length) summaryLines.push(`제외된 원정대: ${finalExcludes.join(', ')}`);
  if (partiesToCreate.length) {
    summaryLines.push(`규칙 검증 솔버로 ${partiesToCreate.length}개 파티를 편성했습니다 (Lv/전투력 컷 · 6캐릭 · 주 2회 · 같은 던전 · 딜3/서폿1 · 동일 원정대 배제).`);
  }
  if (notes.length) {
    summaryLines.push(...notes.map((n) => `⚠ ${n}`));
  }

  return Response.json({
    ok: true,
    model: `${parsed.model} + solver`,
    reply: summaryLines.join('\n'),
    partiesToCreate,
    notes,
  });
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
  const members = await listMembersWithCharacters(db, { excludeHidden: true, excludePrivate: true });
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

  // 4) 상위 6캐릭 고유 직업별 로아 인벤 3추(?my=chuchu) 글 제목 수집
  const uniqueClasses = [...new Set(memberTop6.flatMap((m) => m.top6.map((c) => c.className)).filter(Boolean))];
  const invenData = await fetchInvenByClasses(uniqueClasses, 6);
  const invenTitlesOnly = Object.fromEntries(
    Object.entries(invenData).map(([cls, info]) => [cls, info.titles])
  );
  const invenUrls = Object.fromEntries(
    Object.entries(invenData).map(([cls, info]) => [cls, info.boardUrl])
  );

  // 본문 길이 제한
  const truncatedText = fullText.slice(0, 32000);

  const result = await callGemini(env, {
    json: true,
    temperature: 0.2,
    system:
      '너는 로스트아크 패치 노트와 인벤 직업게시판 3추 동향을 유저들이 한눈에 이해하게 초간단으로 요약해주는 분석가다. 잡담/싸움/나눔/인증글은 버리고 세팅·밸패·패치 실전 정보만 1줄로 추려 한국어 JSON으로 반환하라.',
    prompt: `
아래는 로스트아크 공식 공지 "${updateNotice.Title}" 본문과, 직업별 인벤 3추(?my=chuchu) 최신 글 제목이다.
우리 파티원별 상위 6개 캐릭터/직업 목록:
${JSON.stringify(memberTop6)}

직업별 인벤 3추 글 제목:
${JSON.stringify(invenTitlesOnly)}

반드시 파티원 별명(nickname)별로 구분해서, 각 멤버의 상위 6개 캐릭터 직업에 해당하는 업데이트(특히 밸런스, 시너지, 주력 스킬, 엔드 콘텐츠 변경)를 매우 쉽고 간단하게 정리하라.
그리고 각 캐릭터 카드마다 인벤 3추 글 중 쓸모 있는 패치/세팅/여론 정보만 골라 invenTip 한 줄로 짧게 넣어라. (쓸만한 글이 없으면 빈 문자열 "")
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
          "details": ["쉬운 요약 항목 1", "쉬운 요약 항목 2"],
          "invenTip": "인벤 3추 핵심 한 줄 요약 (없으면 빈 문자열)"
        }
      ]
    }
  ]
}

[공지 본문]
${truncatedText}
`.trim(),
  });

  const rawSummary = result.data;
  const summary = Array.isArray(rawSummary) ? (rawSummary[0] || {}) : (rawSummary || {});
  const payloadSummary = { ...summary, memberTop6, invenUrls, model: result.model };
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
      JSON.stringify(payloadSummary)
    )
    .first();

  return Response.json({
    ok: true,
    post: {
      ...saved,
      summary: payloadSummary,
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
    if (body.action === 'party_auto_all') {
      return await handlePartyAutoAll(env, db, body);
    }
    if (body.action === 'update_summary') {
      return await handleUpdateSummary(env, db);
    }
    return Response.json({ error: '지원하지 않는 AI action입니다.' }, { status: 400 });
  } catch (err) {
    return Response.json({ error: `AI 처리 오류: ${err.message}` }, { status: 500 });
  }
}
