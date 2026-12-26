import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  MapPin,
  Briefcase,
  GraduationCap,
  Crosshair,
  ExternalLink,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { ScoreRing, EligibilityBadge, SkillBadge, LoadingState } from '../../components/UI';

export default function JobMatchDetailPage() {
  const { recommendationId } = useParams();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [rec, setRec] = useState(null);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    api.get(`/recommendations/${recommendationId}`)
      .then((res) => setRec(res.data.recommendation))
      .catch((err) => toast(err.message, 'error'))
      .finally(() => setLoading(false));
  }, [recommendationId]);

  const toggleSave = async () => {
    try {
      if (rec.is_saved) {
        await api.delete(`/jobs/${rec.job_id}/save`);
        setRec({ ...rec, is_saved: false });
      } else {
        await api.post(`/jobs/${rec.job_id}/save`);
        setRec({ ...rec, is_saved: true });
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleApply = async () => {
    setApplying(true);
    try {
      await api.post('/applications', { job_id: rec.job_id, resume_id: rec.resume_id });
      setRec({ ...rec, application_status: 'Applied' });
      toast('Application tracked in your local account!', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setApplying(false);
    }
  };

  if (loading) return <LoadingState message="Loading match breakdown..." />;
  if (!rec) return <div className="card p-10 text-center text-sm text-[#716893]">Recommendation not found.</div>;

  const checks = rec.eligibility_checks || {};

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <Link to="/jobs" className="inline-flex items-center gap-1.5 text-sm font-medium text-[#534A72] hover:text-[#371E3B]">
        <ArrowLeft className="h-4 w-4" /> Back to Jobs
      </Link>

      {/* Header card */}
      <div className="card p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#371E3B]">{rec.category}</span>
            <EligibilityBadge status={rec.eligibility_status} />
          </div>
          <h1 className="text-2xl font-bold text-[#371E3B]">{rec.title}</h1>
          <p className="text-sm font-medium text-[#534A72]">{rec.company}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#716893] pt-1">
            <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {rec.location} ({rec.work_mode})</span>
            <span className="inline-flex items-center gap-1"><Briefcase className="h-3.5 w-3.5" /> {rec.employment_type} · {rec.experience_required}</span>
            <span className="inline-flex items-center gap-1"><GraduationCap className="h-3.5 w-3.5" /> {rec.education_required}</span>
          </div>
          <div className="flex flex-wrap gap-2 pt-3">
            <button onClick={handleApply} disabled={applying || Boolean(rec.application_status)} className="btn-primary !py-2">
              {rec.application_status ? `Applied (${rec.application_status})` : 'Track Application'}
            </button>
            <button onClick={toggleSave} className="btn-secondary !py-2">
              {rec.is_saved ? <BookmarkCheck className="h-4 w-4 text-[#371E3B]" /> : <Bookmark className="h-4 w-4" />}
              {rec.is_saved ? 'Saved' : 'Save Job'}
            </button>
            {rec.application_url && (
              <a href={rec.application_url} target="_blank" rel="noreferrer" className="btn-secondary !py-2">
                Demo Link <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>

        <div className="flex items-center gap-5 shrink-0 bg-[#FAF6E9] border border-[#371E3B]/8 rounded-2xl p-4">
          <ScoreRing score={rec.match_score} size={108} stroke={10} label="Weighted Match" />
          <div className="space-y-2 text-xs">
            <div><span className="text-[#716893] block">Required Skills</span><strong className="text-[#371E3B]">{Math.round(rec.required_match_score)}%</strong></div>
            <div><span className="text-[#716893] block">Preferred Skills</span><strong className="text-[#371E3B]">{Math.round(rec.preferred_match_score)}%</strong></div>
            <div><span className="text-[#716893] block">TF-IDF Similarity</span><strong className="text-[#371E3B]">{Math.round(rec.semantic_score)}%</strong></div>
          </div>
        </div>
      </div>

      {/* Warning if not eligible */}
      {rec.eligibility_status === 'Not Eligible' && (
        <div className="flex items-start gap-3 rounded-2xl border border-[#C62828] bg-[#C62828]/10 p-4 text-sm text-[#8C1D1D]">
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-[#C62828]" />
          <div>
            <p className="font-bold">Heads up: a required job criterion is not met yet</p>
            <p className="text-xs mt-0.5">Even with strong skill overlap, this role is flagged as Not Eligible because a mandatory experience or education criterion was not satisfied.</p>
          </div>
        </div>
      )}

      {/* Eligibility Assessment Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { key: 'required_skills', title: 'Mandatory Skills' },
          { key: 'experience', title: 'Experience Fit' },
          { key: 'education', title: 'Education Fit' },
          { key: 'location', title: 'Location & Mode' },
        ].map(({ key, title }) => {
          const item = checks[key] || { passed: true, status: 'Unknown', label: 'Not specified' };
          return (
            <div key={key} className={`card p-4 border ${item.passed ? 'border-[#371E3B]' : 'border-[#C62828]'}`}>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-bold text-[#371E3B]">{title}</span>
                {item.passed ? (
                  <CheckCircle2 className="h-4 w-4 text-[#4B7B8F]" />
                ) : (
                  <XCircle className="h-4 w-4 text-[#C62828]" />
                )}
              </div>
              <p className="text-xs text-[#534A72] leading-snug">{item.label}</p>
            </div>
          );
        })}
      </div>

      {/* Matched vs Missing Skills */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="card p-6 space-y-4">
          <h2 className="text-base font-bold text-[#371E3B] flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5" /> Matched Skills ({rec.matched_skills.length})
          </h2>
          <div>
            <p className="text-xs font-semibold text-[#716893] mb-2">Mandatory Matched ({rec.matched_required_skills.length})</p>
            <div className="flex flex-wrap gap-2">
              {rec.matched_required_skills.map((s) => <SkillBadge key={s} name={s} variant="matched" />)}
              {rec.matched_required_skills.length === 0 && <span className="text-xs text-[#716893]">None yet.</span>}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-[#716893] mb-2">Preferred Matched ({rec.matched_preferred_skills.length})</p>
            <div className="flex flex-wrap gap-2">
              {rec.matched_preferred_skills.map((s) => <SkillBadge key={s} name={s} variant="matched" />)}
              {rec.matched_preferred_skills.length === 0 && <span className="text-xs text-[#716893]">None yet.</span>}
            </div>
          </div>
        </div>

        <div className="card p-6 space-y-4">
          <h2 className="text-base font-bold text-[#8C1D1D] flex items-center gap-2">
            <XCircle className="h-5 w-5" /> Missing Skills ({rec.missing_skills.length})
          </h2>
          <div>
            <p className="text-xs font-semibold text-[#716893] mb-2">Mandatory Gaps ({rec.missing_required_skills.length})</p>
            <div className="flex flex-wrap gap-2">
              {rec.missing_required_skills.map((s) => <SkillBadge key={s} name={s} variant="missing" />)}
              {rec.missing_required_skills.length === 0 && <span className="text-xs text-[#4B7B8F] font-medium">All mandatory skills matched!</span>}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-[#716893] mb-2">Preferred Gaps ({rec.missing_preferred_skills.length})</p>
            <div className="flex flex-wrap gap-2">
              {rec.missing_preferred_skills.map((s) => <SkillBadge key={s} name={s} variant="preferred" />)}
              {rec.missing_preferred_skills.length === 0 && <span className="text-xs text-[#716893]">No preferred gaps.</span>}
            </div>
          </div>
        </div>
      </div>

      {/* Reasons & Suggestions */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="card p-6">
          <h2 className="text-base font-bold text-[#371E3B] mb-3">Why This Job Was Ranked Here</h2>
          <ul className="space-y-2 text-sm text-[#534A72]">
            {(rec.reasons || []).map((r, i) => (
              <li key={i} className="flex items-start gap-2"><CheckCircle2 className="h-4 w-4 text-[#371E3B] shrink-0 mt-0.5" /> {r}</li>
            ))}
          </ul>
        </div>
        <div className="card p-6">
          <h2 className="text-base font-bold text-[#371E3B] mb-3 flex items-center gap-2">
            <Crosshair className="h-4 w-4 text-[#4B7B8F]" /> How to Boost Your Match
          </h2>
          <ul className="space-y-2 text-sm text-[#534A72]">
            {(rec.suggestions || []).map((s, i) => (
              <li key={i} className="flex items-start gap-2"><Crosshair className="h-4 w-4 text-[#4B7B8F] shrink-0 mt-0.5" /> {s}</li>
            ))}
            {(rec.suggestions || []).length === 0 && <li className="text-[#371E3B]">Excellent alignment with this role!</li>}
          </ul>
        </div>
      </div>

      {/* Full Description */}
      <div className="card p-6">
        <h2 className="text-base font-bold text-[#371E3B] mb-2">Role Description</h2>
        <p className="text-sm text-[#534A72] leading-relaxed">{rec.description}</p>
        {rec.all_job_skills?.length > 0 && (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF6E9] text-[#716893] uppercase">
                <tr>
                  <th className="px-3 py-2 rounded-l-lg">Skill</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2 rounded-r-lg">Weight</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#371E3B]/8">
                {rec.all_job_skills.map((s) => (
                  <tr key={s.skill_id}>
                    <td className="px-3 py-2 font-semibold text-[#371E3B]">{s.skill_name}</td>
                    <td className="px-3 py-2 text-[#716893]">{s.category}</td>
                    <td className="px-3 py-2">{s.is_required ? <span className="text-[#C62828] font-semibold">Required</span> : <span className="text-[#716893]">Preferred</span>}</td>
                    <td className="px-3 py-2 font-mono">{s.weight}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
