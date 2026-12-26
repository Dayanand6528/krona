const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { z } = require('zod');
const { getDb, createNotification, logAudit } = require('../db');
const { UPLOADS_DIR } = require('../config');
const { signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Enter a valid email address').max(255),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

router.post('/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { name, email, password } = parsed.data;
  const db = getDb();
  const existing = db.prepare('SELECT user_id FROM users WHERE email = ?').get(email.toLowerCase());
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const hash = bcrypt.hashSync(password, 10);
  const info = db.prepare(
    'INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?)'
  ).run(name, email.toLowerCase(), hash, 'candidate', 'active');
  const userId = Number(info.lastInsertRowid);

  db.prepare('INSERT OR IGNORE INTO profiles (user_id) VALUES (?)').run(userId);
  createNotification(
    userId,
    'Welcome to KRONA',
    'Upload your PDF or DOCX resume to receive an explainable readiness score and ranked role matches.',
    'success'
  );
  logAudit(userId, 'USER_REGISTERED', 'user', userId, `Registered ${email.toLowerCase()}`);

  const user = db.prepare('SELECT user_id, name, email, role, status, created_at FROM users WHERE user_id = ?').get(userId);
  const token = signToken(user);
  res.status(201).json({ token, user });
});

router.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide a valid email and password.' });
  }
  const { email, password } = parsed.data;
  const db = getDb();
  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
  if (!userRow || !userRow.password_hash || !bcrypt.compareSync(password, userRow.password_hash)) {
    if (userRow) {
      logAudit(userRow.user_id, 'USER_LOGIN_FAILED', 'user', userRow.user_id, `Failed sign-in attempt for ${email.toLowerCase()}`);
    }
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  if (userRow.status === 'suspended') {
    logAudit(userRow.user_id, 'USER_LOGIN_BLOCKED', 'user', userRow.user_id, `Suspended account sign-in blocked: ${email.toLowerCase()}`);
    return res.status(403).json({ error: 'Account suspended. Contact an administrator.' });
  }

  const user = {
    user_id: userRow.user_id,
    name: userRow.name,
    email: userRow.email,
    role: userRow.role,
    status: userRow.status,
    created_at: userRow.created_at,
  };
  logAudit(user.user_id, 'USER_LOGIN', 'user', user.user_id, `${user.name} (${user.email}) signed in`);
  const token = signToken(user);
  res.json({ token, user });
});

router.post('/logout', (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const jwt = require('jsonwebtoken');
      const { JWT_SECRET } = require('../config');
      const payload = jwt.verify(authHeader.slice(7), JWT_SECRET);
      if (payload?.sub) {
        logAudit(Number(payload.sub), 'USER_LOGOUT', 'user', Number(payload.sub), `Signed out (${payload.email || ''})`);
      }
    }
  } catch {
    // Ignore expired/missing token on logout
  }
  res.json({ message: 'Logged out successfully.' });
});

router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const unreadCount = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0').get(req.user.user_id).c;
  res.json({ user: req.user, unread_notifications: unreadCount });
});

router.post('/forgot-password', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) return res.status(400).json({ error: 'Email is required.' });
  const db = getDb();
  const user = db.prepare('SELECT user_id FROM users WHERE email = ?').get(email);
  // In local offline mode (no external SMTP), return reset token directly for testing
  let localResetToken = null;
  if (user) {
    localResetToken = crypto.randomBytes(20).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(localResetToken).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.prepare('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
      user.user_id,
      tokenHash,
      expiresAt
    );
  }
  res.json({
    message: 'If an account matches that email, a password reset link has been generated (local offline mode).',
    local_reset_token: localResetToken,
  });
});

router.post('/reset-password', (req, res) => {
  const token = String(req.body?.token || '').trim();
  const newPassword = String(req.body?.password || '');
  if (!token || newPassword.length < 6) {
    return res.status(400).json({ error: 'Valid reset token and password (min 6 characters) are required.' });
  }
  const db = getDb();
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const row = db.prepare(
    'SELECT * FROM password_resets WHERE token_hash = ? AND used = 0 ORDER BY reset_id DESC LIMIT 1'
  ).get(tokenHash);
  if (!row || new Date(row.expires_at) < new Date()) {
    return res.status(400).json({ error: 'Reset token is invalid or has expired.' });
  }
  const hash = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE user_id = ?').run(hash, row.user_id);
  db.prepare('UPDATE password_resets SET used = 1 WHERE reset_id = ?').run(row.reset_id);
  logAudit(row.user_id, 'PASSWORD_RESET', 'user', row.user_id, 'Password reset completed');
  res.json({ message: 'Password updated successfully. You can now log in.' });
});

router.post('/change-password', requireAuth, (req, res) => {
  const currentPassword = String(req.body?.current_password || '');
  const newPassword = String(req.body?.new_password || '');
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }
  const db = getDb();
  const userRow = db.prepare('SELECT password_hash FROM users WHERE user_id = ?').get(req.user.user_id);
  if (!userRow || !bcrypt.compareSync(currentPassword, userRow.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE user_id = ?').run(
    bcrypt.hashSync(newPassword, 10),
    req.user.user_id
  );
  logAudit(req.user.user_id, 'PASSWORD_CHANGED', 'user', req.user.user_id, `${req.user.email} changed their password`);
  res.json({ message: 'Password changed successfully.' });
});

router.delete('/account', requireAuth, (req, res) => {
  const db = getDb();
  const userId = req.user.user_id;
  const userEmail = req.user.email;
  const resumes = db.prepare('SELECT file_path FROM resumes WHERE user_id = ?').all(userId);
  for (const r of resumes) {
    if (r.file_path) {
      const fullPath = path.join(UPLOADS_DIR, path.basename(r.file_path));
      if (fs.existsSync(fullPath)) {
        try { fs.unlinkSync(fullPath); } catch { /* ignore */ }
      }
    }
  }
  logAudit(null, 'ACCOUNT_DELETED', 'user', userId, `Account permanently deleted: ${userEmail}`);
  db.prepare('DELETE FROM users WHERE user_id = ?').run(userId);
  res.json({ message: 'Your account and associated resumes have been permanently deleted.' });
});

module.exports = router;
