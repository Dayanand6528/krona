const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const { getDb, createNotification, logAudit } = require('../db');
const { UPLOADS_DIR } = require('../config');
const { signToken, requireAuth } = require('../middleware/auth');
const {
  isSmtpConfigured,
  validateGenuineEmail,
  generateOtpCode,
  hashOtpCode,
  maskEmail,
  sendOtpEmail,
  sendLoginAlertEmail,
  sendWelcomeEmail,
} = require('../services/emailService');

const router = express.Router();

const OTP_TTL_MINUTES = 10;
const MAX_OTP_ATTEMPTS = 5;
const LOGIN_MAX_FAILS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const loginFailures = new Map();

function checkLocalLoginLock(key) {
  const now = Date.now();
  const entry = loginFailures.get(key);
  if (!entry) return { allowed: true, remaining: LOGIN_MAX_FAILS, retryAfterSec: 0 };
  if (entry.lockedUntil && entry.lockedUntil > now) {
    return { allowed: false, remaining: 0, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  if (now - entry.windowStart > LOGIN_WINDOW_MS || (entry.lockedUntil && entry.lockedUntil <= now)) {
    loginFailures.delete(key);
    return { allowed: true, remaining: LOGIN_MAX_FAILS, retryAfterSec: 0 };
  }
  return { allowed: entry.attempts < LOGIN_MAX_FAILS, remaining: Math.max(0, LOGIN_MAX_FAILS - entry.attempts), retryAfterSec: 0 };
}

function recordLocalLoginFail(key) {
  const now = Date.now();
  let entry = loginFailures.get(key);
  if (!entry || now - entry.windowStart > LOGIN_WINDOW_MS || (entry.lockedUntil && entry.lockedUntil <= now)) {
    entry = { attempts: 1, windowStart: now, lockedUntil: null };
  } else {
    entry.attempts += 1;
  }
  if (entry.attempts >= LOGIN_MAX_FAILS) entry.lockedUntil = now + LOGIN_WINDOW_MS;
  loginFailures.set(key, entry);
  return {
    locked: Boolean(entry.lockedUntil && entry.lockedUntil > now),
    remaining: Math.max(0, LOGIN_MAX_FAILS - entry.attempts),
    retryAfterSec: entry.lockedUntil ? Math.ceil((entry.lockedUntil - now) / 1000) : 0,
  };
}

function formatWait(seconds) {
  const s = Math.max(1, Math.ceil(seconds));
  if (s >= 60) {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return r > 0 ? `${m} min ${r} sec` : `${m} min`;
  }
  return `${s} sec`;
}

const strongPasswordSchema = z.string()
  .min(8, 'Password must be at least 8 characters')
  .max(100)
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number');

const loginIpLimiter = rateLimit({
  windowMs: LOGIN_WINDOW_MS,
  max: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many failed login attempts from this network. Please wait 15 minutes.' },
});

const otpIpLimiter = rateLimit({
  windowMs: LOGIN_WINDOW_MS,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification code requests. Please wait a few minutes.' },
});

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Enter a valid email address').max(255),
  password: strongPasswordSchema,
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code sent to your email'),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

function createAndStoreOtp(email, purpose) {
  const db = getDb();
  const cleanEmail = email.toLowerCase();
  const code = generateOtpCode();
  const codeHash = hashOtpCode(cleanEmail, purpose, code);
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString();
  // Invalidate older unused codes for this email & purpose
  db.prepare('UPDATE email_otps SET used = 1 WHERE email = ? AND purpose = ? AND used = 0').run(cleanEmail, purpose);
  db.prepare(
    'INSERT INTO email_otps (email, purpose, code_hash, expires_at) VALUES (?, ?, ?, ?)'
  ).run(cleanEmail, purpose, codeHash, expiresAt);
  return { code, expiresAt };
}

function verifyStoredOtp(email, purpose, code) {
  const db = getDb();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const row = db.prepare(
    'SELECT * FROM email_otps WHERE email = ? AND purpose = ? AND used = 0 ORDER BY otp_id DESC LIMIT 1'
  ).get(cleanEmail, purpose);

  if (!row) {
    return { valid: false, error: 'No active verification code found. Please request a new code.' };
  }
  if (new Date(row.expires_at) < new Date()) {
    db.prepare('UPDATE email_otps SET used = 1 WHERE otp_id = ?').run(row.otp_id);
    return { valid: false, error: 'This code has expired. Please request a new code.' };
  }
  if (row.attempts >= MAX_OTP_ATTEMPTS) {
    db.prepare('UPDATE email_otps SET used = 1 WHERE otp_id = ?').run(row.otp_id);
    return { valid: false, error: 'Too many incorrect attempts. Please request a new code.' };
  }

  const expectedHash = hashOtpCode(cleanEmail, purpose, String(code || '').trim());
  const a = Buffer.from(row.code_hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  const match = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!match) {
    db.prepare('UPDATE email_otps SET attempts = attempts + 1 WHERE otp_id = ?').run(row.otp_id);
    const left = Math.max(0, MAX_OTP_ATTEMPTS - (row.attempts + 1));
    return { valid: false, error: `Incorrect code. ${left} attempt${left === 1 ? '' : 's'} remaining.` };
  }

  db.prepare('UPDATE email_otps SET used = 1 WHERE otp_id = ?').run(row.otp_id);
  return { valid: true };
}

// POST /api/auth/send-signup-otp
router.post('/send-signup-otp', otpIpLimiter, async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim() || 'there';
    const check = await validateGenuineEmail(req.body?.email);
    if (!check.valid) return res.status(400).json({ error: check.error });
    const email = check.email;

    const db = getDb();
    if (db.prepare('SELECT user_id FROM users WHERE email = ?').get(email)) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
    }
    if (!isSmtpConfigured()) {
      return res.status(503).json({ error: 'SMTP email service is not configured on the server.' });
    }

    const { code } = createAndStoreOtp(email, 'verify_signup');
    await sendOtpEmail({ to: email, name, code, purpose: 'verify_signup' });
    logAudit(null, 'SIGNUP_OTP_SENT', 'email', email, `Verification code sent to ${maskEmail(email)}`);

    res.json({
      message: `A 6-digit verification code has been sent to ${maskEmail(email)}. Please check your inbox (and spam folder).`,
      masked_email: maskEmail(email),
      expires_in_seconds: OTP_TTL_MINUTES * 60,
    });
  } catch (err) {
    console.error('[smtp send-signup-otp]', err.message);
    res.status(502).json({ error: `Could not send verification email: ${err.message}` });
  }
});

