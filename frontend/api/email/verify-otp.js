import { verifyChallenge } from '../_emailHelper.js';
import {
  checkRateLimit,
  formatWaitTime,
  getClientIp,
  recordRateLimitFailure,
  resetRateLimit,
} from '../_cloudHelper.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const email = String(body.email || '').trim().toLowerCase();
    const purpose = String(body.purpose || 'login_otp').trim();
    const ip = getClientIp(req);
    const rlKey = `otp-verify:${purpose}:${email}:${ip}`;

    const rl = await checkRateLimit(rlKey, 5, 15 * 60, 15 * 60);
    if (!rl.allowed) {
      const wait = rl.retry_after_seconds || 900;
      res.setHeader('Retry-After', String(wait));
      return res.status(429).json({
        error: `Too many incorrect verification attempts. Please wait ${formatWaitTime(wait)}.`,
        retry_after_seconds: wait,
      });
    }

    const check = verifyChallenge({
      email: body.email,
      purpose: body.purpose,
      code: body.code,
      challenge: body.challenge,
    });
    if (!check.valid) {
      const fail = await recordRateLimitFailure(rlKey, 5, 15 * 60, 15 * 60);
      if (fail.locked) {
        const wait = fail.retry_after_seconds || 900;
        res.setHeader('Retry-After', String(wait));
        return res.status(429).json({
          error: `Too many incorrect verification attempts. Locked for ${formatWaitTime(wait)}.`,
          retry_after_seconds: wait,
        });
      }
      return res.status(400).json({ error: check.error, remaining_attempts: fail.remaining });
    }
    await resetRateLimit(rlKey);
    return res.status(200).json({ verified: true });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Verification failed.' });
  }
}
