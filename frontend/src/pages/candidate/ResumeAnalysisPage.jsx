import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FileText,
  RefreshCw,
  CheckCircle2,
  Info,
  Save,
  Upload,
  Briefcase,
  GraduationCap,
  FolderGit2,
  Award,
  Download,
  FileDown,
  Lightbulb,
  CheckSquare,
  Square,
  Edit3,
  Copy,
  ExternalLink,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { EditorialTag } from '../../components/KronaBrand';
import { ScoreRing, ShardMeter, SkillBadge, LoadingState, EmptyState, Modal } from '../../components/UI';

const INLINE_URL_RE = /(\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b|https?:\/\/[^\s,)|]+|(?:www\.)?(?:linkedin|github|instagram)\.com\/[A-Za-z0-9._\-/%]+|\b[A-Za-z0-9][A-Za-z0-9\-]*\.(?:vercel\.app|netlify\.app|github\.io|dev|me|io)(?:\/[^\s,)|]*)?)/gi;

function normalizeHref(raw) {
  const s = String(raw || '').trim().replace(/[.,;:!?]+$/, '');
  if (!s) return '';
  if (/^(https?:\/\/|mailto:|tel:)/i.test(s)) return s;
  if (s.includes('@')) return `mailto:${s}`;
  return `https://${s}`;
}

function LinkifiedText({ text, className = '' }) {
  if (!text) return null;
  const parts = [];
  const src = String(text);
  INLINE_URL_RE.lastIndex = 0;
  let last = 0;
  let m;
  while ((m = INLINE_URL_RE.exec(src)) !== null) {
    if (m.index > last) parts.push(src.slice(last, m.index));
    const raw = m[0];
    const clean = raw.replace(/[.,;:!?]+$/, '');
    const trailing = raw.slice(clean.length);
    const href = normalizeHref(clean);
    parts.push(
      <a
        key={`${m.index}-${clean}`}
        href={href}
        target={href.startsWith('mailto:') ? undefined : '_blank'}
        rel="noopener noreferrer"
        className="underline decoration-[#6D9DB1] underline-offset-2 text-[#23566B] font-medium hover:text-[#371E3B] break-all"
      >
        {clean}
      </a>
    );
    if (trailing) parts.push(trailing);
    last = m.index + raw.length;
  }
  if (last < src.length) parts.push(src.slice(last));
  return <span className={className}>{parts}</span>;
}

