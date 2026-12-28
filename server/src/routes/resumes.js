const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { getDb, safeJsonParse, createNotification, logAudit } = require('../db');
const { UPLOADS_DIR, MAX_UPLOAD_BYTES } = require('../config');
const { requireAuth } = require('../middleware/auth');
const { parseResumeFile, analyzeResumeText, exportReportPdf, exportEditedResumePdf } = require('../services/mlClient');
const { purgeExpiredResumes, computeExpiryInfo } = require('../services/resumeRetention');
const {
  getAllSkills,
  getResumeSkills,
  generateAndStoreRecommendations,
} = require('../services/jobQueries');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ['.pdf', '.docx', '.txt'].includes(ext) ? ext : '';
    cb(null, `${Date.now()}-${crypto.randomBytes(10).toString('hex')}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExt = ['.pdf', '.docx', '.txt'];
    const allowedMime = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'text/plain',
      'application/octet-stream', // checked by magic bytes in Python parser
    ];
    if (!allowedExt.includes(ext)) {
      return cb(new Error('Only PDF, DOCX, and TXT resume files are allowed.'));
    }
    if (file.mimetype && !allowedMime.includes(file.mimetype)) {
      return cb(new Error(`Unsupported MIME type: ${file.mimetype}`));
    }
    cb(null, true);
  },
});

function formatResumeRow(row, includeSkills = false) {
  if (!row) return null;
  const expiry = computeExpiryInfo(row.uploaded_at);
  const out = {
    resume_id: row.resume_id,
    user_id: row.user_id,
    file_name: row.file_name,
    file_size_bytes: row.file_size_bytes,
    mime_type: row.mime_type,
    ats_readiness_score: row.ats_readiness_score !== null ? Number(row.ats_readiness_score) : null,
    predicted_domain: row.predicted_domain,
    is_primary: Boolean(row.is_primary),
    uploaded_at: row.uploaded_at,
    expires_at: expiry.expires_at,
    days_remaining: expiry.days_remaining,
    parsed_data: safeJsonParse(row.parsed_data_json, {}),
    ats_breakdown: safeJsonParse(row.ats_breakdown_json, {}),
  };
  if (includeSkills) {
    out.skills = getResumeSkills(row.resume_id);
    out.extracted_text = row.extracted_text;
  }
  return out;
}

// POST /api/resumes/upload
router.post('/upload', requireAuth, (req, res) => {
  upload.single('resume')(req, res, async (uploadErr) => {
    if (uploadErr) {
      return res.status(400).json({ error: uploadErr.message || 'File upload failed.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a PDF or DOCX resume file.' });
    }

    const savedPath = req.file.path;
    const storedFileName = req.file.filename;
    const originalName = path.basename(req.file.originalname || 'resume.pdf').slice(0, 200);
    const db = getDb();

    try {
      const skillsCatalogue = getAllSkills();
      const mlResult = await parseResumeFile(savedPath, originalName, skillsCatalogue);

      const parsed = mlResult.parsed || {};
      const ats = mlResult.ats || {};
      const skills = mlResult.skills || [];
      const extractedText = mlResult.extracted_text || '';
      const predictedDomain = ats.domain_prediction?.predicted_domain || 'General';

      // Clear previous primary flag for this user
      db.prepare('UPDATE resumes SET is_primary = 0 WHERE user_id = ?').run(req.user.user_id);

      const info = db.prepare(`
        INSERT INTO resumes (
          user_id, file_name, file_path, extracted_text, ats_readiness_score,
          parsed_data_json, ats_breakdown_json, file_size_bytes, mime_type, predicted_domain, is_primary
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `).run(
        req.user.user_id,
        originalName,
        storedFileName,
        extractedText,
        Number(ats.ats_readiness_score || 0),
        JSON.stringify(parsed),
        JSON.stringify(ats),
        req.file.size,
        req.file.mimetype || 'application/octet-stream',
        predictedDomain
      );

      const resumeId = Number(info.lastInsertRowid);

      // Persist extracted canonical skills in resume_skills
      const insertSkill = db.prepare(`
        INSERT INTO resume_skills (resume_id, skill_id, proficiency)
        VALUES (?, ?, ?)
        ON CONFLICT(resume_id, skill_id) DO UPDATE SET proficiency = excluded.proficiency
      `);
      for (const sk of skills) {
        insertSkill.run(resumeId, sk.skill_id, sk.proficiency || 'Intermediate');
      }

      // Sync helpful fields into candidate profile if empty
      const prof = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(req.user.user_id);
      if (prof) {
        db.prepare(`
          UPDATE profiles SET
            phone = COALESCE(NULLIF(phone, ''), ?),
            location = COALESCE(NULLIF(location, ''), ?),
            linkedin_url = COALESCE(NULLIF(linkedin_url, ''), ?),
            github_url = COALESCE(NULLIF(github_url, ''), ?),
            years_of_experience = CASE WHEN years_of_experience = 0 THEN ? ELSE years_of_experience END,
            highest_education_tier = MAX(COALESCE(highest_education_tier, 0), ?),
            updated_at = datetime('now')
          WHERE user_id = ?
        `).run(
          parsed.contact?.phone || null,
          parsed.contact?.location || null,
          parsed.contact?.linkedin_url || null,
          parsed.contact?.github_url || null,
          Number(parsed.estimated_years_experience || 0),
          Number(parsed.highest_education_tier || 0),
          req.user.user_id
        );
      } else {
        db.prepare(`
          INSERT INTO profiles (user_id, phone, location, linkedin_url, github_url, years_of_experience, highest_education_tier)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          req.user.user_id,
          parsed.contact?.phone || null,
          parsed.contact?.location || null,
          parsed.contact?.linkedin_url || null,
          parsed.contact?.github_url || null,
          Number(parsed.estimated_years_experience || 0),
          Number(parsed.highest_education_tier || 0)
        );
      }

      // Immediately generate ranked job recommendations
      let recs = [];
      try {
        recs = await generateAndStoreRecommendations(req.user.user_id, resumeId);
      } catch (recErr) {
        console.warn('[resumes/upload] recommendation generation warning:', recErr.message);
      }

      createNotification(
        req.user.user_id,
        'Resume Analyzed Successfully',
        `${originalName} scored ${ats.ats_readiness_score}/100 (estimated ATS readiness) with ${skills.length} skills extracted and ${recs.length} job recommendations generated.`,
        'success'
      );
      logAudit(
        req.user.user_id,
        'RESUME_UPLOADED',
        'resume',
        resumeId,
        `Uploaded ${originalName} — score ${ats.ats_readiness_score}/100, ${skills.length} skills, ${recs.length} job matches`
      );

      const savedRow = db.prepare('SELECT * FROM resumes WHERE resume_id = ?').get(resumeId);
      res.status(201).json({
        message: 'Resume uploaded and analyzed successfully.',
        resume: formatResumeRow(savedRow, true),
        recommendations_count: recs.length,
      });
    } catch (err) {
      // Remove invalid uploaded file from disk
      if (fs.existsSync(savedPath)) {
        try { fs.unlinkSync(savedPath); } catch { /* ignore */ }
      }
      createNotification(
        req.user.user_id,
        'Resume Processing Failed',
        `${originalName}: ${err.message}`,
        'error'
      );
      res.status(err.status || 400).json({ error: err.message || 'Resume processing failed.' });
    }
  });
});

