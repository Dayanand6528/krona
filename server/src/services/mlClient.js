const fs = require('fs');
const { ML_SERVICE_URL, DB_PATH } = require('../config');

async function mlFetch(endpoint, options = {}, timeoutMs = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${ML_SERVICE_URL}${endpoint}`, {
      ...options,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `ML service error (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('Python ML service timed out.');
      timeoutErr.status = 504;
      throw timeoutErr;
    }
    if (err.cause && err.cause.code === 'ECONNREFUSED') {
      const connErr = new Error(
        `Python ML service is unreachable at ${ML_SERVICE_URL}. Start it with: py -3.11 ml-service/app.py`
      );
      connErr.status = 503;
      throw connErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function getMlHealth() {
  return mlFetch('/health', { method: 'GET' }, 5000);
}

async function getModelInfo() {
  return mlFetch('/model-info', { method: 'GET' }, 5000);
}

async function trainModels() {
  return mlFetch('/train', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ db_path: DB_PATH }),
  }, 120000);
}

async function parseResumeFile(filePath, fileName, skillsCatalogue) {
  return mlFetch('/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      file_path: fs.existsSync(filePath) ? filePath : undefined,
      file_name: fileName,
      skills_catalogue: skillsCatalogue,
    }),
  }, 45000);
}

async function analyzeResumeText(text, fileName, skillsCatalogue, targetJobSkills = null) {
  return mlFetch('/analyze-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      file_name: fileName,
      skills_catalogue: skillsCatalogue,
      target_job_skills: targetJobSkills,
    }),
  }, 30000);
}

async function matchResumeJobs(payload) {
  return mlFetch('/match', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, 30000);
}

async function analyzeSkillGaps(payload) {
  return mlFetch('/skill-gaps', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, 20000);
}

async function mlFetchBuffer(endpoint, payload, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${ML_SERVICE_URL}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const err = new Error(errData.error || `PDF export error (${res.status})`);
      err.status = res.status;
      throw err;
    }
    const arrBuf = await res.arrayBuffer();
    return Buffer.from(arrBuf);
  } finally {
    clearTimeout(timer);
  }
}

async function exportReportPdf(payload) {
  return mlFetchBuffer('/export-report-pdf', payload, 45000);
}

async function exportEditedResumePdf(payload) {
  return mlFetchBuffer('/export-resume-pdf', payload, 45000);
}

module.exports = {
  getMlHealth,
  getModelInfo,
  trainModels,
  parseResumeFile,
  analyzeResumeText,
  matchResumeJobs,
  analyzeSkillGaps,
  exportReportPdf,
  exportEditedResumePdf,
};
