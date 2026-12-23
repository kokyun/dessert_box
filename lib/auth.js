const COOKIE_NAME = 'laorskt_admin';
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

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

export async function isAdminRequest(request, env) {
  try {
    const cookies = parseCookies(request?.headers?.get('cookie') || '');
    const token = cookies[COOKIE_NAME];
    if (!token) return false;
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const [role, expStr, sig] = parts;
    if (role !== 'admin') return false;
    const exp = Number(expStr);
    if (!exp || Date.now() > exp) return false;

    const { secret } = getCredentials(env);
    const expected = await signValue(`${role}.${expStr}`, secret);
    return sig === expected;
  } catch {
    return false;
  }
}
