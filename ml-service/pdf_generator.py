"""
Structured PDF Generator (ReportLab Platypus)
1. `build_analysis_report_pdf`: Full Resume Readiness Report PDF (Bolivian Beauty accents).
2. `build_edited_resume_pdf`: STRICTLY PURE BLACK & WHITE, single-page, recruiter-ready PDF:
   - NO job-profile eyebrow on top of the resume
   - Exact original sections, order, headings, right-aligned dates, subtitles, bullets, skills, certs
   - Researched ATS-standard keywords integrated honestly from the candidate's own real evidence
   - 2-Pass Vertical Space Balancing + Equal Uniform Indentation so the page fills ~91–96% evenly
     with NO awkward empty bottom gap, NO overlapping text, NO missing data, NO cut-off lines!
"""
from __future__ import annotations

import io
import re
from typing import Any, Dict, List, Optional, Tuple
from xml.sax.saxutils import escape as xml_escape

import pymupdf
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch, mm
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from keyword_taxonomy import enrich_skill_lines_honestly, polish_bullet_with_keywords

# Analysis Report Palette (Bolivian Beauty — used ONLY for the report PDF, NOT the resume PDF!)
PLUM = colors.HexColor("#371E3B")
CERULEAN = colors.HexColor("#4B7B8F")
SAGE = colors.HexColor("#97BAB3")
SAGE_SOFT = colors.HexColor("#E8F2EF")
SAND = colors.HexColor("#F0E3B7")
SAND_SOFT = colors.HexColor("#FAF6E9")
CRIMSON = colors.HexColor("#B42318")
AMBER = colors.HexColor("#B54708")
BORDER = colors.HexColor("#D8CFC0")
TEXT_DARK = colors.HexColor("#111827")
TEXT_MUTED = colors.HexColor("#4B5563")
WHITE = colors.white

# Pure Black & White Resume Palette (ZERO color!)
BW_BLACK = colors.HexColor("#000000")
BW_DARK = colors.HexColor("#1A1A1A")
BW_MUTED = colors.HexColor("#3F3F3F")
BW_RULE = colors.HexColor("#000000")
BW_LIGHT_RULE = colors.HexColor("#9A9A9A")


def _normalize_href(url: str) -> str:
    u = str(url or "").strip()
    if not u:
        return ""
    if u.startswith(("http://", "https://", "mailto:", "tel:")):
        return u
    return "https://" + u


def _linkify_inline(text: str) -> str:
    """Escape text for ReportLab XML and turn emails, web URLs, and Live domains into clickable black/white links."""
    pat = re.compile(
        r"(\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b|"
        r"https?://[^\s,)|]+|"
        r"(?:www\.)?(?:linkedin|github|instagram)\.com/[A-Za-z0-9._\-/%]+|"
        r"\b[A-Za-z0-9][A-Za-z0-9\-]*\.(?:vercel\.app|netlify\.app|github\.io|dev|me|io)(?:/[^\s,)|]*)?)",
        re.IGNORECASE,
    )
    out: List[str] = []
    pos = 0
    for m in pat.finditer(str(text or "")):
        out.append(_safe(text[pos : m.start()]))
        raw_token = m.group(0)
        token = raw_token.rstrip(".,;:!?")
        trailing = raw_token[len(token):]
        if "@" in token:
            href = f"mailto:{token}"
        else:
            href = _normalize_href(token)
        out.append(f'<link href="{_safe(href)}" color="#000000"><u>{_safe(token)}</u></link>{_safe(trailing)}')
        pos = m.end()
    out.append(_safe(str(text or "")[pos:]))
    return "".join(out)


