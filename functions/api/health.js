export async function onRequestGet({ env }) {
  let dbStatus = 'not_bound';

  if (env.DB) {
    try {
      await env.DB.prepare('SELECT 1 AS ok').first();
      dbStatus = 'ok';
    } catch (err) {
      dbStatus = `error: ${err.message}`;
    }
  }

  return Response.json({
    ok: true,
    hasApiKey: Boolean(env.LOSTARK_API_KEY),
    db: dbStatus,
  });
}
