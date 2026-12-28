const express = require('express');
const { getDb, safeJsonParse, logAudit } = require('../db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { getModelInfo, trainModels } = require('../services/mlClient');
const { getJobsWithSkills, getJobWithSkills } = require('../services/jobQueries');

const router = express.Router();

// Protect every admin route on the backend
router.use(requireAuth, requireAdmin);

// GET /api/admin/dashboard
router.get('/dashboard', async (_req, res) => {
  const db = getDb();
  const stats = {
    total_users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
    total_resumes: db.prepare('SELECT COUNT(*) AS c FROM resumes').get().c,
    total_jobs: db.prepare('SELECT COUNT(*) AS c FROM jobs').get().c,
    active_jobs: db.prepare('SELECT COUNT(*) AS c FROM jobs WHERE is_active = 1').get().c,
    total_skills: db.prepare('SELECT COUNT(*) AS c FROM skills').get().c,
    total_recommendations: db.prepare('SELECT COUNT(*) AS c FROM job_recommendations').get().c,
    total_applications: db.prepare('SELECT COUNT(*) AS c FROM job_applications').get().c,
    avg_ats_score: Number((db.prepare('SELECT AVG(ats_readiness_score) AS a FROM resumes').get().a || 0).toFixed(1)),
  };

  const recentLogs = db.prepare(`
    SELECT al.*, u.name AS actor_name, u.email AS actor_email, u.role AS actor_role
    FROM audit_logs al
    LEFT JOIN users u ON u.user_id = al.actor_user_id
    ORDER BY al.created_at DESC, al.log_id DESC
    LIMIT 25
  `).all();

  let modelInfo = null;
  try {
    modelInfo = await getModelInfo();
  } catch {
    modelInfo = { trained: false };
  }

  res.json({ stats, recent_activity: recentLogs, model_info: modelInfo });
});

// GET /api/admin/analytics
router.get('/analytics', (_req, res) => {
  const db = getDb();
  const jobsByCategory = db.prepare(`
    SELECT COALESCE(category, 'Uncategorized') AS category, COUNT(*) AS count
    FROM jobs WHERE is_active = 1
    GROUP BY category ORDER BY count DESC
  `).all();

  const demandedSkills = db.prepare(`
    SELECT s.skill_name, s.category, COUNT(js.job_id) AS job_count, ROUND(SUM(js.weight), 1) AS total_weight
    FROM job_skills js
    JOIN skills s ON s.skill_id = js.skill_id
    JOIN jobs j ON j.job_id = js.job_id
    WHERE j.is_active = 1
    GROUP BY s.skill_id
    ORDER BY job_count DESC, total_weight DESC
    LIMIT 12
  `).all();

  const recRows = db.prepare('SELECT missing_skills, match_score, eligibility_status FROM job_recommendations').all();
  const missingCounts = new Map();
  let matchSum = 0;
  const eligCounts = {};
  for (const r of recRows) {
    matchSum += Number(r.match_score || 0);
    eligCounts[r.eligibility_status || 'Unknown'] = (eligCounts[r.eligibility_status || 'Unknown'] || 0) + 1;
    const miss = safeJsonParse(r.missing_skills, []);
    for (const sk of miss) {
      missingCounts.set(sk, (missingCounts.get(sk) || 0) + 1);
    }
  }
  const topMissingSkills = [...missingCounts.entries()]
    .map(([skill_name, count]) => ({ skill_name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const avgAts = Number((db.prepare('SELECT AVG(ats_readiness_score) AS a FROM resumes').get().a || 0).toFixed(1));
  const avgMatch = recRows.length ? Number((matchSum / recRows.length).toFixed(1)) : 0;

  const regTrend = db.prepare(`
    SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS users
    FROM users
    GROUP BY substr(created_at, 1, 10)
    ORDER BY date ASC
    LIMIT 30
  `).all();

  const atsBuckets = [
    { range: '0–49', count: db.prepare('SELECT COUNT(*) AS c FROM resumes WHERE ats_readiness_score < 50').get().c },
    { range: '50–69', count: db.prepare('SELECT COUNT(*) AS c FROM resumes WHERE ats_readiness_score >= 50 AND ats_readiness_score < 70').get().c },
    { range: '70–84', count: db.prepare('SELECT COUNT(*) AS c FROM resumes WHERE ats_readiness_score >= 70 AND ats_readiness_score < 85').get().c },
    { range: '85–100', count: db.prepare('SELECT COUNT(*) AS c FROM resumes WHERE ats_readiness_score >= 85').get().c },
  ];

  res.json({
    jobs_by_category: jobsByCategory,
    demanded_skills: demandedSkills,
    top_missing_skills: topMissingSkills,
    eligibility_breakdown: Object.entries(eligCounts).map(([status, count]) => ({ status, count })),
    avg_ats_score: avgAts,
    avg_match_score: avgMatch,
    registration_trend: regTrend,
    ats_distribution: atsBuckets,
  });
});

// JOBS CRUD
router.get('/jobs', (_req, res) => {
  res.json({ jobs: getJobsWithSkills(false) });
});

router.post('/jobs', (req, res) => {
  const db = getDb();
  const b = req.body || {};
  if (!b.title || String(b.title).trim().length < 2) {
    return res.status(400).json({ error: 'Job title is required.' });
  }
  const info = db.prepare(`
    INSERT INTO jobs (title, company, description, location, work_mode, category, experience_required, min_years_exp, education_required, employment_type, salary_range, application_url, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(b.title).trim(),
    b.company || 'Company',
    b.description || '',
    b.location || 'Remote',
    b.work_mode || 'Hybrid',
    b.category || 'Software & Web Development',
    b.experience_required || '0–2 years',
    Number(b.min_years_exp || 0),
    b.education_required || "Bachelor's Degree or equivalent",
    b.employment_type || 'Full-time',
    b.salary_range || 'Competitive',
    b.application_url || '',
    b.is_active === false ? 0 : 1
  );
  const jobId = Number(info.lastInsertRowid);

  if (Array.isArray(b.skills)) {
    const ins = db.prepare(`
      INSERT INTO job_skills (job_id, skill_id, is_required, weight) VALUES (?, ?, ?, ?)
      ON CONFLICT(job_id, skill_id) DO UPDATE SET is_required = excluded.is_required, weight = excluded.weight
    `);
    for (const sk of b.skills) {
      if (sk.skill_id) ins.run(jobId, Number(sk.skill_id), sk.is_required === false ? 0 : 1, Number(sk.weight || 1));
    }
  }

  logAudit(req.user.user_id, 'JOB_CREATED', 'job', jobId, `Created job: ${b.title}`);
  res.status(201).json({ job: getJobWithSkills(jobId), message: 'Job created successfully.' });
});

router.put('/jobs/:jobId', (req, res) => {
  const db = getDb();
  const jobId = Number(req.params.jobId);
  const existing = db.prepare('SELECT * FROM jobs WHERE job_id = ?').get(jobId);
  if (!existing) return res.status(404).json({ error: 'Job not found.' });
  const b = req.body || {};

  db.prepare(`
    UPDATE jobs SET
      title = ?, company = ?, description = ?, location = ?, work_mode = ?,
      category = ?, experience_required = ?, min_years_exp = ?, education_required = ?,
      employment_type = ?, salary_range = ?, application_url = ?, is_active = ?
    WHERE job_id = ?
  `).run(
    b.title ?? existing.title,
    b.company ?? existing.company,
    b.description ?? existing.description,
    b.location ?? existing.location,
    b.work_mode ?? existing.work_mode,
    b.category ?? existing.category,
    b.experience_required ?? existing.experience_required,
    b.min_years_exp !== undefined ? Number(b.min_years_exp) : existing.min_years_exp,
    b.education_required ?? existing.education_required,
    b.employment_type ?? existing.employment_type,
    b.salary_range ?? existing.salary_range,
    b.application_url ?? existing.application_url,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    jobId
  );

  if (Array.isArray(b.skills)) {
    db.prepare('DELETE FROM job_skills WHERE job_id = ?').run(jobId);
    const ins = db.prepare('INSERT OR IGNORE INTO job_skills (job_id, skill_id, is_required, weight) VALUES (?, ?, ?, ?)');
    for (const sk of b.skills) {
      if (sk.skill_id) ins.run(jobId, Number(sk.skill_id), sk.is_required === false ? 0 : 1, Number(sk.weight || 1));
    }
  }

  logAudit(req.user.user_id, 'JOB_UPDATED', 'job', jobId, `Updated job: ${b.title ?? existing.title}`);
  res.json({ job: getJobWithSkills(jobId), message: 'Job updated successfully.' });
});

router.delete('/jobs/:jobId', (req, res) => {
  const db = getDb();
  const jobId = Number(req.params.jobId);
  const existing = db.prepare('SELECT title FROM jobs WHERE job_id = ?').get(jobId);
  if (!existing) return res.status(404).json({ error: 'Job not found.' });
  db.prepare('DELETE FROM jobs WHERE job_id = ?').run(jobId);
  logAudit(req.user.user_id, 'JOB_DELETED', 'job', jobId, `Deleted job: ${existing.title}`);
  res.json({ message: 'Job deleted successfully.' });
});

// SKILLS CRUD
router.get('/skills', (_req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT s.*, COUNT(DISTINCT js.job_id) AS job_count, COUNT(DISTINCT rs.resume_id) AS resume_count
    FROM skills s
    LEFT JOIN job_skills js ON js.skill_id = s.skill_id
    LEFT JOIN resume_skills rs ON rs.skill_id = s.skill_id
    GROUP BY s.skill_id
    ORDER BY s.category, s.skill_name
  `).all();
  res.json({ skills: rows });
});

router.post('/skills', (req, res) => {
  const db = getDb();
  const name = String(req.body?.skill_name || '').trim();
  const category = String(req.body?.category || 'General').trim();
  if (!name) return res.status(400).json({ error: 'Skill name is required.' });
  const existing = db.prepare('SELECT skill_id FROM skills WHERE skill_name = ? COLLATE NOCASE').get(name);
  if (existing) return res.status(409).json({ error: 'Skill already exists in the catalogue.' });
  const info = db.prepare('INSERT INTO skills (skill_name, category) VALUES (?, ?)').run(name, category);
  logAudit(req.user.user_id, 'SKILL_CREATED', 'skill', Number(info.lastInsertRowid), `Added ${name} (${category})`);
  res.status(201).json({ skill: { skill_id: Number(info.lastInsertRowid), skill_name: name, category }, message: 'Skill added.' });
});

router.put('/skills/:skillId', (req, res) => {
  const db = getDb();
  const skillId = Number(req.params.skillId);
  const name = String(req.body?.skill_name || '').trim();
  const category = String(req.body?.category || 'General').trim();
  if (!name) return res.status(400).json({ error: 'Skill name is required.' });
  db.prepare('UPDATE skills SET skill_name = ?, category = ? WHERE skill_id = ?').run(name, category, skillId);
  logAudit(req.user.user_id, 'SKILL_UPDATED', 'skill', skillId, `Updated to ${name} (${category})`);
  res.json({ message: 'Skill updated.' });
});

router.delete('/skills/:skillId', (req, res) => {
  const db = getDb();
  const skillId = Number(req.params.skillId);
  db.prepare('DELETE FROM skills WHERE skill_id = ?').run(skillId);
  logAudit(req.user.user_id, 'SKILL_DELETED', 'skill', skillId, 'Removed skill');
  res.json({ message: 'Skill removed.' });
});

// GET /api/admin/activity (full filterable user movement & audit log)
router.get('/activity', (req, res) => {
  const db = getDb();
  const userId = req.query.user_id ? Number(req.query.user_id) : null;
  const category = String(req.query.category || 'All');
  const q = String(req.query.q || '').trim().toLowerCase();
  const limit = Math.min(500, Math.max(10, Number(req.query.limit) || 150));

  let sql = `
    SELECT al.*, u.name AS actor_name, u.email AS actor_email, u.role AS actor_role
    FROM audit_logs al
    LEFT JOIN users u ON u.user_id = al.actor_user_id
    WHERE 1=1
  `;
  const params = [];
  if (userId) {
    sql += ' AND al.actor_user_id = ?';
    params.push(userId);
  }
  const catMap = {
    Auth: ['USER_REGISTERED', 'USER_LOGIN', 'USER_LOGIN_FAILED', 'USER_LOGIN_BLOCKED', 'USER_LOGOUT', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'ACCOUNT_DELETED'],
    Resumes: ['RESUME_UPLOADED', 'RESUME_UPDATED', 'RESUME_REANALYZED', 'RESUME_DELETED', 'RESUME_DOWNLOADED', 'REPORT_PDF_DOWNLOADED', 'EDITED_RESUME_PDF_DOWNLOADED'],
    Jobs: ['JOB_VIEWED', 'JOB_SAVED', 'JOB_UNSAVED', 'RECOMMENDATIONS_GENERATED', 'RECOMMENDATION_VIEWED', 'SKILL_GAP_PROGRESS_UPDATED'],
    Applications: ['APPLICATION_CREATED', 'APPLICATION_STATUS_UPDATED'],
    Profile: ['PROFILE_UPDATED', 'SKILLS_UPDATED', 'PROFILE_ITEM_ADDED', 'PROFILE_ITEM_DELETED'],
    Navigation: ['PAGE_VISITED'],
    Admin: ['ADMIN_CONFIGURED', 'JOB_CREATED', 'JOB_UPDATED', 'JOB_DELETED', 'SKILL_CREATED', 'SKILL_UPDATED', 'SKILL_DELETED', 'USER_UPDATED', 'MODEL_RETRAINED'],
  };
  if (category !== 'All' && catMap[category]) {
    const actions = catMap[category];
    sql += ` AND al.action IN (${actions.map(() => '?').join(',')})`;
    params.push(...actions);
  }
  if (q) {
    sql += " AND (LOWER(COALESCE(al.action, '')) LIKE ? OR LOWER(COALESCE(al.details, '')) LIKE ? OR LOWER(COALESCE(u.name, '')) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ?)";
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  sql += ' ORDER BY al.created_at DESC, al.log_id DESC LIMIT ?';
  params.push(limit);

  const logs = db.prepare(sql).all(...params);
  const users = db.prepare('SELECT user_id, name, email, role FROM users ORDER BY name ASC').all();
  res.json({ logs, users, total: logs.length });
});

// USERS MANAGEMENT (returns full user data + exact resume uploader usage count)
router.get('/users', (_req, res) => {
  const db = getDb();
  const baseUsers = db.prepare(`
    SELECT u.user_id, u.name, u.email, u.role, u.status, u.created_at,
           p.phone, p.location, p.headline, p.summary, p.linkedin_url, p.github_url, p.portfolio_url,
           p.years_of_experience, p.highest_education_tier
    FROM users u
    LEFT JOIN profiles p ON p.user_id = u.user_id
    ORDER BY u.created_at DESC, u.user_id DESC
  `).all();

  const users = baseUsers.map((u) => {
    const resumes = db.prepare(
      'SELECT resume_id, file_name, ats_readiness_score, predicted_domain, uploaded_at FROM resumes WHERE user_id = ? ORDER BY uploaded_at DESC, resume_id DESC'
    ).all(u.user_id);
    const uploadLogs = db.prepare(
      "SELECT COUNT(*) AS c FROM audit_logs WHERE actor_user_id = ? AND action = 'RESUME_UPLOADED'"
    ).get(u.user_id).c;
    const reportDownloads = db.prepare(
      "SELECT COUNT(*) AS c FROM audit_logs WHERE actor_user_id = ? AND action = 'REPORT_PDF_DOWNLOADED'"
    ).get(u.user_id).c;
    const editedDownloads = db.prepare(
      "SELECT COUNT(*) AS c FROM audit_logs WHERE actor_user_id = ? AND action = 'EDITED_RESUME_PDF_DOWNLOADED'"
    ).get(u.user_id).c;
    const savedJobsCount = db.prepare('SELECT COUNT(*) AS c FROM saved_jobs WHERE user_id = ?').get(u.user_id).c;
    const applicationCount = db.prepare('SELECT COUNT(*) AS c FROM job_applications WHERE user_id = ?').get(u.user_id).c;
    const actStats = db.prepare('SELECT COUNT(*) AS c, MAX(created_at) AS last_at FROM audit_logs WHERE actor_user_id = ?').get(u.user_id);
    const scores = resumes.map((r) => Number(r.ats_readiness_score || 0)).filter((n) => !Number.isNaN(n));
    const latest = resumes[0] || null;
    const applications = db.prepare(`
      SELECT a.application_id, a.status, a.applied_at, j.title, j.company
      FROM job_applications a
      LEFT JOIN jobs j ON j.job_id = a.job_id
      WHERE a.user_id = ?
      ORDER BY a.applied_at DESC
    `).all(u.user_id);

    return {
      user_id: u.user_id,
      name: u.name,
      email: u.email,
      role: u.role,
      status: u.status,
      created_at: u.created_at,
      profile: {
        phone: u.phone || '',
        location: u.location || '',
        headline: u.headline || '',
        summary: u.summary || '',
        linkedin_url: u.linkedin_url || '',
        github_url: u.github_url || '',
        portfolio_url: u.portfolio_url || '',
        years_of_experience: u.years_of_experience ?? 0,
        highest_education_tier: u.highest_education_tier ?? 0,
      },
      resume_count: resumes.length,
      upload_count: Math.max(uploadLogs, resumes.length),
      report_downloads: reportDownloads,
      edited_resume_downloads: editedDownloads,
      saved_jobs_count: savedJobsCount,
      application_count: applicationCount,
      activity_count: actStats.c || 0,
      last_active_at: actStats.last_at || null,
      best_ats_score: scores.length ? Number(Math.max(...scores).toFixed(1)) : null,
      latest_resume_name: latest?.file_name || null,
      latest_domain: latest?.predicted_domain || null,
      resumes,
      applications,
    };
  });

  res.json({ users });
});

router.patch('/users/:userId', (req, res) => {
  const db = getDb();
  const userId = Number(req.params.userId);
  const existing = db.prepare('SELECT user_id, role, status, email FROM users WHERE user_id = ?').get(userId);
  if (!existing) return res.status(404).json({ error: 'User not found.' });

  const role = req.body?.role || existing.role;
  const status = req.body?.status || existing.status;
  if (!['candidate', 'admin'].includes(role) || !['active', 'suspended'].includes(status)) {
    return res.status(400).json({ error: 'Invalid role or status.' });
  }
  if (userId === req.user.user_id && status === 'suspended') {
    return res.status(400).json({ error: 'You cannot suspend your own admin account.' });
  }
  db.prepare('UPDATE users SET role = ?, status = ? WHERE user_id = ?').run(role, status, userId);
  logAudit(req.user.user_id, 'USER_UPDATED', 'user', userId, `${existing.email} -> role=${role}, status=${status}`);
  res.json({ message: 'User account updated.' });
});

// GET /api/admin/resumes/:resumeId (allow admin to manually inspect any user's uploaded resume)
router.get('/resumes/:resumeId', (req, res) => {
  const db = getDb();
  const resumeId = Number(req.params.resumeId);
  const row = db.prepare(`
    SELECT r.*, u.name AS owner_name, u.email AS owner_email
    FROM resumes r
    LEFT JOIN users u ON u.user_id = r.user_id
    WHERE r.resume_id = ?
  `).get(resumeId);
  if (!row) return res.status(404).json({ error: 'Resume not found.' });
  res.json({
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
      parsed_data: safeJsonParse(row.parsed_data_json, {}),
      ats_breakdown: safeJsonParse(row.ats_breakdown_json, {}),
      has_original_file: Boolean(row.file_path),
      download_url: `/api/resumes/${row.resume_id}/download`,
    },
  });
});

// POST /api/admin/broadcast (manual update notification sent to ALL active users ONLY when admin clicks Send)
router.post('/broadcast', (req, res) => {
  const db = getDb();
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const message = String(req.body?.message || '').trim().slice(0, 2000);
  if (title.length < 2 || message.length < 5) {
    return res.status(400).json({ error: 'Please enter both a clear title and update message.' });
  }
  const activeUsers = db.prepare("SELECT user_id FROM users WHERE status = 'active'").all();
  const ins = db.prepare('INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)');
  for (const u of activeUsers) {
    ins.run(u.user_id, title, message, 'info');
  }
  logAudit(req.user.user_id, 'ADMIN_BROADCAST_SENT', 'notification', 'all', `${title} -> sent to ${activeUsers.length} user(s)`);
  res.json({ ok: true, sent_count: activeUsers.length, message: `Sent notification to ${activeUsers.length} user(s).` });
});

// ML MODEL RETRAIN
router.post('/model/retrain', async (req, res) => {
  try {
    const result = await trainModels();
    logAudit(req.user.user_id, 'MODEL_RETRAINED', 'ml_model', 'ensemble', `Retrained on ${result.metrics?.training_samples} samples`);
    res.json({ message: 'ML models retrained on your local database.', metrics: result.metrics });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Model retraining failed.' });
  }
});

module.exports = router;