def _format_contact_bar_html(contact: Dict[str, Any]) -> str:
    """Format centered contact line with clickable mailto:, tel:, GitHub, LinkedIn, Instagram & Portfolio links."""
    parts: List[str] = []
    loc = (contact.get("location") or "").strip()
    if loc:
        parts.append(_safe(loc))
    phone = (contact.get("phone") or "").strip()
    if phone:
        tel_digits = re.sub(r"[^\d+]", "", phone)
        parts.append(f'<link href="tel:{_safe(tel_digits)}" color="#000000"><u>{_safe(phone)}</u></link>')
    email = (contact.get("email") or "").strip()
    if email:
        parts.append(f'<link href="mailto:{_safe(email)}" color="#000000"><u>{_safe(email)}</u></link>')
    for k in ("github_url", "linkedin_url", "instagram_url", "portfolio_url"):
        val = (contact.get(k) or "").strip()
        if val:
            href = _normalize_href(val)
            parts.append(f'<link href="{_safe(href)}" color="#000000"><u>{_safe(val)}</u></link>')
    return " &nbsp;|&nbsp; ".join(parts)


def _safe(text: Any) -> str:
    if text is None:
        return ""
    s = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", str(text))
    return xml_escape(s.strip())


def _make_score_bar_table(pct: float, width: float = 1.45 * inch, height: float = 7) -> Table:
    clamped = max(0.0, min(100.0, float(pct or 0.0)))
    fill_color = SAGE if clamped >= 75 else (CERULEAN if clamped >= 50 else colors.HexColor("#D99B26"))
    if clamped <= 0.5:
        t = Table([[""]], colWidths=[width], rowHeights=[height])
        t.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), SAND)]))
        return t
    if clamped >= 99.5:
        t = Table([[""]], colWidths=[width], rowHeights=[height])
        t.setStyle(TableStyle([("BACKGROUND", (0, 0), (0, 0), fill_color)]))
        return t
    fw = max(0.01, width * (clamped / 100.0))
    t = Table([["", ""]], colWidths=[fw, max(0.01, width - fw)], rowHeights=[height])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, 0), fill_color),
        ("BACKGROUND", (1, 0), (1, 0), SAND_SOFT),
        ("BOX", (0, 0), (-1, -1), 0.4, BORDER),
        ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    return t


def _add_page_footer(canvas, doc, label: str):
    canvas.saveState()
    w, _ = A4
    canvas.setStrokeColor(BORDER)
    canvas.setLineWidth(0.5)
    canvas.line(doc.leftMargin, 12 * mm, w - doc.rightMargin, 12 * mm)
    canvas.setFont("Helvetica", 7.5)
    canvas.setFillColor(TEXT_MUTED)
    canvas.drawString(doc.leftMargin, 8 * mm, label)
    canvas.drawRightString(w - doc.rightMargin, 8 * mm, f"Page {doc.page}")
    canvas.restoreState()


