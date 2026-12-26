"""
Python Flask ML & Resume Parsing Microservice
Runs locally on http://127.0.0.1:5001 and serves the Node.js API gateway.
"""
from __future__ import annotations

import json
import os
import traceback
from typing import Any, Dict, List

from dotenv import load_dotenv
from flask import Flask, Response, jsonify, request
from flask_cors import CORS

from ats_calculator import calculate_ats_score, MODEL_DIR
from matching_engine import compute_skill_gaps, match_resume_to_jobs
from pdf_generator import build_analysis_report_pdf, build_edited_resume_pdf
from resume_parser import ResumeParseError, parse_resume_bytes, parse_resume_text
from skill_extractor import extract_skills_from_text, extract_top_keywords
from train_model import train_all_models

load_dotenv()

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 12 * 1024 * 1024
CORS(app)

METRICS_PATH = os.path.join(MODEL_DIR, "model_metrics.json")


def _load_metrics() -> Dict[str, Any]:
    if os.path.exists(METRICS_PATH):
        try:
            with open(METRICS_PATH, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}
    return {}


@app.get("/health")
def health():
    metrics = _load_metrics()
    return jsonify({
        "status": "ok",
        "service": "python-ml-service",
        "models_loaded": bool(metrics),
        "trained_at": metrics.get("trained_at"),
    })


@app.get("/model-info")
def model_info():
    metrics = _load_metrics()
    if not metrics:
        return jsonify({"trained": False, "message": "Models have not been trained yet."}), 200
    return jsonify({"trained": True, "metrics": metrics})


@app.post("/train")
def train():
    try:
        payload = request.get_json(silent=True) or {}
        db_path = payload.get("db_path")
        kwargs = {"db_path": db_path} if db_path else {}
        metrics = train_all_models(**kwargs)
        return jsonify({"success": True, "metrics": metrics})
    except Exception as exc:
        return jsonify({"success": False, "error": str(exc)}), 500


@app.post("/parse")
def parse_resume():
    try:
        skills_catalogue: List[Dict[str, Any]] = []
        if "skills_catalogue" in request.form:
            skills_catalogue = json.loads(request.form["skills_catalogue"])

        if "file" in request.files:
            up = request.files["file"]
            filename = up.filename or "resume.pdf"
            parsed = parse_resume_bytes(filename, up.read())
        else:
            payload = request.get_json(silent=True) or {}
            file_path = payload.get("file_path")
            filename = payload.get("file_name") or (os.path.basename(file_path) if file_path else "resume.txt")
            skills_catalogue = payload.get("skills_catalogue") or skills_catalogue
            if file_path and os.path.exists(file_path):
                with open(file_path, "rb") as f:
                    parsed = parse_resume_bytes(filename, f.read())
            elif payload.get("text"):
                parsed = parse_resume_text(payload["text"], filename=filename)
            else:
                return jsonify({"success": False, "error": "No file, file_path, or text provided."}), 400

        extracted_skills = extract_skills_from_text(parsed["extracted_text"], skills_catalogue)
        keywords = extract_top_keywords(parsed["extracted_text"], limit=20)
        ats_result = calculate_ats_score(parsed, extracted_skills)

        return jsonify({
            "success": True,
            "parsed": {
                "file_name": parsed["file_name"],
                "page_count": parsed["page_count"],
                "word_count": parsed["word_count"],
                "bullet_count": parsed["bullet_count"],
                "sections_found": parsed["sections_found"],
                "ordered_sections": parsed.get("ordered_sections", []),
                "header_meta": parsed.get("header_meta", {}),
                "contact": parsed["contact"],
                "summary": parsed["summary"],
                "education": parsed["education"],
                "highest_education_tier": parsed["highest_education_tier"],
                "highest_education": parsed["highest_education"],
                "experience": parsed["experience"],
                "internships": parsed["internships"],
                "estimated_years_experience": parsed["estimated_years_experience"],
                "projects": parsed["projects"],
                "skill_lines": parsed.get("skill_lines", []),
                "certifications": parsed["certifications"],
                "certifications_raw": parsed.get("certifications_raw", ""),
                "keywords": keywords,
                "doc_meta": parsed["doc_meta"],
            },
            "extracted_text": parsed["extracted_text"],
            "skills": extracted_skills,
            "ats": ats_result,
        })
    except ResumeParseError as exc:
        return jsonify({"success": False, "error": str(exc)}), 400
    except Exception as exc:
        traceback.print_exc()
        return jsonify({"success": False, "error": f"Resume analysis failed: {exc}"}), 500