// GET /api/resumes
router.get('/', requireAuth, (req, res) => {
  purgeExpiredResumes();
  const db = getDb();
  const rows = db.prepare(
    'SELECT * FROM resumes WHERE user_id = ? ORDER BY is_primary DESC, uploaded_at DESC, resume_id DESC'
  ).all(req.user.user_id);
  const resumes = rows.map((r) => ({
    ...formatResumeRow(r, false),
    skill_count: db.prepare('SELECT COUNT(*) AS c FROM resume_skills WHERE resume_id = ?').get(r.resume_id).c,
  }));
  res.json({ resumes });
});

// GET /api/resumes/:resumeId
router.get('/:resumeId', requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM resumes WHERE resume_id = ? AND user_id = ?').get(
    Number(req.params.resumeId),
    req.user.user_id
  );
  if (!row) return res.status(404).json({ error: 'Resume not found.' });
  res.json({ resume: formatResumeRow(row, true) });
});

// GET /api/resumes/:resumeId/download (private authenticated download with ownership check)
router.get('/:resumeId/download', requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT file_path, file_name, user_id FROM resumes WHERE resume_id = ?').get(
    Number(req.params.resumeId)
  );
  if (!row) return res.status(404).json({ error: 'Resume not found.' });
  if (row.user_id !== req.user.user_id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Unauthorized access to this resume file.' });
  }
  const fullPath = path.join(UPLOADS_DIR, path.basename(row.file_path || ''));
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'Stored file not found on disk.' });
  }
  logAudit(req.user.user_id, 'RESUME_DOWNLOADED', 'resume', Number(req.params.resumeId), `Downloaded original resume: ${row.file_name}`);
  res.download(fullPath, row.file_name || 'resume.pdf');
});

