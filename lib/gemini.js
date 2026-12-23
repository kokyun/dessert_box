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

export async function callGemini(env, { system, prompt, json = false, temperature = 0.25 }) {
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
      if (json) {
        const cleaned = text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        return { model, data: JSON.parse(cleaned), raw: text };
      }
      return { model, text };
    }
    lastError = new Error(data.error?.message || `Gemini HTTP ${res.status}`);
  }

  throw lastError || new Error('Gemini API 호출 실패');
}
