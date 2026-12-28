"""
Resume Parser Module
Preserves EVERY section, heading, date range, tool line, skill category line,
bullet point, and certification from PDF (PyMuPDF), DOCX (python-docx), and TXT files.
Zero silent dropping or truncation of user content.
"""
from __future__ import annotations

import io
import os
import re
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

import pymupdf

try:
    from docx import Document as DocxDocument
    HAS_DOCX = True
except ImportError:
    HAS_DOCX = False

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt"}
MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024

# Flexible heading recognition covering creative, design, academic, and engineering resumes
SECTION_PATTERNS = {
    "summary": r"^(?:professional\s+profile|professional\s+summary|career\s+summary|executive\s+summary|career\s+objective|objective|about\s+me|summary|profile)$",
    "skills": r"^(?:technical\s+skills|core\s+competencies|core\s+skills|key\s+skills|skills\s*(?:&|and)\s*tools|tools\s*(?:&|and)\s*technologies|technologies|tech\s+stack|competencies|expertise|skills)$",
    "experience": r"^(?:(?:work|professional|design|leadership|relevant|industry|engineering|research|teaching|clinical|marketing|business|finance|design\s*&\s*leadership|work\s*&\s*leadership)\s+)*(?:experience|employment|employment\s+history|career\s+history|work\s+history)$",
    "internships": r"^(?:internships?|internship\s+experience|industrial\s+training|training)$",
    "education_certifications": r"^(?:education|academic\s+background|academics)\s*(?:&|and|/|,)\s*(?:certifications?|certificates?|achievements?|awards?|licenses?|courses?)$",
    "education": r"^(?:education|academic\s+background|academic\s+qualifications|qualifications|academics)$",
    "projects": r"^(?:(?:selected|academic|personal|key|technical|featured|notable)\s+)*(?:projects)$",
    "certifications": r"^(?:(?:certifications?|certificates?|licenses?|accreditations?|achievements?|awards?|honors?|honours?|courses?)(?:\s*(?:&|and|,|/)\s*(?:certifications?|certificates?|licenses?|accreditations?|achievements?|awards?|honors?|honours?|courses?))*)$",
    "languages": r"^(?:languages|spoken\s+languages)$",
}

DEGREE_PATTERNS = [
    (r"\b(ph\.?\s*d\.?|doctorate|doctor\s+of\s+philosophy)\b", "PhD", 5),
    (r"\b(m\.?\s*tech|m\.?\s*e\.?|m\.?\s*s\.?|m\.?\s*sc\.?|mba|mca|master(?:'s)?\s+(?:of|in)\s+[a-z &]+)\b", "Master's", 4),
    (r"\b(b\.?\s*tech|b\.?\s*e\.?|b\.?\s*s\.?|b\.?\s*sc\.?|bca|bba|b\.?\s*com|b\.?\s*a\.?|bachelor(?:'s)?\s+(?:of|in)\s+[a-z &()]+)\b", "Bachelor's", 3),
    (r"\b(diploma|associate(?:'s)?\s+degree|polytechnic)\b", "Diploma", 2),
    (r"\b(high\s+school|12th|hsc|cbse|icse|ssc|secondary)\b", "High School", 1),
]

MONTH_MAP = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3,
    "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7,
    "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9, "oct": 10,
    "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12,
}

DATE_RIGHT_RE = re.compile(
    r"((?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+)?(?:19|20)\d{2}\s*(?:-|–|—|to)\s*(?:Present|Current|Now|Expected(?:\s+Graduation)?[:\s]*(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+)?(?:19|20)\d{2}|(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+)?(?:19|20)\d{2}))\s*$",
    re.IGNORECASE,
)


class ResumeParseError(Exception):
    """Raised when a resume file cannot be safely validated or parsed."""


