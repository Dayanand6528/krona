const { getDb, safeJsonParse } = require('../db');
const { matchResumeJobs } = require('./mlClient');

function getAllSkills() {
  const db = getDb();
  return db.prepare('SELECT skill_id, skill_name, category FROM skills ORDER BY category, skill_name').all();
}

function getJobsWithSkills(onlyActive = true) {
  const db = getDb();
  const jobs = onlyActive
    ? db.prepare('SELECT * FROM jobs WHERE is_active = 1 ORDER BY posted_at DESC, job_id DESC').all()
    : db.prepare('SELECT * FROM jobs ORDER BY posted_at DESC, job_id DESC').all();

  const skillRows = db.prepare(`
    SELECT js.job_id, s.skill_id, s.skill_name, s.category, js.is_required, js.weight
    FROM job_skills js
    JOIN skills s ON s.skill_id = js.skill_id
    ORDER BY js.is_required DESC, js.weight DESC, s.skill_name
  `).all();

  const map = new Map();
  for (const row of skillRows) {
    if (!map.has(row.job_id)) map.set(row.job_id, []);
    map.get(row.job_id).push({
      skill_id: row.skill_id,
      skill_name: row.skill_name,
      category: row.category,
      is_required: Boolean(row.is_required),
      weight: Number(row.weight),
    });
  }

  return jobs.map((j) => ({
    ...j,
    is_active: Boolean(j.is_active),
    skills: map.get(j.job_id) || [],
  }));
}

function getJobWithSkills(jobId) {
  const db = getDb();
  const job = db.prepare('SELECT * FROM jobs WHERE job_id = ?').get(jobId);
  if (!job) return null;
  const skills = db.prepare(`
    SELECT s.skill_id, s.skill_name, s.category, js.is_required, js.weight
    FROM job_skills js
    JOIN skills s ON s.skill_id = js.skill_id
    WHERE js.job_id = ?
    ORDER BY js.is_required DESC, js.weight DESC, s.skill_name
  `).all(jobId);
  return {
    ...job,
    is_active: Boolean(job.is_active),
    skills: skills.map((s) => ({ ...s, is_required: Boolean(s.is_required), weight: Number(s.weight) })),
  };
}

function getLatestResumeForUser(userId) {
  const db = getDb();
  return (
    db.prepare('SELECT * FROM resumes WHERE user_id = ? ORDER BY is_primary DESC, uploaded_at DESC, resume_id DESC LIMIT 1').get(userId) ||
    null
  );
}

function getResumeSkills(resumeId) {
  const db = getDb();
  return db.prepare(`
    SELECT s.skill_id, s.skill_name, s.category, rs.proficiency
    FROM resume_skills rs
    JOIN skills s ON s.skill_id = rs.skill_id
    WHERE rs.resume_id = ?
    ORDER BY s.category, s.skill_name
  `).all(resumeId);
}

async function generateAndStoreRecommendations(userId, resumeId) {
  const db = getDb();
  const resume = db.prepare('SELECT * FROM resumes WHERE resume_id = ? AND user_id = ?').get(resumeId, userId);
  if (!resume) {
    const err = new Error('Resume not found.');
    err.status = 404;
    throw err;
  }

  const profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(userId) || {};
  const parsed = safeJsonParse(resume.parsed_data_json, {}) || {};
  const candidateSkills = getResumeSkills(resumeId);
  const activeJobs = getJobsWithSkills(true);

  const candidateYears = Number(profile.years_of_experience || parsed.estimated_years_experience || 0);
  const candidateEduTier = Number(profile.highest_education_tier || parsed.highest_education_tier || 0);

  const mlRes = await matchResumeJobs({
    candidate_skills: candidateSkills,
    jobs: activeJobs,
    resume_text: resume.extracted_text || '',
    candidate_years: candidateYears,
    candidate_edu_tier: candidateEduTier,
    preferred_location: profile.preferred_locations || '',
    preferred_work_mode: profile.preferred_work_mode || 'Any',
    ats_score: Number(resume.ats_readiness_score || 0),
  });

  const recommendations = mlRes.recommendations || [];

  // Remove stale recommendations for inactive/deleted jobs on this resume
  const activeIds = new Set(activeJobs.map((j) => j.job_id));
  const existingRecs = db.prepare('SELECT recommendation_id, job_id FROM job_recommendations WHERE resume_id = ?').all(resumeId);
  const delStmt = db.prepare('DELETE FROM job_recommendations WHERE recommendation_id = ?');
  for (const r of existingRecs) {
    if (!activeIds.has(r.job_id)) delStmt.run(r.recommendation_id);
  }

  const upsert = db.prepare(`
    INSERT INTO job_recommendations (
      resume_id, job_id, match_score, required_match_score, preferred_match_score,
      semantic_score, ats_score, eligibility_status, matched_skills, missing_skills, explanation_json, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(resume_id, job_id) DO UPDATE SET
      match_score = excluded.match_score,
      required_match_score = excluded.required_match_score,
      preferred_match_score = excluded.preferred_match_score,
      semantic_score = excluded.semantic_score,
      ats_score = excluded.ats_score,
      eligibility_status = excluded.eligibility_status,
      matched_skills = excluded.matched_skills,
      missing_skills = excluded.missing_skills,
      explanation_json = excluded.explanation_json,
      created_at = datetime('now')
  `);

  for (const rec of recommendations) {
    upsert.run(
      resumeId,
      rec.job_id,
      rec.match_score,
      rec.required_match_score,
      rec.preferred_match_score,
      rec.semantic_score,
      rec.ats_score,
      rec.eligibility_status,
      JSON.stringify(rec.matched_skills || []),
      JSON.stringify(rec.missing_skills || []),
      JSON.stringify({
        matched_required_skills: rec.matched_required_skills || [],
        missing_required_skills: rec.missing_required_skills || [],
        matched_preferred_skills: rec.matched_preferred_skills || [],
        missing_preferred_skills: rec.missing_preferred_skills || [],
        eligibility_checks: rec.eligibility_checks || {},
        reasons: rec.reasons || [],
        suggestions: rec.suggestions || [],
      })
    );
  }

  return recommendations;
}

module.exports = {
  getAllSkills,
  getJobsWithSkills,
  getJobWithSkills,
  getLatestResumeForUser,
  getResumeSkills,
  generateAndStoreRecommendations,
};