def build_analysis_report_pdf(
    resume_meta: Dict[str, Any],
    parsed: Dict[str, Any],
    ats: Dict[str, Any],
    skills: List[Dict[str, Any]],
    top_matches: Optional[List[Dict[str, Any]]] = None,
    model_metrics: Optional[Dict[str, Any]] = None,
) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=16 * mm, rightMargin=16 * mm, topMargin=15 * mm, bottomMargin=18 * mm,
        title=f"Resume Readiness Report - {resume_meta.get('file_name', 'Resume')}",
        author="KRONA Career Architecture",
    )
    usable_w = doc.width

    s_kicker = ParagraphStyle("kicker", fontName="Helvetica-Bold", fontSize=8, leading=11, textColor=CERULEAN)
    s_title = ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=20, leading=24, textColor=PLUM, spaceAfter=4)
    s_sub = ParagraphStyle("sub", fontName="Helvetica", fontSize=9.2, leading=13, textColor=TEXT_MUTED)
    s_h2 = ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=12, leading=16, textColor=PLUM, spaceBefore=11, spaceAfter=5)
    s_body = ParagraphStyle("body", fontName="Helvetica", fontSize=8.9, leading=12.8, textColor=TEXT_DARK)
    s_small = ParagraphStyle("small", fontName="Helvetica", fontSize=7.9, leading=11, textColor=TEXT_MUTED)
    s_bold = ParagraphStyle("bold", fontName="Helvetica-Bold", fontSize=8.9, leading=12, textColor=PLUM)
    s_score_big = ParagraphStyle("scorebig", fontName="Helvetica-Bold", fontSize=28, leading=32, textColor=SAND, alignment=TA_CENTER)
    s_score_cap = ParagraphStyle("scorecap", fontName="Helvetica", fontSize=7.8, leading=10, textColor=SAGE_SOFT, alignment=TA_CENTER)

    story: List[Any] = []
    ribbon = Table([["", "", "", "", ""]], colWidths=[usable_w / 5] * 5, rowHeights=[5])
    ribbon.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, 0), SAND),
        ("BACKGROUND", (1, 0), (1, 0), SAGE),
        ("BACKGROUND", (2, 0), (2, 0), colors.HexColor("#6D9DB1")),
        ("BACKGROUND", (3, 0), (3, 0), colors.HexColor("#716893")),
        ("BACKGROUND", (4, 0), (4, 0), PLUM),
        ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))
    story.append(ribbon)
    story.append(Spacer(1, 10))

    contact = parsed.get("contact") or {}
    cand_name = contact.get("name") or resume_meta.get("candidate_name") or "Candidate"
    score_val = float(ats.get("ats_readiness_score", resume_meta.get("ats_readiness_score", 0)) or 0)
    dom = (ats.get("domain_prediction") or {}).get("predicted_domain") or resume_meta.get("predicted_domain") or "General"

    header_tbl = Table([[[
        Paragraph("KRONA  •  RESUME READINESS REPORT", s_kicker),
        Spacer(1, 3),
        Paragraph(_safe(cand_name), s_title),
        Paragraph(
            f"File: <b>{_safe(resume_meta.get('file_name', 'resume'))}</b> &nbsp;|&nbsp; Best-fit area: <b>{_safe(dom)}</b><br/>"
            f"Rating: <b>{_safe(ats.get('readiness_band', 'Evaluated'))}</b> &nbsp;|&nbsp; "
            f"Checklist: <b>{ats.get('rubric_score', '—')}</b> &nbsp;|&nbsp; Model estimate: <b>{ats.get('ml_predicted_score', '—')}</b>",
            s_sub,
        ),
    ], [
        Paragraph(f"{score_val:.1f}", s_score_big),
        Paragraph("OUT OF 100<br/>EST. READINESS", s_score_cap),
    ]]], colWidths=[usable_w - 1.45 * inch, 1.45 * inch])
    header_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, 0), SAND_SOFT), ("BACKGROUND", (1, 0), (1, 0), PLUM),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (0, 0), 14), ("RIGHTPADDING", (0, 0), (0, 0), 12),
        ("TOPPADDING", (0, 0), (-1, -1), 11), ("BOTTOMPADDING", (0, 0), (-1, -1), 11),
        ("BOX", (0, 0), (-1, -1), 0.75, BORDER),
    ]))
    story.append(header_tbl)
    story.append(Spacer(1, 8))

    disc = Table([[Paragraph(
        "<b>Note:</b> " + _safe(ats.get("disclaimer") or "Estimated readiness score generated locally. Not an official commercial ATS score."),
        s_small,
    )]], colWidths=[usable_w])
    disc.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), SAGE_SOFT), ("BOX", (0, 0), (-1, -1), 0.5, SAGE),
        ("LEFTPADDING", (0, 0), (-1, -1), 10), ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(disc)

    story.append(Paragraph("1. Seven-Category Score Breakdown", s_h2))
    bd_rows = [[
        Paragraph("<b>Category</b>", s_bold), Paragraph("<b>Score</b>", s_bold),
        Paragraph("<b>Visual</b>", s_bold), Paragraph("<b>Summary</b>", s_bold),
    ]]
    for b in ats.get("breakdown") or []:
        bd_rows.append([
            Paragraph(_safe(b.get("label")), s_body),
            Paragraph(f"<b>{b.get('score')}</b> / {b.get('max_score')}", s_body),
            _make_score_bar_table(float(b.get("percentage", 0)), width=1.4 * inch, height=7),
            Paragraph(_safe(b.get("note")), s_small),
        ])
    bd_tbl = Table(bd_rows, colWidths=[1.38 * inch, 0.85 * inch, 1.54 * inch, usable_w - 3.77 * inch], repeatRows=1)
    bd_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), SAND), ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 7), ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 5.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5.5),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [WHITE, SAND_SOFT]),
    ]))
    story.append(bd_tbl)

    story.append(Paragraph("2. Recognized Skills", s_h2))
    tech = [s.get("skill_name") for s in skills if str(s.get("category", "")).lower() != "soft skills"]
    soft = [s.get("skill_name") for s in skills if str(s.get("category", "")).lower() == "soft skills"]
    sk_tbl = Table([
        [Paragraph("<b>Technical &amp; Job Skills</b>", s_bold), Paragraph(_safe(", ".join(tech) if tech else "None matched."), s_body)],
        [Paragraph("<b>People &amp; Soft Skills</b>", s_bold), Paragraph(_safe(", ".join(soft) if soft else "None detected."), s_body)],
    ], colWidths=[1.75 * inch, usable_w - 1.75 * inch])
    sk_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), SAGE_SOFT), ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 8), ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(sk_tbl)

    suggestions = ats.get("suggestions") or []
    story.append(Paragraph("3. Editing Advice: What to Edit &amp; Why", s_h2))
    if not suggestions:
        story.append(Paragraph("Your resume satisfies all core structural checks.", s_body))
    else:
        for idx, sug in enumerate(suggestions, start=1):
            prio = str(sug.get("priority", "Medium"))
            prio_color = CRIMSON if prio == "High" else (AMBER if prio == "Medium" else CERULEAN)
            parts = [
                Paragraph(f"<b>{idx}. {_safe(sug.get('category', 'General'))}</b> &nbsp;&nbsp;<font color='{prio_color.hexval()}'>[{_safe(prio.upper())} PRIORITY]</font>", s_bold),
                Spacer(1, 2.5),
                Paragraph(f"<b>What to edit:</b> {_safe(sug.get('what_to_edit') or sug.get('tip') or '')}", s_body),
                Spacer(1, 2),
                Paragraph(f"<b>Why it matters:</b> {_safe(sug.get('why_to_edit') or '')}", s_small),
            ]
            if sug.get("example"):
                parts.append(Spacer(1, 2))
                parts.append(Paragraph(f"<b>Example:</b> <i>{_safe(sug.get('example'))}</i>", s_small))
            box = Table([[parts]], colWidths=[usable_w])
            box.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, -1), WHITE), ("LINEBEFORE", (0, 0), (0, -1), 3, prio_color),
                ("BOX", (0, 0), (-1, -1), 0.45, BORDER),
                ("LEFTPADDING", (0, 0), (-1, -1), 10), ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]))
            story.append(KeepTogether([box, Spacer(1, 5)]))

    if top_matches:
        story.append(Paragraph("4. Top Matching Roles", s_h2))
        jm_rows = [[
            Paragraph("<b>Role</b>", s_bold), Paragraph("<b>Company</b>", s_bold),
            Paragraph("<b>Match</b>", s_bold), Paragraph("<b>Fit</b>", s_bold), Paragraph("<b>Missing Skills</b>", s_bold),
        ]]
        for r in top_matches[:8]:
            missing = r.get("missing_skills") or []
            missing_str = missing if isinstance(missing, str) else (", ".join(missing[:4]) if missing else "None")
            jm_rows.append([
                Paragraph(f"<b>{_safe(r.get('title'))}</b>", s_small),
                Paragraph(_safe(r.get("company")), s_small),
                Paragraph(f"<b>{round(float(r.get('match_score') or 0))}%</b>", s_small),
                Paragraph(_safe(r.get("eligibility_status", "")), s_small),
                Paragraph(_safe(missing_str), s_small),
            ])
        jm_tbl = Table(jm_rows, colWidths=[1.85 * inch, 1.3 * inch, 0.55 * inch, 0.95 * inch, usable_w - 4.65 * inch], repeatRows=1)
        jm_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), SAND), ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 6), ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [WHITE, SAND_SOFT]),
        ]))
        story.append(jm_tbl)

    if model_metrics:
        story.append(Paragraph("5. Local Scoring Model Accuracy", s_h2))
        am, dm = model_metrics.get("ats_regressor") or {}, model_metrics.get("domain_classifier") or {}
        m_tbl = Table([
            [Paragraph("<b>Score Ensemble</b>", s_bold), Paragraph(f"Holdout R² = <b>{am.get('r2_holdout')}</b>  |  5-Fold CV R² = <b>{am.get('r2_cv5')}</b>  |  MAE = <b>{am.get('mae_points')} pts</b>", s_small)],
            [Paragraph("<b>Category Classifier</b>", s_bold), Paragraph(f"Holdout Accuracy = <b>{round(float(dm.get('accuracy_holdout',0))*100,1)}%</b>  |  Macro F1 = <b>{round(float(dm.get('macro_f1_holdout',0))*100,1)}%</b>", s_small)],
        ], colWidths=[1.6 * inch, usable_w - 1.6 * inch])
        m_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (0, -1), SAND_SOFT), ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
            ("LEFTPADDING", (0, 0), (-1, -1), 7), ("RIGHTPADDING", (0, 0), (-1, -1), 7),
            ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(m_tbl)

    doc.build(
        story,
        onFirstPage=lambda c, d: _add_page_footer(c, d, "KRONA • Resume Readiness Report"),
        onLaterPages=lambda c, d: _add_page_footer(c, d, "KRONA • Resume Readiness Report"),
    )
    return buf.getvalue()


