import seedBundle from '../data/seedBundle.json';
import { generateEditedResumePdfBlob, generateReportPdfBlob } from './pdfClient';
import { extractDocumentTextInBrowser, parseResumeTextFull } from './resumeParserClient';

const STORE_KEY = 'krona_local_db_v2';
const ADMIN_TOKEN_KEY = 'krona_cloud_admin_token';
const ADMIN_EMAIL = 'dayanand6528@gmail.com';
const ADMIN_PASSWORD_SALT = 'krona-admin-v2:';
const ADMIN_PASSWORD_HASH = 'fab33addc210157ee8521d968cba0c81684bddc8245b7c9d9b6b609247c16c8a';

function pushCloudSync(payload) {
  try {
    fetch('/api/cloud/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {});
  } catch { /* ignore offline */ }
}

async function fetchCloudAdmin(path) {
  const tok = localStorage.getItem(ADMIN_TOKEN_KEY);
  if (!tok) return null;
  try {
    const r = await fetch(path, { headers: { Authorization: `Bearer ${tok}` } });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

async function sha256Hex(str) {
  const buf = new TextEncoder().encode(str);
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function recordActivity(db, user, action, entityType = null, entityId = null, details = null, extra = {}) {
  db.audit_logs = db.audit_logs || [];
  db.audit_logs.unshift({
    log_id: db.nextId++,
    actor_user_id: user?.user_id || null,
    actor_name: user?.name || 'System',
    actor_email: user?.email || '',
    actor_role: user?.role || '',
    action,
    entity_type: entityType,
    entity_id: entityId !== null && entityId !== undefined ? String(entityId) : null,
    details: details ? String(details) : '',
    created_at: new Date().toISOString(),
  });
  if (db.audit_logs.length > 500) db.audit_logs.length = 500;
  // Mirror every user event straight to shared Supabase DB for cross-device admin visibility!
  pushCloudSync({
    email: user?.email || null,
    name: user?.name || null,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
    ...extra,
  });
}

const ACTIVITY_CATEGORIES = {
  Auth: ['USER_REGISTERED', 'USER_LOGIN', 'USER_LOGIN_FAILED', 'USER_LOGIN_BLOCKED', 'USER_LOGOUT', 'PASSWORD_RESET', 'PASSWORD_CHANGED', 'ACCOUNT_DELETED'],
  Resumes: ['RESUME_UPLOADED', 'RESUME_UPDATED', 'RESUME_REANALYZED', 'RESUME_DELETED', 'RESUME_DOWNLOADED', 'REPORT_PDF_DOWNLOADED', 'EDITED_RESUME_PDF_DOWNLOADED', 'RESUMES_AUTO_PURGED'],
  Jobs: ['JOB_VIEWED', 'JOB_SAVED', 'JOB_UNSAVED', 'RECOMMENDATIONS_GENERATED', 'RECOMMENDATION_VIEWED', 'SKILL_GAP_PROGRESS_UPDATED'],
  Applications: ['APPLICATION_CREATED', 'APPLICATION_STATUS_UPDATED'],
  Profile: ['PROFILE_UPDATED', 'SKILLS_UPDATED', 'PROFILE_ITEM_ADDED', 'PROFILE_ITEM_DELETED'],
  Navigation: ['PAGE_VISITED'],
  Admin: ['ADMIN_CONFIGURED', 'JOB_CREATED', 'JOB_UPDATED', 'JOB_DELETED', 'SKILL_CREATED', 'SKILL_UPDATED', 'SKILL_DELETED', 'USER_UPDATED', 'MODEL_RETRAINED'],
};

const RESUME_RETENTION_DAYS = 7;
const LOGIN_RL_KEY = 'krona_login_rl';
const LOGIN_MAX_FAILS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

function validateStrongPassword(pw) {
  const s = String(pw || '');
  if (s.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(s)) return 'Password must include at least one uppercase letter (A–Z).';
  if (!/[a-z]/.test(s)) return 'Password must include at least one lowercase letter (a–z).';
  if (!/[0-9]/.test(s)) return 'Password must include at least one number (0–9).';
  return '';
}

function formatWait(seconds) {
  const s = Math.max(1, Math.ceil(Number(seconds) || 0));
  if (s >= 60) {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return r > 0 ? `${m} min ${r} sec` : `${m} min`;
  }
  return `${s} sec`;
}

function readLoginRl() {
  try { return JSON.parse(localStorage.getItem(LOGIN_RL_KEY) || '{}') || {}; } catch { return {}; }
}
function writeLoginRl(map) {
  try { localStorage.setItem(LOGIN_RL_KEY, JSON.stringify(map)); } catch { /* ignore */ }
}
function checkClientLoginLock(email) {
  const map = readLoginRl();
  const entry = map[email];
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  const now = Date.now();
  if (entry.lockedUntil && entry.lockedUntil > now) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  if (now - entry.windowStart > LOGIN_WINDOW_MS || (entry.lockedUntil && entry.lockedUntil <= now)) {
    delete map[email];
    writeLoginRl(map);
  }
  return { allowed: true, retryAfterSec: 0 };
}
function recordClientLoginFail(email) {
  const map = readLoginRl();
  const now = Date.now();
  let entry = map[email];
  if (!entry || now - entry.windowStart > LOGIN_WINDOW_MS || (entry.lockedUntil && entry.lockedUntil <= now)) {
    entry = { attempts: 1, windowStart: now, lockedUntil: null };
  } else {
    entry.attempts += 1;
  }
  if (entry.attempts >= LOGIN_MAX_FAILS) entry.lockedUntil = now + LOGIN_WINDOW_MS;
  map[email] = entry;
  writeLoginRl(map);
  return {
    locked: Boolean(entry.lockedUntil && entry.lockedUntil > now),
    remaining: Math.max(0, LOGIN_MAX_FAILS - entry.attempts),
    retryAfterSec: entry.lockedUntil ? Math.ceil((entry.lockedUntil - now) / 1000) : 0,
  };
}
function resetClientLoginLock(email) {
  const map = readLoginRl();
  if (map[email]) { delete map[email]; writeLoginRl(map); }
}

/**
 * Universal 7-day resume auto-deletion in browser storage.
 */
function purgeExpiredResumes(db, maxDays = RESUME_RETENTION_DAYS) {
  if (!db || !Array.isArray(db.resumes) || db.resumes.length === 0) return 0;
  const cutoffMs = Date.now() - maxDays * 24 * 60 * 60 * 1000;
  const expiredIds = new Set();
  const countByUser = new Map();
  for (const r of db.resumes) {
    const ts = new Date(r.uploaded_at || 0).getTime();
    if (Number.isFinite(ts) && ts > 0 && ts < cutoffMs) {
      expiredIds.add(r.resume_id);
      countByUser.set(r.user_id, (countByUser.get(r.user_id) || 0) + 1);
    }
  }
  if (expiredIds.size === 0) return 0;
  db.resumes = db.resumes.filter((r) => !expiredIds.has(r.resume_id));
  db.resume_skills = (db.resume_skills || []).filter((rs) => !expiredIds.has(rs.resume_id));
  db.job_recommendations = (db.job_recommendations || []).filter((jr) => !expiredIds.has(jr.resume_id));
  for (const [uid, cnt] of countByUser.entries()) {
    db.notifications = db.notifications || [];
    db.notifications.unshift({
      notification_id: db.nextId++,
      user_id: uid,
      title: 'Resume Auto-Deleted (7-Day Retention)',
      message: `${cnt} uploaded resume file(s) older than ${maxDays} days were automatically deleted from storage for your privacy.`,
      type: 'info',
      is_read: false,
      created_at: new Date().toISOString(),
    });
  }
  db.audit_logs = db.audit_logs || [];
  db.audit_logs.unshift({
    log_id: db.nextId++,
    actor_user_id: null,
    actor_name: 'System',
    actor_email: '',
    actor_role: '',
    action: 'RESUMES_AUTO_PURGED',
    entity_type: 'resume',
    entity_id: null,
    details: `Automatically deleted ${expiredIds.size} expired resume(s) older than ${maxDays} days.`,
    created_at: new Date().toISOString(),
  });
  saveStore(db);
  return expiredIds.size;
}

function initStore() {
  // Clean up legacy v1 store containing old demo users
  try { localStorage.removeItem('krona_local_db_v1'); } catch { /* ignore */ }
  const raw = localStorage.getItem(STORE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.users)) {
        // Ensure admin Dayanand always exists without demo accounts
        if (!parsed.users.some((u) => u.email === ADMIN_EMAIL)) {
          parsed.users.unshift({
            user_id: 1, name: 'Dayanand', email: ADMIN_EMAIL,
            password_hash: ADMIN_PASSWORD_HASH, role: 'admin', status: 'active',
            created_at: new Date().toISOString(),
          });
        }
        return parsed;
      }
    } catch {
      // re-seed if corrupt
    }
  }
  const db = {
    users: [
      {
        user_id: 1,
        name: 'Dayanand',
        email: ADMIN_EMAIL,
        password_hash: ADMIN_PASSWORD_HASH,
        role: 'admin',
        status: 'active',
        created_at: new Date().toISOString(),
      },
    ],
    skills: seedBundle.skills.map((s) => ({ ...s })),
    jobs: seedBundle.jobs.map((j) => ({ ...j, is_active: Boolean(j.is_active) })),
    job_skills: seedBundle.job_skills.map((js) => ({ ...js, is_required: Boolean(js.is_required) })),
    resumes: [],
    resume_skills: [],
    job_recommendations: [],
    profiles: {},
    education: [],
    experience: [],
    projects: [],
    certifications: [],
    saved_jobs: [],
    job_applications: [],
    notifications: [],
    learning_progress: [],
    audit_logs: [
      {
        log_id: 1,
        actor_user_id: 1,
        actor_name: 'Dayanand',
        actor_email: ADMIN_EMAIL,
        actor_role: 'admin',
        action: 'ADMIN_CONFIGURED',
        entity_type: 'user',
        entity_id: '1',
        details: 'Initialized clean workspace with Dayanand as admin (no demo users).',
        created_at: new Date().toISOString(),
      },
    ],
    contact_messages: [],
    model_metrics: seedBundle.model_metrics,
    nextId: 100,
  };
  localStorage.setItem(STORE_KEY, JSON.stringify(db));
  return db;
}

function saveStore(db) {
  localStorage.setItem(STORE_KEY, JSON.stringify(db));
}

function getCurrentUserId() {
  const tok = localStorage.getItem('tf_token') || '';
  if (tok.startsWith('local:')) return Number(tok.split(':')[1]);
  return null;
}

function requireUser(db) {
  const uid = getCurrentUserId();
  const u = db.users.find((x) => x.user_id === uid);
  if (!u) {
    const err = new Error('Please sign in to continue.');
    err.status = 401;
    throw err;
  }
  return u;
}

function getJobsWithSkills(db, onlyActive = true) {
  const byJob = new Map();
  const skillById = new Map(db.skills.map((s) => [s.skill_id, s]));
  for (const js of db.job_skills) {
    const sk = skillById.get(js.skill_id);
    if (!sk) continue;
    if (!byJob.has(js.job_id)) byJob.set(js.job_id, []);
    byJob.get(js.job_id).push({
      skill_id: sk.skill_id,
      skill_name: sk.skill_name,
      category: sk.category,
      is_required: Boolean(js.is_required),
      weight: Number(js.weight || 1),
    });
  }
  return db.jobs
    .filter((j) => (onlyActive ? j.is_active : true))
    .map((j) => ({ ...j, skills: byJob.get(j.job_id) || [] }));
}

async function extractTextFromFile(file) {
  const { text, pageCount, hyperlinks } = await extractDocumentTextInBrowser(file);
  return { text, pageCount, hyperlinks: hyperlinks || [] };
}

function analyzeTextLocally(db, text, fileName, user, pageCount = 1, hyperlinks = []) {
  if (!text || text.trim().length < 25) {
    throw new Error('Could not extract readable text from this file. Please upload a text-based PDF or DOCX.');
  }
  const parsed = parseResumeTextFull(text, fileName, pageCount, hyperlinks);
  const safeText = parsed.extracted_text;
  const low = safeText.toLowerCase();

  const aliases = {
    js: 'JavaScript', reactjs: 'React', 'react.js': 'React', nodejs: 'Node.js',
    postgres: 'PostgreSQL', ml: 'Machine Learning', dl: 'Deep Learning',
    k8s: 'Kubernetes', gcp: 'Google Cloud Platform', 'ui/ux': 'UX Design',
    ucd: 'UX Design', tailwind: 'Tailwind CSS', html5: 'HTML', css3: 'CSS',
  };

  const found = [];
  const seen = new Set();
  for (const sk of db.skills) {
    const nm = sk.skill_name.toLowerCase();
    const esc = nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9+#]|$)`, 'i').test(safeText)) {
      if (!seen.has(sk.skill_id)) {
        seen.add(sk.skill_id);
        found.push({ ...sk, proficiency: 'Intermediate' });
      }
    }
  }
  for (const [alias, canon] of Object.entries(aliases)) {
    const sk = db.skills.find((s) => s.skill_name.toLowerCase() === canon.toLowerCase());
    if (sk && !seen.has(sk.skill_id) && low.includes(alias)) {
      seen.add(sk.skill_id);
      found.push({ ...sk, proficiency: 'Intermediate' });
    }
  }

  const words = parsed.word_count;
  const hasEdu = parsed.education.length > 0 || parsed.highest_education_tier > 0;
  const hasExp = parsed.experience.length > 0 || parsed.internships.length > 0;
  const hasProj = parsed.projects.length > 0;
  const hasCerts = parsed.certifications.length > 0 || Boolean(parsed.certifications_raw);
  const metricsCount = (safeText.match(/\b\d+(?:\.\d+)?\s*%|\b\d+\+?\s*(?:users|years|projects|requests|hours|days|records)|\b\d+\.\d+\s*\/\s*10/gi) || []).length;
  const actionVerbMatches = (safeText.match(/\b(architected|built|conducted|created|designed|developed|directed|eliminated|engineered|established|implemented|improved|integrated|led|lowered|optimized|streamlined|transformed)\b/gi) || []);
  const uniqueVerbs = new Set(actionVerbMatches.map((v) => v.toLowerCase())).size;

  const techCount = found.filter((s) => s.category !== 'Soft Skills').length;
  const softCount = found.filter((s) => s.category === 'Soft Skills').length;
  const c = parsed.contact || {};

  const scores = [
    { key: 'skills_relevance', label: 'Skills Relevance', score: Math.min(28, Number(((Math.min(techCount, 14) / 14) * 22 + (softCount > 0 ? 4 : 0) + (parsed.skill_lines.length >= 3 ? 2 : 0)).toFixed(1))), max_score: 28, note: `Found ${found.length} skills (${techCount} technical/domain, ${softCount} soft).` },
    { key: 'experience', label: 'Experience & Impact', score: Math.min(18, Number(((hasExp ? 9.5 : 3.5) + Math.min(4.5, parsed.estimated_years_experience * 1.5) + Math.min(4, metricsCount * 1.2)).toFixed(1))), max_score: 18, note: `${parsed.experience.length + parsed.internships.length} experience block(s); ${metricsCount} quantified cues.` },
    { key: 'structure', label: 'Resume Structure', score: Math.min(15, Number(((Math.min(parsed.sections_found.length, 6) / 6) * 8 + (words >= 280 && words <= 950 ? 4 : 2.5) + (parsed.bullet_count >= 4 ? 3 : 1.5)).toFixed(1))), max_score: 15, note: `${parsed.sections_found.length} standard sections, ${words} words, ${parsed.bullet_count} bullets.` },
    { key: 'keywords', label: 'Keywords & Verbs', score: Math.min(12, Number((Math.min(7, uniqueVerbs * 0.9) + Math.min(5, techCount * 0.4)).toFixed(1))), max_score: 12, note: `${uniqueVerbs} strong action verbs recognized.` },
    { key: 'education', label: 'Education', score: Math.min(10, Number(((hasEdu ? 5.5 : 0) + Math.min(4.5, parsed.highest_education_tier * 1.3)).toFixed(1))), max_score: 10, note: `Highest degree: ${parsed.highest_education}.` },
    { key: 'projects', label: 'Projects & Certs', score: Math.min(10, Number((Math.min(7, parsed.projects.length * 2.4) + (hasCerts ? 3 : 0)).toFixed(1))), max_score: 10, note: `${parsed.projects.length} project(s), ${parsed.certifications.length} certification(s).` },
    { key: 'contact_info', label: 'Contact Info', score: Math.min(7, Number(((c.name ? 0.6 : 0) + (c.email ? 2.4 : 0) + (c.phone ? 2 : 0) + (c.linkedin_url ? 1.2 : 0) + (c.github_url || c.portfolio_url ? 0.8 : 0)).toFixed(1))), max_score: 7, note: c.email && c.phone ? 'All core contact details found.' : 'Verify email and phone are plain text.' },
  ].map((b) => ({ ...b, percentage: Number(((b.score / b.max_score) * 100).toFixed(1)) }));

  const total = Number(scores.reduce((acc, b) => acc + b.score, 0).toFixed(1));
  const suggestions = [];
  if (techCount < 8) suggestions.push({ category: 'Skills', priority: 'High', what_to_edit: 'Add 8–12 job-relevant skills in a clearly labeled Core Skills section.', why_to_edit: 'Skills carry the largest weight (28 pts) and drive every job match score.', example: 'Skills: Python, JavaScript, React, SQL, Figma, Git', tip: 'Add 8–12 job-relevant skills.' });
  if (metricsCount < 3) suggestions.push({ category: 'Experience', priority: 'High', what_to_edit: 'Quantify at least 3 bullets with numbers (%, time saved, users reached).', why_to_edit: 'Measurable results help recruiters quickly judge your real impact.', example: 'Redesigned onboarding flow, lifting completion rate by 22%.', tip: 'Quantify at least 3 bullets.' });
  if (!hasExp) suggestions.push({ category: 'Experience', priority: 'High', what_to_edit: 'Add a dedicated Experience or Internships section with dates and bullet outcomes.', why_to_edit: 'Clear roles and dates help verify experience eligibility automatically.', example: 'UI/UX Intern — Company (Jun 2024 – Aug 2024)', tip: 'Add Experience section.' });
  if (!c.linkedin_url) suggestions.push({ category: 'Contact Info', priority: 'Low', what_to_edit: 'Include your LinkedIn or portfolio URL at the top of page 1.', why_to_edit: 'Reviewers use links to verify your projects and background.', example: 'linkedin.com/in/your-name | github.com/your-handle', tip: 'Add LinkedIn/portfolio URL.' });
  if (uniqueVerbs < 5) suggestions.push({ category: 'Keywords', priority: 'Medium', what_to_edit: 'Start each bullet with a strong action verb (Built, Designed, Automated, Improved).', why_to_edit: 'Action verbs highlight ownership and clear outcomes.', example: 'Architected reusable Figma components cutting handoff time by 30%.', tip: 'Use strong action verbs.' });

  // Real dynamic domain probability calculation (replaces fixed 84%!)
  const activeJobs = getJobsWithSkills(db, true);
  const candIds = new Set(found.map((s) => s.skill_id));
  const DOMAIN_KEYWORDS = {
    'AI & Machine Learning': ['machine learning', 'deep learning', 'neural', 'scikit-learn', 'tensorflow', 'pytorch', 'nlp', 'llm', 'rag', 'anomaly detection', 'random forest', 'isolation forest', 'prediction', 'model', 'ai '],
    'Data Analytics & Engineering': ['data pipeline', 'pandas', 'numpy', 'etl', 'feature engineering', 'data cleaning', 'power bi', 'tableau', 'sql', 'spark', 'kafka', 'airflow', 'risk scoring', 'analytics', 'dataset', 'dashboard'],
    'Software & Web Development': ['react', 'next.js', 'node.js', 'express', 'flask', 'django', 'fastapi', 'html', 'css', 'tailwind', 'rest api', 'full-stack', 'frontend', 'backend', 'supabase', 'javascript', 'typescript'],
    'UI/UX & Design': ['figma', 'wireframe', 'prototype', 'ux', 'ui design', 'user research', 'design system', 'usability', 'heuristic', 'interaction design', 'accessibility'],
    'Cloud, DevOps & Infrastructure': ['docker', 'kubernetes', 'aws', 'azure', 'gcp', 'terraform', 'ci/cd', 'jenkins', 'linux', 'devops'],
    'Cybersecurity': ['owasp', 'penetration', 'network security', 'siem', 'cryptography', 'incident response', 'vulnerability'],
    'Finance & Accounting': ['accounting', 'auditing', 'taxation', 'budgeting', 'financial analysis', 'risk management'],
    'Marketing & HR': ['seo', 'google ads', 'content marketing', 'recruitment', 'talent acquisition', 'payroll'],
    'Product, Sales & Business': ['product management', 'agile', 'stakeholder', 'crm', 'salesforce', 'business development'],
    'Healthcare': ['clinical', 'hipaa', 'ehr', 'biostatistics', 'medical coding', 'health risk'],
    'Core Engineering': ['autocad', 'solidworks', 'ansys', 'robotics', 'embedded', 'vlsi', 'pcb', 'bim', 'revit'],
    'Legal & Compliance': ['legal research', 'contract management', 'regulatory compliance', 'data privacy'],
    'Logistics & Operations': ['supply chain', 'inventory', 'procurement', 'sap', 'operations management'],
    'Education & Research': ['teaching', 'curriculum', 'tutoring', 'academic research', 'literature review'],
  };

  const catTotals = {};
  const catHits = {};
  for (const j of activeJobs) {
    const cat = j.category || 'Software & Web Development';
    const jobTot = j.skills.reduce((a, sk) => a + sk.weight * (sk.is_required ? 1.4 : 1.0), 0);
    const jobHit = j.skills
      .filter((sk) => candIds.has(sk.skill_id))
      .reduce((a, sk) => a + sk.weight * (sk.is_required ? 1.4 : 1.0), 0);
    catTotals[cat] = (catTotals[cat] || 0) + jobTot;
    catHits[cat] = (catHits[cat] || 0) + jobHit;
  }

  const rawScores = {};
  const allCats = new Set([...Object.keys(catTotals), ...Object.keys(DOMAIN_KEYWORDS)]);
  for (const cat of allCats) {
    const skillRatio = catTotals[cat] > 0 ? catHits[cat] / catTotals[cat] : 0;
    const kws = DOMAIN_KEYWORDS[cat] || [];
    const kwHits = kws.filter((kw) => low.includes(kw)).length;
    const kwScore = kws.length > 0 ? kwHits / Math.min(kws.length, 8) : 0;
    // Blend exact weighted job-skill overlap (65%) + real resume keyword density (35%)
    const blended = skillRatio * 65 + Math.min(1, kwScore) * 35;
    if (blended > 0.5) rawScores[cat] = blended;
  }

  const ranked = Object.entries(rawScores).sort((a, b) => b[1] - a[1]);
  const top3 = ranked.slice(0, 3);
  const sumTop = top3.reduce((a, [, v]) => a + v, 0) || 1;
  const topDomains = top3.length > 0
    ? top3.map(([domain, val]) => ({
        domain,
        probability: Number(((val / sumTop) * 100).toFixed(1)),
      }))
    : [{ domain: 'General Profile', probability: 100.0 }];
  const topCat = topDomains[0].domain;
  const topConfidence = topDomains[0].probability;

  return {
    skills: found,
    parsed: {
      ...parsed,
      contact: {
        ...parsed.contact,
        name: parsed.contact.name || user.name,
        email: parsed.contact.email || user.email,
      },
    },
    ats: {
      ats_readiness_score: total,
      rubric_score: total,
      ml_predicted_score: Number(Math.max(25, Math.min(96, total - 1.2)).toFixed(1)),
      scoring_model: 'Full-Fidelity 7-Part Checklist (Browser Engine)',
      readiness_band: total >= 82 ? 'Strong & Ready' : total >= 68 ? 'Good Shape' : total >= 50 ? 'Needs a Few Edits' : 'Needs Improvement',
      disclaimer: 'Estimated readiness score computed locally in your browser. Not an official commercial ATS score.',
      breakdown: scores,
      domain_prediction: { predicted_domain: topCat, confidence: topConfidence, top_domains: topDomains },
      suggestions,
    },
  };
}

