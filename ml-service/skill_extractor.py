"""
Skill Extraction & Canonical Normalization Module
Maps resume text variants (e.g. JS -> JavaScript, ML -> Machine Learning, ReactJS -> React)
to canonical skill names in the local SQLite `skills` master table.
Never invents skills that are not explicitly evidenced in the text.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple


# Lowercased alias -> Canonical skill name (matched case-insensitively to DB catalogue)
SKILL_ALIASES: Dict[str, str] = {
    # Programming
    "py": "Python",
    "python3": "Python",
    "python 3": "Python",
    "js": "JavaScript",
    "es6": "JavaScript",
    "ecmascript": "JavaScript",
    "vanilla js": "JavaScript",
    "ts": "TypeScript",
    "cpp": "C++",
    "c plus plus": "C++",
    "csharp": "C#",
    "c sharp": "C#",
    "golang": "Go",
    "rb": "Ruby",
    "core java": "Java",
    "r programming": "R",
    "r language": "R",
    # Web
    "html5": "HTML",
    "css3": "CSS",
    "reactjs": "React",
    "react.js": "React",
    "react js": "React",
    "nextjs": "Next.js",
    "next.js": "Next.js",
    "nodejs": "Node.js",
    "node js": "Node.js",
    "node": "Node.js",
    "expressjs": "Express.js",
    "express": "Express.js",
    "vuejs": "Vue.js",
    "vue": "Vue.js",
    "angularjs": "Angular",
    "tailwind": "Tailwind CSS",
    "tailwindcss": "Tailwind CSS",
    "restful": "REST APIs",
    "rest api": "REST APIs",
    "restful api": "REST APIs",
    "restful apis": "REST APIs",
    "graphql api": "GraphQL",
    "fast api": "FastAPI",
    # Databases
    "postgres": "PostgreSQL",
    "psql": "PostgreSQL",
    "pl/sql": "SQL",
    "tsql": "SQL",
    "t-sql": "SQL",
    "mongo": "MongoDB",
    "mongoose": "MongoDB",
    "redis cache": "Redis",
    "mariadb": "MySQL",
    "sqlite3": "SQLite",
    # AI / ML
    "ml": "Machine Learning",
    "machine-learning": "Machine Learning",
    "dl": "Deep Learning",
    "deep-learning": "Deep Learning",
    "ai": "Artificial Intelligence",
    "genai": "Generative AI",
    "gen ai": "Generative AI",
    "llm": "LLMs",
    "large language models": "LLMs",
    "large language model": "LLMs",
    "natural language processing": "NLP",
    "cv": "Computer Vision",
    "sklearn": "Scikit-learn",
    "scikit learn": "Scikit-learn",
    "tf": "TensorFlow",
    "torch": "PyTorch",
    "rag": "RAG",
    "retrieval augmented generation": "RAG",
    "prompt eng": "Prompt Engineering",
    # Data Analytics / Eng
    "powerbi": "Power BI",
    "power-bi": "Power BI",
    "ms excel": "Excel",
    "microsoft excel": "Excel",
    "advanced excel": "Excel",
    "apache spark": "Spark",
    "pyspark": "Spark",
    "apache kafka": "Kafka",
    "apache airflow": "Airflow",
    "data visualization": "Data Visualization",
    "data viz": "Data Visualization",
    "a/b testing": "A/B Testing",
    "ab testing": "A/B Testing",
    # Cloud & DevOps
    "amazon web services": "AWS",
    "aws cloud": "AWS",
    "microsoft azure": "Azure",
    "gcp": "Google Cloud Platform",
    "google cloud": "Google Cloud Platform",
    "k8s": "Kubernetes",
    "ci/cd": "CI/CD",
    "cicd": "CI/CD",
    "continuous integration": "CI/CD",
    "github": "Git",
    "gitlab": "Git",
    "version control": "Git",
    "docker containers": "Docker",
    "containerization": "Docker",
    "iac": "Terraform",
    "gnu/linux": "Linux",
    "ubuntu": "Linux",
    "bash": "Linux",
    "shell scripting": "Linux",
    # Security
    "infosec": "Network Security",
    "cyber security": "Network Security",
    "pentesting": "Penetration Testing",
    "pen testing": "Penetration Testing",
    "ethical hacking": "Penetration Testing",
    "owasp top 10": "OWASP",
    "appsec": "Secure Coding",
    # Design
    "ui/ux": "UX Design",
    "ux/ui": "UX Design",
    "user experience": "UX Design",
    "user interface": "UI Design",
    "adobe xd": "Prototyping",
    "wireframing": "Prototyping",
    # Business / Marketing / HR / Finance
    "search engine optimization": "SEO",
    "sem": "Google Ads",
    "ppc": "Google Ads",
    "social media": "Social Media Marketing",
    "b2b sales": "Business Development",
    "sales pipeline": "CRM",
    "ga4": "Google Analytics",
    "financial modeling": "Financial Analysis",
    "financial modelling": "Financial Analysis",
    "bookkeeping": "Accounting",
    "talent sourcing": "Recruitment",
    "hiring": "Recruitment",
    "hr operations": "Payroll Management",
    "product mgmt": "Product Management",
    "agile/scrum": "Agile",
    "scrum": "Agile",
    # Engineering
    "auto cad": "AutoCAD",
    "solid works": "SolidWorks",
    "pcb": "PCB Design",
    "internet of things": "IoT",
    "embedded c": "Embedded Systems",
    "supply chain": "Supply Chain Management",
    # Soft skills
    "team player": "Teamwork",
    "collaboration": "Teamwork",
    "analytical skills": "Problem Solving",
    "critical thinking": "Problem Solving",
    "verbal communication": "Communication",
    "written communication": "Communication",
    "time mgmt": "Time Management",
    "people management": "Leadership",
}


def _build_pattern(term: str) -> re.Pattern:
    """Build a safe word-boundary regex that handles symbols like C++, C#, Node.js, .NET, CI/CD."""
    escaped = re.escape(term)
    left = r"(?<![A-Za-z0-9])"
    right = r"(?![A-Za-z0-9+#])"
    return re.compile(left + escaped + right, re.IGNORECASE)


