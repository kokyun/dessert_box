// 로스트아크 인벤 직업게시판 공식 ID 매핑 (3추: ?my=chuchu)
export const INVEN_CLASS_BOARDS = {
  워로드: 5339,
  인파이터: 5340,
  버서커: 5341,
  배틀마스터: 5342,
  디스트로이어: 5343,
  기공사: 5344,
  데빌헌터: 5345,
  아르카나: 5346,
  호크아이: 5347,
  서머너: 5348,
  블래스터: 5349,
  바드: 5350,
  창술사: 5434,
  블레이드: 5497,
  데모닉: 5498,
  홀리나이트: 5558,
  스카우터: 5631,
  리퍼: 5647,
  건슬링어: 5708,
  스트라이커: 5709,
  소서리스: 5770,
  도화가: 5861,
  기상술사: 5862,
  슬레이어: 5995,
  소울이터: 5996,
  브레이커: 6155,
  환수사: 6334,
  발키리: 6335,
  가디언나이트: 6469,
  차원술사: 6543,
  트레이서: 6591,
};

function cleanText(raw) {
  return String(raw || '')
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

export async function fetchInvenChuchuTitles(className, limit = 8) {
  const boardId = INVEN_CLASS_BOARDS[className];
  if (!boardId) return { boardUrl: '', titles: [] };
  const boardUrl = `https://www.inven.co.kr/board/lostark/${boardId}?my=chuchu`;
  try {
    const res = await fetch(boardUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; gansik-storage/1.0)',
      },
    });
    if (!res.ok) return { boardUrl, titles: [] };
    const html = await res.text();
    const titles = [];
    const seen = new Set();
    for (const m of html.matchAll(/class="subject-link"[^>]*>([\s\S]*?)<\/a>/g)) {
      const t = cleanText(m[1]);
      if (!t || seen.has(t)) continue;
      // 공지성 글이나 너무 짧은 글 제외
      if (/^\[공지\]/.test(t) || t.length < 3) continue;
      seen.add(t);
      titles.push(t);
      if (titles.length >= limit) break;
    }
    return { boardUrl, titles };
  } catch {
    return { boardUrl, titles: [] };
  }
}

export async function fetchInvenByClasses(classNames, limitPerClass = 6) {
  const unique = [...new Set((classNames || []).filter((c) => INVEN_CLASS_BOARDS[c]))];
  const entries = await Promise.all(
    unique.map(async (cls) => {
      const data = await fetchInvenChuchuTitles(cls, limitPerClass);
      return [cls, data];
    })
  );
  return Object.fromEntries(entries);
}