function downloadBlob(blob, filename) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export default function ResumeAnalysisPage() {
  const [params] = useSearchParams();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [resumes, setResumes] = useState([]);
  const [resume, setResume] = useState(null);
  const [saving, setSaving] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [downloadingResume, setDownloadingResume] = useState(false);
  const [checkedAdvice, setCheckedAdvice] = useState({});
  const [resumeModalOpen, setResumeModalOpen] = useState(false);

  const [editContact, setEditContact] = useState({});
  const [editHeadline, setEditHeadline] = useState('');
  const [editTagline, setEditTagline] = useState('');
  const [editYears, setEditYears] = useState(0);
  const [editEduTier, setEditEduTier] = useState(0);
  const [editSummary, setEditSummary] = useState('');
  const [editing, setEditing] = useState(false);

  const loadResume = async (resumeId) => {
    setLoading(true);
    try {
      const listRes = await api.get('/resumes');
      const list = listRes.data.resumes || [];
      setResumes(list);
      const targetId = resumeId || list[0]?.resume_id;
      if (!targetId) { setResume(null); return; }
      const { data } = await api.get(`/resumes/${targetId}`);
      setResume(data.resume);
      const pd = data.resume.parsed_data || {};
      setEditContact(pd.contact || {});
      setEditHeadline('');
      setEditTagline(pd.header_meta?.tagline || '');
      setEditYears(pd.estimated_years_experience || 0);
      setEditEduTier(pd.highest_education_tier || 0);
      setEditSummary(pd.summary || '');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadResume(params.get('resume_id')); }, [params]);

  const handleSaveCorrections = async () => {
    if (!resume) return;
    setSaving(true);
    try {
      const { data } = await api.put(`/resumes/${resume.resume_id}`, {
        parsed_data: {
          contact: editContact,
          summary: editSummary,
          estimated_years_experience: Number(editYears),
          highest_education_tier: Number(editEduTier),
        },
      });
      setResume(data.resume);
      setEditing(false);
      toast('Details updated and job matches refreshed!', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReanalyze = async () => {
    if (!resume) return;
    setReanalyzing(true);
    try {
      const { data } = await api.post(`/resumes/${resume.resume_id}/analyze`, {});
      setResume(data.resume);
      toast('Score updated with the latest model.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setReanalyzing(false);
    }
  };

  const handleDownloadReportPdf = async () => {
    if (!resume) return;
    setDownloadingReport(true);
    try {
      const res = await api.get(`/resumes/${resume.resume_id}/report-pdf`, { responseType: 'blob' });
      const base = (resume.file_name || 'resume').replace(/\.[^.]+$/, '');
      downloadBlob(res.data, `${base}_Readiness_Report.pdf`);
      toast('Analysis report PDF downloaded!', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setDownloadingReport(false);
    }
  };

  const handleDownloadEditedResumePdf = async () => {
    if (!resume) return;
    setDownloadingResume(true);
    try {
      const res = await api.post(
        `/resumes/${resume.resume_id}/edited-resume-pdf`,
        {
          resume_data: {
            contact: editContact,
            headline: editHeadline,
            tagline: editTagline,
            summary: editSummary,
            estimated_years_experience: Number(editYears),
          },
        },
        { responseType: 'blob' }
      );
      const base = (editContact.name || 'Candidate').replace(/[^a-zA-Z0-9_-]/g, '_');
      downloadBlob(res.data, `${base}_Ready_Resume.pdf`);
      toast('Ready-to-apply structured resume PDF downloaded!', 'success');
      setResumeModalOpen(false);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setDownloadingResume(false);
    }
  };

  const toggleAdvice = (idx) => {
    setCheckedAdvice((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const copyExample = (text) => {
    navigator.clipboard?.writeText(text);
    toast('Example copied to clipboard!', 'info');
  };

  if (loading) return <LoadingState message="Loading your resume score..." />;
  if (!resume) {
    return (
      <EmptyState
        icon={FileText}
        title="No resume checked yet"
        description="Upload a PDF or DOCX resume to see your score, detailed editing advice, and download a ready-to-apply resume PDF."
        action={<Link to="/upload" className="btn-primary"><Upload className="h-4 w-4" /> Upload Resume</Link>}
      />
    );
  }

  const pd = resume.parsed_data || {};
  const ats = resume.ats_breakdown || {};
  const breakdown = ats.breakdown || [];
  const suggestions = ats.suggestions || [];
  const techSkills = (resume.skills || []).filter((s) => (s.category || '').toLowerCase() !== 'soft skills');
  const softSkills = (resume.skills || []).filter((s) => (s.category || '').toLowerCase() === 'soft skills');
  const dom = ats.domain_prediction || {};
  const completedCount = Object.values(checkedAdvice).filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* Header + Primary PDF Downloads */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <EditorialTag label="Resume Score & Downloads" />
          <h1 className="mt-2 font-display text-3xl font-bold text-[#371E3B]">Your Readiness Report</h1>
          <p className="text-xs text-[#716893] mt-0.5">{resume.file_name} · Uploaded {new Date(resume.uploaded_at).toLocaleString()}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {resumes.length > 1 && (
            <select className="input !w-auto !py-2 !text-xs" value={resume.resume_id} onChange={(e) => loadResume(e.target.value)}>
              {resumes.map((r) => (
                <option key={r.resume_id} value={r.resume_id}>{r.file_name} ({r.ats_readiness_score})</option>
              ))}
            </select>
          )}
          <button onClick={handleReanalyze} disabled={reanalyzing} className="btn-secondary !py-2 !text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${reanalyzing ? 'animate-spin' : ''}`} /> Refresh Score
          </button>
          <button onClick={handleDownloadReportPdf} disabled={downloadingReport} className="btn-cerulean !py-2 !text-xs">
            <Download className="h-3.5 w-3.5" /> {downloadingReport ? 'Creating PDF...' : 'Download Report PDF'}
          </button>
          <button onClick={() => setResumeModalOpen(true)} className="btn-primary !py-2 !text-xs">
            <FileDown className="h-3.5 w-3.5" /> Download Edited Resume PDF
          </button>
        </div>
      </div>

      {/* Friendly Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-2xl bg-[#E1EEF3] px-4 py-3 text-xs text-[#371E3B]">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-[#4B7B8F]" />
        <span><strong>Good to know:</strong> {ats.disclaimer}</span>
      </div>

      {/* Score Ring + 7-Part Breakdown */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 card-sand p-6 flex flex-col items-center justify-center text-center">
          <ScoreRing score={resume.ats_readiness_score} size={156} stroke={11} label={ats.readiness_band} sublabel={ats.scoring_model} />
          <div className="mt-5 w-full grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-2xl bg-[#FFFCF4] p-3 shadow-soft">
              <p className="text-[11px] text-[#716893]">Checklist Score</p>
              <p className="font-mono text-lg font-bold text-[#371E3B] mt-0.5">{ats.rubric_score ?? '—'}</p>
            </div>
            <div className="rounded-2xl bg-[#371E3B] text-[#FAF6E9] p-3 shadow-soft">
              <p className="text-[11px] text-[#C5DBD6]">Model Estimate</p>
              <p className="font-mono text-lg font-bold mt-0.5">{ats.ml_predicted_score ?? '—'}</p>
            </div>
          </div>
          {dom.predicted_domain && (
            <div className="mt-4 w-full rounded-2xl bg-[#E3EFEC] p-3.5 text-left space-y-2">
              <div>
                <p className="text-[11px] font-semibold text-[#4B7B8F]">Best-matching career area</p>
                <p className="font-display text-sm font-bold text-[#371E3B] mt-0.5">{dom.predicted_domain} ({dom.confidence}%)</p>
              </div>
              {Array.isArray(dom.top_domains) && dom.top_domains.length > 1 && (
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#371E3B]/8">
                  {dom.top_domains.slice(1, 3).map((d) => (
                    <span key={d.domain} className="rounded-full bg-[#FFFCF4] px-2.5 py-0.5 text-[10px] font-medium text-[#534A72]">
                      {d.domain} ({d.probability}%)
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 card p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="font-display text-lg font-bold text-[#371E3B]">How your score breaks down</h2>
            <button onClick={() => setEditing(!editing)} className="text-xs font-semibold text-[#6D9DB1] hover:text-[#371E3B] inline-flex items-center gap-1 transition">
              <Edit3 className="h-3.5 w-3.5" /> {editing ? 'Close editor' : 'Fix parsed details'}
            </button>
          </div>
          <div className="space-y-4">
            {breakdown.map((b, i) => (
              <div key={b.key}>
                <div className="flex items-center justify-between text-sm mb-1.5">
                  <span className="font-semibold text-[#371E3B]">{b.label}</span>
                  <span className="font-mono text-xs font-bold text-[#371E3B]">
                    {b.score} <span className="text-[#716893] font-normal">/ {b.max_score}</span>
                  </span>
                </div>
                <ShardMeter percentage={b.percentage} tone={['cerulean', 'sage', 'amethyst', 'plum', 'amber', 'cerulean', 'sage'][i % 7]} />
                <p className="text-xs text-[#534A72] mt-1">{b.note}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Inline Editor for fixing parsed fields */}
      {editing && (
        <div className="card-sand p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-[#371E3B]">Fix any details we read incorrectly</h2>
          <div className="grid sm:grid-cols-3 gap-4">
            <div><label className="label">Full Name</label><input className="input" value={editContact.name || ''} onChange={(e) => setEditContact({ ...editContact, name: e.target.value })} /></div>
            <div><label className="label">Email</label><input className="input" value={editContact.email || ''} onChange={(e) => setEditContact({ ...editContact, email: e.target.value })} /></div>
            <div><label className="label">Phone</label><input className="input" value={editContact.phone || ''} onChange={(e) => setEditContact({ ...editContact, phone: e.target.value })} /></div>
            <div><label className="label">Location</label><input className="input" value={editContact.location || ''} onChange={(e) => setEditContact({ ...editContact, location: e.target.value })} /></div>
            <div><label className="label">Years of Experience</label><input className="input" type="number" step="0.5" min="0" value={editYears} onChange={(e) => setEditYears(e.target.value)} /></div>
            <div>
              <label className="label">Highest Education</label>
              <select className="input" value={editEduTier} onChange={(e) => setEditEduTier(Number(e.target.value))}>
                <option value={0}>Not specified</option><option value={1}>High School</option><option value={2}>Diploma</option>
                <option value={3}>Bachelor's</option><option value={4}>Master's</option><option value={5}>PhD</option>
              </select>
            </div>
          </div>
          <div><label className="label">Summary</label><textarea className="input min-h-[85px]" value={editSummary} onChange={(e) => setEditSummary(e.target.value)} /></div>
          <div className="flex justify-end">
            <button onClick={handleSaveCorrections} disabled={saving} className="btn-primary">
              <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save & Refresh Matches'}
            </button>
          </div>
        </div>
      )}

      {/* ============ DEDICATED EDITING ADVICE PANEL (WHAT & WHY) ============ */}
      <section className="card-sage p-6 sm:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="rounded-2xl bg-[#FFFCF4] p-3 text-[#4B7B8F] shadow-soft shrink-0">
              <Lightbulb className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-[#371E3B]">Editing Advice: What to Change &amp; Why</h2>
              <p className="text-xs text-[#534A72] mt-0.5">
                Follow each note below to understand exactly what to update, why it helps you get shortlisted, and copy-ready examples.
              </p>
            </div>
          </div>
          {suggestions.length > 0 && (
            <span className="rounded-full bg-[#FFFCF4] px-3.5 py-1.5 text-xs font-semibold text-[#371E3B] shadow-soft self-start sm:self-center">
              {completedCount} of {suggestions.length} reviewed
            </span>
          )}
        </div>

        {suggestions.length === 0 ? (
          <div className="rounded-2xl bg-[#FFFCF4] p-5 flex items-center gap-3 text-sm text-[#371E3B]">
            <CheckCircle2 className="h-5 w-5 text-[#4B7B8F] shrink-0" />
            <span>Your resume covers every core section cleanly! Click <strong>Download Edited Resume PDF</strong> above to export a fresh, ready-to-apply copy.</span>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {suggestions.map((s, i) => {
              const done = Boolean(checkedAdvice[i]);
              const what = s.what_to_edit || s.tip;
              const why = s.why_to_edit || 'Helps reviewers and resume readers understand your fit faster.';
              return (
                <div
                  key={i}
                  className={`rounded-2xl bg-[#FFFCF4] p-5 shadow-soft transition-all flex flex-col justify-between ${
                    done ? 'opacity-65 ring-1 ring-[#97BAB3]' : 'ring-1 ring-[#371E3B]/6'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleAdvice(i)}
                        className="inline-flex items-center gap-2 text-xs font-bold text-[#371E3B] hover:text-[#6D9DB1] transition"
                      >
                        {done ? <CheckSquare className="h-4 w-4 text-[#4B7B8F]" /> : <Square className="h-4 w-4 text-[#716893]" />}
                        <span>{s.category}</span>
                      </button>
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        s.priority === 'High'
                          ? 'bg-[#C62828]/12 text-[#8C1D1D]'
                          : s.priority === 'Medium'
                          ? 'bg-[#F0E3B7] text-[#371E3B]'
                          : 'bg-[#E1EEF3] text-[#4B7B8F]'
                      }`}>
                        {s.priority} Priority
                      </span>
                    </div>

                    <div className="space-y-2 text-xs leading-relaxed">
                      <div>
                        <span className="font-semibold text-[#371E3B] block mb-0.5">What to edit</span>
                        <p className={`text-[#371E3B]/90 ${done ? 'line-through' : ''}`}>{what}</p>
                      </div>
                      <div>
                        <span className="font-semibold text-[#6D9DB1] block mb-0.5">Why it matters</span>
                        <p className="text-[#534A72]">{why}</p>
                      </div>
                      {s.example && (
                        <div className="rounded-xl bg-[#FAF6E9] p-3 flex items-start justify-between gap-2">
                          <div>
                            <span className="font-semibold text-[#716893] text-[10px] uppercase tracking-wider block mb-0.5">Example</span>
                            <p className="text-[#371E3B] italic">{s.example}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyExample(s.example)}
                            className="rounded-lg p-1.5 text-[#716893] hover:bg-[#F0E3B7] hover:text-[#371E3B] shrink-0"
                            title="Copy example"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Extracted Details Grid */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-[#371E3B]">Contact &amp; Summary</h2>
          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div><span className="text-xs text-[#716893] block">Name</span><strong className="text-[#371E3B]">{pd.contact?.name || 'Not found'}</strong></div>
            <div><span className="text-xs text-[#716893] block">Email</span><strong className="text-[#371E3B]">{pd.contact?.email || 'Not found'}</strong></div>
            <div><span className="text-xs text-[#716893] block">Phone</span><strong className="text-[#371E3B]">{pd.contact?.phone || 'Not found'}</strong></div>
            <div><span className="text-xs text-[#716893] block">Location</span><strong className="text-[#371E3B]">{pd.contact?.location || 'Not found'}</strong></div>
            <div><span className="text-xs text-[#716893] block">Experience</span><strong className="text-[#371E3B]">{pd.estimated_years_experience ?? 0} yrs</strong></div>
            <div><span className="text-xs text-[#716893] block">Education</span><strong className="text-[#371E3B]">{pd.highest_education || 'Not found'}</strong></div>
          </div>
          {pd.summary && <p className="text-sm text-[#534A72] pt-3 border-t border-[#371E3B]/8 leading-relaxed"><LinkifiedText text={pd.summary} /></p>}
          {(() => {
            const links = [...new Set([
              ...(pd.contact?.linkedin_url ? [normalizeHref(pd.contact.linkedin_url)] : []),
              ...(pd.contact?.github_url ? [normalizeHref(pd.contact.github_url)] : []),
              ...(pd.contact?.instagram_url ? [normalizeHref(pd.contact.instagram_url)] : []),
              ...(pd.contact?.portfolio_url ? [normalizeHref(pd.contact.portfolio_url)] : []),
              ...(pd.hyperlinks || []).map(normalizeHref),
            ].filter(Boolean))];
            if (!links.length) return null;
            return (
              <div className="pt-3 border-t border-[#371E3B]/8 space-y-1.5">
                <p className="text-[11px] font-semibold text-[#716893] uppercase tracking-wider">Hyperlinks preserved ({links.length})</p>
                <div className="flex flex-wrap gap-1.5">
                  {links.map((u) => (
                    <a
                      key={u}
                      href={u}
                      target={u.startsWith('mailto:') || u.startsWith('tel:') ? undefined : '_blank'}
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-[#E1EEF3] px-2.5 py-1 text-[11px] font-medium text-[#23566B] hover:bg-[#6D9DB1] hover:text-white transition max-w-full truncate"
                    >
                      <ExternalLink className="h-3 w-3 shrink-0" />
                      <span className="truncate">{u.replace(/^https?:\/\/(www\.)?/i, '').replace(/^(mailto:|tel:)/i, '')}</span>
                    </a>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>

        <div className="card p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-[#371E3B]">Skills We Found ({resume.skills?.length || 0})</h2>
          <div>
            <p className="text-xs font-medium text-[#716893] mb-2">Technical &amp; job skills ({techSkills.length})</p>
            <div className="flex flex-wrap gap-2">
              {techSkills.map((s) => (
                <button
                  key={s.skill_id}
                  type="button"
                  onClick={() => toast(`${s.skill_name} (${s.category || 'Technical'}) — detected as ${s.proficiency}`, 'info')}
                  className="hover:scale-[1.03] transition"
                >
                  <SkillBadge name={`${s.skill_name} · ${s.proficiency}`} variant="required" />
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-medium text-[#716893] mb-2">People &amp; soft skills ({softSkills.length})</p>
            <div className="flex flex-wrap gap-2">
              {softSkills.map((s) => <SkillBadge key={s.skill_id} name={s.skill_name} variant="matched" />)}
            </div>
          </div>
        </div>

        <div className="card p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-[#371E3B] flex items-center gap-2"><Briefcase className="h-4 w-4 text-[#6D9DB1]" /> Experience &amp; Internships</h2>
          {[...(pd.experience || []), ...(pd.internships || [])].map((item, idx) => (
            <div key={idx} className="rounded-2xl bg-[#FAF6E9] p-3.5 space-y-1">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-[#371E3B]">{item.title}</p>
                {item.date && <span className="text-[11px] font-medium text-[#716893] shrink-0">{item.date}</span>}
              </div>
              {item.subtitle && <p className="text-xs font-medium text-[#4B7B8F]"><LinkifiedText text={item.subtitle} /></p>}
              {Array.isArray(item.bullets) && item.bullets.length > 0 ? (
                <ul className="list-disc pl-4 space-y-1 text-xs text-[#534A72] pt-0.5 leading-relaxed">
                  {item.bullets.map((b, bi) => <li key={bi}><LinkifiedText text={b} /></li>)}
                </ul>
              ) : item.details ? (
                <p className="text-xs text-[#534A72] leading-relaxed"><LinkifiedText text={item.details} /></p>
              ) : null}
            </div>
          ))}
          {(pd.experience?.length || 0) + (pd.internships?.length || 0) === 0 && (
            <p className="text-xs text-[#716893]">No work experience section was detected.</p>
          )}
        </div>

        <div className="card p-6 space-y-5">
          <h2 className="font-display text-base font-bold text-[#371E3B] flex items-center gap-2"><GraduationCap className="h-4 w-4 text-[#4B7B8F]" /> Education, Projects &amp; Certificates</h2>

          {(pd.education || []).length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#716893]">Education</p>
              {(pd.education || []).map((e, i) => (
                <div key={i} className="rounded-2xl bg-[#F5EED6] p-3.5 text-xs space-y-0.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-[#371E3B]">{e.degree || e.title}</p>
                    {e.date && <span className="text-[11px] text-[#716893] shrink-0">{e.date}</span>}
                  </div>
                  <p className="text-[#534A72]"><LinkifiedText text={[e.institution !== e.degree ? e.institution : '', e.graduation_year, e.grade].filter(Boolean).join(' · ') || e.subtitle || e.raw} /></p>
                </div>
              ))}
            </div>
          )}

          {(pd.projects || []).length > 0 && (
            <div className="space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#716893]">Projects ({pd.projects.length})</p>
              {(pd.projects || []).map((p, i) => (
                <div key={i} className="rounded-2xl bg-[#FAF6E9] border border-[#371E3B]/8 p-3.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs font-bold text-[#371E3B] flex items-start gap-2 leading-snug">
                      <FolderGit2 className="h-4 w-4 mt-0.5 text-[#6D9DB1] shrink-0" />
                      <span>{p.title}</span>
                    </h3>
                    {p.date && <span className="text-[11px] text-[#716893] shrink-0">{p.date}</span>}
                  </div>
                  {p.subtitle && (
                    <p className="text-[11px] font-medium text-[#4B7B8F] pl-6">
                      <LinkifiedText text={p.subtitle} />
                    </p>
                  )}
                  {Array.isArray(p.bullets) && p.bullets.length > 0 ? (
                    <ul className="list-disc pl-10 space-y-1 text-xs text-[#534A72] leading-relaxed">
                      {p.bullets.map((b, bi) => <li key={bi}><LinkifiedText text={b} /></li>)}
                    </ul>
                  ) : p.details ? (
                    <p className="text-xs text-[#534A72] pl-6 leading-relaxed"><LinkifiedText text={p.details} /></p>
                  ) : null}
                </div>
              ))}
            </div>
          )}

          {(pd.certifications || []).length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#716893]">Certifications &amp; Achievements</p>
              <div className="space-y-1.5">
                {(pd.certifications || []).map((c, i) => (
                  <div key={i} className="text-xs flex items-start gap-2 rounded-xl bg-[#F5EED6]/60 px-3 py-2">
                    <Award className="h-4 w-4 text-[#E5941C] shrink-0 mt-0.5" />
                    <span className="text-[#371E3B]"><LinkifiedText text={c} /></span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal: Quick Review & Download Ready-to-Apply Structured Resume PDF */}
      <Modal
        open={resumeModalOpen}
        onClose={() => setResumeModalOpen(false)}
        title="Download Ready-to-Apply Edited Resume PDF"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#534A72] leading-relaxed rounded-2xl bg-[#E3EFEC] p-3.5">
            Your resume exports in <strong>pure black &amp; white</strong>, on <strong>1 balanced single page</strong>, with <strong>no job title above your name</strong>, equal spacing and indentation throughout, and research-backed keywords aligned strictly to your real experience.
          </p>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="label">Full Name</label>
              <input className="input" value={editContact.name || ''} onChange={(e) => setEditContact({ ...editContact, name: e.target.value })} />
            </div>
            <div>
              <label className="label">Subtitle Tagline (optional)</label>
              <input className="input" placeholder="e.g. INTERACTION DESIGN • UI & PRODUCT DESIGN" value={editTagline} onChange={(e) => setEditTagline(e.target.value)} />
            </div>
            <div>
              <label className="label">Email</label>
              <input className="input" value={editContact.email || ''} onChange={(e) => setEditContact({ ...editContact, email: e.target.value })} />
            </div>
            <div>
              <label className="label">Phone</label>
              <input className="input" value={editContact.phone || ''} onChange={(e) => setEditContact({ ...editContact, phone: e.target.value })} />
            </div>
            <div>
              <label className="label">Location</label>
              <input className="input" value={editContact.location || ''} onChange={(e) => setEditContact({ ...editContact, location: e.target.value })} />
            </div>
            <div>
              <label className="label">LinkedIn URL</label>
              <input className="input" placeholder="linkedin.com/in/your-name" value={editContact.linkedin_url || ''} onChange={(e) => setEditContact({ ...editContact, linkedin_url: e.target.value })} />
            </div>
            <div>
              <label className="label">GitHub URL</label>
              <input className="input" placeholder="github.com/your-handle" value={editContact.github_url || ''} onChange={(e) => setEditContact({ ...editContact, github_url: e.target.value })} />
            </div>
            <div>
              <label className="label">Instagram URL (optional)</label>
              <input className="input" placeholder="instagram.com/your-handle" value={editContact.instagram_url || ''} onChange={(e) => setEditContact({ ...editContact, instagram_url: e.target.value })} />
            </div>
          </div>

          <div>
            <label className="label">Professional Summary (leave blank to auto-draft from your real skills)</label>
            <textarea className="input min-h-[85px]" value={editSummary} onChange={(e) => setEditSummary(e.target.value)} />
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => setResumeModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="button" onClick={handleDownloadEditedResumePdf} disabled={downloadingResume} className="btn-primary">
              <FileDown className="h-4 w-4" />
              {downloadingResume ? 'Building PDF...' : 'Download Ready-to-Apply PDF'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