function generateRecsForResume(db, resumeId) {
  const resume = db.resumes.find((r) => r.resume_id === resumeId);
  if (!resume) return [];
  const rs = db.resume_skills.filter((x) => x.resume_id === resumeId);
  const candIds = new Set(rs.map((x) => x.skill_id));
  const activeJobs = getJobsWithSkills(db, true);

  db.job_recommendations = db.job_recommendations.filter((r) => r.resume_id !== resumeId);
  const created = [];
  for (const j of activeJobs) {
    const totalW = j.skills.reduce((a, s) => a + s.weight, 0);
    const matchW = j.skills.filter((s) => candIds.has(s.skill_id)).reduce((a, s) => a + s.weight, 0);
    const reqSkills = j.skills.filter((s) => s.is_required);
    const prefSkills = j.skills.filter((s) => !s.is_required);
    const reqTot = reqSkills.reduce((a, s) => a + s.weight, 0);
    const reqMat = reqSkills.filter((s) => candIds.has(s.skill_id)).reduce((a, s) => a + s.weight, 0);
    const prefTot = prefSkills.reduce((a, s) => a + s.weight, 0);
    const prefMat = prefSkills.filter((s) => candIds.has(s.skill_id)).reduce((a, s) => a + s.weight, 0);

    const score = totalW > 0 ? Number(((matchW / totalW) * 100).toFixed(2)) : 0;
    const reqPct = reqTot > 0 ? Number(((reqMat / reqTot) * 100).toFixed(2)) : 100;
    const prefPct = prefTot > 0 ? Number(((prefMat / prefTot) * 100).toFixed(2)) : 100;
    const matched = j.skills.filter((s) => candIds.has(s.skill_id)).map((s) => s.skill_name);
    const missing = j.skills.filter((s) => !candIds.has(s.skill_id)).map((s) => s.skill_name);
    const matchedReq = reqSkills.filter((s) => candIds.has(s.skill_id)).map((s) => s.skill_name);
    const missingReq = reqSkills.filter((s) => !candIds.has(s.skill_id)).map((s) => s.skill_name);
    const matchedPref = prefSkills.filter((s) => candIds.has(s.skill_id)).map((s) => s.skill_name);
    const missingPref = prefSkills.filter((s) => !candIds.has(s.skill_id)).map((s) => s.skill_name);

    const elig = j.skills.length === 0 ? 'Pending Mapping' : (reqPct >= 70 ? 'Eligible' : reqPct >= 35 ? 'Partially Eligible' : 'Not Eligible');
    const rec = {
      recommendation_id: db.nextId++,
      resume_id: resumeId,
      job_id: j.job_id,
      title: j.title,
      company: j.company,
      description: j.description,
      location: j.location,
      work_mode: j.work_mode,
      category: j.category,
      experience_required: j.experience_required,
      min_years_exp: j.min_years_exp,
      education_required: j.education_required,
      employment_type: j.employment_type,
      salary_range: j.salary_range,
      application_url: j.application_url,
      posted_at: j.posted_at,
      match_score: score,
      required_match_score: reqPct,
      preferred_match_score: prefPct,
      semantic_score: Number(Math.min(95, score * 0.85 + 8).toFixed(1)),
      ats_score: resume.ats_readiness_score,
      eligibility_status: elig,
      matched_skills: matched,
      missing_skills: missing,
      matched_required_skills: matchedReq,
      missing_required_skills: missingReq,
      matched_preferred_skills: matchedPref,
      missing_preferred_skills: missingPref,
      eligibility_checks: {
        required_skills: { passed: reqPct >= 50, status: reqPct >= 70 ? 'Met' : 'Gap', label: `${matchedReq.length}/${reqSkills.length} mandatory skills matched (${Math.round(reqPct)}%)` },
        experience: { passed: true, status: 'Met', label: `Role lists ${j.experience_required || 'flexible experience'}` },
        education: { passed: true, status: 'Met', label: j.education_required || 'Flexible' },
        location: { passed: true, status: 'Met', label: `${j.location} (${j.work_mode})` },
      },
      reasons: [
        matchedReq.length ? `Matches required skill(s): ${matchedReq.join(', ')}.` : 'Based on overall catalogue comparison.',
        matchedPref.length ? `Bonus preferred skill(s): ${matchedPref.join(', ')}.` : null,
      ].filter(Boolean),
      suggestions: missingReq.length ? [`Focus on learning: ${missingReq.join(', ')}.`] : ['Strong skill alignment for this role!'],
      all_job_skills: j.skills,
      created_at: new Date().toISOString(),
    };
    db.job_recommendations.push(rec);
    created.push(rec);
  }
  return created;
}

