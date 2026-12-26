const express = require('express');
const { getDb, logAudit } = require('../db');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { getJobsWithSkills, getJobWithSkills, getLatestResumeForUser } = require('../services/jobQueries');

const router = express.Router();

function enrichJobsWithUserData(jobs, userId) {
  if (!userId || jobs.length === 0) return jobs;
  const db = getDb();
  const savedSet = new Set(
    db.prepare('SELECT job_id FROM saved_jobs WHERE user_id = ?').all(userId).map((r) => r.job_id)
  );
  const appSet = new Map(
    db.prepare('SELECT job_id, status FROM job_applications WHERE user_id = ?').all(userId).map((r) => [r.job_id, r.status])
  );
  const latestResume = getLatestResumeForUser(userId);
  const recMap = new Map();
  if (latestResume) {
    const recs = db.prepare(
      'SELECT recommendation_id, job_id, match_score, eligibility_status FROM job_recommendations WHERE resume_id = ?'
    ).all(latestResume.resume_id);
    for (const r of recs) recMap.set(r.job_id, r);
  }

  return jobs.map((j) => {
    const rec = recMap.get(j.job_id);
    return {
      ...j,
      is_saved: savedSet.has(j.job_id),
      application_status: appSet.get(j.job_id) || null,
      match_score: rec ? Number(rec.match_score) : null,
      eligibility_status: rec ? rec.eligibility_status : null,
      recommendation_id: rec ? rec.recommendation_id : null,
    };
  });
}

function queryJobs(req, res) {
  const {
    q = '',
    category = '',
    location = '',
    work_mode = '',
    employment_type = '',
    experience = '',
    skill = '',
    min_match = '',
    sort = 'match',
    page = '1',
    limit = '12',
  } = req.query;

  let jobs = enrichJobsWithUserData(getJobsWithSkills(true), req.user?.user_id);

  if (q) {
    const ql = String(q).toLowerCase();
    jobs = jobs.filter(
      (j) =>
        (j.title || '').toLowerCase().includes(ql) ||
        (j.company || '').toLowerCase().includes(ql) ||
        (j.description || '').toLowerCase().includes(ql) ||
        (j.category || '').toLowerCase().includes(ql) ||
        j.skills.some((s) => s.skill_name.toLowerCase().includes(ql))
    );
  }
  if (category && category !== 'All') {
    jobs = jobs.filter((j) => (j.category || '').toLowerCase() === String(category).toLowerCase());
  }
  if (location) {
    const ll = String(location).toLowerCase();
    jobs = jobs.filter((j) => (j.location || '').toLowerCase().includes(ll));
  }
  if (work_mode && work_mode !== 'All') {
    jobs = jobs.filter((j) => (j.work_mode || '').toLowerCase() === String(work_mode).toLowerCase());
  }
  if (employment_type && employment_type !== 'All') {
    jobs = jobs.filter((j) => (j.employment_type || '').toLowerCase() === String(employment_type).toLowerCase());
  }
  if (experience && experience !== 'All') {
    if (experience === 'entry') jobs = jobs.filter((j) => Number(j.min_years_exp) <= 1);
    else if (experience === 'mid') jobs = jobs.filter((j) => Number(j.min_years_exp) >= 1 && Number(j.min_years_exp) <= 3);
    else if (experience === 'senior') jobs = jobs.filter((j) => Number(j.min_years_exp) >= 3);
  }
  if (skill) {
    const sl = String(skill).toLowerCase();
    jobs = jobs.filter((j) => j.skills.some((s) => s.skill_name.toLowerCase().includes(sl)));
  }
  if (min_match !== '' && !Number.isNaN(Number(min_match))) {
    const threshold = Number(min_match);
    jobs = jobs.filter((j) => j.match_score !== null && j.match_score >= threshold);
  }

  if (sort === 'match') {
    jobs.sort((a, b) => (b.match_score ?? -1) - (a.match_score ?? -1) || b.job_id - a.job_id);
  } else if (sort === 'newest') {
    jobs.sort((a, b) => String(b.posted_at).localeCompare(String(a.posted_at)) || b.job_id - a.job_id);
  } else if (sort === 'title') {
    jobs.sort((a, b) => String(a.title).localeCompare(String(b.title)));
  }

  const pageNum = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(limit) || 12));
  const total = jobs.length;
  const start = (pageNum - 1) * pageSize;
  const paginated = jobs.slice(start, start + pageSize);

  const db = getDb();
  const categories = db.prepare('SELECT DISTINCT category FROM jobs WHERE is_active = 1 AND category IS NOT NULL ORDER BY category').all().map((r) => r.category);

  res.json({
    jobs: paginated,
    total,
    page: pageNum,
    limit: pageSize,
    total_pages: Math.max(1, Math.ceil(total / pageSize)),
    categories,
  });
}

router.get('/', optionalAuth, queryJobs);
router.get('/search', optionalAuth, queryJobs);

router.get('/saved', requireAuth, (req, res) => {
  const db = getDb();
  const ids = db.prepare('SELECT job_id FROM saved_jobs WHERE user_id = ? ORDER BY saved_at DESC').all(req.user.user_id);
  const jobs = ids.map((r) => getJobWithSkills(r.job_id)).filter(Boolean);
  res.json({ jobs: enrichJobsWithUserData(jobs, req.user.user_id) });
});

router.get('/:jobId', optionalAuth, (req, res) => {
  const job = getJobWithSkills(Number(req.params.jobId));
  if (!job) return res.status(404).json({ error: 'Job not found.' });
  if (req.user?.user_id) {
    logAudit(req.user.user_id, 'JOB_VIEWED', 'job', job.job_id, `Viewed job: ${job.title} at ${job.company}`);
  }
  const enriched = enrichJobsWithUserData([job], req.user?.user_id)[0];
  res.json({ job: enriched });
});

router.post('/:jobId/save', requireAuth, (req, res) => {
  const db = getDb();
  const jobId = Number(req.params.jobId);
  const exists = db.prepare('SELECT job_id, title, company FROM jobs WHERE job_id = ?').get(jobId);
  if (!exists) return res.status(404).json({ error: 'Job not found.' });
  db.prepare('INSERT OR IGNORE INTO saved_jobs (user_id, job_id) VALUES (?, ?)').run(req.user.user_id, jobId);
  logAudit(req.user.user_id, 'JOB_SAVED', 'job', jobId, `Saved job: ${exists.title} at ${exists.company}`);
  res.json({ message: 'Job saved to your bookmarks.', is_saved: true });
});

router.delete('/:jobId/save', requireAuth, (req, res) => {
  const db = getDb();
  const jobId = Number(req.params.jobId);
  const exists = db.prepare('SELECT title, company FROM jobs WHERE job_id = ?').get(jobId);
  db.prepare('DELETE FROM saved_jobs WHERE user_id = ? AND job_id = ?').run(req.user.user_id, jobId);
  logAudit(req.user.user_id, 'JOB_UNSAVED', 'job', jobId, `Removed saved job: ${exists ? exists.title : jobId}`);
  res.json({ message: 'Removed from saved jobs.', is_saved: false });
});

module.exports = router;
