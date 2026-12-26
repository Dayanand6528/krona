"""
Comprehensive automated tests for the Python resume parsing, skill normalization,
hybrid ML ATS readiness scoring, and weighted job-matching pipeline.
"""
import io
import os
import sys

import pytest
from docx import Document as DocxDocument
from reportlab.pdfgen import canvas

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from ats_calculator import calculate_ats_score
from matching_engine import compute_skill_gaps, match_resume_to_jobs
from resume_parser import ResumeParseError, parse_resume_bytes, parse_resume_text
from skill_extractor import extract_skills_from_text

SAMPLE_SKILLS = [
    {"skill_id": 1, "skill_name": "Python", "category": "Programming"},
    {"skill_id": 2, "skill_name": "JavaScript", "category": "Programming"},
    {"skill_id": 3, "skill_name": "React", "category": "Web Development"},
    {"skill_id": 4, "skill_name": "Flask", "category": "Web Development"},
    {"skill_id": 5, "skill_name": "SQL", "category": "Databases"},
    {"skill_id": 6, "skill_name": "PostgreSQL", "category": "Databases"},
    {"skill_id": 7, "skill_name": "Machine Learning", "category": "AI / ML"},
    {"skill_id": 8, "skill_name": "Git", "category": "DevOps"},
    {"skill_id": 9, "skill_name": "Docker", "category": "DevOps"},
    {"skill_id": 10, "skill_name": "Communication", "category": "Soft Skills"},
]


def _make_pdf_bytes(lines):
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    y = 800
    for line in lines:
        c.drawString(50, y, line)
        y -= 16
    c.save()
    return buf.getvalue()


def _make_docx_bytes(lines):
    doc = DocxDocument()
    for line in lines:
        doc.add_paragraph(line)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def test_valid_pdf_parsing_and_skill_normalization():
    lines = [
        "Dayanand Gupta",
        "dayanand@example.com | +91 98765 43210 | linkedin.com/in/dayanand | github.com/dayanand",
        "Professional Summary",
        "Full-stack developer with 2 years of experience building scalable REST APIs and ML apps.",
        "Technical Skills",
        "Python, JS, ReactJS, Flask, Postgres, ML, Git, Communication",
        "Work Experience",
        "Software Engineer, Apex Demo (Jan 2023 - Present)",
        "- Built Flask microservices improving API latency by 38% for 12000 users.",
        "- Deployed React dashboards automating reporting and saving 10 hours/week.",
        "Projects",
        "AI Resume Matcher",
        "- Designed weighted matching engine in Python and SQL achieving 92% accuracy.",
        "Education",
        "B.Tech in Computer Science, IIT Delhi (2022) CGPA: 8.8/10",
        "Certifications",
        "AWS Cloud Practitioner (2023)",
    ]
    data = _make_pdf_bytes(lines)
    parsed = parse_resume_bytes("dayanand_resume.pdf", data)
    assert parsed["contact"]["email"] == "dayanand@example.com"
    assert parsed["highest_education_tier"] == 3
    assert parsed["estimated_years_experience"] >= 2.0

    skills = extract_skills_from_text(parsed["extracted_text"], SAMPLE_SKILLS)
    names = {s["skill_name"] for s in skills}
    assert {"Python", "JavaScript", "React", "Flask", "PostgreSQL", "Machine Learning", "Git", "Communication"}.issubset(names)

    ats = calculate_ats_score(parsed, skills)
    assert 65 <= ats["ats_readiness_score"] <= 100
    assert len(ats["breakdown"]) == 7
    assert ats["rubric_score"] > 60


def test_valid_docx_parsing():
    lines = [
        "Priya Sharma",
        "priya@example.com | +91 91234 56789",
        "Skills",
        "Python, SQL, Flask",
        "Education",
        "B.Tech Computer Science, BITS Pilani (2024)",
    ]
    data = _make_docx_bytes(lines)
    parsed = parse_resume_bytes("priya.docx", data)
    assert parsed["contact"]["email"] == "priya@example.com"
    assert "Python" in {s["skill_name"] for s in extract_skills_from_text(parsed["extracted_text"], SAMPLE_SKILLS)}


def test_invalid_and_empty_uploads_rejected():
    with pytest.raises(ResumeParseError):
        parse_resume_bytes("fake.pdf", b"not a real pdf binary")
    with pytest.raises(ResumeParseError):
        parse_resume_bytes("empty.pdf", b"")
    with pytest.raises(ResumeParseError):
        parse_resume_bytes("malware.exe", b"MZ\x90\x00")
    with pytest.raises(ResumeParseError):
        parse_resume_bytes("bad.docx", b"PK\x03\x04invalidzip")