@app.post("/analyze-text")
def analyze_text():
    try:
        payload = request.get_json(force=True)
        text = payload.get("text", "")
        skills_catalogue = payload.get("skills_catalogue", [])
        target_job_skills = payload.get("target_job_skills")
        parsed = parse_resume_text(text, filename=payload.get("file_name", "resume.txt"))
        extracted_skills = extract_skills_from_text(text, skills_catalogue)
        keywords = extract_top_keywords(text, limit=20)
        ats_result = calculate_ats_score(parsed, extracted_skills, target_job_skills=target_job_skills)
        return jsonify({
            "success": True,
            "skills": extracted_skills,
            "keywords": keywords,
            "ats": ats_result,
        })
    except Exception as exc:
        return jsonify({"success": False, "error": str(exc)}), 500


@app.post("/match")
def match():
    try:
        payload = request.get_json(force=True)
        results = match_resume_to_jobs(
            candidate_skills=payload.get("candidate_skills", []),
            jobs=payload.get("jobs", []),
            resume_text=payload.get("resume_text", ""),
            candidate_years=float(payload.get("candidate_years", 0) or 0),
            candidate_edu_tier=int(payload.get("candidate_edu_tier", 0) or 0),
            preferred_location=payload.get("preferred_location", ""),
            preferred_work_mode=payload.get("preferred_work_mode", "Any"),
            ats_score=float(payload.get("ats_score", 0) or 0),
        )
        return jsonify({"success": True, "recommendations": results})
    except Exception as exc:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(exc)}), 500


@app.post("/skill-gaps")
def skill_gaps():
    try:
        payload = request.get_json(force=True)
        analysis = compute_skill_gaps(
            candidate_skills=payload.get("candidate_skills", []),
            jobs=payload.get("jobs", []),
            target_category=payload.get("target_category"),
        )
        return jsonify({"success": True, **analysis})
    except Exception as exc:
        return jsonify({"success": False, "error": str(exc)}), 500


@app.post("/export-report-pdf")
def export_report_pdf():
    try:
        payload = request.get_json(force=True)
        pdf_bytes = build_analysis_report_pdf(
            resume_meta=payload.get("resume_meta", {}),
            parsed=payload.get("parsed", {}),
            ats=payload.get("ats", {}),
            skills=payload.get("skills", []),
            top_matches=payload.get("top_matches", []),
            model_metrics=_load_metrics(),
        )
        return Response(
            pdf_bytes,
            mimetype="application/pdf",
            headers={"Content-Disposition": 'attachment; filename="resume-readiness-report.pdf"'},
        )
    except Exception as exc:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(exc)}), 500


@app.post("/export-resume-pdf")
def export_resume_pdf():
    try:
        payload = request.get_json(force=True)
        pdf_bytes = build_edited_resume_pdf(payload.get("resume_data", {}))
        return Response(
            pdf_bytes,
            mimetype="application/pdf",
            headers={"Content-Disposition": 'attachment; filename="edited-resume.pdf"'},
        )
    except Exception as exc:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(exc)}), 500


if __name__ == "__main__":
    port = int(os.environ.get("ML_SERVICE_PORT", "5001"))
    print(f"Starting Python ML Service on http://127.0.0.1:{port}")
    app.run(host="127.0.0.1", port=port, debug=False)