// POST /api/auth/register (requires genuine email + verified OTP)
router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { name, password, otp } = parsed.data;
  const emailCheck = await validateGenuineEmail(parsed.data.email);
  if (!emailCheck.valid) return res.status(400).json({ error: emailCheck.error });
  const email = emailCheck.email;

  const db = getDb();
  if (db.prepare('SELECT user_id FROM users WHERE email = ?').get(email)) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const otpCheck = verifyStoredOtp(email, 'verify_signup', otp);
  if (!otpCheck.valid) {
    return res.status(400).json({ error: otpCheck.error });
  }

  const hash = bcrypt.hashSync(password, 10);
  const info = db.prepare(
    'INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?)'
  ).run(name, email, hash, 'candidate', 'active');
  const userId = Number(info.lastInsertRowid);

  db.prepare('INSERT OR IGNORE INTO profiles (user_id) VALUES (?)').run(userId);
  createNotification(
    userId,
    'Welcome to KRONA',
    'Your email has been verified. Upload your PDF or DOCX resume to receive an explainable readiness score and ranked role matches.',
    'success'
  );
  logAudit(userId, 'USER_REGISTERED', 'user', userId, `Verified & registered genuine email ${email}`);

  if (isSmtpConfigured()) {
    sendWelcomeEmail({ to: email, name }).catch((e) => console.warn('[smtp welcome]', e.message));
  }

  const user = db.prepare('SELECT user_id, name, email, role, status, created_at FROM users WHERE user_id = ?').get(userId);
  const token = signToken(user);
  res.status(201).json({ token, user, email_verified: true });
});

