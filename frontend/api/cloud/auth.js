import crypto from 'node:crypto';
import { callSupabaseRpc, signAdminToken } from '../_cloudHelper.js';

const SALT = 'krona-admin-v2:';

function hashPw(pw) {
  return crypto.createHash('sha256').update(SALT + String(pw || '')).digest('hex');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const mode = body.mode;
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const name = String(body.name || '').trim();

    if (mode === 'register') {
      if (!email || !name || password.length < 6) {
        return res.status(400).json({ error: 'Valid name, email, and password (min 6 chars) required.' });
      }
      const result = await callSupabaseRpc('krona_register_user', {
        p_email: email,
        p_name: name,
        p_password_hash: hashPw(password),
      });
      if (result?.exists) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      return res.status(201).json({ user: result });
    }

    if (mode === 'login') {
      const u = await callSupabaseRpc('krona_get_user_for_login', { p_email: email });
      if (!u || !u.password_hash) {
        return res.status(404).json({ error: 'Not found in cloud database.' });
      }
      if (u.password_hash !== hashPw(password)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
      if (u.status === 'suspended') {
        return res.status(403).json({ error: 'This account is suspended.' });
      }
      const { password_hash: _, ...safe } = u;
      return res.status(200).json({
        user: safe,
        admin_token: safe.role === 'admin' ? signAdminToken(safe.email) : null,
      });
    }

    return res.status(400).json({ error: 'Invalid mode.' });
  } catch (err) {
    console.error('[cloud auth]', err.message);
    return res.status(502).json({ error: 'Database unavailable.' });
  }
}
