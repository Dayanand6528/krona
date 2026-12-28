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
