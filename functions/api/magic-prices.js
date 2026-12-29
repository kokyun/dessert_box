import { isAdminRequest } from '../../lib/auth.js';
import { requireDb } from '../../lib/store.js';

const LOSTARK_API_BASE = 'https://developer-lostark.game.onstove.com';

async function ensureConfigTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS magic_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        accessory_reroll INTEGER NOT NULL DEFAULT 50000,
        relic_reroll INTEGER NOT NULL DEFAULT 150000,
        updated_at TEXT DEFAULT (datetime('now'))
      )`
    )
    .run();
  await db
    .prepare(`INSERT OR IGNORE INTO magic_config (id, accessory_reroll, relic_reroll) VALUES (1, 50000, 150000)`)
    .run();
}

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

  let accReroll = 50000;
  let relReroll = 150000;
  const db = requireDb(env);
  if (db) {
    try {
      await ensureConfigTable(db);
      const cfg = await db.prepare('SELECT accessory_reroll, relic_reroll FROM magic_config WHERE id = 1').first();
      if (cfg) {
        accReroll = Number(cfg.accessory_reroll || 50000);
        relReroll = Number(cfg.relic_reroll || 150000);
      }
    } catch {}
  }

  return Response.json({
    ok: true,
    updatedAt: new Date().toISOString(),
    accessory: {
      core: accCore,
      rerollGold: accReroll,
    },
    relic: {
      core: relicCore,
      rerollGold: relReroll,
    },
  });
}

export async function onRequestPost({ env, request }) {
  const isAdmin = await isAdminRequest(request, env);
  if (!isAdmin) {
    return Response.json({ error: '관리자만 기준 가격을 변경할 수 있습니다.' }, { status: 401 });
  }
  const db = requireDb(env);
  if (!db) return Response.json({ error: 'DB가 연결되지 않았습니다.' }, { status: 503 });

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '잘못된 요청입니다.' }, { status: 400 });
  }

  await ensureConfigTable(db);
  const accReroll = Math.max(0, Number(body.accessory_reroll) || 50000);
  const relReroll = Math.max(0, Number(body.relic_reroll) || 150000);
  await db
    .prepare(`UPDATE magic_config SET accessory_reroll = ?, relic_reroll = ?, updated_at = datetime('now') WHERE id = 1`)
    .bind(accReroll, relReroll)
    .run();

  return Response.json({ ok: true, accessory_reroll: accReroll, relic_reroll: relReroll });
}
