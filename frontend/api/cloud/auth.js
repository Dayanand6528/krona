import crypto from 'node:crypto';
import {
  callSupabaseRpc,
  checkRateLimit,
  formatWaitTime,
  getClientIp,
  recordRateLimitFailure,
  resetRateLimit,
  signAdminToken,
  timingSafeEqualHex,
  validateStrongPassword,
} from '../_cloudHelper.js';

const SALT = 'krona-admin-v2:';
const MAX_LOGIN_ATTEMPTS = 5;
const MAX_IP_ATTEMPTS = 20;
const WINDOW_SEC = 15 * 60;
const LOCK_SEC = 15 * 60;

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
    const ip = getClientIp(req);

    if (mode === 'register') {
      if (!email || !name || name.length < 2) {
        return res.status(400).json({ error: 'Please enter a valid name and email address.' });
      }
      const pwCheck = validateStrongPassword(password);
      if (!pwCheck.valid) {
        return res.status(400).json({ error: pwCheck.error });
      }
      const regRlKey = `register:ip:${ip}`;
      const regRl = await checkRateLimit(regRlKey, 10, WINDOW_SEC, LOCK_SEC);
      if (!regRl.allowed) {
        res.setHeader('Retry-After', String(regRl.retry_after_seconds || LOCK_SEC));
        return res.status(429).json({
          error: `Too many registration attempts. Please try again in ${formatWaitTime(regRl.retry_after_seconds)}.`,
          retry_after_seconds: regRl.retry_after_seconds,
        });
      }
      await recordRateLimitFailure(regRlKey, 10, WINDOW_SEC, LOCK_SEC);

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
      const emailIpKey = `login:${email}:${ip}`;
      const ipKey = `login:ip:${ip}`;

      const [acctCheck, ipCheck] = await Promise.all([
        checkRateLimit(emailIpKey, MAX_LOGIN_ATTEMPTS, WINDOW_SEC, LOCK_SEC),
        checkRateLimit(ipKey, MAX_IP_ATTEMPTS, WINDOW_SEC, LOCK_SEC),
      ]);
      if (!acctCheck.allowed || !ipCheck.allowed) {
        const wait = Math.max(acctCheck.retry_after_seconds || 0, ipCheck.retry_after_seconds || 0, 60);
        res.setHeader('Retry-After', String(wait));
        return res.status(429).json({
          error: `Too many failed sign-in attempts. Please wait ${formatWaitTime(wait)} before trying again.`,
          retry_after_seconds: wait,
        });
      }

      const u = await callSupabaseRpc('krona_get_user_for_login', { p_email: email });
      if (!u || !u.password_hash) {
        return res.status(404).json({ error: 'Not found in cloud database.' });
      }
      if (!timingSafeEqualHex(u.password_hash, hashPw(password))) {
        const [failAcct] = await Promise.all([
          recordRateLimitFailure(emailIpKey, MAX_LOGIN_ATTEMPTS, WINDOW_SEC, LOCK_SEC),
          recordRateLimitFailure(ipKey, MAX_IP_ATTEMPTS, WINDOW_SEC, LOCK_SEC),
        ]);
        if (failAcct.locked) {
          const wait = failAcct.retry_after_seconds || LOCK_SEC;
          res.setHeader('Retry-After', String(wait));
          return res.status(429).json({
            error: `Account temporarily locked after ${MAX_LOGIN_ATTEMPTS} failed attempts. Please wait ${formatWaitTime(wait)}.`,
            retry_after_seconds: wait,
          });
        }
        const remMsg = failAcct.remaining <= 2
          ? ` ${failAcct.remaining} attempt${failAcct.remaining === 1 ? '' : 's'} remaining before temporary lockout.`
          : '';
        return res.status(401).json({
          error: `Invalid email or password.${remMsg}`,
          remaining_attempts: failAcct.remaining,
        });
      }
      if (u.status === 'suspended') {
        return res.status(403).json({ error: 'This account is suspended.' });
      }

      await resetRateLimit(emailIpKey);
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
