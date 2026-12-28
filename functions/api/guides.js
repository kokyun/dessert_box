import { isAdminRequest } from '../../lib/auth.js';
import { callGemini } from '../../lib/gemini.js';
import { requireDb } from '../../lib/store.js';

const MIN_VIEWS = 5000;
// 매일 아침 04:00 KST 초기화 키 (YYYY-MM-DD)
function getKst04DayKey(date = new Date()) {
  const shiftedMs = date.getTime() + 9 * 60 * 60 * 1000 - 4 * 60 * 60 * 1000;
  const d = new Date(shiftedMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function parseViewCount(text) {
  const s = String(text || '').replace(/,/g, '').replace(/\s+/g, ' ').trim();
  // "조회수 1.2만회" / "1.2만"
  const manM = s.match(/([\d.]+)\s*만/);
  if (manM) return Math.round(parseFloat(manM[1]) * 10000);
  // "1.5천회"
  const cheonM = s.match(/([\d.]+)\s*천/);
  if (cheonM) return Math.round(parseFloat(cheonM[1]) * 1000);
  // "12K views"
  const kM = s.match(/([\d.]+)\s*[Kk]/);
  if (kM) return Math.round(parseFloat(kM[1]) * 1000);
  // "1.2M views"
  const mM = s.match(/([\d.]+)\s*[Mm]/);
  if (mM) return Math.round(parseFloat(mM[1]) * 1000000);
  // "조회수 6,421회" -> "6421"
  const numM = s.match(/(\d{3,})/);
  return numM ? Number(numM[1]) : 0;
}

function extractText(obj) {
  if (!obj) return '';
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (Array.isArray(obj.runs)) return obj.runs.map((r) => r.text || '').join('');
  return '';
}

function collectVideoRenderers(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectVideoRenderers(item, out);
    return out;
  }
  if (node.videoRenderer && node.videoRenderer.videoId) {
    out.push(node.videoRenderer);
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') collectVideoRenderers(val, out);
  }
  return out;
}

async function fetchYoutubeLostArkGuides() {
  const queries = [
    'https://www.youtube.com/results?search_query=' + encodeURIComponent('로스트아크 공략') + '&sp=EgIIBA%253D%253D', // 이번 달
    'https://www.youtube.com/results?search_query=' + encodeURIComponent('로스트아크 2부 공략') + '&sp=CAI%253D', // 최신순
  ];

  const byId = new Map();
  for (const url of queries) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8',
        },
      });
      if (!res.ok) continue;
      const html = await res.text();
      const m =
        html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/) ||
        html.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/);
      if (!m) continue;
      const data = JSON.parse(m[1]);
      const renderers = collectVideoRenderers(data);
      for (const vr of renderers) {
        const videoId = String(vr.videoId || '').trim();
        if (!videoId || byId.has(videoId)) continue;
        const title = extractText(vr.title).trim();
        if (!title || !/(로아|로스트아크|벨가|세르카|성당|레이드|직업|세팅|공략|가디언|2부)/.test(title)) continue;
        const viewText = extractText(vr.viewCountText) || extractText(vr.shortViewCountText);
        const viewCount = parseViewCount(viewText);
        if (viewCount < MIN_VIEWS) continue;
        const channelName = extractText(vr.ownerText) || extractText(vr.longBylineText) || '';
        const publishedText = extractText(vr.publishedTimeText) || '';
        const descSnippet = extractText(vr.detailedMetadataSnippets?.[0]?.snippetText) || extractText(vr.descriptionSnippet) || '';
        const thumb =
          vr.thumbnail?.thumbnails?.[vr.thumbnail.thumbnails.length - 1]?.url ||
          `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

        byId.set(videoId, {
          video_id: videoId,
          title,
          channel_name: channelName,
          view_count: viewCount,
          view_text: viewText || `조회수 ${viewCount.toLocaleString('ko-KR')}회`,
          published_text: publishedText,
          description_snippet: descSnippet.slice(0, 500),
          thumbnail_url: thumb,
          video_url: `https://www.youtube.com/watch?v=${videoId}`,
        });
      }
    } catch {
      // 개별 검색 오류 무시
    }
  }

  return [...byId.values()]
    .sort((a, b) => b.view_count - a.view_count)
    .slice(0, 12);
}

async function summarizeVideoWithAI(env, video) {
  if (!env?.GEMINI_API_KEY) {
    return {
      headline: video.title,
      oneLiner: video.description_snippet || 'AI 분석 키가 설정되지 않아 기본 정보만 표시됩니다.',
      keyPoints: [],
      tips: [],
    };
  }
  try {
    const res = await callGemini(env, {
      json: true,
      temperature: 0.2,
      system:
        '너는 로스트아크 공략 유튜브 영상을 깔끔하게 핵심만 요약하는 도우미다. 확인된 제목/채널/설명 정보만 바탕으로 추측 없이 간결한 한국어 JSON으로 응답하라.',
      prompt: `
아래 로스트아크 공략 영상 정보를 분석해 요약 JSON을 만들어라.
제목: ${video.title}
채널: ${video.channel_name}
조회수: ${video.view_text}
업로드: ${video.published_text}
설명 요약: ${video.description_snippet || '(없음)'}

반환 JSON 스키마:
{
  "headline": "한 줄 핵심 제목",
  "oneLiner": "이 영상이 다루는 핵심 내용 1~2문장 요약",
  "keyPoints": ["핵심 포인트 1", "핵심 포인트 2", "핵심 포인트 3"],
  "tips": ["실전 팁 또는 참고 사항"]
}
`.trim(),
    });
    const raw = Array.isArray(res.data) ? res.data[0] || {} : res.data || {};
    return {
      headline: String(raw.headline || video.title),
      oneLiner: String(raw.oneLiner || video.description_snippet || ''),
      keyPoints: Array.isArray(raw.keyPoints) ? raw.keyPoints.slice(0, 5) : [],
      tips: Array.isArray(raw.tips) ? raw.tips.slice(0, 4) : [],
      model: res.model || '',
    };
  } catch {
    return {
      headline: video.title,
      oneLiner: video.description_snippet || '영상 제목과 본문을 참고해 주세요.',
      keyPoints: [],
      tips: [],
    };
  }
}

