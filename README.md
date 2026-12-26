# TalentFit AI — Local AI-Powered Resume-to-Job Recommendation System

A complete, **100% local** full-stack web application built with **React (Vite + Tailwind CSS)**, **Node.js (Express)**, **Python 3.11 (Flask + Scikit-learn + PyMuPDF + python-docx)**, and a local **SQLite database** (`data/resume_jobs.db`) preserving all seven core tables from the project documentation.

> **Synthetic Demo Data Notice:** Pre-seeded users (`@example.com`) and jobs (`*Demo` companies) are synthetic test data for local development, matching verification, and academic viva demonstrations. Estimated ATS readiness scores are transparent local indicators—not official scores from commercial ATS providers.

---

## Architecture

```
React + Vite Frontend (http://localhost:5173)
          │  /api/* proxy
          ▼
Node.js Express API Gateway (http://127.0.0.1:5000)
   ├── Local SQLite Database (data/resume_jobs.db) — 7 core tables + supporting tables
   ├── Private Local File Storage (uploads/) — validated by extension, MIME & magic bytes
   └── JWT Auth, bcrypt, Rate Limiting, Helmet, Role Guards, Audit Logs
          │  http://127.0.0.1:5001
          ▼
Python 3.11 Flask AI/ML Service (ml-service/)
   ├── PyMuPDF & python-docx Resume Parsing + Section Extraction
   ├── Canonical Skill Normalization (151 skills across 21 domains + alias dictionary)
   ├── Hybrid ATS Readiness Score (7-component rubric 70% + trained ML VotingRegressor 30%)
   ├── Domain Classifier (TF-IDF + Balanced LogisticRegression)
   └── Weighted Matching Engine + Mandatory Eligibility Gate + TF-IDF Cosine Similarity
```

---

## Database Tables (`data/resume_jobs.db`)

All **7 core documented tables** are preserved:
1. `users`
2. `resumes`
3. `skills` (151 canonical skills across 21 domains)
4. `resume_skills` (composite PK `resume_id, skill_id`)
5. `jobs` (32 synthetic `*Demo` jobs; 31 active + 1 inactive archive test)
6. `job_skills` (208 weighted required/preferred mappings)
7. `job_recommendations` (`UNIQUE(resume_id, job_id)`)

Supporting tables: `profiles`, `education`, `experience`, `projects`, `certifications`, `saved_jobs`, `job_applications`, `notifications`, `learning_progress`, `audit_logs`, `password_resets`, `contact_messages`.

PostgreSQL-compatible reference scripts are also kept under `sql/`.

---

## Demo Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| **Candidate (Demo)** | `dayanand@example.com` | `Demo@123` |
| **Admin (Demo)** | `admin@example.com` | `Admin@123` |

*(Additional seeded demo users: `rahul@example.com`, `aman@example.com` with password `Demo@123`)*

---

## Quick Start (Windows PowerShell)

### Option A — Launch all 3 services at once
```powershell
.\start-all.ps1
```

### Option B — Start each service manually
1. **Python ML Service**
```powershell
cd ml-service
py -3.11 train_model.py   # Train local models (creates ml-service/models/*.joblib)
py -3.11 app.py           # Runs on http://127.0.0.1:5001
```

2. **Node.js API Server**
```powershell
cd server
npm install
node src/seed.js          # Initializes & seeds data/resume_jobs.db (idempotent)
node src/index.js         # Runs on http://127.0.0.1:5000
```

3. **React Frontend**
```powershell
cd frontend
npm install
npm run dev               # Runs on http://localhost:5173
```

---

## Running Tests

```powershell
cd ml-service
py -3.11 -m pytest tests/ -v
```
