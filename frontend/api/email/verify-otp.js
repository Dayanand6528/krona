import { verifyChallenge } from '../_emailHelper.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const check = verifyChallenge({
      email: body.email,
      purpose: body.purpose,
      code: body.code,
      challenge: body.challenge,
    });
    if (!check.valid) return res.status(400).json({ error: check.error });
    return res.status(200).json({ verified: true });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Verification failed.' });
  }
}
