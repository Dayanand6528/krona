const express = require('express');
const { getDb, logAudit } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { getAllSkills, getLatestResumeForUser, getResumeSkills, generateAndStoreRecommendations } = require('../services/jobQueries');

const router = express.Router();

function computeProfileCompletion(user, profile, counts) {
  let score = 0;
  if (user?.name) score += 10;
  if (user?.email) score += 10;
  if (profile?.phone) score += 8;
  if (profile?.location) score += 8;
  if (profile?.headline) score += 8;
  if (profile?.summary) score += 10;
  if (profile?.linkedin_url || profile?.github_url) score += 6;
  if (counts.resumes > 0) score += 16;
  if (counts.skills > 0) score += 10;
  if (counts.education > 0) score += 7;
  if (counts.experience > 0 || counts.projects > 0) score += 7;
  return Math.min(100, score);
}

// GET /api/profile
router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const uid = req.user.user_id;
  let profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(uid);
  if (!profile) {
    db.prepare('INSERT INTO profiles (user_id) VALUES (?)').run(uid);
    profile = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(uid);
  }
  const education = db.prepare('SELECT * FROM education WHERE user_id = ? ORDER BY graduation_year DESC, education_id DESC').all(uid);
  const experience = db.prepare('SELECT * FROM experience WHERE user_id = ? ORDER BY experience_id DESC').all(uid);
  const projects = db.prepare('SELECT * FROM projects WHERE user_id = ? ORDER BY project_id DESC').all(uid);
  const certifications = db.prepare('SELECT * FROM certifications WHERE user_id = ? ORDER BY issue_year DESC, certification_id DESC').all(uid);
  const latestResume = getLatestResumeForUser(uid);
  const skills = latestResume ? getResumeSkills(latestResume.resume_id) : [];
  const resumeCount = db.prepare('SELECT COUNT(*) AS c FROM resumes WHERE user_id = ?').get(uid).c;

  const completion = computeProfileCompletion(req.user, profile, {
    resumes: resumeCount,
    skills: skills.length,
    education: education.length,
    experience: experience.length,
    projects: projects.length,
  });

  res.json({
    user: req.user,
    profile,
    education,
    experience,
    projects,
    certifications,
    skills,
    completion_percentage: completion,
  });
});

// PUT /api/profile
router.put('/', requireAuth, (req, res) => {
  const db = getDb();
  const uid = req.user.user_id;
  const b = req.body || {};

  if (b.name && String(b.name).trim().length >= 2) {
    db.prepare('UPDATE users SET name = ? WHERE user_id = ?').run(String(b.name).trim().slice(0, 100), uid);
  }

  db.prepare('INSERT OR IGNORE INTO profiles (user_id) VALUES (?)').run(uid);
  db.prepare(`
    UPDATE profiles SET
      phone = ?,
      location = ?,
      headline = ?,
      summary = ?,
      linkedin_url = ?,
      github_url = ?,
      portfolio_url = ?,
      years_of_experience = ?,
      highest_education_tier = ?,
      preferred_locations = ?,
      preferred_work_mode = ?,
      preferred_employment_type = ?,
      updated_at = datetime('now')
    WHERE user_id = ?
  `).run(
    b.phone ?? null,
    b.location ?? null,
    b.headline ?? null,
    b.summary ?? null,
    b.linkedin_url ?? null,
    b.github_url ?? null,
    b.portfolio_url ?? null,
    Number(b.years_of_experience || 0),
    Number(b.highest_education_tier || 0),
    b.preferred_locations ?? null,
    b.preferred_work_mode || 'Any',
    b.preferred_employment_type || 'Any',
    uid
  );

  logAudit(req.user.user_id, 'PROFILE_UPDATED', 'user', uid, `Updated profile details (${b.headline || b.location || 'general info'})`);
  res.json({ message: 'Profile saved successfully.' });
});

