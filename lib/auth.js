const COOKIE_NAME = 'laorskt_admin';
const SESSION_COOKIE_NAME = 'laorskt_session';
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// 브라우저 표준 최대 쿠키 유지 기간(400일) — /api/auth/me 호출 시마다 갱신되어 기간 한정 없는 자동로그인 유지
const SESSION_MAX_AGE_SEC = 400 * 24 * 60 * 60;

function getCredentials(env) {
  return {
    id: env?.ADMIN_ID || 'admin',
    password: env?.ADMIN_PASSWORD || '1234',
    secret: env?.AUTH_SECRET || 'laorskt-local-admin-secret-change-in-prod',
  };
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function signValue(value, secret) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(value));
  return toHex(sig);
}

export function generateRandomHex(bytes = 24) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

export async function hashPassword(password, salt) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(password || '')),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: 50000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return toHex(bits);
}

export async function verifyPassword(password, salt, expectedHash) {
  const actual = await hashPassword(password, salt);
  return actual === expectedHash;
}

export function verifyCredentials(env, id, password) {
  const creds = getCredentials(env);
  return String(id || '') === creds.id && String(password || '') === creds.password;
}

export async function createAdminCookie(env) {
  const { secret } = getCredentials(env);
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = `admin.${exp}`;
  const sig = await signValue(payload, secret);
  const token = `${payload}.${sig}`;
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(TOKEN_TTL_MS / 1000)}`;
}

export function clearAdminCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function buildSessionCookie(token) {
  return `${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SEC}`;
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = v;
  }
  return out;
}

export function getSessionTokenFromRequest(request) {
  const cookies = parseCookies(request?.headers?.get('cookie') || '');
  return cookies[SESSION_COOKIE_NAME] || null;
}

export async function createUserSession(db, userId) {
  const token = generateRandomHex(32);
  await db
    .prepare('INSERT INTO user_sessions (token, user_id) VALUES (?, ?)')
    .bind(token, userId)
    .run();
  return token;
}

export async function deleteUserSession(db, request) {
  const token = getSessionTokenFromRequest(request);
  if (!token || !db) return;
  await db.prepare('DELETE FROM user_sessions WHERE token = ?').bind(token).run();
}

export async function getCurrentUser(request, env) {
  const db = env?.DB;
  if (!db) return null;
  const token = getSessionTokenFromRequest(request);
  if (!token) return null;
  try {
    const row = await db
      .prepare(
        `SELECT u.id, u.username, u.member_id, u.is_admin, COALESCE(u.is_private, 0) AS is_private,
                m.nickname AS member_nickname, m.main_character_name
         FROM user_sessions s
         JOIN users u ON u.id = s.user_id
         LEFT JOIN members m ON m.id = u.member_id
         WHERE s.token = ?
         LIMIT 1`
      )
      .bind(token)
      .first();
    if (!row) return null;
    return {
      id: row.id,
      username: row.username,
      member_id: row.member_id,
      member_nickname: row.member_nickname || '',
      main_character_name: row.main_character_name || '',
      is_admin: Boolean(row.is_admin),
      is_private: Boolean(row.is_private),
      sessionToken: token,
    };
  } catch {
    return null;
  }
}

export async function isAdminRequest(request, env) {
  try {
    const cookies = parseCookies(request?.headers?.get('cookie') || '');
    const token = cookies[COOKIE_NAME];
    if (token) {
      const parts = token.split('.');
      if (parts.length === 3) {
        const [role, expStr, sig] = parts;
        const exp = Number(expStr);
        if (role === 'admin' && exp && Date.now() <= exp) {
          const { secret } = getCredentials(env);
          const expected = await signValue(`${role}.${expStr}`, secret);
          if (sig === expected) return true;
        }
      }
    }
    const user = await getCurrentUser(request, env);
    return Boolean(user?.is_admin);
  } catch {
    return false;
  }
}
