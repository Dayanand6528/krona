"""
Local ML Model Training Pipeline
Trains three real Scikit-learn models directly on the local SQLite database
(`data/resume_jobs.db`) and saves artifacts + honest evaluation metrics under `ml-service/models/`:

1. `ats_model.joblib`        - VotingRegressor (GradientBoosting + RandomForest + Ridge)
                               predicting estimated ATS readiness from 25 resume features.
2. `domain_model.joblib`     - TF-IDF (1-2 ngrams) + LogisticRegression predicting job category.
3. `similarity_model.joblib` - TF-IDF vectorizer fitted on active jobs for cosine similarity.
4. `model_metrics.json`      - Real held-out train/test split metrics (R², MAE, RMSE, Accuracy, F1).
"""
from __future__ import annotations

import json
import os
import random
import sqlite3
from datetime import datetime, timezone
from typing import Any, Dict, List, Tuple

import joblib
import numpy as np
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor, VotingRegressor
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import cross_val_score, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from ats_calculator import ACTION_VERBS, FEATURE_NAMES, extract_feature_vector, reload_models
from matching_engine import reload_similarity_model
from resume_parser import parse_resume_text
from skill_extractor import extract_skills_from_text

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DB_PATH = os.environ.get("SQLITE_DB_PATH", os.path.join(ROOT_DIR, "data", "resume_jobs.db"))
MODEL_DIR = os.path.join(os.path.dirname(__file__), "models")

SEED_NAMES = [
    "Aarav Patel", "Priya Nair", "Rohan Verma", "Sneha Iyer", "Kabir Sharma",
    "Ananya Reddy", "Vikram Joshi", "Meera Kulkarni", "Arjun Mehta", "Divya Gupta",
    "Siddharth Rao", "Neha Deshmukh", "Karan Malhotra", "Ishita Banerjee", "Rahul Tiwari",
]
SEED_SCHOOLS = [
    "Indian Institute of Technology Delhi",
    "National Institute of Technology Surathkal",
    "BITS Pilani",
    "Pune Institute of Computer Technology",
    "Delhi Technological University",
    "Vellore Institute of Technology",
    "Anna University Chennai",
    "University of Mumbai",
]
SEED_COMPANIES = [
    "Apex Systems", "NexaLabs", "BluePeak Analytics", "Vertex Cloud", "CoreData Tech",
    "Stratos Digital", "Meridian Solutions", "QuantumByte", "Catalyst Works", "Orion Global",
]
ACTION_LIST = sorted(ACTION_VERBS)


