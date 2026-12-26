import React, { useEffect, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import api from '../../services/api';
import { StatCard, LoadingState } from '../../components/UI';
import { BarChart3, TrendingUp } from 'lucide-react';

export default function AdminAnalyticsPage() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get('/admin/analytics').then((res) => setData(res.data)).finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState message="Loading Platform Insights..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#371E3B]">Platform Insights</h1>
        <p className="text-sm text-[#716893] mt-0.5">Live SQL aggregations across active jobs, skills, resumes, and recommendations.</p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard icon={TrendingUp} label="Avg ATS Readiness" value={`${data?.avg_ats_score ?? 0}/100`} accent="indigo" />
        <StatCard icon={BarChart3} label="Avg Job Match Score" value={`${data?.avg_match_score ?? 0}%`} accent="emerald" />
        <StatCard icon={BarChart3} label="Active Job Categories" value={data?.jobs_by_category?.length ?? 0} accent="amber" />
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card p-6">
          <h2 className="text-base font-bold text-[#371E3B] mb-4">Most Demanded Skills</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.demanded_skills || []} layout="vertical" margin={{ left: 20, right: 16 }}>
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#716893' }} />
                <YAxis type="category" dataKey="skill_name" width={100} tick={{ fontSize: 11, fill: '#371E3B' }} />
                <Tooltip contentStyle={{ borderRadius: 14, borderColor: '#E2CF91' }} />
                <Bar dataKey="job_count" name="Jobs Requiring" fill="#6D9DB1" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-6">
          <h2 className="text-base font-bold text-[#371E3B] mb-4">Active Jobs by Category</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.jobs_by_category || []} layout="vertical" margin={{ left: 30, right: 16 }}>
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#716893' }} />
                <YAxis type="category" dataKey="category" width={140} tick={{ fontSize: 10, fill: '#371E3B' }} />
                <Tooltip contentStyle={{ borderRadius: 14, borderColor: '#E2CF91' }} />
                <Bar dataKey="count" name="Active Jobs" fill="#97BAB3" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-6">
          <h2 className="text-base font-bold text-[#371E3B] mb-4">ATS Readiness Distribution</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.ats_distribution || []}>
                <XAxis dataKey="range" tick={{ fontSize: 12, fill: '#716893' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#716893' }} />
                <Tooltip contentStyle={{ borderRadius: 14, borderColor: '#E2CF91' }} />
                <Bar dataKey="count" name="Resumes" fill="#6D9DB1" radius={[8, 8, 0, 0]} maxBarSize={54} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-6">
          <h2 className="text-base font-bold text-[#371E3B] mb-4">Most Frequently Missing Skills</h2>
          {(data?.top_missing_skills || []).length === 0 ? (
            <p className="text-xs text-[#716893]">Upload resumes to generate recommendation gap statistics.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.top_missing_skills || []} layout="vertical" margin={{ left: 20, right: 16 }}>
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#716893' }} />
                  <YAxis type="category" dataKey="skill_name" width={100} tick={{ fontSize: 11, fill: '#371E3B' }} />
                  <Tooltip contentStyle={{ borderRadius: 14, borderColor: '#E2CF91' }} />
                  <Bar dataKey="count" name="Times Missing" fill="#C62828" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
