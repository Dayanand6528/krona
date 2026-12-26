"""
Job Matching & Skill-Gap Recommendation Engine
Implements:
1. Exact documented weighted skill-match formula:
   Match Score = (Sum of weights of matched job skills / Sum of weights of all mapped job skills) * 100
2. Required vs. Preferred skill separation.
3. Separate mandatory eligibility checks (experience, education, required skill coverage).
4. Optional TF-IDF cosine similarity semantic score from locally trained vectorizer.
5. Data-driven skill-gap ranking across active target jobs.
"""
from __future__ import annotations

import os
import re
from typing import Any, Dict, List, Optional, Set

import joblib
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity

MODEL_DIR = os.path.join(os.path.dirname(__file__), "models")
SIMILARITY_MODEL_PATH = os.path.join(MODEL_DIR, "similarity_model.joblib")

_CACHED_SIM_VEC = None

EDU_TIER_KEYWORDS = [
    (r"\b(phd|ph\.d|doctorate)\b", 5, "PhD"),
    (r"\b(master|m\.tech|m\.sc|mba|mca|ms)\b", 4, "Master's"),
    (r"\b(bachelor|b\.tech|b\.e|b\.sc|bca|bba|b\.com|graduate|bs)\b", 3, "Bachelor's"),
    (r"\b(diploma|associate)\b", 2, "Diploma"),
    (r"\b(high school|12th|hsc|any)\b", 0, "Any"),
]


def reload_similarity_model() -> None:
    global _CACHED_SIM_VEC
    _CACHED_SIM_VEC = None


def _get_similarity_vectorizer():
    global _CACHED_SIM_VEC
    if _CACHED_SIM_VEC is None and os.path.exists(SIMILARITY_MODEL_PATH):
        try:
            _CACHED_SIM_VEC = joblib.load(SIMILARITY_MODEL_PATH)
        except Exception:
            _CACHED_SIM_VEC = None
    return _CACHED_SIM_VEC


def parse_required_edu_tier(edu_str: Optional[str]) -> tuple[int, str]:
    if not edu_str:
        return 0, "Not specified"
    low = edu_str.lower()
    if "any" in low or "equivalent" in low or "no degree" in low:
        return 0, edu_str
    for pat, tier, label in EDU_TIER_KEYWORDS:
        if re.search(pat, low, re.IGNORECASE):
            return tier, edu_str
    return 0, edu_str


def compute_semantic_scores(resume_text: str, jobs: List[Dict[str, Any]]) -> Dict[int, float]:
    """Compute TF-IDF cosine similarity between resume text and each job listing."""
    if not resume_text.strip() or not jobs:
        return {}
    vec = _get_similarity_vectorizer()
    job_docs = [
        f"{j.get('title', '')} {j.get('category', '')} {j.get('description', '')} "
        + " ".join(s.get("skill_name", "") for s in j.get("skills", []))
        for j in jobs
    ]
    try:
        if vec is not None:
            mat = vec.transform([resume_text] + job_docs)
        else:
            from sklearn.feature_extraction.text import TfidfVectorizer
            tmp = TfidfVectorizer(stop_words="english", ngram_range=(1, 2), sublinear_tf=True, max_features=4000)
            mat = tmp.fit_transform([resume_text] + job_docs)
        sims = cosine_similarity(mat[0:1], mat[1:])[0]
        return {int(j["job_id"]): round(float(sims[i]) * 100, 2) for i, j in enumerate(jobs)}
    except Exception:
        return {}