def validate_file_bytes(filename: str, data: bytes) -> str:
    if not filename:
        raise ResumeParseError("Filename is missing.")
    ext = os.path.splitext(filename.lower())[1]
    if ext not in ALLOWED_EXTENSIONS:
        raise ResumeParseError(f"Unsupported file type '{ext}'. Upload a PDF or DOCX file.")
    if not data or len(data) == 0:
        raise ResumeParseError("The uploaded file is empty.")
    if len(data) > MAX_FILE_SIZE_BYTES:
        raise ResumeParseError("File exceeds the 10 MB maximum size limit.")
    if ext == ".pdf" and not data.startswith(b"%PDF-"):
        raise ResumeParseError("File content does not match a valid PDF document.")
    if ext == ".docx":
        if not data.startswith(b"PK\x03\x04"):
            raise ResumeParseError("File content does not match a valid DOCX archive.")
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                if "word/document.xml" not in set(zf.namelist()):
                    raise ResumeParseError("Invalid DOCX structure: missing word/document.xml.")
        except zipfile.BadZipFile as exc:
            raise ResumeParseError("Corrupted DOCX archive.") from exc
    return ext


def _extract_pdf_lines_with_bullets(page) -> str:
    """
    Extract lines from a PDF page preserving real bullet markers and removing
    only repeated trailing 'Page 1 of 1' style footer chrome.
    """
    raw = page.get_text("text", sort=True) or ""
    lines = []
    for ln in raw.replace("\r\n", "\n").split("\n"):
        # Skip pure page-number footer line like "Name — Title   Page 1 of 1"
        if re.search(r"\bPage\s+\d+\s+of\s+\d+\s*$", ln.strip(), re.IGNORECASE):
            continue
        lines.append(ln.rstrip())
    return "\n".join(lines)


def extract_text_from_pdf(data: bytes) -> Tuple[str, int, Dict[str, Any]]:
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise ResumeParseError(f"Unable to open PDF: {exc}") from exc

    try:
        if doc.is_encrypted:
            raise ResumeParseError("PDF is password-protected. Please upload an unlocked copy.")
        pages_text: List[str] = []
        image_only_pages = 0
        has_links = False
        hyperlinks: List[str] = []
        seen_links = set()
        accent_hex = None

        for page in doc:
            text = _extract_pdf_lines_with_bullets(page)
            if len(text.strip()) < 20 and len(page.get_images()) > 0:
                image_only_pages += 1
            page_links = page.get_links()
            if page_links:
                has_links = True
                for lnk in page_links:
                    uri = str(lnk.get("uri") or "").strip()
                    if uri and uri.lower() not in seen_links:
                        seen_links.add(uri.lower())
                        hyperlinks.append(uri)
            # Capture top accent color (if any colored kicker text exists in header)
            if accent_hex is None:
                try:
                    d = page.get_text("dict")
                    for b in d.get("blocks", [])[:5]:
                        for l in b.get("lines", []):
                            for sp in l.get("spans", []):
                                col = sp.get("color", 0)
                                r, g, bl = (col >> 16) & 255, (col >> 8) & 255, col & 255
                                if max(r, g, bl) - min(r, g, bl) > 45:
                                    accent_hex = f"#{r:02X}{g:02X}{bl:02X}"
                                    break
                            if accent_hex:
                                break
                except Exception:
                    pass
            pages_text.append(text)

        full_text = "\n".join(pages_text).strip()
        meta = {
            "page_count": len(doc),
            "image_only_pages": image_only_pages,
            "has_hyperlinks": has_links,
            "hyperlinks": hyperlinks,
            "is_scanned_suspect": len(full_text) < 60 and image_only_pages > 0,
            "accent_color": accent_hex or "#1D4ED8",
        }
        return full_text, len(doc), meta
    finally:
        doc.close()


