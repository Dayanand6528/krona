import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText, Briefcase, CheckCircle2, AlertTriangle, Upload, ArrowRight, Target, TrendingUp } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from 'recharts';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { ColorSpine, EditorialTag } from '../../components/KronaBrand';
import { ScoreRing, ShardMeter, StatCard, EligibilityBadge, LoadingState, EmptyState } from '../../components/UI';

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [profileData, setProfileData] = useState(null);
  const [recData, setRecData] = useState({ resume: null, recommendations: [] });
  const [resumes, setResumes] = useState([]);
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    Promise.all([
      api.get('/profile'),
      api.get('/recommendations'),
      api.get('/resumes'),
      api.get('/profile/notifications'),
    ])
      .then(([profRes, recRes, resRes, notifRes]) => {
        setProfileData(profRes.data);
        setRecData(recRes.data);
        setResumes(resRes.data.resumes || []);
        setNotifications((notifRes.data.notifications || []).slice(0, 4));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState message="Loading your dashboard..." />;

  const latestResume = resumes[0] || null;
  const recs = recData.recommendations || [];
  const atsScore = latestResume?.ats_readiness_score ?? 0;
  const breakdown = latestResume?.ats_breakdown?.breakdown || [];
  const uniqueMatched = new Set(recs.flatMap((r) => r.matched_skills || []));
  const uniqueMissing = new Set(recs.slice(0, 8).flatMap((r) => r.missing_skills || []));
  const eligibleCount = recs.filter((r) => r.eligibility_status === 'Eligible').length;
  const suggestions = latestResume?.ats_breakdown?.suggestions || [];

  const barData = breakdown.map((b) => ({
    name: b.label.replace(' & Impact', '').replace(' & Certs', '').replace('Information', 'Info'),
    pct: Math.round(b.percentage),
  }));

  return (
    <div className="space-y-6">
      {/* Smooth Welcome Banner */}
      <div className="rounded-3xl overflow-hidden bg-[#371E3B] text-[#FAF6E9] shadow-card">
        <ColorSpine thickness="h-1.5" />
        <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3">
            <EditorialTag label="Resume & ATS Workspace" dark />
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
              Hello, {user?.name?.split(' ')[0] || 'there'}
            </h1>
            <p className="text-sm text-[#C5DBD6] max-w-xl leading-relaxed">
              {latestResume
                ? `Your latest resume (${latestResume.file_name}) is analyzed. Strongest career area: ${latestResume.predicted_domain || 'General'}.`
                : 'Start by uploading your PDF or DOCX resume to receive an explainable ATS score, editing advice, and a polished black & white resume PDF.'}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link to="/upload" className="btn-emerald !py-2.5">
                <Upload className="h-4 w-4" /> {latestResume ? 'Upload Updated Resume' : 'Upload Resume'}
              </Link>
              <Link to="/analysis" className="rounded-xl bg-[#FAF6E9]/15 hover:bg-[#FAF6E9]/25 px-4 py-2.5 text-sm font-semibold text-[#FAF6E9] inline-flex items-center gap-2 transition">
                View ATS Report <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-5 shrink-0 bg-[#FFFCF4] text-[#371E3B] rounded-3xl p-5 shadow-lift">
            <ScoreRing score={atsScore} size={106} stroke={8} label="" />
            <div className="min-w-[145px]">
              <p className="text-xs font-medium text-[#716893]">Resume Score</p>
              <p className="font-display text-lg font-bold leading-tight mt-0.5">
                {latestResume ? latestResume.ats_breakdown?.readiness_band || 'Ready' : 'Not scored yet'}
              </p>
              <p className="text-[11px] text-[#534A72] mt-2.5 mb-1">
                Profile complete: <strong>{profileData?.completion_percentage ?? 0}%</strong>
              </p>
              <ShardMeter percentage={profileData?.completion_percentage ?? 0} tone="sage" height="h-2.5" />
            </div>
          </div>
        </div>
      </div>

      {/* Friendly KPI Summary */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard onClick={() => navigate('/analysis')} icon={TrendingUp} label="ATS Score" value={latestResume ? `${atsScore}` : '—'} hint={latestResume ? 'Click to view full report' : 'Upload a resume first'} accent="cerulean" />
        <StatCard onClick={() => navigate('/jobs')} icon={Briefcase} label="Role Benchmarks" value={recs.length} hint={`${eligibleCount} strong keyword fits`} accent="sage" />
        <StatCard onClick={() => navigate('/analysis')} icon={CheckCircle2} label="Skills Matched" value={uniqueMatched.size} hint="Click to inspect skills" accent="amethyst" />
        <StatCard onClick={() => navigate('/skill-gaps')} icon={AlertTriangle} label="Skills to Add" value={uniqueMissing.size} hint="Click to open roadmap" accent="amber" />
      </div>

      {!latestResume ? (
        <div className="space-y-6">
          <EmptyState
            icon={FileText}
            title="Let’s get started with your resume"
            description="Upload a PDF or DOCX resume and we’ll instantly show your readiness score, your strengths, and the best-fitting roles."
            action={<Link to="/upload" className="btn-primary"><Upload className="h-4 w-4" /> Upload My Resume</Link>}
          />
          <div className="grid sm:grid-cols-3 gap-4">
            {[
              { step: 'Step 1', title: 'Upload your resume', desc: 'PDF or DOCX files up to 10 MB.', to: '/upload' },
              { step: 'Step 2', title: 'Review your score', desc: 'See clear tips to make it stronger.', to: '/analysis' },
              { step: 'Step 3', title: 'Enhance & export PDF', desc: 'Review editing tips and download a single-page B&W resume.', to: '/analysis' },
            ].map((item) => (
              <Link key={item.step} to={item.to} className="card-sand card-hover p-5 block">
                <span className="text-xs font-semibold text-[#716893]">{item.step}</span>
                <p className="font-display font-bold text-[#371E3B] mt-1">{item.title}</p>
                <p className="text-xs text-[#534A72] mt-1">{item.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 card p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="font-display text-lg font-bold text-[#371E3B]">Your Score by Category</h2>
                <p className="text-xs text-[#716893]">How strongly each part of your resume scores</p>
              </div>
              <Link to="/analysis" className="text-xs font-semibold text-[#6D9DB1] hover:text-[#371E3B] transition">
                See full report →
              </Link>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ top: 8, right: 12, left: -16, bottom: 8 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#534A72' }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#716893' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v) => [`${v}%`, 'Score']} contentStyle={{ borderRadius: 14, border: '1px solid #E2CF91', backgroundColor: '#FFFCF4' }} />
                  <Bar dataKey="pct" radius={[10, 10, 10, 10]} maxBarSize={38}>
                    {barData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.pct >= 75 ? '#97BAB3' : entry.pct >= 50 ? '#6D9DB1' : '#716893'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 card-sage p-6 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-[#371E3B] flex items-center gap-2">
                <Target className="h-4 w-4 text-[#4B7B8F]" /> Quick Ways to Improve
              </h2>
              <Link to="/skill-gaps" className="text-xs font-semibold text-[#371E3B] underline underline-offset-2">Skills →</Link>
            </div>
            <div className="space-y-3 flex-1">
              {suggestions.slice(0, 4).map((s, i) => (
                <div key={i} className="rounded-2xl bg-[#FFFCF4] p-3.5 shadow-soft">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[#371E3B]">{s.category}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      s.priority === 'High' ? 'bg-[#C62828]/12 text-[#8C1D1D]' : s.priority === 'Medium' ? 'bg-[#F0E3B7] text-[#371E3B]' : 'bg-[#E1EEF3] text-[#4B7B8F]'
                    }`}>{s.priority}</span>
                  </div>
                  <p className="text-xs text-[#534A72] leading-relaxed">{s.tip}</p>
                </div>
              ))}
              {suggestions.length === 0 && (
                <p className="text-sm text-[#371E3B] bg-[#FFFCF4] rounded-2xl p-4">Your resume is in great shape! Check out Skills to Learn to grow even further.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {recs.length > 0 && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 card p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-[#371E3B]">Top Role Keyword Benchmarks</h2>
              <Link to="/jobs" className="text-xs font-semibold text-[#6D9DB1] hover:text-[#371E3B]">View all ({recs.length}) →</Link>
            </div>
            <div className="divide-y divide-[#371E3B]/8">
              {recs.slice(0, 5).map((r) => (
                <Link
                  key={r.recommendation_id}
                  to={`/recommendations/${r.recommendation_id}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 px-3 -mx-3 rounded-2xl hover:bg-[#F5EED6]/60 transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-display font-bold text-[#371E3B] text-sm">{r.title}</p>
                      <EligibilityBadge status={r.eligibility_status} />
                    </div>
                    <p className="text-xs text-[#716893] mt-0.5">{r.company} · {r.location} · {r.employment_type}</p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <p className="font-mono text-base font-bold text-[#371E3B]">{Math.round(r.match_score)}%</p>
                      <p className="text-[11px] text-[#716893]">Match</p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-[#716893]" />
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 card p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-[#371E3B]">Recent Updates</h2>
              <Link to="/notifications" className="text-xs font-semibold text-[#6D9DB1] hover:text-[#371E3B]">See all →</Link>
            </div>
            <div className="space-y-3">
              {notifications.map((n) => (
                <div key={n.notification_id} className="rounded-2xl bg-[#FAF6E9] p-3">
                  <p className="text-xs font-semibold text-[#371E3B]">{n.title}</p>
                  <p className="text-xs text-[#534A72] mt-0.5 line-clamp-2">{n.message}</p>
                </div>
              ))}
              {notifications.length === 0 && <p className="text-xs text-[#716893]">You’re all caught up.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
