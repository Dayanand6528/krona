import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import JSZip from 'jszip';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

const SECTION_PATTERNS = {
  summary: /^(?:professional\s+profile|professional\s+summary|career\s+summary|executive\s+summary|career\s+objective|objective|about\s+me|summary|profile)$/i,
  skills: /^(?:technical\s+skills|core\s+competencies|core\s+skills|key\s+skills|skills\s*(?:&|and)\s*tools|tools\s*(?:&|and)\s*technologies|technologies|tech\s+stack|competencies|expertise|skills)$/i,
  experience: /^(?:(?:work|professional|design|leadership|relevant|industry|engineering|research|teaching|clinical|marketing|business|finance|design\s*&\s*leadership|work\s*&\s*leadership)\s+)*(?:experience|employment|employment\s+history|career\s+history|work\s+history)$/i,
  internships: /^(?:internships?|internship\s+experience|industrial\s+training|training)$/i,
  education_certifications: /^(?:education|academic\s+background|academics)\s*(?:&|and|\/|,)\s*(?:certifications?|certificates?|achievements?|awards?|licenses?|courses?)$/i,
  education: /^(?:education|academic\s+background|academic\s+qualifications|qualifications|academics)$/i,
  projects: /^(?:(?:selected|academic|personal|key|technical|featured|notable)\s+)*(?:projects)$/i,
  certifications: /^(?:(?:certifications?|certificates?|licenses?|accreditations?|achievements?|awards?|honors?|honours?|courses?)(?:\s*(?:&|and|,|\/)\s*(?:certifications?|certificates?|licenses?|accreditations?|achievements?|awards?|honors?|honours?|courses?))*)$/i,
  languages: /^(?:languages|spoken\s+languages)$/i,
};

const DATE_RIGHT_RE = /((?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+)?(?:19|20)\d{2}\s*(?:-|–|—|to)\s*(?:Present|Current|Now|Expected(?:\s+Graduation)?[:\s]*(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+)?(?:19|20)\d{2}|(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+)?(?:19|20)\d{2}))\s*$/i;

