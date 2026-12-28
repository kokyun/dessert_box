import { callGemini } from '../../lib/gemini.js';

function cleanSearchKeyword(raw) {
  return String(raw || '')
    .replace(/(공략\s*좀|공략점|알려\s*줘|알려주세요|찾아\s*줘|정리해\s*줘|부탁|좀|해\s*줘)\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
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
  if (node.videoRenderer?.videoId) out.push(node.videoRenderer);
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') collectVideoRenderers(val, out);
  }
  return out;
}

async function searchYoutube(keyword) {
  const q = `로스트아크 ${keyword}`;
  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8',
        },
      }
    );
    if (!res.ok) return [];
    const html = await res.text();
    const m =
      html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/) ||
      html.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/);
    if (!m) return [];
    const data = JSON.parse(m[1]);
    const renderers = collectVideoRenderers(data);
    const seen = new Set();
    const list = [];
    for (const vr of renderers) {
      const id = String(vr.videoId || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const title = extractText(vr.title).trim();
      if (!title) continue;
      list.push({
        video_id: id,
        title,
        channel_name: extractText(vr.ownerText) || extractText(vr.longBylineText) || '',
        view_text: extractText(vr.viewCountText) || extractText(vr.shortViewCountText) || '',
        published_text: extractText(vr.publishedTimeText) || '',
        snippet:
          extractText(vr.detailedMetadataSnippets?.[0]?.snippetText) ||
          extractText(vr.descriptionSnippet) ||
          '',
        thumbnail_url:
          vr.thumbnail?.thumbnails?.[vr.thumbnail.thumbnails.length - 1]?.url ||
          `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${id}`,
      });
      if (list.length >= 6) break;
    }
    return list;
  } catch {
    return [];
  }
}

async function searchInvenCommunity(keyword) {
  const results = [];
  const seen = new Set();

  // 1) 인벤 통합검색 (로스트아크 게시판)
  try {
    const url = `https://www.inven.co.kr/search/lostark/article/${encodeURIComponent(keyword)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'ko-KR,ko;q=0.9',
      },
    });
    if (res.ok) {
      const html = await res.text();
      // 검색 결과 링크/제목 패턴 추출
      const re = /<a[^>]+href="(https?:\/\/www\.inven\.co\.kr\/board\/lostark\/\d+\/\d+[^"]*)"[^>]*class="[^"]*name[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
      for (const m of html.matchAll(re)) {
        const link = m[1].replace(/&amp;/g, '&');
        const title = stripTags(m[2]);
        if (!title || title.length < 4 || seen.has(link)) continue;
        seen.add(link);
        results.push({ source: '인벤', title, url: link, snippet: '' });
        if (results.length >= 8) break;
      }
      // 보조 패턴 (class 위치가 다를 경우)
      if (!results.length) {
        const re2 = /<a[^>]+href="(https?:\/\/www\.inven\.co\.kr\/board\/lostark\/\d+\/\d+)"[^>]*>([\s\S]*?)<\/a>/gi;
        for (const m of html.matchAll(re2)) {
          const link = m[1];
          const title = stripTags(m[2]);
          if (!title || title.length < 6 || seen.has(link)) continue;
          seen.add(link);
          results.push({ source: '인벤', title, url: link, snippet: '' });
          if (results.length >= 8) break;
        }
      }
    }
  } catch {}

  // 2) 인벤 검색 결과가 부족할 때 팁/노하우 게시판(4821) 키워드 검색 보조
  if (results.length < 4) {
    try {
      const tipUrl = `https://www.inven.co.kr/board/lostark/4821?query=list&p=1&sterm=&name=subjcont&keyword=${encodeURIComponent(keyword)}`;
      const res = await fetch(tipUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'ko-KR,ko;q=0.9',
        },
      });
      if (res.ok) {
        const html = await res.text();
        const re = /<a[^>]+class="subject-link"[^>]+href="(https?:\/\/www\.inven\.co\.kr\/board\/lostark\/4821\/\d+[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
        for (const m of html.matchAll(re)) {
          const link = m[1].replace(/&amp;/g, '&');
          const title = stripTags(m[2]).replace(/^\[\S+\]\s*/, '');
          if (!title || title.length < 5 || seen.has(link)) continue;
          seen.add(link);
          results.push({ source: '인벤 팁게', title, url: link, snippet: '' });
          if (results.length >= 8) break;
        }
      }
    } catch {}
  }

  return results.slice(0, 8);
}

export async function onRequestPost({ env, request }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  const rawQuery = String(body.query || '').trim();
  if (!rawQuery) {
    return Response.json({ error: '검색할 공략 내용을 입력하세요.' }, { status: 400 });
  }

  const keyword = cleanSearchKeyword(rawQuery) || rawQuery;

  const [youtubeVideos, communityPosts] = await Promise.all([
    searchYoutube(keyword),
    searchInvenCommunity(keyword),
  ]);

  let aiSummary = {
    headline: `${keyword} 공략 요약`,
    overview: '수집된 유튜브 영상과 커뮤니티 글을 참고해 주세요.',
    steps: [],
    tips: [],
  };
  let model = '';

  if (env?.GEMINI_API_KEY) {
    try {
      const res = await callGemini(env, {
        json: true,
        temperature: 0.25,
        system:
          '너는 로스트아크(특히 2부 신들의 전쟁 포함) 공략 도우미다. 유저 질문에 대해 수집된 유튜브 영상·인벤 커뮤니티 글 정보와 로스트아크 공략 지식을 결합해 핵심만 알기 쉽게 한국어 JSON으로 정리하라. 불확실한 수치는 추측하지 말고 확인된 내용 위주로 안내하라.',
        prompt: `
유저 질문: "${rawQuery}"
검색 키워드: "${keyword}"

[수집된 유튜브 영상]
${youtubeVideos.map((v, i) => `${i + 1}. ${v.title} (${v.channel_name}, ${v.view_text}) — ${v.snippet}`).join('\n') || '(검색 결과 없음)'}

[수집된 커뮤니티 글 (인벤)]
${communityPosts.map((p, i) => `${i + 1}. [${p.source}] ${p.title}`).join('\n') || '(검색 결과 없음)'}

반환 JSON 스키마:
{
  "headline": "한 줄 핵심 결론",
  "overview": "질문에 대한 전반적 공략 답변 (3~4문장)",
  "steps": [
    { "title": "단계/주제", "detail": "구체적인 공략 설명" }
  ],
  "tips": ["실전 팁 / 주의사항 1", "실전 팁 / 주의사항 2"]
}
`.trim(),
      });
      const raw = Array.isArray(res.data) ? res.data[0] || {} : res.data || {};
      aiSummary = {
        headline: String(raw.headline || `${keyword} 공략 요약`),
        overview: String(raw.overview || ''),
        steps: Array.isArray(raw.steps)
          ? raw.steps.slice(0, 6).map((st) => ({
              title: String(st?.title || ''),
              detail: String(st?.detail || ''),
            }))
          : [],
        tips: Array.isArray(raw.tips) ? raw.tips.slice(0, 5).map(String) : [],
      };
      model = res.model || '';
    } catch {}
  }

  return Response.json({
    ok: true,
    query: rawQuery,
    keyword,
    model,
    aiSummary,
    youtubeVideos,
    communityPosts,
  });
}
