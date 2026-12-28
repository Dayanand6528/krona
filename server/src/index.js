const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { PORT, CLIENT_ORIGIN } = require('./config');
const { getDb, logAudit } = require('./db');
const { requireAuth } = require('./middleware/auth');
const { seedDatabase } = require('./seed');
const { getMlHealth, getModelInfo } = require('./services/mlClient');
const { startRetentionScheduler } = require('./services/resumeRetention');

const authRoutes = require('./routes/auth');
const resumeRoutes = require('./routes/resumes');
const profileRoutes = require('./routes/profile');
const jobRoutes = require('./routes/jobs');
const recommendationRoutes = require('./routes/recommendations');
const applicationRoutes = require('./routes/applications');
const adminRoutes = require('./routes/admin');

// Initialize local SQLite database and idempotently seed core demo records
const dbCounts = seedDatabase();
console.log('[db] Local SQLite ready:', dbCounts);
// Start universal 7-day resume auto-deletion scheduler
startRetentionScheduler();

const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: [CLIENT_ORIGIN, 'http://localhost:5173', 'http://127.0.0.1:5173'],
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', apiLimiter);

// Health & public stats (live counts from local SQLite DB)
app.get('/api/health', async (_req, res) => {
  let ml = { status: 'unreachable' };
  try {
    ml = await getMlHealth();
  } catch {
    ml = { status: 'unreachable' };
  }
  res.json({ status: 'ok', service: 'node-api-gateway', database: 'local-sqlite', ml_service: ml });
});

app.get('/api/public/stats', async (_req, res) => {
  const db = getDb();
  const counts = {
    active_jobs: db.prepare('SELECT COUNT(*) AS c FROM jobs WHERE is_active = 1').get().c,
    total_skills: db.prepare('SELECT COUNT(*) AS c FROM skills').get().c,
    skill_categories: db.prepare('SELECT COUNT(DISTINCT category) AS c FROM skills').get().c,
    job_categories: db.prepare('SELECT COUNT(DISTINCT category) AS c FROM jobs WHERE is_active = 1').get().c,
    resumes_analyzed: db.prepare('SELECT COUNT(*) AS c FROM resumes').get().c,
    recommendations_generated: db.prepare('SELECT COUNT(*) AS c FROM job_recommendations').get().c,
  };
  let model = { trained: false };
  try {
    model = await getModelInfo();
  } catch {
    model = { trained: false };
  }
  res.json({ stats: counts, model });
});

app.post('/api/contact', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim();
  const subject = String(req.body?.subject || '').trim();
  const message = String(req.body?.message || '').trim();
  if (!name || !email || !subject || !message) {
    return res.status(400).json({ error: 'All fields are required.' });
  }
  const db = getDb();
  db.prepare('INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)').run(
    name.slice(0, 120),
    email.slice(0, 200),
    subject.slice(0, 200),
    message.slice(0, 2000)
  );
  logAudit(null, 'CONTACT_MESSAGE_RECEIVED', 'contact', email.slice(0, 120), `Subject: ${subject.slice(0, 120)} (from ${name.slice(0, 80)})`);
  res.status(201).json({ message: 'Thank you! Your message has been saved locally.' });
});

// Track authenticated user page movements / workspace navigation for admin visibility
app.post('/api/activity', requireAuth, (req, res) => {
  const pagePath = String(req.body?.path || '').trim().slice(0, 160);
  const label = String(req.body?.label || '').trim().slice(0, 120);
  if (pagePath && !pagePath.startsWith('/admin/activity')) {
    logAudit(req.user.user_id, 'PAGE_VISITED', 'page', pagePath, `Visited ${label || pagePath}`);
  }
  res.json({ ok: true });
});

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api/resumes', resumeRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/jobs', jobRoutes);
app.use('/api/recommendations', recommendationRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/admin', adminRoutes);

app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err, _req, res, _next) => {
  console.error('[server error]', err.message);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error.' });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[api] Node.js Backend running on http://127.0.0.1:${PORT}`);
});