// PUT /api/resumes/:resumeId (allow candidate to review & correct extracted metadata/skills)
router.put('/:resumeId', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const resumeId = Number(req.params.resumeId);
    const row = db.prepare('SELECT * FROM resumes WHERE resume_id = ? AND user_id = ?').get(resumeId, req.user.user_id);
    if (!row) return res.status(404).json({ error: 'Resume not found.' });

    const currentParsed = safeJsonParse(row.parsed_data_json, {}) || {};
    const updates = req.body || {};

    if (updates.parsed_data && typeof updates.parsed_data === 'object') {
      const merged = {
        ...currentParsed,
        ...updates.parsed_data,
        contact: { ...(currentParsed.contact || {}), ...(updates.parsed_data.contact || {}) },
      };
      db.prepare('UPDATE resumes SET parsed_data_json = ? WHERE resume_id = ?').run(
        JSON.stringify(merged),
        resumeId
      );
      if (updates.parsed_data.estimated_years_experience !== undefined) {
        db.prepare('UPDATE profiles SET years_of_experience = ? WHERE user_id = ?').run(
          Number(updates.parsed_data.estimated_years_experience) || 0,
          req.user.user_id
        );
      }
      if (updates.parsed_data.highest_education_tier !== undefined) {
        db.prepare('UPDATE profiles SET highest_education_tier = ? WHERE user_id = ?').run(
          Number(updates.parsed_data.highest_education_tier) || 0,
          req.user.user_id
        );
      }
    }

    if (Array.isArray(updates.skills)) {
      db.prepare('DELETE FROM resume_skills WHERE resume_id = ?').run(resumeId);
      const ins = db.prepare('INSERT OR IGNORE INTO resume_skills (resume_id, skill_id, proficiency) VALUES (?, ?, ?)');
      for (const s of updates.skills) {
        if (s.skill_id) ins.run(resumeId, Number(s.skill_id), s.proficiency || 'Intermediate');
      }
    }

    if (updates.set_primary) {
      db.prepare('UPDATE resumes SET is_primary = 0 WHERE user_id = ?').run(req.user.user_id);
      db.prepare('UPDATE resumes SET is_primary = 1 WHERE resume_id = ?').run(resumeId);
    }

    // Recalculate recommendations when resume data or skills change
    await generateAndStoreRecommendations(req.user.user_id, resumeId);
    logAudit(req.user.user_id, 'RESUME_UPDATED', 'resume', resumeId, `Updated resume details/skills for ${row.file_name}`);
    const updatedRow = db.prepare('SELECT * FROM resumes WHERE resume_id = ?').get(resumeId);
    res.json({ message: 'Resume details updated and recommendations refreshed.', resume: formatResumeRow(updatedRow, true) });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to update resume.' });
  }
});

