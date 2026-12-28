import { callSupabaseRpc } from '../_cloudHelper.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const action = String(body.action || '').trim().slice(0, 80);
    if (!action) return res.status(400).json({ error: 'Missing action.' });

    if (body.profile && body.email) {
      await callSupabaseRpc('krona_upsert_user', {
        p_email: String(body.email).toLowerCase(),
        p_name: String(body.name || ''),
        p_role: 'candidate',
        p_status: 'active',
        p_phone: body.profile.phone || null,
        p_location: body.profile.location || null,
        p_headline: body.profile.headline || null,
        p_summary: body.profile.summary || null,
        p_linkedin: body.profile.linkedin_url || null,
        p_github: body.profile.github_url || null,
        p_portfolio: body.profile.portfolio_url || null,
        p_years: Number(body.profile.years_of_experience || 0),
        p_edu_tier: Number(body.profile.highest_education_tier || 0),
      });
    }

    const logId = await callSupabaseRpc('krona_record_event', {
      p_email: body.email ? String(body.email).toLowerCase() : null,
      p_name: body.name ? String(body.name) : null,
      p_action: action,
      p_entity_type: body.entity_type ? String(body.entity_type).slice(0, 60) : null,
      p_entity_id: body.entity_id !== undefined && body.entity_id !== null ? String(body.entity_id).slice(0, 80) : null,
      p_details: body.details ? String(body.details).slice(0, 500) : null,
      p_resume_file: body.resume_file ? String(body.resume_file).slice(0, 200) : null,
      p_resume_score: body.resume_score !== undefined && body.resume_score !== null ? Number(body.resume_score) : null,
      p_resume_domain: body.resume_domain ? String(body.resume_domain).slice(0, 100) : null,
      p_extracted_text: body.extracted_text ? String(body.extracted_text).slice(0, 80000) : null,
      p_parsed_json: body.parsed_json ? String(body.parsed_json).slice(0, 120000) : null,
      p_ats_json: body.ats_json ? String(body.ats_json).slice(0, 60000) : null,
      p_mime_type: body.mime_type ? String(body.mime_type).slice(0, 120) : null,
      p_file_size: body.file_size !== undefined && body.file_size !== null ? Number(body.file_size) : null,
      p_file_base64: body.file_base64 ? String(body.file_base64) : null,
    });
    return res.status(200).json({ ok: true, log_id: logId });
  } catch (err) {
    console.warn('[cloud sync]', err.message);
    return res.status(200).json({ ok: false });
  }
}
