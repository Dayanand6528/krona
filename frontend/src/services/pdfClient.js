import { jsPDF } from 'jspdf';
import { enrichSkillLinesHonestly, polishBulletWithKeywords } from './resumeParserClient';

/**
 * Pure Black & White, single-page, vertically balanced, zero-omission resume PDF generator (jsPDF).
 * EXACTLY matches the localhost Python ReportLab PDF:
 * - NO job profile eyebrow above the name
 * - Pure black & white monochrome (#000 / #1A1A1A / #3F3F3F / #9A9A9A)
 * - Exact original section order & original headings preserved
 * - Right-aligned dates on every entry row
 * - ALL bullets, Tools/Live lines, ALL bold-labeled skill rows, ALL certifications preserved verbatim
 * - 2-pass vertical fill balancing + equal uniform bullet indentation so 1 A4 page fills evenly!
 */
export function generateEditedResumePdfBlob(resumeData) {
  const evidenceChunks = [resumeData.summary || ''];
  for (const key of ['education', 'experience', 'internships', 'projects']) {
    for (const item of resumeData[key] || []) {
      evidenceChunks.push(item.title || '', item.subtitle || '', ...(item.bullets || []), item.details || '');
    }
  }
  evidenceChunks.push(resumeData.certifications_raw || '');
  const evidenceText = evidenceChunks.join(' ');

  const renderPass = (scale, sectionGap = 11, entryGap = 6.5, leadingBoost = 0, bulletIndent = 14) => {
    const doc = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();   // 595.28
    const pageH = doc.internal.pageSize.getHeight();  // 841.89
    const marginX = 40;                               // ~14mm symmetric
    const contentW = pageW - marginX * 2;
    const footerRuleY = pageH - 32;
    const topStartY = 38;
    let y = topStartY;

    const fs = (n) => n * scale;
    const lh = (n) => (n + leadingBoost) * scale;

    const contact = resumeData.contact || {};
    const name = (contact.name || 'YOUR NAME').trim().toUpperCase();
    const tagline = (resumeData.tagline || resumeData.header_meta?.tagline || '').trim().toUpperCase();

    // Clean centered uppercase NAME first — NO job profile eyebrow above!
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fs(21));
    doc.setTextColor(0, 0, 0);
    doc.text(name, pageW / 2, y, { align: 'center' });
    y += lh(16.5);

    const normalizeHref = (raw) => {
      const u = String(raw || '').trim();
      if (!u) return '';
      if (/^(https?:\/\/|mailto:|tel:)/i.test(u)) return u;
      return `https://${u}`;
    };

    // Build clickable contact segments (location plain, phone tel:, email mailto:, links https://)
    const contactSegs = [];
    if (contact.location) contactSegs.push({ text: String(contact.location).trim(), href: '' });
    if (contact.phone) contactSegs.push({ text: String(contact.phone).trim(), href: `tel:${String(contact.phone).replace(/[^\d+]/g, '')}` });
    if (contact.email) contactSegs.push({ text: String(contact.email).trim(), href: `mailto:${String(contact.email).trim()}` });
    for (const k of ['github_url', 'linkedin_url', 'instagram_url', 'portfolio_url']) {
      if (contact[k]) contactSegs.push({ text: String(contact[k]).trim(), href: normalizeHref(contact[k]) });
    }
    if (contactSegs.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(fs(7.9));
      const sep = '  |  ';
      // Measure full line width; wrap cleanly onto 2 centered lines if wider than contentW
      const buildRows = (segs) => {
        const rows = [[]];
        let rowW = 0;
        segs.forEach((seg) => {
          const sw = doc.getTextWidth(seg.text);
          const sepW = rows[rows.length - 1].length ? doc.getTextWidth(sep) : 0;
          if (rows[rows.length - 1].length && rowW + sepW + sw > contentW) {
            rows.push([seg]);
            rowW = sw;
          } else {
            rows[rows.length - 1].push(seg);
            rowW += sepW + sw;
          }
        });
        return rows;
      };
      const rows = buildRows(contactSegs);
      rows.forEach((row) => {
        const totalW = row.reduce((acc, seg, idx) => acc + doc.getTextWidth(seg.text) + (idx > 0 ? doc.getTextWidth(sep) : 0), 0);
        let cx = (pageW - totalW) / 2;
        row.forEach((seg, idx) => {
          if (idx > 0) {
            doc.setTextColor(90, 90, 90);
            doc.text(sep, cx, y);
            cx += doc.getTextWidth(sep);
          }
          const sw = doc.getTextWidth(seg.text);
          if (seg.href) {
            doc.setTextColor(0, 0, 0);
            doc.textWithLink(seg.text, cx, y, { url: seg.href });
            doc.setDrawColor(60, 60, 60);
            doc.setLineWidth(0.4);
            doc.line(cx, y + 1.4, cx + sw, y + 1.4);
          } else {
            doc.setTextColor(58, 58, 58);
            doc.text(seg.text, cx, y);
          }
          cx += sw;
        });
        y += lh(11.4);
      });
    }

    if (tagline) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(fs(7.6));
      doc.setTextColor(0, 0, 0);
      doc.text(tagline, pageW / 2, y + 1, { align: 'center' });
      y += lh(11);
    }

    y += 3;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(1.25);
    doc.line(marginX, y, pageW - marginX, y);
    y += 6;

    const addHeading = (label) => {
      y += sectionGap;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(fs(9.3));
      doc.setTextColor(0, 0, 0);
      doc.text(String(label).toUpperCase(), marginX, y);
      y += 4;
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.7);
      doc.line(marginX, y, pageW - marginX, y);
      y += lh(12);
    };

    const inlineLinkPat = /(\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b|https?:\/\/[^\s,)|]+|(?:www\.)?(?:linkedin|github|instagram)\.com\/[A-Za-z0-9._\-/%]+|\b[A-Za-z0-9][A-Za-z0-9\-]*\.(?:vercel\.app|netlify\.app|github\.io|dev|me|io)(?:\/[^\s,)|]*)?)/gi;

    const drawLinkifiedLines = (text, startX, maxW, size, color, lineH, spaceAfter = 0, bold = false) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(fs(size));
      const lines = doc.splitTextToSize(String(text), maxW);
      lines.forEach((ln) => {
        doc.setTextColor(...color);
        doc.text(ln, startX, y);
        // Find clickable tokens on this exact line for accurate coordinates + underline
        inlineLinkPat.lastIndex = 0;
        let m;
        while ((m = inlineLinkPat.exec(ln)) !== null) {
          const token = m[0].replace(/[.,;:!?]+$/, '');
          if (!token) continue;
          const href = token.includes('@') ? `mailto:${token}` : normalizeHref(token);
          const preW = doc.getTextWidth(ln.slice(0, m.index));
          const tokW = doc.getTextWidth(token);
          const lx = startX + preW;
          doc.setDrawColor(60, 60, 60);
          doc.setLineWidth(0.35);
          doc.line(lx, y + 1.2, lx + tokW, y + 1.2);
          doc.link(lx, y - fs(size) * 0.85, tokW, fs(size) * 1.15, { url: href });
        }
        y += lineH;
      });
      y += spaceAfter;
    };

    const addWrappedParagraph = (text, opts = {}) => {
      const { size = 8.45, color = [26, 26, 26], indent = 0, spaceAfter = 2.0, bold = false } = opts;
      drawLinkifiedLines(text, marginX + indent, contentW - indent, size, color, lh(size + 3.4), spaceAfter, bold);
    };

    const addBullet = (text) => {
      const clean = polishBulletWithKeywords(text);
      if (!clean) return;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(fs(8.3));
      doc.setTextColor(26, 26, 26);
      doc.text('•', marginX + 5.5, y);
      drawLinkifiedLines(clean, marginX + bulletIndent, contentW - bulletIndent, 8.3, [26, 26, 26], lh(11.6), 1.8, false);
    };

    const addTitleDateRow = (title, dateStr) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(fs(8.85));
      doc.setTextColor(0, 0, 0);
      const maxLeft = dateStr ? contentW * 0.72 : contentW;
      const lines = doc.splitTextToSize(String(title), maxLeft);
      doc.text(lines, marginX, y);
      if (dateStr) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(fs(8.05));
        doc.setTextColor(63, 63, 63);
        doc.text(String(dateStr), pageW - marginX, y, { align: 'right' });
      }
      y += lines.length * lh(11.5) + 1.2;
    };

    const renderEntries = (entries, isEdu = false) => {
      entries.forEach((item, idx) => {
        const title = item.title || item.institution || item.role_title || '';
        const dateStr = item.date || (item.graduation_year ? String(item.graduation_year) : [item.start_date, item.end_date].filter(Boolean).join(' – '));
        let subtitle = item.subtitle || item.tech_stack || '';
        if (isEdu && !subtitle) {
          subtitle = [item.degree, item.grade].filter(Boolean).join(' — ');
          if (subtitle.toLowerCase() === title.toLowerCase()) subtitle = '';
        }
        addTitleDateRow(title, dateStr);
        if (subtitle) {
          addWrappedParagraph(subtitle, { size: 8.15, color: [63, 63, 63], spaceAfter: 2.2 });
        }
        const bullets = Array.isArray(item.bullets) && item.bullets.length > 0
          ? item.bullets
          : (item.details ? String(item.details).split(/\n+|•/).filter((s) => s.trim()) : []);
        bullets.forEach(addBullet);
        if (idx < entries.length - 1) y += entryGap;
      });
    };

    // Build section renderers preserving 100% of original data & exact section order!
    const sectionMap = {};
    if (resumeData.summary) {
      sectionMap.summary = ['PROFESSIONAL PROFILE', () => addWrappedParagraph(resumeData.summary, { size: 8.45, spaceAfter: 2 })];
    }
    if (resumeData.education?.length) {
      sectionMap.education = ['EDUCATION', () => renderEntries(resumeData.education, true)];
    }
    if (resumeData.experience?.length) {
      sectionMap.experience = ['EXPERIENCE', () => renderEntries(resumeData.experience)];
    }
    if (resumeData.internships?.length) {
      sectionMap.internships = ['INTERNSHIPS', () => renderEntries(resumeData.internships)];
    }
    if (resumeData.projects?.length) {
      sectionMap.projects = ['SELECTED PROJECTS', () => renderEntries(resumeData.projects)];
    }

    const enrichedSkillLines = enrichSkillLinesHonestly(resumeData.skill_lines || [], evidenceText);
    const skillsAll = resumeData.skills || [];
    if (enrichedSkillLines.length > 0 || skillsAll.length > 0) {
      sectionMap.skills = ['SKILLS', () => {
        if (enrichedSkillLines.length > 0) {
          enrichedSkillLines.forEach((row) => {
            const prefix = `${row.label}: `;
            doc.setFontSize(fs(8.3));
            doc.setTextColor(0, 0, 0);
            const lines = doc.splitTextToSize(`${prefix}${row.items}`, contentW);
            lines.forEach((ln, li) => {
              if (li === 0 && ln.startsWith(prefix)) {
                doc.setFont('helvetica', 'bold');
                doc.text(prefix, marginX, y);
                const pw = doc.getTextWidth(prefix);
                doc.setFont('helvetica', 'normal');
                doc.setTextColor(26, 26, 26);
                doc.text(ln.slice(prefix.length), marginX + pw, y);
              } else {
                doc.setFont('helvetica', 'normal');
                doc.setTextColor(26, 26, 26);
                doc.text(ln, marginX, y);
              }
              y += lh(11.6);
            });
            y += 2.2;
          });
        } else {
          const grouped = {};
          skillsAll.forEach((s) => {
            const cat = s.category || 'Skills';
            grouped[cat] = grouped[cat] || [];
            if (!grouped[cat].includes(s.skill_name)) grouped[cat].push(s.skill_name);
          });
          Object.entries(grouped).forEach(([cat, items]) => {
            addWrappedParagraph(`${cat}: ${items.join(', ')}`, { size: 8.3, spaceAfter: 2 });
          });
        }
      }];
    }

    const certsText = (resumeData.certifications_raw || '').trim() || (resumeData.certifications || []).join('  •  ');
    if (certsText) {
      sectionMap.certifications = ['CERTIFICATIONS & ACHIEVEMENTS', () => addWrappedParagraph(certsText, { size: 8.35, spaceAfter: 2 })];
    }

    const ordered = resumeData.ordered_sections || [];
    const rendered = new Set();
    for (const sec of ordered) {
      if (sectionMap[sec.key] && !rendered.has(sec.key)) {
        addHeading(sec.heading || sectionMap[sec.key][0]);
        sectionMap[sec.key][1]();
        rendered.add(sec.key);
      }
    }
    for (const k of ['summary', 'education', 'experience', 'internships', 'projects', 'skills', 'certifications']) {
      if (sectionMap[k] && !rendered.has(k)) {
        addHeading(sectionMap[k][0]);
        sectionMap[k][1]();
      }
    }

    // Footer contains ONLY the person's name — no "— Resume", no "#resume", and NO page number!
    const footerName = (contact.name || '').trim() || 'Candidate';
    doc.setDrawColor(154, 154, 154);
    doc.setLineWidth(0.5);
    doc.line(marginX, footerRuleY, pageW - marginX, footerRuleY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(65, 65, 65);
    doc.text(footerName, marginX, pageH - 19);

    const usableH = footerRuleY - topStartY;
    const fill = (y - topStartY) / usableH;
    return { blob: doc.output('blob'), fits: y <= footerRuleY - 12, fill };
  };

  // Pass 1: find comfortable scale fitting on 1 page
  for (const scale of [1.05, 1.01, 0.97, 0.93, 0.89, 0.85, 0.81, 0.77, 0.73]) {
    const first = renderPass(scale, 9, 5, 0, 14);
    if (first.fits) {
      let best = first.blob;
      // Pass 2: balance remaining space evenly across sections, entries, leading & equal indentation!
      if (first.fill < 0.92) {
        const presets = [
          [11.5, 6.5, 0.4, 15],
          [13.5, 7.8, 0.8, 16],
          [15.5, 9.0, 1.2, 17],
          [17.5, 10.5, 1.6, 18],
          [19.5, 12.0, 2.0, 19],
          [22.0, 13.5, 2.4, 20],
        ];
        for (const [sg, eg, lb, bi] of presets) {
          const cand = renderPass(scale, sg, eg, lb, bi);
          if (cand.fits) {
            best = cand.blob;
            if (cand.fill >= 0.91) return best;
          } else {
            return best;
          }
        }
      }
      return best;
    }
  }
  return renderPass(0.7, 7, 4, 0, 12).blob;
}

