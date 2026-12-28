import { callSupabaseRpc } from '../_cloudHelper.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
  const email = String(req.query?.email || '').trim().toLowerCase();
  if (!email) return res.status(200).json({ notifications: [] });
  try {
    const rows = await callSupabaseRpc('krona_user_notifications', { p_email: email });
    return res.status(200).json({ notifications: Array.isArray(rows) ? rows : [] });
  } catch (err) {
    console.warn('[cloud notifications]', err.message);
    return res.status(200).json({ notifications: [] });
  }
}