def test_strong_resume_scores_significantly_higher_than_weak():
    weak_text = "Rahul\nHardworking team player go-getter looking for any job.\nSkills: Excel"
    strong_text = """
    Ananya Reddy
    ananya@example.com | +91 98765 11111 | linkedin.com/in/ananya | github.com/ananya
    Professional Summary
    Senior Python and Machine Learning Engineer with 4+ years of experience delivering production AI systems.
    Technical Skills
    Python, SQL, PostgreSQL, Flask, React, JavaScript, Machine Learning, Docker, Git, Communication
    Work Experience
    ML Engineer, CoreData Demo (Jan 2021 - Present)
    - Architected inference APIs reducing latency by 45% across 40000 users.
    - Automated ETL pipelines saving $80K annually and 15 hours/week.
    - Implemented monitoring and CI/CD improving uptime to 99.9%.
    Projects
    Resume Intelligence Platform
    - Built end-to-end NLP matcher achieving 94% precision with Scikit-learn and PostgreSQL.
    Analytics Dashboard Suite
    - Created React reporting portal adopted by 250+ analysts.
    Education
    M.Tech in Data Science, IIT Delhi (2020) CGPA: 9.1/10
    Certifications
    AWS Certified Machine Learning Specialty (2023)
    """
    p_weak = parse_resume_text(weak_text)
    s_weak = extract_skills_from_text(weak_text, SAMPLE_SKILLS)
    ats_weak = calculate_ats_score(p_weak, s_weak)

    p_strong = parse_resume_text(strong_text)
    s_strong = extract_skills_from_text(strong_text, SAMPLE_SKILLS)
    ats_strong = calculate_ats_score(p_strong, s_strong)

    assert ats_strong["ats_readiness_score"] - ats_weak["ats_readiness_score"] >= 35


def test_weighted_match_formula_eligibility_and_edge_cases():
    cand_skills = [SAMPLE_SKILLS[0], SAMPLE_SKILLS[4], SAMPLE_SKILLS[3]]  # Python, SQL, Flask
    jobs = [
        {
            "job_id": 1,
            "title": "Python Backend Intern",
            "company": "Apex Demo",
            "is_active": True,
            "min_years_exp": 0,
            "education_required": "Bachelor's Degree",
            "skills": [
                {"skill_id": 1, "skill_name": "Python", "is_required": True, "weight": 2},
                {"skill_id": 5, "skill_name": "SQL", "is_required": True, "weight": 2},
                {"skill_id": 4, "skill_name": "Flask", "is_required": True, "weight": 2},
                {"skill_id": 8, "skill_name": "Git", "is_required": False, "weight": 2},
            ],
        },
        {
            "job_id": 2,
            "title": "Senior Python Lead",
            "company": "BigCorp Demo",
            "is_active": True,
            "min_years_exp": 6,
            "education_required": "Master's Degree",
            "skills": [
                {"skill_id": 1, "skill_name": "Python", "is_required": True, "weight": 3},
                {"skill_id": 5, "skill_name": "SQL", "is_required": True, "weight": 2},
            ],
        },
        {
            "job_id": 3,
            "title": "Inactive Job",
            "company": "Closed Demo",
            "is_active": False,
            "skills": [{"skill_id": 1, "skill_name": "Python", "is_required": True, "weight": 1}],
        },
        {
            "job_id": 4,
            "title": "Unmapped Job",
            "company": "Empty Demo",
            "is_active": True,
            "skills": [],
        },
    ]

    recs = match_resume_to_jobs(cand_skills, jobs, candidate_years=0.5, candidate_edu_tier=3, ats_score=78)
    ids = [r["job_id"] for r in recs]
    assert 3 not in ids  # Inactive excluded

    rec1 = next(r for r in recs if r["job_id"] == 1)
    assert rec1["match_score"] == 75.0  # (2+2+2)/(2+2+2+2) = 75%
    assert rec1["missing_skills"] == ["Git"]
    assert rec1["eligibility_status"] == "Eligible"

    rec2 = next(r for r in recs if r["job_id"] == 2)
    assert rec2["match_score"] == 100.0
    assert rec2["eligibility_status"] == "Not Eligible"  # Mandatory exp + edu failed!

    rec4 = next(r for r in recs if r["job_id"] == 4)
    assert rec4["eligibility_status"] == "Pending Mapping"

    gaps = compute_skill_gaps(cand_skills, jobs)
    assert gaps["missing_skills_priority"][0]["skill_name"] == "Git"