def _load_db_data(db_path: str) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Load canonical skills and active jobs + mapped skills from local SQLite database."""
    if not os.path.exists(db_path):
        raise FileNotFoundError(
            f"Local SQLite database not found at {db_path}. Start the Node.js server once to initialize and seed it."
        )
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        skills = [dict(r) for r in conn.execute("SELECT skill_id, skill_name, category FROM skills ORDER BY skill_id").fetchall()]
        jobs_raw = [dict(r) for r in conn.execute("SELECT job_id, title, company, description, category FROM jobs WHERE is_active = 1").fetchall()]
        job_skills_rows = conn.execute(
            """
            SELECT js.job_id, s.skill_id, s.skill_name, s.category, js.is_required, js.weight
            FROM job_skills js
            JOIN skills s ON s.skill_id = js.skill_id
            """
        ).fetchall()
        by_job: Dict[int, List[Dict[str, Any]]] = {}
        for r in job_skills_rows:
            by_job.setdefault(int(r["job_id"]), []).append(dict(r))
        for j in jobs_raw:
            j["skills"] = by_job.get(int(j["job_id"]), [])
        return skills, jobs_raw
    finally:
        conn.close()


def _generate_training_resume(
    rng: random.Random,
    job: Dict[str, Any],
    all_skills: List[Dict[str, Any]],
    tier: str,
) -> Tuple[str, float]:
    """
    Generate a realistic synthetic resume tailored to a job domain at a specific quality tier:
    'poor' (22-44), 'average' (46-68), 'strong' (70-84), 'excellent' (85-96).
    Returns (resume_text, target_ats_quality_score).
    """
    name = rng.choice(SEED_NAMES)
    email = f"{name.lower().replace(' ', '.')}{rng.randint(1, 99)}@example.com"
    phone = f"+91 {rng.randint(70000, 99999)} {rng.randint(10000, 99999)}"
    school = rng.choice(SEED_SCHOOLS)
    company = rng.choice(SEED_COMPANIES)
    domain_skills = [s["skill_name"] for s in job.get("skills", [])]
    extra_pool = [s["skill_name"] for s in all_skills if s.get("category") != "Soft Skills"]
    if not domain_skills:
        domain_skills = rng.sample(extra_pool, min(5, len(extra_pool)))

    lines: List[str] = []

    if tier == "poor":
        lines.append(name)
        if rng.random() < 0.5:
            lines.append(email)
        lines.append("Hardworking go-getter team player motivated individual looking for any job.")
        chosen = rng.sample(domain_skills, min(rng.randint(1, 2), len(domain_skills)))
        lines.append("Skills: " + ", ".join(chosen))
        if rng.random() < 0.5:
            lines.append("Education")
            lines.append("Bachelor degree")
        base_score = rng.uniform(22, 43)

    elif tier == "average":
        lines.append(name)
        lines.append(f"{email} | {phone}")
        lines.append("")
        lines.append("Summary")
        lines.append(f"Motivated candidate applying for {job['title']} role. Fast learner and detail oriented.")
        lines.append("")
        chosen = rng.sample(domain_skills, min(rng.randint(3, 5), len(domain_skills)))
        noise = rng.sample(extra_pool, min(2, len(extra_pool)))
        lines.append("Skills")
        lines.append(", ".join(list(dict.fromkeys(chosen + noise))))
        lines.append("")
        lines.append("Experience")
        lines.append(f"Junior Associate, {company} (2023 - 2024)")
        lines.append(f"- Worked on {chosen[0]} tasks for internal team.")
        lines.append(f"- Assisted with {job.get('category', 'business')} operations and documentation.")
        lines.append("")
        lines.append("Education")
        lines.append(f"B.Tech in Computer Science, {school} (2023)")
        if rng.random() < 0.5:
            lines.append("")
            lines.append("Projects")
            lines.append(f"Academic {job['title']} Demo")
            lines.append(f"- Built a small project using {chosen[0]}.")
        base_score = rng.uniform(47, 67)

    elif tier == "strong":
        lines.append(name)
        lines.append(f"{email} | {phone} | linkedin.com/in/{name.lower().replace(' ', '')}")
        lines.append("")
        lines.append("Professional Summary")
        yrs = rng.choice([2, 3, 4])
        chosen = list(dict.fromkeys(domain_skills + rng.sample(extra_pool, min(4, len(extra_pool)))))[:11]
        lines.append(
            f"Results-driven {job['title']} with {yrs}+ years of experience applying {', '.join(chosen[:4])} "
            f"across production {job.get('category', 'enterprise')} environments."
        )
        lines.append("")
        lines.append("Technical Skills")
        lines.append(", ".join(chosen))
        lines.append("")
        lines.append("Work Experience")
        lines.append(f"{job['title']}, {company} (Jan 2022 - Present)")
        v1, v2, v3 = rng.sample(ACTION_LIST, 3)
        lines.append(f"- {v1.title()} core workflows using {chosen[0]} and {chosen[min(1, len(chosen)-1)]}, improving throughput by {rng.randint(18, 42)}%.")
        lines.append(f"- {v2.title()} automated reporting and validation pipelines serving {rng.randint(1200, 8000)} users.")
        lines.append(f"- {v3.title()} cross-functional deliverables reducing manual turnaround time by {rng.randint(4, 10)} hours per week.")
        lines.append("")
        lines.append("Projects")
        lines.append(f"{job.get('category', 'Analytics')} Platform")
        lines.append(f"- Engineered end-to-end solution utilizing {', '.join(chosen[:3])} achieving {rng.randint(90, 99)}% accuracy.")
        lines.append(f"Workflow Automation Toolkit")
        lines.append(f"- Developed modular components deployed with {chosen[-1]}.")
        lines.append("")
        lines.append("Education")
        lines.append(f"B.Tech, {school} (2021) | CGPA: {rng.uniform(7.5, 9.2):.2f}/10")
        if rng.random() < 0.7:
            lines.append("")
            lines.append("Certifications")
            lines.append(f"Certified {job.get('category', 'Professional')} Specialist (2023)")
        base_score = rng.uniform(71, 84)

    else:  # excellent
        lines.append(name)
        lines.append(
            f"{email} | {phone} | linkedin.com/in/{name.lower().replace(' ', '')} | "
            f"github.com/{name.lower().replace(' ', '')} | Pune, India"
        )
        lines.append("")
        lines.append("Professional Summary")
        yrs = rng.choice([4, 5, 6, 7])
        chosen = list(dict.fromkeys(domain_skills + rng.sample(extra_pool, min(6, len(extra_pool))) + ["Communication", "Leadership", "Problem Solving"]))[:16]
        lines.append(
            f"Senior {job['title']} with {yrs}+ years of experience leading high-impact {job.get('category', 'technology')} initiatives. "
            f"Deep expertise in {', '.join(chosen[:6])} with proven track record delivering measurable business outcomes."
        )
        lines.append("")
        lines.append("Technical Skills")
        lines.append(", ".join(chosen))
        lines.append("")
        lines.append("Work Experience")
        lines.append(f"Senior {job['title']}, {company} (Mar 2021 - Present)")
        verbs = rng.sample(ACTION_LIST, 6)
        lines.append(f"- {verbs[0].title()} scalable architecture with {chosen[0]} and {chosen[min(1, len(chosen)-1)]}, boosting performance by {rng.randint(32, 65)}% for {rng.randint(15000, 90000)} users.")
        lines.append(f"- {verbs[1].title()} end-to-end automation cutting operational costs by ${rng.randint(40, 220)}K annually and saving {rng.randint(12, 25)} hours/week.")
        lines.append(f"- {verbs[2].title()} KPI dashboards and QA checks reducing defect rates by {rng.randint(25, 55)}% across 6 releases.")
        lines.append(f"{job['title']}, {rng.choice(SEED_COMPANIES)} (Jun 2019 - Feb 2021)")
        lines.append(f"- {verbs[3].title()} modular systems integrating {', '.join(chosen[2:5])} achieving 99.9% uptime and {rng.randint(20, 45)}% faster deployment cycles.")
        lines.append(f"- {verbs[4].title()} 4 junior team members while improving sprint delivery predictability by {rng.randint(18, 35)}%.")
        lines.append("")
        lines.append("Projects")
        lines.append(f"Enterprise {job.get('category', 'AI')} Intelligence Suite")
        lines.append(f"- {verbs[5].title()} production platform processing {rng.randint(50000, 250000)} records/day using {', '.join(chosen[:4])}.")
        lines.append(f"Real-Time Quality & Forecasting Engine")
        lines.append(f"- Improved forecast accuracy by {rng.randint(15, 34)}% with reproducible evaluation pipelines.")
        lines.append(f"Open Source {job.get('category', 'Developer')} Toolkit")
        lines.append(f"- Published reusable templates adopted by 120+ contributors with automated testing.")
        lines.append("")
        lines.append("Education")
        lines.append(f"M.Tech / Master of Science in Engineering, {school} (2019) | CGPA: {rng.uniform(8.4, 9.7):.2f}/10")
        lines.append("")
        lines.append("Certifications")
        lines.append(f"AWS / Industry Certified {job.get('category', 'Domain')} Architect (2023)")
        lines.append(f"Professional {chosen[0]} & Analytics Credential (2022)")
        base_score = rng.uniform(86, 96)

    # Small realistic noise
    return "\n".join(lines), round(max(15.0, min(98.0, base_score)), 2)


def train_all_models(db_path: str = DB_PATH, seed: int = 42) -> Dict[str, Any]:
    """Train ATS ensemble regressor, domain classifier, and job similarity vectorizer."""
    os.makedirs(MODEL_DIR, exist_ok=True)
    rng = random.Random(seed)
    skills, jobs = _load_db_data(db_path)

    if not jobs or not skills:
        raise ValueError("Cannot train models: local database has no seeded skills or active jobs.")

    # 1. Build stratified training corpus across all active jobs & 4 quality tiers
    X_features: List[np.ndarray] = []
    y_ats: List[float] = []
    texts: List[str] = []
    y_domain: List[str] = []

    tiers = ["poor", "average", "strong", "excellent"]
    samples_per_job_per_tier = 2  # e.g., 42 jobs * 4 * 2 = 336+ diverse resumes

    for job in jobs:
        cat = str(job.get("category") or "General")
        for tier in tiers:
            for _ in range(samples_per_job_per_tier):
                res_text, target_score = _generate_training_resume(rng, job, skills, tier)
                parsed = parse_resume_text(res_text, filename=f"synth_{tier}.txt")
                ext_skills = extract_skills_from_text(res_text, skills)
                vec, _ = extract_feature_vector(parsed, ext_skills)
                X_features.append(vec)
                y_ats.append(target_score)
                texts.append(res_text)
                y_domain.append(cat)

    X_arr = np.vstack(X_features)
    y_ats_arr = np.array(y_ats, dtype=float)

    # 2. Train ATS Quality Ensemble Regressor (held-out 80/20 evaluation + 5-fold CV)
    X_tr, X_te, y_tr, y_te = train_test_split(X_arr, y_ats_arr, test_size=0.20, random_state=seed)
    ats_ensemble = VotingRegressor(
        estimators=[
            ("gbr", GradientBoostingRegressor(n_estimators=140, max_depth=4, learning_rate=0.06, random_state=seed)),
            ("rf", RandomForestRegressor(n_estimators=120, max_depth=8, random_state=seed, n_jobs=-1)),
            ("ridge", make_pipeline(StandardScaler(), Ridge(alpha=2.0))),
        ],
        weights=[0.45, 0.35, 0.20],
    )
    ats_ensemble.fit(X_tr, y_tr)
    y_pred = ats_ensemble.predict(X_te)
    ats_r2 = float(r2_score(y_te, y_pred))
    ats_mae = float(mean_absolute_error(y_te, y_pred))
    ats_rmse = float(np.sqrt(mean_squared_error(y_te, y_pred)))
    cv_r2 = float(np.mean(cross_val_score(ats_ensemble, X_arr, y_ats_arr, cv=5, scoring="r2")))

    # Fit final model on full local corpus
    ats_ensemble.fit(X_arr, y_ats_arr)
    joblib.dump(ats_ensemble, os.path.join(MODEL_DIR, "ats_model.joblib"))

    # 3. Train Job Domain Classifier (TF-IDF + LogisticRegression)
    # Include job descriptions themselves as extra clean category anchors
    for job in jobs:
        job_doc = f"{job['title']} {job.get('description', '')} " + " ".join(
            s["skill_name"] for s in job.get("skills", [])
        )
        texts.append(job_doc)
        y_domain.append(str(job.get("category") or "General"))

    # Ensure every class has >= 2 samples for stratified split
    from collections import Counter
    counts = Counter(y_domain)
    valid_idx = [i for i, lbl in enumerate(y_domain) if counts[lbl] >= 2]
    dom_texts = [texts[i] for i in valid_idx]
    dom_labels = [y_domain[i] for i in valid_idx]

    t_tr, t_te, l_tr, l_te = train_test_split(
        dom_texts, dom_labels, test_size=0.20, random_state=seed, stratify=dom_labels
    )
    dom_vec = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), sublinear_tf=True, max_features=6000)
    X_dom_tr = dom_vec.fit_transform(t_tr)
    X_dom_te = dom_vec.transform(t_te)
    dom_clf = LogisticRegression(max_iter=1000, C=3.0, class_weight="balanced", random_state=seed)
    dom_clf.fit(X_dom_tr, l_tr)
    l_pred = dom_clf.predict(X_dom_te)
    dom_acc = float(accuracy_score(l_te, l_pred))
    dom_f1 = float(f1_score(l_te, l_pred, average="macro"))

    # Refit on all domain texts
    X_dom_all = dom_vec.fit_transform(dom_texts)
    dom_clf.fit(X_dom_all, dom_labels)
    joblib.dump(
        {"vectorizer": dom_vec, "classifier": dom_clf},
        os.path.join(MODEL_DIR, "domain_model.joblib"),
    )

    # 4. Fit TF-IDF Similarity Vectorizer over active jobs + resume corpus
    sim_corpus = [
        f"{j['title']} {j.get('category', '')} {j.get('description', '')} "
        + " ".join(s["skill_name"] for s in j.get("skills", []))
        for j in jobs
    ] + dom_texts[:80]
    sim_vec = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), sublinear_tf=True, max_features=5000)
    sim_vec.fit(sim_corpus)
    joblib.dump(sim_vec, os.path.join(MODEL_DIR, "similarity_model.joblib"))

    # Save honest metrics
    metrics = {
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "database_path": db_path,
        "skills_count": len(skills),
        "active_jobs_count": len(jobs),
        "training_samples": len(X_features),
        "feature_count": len(FEATURE_NAMES),
        "domain_classes": sorted(set(dom_labels)),
        "ats_regressor": {
            "algorithm": "VotingRegressor (GradientBoosting + RandomForest + Ridge)",
            "r2_holdout": round(ats_r2, 4),
            "r2_cv5": round(cv_r2, 4),
            "mae_points": round(ats_mae, 2),
            "rmse_points": round(ats_rmse, 2),
        },
        "domain_classifier": {
            "algorithm": "TF-IDF (1-2 ngrams) + Balanced LogisticRegression",
            "accuracy_holdout": round(dom_acc, 4),
            "macro_f1_holdout": round(dom_f1, 4),
        },
        "similarity_vectorizer": {
            "algorithm": "TF-IDF Cosine Similarity",
            "vocabulary_size": len(sim_vec.vocabulary_),
        },
        "corpus_note": (
            "Models are trained locally on your system's SQLite skills/jobs catalogue paired with "
            "stratified synthetic multi-domain resume samples across 4 quality tiers."
        ),
    }
    with open(os.path.join(MODEL_DIR, "model_metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    reload_models()
    reload_similarity_model()
    return metrics


if __name__ == "__main__":
    result = train_all_models()
    print(json.dumps(result, indent=2))