// POST /api/resumes/:resumeId/analyze (re-run analysis & optional job-specific tailoring score)
router.post('/:resumeId/analyze', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const resumeId = Number(req.params.resumeId);
    const row = db.prepare('SELECT * FROM resumes WHERE resume_id = ? AND user_id = ?').get(resumeId, req.user.user_id);
    if (!row) return res.status(404).json({ error: 'Resume not found.' });

    const text = req.body?.text !== undefined ? String(req.body.text) : (row.extracted_text || '');
    let targetJobSkills = null;
    if (req.body?.job_id) {
      targetJobSkills = db.prepare(`
        SELECT s.skill_id, s.skill_name, js.weight, js.is_required
        FROM job_skills js
        JOIN skills s ON s.skill_id = js.skill_id
        WHERE js.job_id = ?
      `).all(Number(req.body.job_id));
    }

    const skillsCatalogue = getAllSkills();
    const mlRes = await analyzeResumeText(text, row.file_name, skillsCatalogue, targetJobSkills);
    const ats = mlRes.ats || {};
    const skills = mlRes.skills || [];

    if (!targetJobSkills) {
      db.prepare(`
        UPDATE resumes SET
          extracted_text = ?,
          ats_readiness_score = ?,
          ats_breakdown_json = ?,
          predicted_domain = ?
        WHERE resume_id = ?
      `).run(
        text,
        Number(ats.ats_readiness_score || 0),
        JSON.stringify(ats),
        ats.domain_prediction?.predicted_domain || row.predicted_domain,
        resumeId
      );

      if (skills.length > 0) {
        const ins = db.prepare(`
          INSERT INTO resume_skills (resume_id, skill_id, proficiency) VALUES (?, ?, ?)
          ON CONFLICT(resume_id, skill_id) DO UPDATE SET proficiency = excluded.proficiency
        `);
        for (const sk of skills) {
          ins.run(resumeId, sk.skill_id, sk.proficiency || 'Intermediate');
        }
      }
      await generateAndStoreRecommendations(req.user.user_id, resumeId);
    }

    const updated = db.prepare('SELECT * FROM resumes WHERE resume_id = ?').get(resumeId);
    logAudit(
      req.user.user_id,
      'RESUME_REANALYZED',
      'resume',
      resumeId,
      targetJobSkills ? `Tailored analysis for job #${req.body.job_id} (${row.file_name})` : `Re-analyzed ${row.file_name} — score ${ats.ats_readiness_score}/100`
    );
    res.json({
      message: targetJobSkills ? 'Job-specific ATS tailoring score calculated.' : 'Resume re-analyzed successfully.',
      ats,
      resume: formatResumeRow(updated, true),
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Analysis failed.' });
  }
});

// GET /api/resumes/:resumeId/report-pdf (download full analysis report PDF)
router.get('/:resumeId/report-pdf', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const resumeId = Number(req.params.resumeId);
    const row = db.prepare('SELECT * FROM resumes WHERE resume_id = ? AND user_id = ?').get(resumeId, req.user.user_id);
    if (!row) return res.status(404).json({ error: 'Resume not found.' });

    const parsed = safeJsonParse(row.parsed_data_json, {}) || {};
    const ats = safeJsonParse(row.ats_breakdown_json, {}) || {};
    const skills = getResumeSkills(resumeId);
    const matches = db.prepare(`
      SELECT jr.match_score, jr.eligibility_status, jr.missing_skills, j.title, j.company
      FROM job_recommendations jr
      JOIN jobs j ON j.job_id = jr.job_id
      WHERE jr.resume_id = ? AND j.is_active = 1
      ORDER BY jr.match_score DESC
      LIMIT 8
    `).all(resumeId).map((m) => ({
      ...m,
      missing_skills: safeJsonParse(m.missing_skills, []),
    }));

    const pdfBuf = await exportReportPdf({
      resume_meta: {
        resume_id: row.resume_id,
        file_name: row.file_name,
        candidate_name: req.user.name,
        ats_readiness_score: row.ats_readiness_score,
        predicted_domain: row.predicted_domain,
        uploaded_at: row.uploaded_at,
      },
      parsed,
      ats,
      skills,
      top_matches: matches,
    });

    const baseName = path.parse(row.file_name || 'resume').name.replace(/[^a-zA-Z0-9_-]/g, '_');
    logAudit(req.user.user_id, 'REPORT_PDF_DOWNLOADED', 'resume', resumeId, `Downloaded Readiness Report PDF for ${row.file_name}`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}_Readiness_Report.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Could not generate report PDF.' });
  }
});

