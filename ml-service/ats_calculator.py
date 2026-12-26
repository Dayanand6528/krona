"""
ATS Readiness Calculator & Feature Extractor
Combines:
1. An explainable 7-component weighted rubric (weights strictly sum to 100).
2. A locally trained Scikit-learn ML ensemble regressor (GradientBoosting + RandomForest + Ridge).
3. Structured Editing Advice explaining WHAT to edit, WHY to edit it, and a concrete EXAMPLE.
"""
from __future__ import annotations

import os
import re
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np

MODEL_DIR = os.path.join(os.path.dirname(__file__), "models")
ATS_MODEL_PATH = os.path.join(MODEL_DIR, "ats_model.joblib")
DOMAIN_MODEL_PATH = os.path.join(MODEL_DIR, "domain_model.joblib")

ACTION_VERBS = {
    "achieved", "architected", "automated", "built", "collaborated", "created", "decreased",
    "delivered", "deployed", "designed", "developed", "engineered", "enhanced", "established",
    "executed", "generated", "implemented", "improved", "increased", "initiated", "integrated",
    "launched", "led", "managed", "mentored", "migrated", "modeled", "optimized", "orchestrated",
    "pioneered", "reduced", "refactored", "researched", "resolved", "scaled", "shipped",
    "simplified", "spearheaded", "standardized", "streamlined", "trained", "transformed",
    "validated", "verified", "analyzed", "audited", "coordinated", "forecasted", "negotiated",
}

BUZZWORD_CLICHES = {
    "hardworking", "go-getter", "synergy", "rockstar", "ninja", "guru", "think outside the box",
    "team player", "self-starter", "detail oriented", "motivated individual", "fast learner",
}

FEATURE_NAMES = [
    "word_count_norm", "word_count_optimal", "section_count", "has_summary",
    "has_skills_sec", "has_experience_sec", "has_education_sec", "has_projects_sec",
    "has_certs_sec", "has_email", "has_phone", "has_linkedin", "has_github_or_portfolio",
    "skill_count_norm", "hard_skill_ratio", "action_verb_count_norm", "metric_count_norm",
    "bullet_ratio", "years_exp_norm", "highest_edu_tier_norm", "project_count_norm",
    "cert_count_norm", "avg_sentence_len_score", "lexical_diversity", "cliche_penalty",
]

_CACHED_ATS_MODEL = None
_CACHED_DOMAIN_MODEL = None


def reload_models() -> None:
    global _CACHED_ATS_MODEL, _CACHED_DOMAIN_MODEL
    _CACHED_ATS_MODEL = None
    _CACHED_DOMAIN_MODEL = None


def _get_ats_model():
    global _CACHED_ATS_MODEL
    if _CACHED_ATS_MODEL is None and os.path.exists(ATS_MODEL_PATH):
        try:
            _CACHED_ATS_MODEL = joblib.load(ATS_MODEL_PATH)
        except Exception:
            _CACHED_ATS_MODEL = None
    return _CACHED_ATS_MODEL


def _get_domain_model():
    global _CACHED_DOMAIN_MODEL
    if _CACHED_DOMAIN_MODEL is None and os.path.exists(DOMAIN_MODEL_PATH):
        try:
            _CACHED_DOMAIN_MODEL = joblib.load(DOMAIN_MODEL_PATH)
        except Exception:
            _CACHED_DOMAIN_MODEL = None
    return _CACHED_DOMAIN_MODEL


def count_quantified_metrics(text: str) -> int:
    patterns = [
        r"\b\d+(?:\.\d+)?\s*%",
        r"[$€£₹]\s*\d+(?:[.,]\d+)?\s*[kKmMbB]?",
        r"\b\d+(?:\.\d+)?x\b",
        r"\b\d{1,3}(?:,\d{3})+\b",
        r"\b\d+\+?\s*(?:users|customers|clients|requests|ms|seconds|hours|days|projects|models|endpoints|pipelines|tickets|leads|students|records)\b",
    ]
    return sum(len(re.findall(pat, text, re.IGNORECASE)) for pat in patterns)


