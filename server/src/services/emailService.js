const dns = require('dns').promises;
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, OTP_SECRET } = require('../config');

const DISPOSABLE_DOMAINS = new Set([
  'example.com', 'example.org', 'example.net', 'test.com', 'localhost',
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamailblock.com',
  'sharklasers.com', 'grr.la', 'yopmail.com', 'yopmail.fr', 'yopmail.net',
  'tempmail.com', 'temp-mail.org', '10minutemail.com', '10minutemail.net',
  'throwaway.email', 'trashmail.com', 'fakeinbox.com', 'dispostable.com',
  'maildrop.cc', 'getnada.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com',
  'tempail.com', 'burnermail.io', 'inboxkitten.com', 'mailnesia.com',
]);

let cachedTransporter = null;

function isSmtpConfigured() {
  return Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);
}

function getTransporter() {
  if (!isSmtpConfigured()) {
    throw new Error('Email service (SMTP) is not configured.');
  }
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465,
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
    });
  }
  return cachedTransporter;
}

function hashOtpCode(email, purpose, code) {
  return crypto
    .createHmac('sha256', OTP_SECRET)
    .update(`${String(email).trim().toLowerCase()}:${purpose}:${String(code).trim()}`)
    .digest('hex');
}

function generateOtpCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function maskEmail(email) {
  const [local, domain] = String(email || '').split('@');
  if (!domain) return email;
  const visible = local.length <= 2 ? local[0] || '' : local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, local.length - visible.length))}@${domain}`;
}

/**
 * Validates that an email address is genuinely formatted, not disposable/fake,
 * follows Gmail rules when using @gmail.com / @googlemail.com, and has live MX DNS records.
 */
async function validateGenuineEmail(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  const basicRe = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
  if (!basicRe.test(email)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  const [local, domain] = email.split('@');
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return { valid: false, error: 'Temporary or fake email domains are not allowed. Please use your genuine Gmail or email address.' };
  }
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    if (local.length < 6 || local.length > 30) {
      return { valid: false, error: 'That Gmail address does not look genuine (username must be 6–30 characters).' };
    }
    if (!/^[a-z0-9.]+$/.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
      return { valid: false, error: 'That Gmail address format is invalid. Use only letters, numbers, and single dots.' };
    }
  }
  try {
    const records = await dns.resolveMx(domain);
    if (!records || records.length === 0) {
      return { valid: false, error: `The email domain "${domain}" cannot receive emails. Please enter a real email address.` };
    }
  } catch (err) {
    if (err.code === 'ENOTFOUND' || err.code === 'ENODATA' || err.code === 'ESERVFAIL') {
      return { valid: false, error: `The email domain "${domain}" does not appear to exist. Please use a genuine email.` };
    }
    // If DNS lookup temporarily fails on restricted network, allow known major providers
    const trusted = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'proton.me', 'protonmail.com']);
    if (!trusted.has(domain)) {
      return { valid: false, error: `Could not verify mail server for "${domain}". Please use a genuine Gmail/email address.` };
    }
  }
  return { valid: true, email };
}

const KRONA_LOGO_URL = 'https://krona-career.vercel.app/krona-icon.png';

function buildEmailShell({ heading, greeting, intro, code, footnote, recipientEmail = '' }) {
  // Fluid Google-style OTP layout: zero horizontal clipping or line cut-off across desktop, webmail, and mobile Gmail
  const codeBlock = code
    ? `<div style="margin:20px 0;text-align:center;">
         <div style="display:inline-block;max-width:100%;box-sizing:border-box;padding:14px 20px;border-radius:10px;background:#F1F5F9;border:1px solid #CBD5E1;font-family:'Roboto Mono','SFMono-Regular',Consolas,'Courier New',monospace;font-size:30px;font-weight:700;letter-spacing:6px;white-space:nowrap;color:#1F2937;user-select:all;-webkit-user-select:all;-moz-user-select:all;cursor:pointer;line-height:1.25;">${code}</div>
         <div style="margin-top:8px;font-size:12px;line-height:1.5;color:#5F6368;word-break:break-word;">Click the code above to select &amp; copy &middot; Expires in <strong>10 minutes</strong></div>
       </div>`
    : '';
  return `<!doctype html>
