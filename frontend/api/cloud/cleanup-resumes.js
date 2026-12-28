import { callSupabaseRpc, verifyAdminRequest } from '../_cloudHelper.js';

/**
 * Universal 7-day resume auto-deletion endpoint.
 * - Called automatically once per day by Vercel Cron (GET /api/cloud/cleanup-resumes)
 * - Can also be triggered manually by an authenticated admin (POST)
 * - Note: krona_purge_expired_resumes is also invoked opportunistically by cloud RPCs.
 */
export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const cronSecret = process.env.CRON_SECRET || '';
  const authHeader = String(req.headers?.authorization || '');
  const isVercelCron = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);
  const isAdmin = Boolean(verifyAdminRequest(req));

  if (!isVercelCron && !isAdmin) {
    return res.status(401).json({ error: 'Authorization required.' });
  }

  try {
    const result = await callSupabaseRpc('krona_purge_expired_resumes', { p_days: 7 });
    return res.status(200).json({ ok: true, ...result });
  } catch (err) {
    console.error('[cloud cleanup-resumes]', err.message);
    return res.status(502).json({ error: 'Cleanup failed.' });
  }
}