def extract_feature_vector(parsed: Dict[str, Any], extracted_skills: List[Dict[str, Any]]) -> Tuple[np.ndarray, Dict[str, float]]:
    text = parsed.get("extracted_text", "") or ""
    low_text = text.lower()
    words = re.findall(r"[A-Za-z0-9+#.\-]+", text)
    word_count = len(words)

    sections = set(parsed.get("sections_found", []))
    contact = parsed.get("contact", {}) or {}

    has_summary = 1.0 if "summary" in sections else 0.0
    has_skills_sec = 1.0 if "skills" in sections else 0.0
    has_exp_sec = 1.0 if ("experience" in sections or "internships" in sections) else 0.0
    has_edu_sec = 1.0 if "education" in sections else 0.0
    has_proj_sec = 1.0 if "projects" in sections else 0.0
    has_cert_sec = 1.0 if "certifications" in sections else 0.0

    has_email = 1.0 if contact.get("email") else 0.0
    has_phone = 1.0 if contact.get("phone") else 0.0
    has_linkedin = 1.0 if contact.get("linkedin_url") else 0.0
    has_github_or_port = 1.0 if (contact.get("github_url") or contact.get("portfolio_url")) else 0.0

    skill_count = len(extracted_skills)
    soft_count = sum(1 for s in extracted_skills if str(s.get("category", "")).lower() == "soft skills")
    hard_ratio = (skill_count - soft_count) / max(skill_count, 1)

    alpha_words = [w.lower() for w in re.findall(r"\b[A-Za-z]{3,}\b", text)]
    action_hits = sum(1 for w in alpha_words if w in ACTION_VERBS)
    unique_action_verbs = len({w for w in alpha_words if w in ACTION_VERBS})
    metric_hits = count_quantified_metrics(text)

    non_empty_lines = [ln for ln in text.split("\n") if ln.strip()]
    bullet_count = int(parsed.get("bullet_count", 0))
    bullet_ratio = min(bullet_count / max(len(non_empty_lines), 1), 1.0)

    if 280 <= word_count <= 950:
        wc_opt = 1.0
    elif word_count < 280:
        wc_opt = max(0.0, word_count / 280.0)
    else:
        wc_opt = max(0.25, 1.0 - (word_count - 950) / 1400.0)

    sentences = [s.strip() for s in re.split(r"[.!?\n]+", text) if len(s.split()) >= 3]
    avg_sent_len = np.mean([len(s.split()) for s in sentences]) if sentences else 0.0
    avg_sent_score = 1.0 if 8 <= avg_sent_len <= 26 else max(0.2, 1.0 - abs(avg_sent_len - 16) / 30.0)

    lexical_div = len(set(alpha_words)) / max(len(alpha_words), 1)
    lexical_div_norm = min(lexical_div / 0.65, 1.0)

    cliche_hits = sum(1 for c in BUZZWORD_CLICHES if c in low_text)
    cliche_penalty = min(cliche_hits / 4.0, 1.0)

    years = float(parsed.get("estimated_years_experience", 0.0))
    edu_tier = float(parsed.get("highest_education_tier", 0))
    proj_count = len(parsed.get("projects", []))
    cert_count = len(parsed.get("certifications", []))

    feats = {
        "word_count_norm": min(word_count / 800.0, 1.0),
        "word_count_optimal": round(wc_opt, 4),
        "section_count": min(len(sections) / 7.0, 1.0),
        "has_summary": has_summary,
        "has_skills_sec": has_skills_sec,
        "has_experience_sec": has_exp_sec,
        "has_education_sec": has_edu_sec,
        "has_projects_sec": has_proj_sec,
        "has_certs_sec": has_cert_sec,
        "has_email": has_email,
        "has_phone": has_phone,
        "has_linkedin": has_linkedin,
        "has_github_or_portfolio": has_github_or_port,
        "skill_count_norm": min(skill_count / 16.0, 1.0),
        "hard_skill_ratio": round(hard_ratio, 4),
        "action_verb_count_norm": min((unique_action_verbs * 0.7 + action_hits * 0.3) / 14.0, 1.0),
        "metric_count_norm": min(metric_hits / 7.0, 1.0),
        "bullet_ratio": round(min(bullet_ratio / 0.45, 1.0), 4),
        "years_exp_norm": min(years / 6.0, 1.0),
        "highest_edu_tier_norm": min(edu_tier / 4.0, 1.0),
        "project_count_norm": min(proj_count / 3.0, 1.0),
        "cert_count_norm": min(cert_count / 3.0, 1.0),
        "avg_sentence_len_score": round(float(avg_sent_score), 4),
        "lexical_diversity": round(float(lexical_div_norm), 4),
        "cliche_penalty": round(cliche_penalty, 4),
    }
    return np.array([feats[name] for name in FEATURE_NAMES], dtype=float), feats


