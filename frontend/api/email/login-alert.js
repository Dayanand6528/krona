import { buildEmailShell, createTransporter, validateGenuineEmail } from '../_emailHelper.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const check = await validateGenuineEmail(body.email);
    if (!check.valid) return res.status(200).json({ sent: false });
    const name = String(body.name || 'there').trim().slice(0, 80);
    const kind = body.type === 'welcome' ? 'welcome' : 'login_alert';
    const { from, transporter } = createTransporter();

    if (kind === 'welcome') {
      await transporter.sendMail({
        from,
        to: check.email,
        subject: 'Welcome to KRONA — Email Verified',
        text: `Hi ${name}, your email has been verified and your KRONA account is ready!`,
        html: buildEmailShell({
          badge: 'Welcome',
          heading: 'Your verified KRONA account is ready',
          greeting: `Hi ${name},`,
          intro: 'Your email address has been verified and your workspace is now active. Upload your PDF or DOCX resume anytime to get your readiness score, editing advice, and matched roles.',
          footnote: 'Thank you for joining KRONA!',
        }),
      });
    } else {
      const nowStr = new Date().toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Kolkata',
      });
      const ua = String(req.headers['user-agent'] || 'Web browser').slice(0, 120);
      await transporter.sendMail({
        from,
        to: check.email,
        subject: 'New sign-in to your KRONA account',
        text: `Hi ${name}, a new sign-in occurred on ${nowStr} IST from ${ua}. If this was not you, reset your password.`,
        html: buildEmailShell({
          badge: 'Sign-In Alert',
          heading: 'New sign-in to your KRONA account',
          greeting: `Hi ${name},`,
          intro: `We noticed a real-time sign-in to your account on <strong>${nowStr} IST</strong>.<br/><br/>Device / Browser: <strong>${ua}</strong>`,
          footnote: 'If this was you, no action is needed. If you do not recognize this sign-in, please reset your password immediately.',
        }),
      });
    }
    return res.status(200).json({ sent: true });
  } catch (err) {
    console.warn('[vercel login-alert]', err.message);
    return res.status(200).json({ sent: false });
  }
}
