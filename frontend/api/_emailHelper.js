import dns from 'node:dns/promises';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';

const DISPOSABLE_DOMAINS = new Set([
  'example.com', 'example.org', 'example.net', 'test.com', 'localhost',
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamailblock.com',
  'sharklasers.com', 'grr.la', 'yopmail.com', 'yopmail.fr', 'yopmail.net',
  'tempmail.com', 'temp-mail.org', '10minutemail.com', '10minutemail.net',
  'throwaway.email', 'trashmail.com', 'fakeinbox.com', 'dispostable.com',
  'maildrop.cc', 'getnada.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com',
  'tempail.com', 'burnermail.io', 'inboxkitten.com', 'mailnesia.com',
]);

export function getSmtpConfig() {
  return {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || `"KRONA Security" <${process.env.SMTP_USER || ''}>`,
    secret: process.env.OTP_SECRET || '',
  };
}

export function createTransporter() {
  const cfg = getSmtpConfig();
  if (!cfg.host || !cfg.user || !cfg.pass) {
    throw new Error('SMTP environment variables are not configured.');
  }
  return {
    from: cfg.from,
    transporter: nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.port === 465,
      auth: { user: cfg.user, pass: cfg.pass },
    }),
  };
}

export function maskEmail(email) {
  const [local, domain] = String(email || '').split('@');
  if (!domain) return email;
  const visible = local.length <= 2 ? local[0] || '' : local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, local.length - visible.length))}@${domain}`;
}

export async function validateGenuineEmail(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) {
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
      return { valid: false, error: `The domain "${domain}" cannot receive emails. Please enter a real email address.` };
    }
  } catch (err) {
    if (err.code === 'ENOTFOUND' || err.code === 'ENODATA' || err.code === 'ESERVFAIL') {
      return { valid: false, error: `The domain "${domain}" does not exist. Please enter a genuine email.` };
    }
  }
  return { valid: true, email };
}

export function signChallenge({ email, purpose, code, ttlSeconds = 600 }) {
  const { secret } = getSmtpConfig();
  if (!secret) throw new Error('OTP_SECRET is not configured.');
  const payload = {
    email: email.toLowerCase(),
    purpose,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${payloadB64}:${String(code).trim()}`)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function verifyChallenge({ email, purpose, code, challenge }) {
  const { secret } = getSmtpConfig();
  if (!secret) return { valid: false, error: 'OTP verification is not configured.' };
  if (!challenge || !String(challenge).includes('.')) {
    return { valid: false, error: 'Missing verification challenge. Please request a new code.' };
  }
  const [payloadB64, sigB64] = String(challenge).split('.');
  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, error: 'Invalid verification challenge.' };
  }
  if (payload.email !== String(email || '').trim().toLowerCase() || payload.purpose !== purpose) {
    return { valid: false, error: 'Verification code does not match this email.' };
  }
  if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
    return { valid: false, error: 'This code has expired. Please request a new code.' };
  }
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${payloadB64}:${String(code || '').trim()}`)
    .digest();
  const actual = Buffer.from(sigB64 || '', 'base64url');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return { valid: false, error: 'Incorrect 6-digit verification code.' };
  }
  return { valid: true };
}

const KRONA_LOGO_URL = 'https://krona-career.vercel.app/krona-icon.png';

export function buildEmailShell({ heading, greeting, intro, code, footnote, recipientEmail = '' }) {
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