const DEGREE_PATTERNS = [
  [/\b(ph\.?\s*d\.?|doctorate|doctor\s+of\s+philosophy)\b/i, 'PhD', 5],
  [/\b(m\.?\s*tech|m\.?\s*e\.?|m\.?\s*s\.?|m\.?\s*sc\.?|mba|mca|master(?:'s)?\s+(?:of|in)\s+[a-z &]+)\b/i, "Master's", 4],
  [/\b(b\.?\s*tech|b\.?\s*e\.?|b\.?\s*s\.?|b\.?\s*sc\.?|bca|bba|b\.?\s*com|b\.?\s*a\.?|bachelor(?:'s)?\s+(?:of|in)\s+[a-z &()]+)\b/i, "Bachelor's", 3],
  [/\b(diploma|associate(?:'s)?\s+degree|polytechnic)\b/i, 'Diploma', 2],
  [/\b(high\s+school|12th|hsc|cbse|icse|ssc|secondary)\b/i, 'High School', 1],
];

const EVIDENCE_TERM_LINKS = {
  'user flows': ['User Flows'],
  'wirefram': ['Wireframing'],
  'prototype': ['High-Fidelity Prototyping'],
  'design system': ['Design Systems'],
  'component': ['Component Libraries'],
  'heuristic': ['Heuristic Evaluation'],
  'usability': ['Usability Testing'],
  'accessible': ['Web Accessibility'],
  'accessibility': ['Web Accessibility'],
  'dashboard': ['Responsive Web Design'],
  'information architecture': ['Information Architecture'],
  'anomaly detection': ['Anomaly Detection'],
  'risk score': ['Data Visualization'],
  'supabase': ['Relational Databases'],
  'scikit-learn': ['Predictive Modeling'],
  'pandas': ['Data Preprocessing'],
};

const WEAK_OPENERS = [
  [/^worked on\s+/i, 'Executed '],
  [/^helped with\s+/i, 'Supported '],
  [/^responsible for\s+/i, 'Led '],
  [/^involved in\s+/i, 'Contributed to '],
  [/^assisted in\s+/i, 'Supported '],
];

export function polishBulletWithKeywords(text) {
  let s = String(text || '').replace(/^[•\-*▪▸►‣\s]+/, '').trim();
  if (!s) return '';
  for (const [pat, repl] of WEAK_OPENERS) s = s.replace(pat, repl);
  if (/\bUCD\b/.test(s) && !/user-centered design/i.test(s)) s = s.replace(/\bUCD\b/, 'User-Centered Design (UCD)');
  if (/\bIA\b/.test(s) && !/information architecture/i.test(s)) s = s.replace(/\bIA\b/, 'Information Architecture (IA)');
  s = s[0].toUpperCase() + s.slice(1);
  if (!/[.!?]$/.test(s)) s += '.';
  return s;
}

export function enrichSkillLinesHonestly(skillLines, fullEvidenceText) {
  if (!skillLines || skillLines.length === 0) return [];
  const lowEv = String(fullEvidenceText || '').toLowerCase();
  const existing = skillLines.map((r) => r.items || '').join(' ').toLowerCase();
  const candidates = [];
  for (const [trigger, terms] of Object.entries(EVIDENCE_TERM_LINKS)) {
    if (lowEv.includes(trigger)) {
      for (const t of terms) {
        if (!existing.includes(t.toLowerCase()) && !candidates.includes(t)) candidates.push(t);
      }
    }
  }
  let designAdd = candidates.filter((t) => ['User Flows', 'Component Libraries', 'Heuristic Evaluation', 'Web Accessibility', 'Responsive Web Design'].includes(t)).slice(0, 5);
  let devAdd = candidates.filter((t) => ['Relational Databases', 'Anomaly Detection', 'Predictive Modeling', 'Data Preprocessing', 'Data Visualization'].includes(t)).slice(0, 3);

  return skillLines.map((row) => {
    let items = String(row.items || '').trim().replace(/,$/, '');
    if (designAdd.length && /ux|design/i.test(row.label || '')) {
      items = `${items}, ${designAdd.join(', ')}`;
      designAdd = [];
    } else if (devAdd.length && /dev|tech|data|core/i.test(row.label || '')) {
      items = `${items}, ${devAdd.join(', ')}`;
      devAdd = [];
    }
    return { label: row.label || 'Skills', items };
  });
}

/** Real layout-preserving PDF text & hyperlink annotation extraction via Mozilla pdfjs-dist */
async function extractPdfTextLayout(arrayBuffer) {
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const allLines = [];
  const hyperlinks = [];
  const seenUrls = new Set();

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    // Extract embedded clickable link annotations (even behind anchor words like "Live Demo")
    try {
      const annots = await page.getAnnotations();
      for (const a of annots) {
        if (a.subtype === 'Link' && a.url) {
          const u = String(a.url).trim();
          if (u && !seenUrls.has(u.toLowerCase())) {
            seenUrls.add(u.toLowerCase());
            hyperlinks.push(u);
          }
        }
      }
    } catch { /* ignore annotation errors */ }

    const content = await page.getTextContent();
    const items = content.items.filter((it) => it.str && it.str.length > 0);

    // Group spans by baseline Y coordinate (tolerance 3pt) to reconstruct true visual rows
    const rowMap = [];
    for (const it of items) {
      const y = it.transform[5];
      const x = it.transform[4];
      let bucket = rowMap.find((b) => Math.abs(b.y - y) <= 3.2);
      if (!bucket) {
        bucket = { y, spans: [] };
        rowMap.push(bucket);
      }
      bucket.spans.push({ x, str: it.str, w: it.width || 0 });
    }

    // Sort top-to-bottom (descending PDF Y), then left-to-right (ascending X)
    rowMap.sort((a, b) => b.y - a.y);

    let prevY = null;
    for (const row of rowMap) {
      row.spans.sort((a, b) => a.x - b.x);
      let lineStr = '';
      let prevEndX = null;
      for (const sp of row.spans) {
        if (prevEndX !== null) {
          const gap = sp.x - prevEndX;
          if (gap > 16) lineStr += '   ';
          else if (gap > 1.8 && !lineStr.endsWith(' ') && !sp.str.startsWith(' ')) lineStr += ' ';
        }
        lineStr += sp.str;
        prevEndX = sp.x + sp.w;
      }
      const trimmed = lineStr.trim();
      if (!trimmed) continue;
      if (/\bPage\s+\d+\s+of\s+\d+\s*$/i.test(trimmed)) continue;

      // Insert blank line on clear paragraph/entry gap (>1.45x normal line step)
      if (prevY !== null && prevY - row.y > 16.5) {
        allLines.push('');
      }
      allLines.push(trimmed);
      prevY = row.y;
    }
    if (p < pdf.numPages) allLines.push('');
  }

  return { text: allLines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), pageCount: pdf.numPages, hyperlinks };
}

/** Real DOCX XML text extraction via JSZip */
async function extractDocxText(arrayBuffer) {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) throw new Error('Invalid DOCX file: missing word/document.xml');
  const xmlText = await docXmlFile.async('text');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
  const paras = xmlDoc.getElementsByTagName('w:p');
  const lines = [];
  for (let i = 0; i < paras.length; i++) {
    const tNodes = paras[i].getElementsByTagName('w:t');
    let line = '';
    for (let j = 0; j < tNodes.length; j++) line += tNodes[j].textContent || '';
    if (line.trim()) lines.push(line.trim());
  }
  return { text: lines.join('\n'), pageCount: Math.max(1, Math.round(lines.join(' ').split(/\s+/).length / 550)) };
}

export async function extractDocumentTextInBrowser(file) {
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.txt')) {
    const text = await file.text();
    return { text: text.replace(/\r\n/g, '\n').trim(), pageCount: 1, hyperlinks: [] };
  }
  const buf = await file.arrayBuffer();
  if (name.endsWith('.pdf')) return extractPdfTextLayout(buf);
  if (name.endsWith('.docx')) {
    const res = await extractDocxText(buf);
    return { ...res, hyperlinks: [] };
  }
  throw new Error('Unsupported file format. Please upload a PDF, DOCX, or TXT file.');
}

function matchHeading(line) {
  const s = line.trim();
  if (!s || s.length > 55 || /[@|]|https?:\/\//i.test(s)) return [null, null];
  const cleaned = s.replace(/[:\-_|#*]+$/, '').replace(/^[\d.)\s]+/, '').trim();
  for (const [key, pat] of Object.entries(SECTION_PATTERNS)) {
    if (pat.test(cleaned)) return [key, cleaned.toUpperCase()];
  }
  return [null, null];
}

function collapseSpacedLetters(s) {
  const tokens = s.trim().split(/\s+/);
  if (tokens.length >= 4 && tokens.every((t) => t.length === 1)) {
    const groups = s.trim().split(/\s{2,}/);
    if (groups.length > 1) return groups.map((g) => g.replace(/\s+/g, '')).join(' ');
    return tokens.join('').replace(/^(UX|UI|AI|ML|QA|HR|IT)(DESIGN|ENGINEER|DEVELOPER|ANALYST|LEAD|SPECIALIST)$/i, '$1 $2');
  }
  return s.trim();
}

function splitLineAndDate(line) {
  const m = line.match(DATE_RIGHT_RE);
  if (m) {
    return [line.slice(0, m.index).replace(/[\s|\-–—]+$/, '').trim(), m[1].trim()];
  }
  return [line.trim(), ''];
}

const PROJECT_HEADER_LINE_RE = /^([A-Z][A-Za-z0-9][A-Za-z0-9 &'/\-()]{1,65}?)\s*(?:—|–|\s-\s)\s*([^|•\n]{3,90}?)\s*\|\s*(.+)$/;
const INLINE_PROJECT_START_RE = /(?<=[.!?]|vercel\.app|netlify\.app|github\.io|Demo|Live)\s+([A-Z][A-Za-z0-9][A-Za-z0-9 &'/\-]{1,45}?)\s*(?:—|–)\s*([^|]{4,80}?)\s*\|\s*([A-Za-z0-9+#.,\s/\-]{3,80}?)(?=\s+(?:Built|Engineered|Developed|Created|Designed|Implemented|Led|Architected|Performed|Trained|Deployed|Automated|Analyzed|Integrated|Launched|Features|Created|Used)\b|\s*$)/g;

function splitInlineProjectText(raw) {
  // Turn flattened consecutive projects in a single block into separate titled entries!
  const text = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return [];
  const matches = [];
  INLINE_PROJECT_START_RE.lastIndex = 0;
  let m;
  while ((m = INLINE_PROJECT_START_RE.exec(text)) !== null) {
    matches.push({ start: m.index, end: m.index + m[0].length, title: m[1].trim(), tag: m[2].trim(), tech: m[3].trim() });
  }
  if (matches.length === 0) return null;
  const parts = [];
  let cursor = 0;
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const headText = text.slice(cursor, cur.start).trim();
    if (i === 0 && headText) parts.push({ prefixBody: headText });
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : text.length;
    const body = text.slice(cur.end, nextStart).trim();
    parts.push({
      title: `${cur.title} — ${cur.tag}`,
      subtitle: cur.tech,
      date: '',
      bullets: body ? [body] : [],
      details: body,
    });
    cursor = nextStart;
  }
  return parts;
}

function splitProjectHeaderFromLine(line) {
  const m = String(line || '').trim().match(PROJECT_HEADER_LINE_RE);
  if (!m) return null;
  const fullRest = m[3].trim();
  // Sometimes PDF line omits newline before description sentence: "... Supabase Built full-stack ..."
  const descSplit = fullRest.match(/^(.*?)\s+((?:Built|Engineered|Developed|Created|Designed|Implemented|Led|Architected|Performed|Trained|Deployed|Automated|Analyzed|Integrated|Launched|Crafted)\b.*)$/);
  if (descSplit) {
    return {
      title: `${m[1].trim()} — ${m[2].trim()}`,
      subtitle: descSplit[1].trim(),
      firstBody: descSplit[2].trim(),
    };
  }
  return {
    title: `${m[1].trim()} — ${m[2].trim()}`,
    subtitle: fullRest,
    firstBody: '',
  };
}

function joinWrappedLines(lines, secKey = '') {
  const merged = [];
  for (const raw of lines) {
    const s = String(raw || '').trim();
    if (!s) continue;
    const isBullet = /^[•\-*●▪▸►‣]\s*/.test(s);
    const isLabelRow = /^[A-Za-z][A-Za-z \/&-]{1,26}:\s+\S+/.test(s);
    const isMetaLine = /^(Tools|Tech|Stack|Live|Link|Relevant coursework|Bachelor|Master|B\.Tech|M\.Tech|B\.E|GPA|SGPA|CGPA)\b/i.test(s);
    const isProjectHeader = secKey === 'projects' && (PROJECT_HEADER_LINE_RE.test(s) || /^[A-Z][A-Za-z0-9 &'/\-]{1,45}\s*(?:—|–)\s+.+\|/.test(s));
    if (isBullet || isLabelRow || isMetaLine || isProjectHeader) {
      merged.push(s.replace(/^[●▪▸►‣]/, '•'));
      continue;
    }
    if (merged.length === 0) {
      merged.push(s);
      continue;
    }
    const prev = merged[merged.length - 1];
    const prevIsMeta = /^(Tools|Tech|Stack|Live|Link|Bachelor|Master|B\.Tech|M\.Tech|B\.E)\b/i.test(prev);
    const prevIsLabel = /^[A-Za-z][A-Za-z \/&-]{1,26}:\s+/.test(prev) && !prevIsMeta;
    const prevIsProjHdr = secKey === 'projects' && PROJECT_HEADER_LINE_RE.test(prev);
    const startsLower = s[0] === s[0].toLowerCase() && /[a-z]/.test(s[0]);
    const isShortOrphan = s.split(/\s+/).length <= 2 && !/[.!?:)]$/.test(prev);
    const prevEndsOpen = !/[.!?:)]$/.test(prev) && !DATE_RIGHT_RE.test(prev) && !prevIsMeta && !prevIsProjHdr;

    if (prevIsLabel && !/[.!?]$/.test(prev)) {
      merged[merged.length - 1] = `${prev} ${s}`;
    } else if ((startsLower || isShortOrphan || (prevEndsOpen && s.length > 15)) && !prevIsMeta && !prevIsProjHdr && !DATE_RIGHT_RE.test(s)) {
      merged[merged.length - 1] = `${prev} ${s}`;
    } else {
      merged.push(s);
    }
  }
  return merged;
}

function parseEntries(sectionText, secKey) {
  if (!sectionText) return [];
  const blocks = sectionText.split(/\n\s*\n+/).filter((b) => b.trim());
  const entries = [];
  for (const block of blocks) {
    const rawLines = block.split('\n').filter((l) => l.trim());
    if (!rawLines.length) continue;
    // Skip stray section headings accidentally inside a block
    if (rawLines.length === 1 && matchHeading(rawLines[0])[0]) continue;
    const lines = joinWrappedLines(rawLines, secKey);

    if (secKey === 'projects') {
      // Split multiple projects inside one block by PROJECT_HEADER_LINE_RE
      let current = null;
      for (const ln of lines) {
        const s = ln.trim();
        if (matchHeading(s)[0]) continue;
        const projHdr = splitProjectHeaderFromLine(s);
        if (projHdr) {
          if (current) entries.push(current);
          const [tClean, date] = splitLineAndDate(projHdr.title);
          current = {
            title: tClean,
            date,
            subtitle: projHdr.subtitle,
            bullets: projHdr.firstBody ? [projHdr.firstBody] : [],
            details: '',
          };
          continue;
        }
        if (!current) {
          const [title, date] = splitLineAndDate(s);
          current = { title, date, subtitle: '', bullets: [], details: '' };
        } else if (/^[•\-*]/.test(s)) {
          current.bullets.push(s.replace(/^[•\-*]\s*/, '').trim());
        } else if (!current.subtitle && /^(Tools|Tech|Stack|Live)\b/i.test(s)) {
          current.subtitle = s;
        } else {
          current.bullets.push(s.replace(/^[•\-*]\s*/, '').trim());
        }
      }
      if (current) entries.push(current);
      continue;
    }

    const [title, date] = splitLineAndDate(lines[0]);
    let subtitle = '';
    const bullets = [];
    for (let i = 1; i < lines.length; i++) {
      const s = lines[i].trim();
      if (/^[•\-*]/.test(s)) {
        bullets.push(s.replace(/^[•\-*]\s*/, '').trim());
      } else if (
        !subtitle &&
        (/^(Tools|Tech|Stack|Live|Bachelor|Master|B\.Tech|M\.Tech|B\.E|Diploma|GPA|SGPA|CGPA|Coursework)\b/i.test(s) ||
          (secKey === 'education' && s.length < 120))
      ) {
        subtitle = s;
      } else {
        bullets.push(s.replace(/^[•\-*]\s*/, '').trim());
      }
    }
    entries.push({ title, date, subtitle, bullets, details: bullets.join(' ') });
  }

  if (secKey === 'projects') {
    // Second pass: catch any inline consecutive projects flattened into a single bullet/details string!
    const expanded = [];
    for (const e of entries) {
      const flat = (e.bullets || []).join(' ') || e.details || '';
      const splitRes = splitInlineProjectText(flat);
      if (splitRes && splitRes.length > 0) {
        if (splitRes[0].prefixBody) {
          expanded.push({ ...e, bullets: [splitRes[0].prefixBody], details: splitRes[0].prefixBody });
          expanded.push(...splitRes.slice(1));
        } else {
          expanded.push({ ...e, bullets: [], details: '' });
          expanded.push(...splitRes);
        }
      } else {
        const hdrCheck = splitProjectHeaderFromLine(e.title);
        if (hdrCheck) {
          const allB = [...(hdrCheck.firstBody ? [hdrCheck.firstBody] : []), ...(e.bullets || [])];
          expanded.push({
            ...e,
            title: hdrCheck.title,
            subtitle: e.subtitle || hdrCheck.subtitle,
            bullets: allB,
            details: allB.join(' '),
          });
        } else {
          expanded.push({ ...e, details: flat });
        }
      }
    }
    return expanded.filter((e) => e.title && !matchHeading(e.title)[0]);
  }

  return entries;
}

function parseSkillLines(sectionText) {
  if (!sectionText) return [];
  const lines = joinWrappedLines(sectionText.split('\n'));
  const rows = [];
  for (const ln of lines) {
    const idx = ln.indexOf(':');
    if (idx > 0 && idx <= 30) {
      rows.push({ label: ln.slice(0, idx).trim(), items: ln.slice(idx + 1).trim() });
    } else if (rows.length > 0) {
      rows[rows.length - 1].items = `${rows[rows.length - 1].items} ${ln.trim()}`.trim();
    } else {
      rows.push({ label: 'Skills', items: ln.trim() });
    }
  }
  return rows;
}

function extractCertifications(sectionText) {
  if (!sectionText) return [];
  const flat = sectionText.replace(/\s*\n\s*/g, ' ').trim();
  if (flat.includes('•')) return flat.split('•').map((p) => p.replace(/^[\s.;-]+|[\s.;-]+$/g, '')).filter((p) => p.length >= 4);
  return joinWrappedLines(sectionText.split('\n')).map((l) => l.replace(/^[•\-*\d.)\s]+/, '').trim()).filter((l) => l.length >= 4);
}

/**
 * Full-fidelity client-side resume parser — preserves 100% of original sections,
 * headings, order, tagline, contact details, dates, subtitles, bullets, skills, and certifications.
 */
export function parseResumeTextFull(text, fileName = 'resume.pdf', pageCount = 1, extractedHyperlinks = []) {
  const cleanText = String(text || '').replace(/\r\n/g, '\n').replace(/[●▪▸►‣⁃]/g, '• ').replace(/\n{3,}/g, '\n\n').trim();
  const sections = { header: [] };
  const orderedSections = [];
  let curKey = 'header';

  for (const line of cleanText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) {
      sections[curKey] = sections[curKey] || [];
      sections[curKey].push('');
      continue;
    }
    const [key, label] = matchHeading(trimmed);
    if (key) {
      curKey = key;
      sections[curKey] = sections[curKey] || [];
      if (!orderedSections.some((o) => o.key === key)) orderedSections.push({ key, heading: label });
    } else {
      sections[curKey] = sections[curKey] || [];
      sections[curKey].push(line);
    }
  }

  const joined = {};
  for (const [k, arr] of Object.entries(sections)) {
    const val = arr.join('\n').trim();
    if (val) joined[k] = val;
  }

  // Header metadata
  const headerZone = joined.header && joined.header.length > 20 ? joined.header : cleanText.slice(0, 800);
  const emailM = cleanText.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/);
  const phoneM = (headerZone + '\n' + cleanText.slice(0, 1200)).match(/(?:\+?\d{1,3}[\s.\-]?)?(?:\(?\d{3,5}\)?[\s.\-]?)\d{3,5}(?:[\s.\-]?\d{2,5})?/);
  let phone = '';
  if (phoneM) {
    const dig = phoneM[0].replace(/\D/g, '');
    if (dig.length >= 10 && dig.length <= 13) phone = phoneM[0].trim();
  }
  const linkedinM = cleanText.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%]+/i);
  const githubM = cleanText.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9\-_]+/i);
  const instagramM = cleanText.match(/(?:https?:\/\/)?(?:www\.)?instagram\.com\/[A-Za-z0-9._\-]+/i);
  const portfolioM = cleanText.match(/https?:\/\/(?!(?:www\.)?(?:linkedin|github|facebook|twitter|instagram)\.com)[A-Za-z0-9.\-]+\.[A-Za-z]{2,}[^\s,)|]*/i);
  const locM = headerZone.match(/\b([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?,\s*(?:India|USA|US|UK|Canada|Germany|Singapore|Remote|Maharashtra|Karnataka|Delhi|Telangana|Tamil Nadu|Uttar Pradesh|Gujarat|California|New York|Texas))\b/);

  let eyebrow = '';
  let name = '';
  let tagline = '';
  for (const rawLn of headerZone.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (/[@|]|https?:|linkedin|github/i.test(rawLn)) continue;
    const collapsed = collapseSpacedLetters(rawLn);
    if (/\d{4,}/.test(collapsed)) continue;
    if ((rawLn.includes('•') || rawLn.includes(' - ') || rawLn.includes(' · ')) && collapsed.split(/\s+/).length >= 3) {
      tagline = rawLn.replace(/\s{2,}/g, ' ').replace(/\s*[\-·•]\s*/g, ' • ').replace(/^[ •]+|[ •]+$/g, '');
      continue;
    }
    const words = collapsed.split(/\s+/);
    if (!name && words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Za-z.'\-]+$/.test(w))) {
      if (/\b(design|engineer|developer|analyst|architect|scientist|manager|specialist|researcher|consultant|intern|marketing|finance)\b/i.test(collapsed)) {
        eyebrow = collapsed.toUpperCase();
      } else {
        name = collapsed === collapsed.toUpperCase()
          ? collapsed.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
          : collapsed;
      }
    } else if (!eyebrow && words.length >= 1 && words.length <= 4 && collapsed.length <= 32) {
      eyebrow = collapsed.toUpperCase();
    }
  }

  // Split combined "EDUCATION & CERTIFICATIONS" section cleanly into education & certifications!
  if (joined.education_certifications) {
    const eduLines = [];
    const certLines = [];
    for (const ln of joined.education_certifications.split('\n')) {
      const t = ln.trim();
      if (!t) continue;
      if (/\b(b\.?\s*tech|m\.?\s*tech|b\.?\s*e\.?|m\.?\s*e\.?|b\.?\s*sc|m\.?\s*sc|bca|mca|bba|mba|bachelor|master|ph\.?d|diploma|university|college|institute|school|cgpa|sgpa|gpa|20\d{2}\s*[–\-]|19\d{2}\s*[–\-])\b/i.test(t) && !/\b(certified|certification|hackathon|finalist|winner|award|coursera|udemy|google\s+career|aws\s+certified|ibm|meta\s+certified)\b/i.test(t)) {
        eduLines.push(t);
      } else {
        certLines.push(t);
      }
    }
    if (eduLines.length && !joined.education) {
      joined.education = eduLines.join('\n');
      const idx = orderedSections.findIndex((o) => o.key === 'education_certifications');
      if (idx >= 0) orderedSections[idx] = { key: 'education', heading: 'EDUCATION' };
    }
    if (certLines.length && !joined.certifications) {
      joined.certifications = certLines.join('\n');
      if (!orderedSections.some((o) => o.key === 'certifications')) {
        orderedSections.push({ key: 'certifications', heading: 'CERTIFICATIONS & ACHIEVEMENTS' });
      }
    }
    delete joined.education_certifications;
  }

  const education = parseEntries(joined.education || '', 'education');
  const experience = parseEntries(joined.experience || '', 'experience');
  const internships = parseEntries(joined.internships || '', 'internships');
  const projects = parseEntries(joined.projects || '', 'projects');
  const skillLines = parseSkillLines(joined.skills || '');
  const certifications = extractCertifications(joined.certifications || '');
  const certificationsRaw = (joined.certifications || '').replace(/\s*\n\s*/g, ' ').trim();
  const summary = (joined.summary || '').replace(/\s*\n\s*/g, ' ').trim();

  // Merge embedded PDF link annotations + inline visible URLs into one deduplicated hyperlinks list
  const urlRe = /(?:https?:\/\/[^\s,)|]+|(?:www\.)?(?:linkedin|github|instagram)\.com\/[A-Za-z0-9._\-/%]+|\b[A-Za-z0-9][A-Za-z0-9\-]*\.(?:vercel\.app|netlify\.app|github\.io|dev|me|io)(?:\/[^\s,)|]*)?)/gi;
  const allLinks = [];
  const seenLink = new Set();
  for (const rawLink of [...(extractedHyperlinks || []), ...(cleanText.match(urlRe) || [])]) {
    const cleaned = String(rawLink || '').trim().replace(/[.,;:!?]+$/, '');
    if (!cleaned || cleaned.includes('@') && !cleaned.startsWith('mailto:')) continue;
    const norm = /^(https?:\/\/|mailto:|tel:)/i.test(cleaned) ? cleaned : `https://${cleaned}`;
    if (!seenLink.has(norm.toLowerCase())) {
      seenLink.add(norm.toLowerCase());
      allLinks.push(norm);
    }
  }

  let highestEduTier = 0;
  let highestEdu = 'Not specified';
  for (const [pat, label, tier] of DEGREE_PATTERNS) {
    if (pat.test(cleanText) && tier > highestEduTier) {
      highestEduTier = tier;
      highestEdu = label;
    }
  }

  const explicitYearsM = [...cleanText.matchAll(/\b(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp|working)\b/gi)];
  const estYears = explicitYearsM.length ? Math.max(...explicitYearsM.map((m) => Number(m[1]))) : (experience.length > 0 ? 1 : 0);

  const bulletCount = Math.max(
    (cleanText.match(/^\s*[•\-*]\s+\S+/gm) || []).length,
    [...experience, ...internships, ...projects].reduce((a, e) => a + (e.bullets?.length || 0), 0)
  );

  return {
    file_name: fileName,
    page_count: pageCount,
    word_count: cleanText.split(/\s+/).filter(Boolean).length,
    bullet_count: bulletCount,
    extracted_text: cleanText,
    sections_found: Object.keys(joined).filter((k) => k !== 'header').sort(),
    ordered_sections: orderedSections,
    header_meta: { eyebrow, tagline },
    contact: {
      name,
      email: emailM?.[0] || '',
      phone,
      location: locM?.[1] || '',
      linkedin_url: linkedinM?.[0] || '',
      github_url: githubM?.[0] || '',
      instagram_url: instagramM?.[0] || '',
      portfolio_url: portfolioM?.[0] || '',
    },
    summary,
    education,
    highest_education_tier: highestEduTier,
    highest_education: highestEdu,
    experience,
    internships,
    estimated_years_experience: estYears,
    projects,
    skill_lines: skillLines,
    certifications,
    certifications_raw: certificationsRaw,
    hyperlinks: allLinks,
  };
}