/** Readiness Report PDF (Bolivian Beauty styled) */
export function generateReportPdfBlob(resume, matches = [], modelMetrics = null) {
  const doc = new jsPDF({ orientation: 'p', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const mx = 40;
  const cw = pageW - mx * 2;
  let y = 38;

  const ensurePage = (need = 50) => {
    if (y + need > pageH - 44) { doc.addPage(); y = 42; }
  };

  const bands = [[240, 227, 183], [151, 186, 179], [109, 157, 177], [113, 104, 147], [55, 30, 59]];
  bands.forEach((rgb, i) => { doc.setFillColor(...rgb); doc.rect(mx + (cw / 5) * i, y - 10, cw / 5, 6, 'F'); });
  y += 14;

  doc.setFillColor(250, 246, 233);
  doc.rect(mx, y, cw - 108, 72, 'F');
  doc.setFillColor(55, 30, 59);
  doc.rect(mx + cw - 108, y, 108, 72, 'F');

  const name = resume.parsed_data?.contact?.name || 'Candidate';
  const score = Number(resume.ats_readiness_score || 0).toFixed(1);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(75, 123, 143);
  doc.text('KRONA  •  RESUME READINESS REPORT', mx + 14, y + 18);
  doc.setFontSize(18); doc.setTextColor(55, 30, 59);
  doc.text(name, mx + 14, y + 40);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(83, 74, 114);
  doc.text(`File: ${resume.file_name || 'resume'}  |  Area: ${resume.predicted_domain || 'General'}`, mx + 14, y + 57);

  doc.setFont('helvetica', 'bold'); doc.setFontSize(26); doc.setTextColor(240, 227, 183);
  doc.text(score, mx + cw - 54, y + 36, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(197, 219, 214);
  doc.text('OUT OF 100', mx + cw - 54, y + 51, { align: 'center' });
  y += 96;

  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(55, 30, 59);
  doc.text('1. Seven-Category Score Breakdown', mx, y); y += 14;

  (resume.ats_breakdown?.breakdown || []).forEach((b) => {
    ensurePage(28);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(31, 22, 35);
    doc.text(b.label, mx, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`${b.score} / ${b.max_score}`, mx + 140, y);

    const barX = mx + 205, barW = 140;
    doc.setFillColor(240, 227, 183); doc.rect(barX, y - 7, barW, 7, 'F');
    doc.setFillColor(b.percentage >= 75 ? 151 : 109, b.percentage >= 75 ? 186 : 157, b.percentage >= 75 ? 179 : 177);
    doc.rect(barX, y - 7, Math.max(2, (barW * Math.min(100, b.percentage || 0)) / 100), 7, 'F');

    doc.setFontSize(7.5); doc.setTextColor(92, 82, 104);
    const noteLines = doc.splitTextToSize(b.note || '', cw - 355);
    doc.text(noteLines, barX + barW + 10, y);
    y += Math.max(18, noteLines.length * 10 + 8);
  });

  y += 8; ensurePage(50);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(55, 30, 59);
  doc.text('2. Recognized Skills', mx, y); y += 14;
  const tech = (resume.skills || []).filter((s) => (s.category || '').toLowerCase() !== 'soft skills').map((s) => s.skill_name);
  const soft = (resume.skills || []).filter((s) => (s.category || '').toLowerCase() === 'soft skills').map((s) => s.skill_name);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(31, 22, 35);
  const skL = doc.splitTextToSize(`Technical & Job Skills: ${tech.join(', ') || 'None'}`, cw);
  doc.text(skL, mx, y); y += skL.length * 12 + 4;
  const sfL = doc.splitTextToSize(`Soft Skills: ${soft.join(', ') || 'None'}`, cw);
  doc.text(sfL, mx, y); y += sfL.length * 12 + 12;

  ensurePage(50);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(55, 30, 59);
  doc.text('3. Editing Advice: What to Edit & Why', mx, y); y += 16;

  (resume.ats_breakdown?.suggestions || []).forEach((s, i) => {
    const whatLines = doc.splitTextToSize(`What: ${s.what_to_edit || s.tip || ''}`, cw - 20);
    const whyLines = doc.splitTextToSize(`Why: ${s.why_to_edit || ''}`, cw - 20);
    const exLines = s.example ? doc.splitTextToSize(`Example: ${s.example}`, cw - 20) : [];
    const blockH = 18 + (whatLines.length + whyLines.length + exLines.length) * 10.5 + 10;
    ensurePage(blockH + 10);

    doc.setFillColor(255, 252, 244); doc.setDrawColor(216, 207, 192);
    doc.rect(mx, y - 10, cw, blockH, 'FD');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(55, 30, 59);
    doc.text(`${i + 1}. ${s.category}  [${(s.priority || 'Medium').toUpperCase()}]`, mx + 10, y + 4);
    let cy = y + 18;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.2); doc.setTextColor(31, 22, 35);
    doc.text(whatLines, mx + 10, cy); cy += whatLines.length * 10.5 + 2;
    doc.setTextColor(75, 123, 143);
    doc.text(whyLines, mx + 10, cy); cy += whyLines.length * 10.5 + 2;
    if (exLines.length) { doc.setFont('helvetica', 'italic'); doc.setTextColor(92, 82, 104); doc.text(exLines, mx + 10, cy); }
    y += blockH + 8;
  });

  if (matches.length > 0) {
    ensurePage(60);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(55, 30, 59);
    doc.text('4. Top Matching Roles', mx, y); y += 14;
    matches.slice(0, 8).forEach((m) => {
      ensurePage(18);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(31, 22, 35);
      doc.text(`${m.title} — ${m.company}  |  ${Math.round(m.match_score)}% (${m.eligibility_status})`, mx, y);
      y += 14;
    });
  }

  if (modelMetrics?.ats_regressor) {
    y += 6; ensurePage(40);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(55, 30, 59);
    doc.text('5. Local Scoring Model Accuracy', mx, y); y += 13;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(83, 74, 114);
    doc.text(`Ensemble R2: ${modelMetrics.ats_regressor.r2_holdout}  |  5-Fold CV R2: ${modelMetrics.ats_regressor.r2_cv5}  |  MAE: ${modelMetrics.ats_regressor.mae_points} pts  |  Category Accuracy: ${Math.round((modelMetrics.domain_classifier?.accuracy_holdout || 0) * 100)}%`, mx, y);
  }

  return doc.output('blob');
}
