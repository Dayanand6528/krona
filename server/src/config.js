const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const ROOT_DIR = path.resolve(__dirname, '../..');

module.exports = {
  PORT: Number(process.env.PORT || 5000),
  JWT_SECRET: process.env.JWT_SECRET || crypto.createHash('sha256').update(ROOT_DIR + '-local-jwt-secret').digest('hex'),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  ML_SERVICE_URL: (process.env.ML_SERVICE_URL || 'http://127.0.0.1:5001').replace(/\/$/, ''),
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  ROOT_DIR,
  DB_PATH: process.env.SQLITE_DB_PATH
    ? path.resolve(path.dirname(__dirname), process.env.SQLITE_DB_PATH)
    : path.join(ROOT_DIR, 'data', 'resume_jobs.db'),
  UPLOADS_DIR: process.env.UPLOADS_DIR
    ? path.resolve(path.dirname(__dirname), process.env.UPLOADS_DIR)
    : path.join(ROOT_DIR, 'uploads'),
  MAX_UPLOAD_BYTES: Number(process.env.MAX_UPLOAD_MB || 10) * 1024 * 1024,
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: Number(process.env.SMTP_PORT || 587),
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  SMTP_FROM: process.env.SMTP_FROM || '',
  OTP_SECRET: process.env.OTP_SECRET || crypto.createHash('sha256').update(ROOT_DIR + '-local-otp-secret').digest('hex'),
};