// GET /api/profile/skills
router.get('/skills', requireAuth, (req, res) => {
  const latest = getLatestResumeForUser(req.user.user_id);
  res.json({
    resume_id: latest ? latest.resume_id : null,
    skills: latest ? getResumeSkills(latest.resume_id) : [],
    catalogue: getAllSkills(),
  });
});

// PUT /api/profile/skills
router.put('/skills', requireAuth, async (req, res) => {
  try {
    const db = getDb();
    let latest = getLatestResumeForUser(req.user.user_id);
    if (!latest) {
      return res.status(400).json({ error: 'Upload a resume first to attach skills.' });
    }
    const items = Array.isArray(req.body?.skills) ? req.body.skills : [];
    db.prepare('DELETE FROM resume_skills WHERE resume_id = ?').run(latest.resume_id);
    const ins = db.prepare('INSERT OR IGNORE INTO resume_skills (resume_id, skill_id, proficiency) VALUES (?, ?, ?)');
    for (const item of items) {
      if (item.skill_id) ins.run(latest.resume_id, Number(item.skill_id), item.proficiency || 'Intermediate');
    }
    await generateAndStoreRecommendations(req.user.user_id, latest.resume_id);
    logAudit(req.user.user_id, 'SKILLS_UPDATED', 'resume', latest.resume_id, `Updated profile skills (${items.length} skills)`);
    res.json({
      message: 'Skills updated and job recommendations refreshed.',
      skills: getResumeSkills(latest.resume_id),
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to update skills.' });
  }
});

// Supporting section CRUD endpoints
const sectionConfigs = {
  education: {
    pk: 'education_id',
    fields: ['degree', 'institution', 'field_of_study', 'graduation_year', 'grade'],
  },
  experience: {
    pk: 'experience_id',
    fields: ['role_title', 'company', 'experience_type', 'start_date', 'end_date', 'description'],
  },
  projects: {
    pk: 'project_id',
    fields: ['title', 'tech_stack', 'description', 'project_url'],
  },
  certifications: {
    pk: 'certification_id',
    fields: ['name', 'issuer', 'issue_year', 'credential_url'],
  },
};

for (const [table, cfg] of Object.entries(sectionConfigs)) {
  router.post(`/${table}`, requireAuth, (req, res) => {
    const db = getDb();
    const vals = cfg.fields.map((f) => (req.body?.[f] !== undefined ? req.body[f] : null));
    const cols = ['user_id', ...cfg.fields].join(', ');
    const placeholders = ['?', ...cfg.fields.map(() => '?')].join(', ');
    const info = db.prepare(`INSERT INTO ${table} (${cols}) VALUES (${placeholders})`).run(req.user.user_id, ...vals);
    const row = db.prepare(`SELECT * FROM ${table} WHERE ${cfg.pk} = ?`).get(Number(info.lastInsertRowid));
    logAudit(req.user.user_id, 'PROFILE_ITEM_ADDED', table, Number(info.lastInsertRowid), `Added ${table} entry`);
    res.status(201).json({ item: row });
  });

  router.delete(`/${table}/:id`, requireAuth, (req, res) => {
    const db = getDb();
    db.prepare(`DELETE FROM ${table} WHERE ${cfg.pk} = ? AND user_id = ?`).run(Number(req.params.id), req.user.user_id);
    logAudit(req.user.user_id, 'PROFILE_ITEM_DELETED', table, Number(req.params.id), `Removed ${table} entry`);
    res.json({ message: 'Removed successfully.' });
  });
}

// GET /api/profile/notifications
router.get('/notifications', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db.prepare(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, notification_id DESC LIMIT 40'
  ).all(req.user.user_id);
  res.json({
    notifications: rows.map((n) => ({ ...n, is_read: Boolean(n.is_read) })),
    unread_count: rows.filter((n) => !n.is_read).length,
  });
});

router.patch('/notifications/read-all', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.user_id);
  res.json({ message: 'All notifications marked as read.' });
});

router.patch('/notifications/:id/read', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE notification_id = ? AND user_id = ?').run(
    Number(req.params.id),
    req.user.user_id
  );
  res.json({ message: 'Marked as read.' });
});

module.exports = router;