def match_resume_to_jobs(
    candidate_skills: List[Dict[str, Any]],
    jobs: List[Dict[str, Any]],
    resume_text: str = "",
    candidate_years: float = 0.0,
    candidate_edu_tier: int = 0,
    preferred_location: str = "",
    preferred_work_mode: str = "Any",
    ats_score: float = 0.0,
) -> List[Dict[str, Any]]:
    """
    Compare a candidate profile against active jobs and return explainable ranked recommendations.
    Never lets a high skill overlap mask a failed mandatory eligibility check.
    """
    active_jobs = [j for j in jobs if bool(j.get("is_active", True))]
    if not active_jobs:
        return []

    cand_skill_ids: Set[int] = {int(s["skill_id"]) for s in candidate_skills}
    sem_map = compute_semantic_scores(resume_text, active_jobs)
    results: List[Dict[str, Any]] = []

    for job in active_jobs:
        job_id = int(job["job_id"])
        job_skills = job.get("skills", []) or []

        # Edge case: job has no mapped skills
        if not job_skills:
            results.append({
                "job_id": job_id,
                "title": job.get("title"),
                "company": job.get("company"),
                "match_score": 0.0,
                "required_match_score": 0.0,
                "preferred_match_score": 0.0,
                "semantic_score": sem_map.get(job_id, 0.0),
                "ats_score": round(float(ats_score), 2),
                "matched_skills": [],
                "missing_skills": [],
                "matched_required_skills": [],
                "missing_required_skills": [],
                "matched_preferred_skills": [],
                "missing_preferred_skills": [],
                "eligibility_status": "Pending Mapping",
                "eligibility_checks": {
                    "experience": {"passed": True, "label": "Not evaluated"},
                    "education": {"passed": True, "label": "Not evaluated"},
                    "required_skills": {"passed": False, "label": "Job has no mapped skill requirements yet"},
                    "location": {"passed": True, "label": "Flexible"},
                },
                "reasons": ["This job currently has no mapped skill requirements in the database."],
                "suggestions": ["Admin should map required skills to this job for accurate matching."],
            })
            continue

        total_weight = 0.0
        matched_weight = 0.0
        req_total_w = 0.0
        req_matched_w = 0.0
        pref_total_w = 0.0
        pref_matched_w = 0.0

        matched_all: List[str] = []
        missing_all: List[str] = []
        matched_req: List[str] = []
        missing_req: List[str] = []
        matched_pref: List[str] = []
        missing_pref: List[str] = []

        for sk in job_skills:
            sid = int(sk["skill_id"])
            sname = str(sk["skill_name"])
            w = float(sk.get("weight", 1.0) or 1.0)
            is_req = bool(sk.get("is_required", True))
            total_weight += w
            if is_req:
                req_total_w += w
            else:
                pref_total_w += w

            if sid in cand_skill_ids:
                matched_weight += w
                matched_all.append(sname)
                if is_req:
                    req_matched_w += w
                    matched_req.append(sname)
                else:
                    pref_matched_w += w
                    matched_pref.append(sname)
            else:
                missing_all.append(sname)
                if is_req:
                    missing_req.append(sname)
                else:
                    missing_pref.append(sname)

        # Exact documented weighted formula
        weighted_match = round((matched_weight / total_weight) * 100.0, 2) if total_weight > 0 else 0.0
        req_match = round((req_matched_w / req_total_w) * 100.0, 2) if req_total_w > 0 else 100.0
        pref_match = round((pref_matched_w / pref_total_w) * 100.0, 2) if pref_total_w > 0 else 100.0
        semantic_score = sem_map.get(job_id, 0.0)

        # Eligibility checks (kept strictly separate from skill match!)
        min_years = float(job.get("min_years_exp") or 0.0)
        exp_gap = min_years - float(candidate_years or 0.0)
        if exp_gap <= 0:
            exp_check = {"passed": True, "status": "Met", "label": f"Meets {min_years:g}+ yrs requirement ({candidate_years:g} yrs profile)"}
        elif exp_gap <= 1.0:
            exp_check = {"passed": True, "status": "Close", "label": f"Slightly below {min_years:g}+ yrs ({candidate_years:g} yrs profile)"}
        else:
            exp_check = {"passed": False, "status": "Not Met", "label": f"Requires {min_years:g}+ yrs (candidate shows {candidate_years:g} yrs)"}

        req_edu_tier, req_edu_label = parse_required_edu_tier(job.get("education_required"))
        if req_edu_tier == 0 or candidate_edu_tier >= req_edu_tier:
            edu_check = {"passed": True, "status": "Met", "label": f"Education compatible ({req_edu_label})"}
        elif candidate_edu_tier == 0:
            edu_check = {"passed": True, "status": "Unknown", "label": f"Job specifies {req_edu_label}; add your degree to verify"}
        else:
            edu_check = {"passed": False, "status": "Not Met", "label": f"Requires {req_edu_label} (lower degree detected)"}

        req_skill_passed = req_match >= 50.0 or len(missing_req) <= 1
        req_skill_check = {
            "passed": req_skill_passed,
            "status": "Met" if req_match >= 75 else ("Partial" if req_skill_passed else "Gap"),
            "label": f"{len(matched_req)}/{len(matched_req) + len(missing_req)} mandatory skills matched ({req_match:.0f}%)",
        }

        job_loc = str(job.get("location") or "").lower()
        job_mode = str(job.get("work_mode") or "Hybrid")
        loc_ok = True
        loc_label = f"{job.get('location') or 'Unspecified'} ({job_mode})"
        if preferred_work_mode and preferred_work_mode.lower() != "any":
            if job_mode.lower() != preferred_work_mode.lower() and job_mode.lower() != "remote":
                loc_ok = False
                loc_label = f"Role is {job_mode}; you prefer {preferred_work_mode}"
        elif preferred_location and preferred_location.lower() not in job_loc and job_mode.lower() != "remote":
            loc_label = f"Outside preferred location ({job.get('location')})"
        loc_check = {"passed": loc_ok, "status": "Met" if loc_ok else "Preference Mismatch", "label": loc_label}

        # Strict overall eligibility status
        if not exp_check["passed"] or not edu_check["passed"]:
            eligibility = "Not Eligible"
        elif req_match >= 70.0 and exp_check["status"] == "Met":
            eligibility = "Eligible"
        else:
            eligibility = "Partially Eligible"

        reasons: List[str] = []
        if matched_req:
            reasons.append(f"Matches mandatory skill(s): {', '.join(matched_req[:5])}.")
        if matched_pref:
            reasons.append(f"Also brings preferred skill(s): {', '.join(matched_pref[:3])}.")
        if semantic_score >= 30:
            reasons.append(f"Strong textual alignment ({semantic_score:.0f}% TF-IDF similarity) with job description.")
        if eligibility == "Eligible":
            reasons.append("Meets mandatory experience and education criteria.")
        elif eligibility == "Not Eligible":
            reasons.append("Flagged as Not Eligible due to a mandatory requirement gap—do not rely on skill score alone.")

        suggestions: List[str] = []
        if missing_req:
            suggestions.append(f"Prioritize learning mandatory skill(s): {', '.join(missing_req[:4])}.")
        if missing_pref:
            suggestions.append(f"Bonus skills to boost competitiveness: {', '.join(missing_pref[:3])}.")
        if not exp_check["passed"]:
            suggestions.append(f"Build portfolio projects or target entry-level roles requiring ≤ {candidate_years + 1:g} yrs experience.")
        if not edu_check["passed"]:
            suggestions.append(f"Consider roles without a strict {req_edu_label} requirement or highlight equivalent experience.")

        results.append({
            "job_id": job_id,
            "title": job.get("title"),
            "company": job.get("company"),
            "match_score": weighted_match,
            "required_match_score": req_match,
            "preferred_match_score": pref_match,
            "semantic_score": semantic_score,
            "ats_score": round(float(ats_score), 2),
            "matched_skills": sorted(matched_all),
            "missing_skills": sorted(missing_all),
            "matched_required_skills": sorted(matched_req),
            "missing_required_skills": sorted(missing_req),
            "matched_preferred_skills": sorted(matched_pref),
            "missing_preferred_skills": sorted(missing_pref),
            "eligibility_status": eligibility,
            "eligibility_checks": {
                "experience": exp_check,
                "education": edu_check,
                "required_skills": req_skill_check,
                "location": loc_check,
            },
            "reasons": reasons,
            "suggestions": suggestions,
        })

    # Rank: Eligible first, then Partially Eligible, then Not Eligible; within each, highest match score
    elig_rank = {"Eligible": 0, "Partially Eligible": 1, "Pending Mapping": 2, "Not Eligible": 3}
    results.sort(key=lambda r: (elig_rank.get(r["eligibility_status"], 2), -r["match_score"], -r["semantic_score"], r["title"] or ""))
    return results


