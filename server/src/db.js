const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { DB_PATH, UPLOADS_DIR } = require('./config');

let dbInstance = null;

function getDb() {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  initSchema(db);
  dbInstance = db;
  return db;
}

function initSchema(db) {
  db.exec(`
    -- =========================================================================
    -- 7 CORE TABLES (Preserving exact documented names & relationships)
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      email TEXT UNIQUE NOT NULL COLLATE NOCASE,
      password_hash TEXT,
      role TEXT NOT NULL DEFAULT 'candidate' CHECK (role IN ('candidate', 'admin')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS resumes (
      resume_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      file_name TEXT,
      file_path TEXT,
      extracted_text TEXT,
      ats_readiness_score REAL,
      parsed_data_json TEXT,
      ats_breakdown_json TEXT,
      file_size_bytes INTEGER,
      mime_type TEXT,
      predicted_domain TEXT,
      is_primary INTEGER DEFAULT 0,
      uploaded_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS skills (
      skill_id INTEGER PRIMARY KEY AUTOINCREMENT,
      skill_name TEXT UNIQUE NOT NULL COLLATE NOCASE,
      category TEXT
    );

    CREATE TABLE IF NOT EXISTS resume_skills (
      resume_id INTEGER NOT NULL REFERENCES resumes(resume_id) ON DELETE CASCADE,
      skill_id INTEGER NOT NULL REFERENCES skills(skill_id) ON DELETE CASCADE,
      proficiency TEXT DEFAULT 'Intermediate',
      PRIMARY KEY (resume_id, skill_id)
    );

    CREATE TABLE IF NOT EXISTS jobs (
      job_id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      company TEXT,
      description TEXT,
      location TEXT,
      work_mode TEXT DEFAULT 'Hybrid',
      category TEXT,
      experience_required TEXT,
      min_years_exp REAL DEFAULT 0,
      education_required TEXT DEFAULT 'Bachelor''s Degree or equivalent',
      employment_type TEXT DEFAULT 'Full-time',
      salary_range TEXT,
      application_url TEXT,
      is_active INTEGER DEFAULT 1,
      posted_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS job_skills (
      job_id INTEGER NOT NULL REFERENCES jobs(job_id) ON DELETE CASCADE,
      skill_id INTEGER NOT NULL REFERENCES skills(skill_id) ON DELETE CASCADE,
      is_required INTEGER DEFAULT 1,
      weight REAL DEFAULT 1,
      PRIMARY KEY (job_id, skill_id)
    );

    CREATE TABLE IF NOT EXISTS job_recommendations (
      recommendation_id INTEGER PRIMARY KEY AUTOINCREMENT,
      resume_id INTEGER NOT NULL REFERENCES resumes(resume_id) ON DELETE CASCADE,
      job_id INTEGER NOT NULL REFERENCES jobs(job_id) ON DELETE CASCADE,
      match_score REAL,
      required_match_score REAL,
      preferred_match_score REAL,
      semantic_score REAL,
      ats_score REAL,
      eligibility_status TEXT DEFAULT 'Eligible',
      matched_skills TEXT,
      missing_skills TEXT,
      explanation_json TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE (resume_id, job_id)
    );

    -- =========================================================================
    -- SUPPORTING TABLES
    -- =========================================================================
    CREATE TABLE IF NOT EXISTS profiles (
      profile_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      phone TEXT,
      location TEXT,
      headline TEXT,
      summary TEXT,
      linkedin_url TEXT,
      github_url TEXT,
      portfolio_url TEXT,
      years_of_experience REAL DEFAULT 0,
      highest_education_tier INTEGER DEFAULT 0,
      preferred_locations TEXT,
      preferred_work_mode TEXT DEFAULT 'Any',
      preferred_employment_type TEXT DEFAULT 'Any',
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS education (
      education_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      degree TEXT NOT NULL,
      institution TEXT NOT NULL,
      field_of_study TEXT,
      graduation_year INTEGER,
      grade TEXT
    );

    CREATE TABLE IF NOT EXISTS experience (
      experience_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      role_title TEXT NOT NULL,
      company TEXT NOT NULL,
      experience_type TEXT DEFAULT 'Full-time',
      start_date TEXT,
      end_date TEXT,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS projects (
      project_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      tech_stack TEXT,
      description TEXT,
      project_url TEXT
    );

    CREATE TABLE IF NOT EXISTS certifications (
      certification_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      issuer TEXT,
      issue_year INTEGER,
      credential_url TEXT
    );

    CREATE TABLE IF NOT EXISTS saved_jobs (
      user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      job_id INTEGER NOT NULL REFERENCES jobs(job_id) ON DELETE CASCADE,
      saved_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, job_id)
    );

    CREATE TABLE IF NOT EXISTS job_applications (
      application_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      job_id INTEGER NOT NULL REFERENCES jobs(job_id) ON DELETE CASCADE,
      resume_id INTEGER REFERENCES resumes(resume_id) ON DELETE SET NULL,
      status TEXT DEFAULT 'Applied',
      notes TEXT,
      applied_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE (user_id, job_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT DEFAULT 'info',
      is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS learning_progress (
      user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      skill_id INTEGER NOT NULL REFERENCES skills(skill_id) ON DELETE CASCADE,
      status TEXT DEFAULT 'Learning',
      updated_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, skill_id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      log_id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      details TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      reset_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS email_otps (
      otp_id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL COLLATE NOCASE,
      purpose TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER DEFAULT 0,
      expires_at TEXT NOT NULL,
      used INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
      message_id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Core & performance indexes
    CREATE INDEX IF NOT EXISTS idx_resume_user ON resumes(user_id);
    CREATE INDEX IF NOT EXISTS idx_resume_skills_skill ON resume_skills(skill_id);
    CREATE INDEX IF NOT EXISTS idx_job_skills_skill ON job_skills(skill_id);
    CREATE INDEX IF NOT EXISTS idx_jobs_active ON jobs(is_active);
    CREATE INDEX IF NOT EXISTS idx_jobs_category ON jobs(category);
    CREATE INDEX IF NOT EXISTS idx_recs_resume ON job_recommendations(resume_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
    CREATE INDEX IF NOT EXISTS idx_apps_user ON job_applications(user_id);
    CREATE INDEX IF NOT EXISTS idx_email_otps_lookup ON email_otps(email, purpose);
  `);
}

function safeJsonParse(str, fallback = null) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function logAudit(actorUserId, action, entityType = null, entityId = null, details = null) {
  try {
    const db = getDb();
    db.prepare(
      'INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)'
    ).run(actorUserId || null, action, entityType, entityId ? String(entityId) : null, details ? String(details) : null);
  } catch {
    // Non-fatal
  }
}

function createNotification(userId, title, message, type = 'info') {
  try {
    const db = getDb();
    db.prepare(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)'
    ).run(userId, title, message, type);
  } catch {
    // Non-fatal
  }
}

module.exports = { getDb, safeJsonParse, logAudit, createNotification };