async function syncDailyGuides(env, db, force = false) {
  const todayKey = getKst04DayKey();
  if (!force) {
    const existingToday = await db
      .prepare('SELECT COUNT(*) AS cnt FROM youtube_guides WHERE fetched_date = ?')
      .bind(todayKey)
      .first();
    if (Number(existingToday?.cnt || 0) > 0) {
      return { skipped: true, dayKey: todayKey, added: 0 };
    }
  }

  const videos = await fetchYoutubeLostArkGuides();
  if (!videos.length) {
    return { skipped: false, dayKey: todayKey, added: 0, fetched: 0 };
  }

  let added = 0;
  for (const v of videos) {
    const exists = await db
      .prepare('SELECT id, summary_json FROM youtube_guides WHERE video_id = ? LIMIT 1')
      .bind(v.video_id)
      .first();
    if (exists) {
      await db
        .prepare(
          `UPDATE youtube_guides
           SET view_count = ?, view_text = ?, published_text = ?, fetched_date = ?
           WHERE video_id = ?`
        )
        .bind(v.view_count, v.view_text, v.published_text, todayKey, v.video_id)
        .run();
      continue;
    }

    // 신규 영상은 최대 5개까지만 AI 자동 요약 (Worker 시간 초과 방지)
    const summary =
      added < 5
        ? await summarizeVideoWithAI(env, v)
        : {
            headline: v.title,
            oneLiner: v.description_snippet || '상세 페이지에서 AI 분석을 실행할 수 있습니다.',
            keyPoints: [],
            tips: [],
          };

    await db
      .prepare(
        `INSERT INTO youtube_guides
         (video_id, title, channel_name, view_count, view_text, published_text, description_snippet, thumbnail_url, video_url, summary_headline, summary_json, fetched_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        v.video_id,
        v.title,
        v.channel_name,
        v.view_count,
        v.view_text,
        v.published_text,
        v.description_snippet,
        v.thumbnail_url,
        v.video_url,
        summary.headline || v.title,
        JSON.stringify(summary),
        todayKey
      )
      .run();
    added += 1;
  }

  return { skipped: false, dayKey: todayKey, fetched: videos.length, added };
}

function hydrateGuide(row) {
  if (!row) return null;
  let summary = {};
  try {
    summary = JSON.parse(row.summary_json || '{}') || {};
  } catch {}
  return {
    ...row,
    summary,
  };
}

export async function onRequestGet({ env, request }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });
  }

  const url = new URL(request.url);
  const id = Number(url.searchParams.get('id'));
  if (id) {
    const row = await db.prepare('SELECT * FROM youtube_guides WHERE id = ? LIMIT 1').bind(id).first();
    if (!row) return Response.json({ error: '영상을 찾을 수 없습니다.' }, { status: 404 });
    return Response.json({ guide: hydrateGuide(row) });
  }

  // 매일 오전 04:00 KST 기준 오늘 수집분이 없으면 자동 수집 시도
  let syncResult = null;
  try {
    syncResult = await syncDailyGuides(env, db, false);
  } catch {}

  const res = await db
    .prepare('SELECT * FROM youtube_guides ORDER BY fetched_date DESC, view_count DESC LIMIT 40')
    .all();

  return Response.json({
    dayKey: getKst04DayKey(),
    syncResult,
    guides: (res.results || []).map(hydrateGuide),
  });
}

export async function onRequestPost({ env, request }) {
  const db = requireDb(env);
  if (!db) {
    return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  if (body.action === 'analyze' && Number(body.id)) {
    const row = await db
      .prepare('SELECT * FROM youtube_guides WHERE id = ? LIMIT 1')
      .bind(Number(body.id))
      .first();
    if (!row) return Response.json({ error: '영상을 찾을 수 없습니다.' }, { status: 404 });
    const summary = await summarizeVideoWithAI(env, row);
    await db
      .prepare('UPDATE youtube_guides SET summary_headline = ?, summary_json = ? WHERE id = ?')
      .bind(summary.headline || row.title, JSON.stringify(summary), row.id)
      .run();
    return Response.json({ ok: true, guide: hydrateGuide({ ...row, summary_headline: summary.headline, summary_json: JSON.stringify(summary) }) });
  }

  const isAdmin = await isAdminRequest(request, env);
  if (!isAdmin) {
    return Response.json({ error: '관리자만 즉시 수집할 수 있습니다.' }, { status: 401 });
  }

  const syncResult = await syncDailyGuides(env, db, true);
  const res = await db
    .prepare('SELECT * FROM youtube_guides ORDER BY fetched_date DESC, view_count DESC LIMIT 40')
    .all();

  return Response.json({
    ok: true,
    syncResult,
    guides: (res.results || []).map(hydrateGuide),
  });
}