def predict_domain(text: str) -> Dict[str, Any]:
    bundle = _get_domain_model()
    if not bundle or not text.strip():
        return {"predicted_domain": "General", "confidence": 0.0, "top_domains": []}
    vectorizer, clf = bundle["vectorizer"], bundle["classifier"]
    probs = clf.predict_proba(vectorizer.transform([text]))[0]
    ranked = sorted(zip(list(clf.classes_), probs), key=lambda x: -x[1])
    return {
        "predicted_domain": ranked[0][0],
        "confidence": round(float(ranked[0][1]) * 100, 1),
        "top_domains": [{"domain": d, "probability": round(float(p) * 100, 1)} for d, p in ranked[:4]],
    }


def _advice(category: str, priority: str, what_to_edit: str, why_to_edit: str, example: str) -> Dict[str, str]:
    return {
        "category": category,
        "priority": priority,
        "what_to_edit": what_to_edit,
        "why_to_edit": why_to_edit,
        "example": example,
        "tip": what_to_edit,  # backward-compatible field
    }


def calculate_ats_score(
    parsed: Dict[str, Any],
    extracted_skills: List[Dict[str, Any]],
    target_job_skills: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    vec, f = extract_feature_vector(parsed, extracted_skills)
    text = parsed.get("extracted_text", "") or ""
    word_count = int(parsed.get("word_count", 0))
    sections = set(parsed.get("sections_found", []))
    contact = parsed.get("contact", {}) or {}
    metric_hits = count_quantified_metrics(text)
    alpha_words = [w.lower() for w in re.findall(r"\b[A-Za-z]{3,}\b", text)]
    unique_verbs = sorted({w for w in alpha_words if w in ACTION_VERBS})
    hard_skills = [s for s in extracted_skills if str(s.get("category", "")).lower() != "soft skills"]
    soft_skills = [s for s in extracted_skills if str(s.get("category", "")).lower() == "soft skills"]

    suggestions: List[Dict[str, str]] = []

    # 1. Skills Relevance (28 pts)
    if target_job_skills:
        cand_ids = {int(s["skill_id"]) for s in extracted_skills}
        total_w = sum(float(j.get("weight", 1)) for j in target_job_skills) or 1.0
        matched_w = sum(float(j.get("weight", 1)) for j in target_job_skills if int(j["skill_id"]) in cand_ids)
        skills_pts = 28.0 * (0.30 * f["skill_count_norm"] + 0.70 * (matched_w / total_w))
        skills_note = f"Matched {round(matched_w / total_w * 100)}% of target skills ({len(hard_skills)} technical skills found)."
    else:
        breadth_score = min(len({s.get("category") for s in hard_skills}) / 3.0, 1.0)
        skills_pts = 28.0 * (0.62 * f["skill_count_norm"] + 0.23 * f["hard_skill_ratio"] + 0.15 * breadth_score)
        skills_note = f"Found {len(extracted_skills)} skills ({len(hard_skills)} technical/domain, {len(soft_skills)} soft)."

    if len(hard_skills) < 8:
        suggestions.append(_advice(
            "Skills",
            "High" if len(hard_skills) < 5 else "Medium",
            "Group 8–14 job-relevant skills under a clear 'Core Skills' section using full standard names.",
            "Skills carry the highest share of your readiness score (28 pts) and directly power job matching. Recruiters scan this section within the first 6 seconds.",
            "Languages: Python, JavaScript, SQL | Frameworks: React, Flask, Node.js | Tools: Git, Docker",
        ))
    if len(soft_skills) == 0:
        suggestions.append(_advice(
            "Skills",
            "Low",
            "Include 2–3 relevant interpersonal skills alongside your technical list.",
            "Employers screen for teamwork and communication in addition to technical depth, especially for collaborative or client-facing roles.",
            "Collaboration: Communication, Problem Solving, Teamwork",
        ))

    # 2. Experience & Impact (18 pts)
    exp_presence = 0.35 if f["has_experience_sec"] else (0.18 if len(parsed.get("internships", [])) > 0 else 0.0)
    years_component = 0.25 * min(float(parsed.get("estimated_years_experience", 0)) / 3.0, 1.0)
    if float(parsed.get("estimated_years_experience", 0)) == 0 and (parsed.get("internships") or parsed.get("projects")):
        years_component = 0.12
    impact_component = 0.40 * f["metric_count_norm"]
    exp_pts = 18.0 * min(1.0, exp_presence + years_component + impact_component)
    exp_note = f"~{parsed.get('estimated_years_experience', 0)} yrs experience; {metric_hits} measurable results found."

    if not f["has_experience_sec"]:
        suggestions.append(_advice(
            "Experience",
            "High",
            "Add a dedicated 'Experience' or 'Internships' section with role title, company, dates, and 2–4 bullet points per role.",
            "Without clear dates and role headings, resume readers cannot estimate your experience level, which may mark you ineligible for matching jobs.",
            "Software Intern — Apex Systems (Jun 2024 – Aug 2024) • Built REST endpoints reducing latency by 25%.",
        ))
    if metric_hits < 3:
        suggestions.append(_advice(
            "Experience",
            "High",
            "Add concrete numbers (percentages, time saved, users served, revenue, or records processed) to at least 3 bullet points.",
            "Quantified bullets prove real impact instead of just listing duties, making recruiters much more likely to shortlist your resume.",
            "Before: 'Worked on backend API.' → After: 'Built Flask API handling 12,000 daily requests, cutting latency by 34%.'",
        ))

    # 3. Resume Structure (15 pts)
    core_sec_score = (
        0.22 * f["has_summary"] + 0.24 * f["has_skills_sec"] + 0.22 * f["has_experience_sec"]
        + 0.18 * f["has_education_sec"] + 0.14 * f["has_projects_sec"]
    )
    struct_pts = 15.0 * (0.50 * core_sec_score + 0.25 * f["word_count_optimal"] + 0.25 * f["bullet_ratio"])
    if parsed.get("doc_meta", {}).get("is_scanned_suspect"):
        struct_pts *= 0.5
    struct_note = f"{len(sections)} standard sections recognized, {word_count} words, {parsed.get('bullet_count', 0)} bullet points."

    missing_core = [s for s in ["summary", "skills", "experience", "education", "projects"] if s not in sections]
    if missing_core:
        names = ", ".join(s.title() for s in missing_core[:3])
        suggestions.append(_advice(
            "Structure",
            "Medium",
            f"Add clear single-line headings for: {names}.",
            "Standard section names help automated parsers place your information in the right slot instead of mixing it together or skipping it.",
            "Use plain headings like: PROFESSIONAL SUMMARY, CORE SKILLS, EXPERIENCE, PROJECTS, EDUCATION",
        ))
    if word_count < 250:
        suggestions.append(_advice(
            "Structure",
            "High",
            f"Expand your resume from {word_count} words to roughly 380–750 words with specific project or work details.",
            "Very short resumes lack enough context for recruiters and search tools to verify your skills and achievements.",
            "Add 2–3 concise bullets under each role and project describing tools used and results achieved.",
        ))
    elif word_count > 1100:
        suggestions.append(_advice(
            "Structure",
            "Medium",
            f"Trim your resume from {word_count} words down to 1–2 focused pages (under ~900 words).",
            "Overly long resumes bury your strongest achievements and get skimmed quickly by busy hiring managers.",
            "Remove outdated coursework or repetitive duties; keep the most relevant 3–4 bullets per role.",
        ))
    if parsed.get("bullet_count", 0) < 4:
        suggestions.append(_advice(
            "Structure",
            "Medium",
            "Break paragraph descriptions into short, scannable bullet points (1–2 lines each).",
            "Bullet points improve reading speed for both human reviewers and automated tracking systems.",
            "• Designed interactive dashboards in React & Recharts used by 150+ weekly team members.",
        ))

    # 4. Keywords & Action Verbs (12 pts)
    kw_pts = max(0.0, min(12.0, 12.0 * (
        0.52 * f["action_verb_count_norm"] + 0.28 * f["lexical_diversity"]
        + 0.20 * f["avg_sentence_len_score"] - 0.12 * f["cliche_penalty"]
    )))
    kw_note = f"{len(unique_verbs)} strong action verbs detected; cliché penalty: {round(f['cliche_penalty'] * 100)}%."

    if len(unique_verbs) < 5:
        suggestions.append(_advice(
            "Keywords",
            "Medium",
            "Open each experience and project bullet with a strong action verb instead of 'Responsible for' or 'Worked on'.",
            "Action verbs clearly signal ownership and highlight what you personally built, improved, or led.",
            "Try verbs like: Built, Designed, Automated, Analyzed, Optimized, Launched, Delivered, Improved.",
        ))
    if f["cliche_penalty"] > 0.2:
        suggestions.append(_advice(
            "Keywords",
            "Low",
            "Replace generic buzzwords ('hardworking', 'go-getter', 'team player') with concrete proof.",
            "Vague adjectives add clutter without giving reviewers evidence you can actually do the job.",
            "Instead of 'Fast learner', write 'Learned FastAPI in 2 weeks to ship a production search service.'",
        ))

    # 5. Education (10 pts)
    edu_entries = parsed.get("education", [])
    edu_detail = 0.25 if (edu_entries and any(e.get("graduation_year") for e in edu_entries)) else 0.0
    edu_inst = 0.15 if (edu_entries and any(e.get("institution") for e in edu_entries)) else 0.0
    edu_pts = 10.0 * min(1.0, 0.45 * f["highest_edu_tier_norm"] + 0.15 * f["has_education_sec"] + edu_detail + edu_inst)
    edu_note = f"Highest degree found: {parsed.get('highest_education', 'Not specified')}."

    if f["highest_edu_tier_norm"] == 0 or not edu_detail:
        suggestions.append(_advice(
            "Education",
            "Medium",
            "List your full degree name, university/college, graduation year, and grade (optional) on clean lines.",
            "Many roles check education level automatically. Missing a degree or year can lower your match confidence.",
            "B.Tech in Computer Science — IIT Delhi | 2024 | CGPA: 8.7/10",
        ))

    # 6. Projects & Certs (10 pts)
    proj_pts = 10.0 * min(1.0, 0.65 * f["project_count_norm"] + 0.20 * f["has_projects_sec"] + 0.15 * f["cert_count_norm"])
    proj_note = f"{len(parsed.get('projects', []))} project(s) and {len(parsed.get('certifications', []))} certificate(s) found."

    if len(parsed.get("projects", [])) < 2:
        suggestions.append(_advice(
            "Projects",
            "Medium",
            "Add 2–3 relevant projects naming the problem, tools/tech stack, and outcome.",
            "Projects are the fastest way to prove hands-on skills—especially if you are early in your career or switching roles.",
            "Expense Tracker (React, Node.js, SQL) • Built auth + monthly charts; tested with 40+ active users.",
        ))
    if len(parsed.get("certifications", [])) == 0:
        suggestions.append(_advice(
            "Projects",
            "Low",
            "Add any verified certifications or completed courses relevant to your target field.",
            "Recognized certificates strengthen trust in your skills alongside work and project history.",
            "AWS Certified Cloud Practitioner (2024) or Google Data Analytics Certificate (2024)",
        ))

    # 7. Contact Info (7 pts)
    contact_pts = 7.0 * (
        0.35 * f["has_email"] + 0.28 * f["has_phone"] + 0.17 * f["has_linkedin"]
        + 0.12 * f["has_github_or_portfolio"] + (0.08 if contact.get("name") else 0.0)
    )
    missing_contact = [k for k in ["name", "email", "phone", "linkedin_url"] if not contact.get(k)]
    contact_note = (
        "All main contact details found."
        if not missing_contact
        else f"Missing: {', '.join(k.replace('_url', '').title() for k in missing_contact)}."
    )
    if not contact.get("email") or not contact.get("phone"):
        suggestions.append(_advice(
            "Contact Info",
            "High",
            "Place your full name, email address, and phone number in plain text at the very top of page 1.",
            "Avoid putting contact info inside headers/images—some parsers skip them, leaving recruiters unable to reach you.",
            "Priya Sharma  |  Bengaluru, India  |  +91 98765 43210  |  priya@example.com",
        ))
    elif not contact.get("linkedin_url"):
        suggestions.append(_advice(
            "Contact Info",
            "Low",
            "Add your LinkedIn profile URL (and GitHub or portfolio link if relevant).",
            "Links let hiring managers quickly verify your work samples and background.",
            "linkedin.com/in/your-name  |  github.com/your-handle",
        ))

    breakdown = [
        {"key": "skills_relevance", "label": "Skills Relevance", "score": round(skills_pts, 1), "max_score": 28.0, "percentage": round(skills_pts / 28.0 * 100, 1), "note": skills_note},
        {"key": "experience", "label": "Experience & Impact", "score": round(exp_pts, 1), "max_score": 18.0, "percentage": round(exp_pts / 18.0 * 100, 1), "note": exp_note},
        {"key": "structure", "label": "Resume Structure", "score": round(struct_pts, 1), "max_score": 15.0, "percentage": round(struct_pts / 15.0 * 100, 1), "note": struct_note},
        {"key": "keywords", "label": "Keywords & Verbs", "score": round(kw_pts, 1), "max_score": 12.0, "percentage": round(kw_pts / 12.0 * 100, 1), "note": kw_note},
        {"key": "education", "label": "Education", "score": round(edu_pts, 1), "max_score": 10.0, "percentage": round(edu_pts / 10.0 * 100, 1), "note": edu_note},
        {"key": "projects", "label": "Projects & Certs", "score": round(proj_pts, 1), "max_score": 10.0, "percentage": round(proj_pts / 10.0 * 100, 1), "note": proj_note},
        {"key": "contact_info", "label": "Contact Info", "score": round(contact_pts, 1), "max_score": 7.0, "percentage": round(contact_pts / 7.0 * 100, 1), "note": contact_note},
    ]

    rubric_total = round(sum(b["score"] for b in breakdown), 2)

    ml_model = _get_ats_model()
    ml_score: Optional[float] = None
    model_used = "7-Part Checklist Score"
    if ml_model is not None:
        try:
            pred = float(ml_model.predict(vec.reshape(1, -1))[0])
            ml_score = round(max(0.0, min(100.0, pred)), 2)
            final_score = round(0.70 * rubric_total + 0.30 * ml_score, 2)
            model_used = "Checklist (70%) + Local Trained Model (30%)"
        except Exception:
            final_score = rubric_total
    else:
        final_score = rubric_total

    final_score = max(0.0, min(100.0, final_score))
    band = (
        "Strong & Ready" if final_score >= 82
        else "Good Shape" if final_score >= 68
        else "Needs a Few Edits" if final_score >= 50
        else "Needs Improvement"
    )

    prio_rank = {"High": 0, "Medium": 1, "Low": 2}
    suggestions.sort(key=lambda s: prio_rank.get(s["priority"], 3))

    return {
        "ats_readiness_score": final_score,
        "rubric_score": rubric_total,
        "ml_predicted_score": ml_score,
        "scoring_model": model_used,
        "readiness_band": band,
        "disclaimer": (
            "Estimated readiness score calculated locally using our 7-part checklist and trained model. "
            "It is not an official score issued by any commercial ATS provider."
        ),
        "breakdown": breakdown,
        "metrics": {
            "word_count": word_count,
            "bullet_count": int(parsed.get("bullet_count", 0)),
            "section_count": len(sections),
            "canonical_skill_count": len(extracted_skills),
            "technical_skill_count": len(hard_skills),
            "soft_skill_count": len(soft_skills),
            "quantified_metrics_count": metric_hits,
            "action_verbs_found": unique_verbs[:15],
            "estimated_years_experience": float(parsed.get("estimated_years_experience", 0)),
        },
        "domain_prediction": predict_domain(text),
        "suggestions": suggestions[:10],
    }
