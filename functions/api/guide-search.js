import { callGemini } from '../../lib/gemini.js';

function cleanSearchKeyword(raw) {
  return String(raw || '')
    .replace(/\d{4}\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일\s*(이후|부터|이상)?/g, '')
    .replace(/\d{1,2}\s*월\s*\d{1,2}\s*일\s*(이후|부터|이상)?/g, '')
    .replace(/\d{4}[-./]\d{1,2}[-./]\d{1,2}\s*(이후|부터)?/g, '')
    .replace(/(최근\s*)?(일주일|한\s*달|\d+\s*일)\s*(이내|동안|전부터|안)?/g, '')
    .replace(/(이번\s*주|이번\s*달|오늘|어제)/g, '')
    .replace(/(공략\s*좀|공략점|알려\s*줘|알려주세요|찾아\s*줘|정리해\s*줘|부탁|좀|해\s*줘)\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toIsoDate(d) {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function detectDateRange(rawQuery) {
  const s = String(rawQuery || '');
  const nowKst = new Date(Date.now() + 9 * 3600 * 1000);
  const y = nowKst.getUTCFullYear();

  // 1) YYYY년 M월 D일
  let m = s.match(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (m) {
    const afterDate = `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
    return { afterDate, label: `${afterDate} 이후`, days: null };
  }
  // 2) YYYY-MM-DD / YYYY.MM.DD / YYYY/MM/DD
  m = s.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  if (m) {
    const afterDate = `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
    return { afterDate, label: `${afterDate} 이후`, days: null };
  }
  // 3) M월 D일
  m = s.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (m) {
    const afterDate = `${y}-${pad2(m[1])}-${pad2(m[2])}`;
    return { afterDate, label: `${afterDate} 이후`, days: null };
  }
  // 4) 상대 기간
  if (/오늘/.test(s)) {
    const afterDate = toIsoDate(nowKst);
    return { afterDate, label: '오늘', days: 1 };
  }
  if (/어제/.test(s)) {
    const d = new Date(nowKst.getTime() - 1 * 86400 * 1000);
    return { afterDate: toIsoDate(d), label: '어제 이후', days: 2 };
  }
  m = s.match(/(\d{1,3})\s*일\s*(이내|동안|전|이후)?/);
  if (m) {
    const days = Math.max(1, Math.min(365, Number(m[1])));
    const d = new Date(nowKst.getTime() - days * 86400 * 1000);
    return { afterDate: toIsoDate(d), label: `최근 ${days}일`, days };
  }
  if (/일주일|이번\s*주|1주/.test(s)) {
    const d = new Date(nowKst.getTime() - 7 * 86400 * 1000);
    return { afterDate: toIsoDate(d), label: '최근 7일', days: 7 };
  }
  if (/한\s*달|이번\s*달|1달|30일/.test(s)) {
    const d = new Date(nowKst.getTime() - 30 * 86400 * 1000);
    return { afterDate: toIsoDate(d), label: '최근 30일', days: 30 };
  }
  return null;
}

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function searchGoogle(env, keyword, dateRange) {
  const qBase = `로스트아크 ${keyword}`.trim();
  const qWithDate = dateRange?.afterDate ? `${qBase} after:${dateRange.afterDate}` : qBase;
  const afterMs = dateRange?.afterDate ? Date.parse(`${dateRange.afterDate}T00:00:00+09:00`) : 0;

  // 1) Google Custom Search API (환경변수 설정 시)
  if (env?.GOOGLE_SEARCH_API_KEY && env?.GOOGLE_SEARCH_CX) {
    try {
      const params = new URLSearchParams({
        key: env.GOOGLE_SEARCH_API_KEY,
        cx: env.GOOGLE_SEARCH_CX,
        q: qBase,
        num: '6',
        hl: 'ko',
        gl: 'kr',
      });
      if (dateRange?.afterDate) {
        const compact = dateRange.afterDate.replace(/-/g, '');
        params.set('sort', `date:r:${compact}:`);
      }
      const res = await fetch(`https://www.googleapis.com/customsearch/v1?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        const items = Array.isArray(data?.items) ? data.items : [];
        return items.slice(0, 6).map((it) => ({
          title: String(it.title || ''),
          url: String(it.link || ''),
          snippet: String(it.snippet || ''),
          source: String(it.displayLink || 'Google'),
          published_text: '',
        }));
      }
    } catch {}
  }

  // 2) 공식 Google News RSS 검색 (API 키 없이도 안정적 · CAPTCHA 없음)
  try {
    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(qWithDate)}&hl=ko&gl=KR&ceid=KR:ko`;
    const res = await fetch(rssUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!res.ok) return [];
    const xml = await res.text();
    const out = [];
    const itemRe = /<item>([\s\S]*?)<\/item>/gi;
    let m;
    while ((m = itemRe.exec(xml)) && out.length < 6) {
      const block = m[1];
      const title = decodeXmlEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
      const link = decodeXmlEntities((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '').trim();
      const pubDate = decodeXmlEntities((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '').trim();
      const src = decodeXmlEntities((block.match(/<source[^>]*>([\s\S]*?)<\/source>/i) || [])[1] || 'Google').trim();
      if (!title || !link) continue;
      if (afterMs && pubDate) {
        const ts = Date.parse(pubDate);
        if (!Number.isNaN(ts) && ts < afterMs) continue;
      }
      const pubIso = pubDate ? (() => {
        const d = new Date(Date.parse(pubDate) + 9 * 3600 * 1000);
        return Number.isNaN(d.getTime()) ? '' : toIsoDate(d);
      })() : '';
      out.push({
        title,
        url: link,
        snippet: '',
        source: src || 'Google',
        published_text: pubIso,
      });
    }
    return out;
  } catch {
    return [];
  }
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

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8',
};

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchYoutubeDetailContext(videoId) {
  const out = { fullDescription: '', transcript: '', hasTranscript: false };
  try {
    const res = await fetchWithTimeout(
      `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
      { headers: FETCH_HEADERS },
      5000
    );
    if (!res.ok) return out;
    const html = await res.text();
    const pm =
      html.match(/var\s+ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});\s*(?:var\s|<\/script>)/) ||
      html.match(/ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});/);
    if (!pm) return out;
    const player = JSON.parse(pm[1]);
    const shortDesc = String(player?.videoDetails?.shortDescription || '').trim();
    if (shortDesc) out.fullDescription = shortDesc.slice(0, 3500);

    const tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
    const koTrack =
      tracks.find((t) => t.languageCode === 'ko' && t.kind !== 'asr') ||
      tracks.find((t) => t.languageCode === 'ko') ||
      tracks[0];
    if (koTrack?.baseUrl) {
      const capUrl = `${koTrack.baseUrl}${koTrack.baseUrl.includes('?') ? '&' : '?'}fmt=json3`;
      const capRes = await fetchWithTimeout(capUrl, { headers: FETCH_HEADERS }, 4000);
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
            out.transcript = lines.join(' ').slice(0, 6000);
            out.hasTranscript = true;
          }
        }
      }
    }
  } catch {}
  return out;
}

function htmlToStructuredText(rawHtml) {
  return stripTags(
    String(rawHtml || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
  );
}

function extractInvenArticleBody(html) {
  const s = String(html || '');
  const m =
    s.match(/id="powerbbsContent"[^>]*>([\s\S]*?)<!--\s*\/\/powerbbsContent\s*-->/i) ||
    s.match(/id="powerbbsContent"[^>]*>([\s\S]*?)<\/div>\s*(?:<div[^>]+class="(?:article-footer|bnt-|contentInfo|powerbbsBottom|view-footer))/i) ||
    s.match(/class="articleContent"[^>]*>([\s\S]*?)<\/div>/i) ||
    s.match(/id="bbsBody"[^>]*>([\s\S]*?)<\/div>/i);
  const rawChunk = m ? m[1] : '';
  if (!rawChunk) return '';
  return rawChunk
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 3500);
}

async function fetchInvenPostBody(url) {
  try {
    const res = await fetchWithTimeout(url, { headers: FETCH_HEADERS }, 4500);
    if (!res.ok) return '';
    const html = await res.text();
    return extractInvenArticleBody(html) || htmlToStructuredText(html.slice(0, 4000)).slice(0, 500);
  } catch {
    return '';
  }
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

  // 상위 유튜브 3개(설명란+자막), 인벤 글 4개(본문) 실제 내용 병렬 수집
  const [ytContexts, invenBodies] = await Promise.all([
    Promise.all(youtubeVideos.slice(0, 3).map((v) => fetchYoutubeDetailContext(v.video_id))),
    Promise.all(communityPosts.slice(0, 4).map((p) => fetchInvenPostBody(p.url))),
  ]);

  let analyzedYt = 0;
  for (let i = 0; i < ytContexts.length; i++) {
    const ctx = ytContexts[i];
    if (ctx?.fullDescription || ctx?.transcript) {
      analyzedYt++;
      youtubeVideos[i].has_context = true;
      youtubeVideos[i].has_transcript = !!ctx.hasTranscript;
    }
  }

  let analyzedInven = 0;
  for (let i = 0; i < invenBodies.length; i++) {
    const text = invenBodies[i];
    if (text && text.length >= 40) {
      analyzedInven++;
      communityPosts[i].snippet = text.replace(/\n+/g, ' ').slice(0, 160);
    }
  }

  // 유튜브 · 인벤 이후 구글 검색 수행 (질문에 기간 조건이 있으면 기간 필터 자동 적용)
  const dateRange = detectDateRange(rawQuery);
  const googleResults = await searchGoogle(env, keyword, dateRange);

  let aiSummary = {
    headline: `${keyword} 공략 요약`,
    overview: '수집된 유튜브 영상과 커뮤니티 글을 참고해 주세요.',
    highlights: [],
    steps: [],
    tips: [],
    naturalAnswer: '',
  };
  let model = '';

  if (env?.GEMINI_API_KEY) {
    const ytContextText = youtubeVideos
      .map((v, i) => {
        const ctx = ytContexts[i];
        const parts = [`${i + 1}. [유튜브] ${v.title} (${v.channel_name}, ${v.view_text})`];
        if (ctx?.fullDescription) parts.push(`   설명란:\n${ctx.fullDescription.slice(0, 2200)}`);
        if (ctx?.transcript) parts.push(`   자막 발췌:\n${ctx.transcript.slice(0, 3500)}`);
        else if (v.snippet) parts.push(`   요약: ${v.snippet}`);
        return parts.join('\n');
      })
      .join('\n\n') || '(검색 결과 없음)';

    const invenContextText = communityPosts
      .map((p, i) => {
        const bodyText = invenBodies[i];
        const parts = [`${i + 1}. [${p.source}] ${p.title}`];
        if (bodyText && bodyText.length >= 40) parts.push(`   본문 발췌:\n${bodyText.slice(0, 2400)}`);
        return parts.join('\n');
      })
      .join('\n\n') || '(검색 결과 없음)';

    const googleContextText = googleResults
      .map((g, i) => `${i + 1}. [${g.source}${g.published_text ? ` · ${g.published_text}` : ''}] ${g.title}${g.snippet ? `\n   요약: ${g.snippet}` : ''}`)
      .join('\n') || '(검색 결과 없음)';

    try {
      const res = await callGemini(env, {
        feature: 'guide-search',
        json: true,
        temperature: 0.2,
        system: [
          '너는 로스트아크(2부 신들의 전쟁 포함) 실전 공략 전문가다.',
          '반드시 아래 제공된 [유튜브 설명란/자막], [인벤 글 본문], [구글 검색 결과]의 실제 내용을 우선 근거로 삼아 구체적으로 작성하라.',
          dateRange ? `질문에 기간 조건("${dateRange.label}")이 있으므로, 해당 기간 이후의 자료를 최우선으로 반영하라.` : '',
          '절대 "스킬을 잘 돌리세요", "기믹을 숙지하세요" 같은 뻔한 요약만 쓰지 마라.',
          '질문 유형에 맞게 실제 정보를 최대한 자세히 적어라:',
          '- 스킬 사이클 질문: 실제 스킬 순서(예: A → B → C), 오프너/주력 딜사이클/아덴(버스트) 타이밍, 쿨감/시너지 연계',
          '- 스킬트리/세팅 질문: 실제 채용 스킬 목록, 레벨(M/10/7 등), 핵심 트라이포드, 룬, 보석, 각인, 아크패시브/아크그리드 포인트',
          '- 레이드/보스 공략 질문: 줄 수·페이즈별 주요 기믹, 전멸기 조건, 파훼 방법, 안전지대, 카운터/무력/파괴 타이밍, 주요 주의 패턴',
          '출처로 인용한 유튜브 영상 번호/제목이나 인벤 글 제목을 각 항목의 source 필드에 간단히 표시하라.',
          '수집된 자료에 없는 세부 수치는 억지로 지어내지 말고, 확인된 내용과 일반적인 공략 지식을 명확히 구분해 안내하라.',
          '반드시 한국어 JSON으로만 응답하라.',
        ].join('\n'),
        prompt: `
유저 질문: "${rawQuery}"
검색 키워드: "${keyword}"${dateRange ? `\n기간 필터: ${dateRange.label} (${dateRange.afterDate} 이후)` : ''}

[수집된 유튜브 영상 (상위 ${analyzedYt}개 설명란/자막 분석)]
${ytContextText}

[수집된 인벤 커뮤니티 글 (상위 ${analyzedInven}개 본문 분석)]
${invenContextText}

[구글 검색 결과 (${googleResults.length}개)]
${googleContextText}

반환 JSON 스키마:
{
  "headline": "핵심 결론 한 줄",
  "overview": "질문에 대한 핵심 답변 (3~5문장, 구체적인 스킬명·기믹명·세팅명 포함)",
  "highlights": [
    {
      "title": "핵심 박스 제목 (예: 실제 스킬 사이클 / 채용 스킬트리 / 핵심 기믹 요약표)",
      "content": "줄바꿈(\\n)을 활용해 한눈에 복사·참고할 수 있게 작성한 실제 사이클(A → B → C) 또는 스킬트리 목록 또는 줄별 기믹 정리"
    }
  ],
  "steps": [
    {
      "title": "구체적 주제 (예: 오프너 사이클 / 120줄 전멸기 / 핵심 트포·룬)",
      "detail": "실제 스킬명·트포·기믹 파훼법을 포함한 상세 설명 (줄바꿈 활용 가능, 3~6문장)",
      "source": "근거 출처 (예: 유튜브 #1 채널명 / 인벤 글 제목 일부)"
    }
  ],
  "tips": ["실전 팁·주의사항 (구체적 스킬명/패턴명 포함)"],
  "naturalAnswer": "수집된 유튜브·인벤 근거를 토대로 사용자 질문에 사람처럼 자연스럽고 친절하게 풀어 설명하는 상세 답변 (문단 2~4개, 줄바꿈 \\n\\n 사용, 불릿/표가 아니라 로아 고인물 친구가 대화하듯 자연스럽게 이유와 실전 팁까지 연결해서 설명)"
}
`.trim(),
      });
      const raw = Array.isArray(res.data) ? res.data[0] || {} : res.data || {};
      aiSummary = {
        headline: String(raw.headline || `${keyword} 공략 요약`),
        overview: String(raw.overview || ''),
        naturalAnswer: String(raw.naturalAnswer || ''),
        highlights: Array.isArray(raw.highlights)
          ? raw.highlights
              .slice(0, 4)
              .map((h) => ({
                title: String(h?.title || ''),
                content: String(h?.content || ''),
              }))
              .filter((h) => h.content)
          : [],
        steps: Array.isArray(raw.steps)
          ? raw.steps.slice(0, 8).map((st) => ({
              title: String(st?.title || ''),
              detail: String(st?.detail || ''),
              source: String(st?.source || ''),
            }))
          : [],
        tips: Array.isArray(raw.tips) ? raw.tips.slice(0, 6).map(String) : [],
      };
      model = res.model || '';
    } catch {}
  }

  return Response.json({
    ok: true,
    query: rawQuery,
    keyword,
    dateRange,
    model,
    analyzed: { youtube: analyzedYt, inven: analyzedInven, google: googleResults.length },
    aiSummary,
    youtubeVideos,
    communityPosts,
    googleResults,
  });
}
