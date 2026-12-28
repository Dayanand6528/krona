import { callSupabaseRpc, verifyAdminRequest } from '../_cloudHelper.js';
import { buildEmailShell, createTransporter } from '../_emailHelper.js';

const escapeHtml = (s) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const admin = verifyAdminRequest(req);
  if (!admin) return res.status(401).json({ error: 'Admin authorization required.' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const title = String(body.title || '').trim().slice(0, 120);
  const message = String(body.message || '').trim().slice(0, 2000);
  const sendEmail = Boolean(body.send_email);

  if (title.length < 2 || message.length < 5) {
    return res.status(400).json({ error: 'Please enter both a clear title and update message.' });
  }

  try {
    const result = await callSupabaseRpc('krona_admin_broadcast', {
      p_admin_email: admin.email,
      p_title: title,
      p_message: message,
    });
    const recipients = Array.isArray(result?.recipients) ? result.recipients : [];
    let emailedCount = 0;

    if (sendEmail && recipients.length > 0) {
      const { from, transporter } = createTransporter();
      for (const r of recipients) {
        if (!r.email) continue;
        try {
          await transporter.sendMail({
            from,
            replyTo: process.env.SMTP_REPLY_TO || 'dayanand6528@gmail.com',
            to: r.email,
            subject: `KRONA Update: ${title}`,
            text: `Hi ${r.name || 'there'},\n\n${message}\n\nVisit KRONA: https://krona-career.vercel.app/#/\n\n— KRONA`,
            html: buildEmailShell({
              heading: escapeHtml(title),
              greeting: `Hi ${escapeHtml(r.name || 'there')},`,
              intro: escapeHtml(message).replace(/\n/g, '<br/>'),
              footnote: 'You received this platform update notification sent manually by the KRONA administrator.',
              recipientEmail: escapeHtml(r.email),
            }),
          });
          emailedCount += 1;
        } catch (mailErr) {
          console.warn('[broadcast email failed]', r.email, mailErr.message);
        }
      }
    }

    return res.status(200).json({
      ok: true,
      sent_count: result?.sent_count || recipients.length,
      emailed_count: emailedCount,
      message: sendEmail
        ? `Sent in-app notification to ${result?.sent_count || 0} user(s) and emailed ${emailedCount}.`
        : `Sent in-app notification to ${result?.sent_count || 0} user(s).`,
    });
  } catch (err) {
    console.error('[cloud admin-broadcast]', err.message);
    return res.status(502).json({ error: `Broadcast failed: ${err.message}` });
  }
}