def _gather_evidence_text(resume_data: Dict[str, Any]) -> str:
    """Collect all real candidate text across summary, experience, internships, projects, certs."""
    chunks: List[str] = [str(resume_data.get("summary") or "")]
    for key in ("education", "experience", "internships", "projects"):
        for item in resume_data.get(key) or []:
            if isinstance(item, dict):
                chunks.append(str(item.get("title") or ""))
                chunks.append(str(item.get("subtitle") or ""))
                chunks.extend(str(b) for b in (item.get("bullets") or []))
                chunks.append(str(item.get("details") or ""))
    chunks.append(str(resume_data.get("certifications_raw") or ""))
    return " ".join(chunks)


def _render_bw_resume(
    resume_data: Dict[str, Any],
    scale: float,
    section_gap: float = 9.0,
    entry_gap: float = 5.5,
    leading_boost: float = 0.0,
    bullet_indent: float = 14.0,
    lr_mm: float = 14.0,
    tb_mm: float = 13.0,
) -> Tuple[bytes, int, float]:
    """
    Render a PURE BLACK & WHITE single-page resume:
    - NO job profile eyebrow above the name
    - Equal, consistent indentation across every bullet and section
    - Balanced spacing so the entire page feels intentional and complete
    Returns (pdf_bytes, page_count, bottom_fill_ratio).
    """
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=lr_mm * mm, rightMargin=lr_mm * mm,
        topMargin=tb_mm * mm, bottomMargin=(tb_mm + 4.0) * mm,
        title=f"{resume_data.get('contact', {}).get('name', 'Candidate')} - Resume",
        author=resume_data.get("contact", {}).get("name", "Candidate"),
    )
    usable_w = doc.width

    def fs(base: float) -> float:
        return round(base * scale, 2)

    def ld(base: float) -> float:
        return round((base + leading_boost) * scale, 2)

    # Strictly BLACK & WHITE typography with equal uniform indentation
    s_name = ParagraphStyle(
        "bw_name", fontName="Helvetica-Bold", fontSize=fs(21.0), leading=ld(24.5),
        textColor=BW_BLACK, alignment=TA_CENTER, spaceAfter=fs(4.0),
    )
    s_contact = ParagraphStyle(
        "bw_contact", fontName="Helvetica", fontSize=fs(8.2), leading=ld(11.4),
        textColor=BW_MUTED, alignment=TA_CENTER, spaceAfter=fs(3.0),
    )
    s_tagline = ParagraphStyle(
        "bw_tagline", fontName="Helvetica-Bold", fontSize=fs(7.6), leading=ld(10.5),
        textColor=BW_BLACK, alignment=TA_CENTER, spaceAfter=fs(6.0),
    )
    s_sec = ParagraphStyle(
        "bw_sec", fontName="Helvetica-Bold", fontSize=fs(9.3), leading=ld(12.2),
        textColor=BW_BLACK, spaceBefore=section_gap, spaceAfter=fs(2.5),
    )
    s_body = ParagraphStyle(
        "bw_body", fontName="Helvetica", fontSize=fs(8.55), leading=ld(12.2),
        textColor=BW_DARK, spaceAfter=fs(1.5),
    )
    s_etitle = ParagraphStyle(
        "bw_etitle", fontName="Helvetica-Bold", fontSize=fs(8.9), leading=ld(11.8),
        textColor=BW_BLACK,
    )
    s_edate = ParagraphStyle(
        "bw_edate", fontName="Helvetica", fontSize=fs(8.1), leading=ld(11.8),
        textColor=BW_MUTED, alignment=TA_RIGHT,
    )
    s_esub = ParagraphStyle(
        "bw_esub", fontName="Helvetica", fontSize=fs(8.25), leading=ld(11.4),
        textColor=BW_MUTED, leftIndent=0, spaceAfter=fs(1.8),
    )
    # Uniform equal hanging indentation across EVERY bullet in EVERY section
    s_bullet = ParagraphStyle(
        "bw_bullet", fontName="Helvetica", fontSize=fs(8.4), leading=ld(11.9),
        textColor=BW_DARK, leftIndent=bullet_indent, firstLineIndent=-8.0, spaceAfter=fs(1.6),
    )
    s_sk_row = ParagraphStyle(
        "bw_sk", fontName="Helvetica", fontSize=fs(8.4), leading=ld(11.9),
        textColor=BW_DARK, leftIndent=0, spaceAfter=fs(2.4),
    )

    story: List[Any] = []
    contact = resume_data.get("contact") or {}
    header_meta = resume_data.get("header_meta") or {}
    name = (contact.get("name") or "").strip() or "YOUR NAME"
    tagline = (resume_data.get("tagline") or header_meta.get("tagline") or "").strip()

    # NO job profile eyebrow above the name — clean bold uppercase name first!
    story.append(Paragraph(_safe(name.upper()), s_name))

    contact_html = _format_contact_bar_html(contact)
    if contact_html:
        story.append(Paragraph(contact_html, s_contact))

    if tagline:
        story.append(Paragraph(_safe(tagline.upper()), s_tagline))

    story.append(HRFlowable(width="100%", thickness=1.25, color=BW_RULE, spaceAfter=fs(4.5)))

    def add_heading(label: str):
        story.append(Paragraph(_safe(label.upper()), s_sec))
        story.append(HRFlowable(width="100%", thickness=0.7, color=BW_RULE, spaceAfter=fs(4.5)))

    def add_row_title_date(left_text: str, right_date: str):
        if right_date:
            t = Table(
                [[Paragraph(_safe(left_text), s_etitle), Paragraph(_safe(right_date), s_edate)]],
                colWidths=[usable_w * 0.72, usable_w * 0.28],
            )
            t.setStyle(TableStyle([
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5),
            ]))
            return t
        return Paragraph(_safe(left_text), s_etitle)

    def render_entries(entries: List[Dict[str, Any]], is_edu: bool = False):
        for i, item in enumerate(entries):
            if not isinstance(item, dict):
                story.append(Paragraph(_safe(str(item)), s_body))
                continue
            title = item.get("title") or item.get("institution") or item.get("role_title") or ""
            date_str = item.get("date") or ""
            if not date_str and item.get("graduation_year"):
                date_str = str(item.get("graduation_year"))
            if not date_str and (item.get("start_date") or item.get("end_date")):
                date_str = " – ".join(filter(None, [item.get("start_date"), item.get("end_date")]))
            subtitle = item.get("subtitle") or item.get("tech_stack") or ""
            if is_edu and not subtitle:
                subtitle = " — ".join(filter(None, [item.get("degree"), item.get("grade")]))
                if subtitle.lower() == title.lower():
                    subtitle = ""

            bullets = item.get("bullets") or []
            if not bullets and item.get("details"):
                bullets = [b for b in re.split(r"(?:\n+|•)", str(item["details"])) if b.strip()]

            block: List[Any] = [add_row_title_date(title, date_str)]
            if subtitle:
                block.append(Paragraph(_linkify_inline(subtitle), s_esub))
            for b in bullets:
                pb = polish_bullet_with_keywords(b)
                if pb:
                    block.append(Paragraph(f"• &nbsp;{_linkify_inline(pb)}", s_bullet))
            if i < len(entries) - 1:
                block.append(Spacer(1, entry_gap))
            story.append(KeepTogether(block))

    # Build ordered sections preserving exact original sequence & headings
    evidence_text = _gather_evidence_text(resume_data)
    ordered = resume_data.get("ordered_sections") or []
    section_map: Dict[str, tuple] = {}

    summary = (resume_data.get("summary") or "").strip()
    if summary:
        section_map["summary"] = ("PROFESSIONAL PROFILE", lambda: story.append(Paragraph(_safe(summary), s_body)))

    edu = resume_data.get("education") or []
    if edu:
        section_map["education"] = ("EDUCATION", lambda: render_entries(edu, is_edu=True))

    exp = resume_data.get("experience") or []
    if exp:
        section_map["experience"] = ("EXPERIENCE", lambda: render_entries(exp))

    internships = resume_data.get("internships") or []
    if internships:
        section_map["internships"] = ("INTERNSHIPS", lambda: render_entries(internships))

    projects = resume_data.get("projects") or []
    if projects:
        section_map["projects"] = ("SELECTED PROJECTS", lambda: render_entries(projects))

    raw_skill_lines = resume_data.get("skill_lines") or []
    skill_lines = enrich_skill_lines_honestly(raw_skill_lines, evidence_text)
    skills_all = resume_data.get("skills") or []

    def render_skills():
        if skill_lines:
            for row in skill_lines:
                story.append(Paragraph(f"<b>{_safe(row.get('label', 'Skills'))}:</b> {_safe(row.get('items', ''))}", s_sk_row))
        elif skills_all:
            grouped: Dict[str, List[str]] = {}
            for s in skills_all:
                cat = s.get("category", "Skills") if isinstance(s, dict) else "Skills"
                nm = s.get("skill_name", str(s)) if isinstance(s, dict) else str(s)
                if nm:
                    grouped.setdefault(cat, [])
                    if nm not in grouped[cat]:
                        grouped[cat].append(nm)
            for cat, items in grouped.items():
                story.append(Paragraph(f"<b>{_safe(cat)}:</b> {_safe(', '.join(items))}", s_sk_row))

    if skill_lines or skills_all:
        section_map["skills"] = ("SKILLS", render_skills)

    certs_raw = (resume_data.get("certifications_raw") or "").strip()
    certs_list = resume_data.get("certifications") or []

    def render_certs():
        if certs_raw:
            story.append(Paragraph(_safe(certs_raw), s_body))
        elif certs_list:
            text_line = "  •  ".join(
                c if isinstance(c, str) else " — ".join(filter(None, [c.get("name"), c.get("issuer"), str(c.get("issue_year") or "")]))
                for c in certs_list if c
            )
            story.append(Paragraph(_safe(text_line), s_body))

    if certs_raw or certs_list:
        section_map["certifications"] = ("CERTIFICATIONS & ACHIEVEMENTS", render_certs)

    rendered_keys = set()
    for sec in ordered:
        k = sec.get("key")
        if k in section_map and k not in rendered_keys:
            default_label, fn = section_map[k]
            add_heading(sec.get("heading") or default_label)
            fn()
            rendered_keys.add(k)

    for k in ["summary", "education", "experience", "internships", "projects", "skills", "certifications"]:
        if k in section_map and k not in rendered_keys:
            default_label, fn = section_map[k]
            add_heading(default_label)
            fn()

    # Footer contains ONLY the person's name — no "#resume", no "— Resume", and NO page number!
    footer_name = (contact.get("name") or "").strip() or name.title()

    def footer_fn(canvas, d):
        canvas.saveState()
        w, _ = A4
        canvas.setStrokeColor(BW_LIGHT_RULE)
        canvas.setLineWidth(0.5)
        canvas.line(d.leftMargin, 10.0 * mm, w - d.rightMargin, 10.0 * mm)
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(BW_MUTED)
        canvas.drawString(d.leftMargin, 6.5 * mm, footer_name)
        canvas.restoreState()

    doc.build(story, onFirstPage=footer_fn, onLaterPages=footer_fn)
    pdf_bytes = buf.getvalue()

    # Measure exact vertical fill ratio above the footer line (excluding footer chrome)
    pdoc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    page_count = len(pdoc)
    fill_ratio = 0.0
    if page_count >= 1:
        pg = pdoc[0]
        ph = pg.rect.height
        footer_cut = ph - 13 * mm
        max_y = 0.0
        for b in pg.get_text("blocks"):
            if b[6] == 0 and b[4].strip() and b[3] < footer_cut:
                max_y = max(max_y, b[3])
        usable_h = footer_cut - (tb_mm * mm)
        fill_ratio = (max_y - tb_mm * mm) / max(usable_h, 1.0)
    pdoc.close()
    return pdf_bytes, page_count, fill_ratio


