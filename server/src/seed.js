const bcrypt = require('bcryptjs');
const { getDb } = require('./db');
const { SKILLS_SEED, JOBS_SEED } = require('./seedData');

const ADMIN_NAME = (process.env.ADMIN_NAME || 'Dayanand').trim();
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'dayanand6528@gmail.com').trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Dayanand@2026';

function seedDatabase() {
  const db = getDb();

  // 1. Seed canonical skills (idempotent)
  const insertSkill = db.prepare('INSERT OR IGNORE INTO skills (skill_name, category) VALUES (?, ?)');
  for (const [name, category] of SKILLS_SEED) {
    insertSkill.run(name, category);
  }

  // Lookup map by lowercased skill_name
  const skillRows = db.prepare('SELECT skill_id, skill_name FROM skills').all();
  const skillMap = new Map(skillRows.map((r) => [r.skill_name.toLowerCase(), r.skill_id]));

  // 2. Seed synthetic demo jobs & job_skills mappings (idempotent by title + company)
  const findJob = db.prepare('SELECT job_id FROM jobs WHERE title = ? AND company = ?');
  const insertJob = db.prepare(`
    INSERT INTO jobs (title, company, description, location, work_mode, category, experience_required, min_years_exp, education_required, employment_type, salary_range, application_url, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertJobSkill = db.prepare(`
    INSERT INTO job_skills (job_id, skill_id, is_required, weight)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(job_id, skill_id) DO UPDATE SET is_required = excluded.is_required, weight = excluded.weight
  `);

  for (const job of JOBS_SEED) {
    let existing = findJob.get(job.title, job.company);
    let jobId;
    if (existing) {
      jobId = existing.job_id;
    } else {
      const appUrl = `https://careers.example.com/jobs/${encodeURIComponent(job.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}`;
      const info = insertJob.run(
        job.title,
        job.company,
        job.description,
        job.location,
        job.work_mode || 'Hybrid',
        job.category || 'General',
        job.experience_required || '0–2 years',
        job.min_years_exp ?? 0,
        job.education_required || "Bachelor's Degree or equivalent",
        job.employment_type || 'Full-time',
        job.salary_range || 'Competitive',
        appUrl,
        job.is_active !== undefined ? job.is_active : 1
      );
      jobId = Number(info.lastInsertRowid);
    }

    for (const [skillName, isRequired, weight] of job.skills || []) {
      const sid = skillMap.get(String(skillName).toLowerCase());
      if (sid) {
        insertJobSkill.run(jobId, sid, isRequired ? 1 : 0, weight);
      } else {
        console.warn(`[seed] Skill not in catalogue (skipped): "${skillName}" for job "${job.title}"`);
      }
    }
  }

  // 3. Ensure only the real administrator account exists (no demo users)
  const findUser = db.prepare('SELECT user_id FROM users WHERE email = ?');
  const existingAdmin = findUser.get(ADMIN_EMAIL);
  if (!existingAdmin) {
    const hash = bcrypt.hashSync(ADMIN_PASSWORD, 10);
    const info = db.prepare(
      'INSERT INTO users (name, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?)'
    ).run(ADMIN_NAME, ADMIN_EMAIL, hash, 'admin', 'active');
    const adminId = Number(info.lastInsertRowid);
    db.prepare(
      'INSERT OR IGNORE INTO profiles (user_id, headline, location, years_of_experience, highest_education_tier) VALUES (?, ?, ?, ?, ?)'
    ).run(adminId, 'Platform Administrator', 'Prayagraj, India', 0, 3);
  } else {
    db.prepare("UPDATE users SET name = ?, role = 'admin', status = 'active' WHERE user_id = ?").run(
      ADMIN_NAME,
      existingAdmin.user_id
    );
  }

  const counts = {
    users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
    skills: db.prepare('SELECT COUNT(*) AS c FROM skills').get().c,
    jobs: db.prepare('SELECT COUNT(*) AS c FROM jobs').get().c,
    job_skills: db.prepare('SELECT COUNT(*) AS c FROM job_skills').get().c,
    resumes: db.prepare('SELECT COUNT(*) AS c FROM resumes').get().c,
    recommendations: db.prepare('SELECT COUNT(*) AS c FROM job_recommendations').get().c,
  };
  return counts;
}

if (require.main === module) {
  const counts = seedDatabase();
  console.log('Local SQLite DB seeded successfully:', counts);
}

module.exports = { seedDatabase };