<html lang="en">
<head><meta name="viewport" content="width=device-width,initial-scale=1.0" /></head>
<body style="margin:0;padding:24px 12px;background:#F8F9FA;font-family:Roboto,'Google Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#202124;-webkit-text-size-adjust:100%;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
    <tr>
      <td align="center" style="padding:0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#FFFFFF;border:1px solid #DADCE0;border-radius:10px;border-collapse:separate;">
          <tr>
            <td style="padding:28px 24px 24px;text-align:left;word-break:break-word;overflow-wrap:break-word;">
              <div style="text-align:center;margin-bottom:18px;">
                <div style="display:inline-block;width:58px;height:58px;border-radius:50%;background:#FFFFFF;border:2px solid #371E3B;padding:5px;box-sizing:border-box;overflow:hidden;line-height:0;">
                  <img src="${KRONA_LOGO_URL}" width="44" height="44" alt="KRONA" style="display:block;width:44px;height:44px;border-radius:50%;object-fit:contain;margin:0 auto;" />
                </div>
                <div style="margin-top:8px;font-size:16px;font-weight:700;letter-spacing:0.8px;color:#371E3B;">KRONA</div>
              </div>

              <h1 style="margin:0 0 18px;font-size:21px;font-weight:400;line-height:1.35;color:#202124;text-align:center;padding-bottom:16px;border-bottom:1px solid #E8EAED;word-break:break-word;">
                ${heading}
              </h1>

              ${codeBlock}

              <p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:#3C4043;word-break:break-word;overflow-wrap:break-word;">${greeting}</p>
              <p style="margin:0;font-size:14px;line-height:1.65;color:#3C4043;word-break:break-word;overflow-wrap:break-word;">${intro}</p>

              ${recipientEmail ? `<p style="margin:14px 0 0;font-size:13px;line-height:1.5;color:#5F6368;word-break:break-all;overflow-wrap:anywhere;">Account: <strong style="color:#202124;">${recipientEmail}</strong></p>` : ''}

              <div style="margin-top:20px;padding-top:16px;border-top:1px solid #E8EAED;font-size:12px;line-height:1.6;color:#5F6368;word-break:break-word;overflow-wrap:break-word;">
                ${footnote}
              </div>
            </td>
          </tr>
        </table>

        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;">
          <tr>
            <td style="padding:14px 12px 0;text-align:center;font-size:11px;line-height:1.55;color:#70757A;word-break:break-word;">
              You received this email because of a security request on your KRONA account.<br/>
              &copy; ${new Date().getFullYear()} KRONA &middot; Automated message, please do not reply.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendOtpEmail({ to, name = 'there', code, purpose }) {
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
  const tpl = templates[purpose] || templates.login_otp;
  const html = buildEmailShell({ ...tpl, code, recipientEmail: to });
  const text = `${code} is your KRONA verification code (expires in 10 minutes).\n\n${tpl.greeting}\n\n${tpl.intro}\n\n${tpl.footnote}`;

  const fromAddr = SMTP_FROM || `"KRONA" <${SMTP_USER}>`;
  const info = await getTransporter().sendMail({
    from: fromAddr,
    replyTo: process.env.SMTP_REPLY_TO || 'dayanand6528@gmail.com',
    to,
    subject: tpl.subject,
    headers: { 'X-Priority': '1', Priority: 'urgent', Importance: 'high' },
    text,
    html,
  });
  return info;
}

async function sendLoginAlertEmail({ to, name = 'there', userAgent = 'Web browser' }) {
  const nowStr = new Date().toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  });
  const html = buildEmailShell({
    badge: 'Sign-In Alert',
    heading: 'New sign-in to your KRONA account',
    greeting: `Hi ${name},`,
    intro: `We noticed a real-time sign-in to your account on <strong>${nowStr} IST</strong>.<br/><br/>Device / Browser: <strong>${String(userAgent).slice(0, 120)}</strong>`,
    footnote: 'If this was you, no action is needed. If you do not recognize this sign-in, please reset your password immediately.',
  });
  const fromAddr = SMTP_FROM || `"KRONA Security" <${SMTP_USER}>`;
  return getTransporter().sendMail({
    from: fromAddr,
    to,
    subject: 'New sign-in to your KRONA account',
    text: `Hi ${name}, a new sign-in occurred on ${nowStr} IST from ${String(userAgent).slice(0, 120)}. If this was not you, reset your password.`,
    html,
  });
}

async function sendWelcomeEmail({ to, name = 'there' }) {
  const html = buildEmailShell({
    badge: 'Welcome',
    heading: 'Your verified KRONA account is ready',
    greeting: `Hi ${name},`,
    intro: 'Your email address has been verified and your workspace is now active. Upload your PDF or DOCX resume anytime to get your readiness score, editing advice, and matched roles.',
    footnote: 'Thank you for joining KRONA!',
  });
  const fromAddr = SMTP_FROM || `"KRONA Security" <${SMTP_USER}>`;
  return getTransporter().sendMail({
    from: fromAddr,
    to,
    subject: 'Welcome to KRONA — Email Verified',
    text: `Hi ${name}, your email is verified and your KRONA account is ready!`,
    html,
  });
}

module.exports = {
  isSmtpConfigured,
  validateGenuineEmail,
  generateOtpCode,
  hashOtpCode,
  maskEmail,
  sendOtpEmail,
  sendLoginAlertEmail,
  sendWelcomeEmail,
};
