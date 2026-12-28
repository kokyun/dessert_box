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

function isWithin7Days(publishedText) {
  const s = String(publishedText || '').trim();
  if (!s) return false;
  if (/(방금|초\s*전|분\s*전|시간\s*전|second|minute|hour)/i.test(s)) return true;
  const dayM = s.match(/(\d+)\s*일\s*전/);
  if (dayM) return Number(dayM[1]) <= 7;
  const enDayM = s.match(/(\d+)\s*days?\s*ago/i);
  if (enDayM) return Number(enDayM[1]) <= 7;
  // "1주 전" / "개월 전" / "년 전" 등은 7일 초과로 제외
  return false;
}

async function fetchYoutubeLostArkGuides() {
  const queries = [
    'https://www.youtube.com/results?search_query=' + encodeURIComponent('로스트아크 공략') + '&sp=EgIIAw%253D%253D', // 이번 주 (7일 이내)
    'https://www.youtube.com/results?search_query=' + encodeURIComponent('로스트아크 2부 공략') + '&sp=EgIIAw%253D%253D', // 이번 주 (7일 이내)
    'https://www.youtube.com/results?search_query=' + encodeURIComponent('로스트아크 레이드 공략') + '&sp=EgIIAw%253D%253D', // 이번 주 (7일 이내)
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
        const publishedText = extractText(vr.publishedTimeText) || '';
        if (!isWithin7Days(publishedText)) continue;
        const viewText = extractText(vr.viewCountText) || extractText(vr.shortViewCountText);
        const viewCount = parseViewCount(viewText);
        if (viewCount < MIN_VIEWS) continue;
        const channelName = extractText(vr.ownerText) || extractText(vr.longBylineText) || '';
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

// 실제 유튜브 영상 페이지에서 전체 설명란 + 한국어 자막(있으면) 추출
async function fetchVideoDetailContext(videoId) {
  const out = { fullDescription: '', transcript: '', hasTranscript: false };
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8',
      },
    });
    if (!res.ok) return out;
    const html = await res.text();
    const pm =
      html.match(/var\s+ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});\s*(?:var\s|<\/script>)/) ||
      html.match(/ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});/);
    if (!pm) return out;

    const player = JSON.parse(pm[1]);
    const shortDesc = String(player?.videoDetails?.shortDescription || '').trim();
    if (shortDesc) out.fullDescription = shortDesc.slice(0, 6000);

    const tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    const koTrack =
      tracks.find((t) => t.languageCode === 'ko' && t.kind !== 'asr') ||
      tracks.find((t) => t.languageCode === 'ko') ||
      tracks[0];
    if (koTrack?.baseUrl) {
      const capUrl = `${koTrack.baseUrl}${koTrack.baseUrl.includes('?') ? '&' : '?'}fmt=json3`;
      const capRes = await fetch(capUrl);
      if (capRes.ok) {
        const capText = await capRes.text();
        if (capText.trim().startsWith('{')) {
          const capJson = JSON.parse(capText);
          const lines = [];
          for (const ev of capJson.events || []) {
            if (!Array.isArray(ev.segs)) continue;
            const line = ev.segs.map((s) => s.utf8 || '').join('').replace(/\n/g, ' ').trim();
            if (line) lines.push(line);
          }
          if (lines.length) {
            out.transcript = lines.join(' ').slice(0, 12000);
            out.hasTranscript = true;
          }
        }
      }
    }
  } catch {
    // 자막/상세 설명 추출 실패 시 기본 메타 정보만 사용
  }
  return out;
}

async function summarizeVideoWithAI(env, video) {
  if (!env?.GEMINI_API_KEY) {
    return {
      headline: video.title,
      oneLiner: video.description_snippet || 'AI 분석 키가 설정되지 않아 기본 정보만 표시됩니다.',
      overview: '',
      sections: [],
      keyPoints: [],
      tips: [],
      transcriptUsed: false,
    };
  }

  const ctx = await fetchVideoDetailContext(video.video_id);
  const descText = ctx.fullDescription || video.description_snippet || '(없음)';

  try {
    const res = await callGemini(env, {
      json: true,
      temperature: 0.25,
      system:
        '너는 로스트아크 전문 공략 분석가다. 제공된 영상 제목, 전체 설명란(타임스탬프 포함), 자막 스크립트를 바탕으로 영상 내용을 전반적으로 이해하고 실전 유저가 바로 따라 할 수 있게 상세하고 구조적으로 한국어 JSON 요약글을 작성하라. 자료에 없는 수치는 절대 지어내지 말 것.',
      prompt: `
아래 로스트아크 공략 영상을 꼼꼼히 읽고 상세 분석 JSON을 작성하라.

[메타 정보]
- 제목: ${video.title}
- 채널: ${video.channel_name}
- 조회수: ${video.view_text}
- 업로드: ${video.published_text}
- 자막 추출 여부: ${ctx.hasTranscript ? '성공 (아래 자막 전문 기반 심층 분석)' : '없음 (전체 설명란 기반 분석)'}

[전체 설명란]
${descText}

[자막 스크립트 (일부 또는 전체)]
${ctx.transcript || '(자막 없음 — 위 설명란과 제목을 최대한 활용해 구조화)'}

반환 JSON 스키마:
{
  "headline": "영상의 핵심을 담은 제목",
  "oneLiner": "전반적인 내용 2~3문장 핵심 요약",
  "overview": "이 영상이 다루는 배경, 대상 유저(레벨/직업/스펙 등), 핵심 결론을 자연스러운 문단으로 자세히 정리",
  "sections": [
    {
      "title": "구간/주제 제목 (타임스탬프가 있으면 포함)",
      "summary": "해당 구간에서 설명하는 내용의 상세 요약 (2~4문장)",
      "bullets": ["구체적 실행 방법/패턴/수치 1", "구체적 실행 방법/패턴/수치 2"]
    }
  ],
  "keyPoints": ["꼭 기억해야 할 핵심 포인트 1", "핵심 포인트 2", "핵심 포인트 3", "핵심 포인트 4"],
  "tips": ["실전 팁 / 주의사항 1", "실전 팁 / 주의사항 2"]
}
`.trim(),
    });
    const raw = Array.isArray(res.data) ? res.data[0] || {} : res.data || {};
    return {
      headline: String(raw.headline || video.title),
      oneLiner: String(raw.oneLiner || video.description_snippet || ''),
      overview: String(raw.overview || ''),
      sections: Array.isArray(raw.sections)
        ? raw.sections.slice(0, 8).map((sec) => ({
            title: String(sec?.title || ''),
            summary: String(sec?.summary || ''),
            bullets: Array.isArray(sec?.bullets) ? sec.bullets.slice(0, 6).map(String) : [],
          }))
        : [],
      keyPoints: Array.isArray(raw.keyPoints) ? raw.keyPoints.slice(0, 6).map(String) : [],
      tips: Array.isArray(raw.tips) ? raw.tips.slice(0, 5).map(String) : [],
      transcriptUsed: Boolean(ctx.hasTranscript),
      model: res.model || '',
    };
  } catch {
    return {
      headline: video.title,
      oneLiner: descText.slice(0, 220) || '영상 제목과 본문을 참고해 주세요.',
      overview: '',
      sections: [],
      keyPoints: [],
      tips: [],
      transcriptUsed: false,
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