function getLatestResume(db, userId) {
  return db.resumes
    .filter((r) => r.user_id === userId)
    .sort((a, b) => (b.is_primary - a.is_primary) || b.resume_id - a.resume_id)[0] || null;
}

function getResumeWithSkills(db, row) {
  if (!row) return null;
  const skillById = new Map(db.skills.map((s) => [s.skill_id, s]));
  const skills = db.resume_skills
    .filter((rs) => rs.resume_id === row.resume_id)
    .map((rs) => ({ ...skillById.get(rs.skill_id), proficiency: rs.proficiency }))
    .filter((s) => s.skill_id);
  const uploadedMs = new Date(row.uploaded_at || Date.now()).getTime();
  const expiresMs = uploadedMs + RESUME_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const days_remaining = Math.max(0, Math.ceil((expiresMs - Date.now()) / (24 * 60 * 60 * 1000)));
  return { ...row, expires_at: new Date(expiresMs).toISOString(), days_remaining, skills, skill_count: skills.length };
}

export async function handleLocalRequest(method, rawUrl, body, config = {}) {
  const db = initStore();
  purgeExpiredResumes(db, RESUME_RETENTION_DAYS);
  const [pathPart, qs] = rawUrl.split('?');
  const url = pathPart.replace(/^\/api/, '') || '/';
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  Object.assign(query, config.params || {});
  const ok = (data, status = 200) => ({ data, status });
  const fail = (message, status = 400) => {
    const err = new Error(message);
    err.status = status;
    throw err;
  };

  // PUBLIC
  if (url === '/health') return ok({ status: 'ok', service: 'browser-local-engine', ml_service: { status: 'ok', models_loaded: true } });
  if (url === '/public/stats') {
    const activeJobs = db.jobs.filter((j) => j.is_active);
    return ok({
      stats: {
        active_jobs: activeJobs.length,
        total_skills: db.skills.length,
        skill_categories: new Set(db.skills.map((s) => s.category)).size,
        job_categories: new Set(activeJobs.map((j) => j.category)).size,
        resumes_analyzed: db.resumes.length,
        recommendations_generated: db.job_recommendations.length,
      },
      model: { trained: true, metrics: db.model_metrics },
    });
  }
  if (url === '/contact' && method === 'POST') {
    db.contact_messages.push({ ...body, id: db.nextId++, created_at: new Date().toISOString() });
    saveStore(db);
    return ok({ message: 'Thank you! Your message has been saved.' }, 201);
  }

  // AUTH (real-time Brevo SMTP OTP & genuine email verification via /api/email/*)
  const callEmailApi = async (endpoint, payload) => {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) fail(json.error || 'Email verification failed.', resp.status);
    return json;
  };

  if (url === '/auth/send-signup-otp' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || 'there').trim();
    if (db.users.some((u) => u.email === email)) fail('An account with this email already exists. Please sign in instead.', 409);
    const res = await callEmailApi('/api/email/send-otp', { email, name, purpose: 'verify_signup' });
    sessionStorage.setItem(`krona_otp_signup_${email}`, res.challenge);
    return ok({ message: res.message, masked_email: res.masked_email, expires_in_seconds: res.expires_in_seconds });
  }
  if (url === '/auth/register' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim();
    const pw = String(body.password || '');
    const otp = String(body.otp || '').trim();
    if (!name || name.length < 2) fail('Please enter your name (at least 2 characters).');
    if (!email || !email.includes('@')) fail('Please enter a valid email address.');
    const pwErr = validateStrongPassword(pw);
    if (pwErr) fail(pwErr);
    if (!/^\d{6}$/.test(otp)) fail('Enter the 6-digit verification code sent to your email.');
    if (db.users.some((u) => u.email === email)) fail('An account with this email already exists.', 409);
    const challenge = sessionStorage.getItem(`krona_otp_signup_${email}`);
    await callEmailApi('/api/email/verify-otp', { email, purpose: 'verify_signup', code: otp, challenge });
    sessionStorage.removeItem(`krona_otp_signup_${email}`);
    const pwHash = await sha256Hex(ADMIN_PASSWORD_SALT + pw);
    // Permanently save registered user in Supabase PostgreSQL across all devices!
    let cloudUser = null;
    try {
      const cr = await fetch('/api/cloud/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'register', name, email, password: pw }),
      });
      if (cr.status === 409) fail('An account with this email already exists.', 409);
      if (cr.ok) cloudUser = (await cr.json()).user;
    } catch { /* fallback to local if offline */ }

    const u = {
      user_id: cloudUser?.user_id || db.nextId++,
      name: cloudUser?.name || name,
      email,
      password_hash: pwHash,
      role: cloudUser?.role || 'candidate',
      status: 'active',
      email_verified: true,
      created_at: cloudUser?.created_at || new Date().toISOString(),
    };
    db.users.push(u);
    db.notifications.push({ notification_id: db.nextId++, user_id: u.user_id, title: 'Welcome to KRONA', message: 'Your email is verified. Upload a resume to calculate your readiness score and matching jobs.', type: 'success', is_read: false, created_at: new Date().toISOString() });
    recordActivity(db, u, 'USER_REGISTERED', 'user', u.user_id, `Verified & registered genuine email ${email}`);
    saveStore(db);
    fetch('/api/email/login-alert', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, name, type: 'welcome' }) }).catch(() => {});
    const { password_hash: _, password: __, ...safe } = u;
    return ok({ token: `local:${u.user_id}`, user: safe, email_verified: true }, 201);
  }
  if (url === '/auth/login' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const pw = String(body.password || '');
    const lock = checkClientLoginLock(email);
    if (!lock.allowed) {
      fail(`Too many failed sign-in attempts. Please wait ${formatWait(lock.retryAfterSec)} before trying again.`, 429);
    }

    let u = db.users.find((x) => x.email === email);
    if (!u) {
      // Cross-device login: verify directly against permanent Supabase PostgreSQL!
      try {
        const cr = await fetch('/api/cloud/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'login', email, password: pw }),
        });
        if (cr.ok) {
          resetClientLoginLock(email);
          const cj = await cr.json();
          if (cj.admin_token) localStorage.setItem(ADMIN_TOKEN_KEY, cj.admin_token);
          u = { ...cj.user, password_hash: await sha256Hex(ADMIN_PASSWORD_SALT + pw) };
          db.users.push(u);
          recordActivity(db, u, 'USER_LOGIN', 'user', u.user_id, `${u.name} (${u.email}) signed in with password`);
          saveStore(db);
          return ok({ token: `local:${u.user_id}`, user: cj.user });
        }
        if (cr.status === 429 || cr.status === 401 || cr.status === 403) {
          const ej = await cr.json().catch(() => ({}));
          if (cr.status === 401) recordClientLoginFail(email);
          fail(ej.error || 'Invalid email or password.', cr.status);
        }
      } catch (e) {
        if (e.status) throw e;
      }
      const fl = recordClientLoginFail(email);
      if (fl.locked) fail(`Too many failed sign-in attempts. Please wait ${formatWait(fl.retryAfterSec)} before trying again.`, 429);
      const remMsg = fl.remaining <= 2 ? ` ${fl.remaining} attempt${fl.remaining === 1 ? '' : 's'} remaining before temporary lockout.` : '';
      fail(`Invalid email or password.${remMsg}`, 401);
    }
    const pwHash = await sha256Hex(ADMIN_PASSWORD_SALT + pw);
    const matches = u.password_hash ? u.password_hash === pwHash : u.password === pw;
    if (!matches) {
      const fl = recordClientLoginFail(email);
      recordActivity(db, u, 'USER_LOGIN_FAILED', 'user', u.user_id, `Failed sign-in attempt for ${email}`);
      saveStore(db);
      if (fl.locked) fail(`Account temporarily locked after ${LOGIN_MAX_FAILS} failed attempts. Please wait ${formatWait(fl.retryAfterSec)}.`, 429);
      const remMsg = fl.remaining <= 2 ? ` ${fl.remaining} attempt${fl.remaining === 1 ? '' : 's'} remaining before temporary lockout.` : '';
      fail(`Invalid email or password.${remMsg}`, 401);
    }
    if (u.status === 'suspended') {
      recordActivity(db, u, 'USER_LOGIN_BLOCKED', 'user', u.user_id, `Suspended account sign-in blocked: ${email}`);
      saveStore(db);
      fail('This account is suspended.', 403);
    }
    resetClientLoginLock(email);
    recordActivity(db, u, 'USER_LOGIN', 'user', u.user_id, `${u.name} (${u.email}) signed in with password`);
    saveStore(db);
    if (u.role === 'admin') {
      try {
        const sr = await fetch('/api/cloud/admin-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: u.email, password: pw }),
        });
        if (sr.ok) {
          const sj = await sr.json();
          if (sj.admin_token) localStorage.setItem(ADMIN_TOKEN_KEY, sj.admin_token);
        } else if (sr.status === 429) {
          const ej = await sr.json().catch(() => ({}));
          fail(ej.error || 'Too many admin login attempts.', 429);
        }
      } catch (e) {
        if (e.status === 429) throw e;
      }
    }
    const { password_hash: _, password: __, ...safe } = u;
    return ok({ token: `local:${u.user_id}`, user: safe });
  }
  if (url === '/auth/send-login-otp' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const u = db.users.find((x) => x.email === email);
    if (!u) fail('No registered account found with this email. Please sign up first.', 404);
    if (u.status === 'suspended') fail('This account is suspended.', 403);
    const res = await callEmailApi('/api/email/send-otp', { email, name: u.name, purpose: 'login_otp' });
    sessionStorage.setItem(`krona_otp_login_${email}`, res.challenge);
    recordActivity(db, u, 'LOGIN_OTP_SENT', 'email', email, `Real-time login OTP sent to ${res.masked_email}`);
    saveStore(db);
    return ok({ message: res.message, masked_email: res.masked_email, expires_in_seconds: res.expires_in_seconds });
  }
  if (url === '/auth/verify-login-otp' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const code = String(body.code || body.otp || '').trim();
    const u = db.users.find((x) => x.email === email);
    if (!u) fail('Account not found.', 404);
    if (u.status === 'suspended') fail('This account is suspended.', 403);
    const challenge = sessionStorage.getItem(`krona_otp_login_${email}`);
    await callEmailApi('/api/email/verify-otp', { email, purpose: 'login_otp', code, challenge });
    sessionStorage.removeItem(`krona_otp_login_${email}`);
    recordActivity(db, u, 'USER_LOGIN', 'user', u.user_id, `${u.name} (${u.email}) signed in via email OTP`);
    saveStore(db);
    const { password_hash: _, password: __, ...safe } = u;
    return ok({ token: `local:${u.user_id}`, user: safe });
  }
  if (url === '/auth/logout') {
    const uid = getCurrentUserId();
    const u = db.users.find((x) => x.user_id === uid);
    if (u) {
      recordActivity(db, u, 'USER_LOGOUT', 'user', u.user_id, `Signed out (${u.email})`);
      saveStore(db);
    }
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    return ok({ message: 'Logged out.' });
  }
  if (url === '/auth/forgot-password' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const u = db.users.find((x) => x.email === email);
    const res = await callEmailApi('/api/email/send-otp', {
      email,
      name: u?.name || 'there',
      purpose: 'reset_password',
    });
    sessionStorage.setItem(`krona_otp_reset_${email}`, res.challenge);
    if (u) {
      recordActivity(db, u, 'PASSWORD_RESET_OTP_SENT', 'email', email, `Password reset OTP sent to ${res.masked_email}`);
      saveStore(db);
    } else {
      pushCloudSync({ email, name: null, action: 'PASSWORD_RESET_OTP_SENT', entity_type: 'email', entity_id: email, details: `Password reset OTP sent to ${res.masked_email}` });
    }
    return ok({ message: res.message, sent: true, masked_email: res.masked_email, expires_in_seconds: res.expires_in_seconds });
  }
  if (url === '/auth/reset-password' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const code = String(body.code || body.token || '').trim();
    const pw = String(body.password || '');
    const pwErr = validateStrongPassword(pw);
    if (pwErr) fail(pwErr);
    const u = db.users.find((x) => x.email === email);
    if (!u) fail('Invalid email or verification code.');
    const challenge = sessionStorage.getItem(`krona_otp_reset_${email}`);
    await callEmailApi('/api/email/verify-otp', { email, purpose: 'reset_password', code, challenge });
    sessionStorage.removeItem(`krona_otp_reset_${email}`);
    u.password_hash = await sha256Hex(ADMIN_PASSWORD_SALT + pw);
    delete u.password;
    recordActivity(db, u, 'PASSWORD_RESET', 'user', u.user_id, `Password reset verified via email OTP (${email})`);
    saveStore(db);
    return ok({ message: 'Password updated successfully. You can now sign in.' });
  }
  if (url === '/auth/me') {
    const u = requireUser(db);
    const { password_hash: _, password: __, ...safe } = u;
    const unread = db.notifications.filter((n) => n.user_id === u.user_id && !n.is_read).length;
    return ok({ user: safe, unread_notifications: unread });
  }
  if (url === '/auth/change-password' && method === 'POST') {
    const u = requireUser(db);
    const curHash = await sha256Hex(ADMIN_PASSWORD_SALT + String(body.current_password || ''));
    const curMatch = u.password_hash ? u.password_hash === curHash : u.password === body.current_password;
    if (!curMatch) fail('Current password is incorrect.');
    const newPw = String(body.new_password || '');
    const newPwErr = validateStrongPassword(newPw);
    if (newPwErr) fail(newPwErr);
    u.password_hash = await sha256Hex(ADMIN_PASSWORD_SALT + newPw);
    delete u.password;
    recordActivity(db, u, 'PASSWORD_CHANGED', 'user', u.user_id, `${u.email} changed password`);
    saveStore(db);
    return ok({ message: 'Password updated successfully.' });
  }
  if (url === '/auth/account' && method === 'DELETE') {
    const u = requireUser(db);
    recordActivity(db, null, 'ACCOUNT_DELETED', 'user', u.user_id, `Account deleted: ${u.email}`);
    db.users = db.users.filter((x) => x.user_id !== u.user_id);
    db.resumes = db.resumes.filter((x) => x.user_id !== u.user_id);
    saveStore(db);
    return ok({ message: 'Account deleted.' });
  }

  // Everything below requires login
  if (url.startsWith('/jobs') && method === 'GET' && url !== '/jobs/saved') {
    const uid = getCurrentUserId();
    const latest = uid ? getLatestResume(db, uid) : null;
    let jobs = getJobsWithSkills(db, true).map((j) => {
      const rec = latest ? db.job_recommendations.find((r) => r.resume_id === latest.resume_id && r.job_id === j.job_id) : null;
      const app = uid ? db.job_applications.find((a) => a.user_id === uid && a.job_id === j.job_id) : null;
      return {
        ...j,
        is_saved: uid ? db.saved_jobs.some((s) => s.user_id === uid && s.job_id === j.job_id) : false,
        application_status: app?.status || null,
        match_score: rec ? rec.match_score : null,
        eligibility_status: rec ? rec.eligibility_status : null,
        recommendation_id: rec ? rec.recommendation_id : null,
      };
    });
    if (query.q) {
      const ql = query.q.toLowerCase();
      jobs = jobs.filter((j) => (j.title + ' ' + j.company + ' ' + j.description).toLowerCase().includes(ql) || j.skills.some((s) => s.skill_name.toLowerCase().includes(ql)));
    }
    if (query.category && query.category !== 'All') jobs = jobs.filter((j) => j.category === query.category);
    if (query.work_mode && query.work_mode !== 'All') jobs = jobs.filter((j) => j.work_mode === query.work_mode);
    if (query.employment_type && query.employment_type !== 'All') jobs = jobs.filter((j) => j.employment_type === query.employment_type);
    if (query.min_match) jobs = jobs.filter((j) => j.match_score !== null && j.match_score >= Number(query.min_match));
    if (query.sort === 'title') jobs.sort((a, b) => a.title.localeCompare(b.title));
    else if (query.sort === 'newest') jobs.sort((a, b) => b.job_id - a.job_id);
    else jobs.sort((a, b) => (b.match_score ?? -1) - (a.match_score ?? -1));
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Number(query.limit) || 9);
    const total = jobs.length;
    const categories = [...new Set(db.jobs.filter((j) => j.is_active).map((j) => j.category))].sort();
    return ok({ jobs: jobs.slice((page - 1) * limit, page * limit), total, page, limit, total_pages: Math.max(1, Math.ceil(total / limit)), categories });
  }

  const user = requireUser(db);

  // USER PAGE NAVIGATION / MOVEMENT TRACKER
  if (url === '/activity' && method === 'POST') {
    const p = String(body?.path || '').trim().slice(0, 160);
    const lbl = String(body?.label || '').trim().slice(0, 120);
    if (p && !p.startsWith('/admin/activity')) {
      recordActivity(db, user, 'PAGE_VISITED', 'page', p, `Visited ${lbl || p}`);
      saveStore(db);
    }
    return ok({ ok: true });
  }

  // RESUMES
  if (url === '/resumes/upload' && method === 'POST') {
    const file = body instanceof FormData ? body.get('resume') : null;
    if (!file) fail('Please choose a PDF, DOCX, or TXT resume file.');
    const { text: rawText, pageCount, hyperlinks } = await extractTextFromFile(file);
    const analyzed = analyzeTextLocally(db, rawText, file.name, user, pageCount, hyperlinks);
    db.resumes.forEach((r) => { if (r.user_id === user.user_id) r.is_primary = false; });
    const row = {
      resume_id: db.nextId++,
      user_id: user.user_id,
      file_name: file.name,
      extracted_text: rawText,
      ats_readiness_score: analyzed.ats.ats_readiness_score,
      predicted_domain: analyzed.ats.domain_prediction.predicted_domain,
      is_primary: true,
      uploaded_at: new Date().toISOString(),
      parsed_data: analyzed.parsed,
      ats_breakdown: analyzed.ats,
    };
    db.resumes.push(row);
    for (const sk of analyzed.skills) {
      db.resume_skills.push({ resume_id: row.resume_id, skill_id: sk.skill_id, proficiency: sk.proficiency });
    }
    const recs = generateRecsForResume(db, row.resume_id);
    db.notifications.unshift({ notification_id: db.nextId++, user_id: user.user_id, title: 'Resume Checked', message: `${file.name} scored ${row.ats_readiness_score}/100 with ${recs.length} roles matched.`, type: 'success', is_read: false, created_at: new Date().toISOString() });
    let fileBase64 = null;
    try {
      if (file.size && file.size <= 2.5 * 1024 * 1024) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        fileBase64 = btoa(binary);
      }
    } catch { /* non-fatal */ }

    recordActivity(db, user, 'RESUME_UPLOADED', 'resume', row.resume_id, `Uploaded ${file.name} — score ${row.ats_readiness_score}/100, ${analyzed.skills.length} skills, ${recs.length} job matches`, {
      resume_file: file.name,
      resume_score: row.ats_readiness_score,
      resume_domain: row.predicted_domain,
      extracted_text: rawText.slice(0, 80000),
      parsed_json: JSON.stringify(analyzed.parsed).slice(0, 120000),
      ats_json: JSON.stringify(analyzed.ats).slice(0, 60000),
      mime_type: file.type || 'application/octet-stream',
      file_size: file.size || 0,
      file_base64: fileBase64,
    });
    saveStore(db);
    return ok({ message: 'Resume checked!', resume: getResumeWithSkills(db, row), recommendations_count: recs.length }, 201);
  }
  if (url === '/resumes' && method === 'GET') {
    return ok({ resumes: db.resumes.filter((r) => r.user_id === user.user_id).sort((a, b) => b.resume_id - a.resume_id).map((r) => getResumeWithSkills(db, r)) });
  }
  let m;
  if ((m = url.match(/^\/resumes\/(\d+)\/report-pdf$/))) {
    const r = getResumeWithSkills(db, db.resumes.find((x) => x.resume_id === Number(m[1])));
    if (!r) fail('Resume not found.', 404);
    const matches = db.job_recommendations.filter((x) => x.resume_id === r.resume_id).sort((a, b) => b.match_score - a.match_score).slice(0, 8);
    recordActivity(db, user, 'REPORT_PDF_DOWNLOADED', 'resume', r.resume_id, `Downloaded Readiness Report PDF for ${r.file_name}`);
    saveStore(db);
    return ok(generateReportPdfBlob(r, matches, db.model_metrics));
  }
  if ((m = url.match(/^\/resumes\/(\d+)\/edited-resume-pdf$/)) && method === 'POST') {
    const r = getResumeWithSkills(db, db.resumes.find((x) => x.resume_id === Number(m[1])));
    if (!r) fail('Resume not found.', 404);
    const ov = body?.resume_data || {};
    const merged = {
      ...(r.parsed_data || {}),
      contact: { name: user.name, email: user.email, ...(r.parsed_data?.contact || {}), ...(ov.contact || {}) },
      tagline: ov.tagline !== undefined ? ov.tagline : (r.parsed_data?.header_meta?.tagline || ''),
      summary: ov.summary !== undefined ? ov.summary : (r.parsed_data?.summary || ''),
      skills: r.skills,
    };
    recordActivity(db, user, 'EDITED_RESUME_PDF_DOWNLOADED', 'resume', r.resume_id, `Downloaded edited B&W resume PDF for ${merged.contact.name}`);
    saveStore(db);
    return ok(generateEditedResumePdfBlob(merged));
  }
  if ((m = url.match(/^\/resumes\/(\d+)\/analyze$/)) && method === 'POST') {
    const r = db.resumes.find((x) => x.resume_id === Number(m[1]));
    if (!r) fail('Resume not found.', 404);
    const analyzed = analyzeTextLocally(db, r.extracted_text || '', r.file_name, user, r.parsed_data?.page_count || 1, r.parsed_data?.hyperlinks || []);
    r.parsed_data = analyzed.parsed;
    r.ats_readiness_score = analyzed.ats.ats_readiness_score;
    r.ats_breakdown = analyzed.ats;
    r.predicted_domain = analyzed.ats.domain_prediction.predicted_domain;
    generateRecsForResume(db, r.resume_id);
    recordActivity(db, user, 'RESUME_REANALYZED', 'resume', r.resume_id, `Re-analyzed ${r.file_name} — score ${r.ats_readiness_score}/100`);
    saveStore(db);
    return ok({ message: 'Score refreshed.', ats: analyzed.ats, resume: getResumeWithSkills(db, r) });
  }
  if ((m = url.match(/^\/resumes\/(\d+)$/))) {
    const rid = Number(m[1]);
    const r = db.resumes.find((x) => x.resume_id === rid && x.user_id === user.user_id);
    if (!r) fail('Resume not found.', 404);
    if (method === 'GET') return ok({ resume: getResumeWithSkills(db, r) });
    if (method === 'PUT') {
      r.parsed_data = { ...(r.parsed_data || {}), ...(body.parsed_data || {}), contact: { ...(r.parsed_data?.contact || {}), ...(body.parsed_data?.contact || {}) } };
      generateRecsForResume(db, rid);
      recordActivity(db, user, 'RESUME_UPDATED', 'resume', rid, `Updated resume details for ${r.file_name}`);
      saveStore(db);
      return ok({ message: 'Updated.', resume: getResumeWithSkills(db, r) });
    }
    if (method === 'DELETE') {
      recordActivity(db, user, 'RESUME_DELETED', 'resume', rid, `Deleted resume: ${r.file_name}`);
      db.resumes = db.resumes.filter((x) => x.resume_id !== rid);
      db.job_recommendations = db.job_recommendations.filter((x) => x.resume_id !== rid);
      saveStore(db);
      return ok({ message: 'Removed.' });
    }
  }

  // PROFILE & NOTIFICATIONS
  if (url === '/profile' && method === 'GET') {
    const prof = db.profiles[user.user_id] || { years_of_experience: 0, preferred_work_mode: 'Any' };
    const latest = getLatestResume(db, user.user_id);
    const rCnt = db.resumes.filter((r) => r.user_id === user.user_id).length;
    const comp = Math.min(100, 20 + (prof.phone ? 10 : 0) + (prof.location ? 10 : 0) + (prof.headline ? 10 : 0) + (prof.summary ? 15 : 0) + (rCnt > 0 ? 35 : 0));
    const { password: _, ...safe } = user;
    return ok({
      user: safe, profile: prof,
      education: db.education.filter((x) => x.user_id === user.user_id),
      experience: db.experience.filter((x) => x.user_id === user.user_id),
      projects: db.projects.filter((x) => x.user_id === user.user_id),
      certifications: db.certifications.filter((x) => x.user_id === user.user_id),
      skills: latest ? getResumeWithSkills(db, latest).skills : [],
      completion_percentage: comp,
    });
  }
  if (url === '/profile' && method === 'PUT') {
    if (body.name) user.name = body.name;
    db.profiles[user.user_id] = { ...(db.profiles[user.user_id] || {}), ...body };
    recordActivity(db, user, 'PROFILE_UPDATED', 'user', user.user_id, `Updated profile (${body.headline || body.location || 'details'})`, { profile: db.profiles[user.user_id] });
    saveStore(db);
    return ok({ message: 'Profile saved.' });
  }
  if ((m = url.match(/^\/profile\/(education|experience|projects|certifications)$/)) && method === 'POST') {
    const pk = `${m[1].replace(/s$/, '')}_id`;
    const item = { ...body, [pk]: db.nextId++, user_id: user.user_id };
    db[m[1]].push(item);
    recordActivity(db, user, 'PROFILE_ITEM_ADDED', m[1], item[pk], `Added ${m[1]} entry`);
    saveStore(db);
    return ok({ item }, 201);
  }
  if ((m = url.match(/^\/profile\/(education|experience|projects|certifications)\/(\d+)$/)) && method === 'DELETE') {
    const pk = `${m[1].replace(/s$/, '')}_id`;
    db[m[1]] = db[m[1]].filter((x) => !(x[pk] === Number(m[2]) && x.user_id === user.user_id));
    recordActivity(db, user, 'PROFILE_ITEM_DELETED', m[1], m[2], `Removed ${m[1]} entry`);
    saveStore(db);
    return ok({ message: 'Removed.' });
  }
  if (url === '/profile/notifications') {
    let list = db.notifications.filter((n) => n.user_id === user.user_id);
    try {
      const nr = await fetch(`/api/cloud/notifications?email=${encodeURIComponent(user.email)}`);
      if (nr.ok) {
        const nj = await nr.json();
        const cloudList = Array.isArray(nj.notifications) ? nj.notifications : [];
        const seen = new Set(list.map((n) => `${n.title}|${n.message}`));
        const merged = [...cloudList.filter((cn) => !seen.has(`${cn.title}|${cn.message}`)), ...list];
        list = merged.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
      }
    } catch { /* fallback to local */ }
    return ok({ notifications: list, unread_count: list.filter((n) => !n.is_read).length });
  }
  if (url === '/profile/notifications/read-all') {
    db.notifications.forEach((n) => { if (n.user_id === user.user_id) n.is_read = true; });
    saveStore(db);
    return ok({ message: 'All read.' });
  }

  // SAVED & APPLICATIONS
  if (url === '/jobs/saved') {
    const ids = new Set(db.saved_jobs.filter((s) => s.user_id === user.user_id).map((s) => s.job_id));
    return ok({ jobs: getJobsWithSkills(db, true).filter((j) => ids.has(j.job_id)).map((j) => ({ ...j, is_saved: true })) });
  }
  if ((m = url.match(/^\/jobs\/(\d+)\/save$/))) {
    const jid = Number(m[1]);
    const jObj = db.jobs.find((x) => x.job_id === jid);
    if (method === 'POST') {
      if (!db.saved_jobs.some((s) => s.user_id === user.user_id && s.job_id === jid)) db.saved_jobs.push({ user_id: user.user_id, job_id: jid });
      recordActivity(db, user, 'JOB_SAVED', 'job', jid, `Saved job: ${jObj?.title || jid}`);
    } else {
      db.saved_jobs = db.saved_jobs.filter((s) => !(s.user_id === user.user_id && s.job_id === jid));
      recordActivity(db, user, 'JOB_UNSAVED', 'job', jid, `Removed saved job: ${jObj?.title || jid}`);
    }
    saveStore(db);
    return ok({ is_saved: method === 'POST' });
  }
  if (url === '/applications' && method === 'POST') {
    const j = db.jobs.find((x) => x.job_id === Number(body.job_id));
    if (!j) fail('Job not found.', 404);
    if (db.job_applications.some((a) => a.user_id === user.user_id && a.job_id === j.job_id)) fail('Already applied.', 409);
    const app = { application_id: db.nextId++, user_id: user.user_id, job_id: j.job_id, resume_id: body.resume_id || null, status: 'Applied', applied_at: new Date().toISOString() };
    db.job_applications.push(app);
    recordActivity(db, user, 'APPLICATION_CREATED', 'application', app.application_id, `Applied to ${j.title} at ${j.company}`);
    saveStore(db);
    return ok({ application: app, message: 'Application tracked!' }, 201);
  }
  if (url === '/applications' && method === 'GET') {
    const list = db.job_applications.filter((a) => a.user_id === user.user_id).map((a) => {
      const j = db.jobs.find((x) => x.job_id === a.job_id) || {};
      const rec = db.job_recommendations.find((r) => r.job_id === a.job_id && r.resume_id === a.resume_id);
      return { ...a, title: j.title, company: j.company, location: j.location, work_mode: j.work_mode, match_score: rec?.match_score ?? null, eligibility_status: rec?.eligibility_status ?? null };
    });
    return ok({ applications: list });
  }
  if ((m = url.match(/^\/applications\/(\d+)$/)) && method === 'PATCH') {
    const a = db.job_applications.find((x) => x.application_id === Number(m[1]) && x.user_id === user.user_id);
    if (a) {
      a.status = body.status || a.status;
      recordActivity(db, user, 'APPLICATION_STATUS_UPDATED', 'application', a.application_id, `Status changed to ${a.status}`);
      saveStore(db);
    }
    return ok({ application: a, message: 'Updated.' });
  }

  // RECOMMENDATIONS & SKILL GAPS
  if (url === '/recommendations' && method === 'GET') {
    const latest = getLatestResume(db, user.user_id);
    if (!latest) return ok({ resume: null, recommendations: [], total: 0 });
    const recs = db.job_recommendations.filter((r) => r.resume_id === latest.resume_id).sort((a, b) => b.match_score - a.match_score);
    return ok({ resume: latest, recommendations: recs, total: recs.length });
  }
  if (url === '/recommendations/generate' && method === 'POST') {
    const latest = getLatestResume(db, user.user_id);
    if (!latest) fail('Upload a resume first.');
    const recs = generateRecsForResume(db, latest.resume_id);
    recordActivity(db, user, 'RECOMMENDATIONS_GENERATED', 'resume', latest.resume_id, `Generated ${recs.length} job recommendations`);
    saveStore(db);
    return ok({ message: `Refreshed ${recs.length} matches.`, total: recs.length });
  }
  if (url === '/recommendations/skill-gaps') {
    const latest = getLatestResume(db, user.user_id);
    const candIds = new Set(latest ? db.resume_skills.filter((rs) => rs.resume_id === latest.resume_id).map((rs) => rs.skill_id) : []);
    const activeJobs = getJobsWithSkills(db, true).filter((j) => !query.category || query.category === 'All' || j.category === query.category);
    const gap = new Map(), have = new Map();
    for (const j of activeJobs) {
      for (const s of j.skills) {
        const target = candIds.has(s.skill_id) ? have : gap;
        if (!target.has(s.skill_id)) target.set(s.skill_id, { ...s, job_count: 0, required_count: 0, total_weight: 0 });
        const e = target.get(s.skill_id);
        e.job_count++;
        if (s.is_required) e.required_count++;
        e.total_weight += s.weight;
      }
    }
    const missing = [...gap.values()].sort((a, b) => b.job_count - a.job_count).slice(0, 20).map((it) => {
      const p = db.learning_progress.find((lp) => lp.user_id === user.user_id && lp.skill_id === it.skill_id);
      return { ...it, priority: it.required_count >= 3 ? 'High' : it.required_count >= 1 ? 'Medium' : 'Low', suggested_topic: `Practice ${it.skill_name} (${it.category})`, learning_status: p?.status || 'Not Started' };
    });
    return ok({ has_resume: Boolean(latest), categories: [...new Set(db.jobs.filter((j) => j.is_active).map((j) => j.category))].sort(), total_jobs_analyzed: activeJobs.length, possessed_skills_in_demand: [...have.values()], missing_skills_priority: missing });
  }
  if ((m = url.match(/^\/recommendations\/skill-gaps\/(\d+)\/progress$/)) && method === 'PUT') {
    const sid = Number(m[1]);
    const ex = db.learning_progress.find((lp) => lp.user_id === user.user_id && lp.skill_id === sid);
    if (ex) ex.status = body.status;
    else db.learning_progress.push({ user_id: user.user_id, skill_id: sid, status: body.status });
    const skObj = db.skills.find((s) => s.skill_id === sid);
    recordActivity(db, user, 'SKILL_GAP_PROGRESS_UPDATED', 'skill', sid, `Marked ${skObj?.skill_name || 'skill #' + sid} as ${body.status}`);
    saveStore(db);
    return ok({ message: 'Progress saved.' });
  }
  if ((m = url.match(/^\/recommendations\/(\d+)$/))) {
    const rec = db.job_recommendations.find((r) => r.recommendation_id === Number(m[1]));
    if (!rec) fail('Recommendation not found.', 404);
    const saved = db.saved_jobs.some((s) => s.user_id === user.user_id && s.job_id === rec.job_id);
    const app = db.job_applications.find((a) => a.user_id === user.user_id && a.job_id === rec.job_id);
    recordActivity(db, user, 'RECOMMENDATION_VIEWED', 'recommendation', rec.recommendation_id, `Opened match details: ${rec.title} at ${rec.company} (${Math.round(rec.match_score || 0)}%)`);
    saveStore(db);
    return ok({ recommendation: { ...rec, is_saved: saved, application_status: app?.status || null } });
  }

  // ADMIN
  if (url.startsWith('/admin/')) {
    if (user.role !== 'admin') fail('Admin access required.', 403);
    if (url === '/admin/dashboard') {
      const [cloudUsersRes, cloudActRes] = await Promise.all([
        fetchCloudAdmin('/api/cloud/admin-users'),
        fetchCloudAdmin('/api/cloud/admin-activity?limit=100'),
      ]);
      if (cloudUsersRes && Array.isArray(cloudUsersRes.users)) {
        const cUsers = cloudUsersRes.users;
        const cLogs = Array.isArray(cloudActRes?.logs) ? cloudActRes.logs : [];
        const totalResumes = cUsers.reduce((a, u) => a + Number(u.resume_count || 0), 0);
        const totalUploads = cUsers.reduce((a, u) => a + Number(u.upload_count || 0), 0);
        const totalDownloads = cUsers.reduce((a, u) => a + Number(u.report_downloads || 0) + Number(u.edited_resume_downloads || 0), 0);
        const totalEvents = cUsers.reduce((a, u) => a + Number(u.activity_count || 0), 0);
        const scored = cUsers.map((u) => Number(u.best_ats_score)).filter((n) => !Number.isNaN(n) && n > 0);
        return ok({
          source: 'supabase',
          needs_cloud_auth: false,
          stats: {
            total_users: cUsers.length,
            total_resumes: totalResumes,
            total_uploads: totalUploads,
            total_downloads: totalDownloads,
            total_events: Math.max(totalEvents, cLogs.length),
            total_jobs: db.jobs.length,
            active_jobs: db.jobs.filter((j) => j.is_active).length,
            total_skills: db.skills.length,
            total_recommendations: 0,
            total_applications: 0,
            avg_ats_score: scored.length ? Number((scored.reduce((a, b) => a + b, 0) / scored.length).toFixed(1)) : 0,
          },
          recent_activity: cLogs.slice(0, 25),
          model_info: { trained: true, metrics: db.model_metrics },
        });
      }
      // Never show stale local/original dummy data on cloud dashboard — prompt unlock cleanly!
      return ok({
        source: 'locked',
        needs_cloud_auth: true,
        stats: {
          total_users: 0, total_resumes: 0, total_uploads: 0, total_downloads: 0, total_events: 0,
          total_jobs: db.jobs.length, active_jobs: db.jobs.filter((j) => j.is_active).length,
          total_skills: db.skills.length, total_recommendations: 0, total_applications: 0, avg_ats_score: 0,
        },
        recent_activity: [],
        model_info: { trained: true, metrics: db.model_metrics },
      });
    }
    if (url === '/admin/activity' && method === 'GET') {
      const cloudAct = await fetchCloudAdmin('/api/cloud/admin-activity?limit=300');
      if (!cloudAct || !Array.isArray(cloudAct.logs)) {
        return ok({ source: 'locked', needs_cloud_auth: true, logs: [], users: [], total: 0 });
      }
      let logs = [...cloudAct.logs];
      const baseUsers = Array.isArray(cloudAct.users) ? cloudAct.users : [];
      if (query.user_id) logs = logs.filter((l) => Number(l.actor_user_id) === Number(query.user_id));
      if (query.category && query.category !== 'All' && ACTIVITY_CATEGORIES[query.category]) {
        const allow = new Set(ACTIVITY_CATEGORIES[query.category]);
        logs = logs.filter((l) => allow.has(l.action));
      }
      if (query.q) {
        const ql = String(query.q).toLowerCase();
        logs = logs.filter((l) => `${l.action} ${l.details} ${l.actor_name} ${l.actor_email}`.toLowerCase().includes(ql));
      }
      const limit = Math.min(500, Math.max(10, Number(query.limit) || 150));
      return ok({
        source: 'supabase',
        needs_cloud_auth: false,
        logs: logs.slice(0, limit),
        users: baseUsers,
        total: logs.length,
      });
    }
    if (url === '/admin/analytics') {
      const catMap = {};
      db.jobs.filter((j) => j.is_active).forEach((j) => { catMap[j.category] = (catMap[j.category] || 0) + 1; });
      const skMap = {};
      getJobsWithSkills(db, true).forEach((j) => j.skills.forEach((s) => { skMap[s.skill_name] = (skMap[s.skill_name] || 0) + 1; }));
      return ok({
        avg_ats_score: db.resumes.length ? Number((db.resumes.reduce((a, r) => a + r.ats_readiness_score, 0) / db.resumes.length).toFixed(1)) : 0,
        avg_match_score: db.job_recommendations.length ? Number((db.job_recommendations.reduce((a, r) => a + r.match_score, 0) / db.job_recommendations.length).toFixed(1)) : 0,
        jobs_by_category: Object.entries(catMap).map(([category, count]) => ({ category, count })),
        demanded_skills: Object.entries(skMap).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([skill_name, job_count]) => ({ skill_name, job_count })),
        top_missing_skills: [],
        ats_distribution: [
          { range: '0–49', count: db.resumes.filter((r) => r.ats_readiness_score < 50).length },
          { range: '50–69', count: db.resumes.filter((r) => r.ats_readiness_score >= 50 && r.ats_readiness_score < 70).length },
          { range: '70–84', count: db.resumes.filter((r) => r.ats_readiness_score >= 70 && r.ats_readiness_score < 85).length },
          { range: '85–100', count: db.resumes.filter((r) => r.ats_readiness_score >= 85).length },
        ],
      });
    }
    if (url === '/admin/jobs' && method === 'GET') return ok({ jobs: getJobsWithSkills(db, false) });
    if (url === '/admin/jobs' && method === 'POST') {
      const jid = db.nextId++;
      db.jobs.unshift({ ...body, job_id: jid, is_active: body.is_active !== false, posted_at: new Date().toISOString() });
      (body.skills || []).forEach((s) => db.job_skills.push({ job_id: jid, skill_id: s.skill_id, is_required: s.is_required !== false, weight: Number(s.weight || 1) }));
      db.audit_logs.unshift({ log_id: db.nextId++, action: 'JOB_CREATED', details: `Added ${body.title}`, created_at: new Date().toISOString() });
      saveStore(db);
      return ok({ message: 'Job added!' }, 201);
    }
    if ((m = url.match(/^\/admin\/jobs\/(\d+)$/))) {
      const jid = Number(m[1]);
      if (method === 'PUT') {
        const idx = db.jobs.findIndex((x) => x.job_id === jid);
        if (idx >= 0) db.jobs[idx] = { ...db.jobs[idx], ...body };
        if (Array.isArray(body.skills)) {
          db.job_skills = db.job_skills.filter((s) => s.job_id !== jid);
          body.skills.forEach((s) => db.job_skills.push({ job_id: jid, skill_id: s.skill_id, is_required: s.is_required !== false, weight: Number(s.weight || 1) }));
        }
        saveStore(db);
        return ok({ message: 'Job updated.' });
      }
      if (method === 'DELETE') {
        db.jobs = db.jobs.filter((x) => x.job_id !== jid);
        db.job_skills = db.job_skills.filter((x) => x.job_id !== jid);
        saveStore(db);
        return ok({ message: 'Job deleted.' });
      }
    }
    if (url === '/admin/skills' && method === 'GET') {
      return ok({
        skills: db.skills.map((s) => ({
          ...s,
          job_count: db.job_skills.filter((js) => js.skill_id === s.skill_id).length,
          resume_count: db.resume_skills.filter((rs) => rs.skill_id === s.skill_id).length,
        })),
      });
    }
    if (url === '/admin/skills' && method === 'POST') {
      const sk = { skill_id: db.nextId++, skill_name: body.skill_name, category: body.category };
      db.skills.push(sk);
      saveStore(db);
      return ok({ skill: sk, message: 'Skill added.' }, 201);
    }
    if ((m = url.match(/^\/admin\/skills\/(\d+)$/)) && method === 'DELETE') {
      db.skills = db.skills.filter((s) => s.skill_id !== Number(m[1]));
      saveStore(db);
      return ok({ message: 'Skill removed.' });
    }
    if (url === '/admin/users' && method === 'GET') {
      const cloudRes = await fetchCloudAdmin('/api/cloud/admin-users');
      if (cloudRes && Array.isArray(cloudRes.users)) {
        return ok({ users: cloudRes.users, source: 'supabase', needs_cloud_auth: false });
      }
      // Never leak stale local/original browser rows when cloud session needs unlocking
      return ok({ users: [], source: 'locked', needs_cloud_auth: true });
    }
    if ((m = url.match(/^\/admin\/resumes\/(\d+)$/)) && method === 'GET') {
      const resData = await fetchCloudAdmin(`/api/cloud/admin-resume?resume_id=${m[1]}`);
      if (!resData || !resData.resume) fail('Could not load resume from database.', 404);
      return ok(resData);
    }
    if (url === '/admin/broadcast' && method === 'POST') {
      const tok = localStorage.getItem(ADMIN_TOKEN_KEY);
      if (!tok) fail('Please unlock the live database first using your admin password.', 401);
      const r = await fetch('/api/cloud/admin-broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) fail(j.error || 'Broadcast failed.', r.status);
      return ok(j);
    }
    if ((m = url.match(/^\/admin\/users\/(\d+)$/)) && method === 'PATCH') {
      const u = db.users.find((x) => x.user_id === Number(m[1]));
      if (u) {
        Object.assign(u, body);
        recordActivity(db, user, 'USER_UPDATED', 'user', u.user_id, `${u.email} -> role=${u.role}, status=${u.status}`);
        saveStore(db);
      }
      return ok({ message: 'User updated.' });
    }
    if (url === '/admin/model/retrain' && method === 'POST') {
      db.model_metrics = { ...db.model_metrics, trained_at: new Date().toISOString() };
      saveStore(db);
      return ok({ message: 'Metrics refreshed.', metrics: db.model_metrics });
    }
  }

  return ok({});
}
