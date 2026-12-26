const express = require('express');
const { getDb, createNotification, logAudit } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { getLatestResumeForUser } = require('../services/jobQueries');

const router = express.Router();

// POST /api/applications
router.post('/', requireAuth, (req, res) => {
  const db = getDb();
  const jobId = Number(req.body?.job_id);
  const notes = req.body?.notes ? String(req.body.notes).slice(0, 1000) : null;
  const resumeId = req.body?.resume_id
    ? Number(req.body.resume_id)
    : getLatestResumeForUser(req.user.user_id)?.resume_id || null;

  const job = db.prepare('SELECT job_id, title, company FROM jobs WHERE job_id = ?').get(jobId);
  if (!job) return res.status(404).json({ error: 'Job not found.' });

  const existing = db.prepare('SELECT application_id FROM job_applications WHERE user_id = ? AND job_id = ?').get(
    req.user.user_id,
    jobId
  );
  if (existing) {
    return res.status(409).json({ error: 'You have already applied to this job.' });
  }

  const info = db.prepare(
    'INSERT INTO job_applications (user_id, job_id, resume_id, status, notes) VALUES (?, ?, ?, ?, ?)'
  ).run(req.user.user_id, jobId, resumeId, 'Applied', notes);

  createNotification(
    req.user.user_id,
    'Application Tracked',
    `Your application for ${job.title} at ${job.company} is recorded (local tracker).`,
    'success'
  );

  logAudit(req.user.user_id, 'APPLICATION_CREATED', 'application', Number(info.lastInsertRowid), `Applied to ${job.title} at ${job.company}`);

  const row = db.prepare('SELECT * FROM job_applications WHERE application_id = ?').get(Number(info.lastInsertRowid));
  res.status(201).json({ application: row, message: 'Application submitted and tracked.' });
});

// GET /api/applications
router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare(`
    SELECT a.*, j.title, j.company, j.location, j.work_mode, j.employment_type, j.salary_range,
           r.file_name AS resume_file_name,
           jr.match_score, jr.eligibility_status
    FROM job_applications a
    JOIN jobs j ON j.job_id = a.job_id
    LEFT JOIN resumes r ON r.resume_id = a.resume_id
    LEFT JOIN job_recommendations jr ON jr.resume_id = a.resume_id AND jr.job_id = a.job_id
    WHERE a.user_id = ?
    ORDER BY a.updated_at DESC, a.application_id DESC
  `).all(req.user.user_id);
  res.json({ applications: rows });
});

// PATCH /api/applications/:applicationId
router.patch('/:applicationId', requireAuth, (req, res) => {
  const db = getDb();
  const appId = Number(req.params.applicationId);
  const existing = db.prepare('SELECT * FROM job_applications WHERE application_id = ? AND user_id = ?').get(
    appId,
    req.user.user_id
  );
  if (!existing) return res.status(404).json({ error: 'Application not found.' });

  const allowedStatuses = ['Applied', 'Interviewing', 'Shortlisted', 'Offer', 'Rejected', 'Withdrawn'];
  const status = req.body?.status || existing.status;
  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid status value.' });
  }
  const notes = req.body?.notes !== undefined ? String(req.body.notes).slice(0, 1000) : existing.notes;
  db.prepare("UPDATE job_applications SET status = ?, notes = ?, updated_at = datetime('now') WHERE application_id = ?").run(
    status,
    notes,
    appId
  );
  const updated = db.prepare('SELECT * FROM job_applications WHERE application_id = ?').get(appId);
  logAudit(req.user.user_id, 'APPLICATION_STATUS_UPDATED', 'application', appId, `Status changed to ${status}`);
  res.json({ application: updated, message: 'Application updated.' });
});

module.exports = router;