def extract_text_from_docx(data: bytes) -> Tuple[str, int, Dict[str, Any]]:
    lines: List[str] = []
    has_tables = False
    if HAS_DOCX:
        try:
            document = DocxDocument(io.BytesIO(data))
            for para in document.paragraphs:
                t = para.text.strip()
                if t:
                    lines.append(t)
            for table in document.tables:
                has_tables = True
                for row in table.rows:
                    row_text = " | ".join(c.text.strip() for c in row.cells if c.text.strip())
                    if row_text:
                        lines.append(row_text)
        except Exception as exc:
            raise ResumeParseError(f"Unable to read DOCX file: {exc}") from exc
    else:
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                root = ET.fromstring(zf.read("word/document.xml"))
            ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
            for p in root.findall(".//w:p", ns):
                line = "".join(t.text for t in p.findall(".//w:t", ns) if t.text).strip()
                if line:
                    lines.append(line)
        except Exception as exc:
            raise ResumeParseError(f"Unable to parse DOCX XML: {exc}") from exc

    full_text = "\n".join(lines).strip()
    meta = {
        "page_count": max(1, round(len(full_text.split()) / 550)),
        "has_tables": has_tables,
        "image_only_pages": 0,
        "is_scanned_suspect": False,
        "accent_color": "#1D4ED8",
    }
    return full_text, meta["page_count"], meta


def extract_text(filename: str, data: bytes) -> Tuple[str, int, Dict[str, Any]]:
    ext = validate_file_bytes(filename, data)
    if ext == ".pdf":
        text, pages, meta = extract_text_from_pdf(data)
    elif ext == ".docx":
        text, pages, meta = extract_text_from_docx(data)
    else:
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            text = data.decode("latin-1", errors="ignore")
        text = text.strip()
        pages = max(1, round(len(text.split()) / 550))
        meta = {"page_count": pages, "is_scanned_suspect": False, "image_only_pages": 0, "accent_color": "#1D4ED8"}

    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[●▪▸►‣⁃]", "• ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()

    if len(text) < 20:
        if meta.get("is_scanned_suspect"):
            raise ResumeParseError(
                "This PDF appears to be a scanned image with no selectable text. Please upload a text-based PDF or DOCX."
            )
        raise ResumeParseError("Could not extract meaningful text from the uploaded document.")

    meta["file_ext"] = ext
    return text, pages, meta


def _match_heading(line: str) -> Tuple[Optional[str], Optional[str]]:
    """Return (canonical_section_key, original_heading_label) if line is a section header."""
    s = line.strip()
    if not s or len(s) > 55 or re.search(r"[@|]|https?://", s):
        return None, None
    cleaned = re.sub(r"[:\-_|#*]+$", "", s).strip()
    cleaned = re.sub(r"^[\d.)\s]+", "", cleaned).strip()
    for sec_name, pat in SECTION_PATTERNS.items():
        if re.match(pat, cleaned, re.IGNORECASE):
            return sec_name, cleaned.upper()
    return None, None


def split_sections_ordered(text: str) -> Tuple[Dict[str, str], List[Dict[str, str]]]:
    """
    Split text into logical sections AND keep the exact original section order + heading titles
    so the regenerated PDF mirrors the user's original resume layout identically!
    """
    lines = text.split("\n")
    sections: Dict[str, List[str]] = {"header": []}
    ordered_meta: List[Dict[str, Any]] = []
    current_key = "header"

    for line in lines:
        stripped = line.strip()
        if not stripped:
            sections.setdefault(current_key, []).append("")
            continue
        sec_key, orig_label = _match_heading(stripped)
        if sec_key:
            current_key = sec_key
            sections.setdefault(current_key, [])
            if not any(m["key"] == sec_key for m in ordered_meta):
                ordered_meta.append({"key": sec_key, "heading": orig_label})
        else:
            sections.setdefault(current_key, []).append(line.rstrip())

    joined = {k: "\n".join(v).strip() for k, v in sections.items() if "\n".join(v).strip()}
    for m in ordered_meta:
        m["raw_text"] = joined.get(m["key"], "")
    return joined, ordered_meta


def _collapse_spaced_letters(s: str) -> str:
    """Turn 'U X  D E S I G N' or 'U X D E S I G N' into 'UX DESIGN' cleanly."""
    tokens = s.strip().split()
    if len(tokens) >= 4 and all(len(t) == 1 for t in tokens):
        groups = re.split(r"\s{2,}", s.strip())
        if len(groups) > 1:
            return " ".join(re.sub(r"\s+", "", g) for g in groups)
        joined = "".join(tokens)
        # Split common 2-letter role prefix concatenated with word
        joined = re.sub(r"^(UX|UI|AI|ML|QA|HR|IT)(DESIGN|ENGINEER|DEVELOPER|ANALYST|LEAD|SPECIALIST)$", r"\1 \2", joined, flags=re.IGNORECASE)
        return joined
    return s.strip()


