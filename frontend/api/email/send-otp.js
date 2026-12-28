import crypto from 'node:crypto';
import {
  buildEmailShell,
  createTransporter,
  maskEmail,
  signChallenge,
  validateGenuineEmail,
} from '../_emailHelper.js';
import {
  checkRateLimit,
  formatWaitTime,
  getClientIp,
  recordRateLimitFailure,
} from '../_cloudHelper.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const name = String(body.name || 'there').trim().slice(0, 80);
    const purpose = ['verify_signup', 'login_otp', 'reset_password'].includes(body.purpose)
      ? body.purpose
      : 'login_otp';

    const check = await validateGenuineEmail(body.email);
    if (!check.valid) return res.status(400).json({ error: check.error });
    const email = check.email;

    const ip = getClientIp(req);
    const rlKey = `otp-send:${purpose}:${email}:${ip}`;
    const rl = await checkRateLimit(rlKey, 5, 15 * 60, 15 * 60);
    if (!rl.allowed) {
      const wait = rl.retry_after_seconds || 900;
      res.setHeader('Retry-After', String(wait));
      return res.status(429).json({
        error: `Too many verification code requests. Please wait ${formatWaitTime(wait)} before requesting another code.`,
        retry_after_seconds: wait,
      });
    }
    await recordRateLimitFailure(rlKey, 5, 15 * 60, 15 * 60);

    const code = String(crypto.randomInt(100000, 1000000));
    const challenge = signChallenge({ email, purpose, code, ttlSeconds: 600 });

    const templates = {
      verify_signup: {
        subject: `${code} is your KRONA verification code`,
        heading: 'Verify your email address',
        greeting: `Hi ${name},`,
        intro: 'KRONA received a request to create an account using this email address. Enter the verification code above to confirm your email and finish signing up.',
        footnote: 'Never share this code with anyone. If you did not request this verification code, you can safely ignore this email.',
      },
      login_otp: {
        subject: `${code} is your KRONA sign-in code`,
        heading: 'Confirm your sign-in',
        greeting: `Hi ${name},`,
        intro: 'Enter the verification code above to continue signing in to your KRONA account.',
        footnote: 'Never share this code with anyone. If you did not attempt to sign in, you can safely ignore this email.',
      },
      reset_password: {
        subject: `${code} is your KRONA password reset code`,
        heading: 'Reset your password',
        greeting: `Hi ${name},`,
        intro: 'KRONA received a request to reset the password for your account. Enter the verification code above to choose a new password.',
        footnote: 'If you did not ask to reset your password, no changes have been made and you can safely ignore this email.',
      },
    };
    const tpl = templates[purpose];
    const { from, transporter } = createTransporter();
    await transporter.sendMail({
      from,
      replyTo: process.env.SMTP_REPLY_TO || 'dayanand6528@gmail.com',
      to: email,
      subject: tpl.subject,
      text: `${code} is your KRONA verification code (expires in 10 minutes).\n\n${tpl.greeting}\n\n${tpl.intro}\n\n${tpl.footnote}`,
      html: buildEmailShell({ ...tpl, code, recipientEmail: email }),
    });

    return res.status(200).json({
      message: `A 6-digit verification code has been sent to ${maskEmail(email)}. Please check your inbox (and spam folder).`,
      masked_email: maskEmail(email),
      challenge,
      expires_in_seconds: 600,
    });
  } catch (err) {
    console.error('[vercel send-otp]', err);
    return res.status(502).json({ error: `Could not send email: ${err.message}` });
  }
}