def build_edited_resume_pdf(resume_data: Dict[str, Any]) -> bytes:
    """
    2-Pass Auto-Balanced Pure Black & White Single-Page Resume Builder:
    - Finds the largest comfortable scale that fits strictly on 1 A4 page.
    - Then evenly distributes remaining whitespace across section gaps, entry gaps,
      uniform line leading, and equal bullet indentation so the entire single page
      fills gracefully to ~90–96% without any awkward bottom gap or crowding!
    """
    # Pass 1: find best base scale that fits cleanly on 1 page
    chosen_scale = 0.96
    best_pdf = b""
    for scale in (1.06, 1.03, 1.00, 0.97, 0.94, 0.91, 0.88, 0.85, 0.81, 0.77, 0.73):
        pdf, pages, fill = _render_bw_resume(resume_data, scale=scale)
        best_pdf = pdf
        if pages == 1:
            chosen_scale = scale
            # Pass 2: if page has extra vertical room (<92% filled), gently balance spacing evenly!
            if fill < 0.92:
                # Test progressively fuller balanced spacing presets (strictly uniform!)
                balanced_presets = [
                    (12.0, 7.0, 0.75, 16.0),
                    (13.5, 8.2, 1.15, 17.0),
                    (15.0, 9.2, 1.55, 18.0),
                    (16.8, 10.5, 1.95, 18.5),
                    (18.5, 12.0, 2.35, 19.0),
                    (20.5, 13.5, 2.75, 20.0),
                ]
                for sg, eg, lb, bi in balanced_presets:
                    cand_pdf, cand_pages, cand_fill = _render_bw_resume(
                        resume_data,
                        scale=chosen_scale,
                        section_gap=sg,
                        entry_gap=eg,
                        leading_boost=lb,
                        bullet_indent=bi,
                    )
                    if cand_pages == 1:
                        best_pdf = cand_pdf
                        if cand_fill >= 0.91:
                            return best_pdf
                    else:
                        return best_pdf
            return best_pdf
    return best_pdf
