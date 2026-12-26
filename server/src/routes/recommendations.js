const express = require('express');
const { getDb, safeJsonParse, createNotification, logAudit } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { analyzeSkillGaps } = require('../services/mlClient');
const {
  getJobsWithSkills,
  getLatestResumeForUser,
  getResumeSkills,
  generateAndStoreRecommendations,
} = require('../services/jobQueries');

const router = express.Router();

function formatRecRow(r, userId) {
  const db = getDb();
  const explanation = safeJsonParse(r.explanation_json, {}) || {};
  const saved = userId
    ? Boolean(db.prepare('SELECT 1 FROM saved_jobs WHERE user_id = ? AND job_id = ?').get(userId, r.job_id))
    : false;
  const app = userId
    ? db.prepare('SELECT application_id, status FROM job_applications WHERE user_id = ? AND job_id = ?').get(userId, r.job_id)
    : null;
  return {
    recommendation_id: r.recommendation_id,
    resume_id: r.resume_id,
    job_id: r.job_id,
    title: r.title,
    company: r.company,
    description: r.description,
    location: r.location,
    work_mode: r.work_mode,
    category: r.category,
    experience_required: r.experience_required,
    min_years_exp: r.min_years_exp,
    education_required: r.education_required,
    employment_type: r.employment_type,
    salary_range: r.salary_range,
    application_url: r.application_url,
    posted_at: r.posted_at,
    match_score: Number(r.match_score || 0),
    required_match_score: Number(r.required_match_score || 0),
    preferred_match_score: Number(r.preferred_match_score || 0),
    semantic_score: Number(r.semantic_score || 0),
    ats_score: Number(r.ats_score || 0),
    eligibility_status: r.eligibility_status || 'Eligible',
    matched_skills: safeJsonParse(r.matched_skills, []),
    missing_skills: safeJsonParse(r.missing_skills, []),
    matched_required_skills: explanation.matched_required_skills || [],
    missing_required_skills: explanation.missing_required_skills || [],
    matched_preferred_skills: explanation.matched_preferred_skills || [],
    missing_preferred_skills: explanation.missing_preferred_skills || [],
    eligibility_checks: explanation.eligibility_checks || {},
    reasons: explanation.reasons || [],
    suggestions: explanation.suggestions || [],
    is_saved: saved,
    application_status: app ? app.status : null,
    created_at: r.created_at,
  };
}

// GET /api/recommendations
router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const resumeId = req.query.resume_id
    ? Number(req.query.resume_id)
    : getLatestResumeForUser(req.user.user_id)?.resume_id;

  if (!resumeId) {
    return res.json({ resume: null, recommendations: [], total: 0 });
  }
  const resume = db.prepare('SELECT resume_id, file_name, ats_readiness_score, predicted_domain, uploaded_at FROM resumes WHERE resume_id = ? AND user_id = ?').get(resumeId, req.user.user_id);
  if (!resume) return res.status(404).json({ error: 'Resume not found.' });

  const rows = db.prepare(`
    SELECT jr.*, j.title, j.company, j.description, j.location, j.work_mode, j.category,
           j.experience_required, j.min_years_exp, j.education_required, j.employment_type,
           j.salary_range, j.application_url, j.posted_at
    FROM job_recommendations jr
    JOIN jobs j ON j.job_id = jr.job_id
    WHERE jr.resume_id = ? AND j.is_active = 1
    ORDER BY
      CASE jr.eligibility_status
        WHEN 'Eligible' THEN 0
        WHEN 'Partially Eligible' THEN 1
        WHEN 'Pending Mapping' THEN 2
        ELSE 3
      END,
      jr.match_score DESC,
      jr.semantic_score DESC
  `).all(resumeId);

  res.json({
    resume,
    recommendations: rows.map((r) => formatRecRow(r, req.user.user_id)),
    total: rows.length,
  });
});