// POST /api/auth/login (rate-limited password login)
router.post('/login', loginIpLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide a valid email and password.' });
  }
  const emailLower = parsed.data.email.toLowerCase();
  const { password } = parsed.data;
  const rlKey = `login:${emailLower}:${req.ip || 'local'}`;
  const lockCheck = checkLocalLoginLock(rlKey);
  if (!lockCheck.allowed) {
    res.setHeader('Retry-After', String(lockCheck.retryAfterSec));
    return res.status(429).json({
      error: `Too many failed sign-in attempts. Please wait ${formatWait(lockCheck.retryAfterSec)} before trying again.`,
      retry_after_seconds: lockCheck.retryAfterSec,
    });
  }

  const db = getDb();
  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(emailLower);
  if (!userRow || !userRow.password_hash || !bcrypt.compareSync(password, userRow.password_hash)) {
    const fail = recordLocalLoginFail(rlKey);
    if (userRow) {
      logAudit(userRow.user_id, 'USER_LOGIN_FAILED', 'user', userRow.user_id, `Failed sign-in attempt for ${emailLower}`);
    }
    if (fail.locked) {
      res.setHeader('Retry-After', String(fail.retryAfterSec));
      return res.status(429).json({
        error: `Account temporarily locked after ${LOGIN_MAX_FAILS} failed attempts. Please wait ${formatWait(fail.retryAfterSec)}.`,
        retry_after_seconds: fail.retryAfterSec,
      });
    }
    const remNote = fail.remaining <= 2 ? ` ${fail.remaining} attempt${fail.remaining === 1 ? '' : 's'} remaining before temporary lockout.` : '';
    return res.status(401).json({ error: `Invalid email or password.${remNote}`, remaining_attempts: fail.remaining });
  }
  if (userRow.status === 'suspended') {
    logAudit(userRow.user_id, 'USER_LOGIN_BLOCKED', 'user', userRow.user_id, `Suspended account sign-in blocked: ${emailLower}`);
    return res.status(403).json({ error: 'Account suspended. Contact an administrator.' });
  }

  loginFailures.delete(rlKey);
  const user = {
    user_id: userRow.user_id,
    name: userRow.name,
    email: userRow.email,
    role: userRow.role,
    status: userRow.status,
    created_at: userRow.created_at,
  };
  logAudit(user.user_id, 'USER_LOGIN', 'user', user.user_id, `${user.name} (${user.email}) signed in with password`);

  const token = signToken(user);
  res.json({ token, user });
});

// POST /api/auth/send-login-otp (passwordless real-time email sign-in code)
router.post('/send-login-otp', otpIpLimiter, async (req, res) => {
  try {
    const check = await validateGenuineEmail(req.body?.email);
    if (!check.valid) return res.status(400).json({ error: check.error });
    const email = check.email;

    const db = getDb();
    const userRow = db.prepare('SELECT user_id, name, email, status FROM users WHERE email = ?').get(email);
    if (!userRow) {
      return res.status(404).json({ error: 'No registered account found with this email. Please sign up first.' });
    }
    if (userRow.status === 'suspended') {
      return res.status(403).json({ error: 'Account suspended. Contact an administrator.' });
    }
    if (!isSmtpConfigured()) {
      return res.status(503).json({ error: 'SMTP email service is not configured on the server.' });
    }

    const { code } = createAndStoreOtp(email, 'login_otp');
    await sendOtpEmail({ to: email, name: userRow.name, code, purpose: 'login_otp' });
    logAudit(userRow.user_id, 'LOGIN_OTP_SENT', 'email', email, `Real-time login OTP sent to ${maskEmail(email)}`);

    res.json({
      message: `A 6-digit sign-in code has been sent to ${maskEmail(email)}.`,
      masked_email: maskEmail(email),
      expires_in_seconds: OTP_TTL_MINUTES * 60,
    });
  } catch (err) {
    console.error('[smtp send-login-otp]', err.message);
    res.status(502).json({ error: `Could not send sign-in code: ${err.message}` });
  }
});

