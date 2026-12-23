const LOSTARK_API_BASE = 'https://developer-lostark.game.onstove.com';

export async function onRequestGet({ params, env }) {
  const rawName = params.name;
  if (!rawName) {
    return Response.json({ error: '캐릭터명이 필요합니다.' }, { status: 400 });
  }

  if (!env.LOSTARK_API_KEY) {
    return Response.json(
      { error: '서버에 LOSTARK_API_KEY가 설정되지 않았습니다.' },
      { status: 500 }
    );
  }

  const characterName = decodeURIComponent(rawName).trim();
  const url = `${LOSTARK_API_BASE}/characters/${encodeURIComponent(characterName)}/siblings`;

  try {
    const res = await fetch(url, {
      headers: {
        accept: 'application/json',
        authorization: `bearer ${env.LOSTARK_API_KEY}`,
      },
    });

    if (!res.ok) {
      const text = await res.text();
      return Response.json(
        { error: '로스트아크 API 요청 실패', status: res.status, detail: text },
        { status: res.status }
      );
    }

    const data = await res.json();
    if (!data) {
      return Response.json({ error: '캐릭터를 찾을 수 없습니다.' }, { status: 404 });
    }

    return Response.json({ characterName, siblings: data });
  } catch (err) {
    return Response.json(
      { error: 'API 프록시 오류', detail: err.message },
      { status: 502 }
    );
  }
}
