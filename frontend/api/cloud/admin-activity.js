import { callSupabaseRpc, verifyAdminRequest } from '../_cloudHelper.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
  const admin = verifyAdminRequest(req);
  if (!admin) return res.status(401).json({ error: 'Admin authorization required.' });
  try {
    const limit = Math.min(500, Math.max(10, Number(req.query?.limit) || 250));
    const logs = await callSupabaseRpc('krona_admin_activity', { p_limit: limit });
    const users = await callSupabaseRpc('krona_admin_users', {});
    return res.status(200).json({
      logs: Array.isArray(logs) ? logs : [],
      users: (Array.isArray(users) ? users : []).map((u) => ({
        user_id: u.user_id,
        name: u.name,
        email: u.email,
        role: u.role,
      })),
    });
  } catch (err) {
    console.error('[cloud admin-activity]', err.message);
    return res.status(502).json({ error: 'Could not load activity from database.' });
  }
}
