import crypto from 'node:crypto';
import { signAdminToken } from '../_cloudHelper.js';

const ADMIN_EMAIL = 'dayanand6528@gmail.com';
const ADMIN_SALT = 'krona-admin-v2:';
const ADMIN_HASH = 'fab33addc210157ee8521d968cba0c81684bddc8245b7c9d9b6b609247c16c8a';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  if (email !== ADMIN_EMAIL) return res.status(403).json({ error: 'Not authorized.' });
  const computed = crypto.createHash('sha256').update(ADMIN_SALT + password).digest('hex');
  if (computed !== ADMIN_HASH) return res.status(401).json({ error: 'Invalid admin credentials.' });
  return res.status(200).json({ admin_token: signAdminToken(email) });
}