def compute_skill_gaps(
    candidate_skills: List[Dict[str, Any]],
    jobs: List[Dict[str, Any]],
    target_category: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Aggregate missing skills across relevant active jobs, ranked strictly by job demand & weight.
    """
    cand_ids = {int(s["skill_id"]) for s in candidate_skills}
    relevant_jobs = [
        j for j in jobs
        if bool(j.get("is_active", True))
        and (not target_category or target_category == "All" or str(j.get("category", "")).lower() == target_category.lower())
    ]

    gap_stats: Dict[int, Dict[str, Any]] = {}
    possessed_demand: Dict[int, Dict[str, Any]] = {}

    for job in relevant_jobs:
        for sk in job.get("skills", []) or []:
            sid = int(sk["skill_id"])
            w = float(sk.get("weight", 1.0) or 1.0)
            is_req = bool(sk.get("is_required", True))
            target = possessed_demand if sid in cand_ids else gap_stats
            if sid not in target:
                target[sid] = {
                    "skill_id": sid,
                    "skill_name": sk["skill_name"],
                    "category": sk.get("category") or "General",
                    "job_count": 0,
                    "required_count": 0,
                    "total_weight": 0.0,
                    "example_jobs": [],
                }
            entry = target[sid]
            entry["job_count"] += 1
            if is_req:
                entry["required_count"] += 1
            entry["total_weight"] += w
            if len(entry["example_jobs"]) < 3 and job.get("title") not in entry["example_jobs"]:
                entry["example_jobs"].append(job.get("title"))

    missing_ranked = sorted(
        gap_stats.values(),
        key=lambda x: (-x["required_count"], -x["job_count"], -x["total_weight"], x["skill_name"]),
    )
    for item in missing_ranked:
        item["priority_score"] = round(item["total_weight"] + item["required_count"] * 1.5, 1)
        if item["required_count"] >= 3 or item["job_count"] >= 4:
            item["priority"] = "High"
        elif item["required_count"] >= 1 or item["job_count"] >= 2:
            item["priority"] = "Medium"
        else:
            item["priority"] = "Low"
        item["suggested_topic"] = f"Hands-on project + fundamentals in {item['skill_name']} ({item['category']})"

    possessed_ranked = sorted(
        possessed_demand.values(),
        key=lambda x: (-x["job_count"], -x["total_weight"], x["skill_name"]),
    )

    return {
        "total_jobs_analyzed": len(relevant_jobs),
        "possessed_skills_in_demand": possessed_ranked[:20],
        "missing_skills_priority": missing_ranked[:25],
    }
