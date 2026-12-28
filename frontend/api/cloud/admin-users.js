import { callSupabaseRpc, verifyAdminRequest } from '../_cloudHelper.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
  const admin = verifyAdminRequest(req);
  if (!admin) return res.status(401).json({ error: 'Admin authorization required.' });
  try {
    const users = await callSupabaseRpc('krona_admin_users', {});
    return res.status(200).json({ users: Array.isArray(users) ? users : [] });
  } catch (err) {
    console.error('[cloud admin-users]', err.message);
    return res.status(502).json({ error: 'Could not load users from database.' });
  }
}