// POST /api/resumes/:resumeId/edited-resume-pdf (download structured, zero-overlap ready-to-apply resume PDF)
router.post('/:resumeId/edited-resume-pdf', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const resumeId = Number(req.params.resumeId);
    const row = db.prepare('SELECT * FROM resumes WHERE resume_id = ? AND user_id = ?').get(resumeId, req.user.user_id);
    if (!row) return res.status(404).json({ error: 'Resume not found.' });

    const parsed = safeJsonParse(row.parsed_data_json, {}) || {};
    const skills = getResumeSkills(resumeId);
    const overrides = req.body?.resume_data || {};

    const resumeData = {
      contact: {
        name: req.user.name,
        email: req.user.email,
        ...(parsed.contact || {}),
        ...(overrides.contact || {}),
      },
      eyebrow: overrides.headline !== undefined ? overrides.headline : (parsed.header_meta?.eyebrow || row.predicted_domain || ''),
      tagline: overrides.tagline !== undefined ? overrides.tagline : (parsed.header_meta?.tagline || ''),
      headline: overrides.headline !== undefined ? overrides.headline : (parsed.header_meta?.eyebrow || row.predicted_domain || ''),
      header_meta: parsed.header_meta || {},
      ordered_sections: parsed.ordered_sections || [],
      summary: overrides.summary !== undefined ? overrides.summary : (parsed.summary || ''),
      estimated_years_experience: overrides.estimated_years_experience !== undefined
        ? overrides.estimated_years_experience
        : (parsed.estimated_years_experience || 0),
      predicted_domain: row.predicted_domain || '',
      skills: Array.isArray(overrides.skills) && overrides.skills.length > 0 ? overrides.skills : skills,
      skill_lines: Array.isArray(overrides.skill_lines) ? overrides.skill_lines : (parsed.skill_lines || []),
      experience: Array.isArray(overrides.experience) ? overrides.experience : (parsed.experience || []),
      internships: Array.isArray(overrides.internships) ? overrides.internships : (parsed.internships || []),
      projects: Array.isArray(overrides.projects) ? overrides.projects : (parsed.projects || []),
      education: Array.isArray(overrides.education) ? overrides.education : (parsed.education || []),
      certifications: Array.isArray(overrides.certifications) ? overrides.certifications : (parsed.certifications || []),
      certifications_raw: overrides.certifications_raw !== undefined ? overrides.certifications_raw : (parsed.certifications_raw || ''),
    };

    const pdfBuf = await exportEditedResumePdf({ resume_data: resumeData });
    logAudit(req.user.user_id, 'EDITED_RESUME_PDF_DOWNLOADED', 'resume', resumeId, `Downloaded edited B&W resume PDF for ${resumeData.contact.name}`);
    const baseName = path.parse(resumeData.contact.name || 'Candidate').name.replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}_Ready_Resume.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Could not generate edited resume PDF.' });
  }
});

// DELETE /api/resumes/:resumeId
router.delete('/:resumeId', requireAuth, (req, res) => {
  const db = getDb();
  const resumeId = Number(req.params.resumeId);
  const row = db.prepare('SELECT * FROM resumes WHERE resume_id = ? AND user_id = ?').get(resumeId, req.user.user_id);
  if (!row) return res.status(404).json({ error: 'Resume not found.' });

  if (row.file_path) {
    const fullPath = path.join(UPLOADS_DIR, path.basename(row.file_path));
    if (fs.existsSync(fullPath)) {
      try { fs.unlinkSync(fullPath); } catch { /* ignore */ }
    }
  }
  db.prepare('DELETE FROM resumes WHERE resume_id = ?').run(resumeId);
  logAudit(req.user.user_id, 'RESUME_DELETED', 'resume', resumeId, `Deleted resume: ${row.file_name}`);
  res.json({ message: 'Resume deleted successfully.' });
});

module.exports = router;
