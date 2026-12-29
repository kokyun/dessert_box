const LOSTARK_API_BASE = 'https://developer-lostark.game.onstove.com';

async function fetchMarketPrice(apiKey, itemName) {
  try {
    const res = await fetch(`${LOSTARK_API_BASE}/markets/items`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        authorization: `bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        CategoryCode: 50000,
        ItemName: itemName,
        PageNo: 1,
        Sort: 'CURRENT_MIN_PRICE',
        SortCondition: 'ASC',
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const item = (data?.Items || []).find((x) => x.Name === itemName) || data?.Items?.[0];
    if (!item) return null;
    return {
      name: item.Name,
      minPrice: Number(item.CurrentMinPrice || 0),
      avgPrice: Number(item.YDayAvgPrice || 0),
      recentPrice: Number(item.RecentPrice || 0),
    };
  } catch {
    return null;
  }
}

export async function onRequestGet({ env }) {
  const apiKey = env?.LOSTARK_API_KEY;
  let accCore = { name: '장신구 마력핵', minPrice: 239, avgPrice: 253, recentPrice: 239, fallback: true };
  let relicCore = { name: '보구 마력핵', minPrice: 683, avgPrice: 719, recentPrice: 685, fallback: true };

  if (apiKey) {
    const [a, r] = await Promise.all([
      fetchMarketPrice(apiKey, '장신구 마력핵'),
      fetchMarketPrice(apiKey, '보구 마력핵'),
    ]);
    if (a?.minPrice > 0) accCore = { ...a, fallback: false };
    if (r?.minPrice > 0) relicCore = { ...r, fallback: false };
  }

  return Response.json({
    ok: true,
    updatedAt: new Date().toISOString(),
    accessory: {
      core: accCore,
      rerollGold: 50000,
    },
    relic: {
      core: relicCore,
      rerollGold: 150000,
    },
  });
}