// GET /api/recommendations/skill-gaps
router.get('/skill-gaps', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    const latest = getLatestResumeForUser(req.user.user_id);
    const candidateSkills = latest ? getResumeSkills(latest.resume_id) : [];
    const activeJobs = getJobsWithSkills(true);
    const category = req.query.category || 'All';

    const analysis = await analyzeSkillGaps({
      candidate_skills: candidateSkills,
      jobs: activeJobs,
      target_category: category,
    });

    const progressRows = db.prepare('SELECT skill_id, status FROM learning_progress WHERE user_id = ?').all(req.user.user_id);
    const progMap = new Map(progressRows.map((p) => [p.skill_id, p.status]));

    const missing = (analysis.missing_skills_priority || []).map((item) => ({
      ...item,
      learning_status: progMap.get(item.skill_id) || 'Not Started',
    }));

    const categories = [...new Set(activeJobs.map((j) => j.category).filter(Boolean))].sort();

    res.json({
      has_resume: Boolean(latest),
      categories,
      total_jobs_analyzed: analysis.total_jobs_analyzed || 0,
      possessed_skills_in_demand: analysis.possessed_skills_in_demand || [],
      missing_skills_priority: missing,
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Skill gap analysis failed.' });
  }
});

// PUT /api/recommendations/skill-gaps/:skillId/progress
router.put('/skill-gaps/:skillId/progress', requireAuth, (req, res) => {
  const db = getDb();
  const skillId = Number(req.params.skillId);
  const status = String(req.body?.status || 'Learning');
  const allowed = ['Not Started', 'Learning', 'Completed'];
  if (!allowed.includes(status)) {
    return res.status(400).json({ error: 'Invalid learning status.' });
  }
  db.prepare(`
    INSERT INTO learning_progress (user_id, skill_id, status, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(user_id, skill_id) DO UPDATE SET status = excluded.status, updated_at = datetime('now')
  `).run(req.user.user_id, skillId, status);
  const sk = db.prepare('SELECT skill_name FROM skills WHERE skill_id = ?').get(skillId);
  logAudit(req.user.user_id, 'SKILL_GAP_PROGRESS_UPDATED', 'skill', skillId, `Marked ${sk ? sk.skill_name : 'skill #' + skillId} as ${status}`);
  res.json({ message: 'Learning progress updated.', skill_id: skillId, status });
});

// POST /api/recommendations/generate
router.post('/generate', requireAuth, async (req, res) => {
  try {
    const resumeId = req.body?.resume_id
      ? Number(req.body.resume_id)
      : getLatestResumeForUser(req.user.user_id)?.resume_id;
    if (!resumeId) {
      return res.status(400).json({ error: 'Please upload a resume before generating recommendations.' });
    }
    const recs = await generateAndStoreRecommendations(req.user.user_id, resumeId);
    createNotification(
      req.user.user_id,
      'Recommendations Refreshed',
      `Evaluated ${recs.length} active job listings against your resume skills and eligibility criteria.`,
      'info'
    );
    logAudit(req.user.user_id, 'RECOMMENDATIONS_GENERATED', 'resume', resumeId, `Generated ${recs.length} ranked job recommendations`);
    res.json({ message: `Generated ${recs.length} ranked recommendations.`, total: recs.length });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to generate recommendations.' });
  }
});

// GET /api/recommendations/:recommendationId
router.get('/:recommendationId', requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare(`
    SELECT jr.*, r.user_id, j.title, j.company, j.description, j.location, j.work_mode, j.category,
           j.experience_required, j.min_years_exp, j.education_required, j.employment_type,
           j.salary_range, j.application_url, j.posted_at
    FROM job_recommendations jr
    JOIN resumes r ON r.resume_id = jr.resume_id
    JOIN jobs j ON j.job_id = jr.job_id
    WHERE jr.recommendation_id = ?
  `).get(Number(req.params.recommendationId));

  if (!row) return res.status(404).json({ error: 'Recommendation not found.' });
  if (row.user_id !== req.user.user_id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Unauthorized access to this recommendation.' });
  }

  const jobSkills = db.prepare(`
    SELECT s.skill_id, s.skill_name, s.category, js.is_required, js.weight
    FROM job_skills js
    JOIN skills s ON s.skill_id = js.skill_id
    WHERE js.job_id = ?
    ORDER BY js.is_required DESC, js.weight DESC
  `).all(row.job_id);

  logAudit(req.user.user_id, 'RECOMMENDATION_VIEWED', 'recommendation', row.recommendation_id, `Opened match details: ${row.title} at ${row.company} (${Math.round(row.match_score || 0)}%)`);
  res.json({
    recommendation: {
      ...formatRecRow(row, req.user.user_id),
      all_job_skills: jobSkills.map((s) => ({ ...s, is_required: Boolean(s.is_required), weight: Number(s.weight) })),
    },
  });
});

module.exports = router;
