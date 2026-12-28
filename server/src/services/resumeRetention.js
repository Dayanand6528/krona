const fs = require('fs');
const path = require('path');
const { getDb, createNotification, logAudit } = require('../db');
const { UPLOADS_DIR } = require('../config');

const DEFAULT_RETENTION_DAYS = 7;

/**
 * Universal resume auto-deletion function for local Node.js storage.
 * Deletes resumes older than `retentionDays` (default: 7 days) from:
 *  - SQLite `resumes` table (cascades to `resume_skills` & `job_recommendations`)
 *  - Physical files in `uploads/` (including orphaned files older than 7 days)
 */
function purgeExpiredResumes(retentionDays = DEFAULT_RETENTION_DAYS) {
  const days = Math.max(1, Number(retentionDays) || DEFAULT_RETENTION_DAYS);
  const db = getDb();
  const cutoffIso = `-${days} days`;

  const expiredRows = db.prepare(`
    SELECT resume_id, user_id, file_name, file_path
    FROM resumes
    WHERE datetime(uploaded_at) < datetime('now', ?)
  `).all(cutoffIso);

  const countByUser = new Map();
  for (const row of expiredRows) {
    if (row.file_path) {
      const fullPath = path.join(UPLOADS_DIR, path.basename(row.file_path));
      if (fs.existsSync(fullPath)) {
        try { fs.unlinkSync(fullPath); } catch { /* ignore */ }
      }
    }
    countByUser.set(row.user_id, (countByUser.get(row.user_id) || 0) + 1);
    db.prepare('DELETE FROM resumes WHERE resume_id = ?').run(row.resume_id);
  }

  for (const [userId, cnt] of countByUser.entries()) {
    createNotification(
      userId,
      'Resume Auto-Deleted (7-Day Retention)',
      `${cnt} uploaded resume file(s) older than ${days} days were automatically deleted from storage for your privacy.`,
      'info'
    );
  }

  // Also remove orphaned files in uploads/ older than `days` (never touch .gitkeep)
  let orphanFilesDeleted = 0;
  try {
    if (fs.existsSync(UPLOADS_DIR)) {
      const cutoffMs = Date.now() - days * 24 * 60 * 60 * 1000;
      for (const entry of fs.readdirSync(UPLOADS_DIR)) {
        if (entry === '.gitkeep') continue;
        const fullPath = path.join(UPLOADS_DIR, entry);
        try {
          const stat = fs.statSync(fullPath);
          if (stat.isFile() && stat.mtimeMs < cutoffMs) {
            fs.unlinkSync(fullPath);
            orphanFilesDeleted += 1;
          }
        } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }

  if (expiredRows.length > 0 || orphanFilesDeleted > 0) {
    logAudit(
      null,
      'RESUMES_AUTO_PURGED',
      'resume',
      null,
      `Automatically deleted ${expiredRows.length} expired resume record(s) and ${orphanFilesDeleted} orphaned file(s) older than ${days} days.`
    );
  }

  return { deleted_count: expiredRows.length, orphan_files_deleted: orphanFilesDeleted, retention_days: days };
}

function computeExpiryInfo(uploadedAt, retentionDays = DEFAULT_RETENTION_DAYS) {
  if (!uploadedAt) return { expires_at: null, days_remaining: null };
  const parsed = new Date(uploadedAt.includes('T') ? uploadedAt : `${uploadedAt.replace(' ', 'T')}Z`);
  if (Number.isNaN(parsed.getTime())) return { expires_at: null, days_remaining: null };
  const expMs = parsed.getTime() + retentionDays * 24 * 60 * 60 * 1000;
  const daysRemaining = Math.max(0, Math.ceil((expMs - Date.now()) / (24 * 60 * 60 * 1000)));
  return { expires_at: new Date(expMs).toISOString(), days_remaining: daysRemaining };
}

function startRetentionScheduler(intervalMs = 60 * 60 * 1000) {
  try {
    const initial = purgeExpiredResumes(DEFAULT_RETENTION_DAYS);
    if (initial.deleted_count > 0 || initial.orphan_files_deleted > 0) {
      console.log(`[retention] Startup purge removed ${initial.deleted_count} DB row(s), ${initial.orphan_files_deleted} orphan file(s).`);
    }
  } catch (err) {
    console.warn('[retention] Startup purge warning:', err.message);
  }
  const timer = setInterval(() => {
    try {
      purgeExpiredResumes(DEFAULT_RETENTION_DAYS);
    } catch (err) {
      console.warn('[retention] Scheduled purge warning:', err.message);
    }
  }, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

module.exports = {
  DEFAULT_RETENTION_DAYS,
  purgeExpiredResumes,
  computeExpiryInfo,
  startRetentionScheduler,
};
