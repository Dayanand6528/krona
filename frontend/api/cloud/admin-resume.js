import { callSupabaseRpc, verifyAdminRequest } from '../_cloudHelper.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
  const admin = verifyAdminRequest(req);
  if (!admin) return res.status(401).json({ error: 'Admin authorization required.' });
  const resumeId = Number(req.query?.resume_id || 0);
  if (!resumeId) return res.status(400).json({ error: 'Missing resume_id.' });
  try {
    const row = await callSupabaseRpc('krona_admin_get_resume', { p_resume_id: resumeId });
    if (!row) return res.status(404).json({ error: 'Resume not found.' });
    let parsed = {};
    let ats = {};
    try { parsed = row.parsed_data_json ? JSON.parse(row.parsed_data_json) : {}; } catch { /* ignore */ }
    try { ats = row.ats_breakdown_json ? JSON.parse(row.ats_breakdown_json) : {}; } catch { /* ignore */ }
    return res.status(200).json({
      resume: {
        resume_id: row.resume_id,
        user_id: row.user_id,
        owner_name: row.owner_name,
        owner_email: row.owner_email,
        file_name: row.file_name,
        mime_type: row.mime_type,
        file_size_bytes: row.file_size_bytes,
        ats_readiness_score: row.ats_readiness_score,
        predicted_domain: row.predicted_domain,
        uploaded_at: row.uploaded_at,
        extracted_text: row.extracted_text || '',
        parsed_data: parsed,
        ats_breakdown: ats,
        has_original_file: Boolean(row.has_original_file),
        file_base64: row.file_base64 || null,
      },
    });
  } catch (err) {
    console.error('[cloud admin-resume]', err.message);
    return res.status(502).json({ error: 'Could not load resume.' });
  }
}
