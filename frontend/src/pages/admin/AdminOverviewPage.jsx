import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, FileText, Briefcase, Target, Tags, Cpu, Activity } from 'lucide-react';
import api from '../../services/api';
import { StatCard, LoadingState } from '../../components/UI';

export default function AdminOverviewPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get('/admin/dashboard')
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState message="Loading admin overview..." />;
  const s = data?.stats || {};
  const model = data?.model_info || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#371E3B]">Admin Dashboard</h1>
          <p className="text-sm text-[#716893] mt-0.5">Manage jobs, skills, users, and scoring insights in one place.</p>
        </div>
        <div className="flex gap-2">
          <Link to="/admin/jobs" className="btn-primary !py-2 !text-xs">Manage Jobs</Link>
          <Link to="/admin/model" className="btn-secondary !py-2 !text-xs"><Cpu className="h-3.5 w-3.5" /> ML Studio</Link>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard onClick={() => navigate('/admin/users')} icon={Users} label="Total Users" value={s.total_users ?? 0} hint="Click to manage users" accent="indigo" />
        <StatCard onClick={() => navigate('/admin/analytics')} icon={FileText} label="Resumes Analyzed" value={s.total_resumes ?? 0} hint={`Avg ATS: ${s.avg_ats_score ?? 0}/100`} accent="emerald" />
        <StatCard onClick={() => navigate('/admin/jobs')} icon={Briefcase} label="Active / Total Jobs" value={`${s.active_jobs ?? 0} / ${s.total_jobs ?? 0}`} hint="Click to manage jobs" accent="amber" />
        <StatCard onClick={() => navigate('/admin/skills')} icon={Target} label="Recommendations" value={s.total_recommendations ?? 0} hint={`${s.total_skills ?? 0} canonical skills`} accent="indigo" />
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 card p-6 space-y-4">
          <h2 className="text-base font-bold text-[#371E3B] flex items-center gap-2"><Cpu className="h-4 w-4 text-[#371E3B]" /> Scoring Model Status</h2>
          {model.trained ? (
            <div className="space-y-3 text-sm">
              <div className="flex justify-between"><span className="text-[#716893]">ATS Ensemble R² (holdout)</span><strong className="text-[#4B7B8F]">{model.metrics.ats_regressor.r2_holdout}</strong></div>
              <div className="flex justify-between"><span className="text-[#716893]">ATS Ensemble MAE</span><strong>{model.metrics.ats_regressor.mae_points} pts</strong></div>
              <div className="flex justify-between"><span className="text-[#716893]">Domain Classifier Acc.</span><strong className="text-[#371E3B]">{Math.round(model.metrics.domain_classifier.accuracy_holdout * 100)}%</strong></div>
              <div className="flex justify-between"><span className="text-[#716893]">Training Samples</span><strong>{model.metrics.training_samples}</strong></div>
              <p className="text-xs text-[#716893] pt-2 border-t border-[#371E3B]/8">Last trained: {new Date(model.metrics.trained_at).toLocaleString()}</p>
            </div>
          ) : (
            <p className="text-xs text-[#371E3B] bg-[#F0E3B7] rounded-2xl p-3">Models not yet trained. Visit ML Model Studio to train on local SQLite data.</p>
          )}
          <div className="grid grid-cols-2 gap-2 pt-2">
            <Link to="/admin/skills" className="btn-secondary !py-2 !text-xs"><Tags className="h-3.5 w-3.5" /> Skills</Link>
            <Link to="/admin/users" className="btn-secondary !py-2 !text-xs"><Users className="h-3.5 w-3.5" /> Users</Link>
          </div>
        </div>

        <div className="lg:col-span-7 card p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-bold text-[#371E3B] flex items-center gap-2"><Activity className="h-4 w-4 text-[#4B7B8F]" /> Recent User Movements</h2>
            <Link to="/admin/activity" className="text-xs font-semibold text-[#6D9DB1] hover:text-[#371E3B] underline underline-offset-4">
              View All Activity →
            </Link>
          </div>
          <div className="divide-y divide-[#371E3B]/8 max-h-80 overflow-y-auto">
            {(data?.recent_activity || []).map((log) => (
              <div key={log.log_id} className="py-2.5 flex items-start justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                    <span className="inline-flex rounded-full bg-[#EAE8F2] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#371E3B]">{log.action}</span>
                    <span className="font-semibold text-[#371E3B]">{log.actor_name || 'System'}</span>
                    {log.actor_email && <span className="text-[#716893]">({log.actor_email})</span>}
                  </div>
                  <p className="text-[#534A72] truncate">{log.details}</p>
                </div>
                <span className="text-[#716893] shrink-0">{new Date(log.created_at).toLocaleString()}</span>
              </div>
            ))}
            {(data?.recent_activity || []).length === 0 && <p className="text-xs text-[#716893]">No activity recorded yet.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
