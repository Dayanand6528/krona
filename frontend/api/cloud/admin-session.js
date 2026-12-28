import crypto from 'node:crypto';
import {
  checkRateLimit,
  formatWaitTime,
  getClientIp,
  recordRateLimitFailure,
  resetRateLimit,
  signAdminToken,
  timingSafeEqualHex,
} from '../_cloudHelper.js';

const ADMIN_EMAIL = 'dayanand6528@gmail.com';
const ADMIN_SALT = 'krona-admin-v2:';
const ADMIN_HASH = 'fab33addc210157ee8521d968cba0c81684bddc8245b7c9d9b6b609247c16c8a';
const MAX_ATTEMPTS = 5;
const WINDOW_SEC = 15 * 60;
const LOCK_SEC = 15 * 60;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const ip = getClientIp(req);
  const rlKey = `admin-login:${ip}`;

  const rl = await checkRateLimit(rlKey, MAX_ATTEMPTS, WINDOW_SEC, LOCK_SEC);
  if (!rl.allowed) {
    const wait = rl.retry_after_seconds || LOCK_SEC;
    res.setHeader('Retry-After', String(wait));
    return res.status(429).json({
      error: `Too many failed admin login attempts. Please wait ${formatWaitTime(wait)}.`,
      retry_after_seconds: wait,
    });
  }

  const computed = crypto.createHash('sha256').update(ADMIN_SALT + password).digest('hex');
  if (email !== ADMIN_EMAIL || !timingSafeEqualHex(computed, ADMIN_HASH)) {
    const fail = await recordRateLimitFailure(rlKey, MAX_ATTEMPTS, WINDOW_SEC, LOCK_SEC);
    if (fail.locked) {
      const wait = fail.retry_after_seconds || LOCK_SEC;
      res.setHeader('Retry-After', String(wait));
      return res.status(429).json({
        error: `Too many failed admin login attempts. Locked for ${formatWaitTime(wait)}.`,
        retry_after_seconds: wait,
      });
    }
    return res.status(email !== ADMIN_EMAIL ? 403 : 401).json({
      error: `Invalid admin credentials. ${fail.remaining} attempt${fail.remaining === 1 ? '' : 's'} remaining.`,
      remaining_attempts: fail.remaining,
    });
  }

  await resetRateLimit(rlKey);
  return res.status(200).json({ admin_token: signAdminToken(email) });
}