def _infer_proficiency(text: str, start: int, end: int) -> str:
    """Infer proficiency level from local sentence context around a skill mention."""
    window = text[max(0, start - 65) : min(len(text), end + 65)].lower()
    if re.search(r"\b(expert|architect|principal|mastered|lead|led|spearheaded|[5-9]\+?\s*yrs?|[5-9]\+?\s*years?|1\d\+?\s*years?)\b", window):
        return "Expert"
    if re.search(r"\b(advanced|proficient|extensive|production|strong|[3-4]\+?\s*yrs?|[3-4]\+?\s*years?|built|deployed|optimized|designed)\b", window):
        return "Advanced"
    if re.search(r"\b(beginner|basic|familiar|exposure|learning|coursework|introductory|novice|elementary)\b", window):
        return "Beginner"
    return "Intermediate"


def extract_skills_from_text(
    text: str,
    skills_catalogue: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """
    Extract canonical skills present in `text` matched strictly against `skills_catalogue`.
    Returns sorted list of dicts: {skill_id, skill_name, category, proficiency, match_count, matched_alias}.
    """
    if not text or not skills_catalogue:
        return []

    # Build lookup maps from canonical DB catalogue
    by_lower: Dict[str, Dict[str, Any]] = {}
    for row in skills_catalogue:
        name = str(row["skill_name"]).strip()
        by_lower[name.lower()] = {
            "skill_id": int(row["skill_id"]),
            "skill_name": name,
            "category": row.get("category") or "General",
        }

    found: Dict[int, Dict[str, Any]] = {}

    def record_hit(entry: Dict[str, Any], start: int, end: int, alias: str, count: int):
        sid = entry["skill_id"]
        prof = _infer_proficiency(text, start, end)
        rank = {"Beginner": 1, "Intermediate": 2, "Advanced": 3, "Expert": 4}
        if sid not in found:
            found[sid] = {
                "skill_id": sid,
                "skill_name": entry["skill_name"],
                "category": entry["category"],
                "proficiency": prof,
                "match_count": count,
                "matched_alias": alias,
            }
        else:
            found[sid]["match_count"] += count
            if rank[prof] > rank[found[sid]["proficiency"]]:
                found[sid]["proficiency"] = prof

    # 1. Exact canonical skill names from catalogue
    for lower_name, entry in by_lower.items():
        # Skip ultra-short ambiguous single-letter terms like "R" unless phrased cleanly
        if len(lower_name) == 1:
            pat = re.compile(r"(?<![A-Za-z0-9/])\b" + re.escape(entry["skill_name"]) + r"\b(?![A-Za-z0-9/])")
        else:
            pat = _build_pattern(entry["skill_name"])
        matches = list(pat.finditer(text))
        if matches:
            record_hit(entry, matches[0].start(), matches[0].end(), entry["skill_name"], len(matches))

    # 2. Alias normalization (only maps to skills that exist in the catalogue)
    for alias, canonical in SKILL_ALIASES.items():
        entry = by_lower.get(canonical.lower())
        if not entry:
            continue
        pat = _build_pattern(alias)
        matches = list(pat.finditer(text))
        if matches:
            # Avoid false positives for "go" / "ai" / "cv" / "ml" / "py" / "js" / "ts" in lowercase prose
            if alias in {"go", "py", "js", "ts", "ml", "dl", "ai", "cv", "tf", "rag", "sem", "ppc", "iac", "pcb"}:
                strict_pat = re.compile(r"(?<![A-Za-z0-9])" + re.escape(alias.upper()) + r"(?![A-Za-z0-9])")
                strict_matches = list(strict_pat.finditer(text))
                if not strict_matches:
                    continue
                matches = strict_matches
            record_hit(entry, matches[0].start(), matches[0].end(), alias, len(matches))

    # Sort: highest match count, then alphabetical
    result = sorted(found.values(), key=lambda x: (-x["match_count"], x["skill_name"].lower()))
    return result


def extract_top_keywords(text: str, limit: int = 20) -> List[str]:
    """Extract top domain-meaningful keywords from resume text (excluding stopwords)."""
    stopwords = {
        "the", "and", "for", "with", "that", "this", "from", "have", "has", "was", "were",
        "are", "but", "not", "you", "all", "can", "had", "her", "his", "one", "our", "out",
        "day", "get", "use", "using", "used", "work", "worked", "working", "team", "years",
        "year", "experience", "resume", "email", "phone", "india", "present", "current",
        "including", "various", "across", "within", "through", "into", "over", "more", "than",
        "also", "well", "such", "about", "which", "their", "them", "been", "being", "will",
        "would", "could", "should", "may", "might", "other", "new", "high", "role", "company",
        "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
        "university", "college", "institute", "bachelor", "master", "degree", "gpa", "cgpa",
    }
    tokens = re.findall(r"\b[A-Za-z][A-Za-z0-9+#.\-]{2,24}\b", text)
    counts: Dict[str, int] = {}
    display: Dict[str, str] = {}
    for tok in tokens:
        low = tok.lower().strip(".-")
        if low in stopwords or low.isdigit() or len(low) < 3:
            continue
        counts[low] = counts.get(low, 0) + 1
        if low not in display or (tok[0].isupper() and not display[low][0].isupper()):
            display[low] = tok.strip(".-")
    ranked = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:limit]
    return [display[k] for k, _ in ranked]