// POST /api/auth/verify-login-otp
router.post('/verify-login-otp', loginIpLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || req.body?.otp || '').trim();
  if (!email || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ error: 'Enter your email and the 6-digit code sent to your inbox.' });
  }

  const db = getDb();
  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!userRow) return res.status(404).json({ error: 'Account not found.' });
  if (userRow.status === 'suspended') return res.status(403).json({ error: 'Account suspended.' });

  const otpCheck = verifyStoredOtp(email, 'login_otp', code);
  if (!otpCheck.valid) {
    logAudit(userRow.user_id, 'USER_LOGIN_FAILED', 'user', userRow.user_id, `Invalid login OTP for ${email}`);
    return res.status(401).json({ error: otpCheck.error });
  }

  const user = {
    user_id: userRow.user_id,
    name: userRow.name,
    email: userRow.email,
    role: userRow.role,
    status: userRow.status,
    created_at: userRow.created_at,
  };
  logAudit(user.user_id, 'USER_LOGIN', 'user', user.user_id, `${user.name} (${user.email}) signed in via email OTP`);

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

// POST /api/auth/forgot-password (real Brevo SMTP 6-digit reset code — never returned in response!)
router.post('/forgot-password', otpIpLimiter, async (req, res) => {
  try {
    const check = await validateGenuineEmail(req.body?.email);
    if (!check.valid) return res.status(400).json({ error: check.error });
    const email = check.email;

    const db = getDb();
    const userRow = db.prepare('SELECT user_id, name, email FROM users WHERE email = ?').get(email);
    if (!userRow) {
      return res.json({
        message: 'If an account matches that email, a 6-digit reset code has been sent to your inbox.',
        sent: true,
        masked_email: maskEmail(email),
      });
    }
    if (!isSmtpConfigured()) {
      return res.status(503).json({ error: 'SMTP email service is not configured on the server.' });
    }

    const { code } = createAndStoreOtp(email, 'reset_password');
    await sendOtpEmail({ to: email, name: userRow.name, code, purpose: 'reset_password' });
    logAudit(userRow.user_id, 'PASSWORD_RESET_OTP_SENT', 'email', email, `Password reset code sent to ${maskEmail(email)}`);

    res.json({
      message: `A 6-digit password reset code has been sent to ${maskEmail(email)}. Please check your inbox (and spam folder).`,
      sent: true,
      masked_email: maskEmail(email),
      expires_in_seconds: OTP_TTL_MINUTES * 60,
    });
  } catch (err) {
    console.error('[smtp forgot-password]', err.message);
    res.status(502).json({ error: `Could not send password reset email: ${err.message}` });
  }
});

// POST /api/auth/reset-password (verify 6-digit email code & update password)
router.post('/reset-password', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || req.body?.token || '').trim();
  const newPassword = String(req.body?.password || '');

  const pwParsed = strongPasswordSchema.safeParse(newPassword);
  if (!pwParsed.success) {
    return res.status(400).json({ error: pwParsed.error.issues[0].message });
  }
  const db = getDb();

  if (email && /^\d{6}$/.test(code)) {
    const userRow = db.prepare('SELECT user_id, email FROM users WHERE email = ?').get(email);
    if (!userRow) return res.status(400).json({ error: 'Invalid email or verification code.' });

    const otpCheck = verifyStoredOtp(email, 'reset_password', code);
    if (!otpCheck.valid) return res.status(400).json({ error: otpCheck.error });

    const hash = bcrypt.hashSync(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ? WHERE user_id = ?').run(hash, userRow.user_id);
    logAudit(userRow.user_id, 'PASSWORD_RESET', 'user', userRow.user_id, `Password reset verified via email OTP (${email})`);
    return res.json({ message: 'Password updated successfully. You can now sign in with your new password.' });
  }

  // Legacy token fallback
  if (!code) return res.status(400).json({ error: 'Enter your email and the 6-digit reset code.' });
  const tokenHash = crypto.createHash('sha256').update(code).digest('hex');
  const row = db.prepare(
    'SELECT * FROM password_resets WHERE token_hash = ? AND used = 0 ORDER BY reset_id DESC LIMIT 1'
  ).get(tokenHash);
  if (!row || new Date(row.expires_at) < new Date()) {
    return res.status(400).json({ error: 'Reset code is invalid or has expired.' });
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
  const pwParsed = strongPasswordSchema.safeParse(newPassword);
  if (!pwParsed.success) {
    return res.status(400).json({ error: pwParsed.error.issues[0].message });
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