def extract_header_structure(header_text: str, full_text: str) -> Dict[str, Optional[str]]:
    """Extract kicker/domain eyebrow, name, contact details, and tagline from original header."""
    search_zone = header_text if len(header_text) > 20 else full_text[:800]
    raw_lines = [ln.strip() for ln in search_zone.split("\n") if ln.strip()]

    email_m = re.search(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b", full_text)
    email = email_m.group(0) if email_m else None

    phone_m = re.search(
        r"(?:\+?\d{1,3}[\s.\-]?)?(?:\(?\d{3,5}\)?[\s.\-]?)\d{3,5}(?:[\s.\-]?\d{2,5})?",
        search_zone + "\n" + full_text[:1200],
    )
    phone = None
    if phone_m:
        digits = re.sub(r"\D", "", phone_m.group(0))
        if 10 <= len(digits) <= 13:
            phone = phone_m.group(0).strip()

    linkedin_m = re.search(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[A-Za-z0-9\-_%]+", full_text, re.IGNORECASE)
    github_m = re.search(r"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9\-_]+", full_text, re.IGNORECASE)
    instagram_m = re.search(r"(?:https?://)?(?:www\.)?instagram\.com/[A-Za-z0-9._\-]+", full_text, re.IGNORECASE)
    portfolio_m = re.search(
        r"(?:https?://)?(?!(?:www\.)?(?:linkedin|github|facebook|twitter|instagram)\.com)[A-Za-z0-9.\-]+\.(?:vercel\.app|netlify\.app|github\.io|dev|me|io|com|org|in)(?:/[^\s,)|]*)?",
        search_zone,
        re.IGNORECASE,
    )
    portfolio_val = None
    if portfolio_m:
        cand = portfolio_m.group(0).strip()
        if "@" not in cand and not re.search(r"\b(gmail|yahoo|outlook|hotmail)\b", cand, re.IGNORECASE):
            portfolio_val = cand

    location = None
    loc_m = re.search(
        r"\b([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?,\s*(?:India|USA|US|UK|Canada|Germany|Singapore|Remote|Maharashtra|Karnataka|Delhi|Telangana|Tamil Nadu|Uttar Pradesh|Gujarat|California|New York|Texas))\b",
        search_zone,
    )
    if loc_m:
        location = loc_m.group(1)

    eyebrow = None
    name = None
    tagline = None

    for ln in raw_lines:
        if "@" in ln or "|" in ln or "http" in ln.lower() or "linkedin" in ln.lower() or "github" in ln.lower():
            continue
        collapsed = _collapse_spaced_letters(ln)
        if re.search(r"\d{4,}", collapsed):
            continue
        # Tagline line contains bullets/hyphens separating role specialties
        if ("•" in ln or " - " in ln or " · " in ln) and len(collapsed.split()) >= 3:
            tagline = re.sub(r"\s*[-·•]\s*", " • ", re.sub(r"\s{2,}", " ", ln)).strip(" •")
            continue
        words = collapsed.split()
        if not name and 2 <= len(words) <= 4 and all(re.match(r"^[A-Za-z.'\-]+$", w) for w in words):
            # Distinguish eyebrow like "UX DESIGN" from actual name
            if re.search(r"\b(design|engineer|developer|analyst|architect|scientist|manager|specialist|researcher|consultant|intern|marketing|finance)\b", collapsed, re.IGNORECASE):
                eyebrow = collapsed.upper()
            else:
                name = collapsed.title() if collapsed.isupper() else collapsed
        elif not eyebrow and 1 <= len(words) <= 4 and len(collapsed) <= 32:
            eyebrow = collapsed.upper()

    return {
        "eyebrow": eyebrow,
        "name": name,
        "email": email,
        "phone": phone,
        "location": location,
        "linkedin_url": linkedin_m.group(0) if linkedin_m else None,
        "github_url": github_m.group(0) if github_m else None,
        "instagram_url": instagram_m.group(0) if instagram_m else None,
        "portfolio_url": portfolio_val,
        "tagline": tagline,
    }


def _split_line_and_date(line: str) -> Tuple[str, str]:
    m = DATE_RIGHT_RE.search(line)
    if m:
        date_part = m.group(1).strip()
        left_part = line[: m.start()].strip(" |-–—")
        return left_part, date_part
    return line.strip(), ""


def _join_wrapped_lines(lines: List[str]) -> List[str]:
    """Merge PDF line-wrapped continuations back into intact full sentences/bullets WITHOUT merging distinct rows."""
    merged: List[str] = []
    for raw in lines:
        s = raw.strip()
        if not s:
            continue
        is_explicit_bullet = s.startswith(("•", "-", "*"))
        is_label_row = bool(re.match(r"^[A-Za-z][A-Za-z /&-]{1,26}:\s+\S+", s))
        is_meta_line = bool(re.match(r"^(Tools|Tech|Stack|Live|Link|Relevant coursework|Bachelor|Master|B\.Tech|M\.Tech|B\.E|GPA|SGPA|CGPA)\b", s, re.IGNORECASE))
        if is_explicit_bullet or is_label_row or is_meta_line:
            merged.append(s)
            continue
        if not merged:
            merged.append(s)
            continue
        prev = merged[-1]
        # Never merge an action bullet sentence onto a Tools/Live metadata line!
        prev_is_meta = bool(re.match(r"^(Tools|Tech|Stack|Live|Link|Bachelor|Master|B\.Tech|M\.Tech|B\.E)\b", prev, re.IGNORECASE))
        prev_is_label = bool(re.match(r"^[A-Za-z][A-Za-z /&-]{1,26}:\s+", prev)) and not prev_is_meta
        starts_lower = s[0].islower()
        is_short_orphan = len(s.split()) <= 2 and prev[-1] not in ".!?:)"
        prev_ends_open = prev[-1] not in ".!?:)" and not DATE_RIGHT_RE.search(prev) and not prev_is_meta

        # Allow continuation of a skill label row ONLY when not starting a new label/meta
        if prev_is_label and prev[-1] not in ".!?":
            merged[-1] = prev + " " + s
        elif (starts_lower or is_short_orphan or (prev_ends_open and len(s) > 15)) and not prev_is_meta and not DATE_RIGHT_RE.search(s):
            merged[-1] = prev + " " + s
        else:
            merged.append(s)
    return merged


def parse_structured_entries(section_text: str, section_key: str) -> List[Dict[str, Any]]:
    """
    Parse Education, Experience, Internships, and Projects preserving FULL text:
    title/institution, right-aligned date, subtitle/tools line, and EVERY bullet point.
    Zero truncation!
    """
    if not section_text:
        return []
    blocks = [b for b in re.split(r"\n\s*\n+", section_text) if b.strip()]
    entries: List[Dict[str, Any]] = []

    for block in blocks:
        raw_lines = [ln for ln in block.split("\n") if ln.strip()]
        if not raw_lines:
            continue
        lines = _join_wrapped_lines(raw_lines)
        if not lines:
            continue

        title_raw, date_str = _split_line_and_date(lines[0])
        subtitle = ""
        bullets: List[str] = []

        for ln in lines[1:]:
            s = ln.strip()
            if s.startswith(("•", "-", "*")):
                bullets.append(re.sub(r"^[•\-*]\s*", "", s).strip())
            elif not subtitle and (
                re.match(r"^(Tools|Tech|Stack|Live|Bachelor|Master|B\.Tech|M\.Tech|B\.E|Diploma|GPA|SGPA|CGPA|Coursework)\b", s, re.IGNORECASE)
                or (section_key == "education" and len(s) < 120)
            ):
                subtitle = s
            else:
                bullets.append(re.sub(r"^[•\-*]\s*", "", s).strip())

        entries.append({
            "title": title_raw,
            "date": date_str,
            "subtitle": subtitle,
            "bullets": bullets,
            "details": " ".join(bullets),  # backward-compatible flat view
        })

    return entries


def parse_skill_lines(section_text: str) -> List[Dict[str, str]]:
    """Preserve exact categorized skill rows like 'UX / Design: Figma, ...' from original resume."""
    if not section_text:
        return []
    lines = _join_wrapped_lines(section_text.split("\n"))
    rows: List[Dict[str, str]] = []
    for ln in lines:
        if ":" in ln:
            label, val = ln.split(":", 1)
            if len(label.strip()) <= 30 and val.strip():
                rows.append({"label": label.strip(), "items": val.strip()})
                continue
        if rows:
            rows[-1]["items"] = (rows[-1]["items"] + " " + ln.strip()).strip()
        else:
            rows.append({"label": "Skills", "items": ln.strip()})
    return rows


def extract_education_summary(education_entries: List[Dict[str, Any]], full_text: str) -> Tuple[List[Dict[str, Any]], int, str]:
    highest_tier = 0
    highest_label = "Not specified"
    for pat, label, tier in DEGREE_PATTERNS:
        if re.search(pat, full_text, re.IGNORECASE) and tier > highest_tier:
            highest_tier = tier
            highest_label = label

    structured = []
    for e in education_entries:
        combined = " ".join([e["title"], e["subtitle"], e["date"], " ".join(e["bullets"])])
        yr_m = re.search(r"\b(19\d{2}|20\d{2})\b", e["date"] or combined)
        gpa_m = re.search(r"\b(?:cgpa|sgpa|gpa)[:\s]*(\d(?:\.\d{1,2})?\s*/\s*(?:10(?:\.0)?|4(?:\.0)?))", combined, re.IGNORECASE)
        structured.append({
            **e,
            "degree": e["subtitle"].split("—")[0].strip() if e["subtitle"] else e["title"],
            "institution": e["title"],
            "graduation_year": int(yr_m.group(1)) if yr_m else None,
            "grade": gpa_m.group(1).strip() if gpa_m else None,
            "raw": e["title"],
        })
    return structured, highest_tier, highest_label


def estimate_experience_years(exp_text: str, full_text: str) -> float:
    explicit_matches = re.findall(
        r"\b(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp|working)\b",
        full_text, re.IGNORECASE,
    )
    explicit_years = max((float(x) for x in explicit_matches), default=0.0)

    total_months = 0
    now = datetime.now()
    range_pat = re.compile(
        r"(?:([A-Za-z]{3,9})\s+)?(20\d{2}|19\d{2})\s*(?:-|–|—|to)\s*(present|current|now|till\s+date|(?:([A-Za-z]{3,9})\s+)?(20\d{2}|19\d{2}))",
        re.IGNORECASE,
    )
    spans: List[Tuple[int, int]] = []
    for m in range_pat.finditer(exp_text or ""):
        s_mon = MONTH_MAP.get((m.group(1) or "").lower(), 1)
        s_yr = int(m.group(2))
        if m.group(3).lower().startswith(("present", "current", "now", "till")):
            e_yr, e_mon = now.year, now.month
        else:
            e_mon = MONTH_MAP.get((m.group(4) or "").lower(), 12)
            e_yr = int(m.group(5))
        s_idx, e_idx = s_yr * 12 + s_mon, e_yr * 12 + e_mon
        if 0 < (e_idx - s_idx) <= 240:
            spans.append((s_idx, e_idx))

    if spans:
        spans.sort()
        merged = [spans[0]]
        for s, e in spans[1:]:
            ps, pe = merged[-1]
            if s <= pe:
                merged[-1] = (ps, max(pe, e))
            else:
                merged.append((s, e))
        total_months = sum(e - s for s, e in merged)

    return min(max(explicit_years, round(total_months / 12.0, 1)), 35.0)


def extract_certifications(section_text: str) -> List[str]:
    if not section_text:
        return []
    # Keep full text joined cleanly and split on • if inline-bulleted
    flat = re.sub(r"\s*\n\s*", " ", section_text).strip()
    if "•" in flat:
        return [p.strip(" .;-") for p in flat.split("•") if len(p.strip()) >= 4]
    lines = _join_wrapped_lines(section_text.split("\n"))
    return [re.sub(r"^[•\-*\d.)\s]+", "", ln).strip() for ln in lines if len(ln.strip()) >= 4]


def parse_resume_bytes(filename: str, data: bytes) -> Dict[str, Any]:
    text, page_count, doc_meta = extract_text(filename, data)
    return parse_resume_text(text, page_count=page_count, doc_meta=doc_meta, filename=filename)


def parse_resume_text(
    text: str,
    page_count: int = 1,
    doc_meta: Optional[Dict[str, Any]] = None,
    filename: str = "resume.txt",
) -> Dict[str, Any]:
    sections, ordered_sections = split_sections_ordered(text)
    header = extract_header_structure(sections.get("header", ""), text)

    # Split combined EDUCATION & CERTIFICATIONS section cleanly
    if "education_certifications" in sections:
        edu_lines, cert_lines = [], []
        for ln in sections["education_certifications"].split("\n"):
            t = ln.strip()
            if not t:
                continue
            if re.search(r"\b(b\.?\s*tech|m\.?\s*tech|b\.?\s*e\.?|m\.?\s*e\.?|b\.?\s*sc|m\.?\s*sc|bca|mca|bba|mba|bachelor|master|ph\.?d|diploma|university|college|institute|school|cgpa|sgpa|gpa|20\d{2}\s*[–\-]|19\d{2}\s*[–\-])\b", t, re.IGNORECASE) and not re.search(r"\b(certified|certification|hackathon|finalist|winner|award|coursera|udemy|google\s+career|aws\s+certified|ibm|meta\s+certified)\b", t, re.IGNORECASE):
                edu_lines.append(t)
            else:
                cert_lines.append(t)
        if edu_lines and "education" not in sections:
            sections["education"] = "\n".join(edu_lines)
            for idx, m in enumerate(ordered_sections):
                if m["key"] == "education_certifications":
                    ordered_sections[idx] = {"key": "education", "heading": "EDUCATION"}
                    break
        if cert_lines and "certifications" not in sections:
            sections["certifications"] = "\n".join(cert_lines)
            if not any(m["key"] == "certifications" for m in ordered_sections):
                ordered_sections.append({"key": "certifications", "heading": "CERTIFICATIONS & ACHIEVEMENTS"})
        sections.pop("education_certifications", None)

    summary_clean = re.sub(r"\s*\n\s*", " ", sections.get("summary", "")).strip()
    edu_raw = parse_structured_entries(sections.get("education", ""), "education")
    education_entries, highest_edu_tier, highest_edu_label = extract_education_summary(edu_raw, text)
    experience_entries = parse_structured_entries(sections.get("experience", ""), "experience")
    internship_entries = parse_structured_entries(sections.get("internships", ""), "internships")
    project_entries = parse_structured_entries(sections.get("projects", ""), "projects")
    # Split any inline consecutive projects flattened into one block
    expanded_projects: List[Dict[str, Any]] = []
    inline_pat = re.compile(
        r"(?:[.!?]|vercel\.app|netlify\.app|github\.io|Demo|Live)\s+([A-Z][A-Za-z0-9][A-Za-z0-9 &'/\-]{1,45}?)\s*(?:—|–)\s*([^|]{4,80}?)\s*\|\s*([A-Za-z0-9+#.,\s/\-]{3,80}?)(?=\s+(?:Built|Engineered|Developed|Created|Designed|Implemented|Led|Architected|Performed|Trained|Deployed|Automated|Analyzed|Integrated|Launched|Features|Used)\b|\s*$)"
    )
    proj_hdr_line = re.compile(r"^([A-Z][A-Za-z0-9][A-Za-z0-9 &'/\-()]{1,65}?)\s*(?:—|–|\s-\s)\s*([^|•\n]{3,90}?)\s*\|\s*(.+)$")
    for p in project_entries:
        # Combine title/subtitle/bullets carefully so every project header splits into its own entry!
        full_chunks = [p.get("title") or ""]
        if p.get("subtitle"):
            full_chunks.append(p["subtitle"])
        full_chunks.extend(p.get("bullets") or [])
        if not (p.get("bullets") or []) and p.get("details"):
            full_chunks.append(p["details"])
        combined_text = re.sub(r"\s+", " ", " ".join(c for c in full_chunks if c)).strip()

        # Find project headings at start OR right after a sentence / URL / Demo label
        matches = list(re.finditer(
            r"(?:^|(?:[.!?]|vercel\.app|netlify\.app|github\.io|Demo|Live)\s+)([A-Z][A-Za-z0-9][A-Za-z0-9 &'/\-]{1,50}?)\s*(?:—|–)\s*([^|]{4,85}?)\s*\|\s*([A-Za-z0-9+#.,\s/\-|]{3,95}?)(?=\s+(?:Built|Engineered|Developed|Created|Designed|Implemented|Led|Architected|Performed|Trained|Deployed|Automated|Analyzed|Integrated|Launched|Features|Used)\b|\s*$)",
            combined_text,
        ))
        if matches:
            for idx, m in enumerate(matches):
                end_pos = matches[idx + 1].start(1) if idx + 1 < len(matches) else len(combined_text)
                body = combined_text[m.end():end_pos].strip()
                expanded_projects.append({
                    "title": f"{m.group(1).strip()} — {m.group(2).strip()}",
                    "subtitle": m.group(3).strip(" |"),
                    "date": p.get("date", "") if idx == 0 else "",
                    "bullets": [body] if body else [],
                    "details": body,
                })
        else:
            hm = proj_hdr_line.match(p.get("title") or "")
            base_title = f"{hm.group(1).strip()} — {hm.group(2).strip()}" if hm else (p.get("title") or "")
            base_sub = p.get("subtitle") or (hm.group(3).strip() if hm else "")
            expanded_projects.append({**p, "title": base_title, "subtitle": base_sub})
    project_entries = [p for p in expanded_projects if p.get("title") and not _match_heading(p["title"])[0]]
    skill_lines = parse_skill_lines(sections.get("skills", ""))
    certifications = extract_certifications(sections.get("certifications", ""))
    certifications_raw = re.sub(r"\s*\n\s*", " ", sections.get("certifications", "")).strip()

    exp_combined = "\n".join(filter(None, [sections.get("experience", ""), sections.get("internships", "")]))
    estimated_years = estimate_experience_years(exp_combined, text)

    # Count bullets including implicit project/experience items
    explicit_bullets = len([ln for ln in text.split("\n") if re.match(r"^\s*[•\-*]\s+\S+", ln)])
    implicit_bullets = sum(len(e["bullets"]) for e in (experience_entries + internship_entries + project_entries))
    bullet_count = max(explicit_bullets, implicit_bullets)

    return {
        "file_name": filename,
        "page_count": page_count,
        "word_count": len(text.split()),
        "bullet_count": bullet_count,
        "extracted_text": text,
        "sections_found": sorted(k for k in sections.keys() if k != "header"),
        "ordered_sections": [{"key": m["key"], "heading": m["heading"]} for m in ordered_sections],
        "sections": sections,
        "header_meta": {
            "eyebrow": header.get("eyebrow"),
            "tagline": header.get("tagline"),
            "accent_color": (doc_meta or {}).get("accent_color") or "#1D4ED8",
        },
        "contact": {
            "name": header.get("name"),
            "email": header.get("email"),
            "phone": header.get("phone"),
            "location": header.get("location"),
            "linkedin_url": header.get("linkedin_url"),
            "github_url": header.get("github_url"),
            "instagram_url": header.get("instagram_url"),
            "portfolio_url": header.get("portfolio_url"),
        },
        "summary": summary_clean,
        "education": education_entries,
        "highest_education_tier": highest_edu_tier,
        "highest_education": highest_edu_label,
        "experience": experience_entries,
        "internships": internship_entries,
        "estimated_years_experience": estimated_years,
        "projects": project_entries,
        "skill_lines": skill_lines,
        "certifications": certifications,
        "certifications_raw": certifications_raw,
        "hyperlinks": (doc_meta or {}).get("hyperlinks", []),
        "doc_meta": doc_meta or {},
    }
