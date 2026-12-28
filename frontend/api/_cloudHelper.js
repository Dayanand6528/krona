import crypto from 'node:crypto';

export function getCloudConfig() {
  return {
    supabaseUrl: (process.env.SUPABASE_URL || '').replace(/\/$/, ''),
    anonKey: process.env.SUPABASE_ANON_KEY || '',
    syncSecret: process.env.KRONA_SYNC_SECRET || '',
    tokenSecret: process.env.OTP_SECRET || process.env.KRONA_SYNC_SECRET || '',
  };
}

export async function callSupabaseRpc(fnName, params = {}) {
  const cfg = getCloudConfig();
  if (!cfg.supabaseUrl || !cfg.anonKey || !cfg.syncSecret) {
    throw new Error('Supabase sync environment variables are not configured.');
  }
  const resp = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${cfg.anonKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_secret: cfg.syncSecret, ...params }),
  });
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`Supabase RPC ${fnName} failed (${resp.status}): ${text.slice(0, 200)}`);
  }
  return text ? JSON.parse(text) : null;
}

export function signAdminToken(email) {
  const { tokenSecret } = getCloudConfig();
  const payload = {
    email: String(email || '').toLowerCase(),
    role: 'admin',
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7, // 7 days
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', tokenSecret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyAdminRequest(req) {
  const auth = String(req.headers?.authorization || '');
  if (!auth.startsWith('Bearer ')) return null;
  const tok = auth.slice(7).trim();
  if (!tok.includes('.')) return null;
  const [payloadB64, sigB64] = tok.split('.');
  const { tokenSecret } = getCloudConfig();
  if (!tokenSecret) return null;
  try {
    const expected = crypto.createHmac('sha256', tokenSecret).update(payloadB64).digest();
    const actual = Buffer.from(sigB64 || '', 'base64url');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (payload.role !== 'admin' || !payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function getClientIp(req) {
  const xff = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  const realIp = String(req.headers?.['x-real-ip'] || '').trim();
  return xff || realIp || req.socket?.remoteAddress || 'unknown';
}

export function timingSafeEqualHex(hexA, hexB) {
  try {
    const a = Buffer.from(String(hexA || ''), 'hex');
    const b = Buffer.from(String(hexB || ''), 'hex');
    return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function validateStrongPassword(password) {
  const pw = String(password || '');
  if (pw.length < 8) return { valid: false, error: 'Password must be at least 8 characters long.' };
  if (pw.length > 100) return { valid: false, error: 'Password must be at most 100 characters long.' };
  if (!/[A-Z]/.test(pw)) return { valid: false, error: 'Password must include at least one uppercase letter (A–Z).' };
  if (!/[a-z]/.test(pw)) return { valid: false, error: 'Password must include at least one lowercase letter (a–z).' };
  if (!/[0-9]/.test(pw)) return { valid: false, error: 'Password must include at least one number (0–9).' };
  return { valid: true };
}

export function formatWaitTime(seconds) {
  const s = Math.max(1, Math.ceil(Number(seconds) || 0));
  if (s >= 60) {
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0 ? `${mins} min ${rem} sec` : `${mins} min`;
  }
  return `${s} sec`;
}

// In-memory fallback map if Supabase RPC is momentarily unreachable
const memBuckets = new Map();

function memCheck(key, maxAttempts, windowSec) {
  const now = Date.now();
  const b = memBuckets.get(key);
  if (!b) return { allowed: true, locked: false, attempts: 0, remaining: maxAttempts, retry_after_seconds: 0 };
  if (b.lockedUntil && b.lockedUntil > now) {
    return { allowed: false, locked: true, attempts: b.attempts, remaining: 0, retry_after_seconds: Math.ceil((b.lockedUntil - now) / 1000) };
  }
  if (now - b.windowStart > windowSec * 1000 || (b.lockedUntil && b.lockedUntil <= now)) {
    memBuckets.delete(key);
    return { allowed: true, locked: false, attempts: 0, remaining: maxAttempts, retry_after_seconds: 0 };
  }
  return { allowed: b.attempts < maxAttempts, locked: b.attempts >= maxAttempts, attempts: b.attempts, remaining: Math.max(0, maxAttempts - b.attempts), retry_after_seconds: 0 };
}

function memFail(key, maxAttempts, windowSec, lockSec) {
  const now = Date.now();
  let b = memBuckets.get(key);
  if (!b || now - b.windowStart > windowSec * 1000 || (b.lockedUntil && b.lockedUntil <= now)) {
    b = { attempts: 1, windowStart: now, lockedUntil: null };
  } else {
    b.attempts += 1;
  }
  if (b.attempts >= maxAttempts) {
    b.lockedUntil = now + lockSec * 1000;
  }
  memBuckets.set(key, b);
  return {
    allowed: !b.lockedUntil || b.lockedUntil <= now,
    locked: Boolean(b.lockedUntil && b.lockedUntil > now),
    attempts: b.attempts,
    remaining: Math.max(0, maxAttempts - b.attempts),
    retry_after_seconds: b.lockedUntil ? Math.max(1, Math.ceil((b.lockedUntil - now) / 1000)) : 0,
  };
}

export async function checkRateLimit(key, maxAttempts = 5, windowSec = 900, lockSec = 900) {
  try {
    const res = await callSupabaseRpc('krona_check_rate_limit', {
      p_key: key,
      p_max_attempts: maxAttempts,
      p_window_seconds: windowSec,
      p_lock_seconds: lockSec,
    });
    if (res && typeof res === 'object') return res;
  } catch { /* fallback to memory */ }
  return memCheck(key, maxAttempts, windowSec);
}

export async function recordRateLimitFailure(key, maxAttempts = 5, windowSec = 900, lockSec = 900) {
  try {
    const res = await callSupabaseRpc('krona_record_rate_fail', {
      p_key: key,
      p_max_attempts: maxAttempts,
      p_window_seconds: windowSec,
      p_lock_seconds: lockSec,
    });
    if (res && typeof res === 'object') return res;
  } catch { /* fallback to memory */ }
  return memFail(key, maxAttempts, windowSec, lockSec);
}

export async function resetRateLimit(key) {
  memBuckets.delete(key);
  try {
    await callSupabaseRpc('krona_reset_rate_limit', { p_key: key });
  } catch { /* non-fatal */ }
}
