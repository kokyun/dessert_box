const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-flash-lite-latest',
  'gemini-3-flash-preview',
  'gemini-flash-latest',
];

export function requireGeminiKey(env) {
  return env?.GEMINI_API_KEY ? String(env.GEMINI_API_KEY).trim() : null;
}

async function logAiUsage(env, { feature, model, usage }) {
  const db = env?.DB;
  if (!db) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS ai_usage_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          feature TEXT NOT NULL DEFAULT 'general',
          model TEXT NOT NULL DEFAULT '',
          prompt_tokens INTEGER NOT NULL DEFAULT 0,
          output_tokens INTEGER NOT NULL DEFAULT 0,
          total_tokens INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`
      )
      .run();
    const pt = Number(usage?.promptTokenCount || 0);
    const ot = Number(usage?.candidatesTokenCount || 0);
    const tt = Number(usage?.totalTokenCount || pt + ot);
    await db
      .prepare(
        `INSERT INTO ai_usage_logs (feature, model, prompt_tokens, output_tokens, total_tokens)
         VALUES (?, ?, ?, ?, ?)`
      )
      .bind(String(feature || 'general'), String(model || ''), pt, ot, tt)
      .run();
  } catch {}
}

export async function callGemini(env, { system, prompt, json = false, temperature = 0.25, feature = 'general' }) {
  const apiKey = requireGeminiKey(env);
  if (!apiKey) {
    throw new Error('서버에 GEMINI_API_KEY가 설정되지 않았습니다.');
  }

  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature,
      ...(json ? { responseMimeType: 'application/json' } : {}),
    },
  };
  if (system) {
    body.systemInstruction = { parts: [{ text: system }] };
  }

  let lastError = null;
  for (const model of DEFAULT_MODELS) {
    const res = await fetch(`${GEMINI_BASE}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      if (!text) {
        lastError = new Error('AI 응답이 비어 있습니다.');
        continue;
      }
      await logAiUsage(env, { feature, model, usage: data.usageMetadata });
      if (json) {
        const cleaned = text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        return { model, data: JSON.parse(cleaned), raw: text, usage: data.usageMetadata || null };
      }
      return { model, text, usage: data.usageMetadata || null };
    }
    lastError = new Error(data.error?.message || `Gemini HTTP ${res.status}`);
  }

  throw lastError || new Error('Gemini API 호출 실패');
}
