import React, { useEffect, useState } from 'react';
import { Target, CheckCircle2, BookOpen } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { SkillBadge, LoadingState } from '../../components/UI';

export default function SkillGapsPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('All');
  const [data, setData] = useState(null);

  const load = async (cat) => {
    setLoading(true);
    try {
      const res = await api.get('/recommendations/skill-gaps', { params: { category: cat } });
      setData(res.data);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(category);
  }, [category]);

  const updateProgress = async (skillId, status) => {
    try {
      await api.put(`/recommendations/skill-gaps/${skillId}/progress`, { status });
      setData((prev) => ({
        ...prev,
        missing_skills_priority: prev.missing_skills_priority.map((m) =>
          m.skill_id === skillId ? { ...m, learning_status: status } : m
        ),
      }));
      toast(`Marked as "${status}"`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const chartData = (data?.missing_skills_priority || []).slice(0, 10).map((m) => ({
    name: m.skill_name.length > 14 ? m.skill_name.slice(0, 12) + '…' : m.skill_name,
    jobs: m.job_count,
    required: m.required_count,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#371E3B]">Skills to Learn Next</h1>
          <p className="text-sm text-[#716893] mt-0.5">
            Missing skills ranked strictly by job frequency and importance weight across active jobs.
          </p>
        </div>
        <select className="input !w-auto" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="All">All Job Categories</option>
          {(data?.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {loading ? (
        <LoadingState message="Computing demand-weighted skill gaps..." />
      ) : (
        <>
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 card p-6">
              <h2 className="text-base font-bold text-[#371E3B] mb-1">Most Frequently Missing Skills</h2>
              <p className="text-xs text-[#716893] mb-4">Across {data?.total_jobs_analyzed || 0} active jobs in selected category</p>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} layout="vertical" margin={{ left: 16, right: 16 }}>
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#716893' }} />
                    <YAxis type="category" dataKey="name" width={105} tick={{ fontSize: 11, fill: '#371E3B' }} />
                    <Tooltip contentStyle={{ borderRadius: 14, borderColor: '#E2CF91' }} />
                    <Bar dataKey="jobs" name="Jobs Requiring" fill="#6D9DB1" radius={[0, 6, 6, 0]} />
                    <Bar dataKey="required" name="Mandatory In" fill="#C62828" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 card p-6">
              <h2 className="text-base font-bold text-[#371E3B] flex items-center gap-2 mb-3">
                <CheckCircle2 className="h-5 w-5 text-[#4B7B8F]" /> In-Demand Skills You Have
              </h2>
              <div className="flex flex-wrap gap-2">
                {(data?.possessed_skills_in_demand || []).map((s) => (
                  <SkillBadge key={s.skill_id} name={`${s.skill_name} (${s.job_count} jobs)`} variant="matched" />
                ))}
                {(!data?.possessed_skills_in_demand || data.possessed_skills_in_demand.length === 0) && (
                  <p className="text-xs text-[#716893]">Upload a resume to compare your current skills against job demand.</p>
                )}
              </div>
            </div>
          </div>

          <div className="card p-6">
            <h2 className="text-base font-bold text-[#371E3B] flex items-center gap-2 mb-4">
              <Target className="h-5 w-5 text-[#371E3B]" /> Priority Skills to Learn Next
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#FAF6E9] text-xs uppercase text-[#716893]">
                  <tr>
                    <th className="px-4 py-3 rounded-l-xl">Skill</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3">Demand</th>
                    <th className="px-4 py-3">Suggested Focus</th>
                    <th className="px-4 py-3 rounded-r-xl">Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#371E3B]/8">
                  {(data?.missing_skills_priority || []).map((m) => (
                    <tr key={m.skill_id} className="hover:bg-[#F0E3B7]/35">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#371E3B]">{m.skill_name}</p>
                        <p className="text-xs text-[#716893]">{m.category}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          m.priority === 'High' ? 'bg-[#C62828] text-[#8C1D1D]' : m.priority === 'Medium' ? 'bg-[#F0E3B7] text-[#371E3B]' : 'bg-[#EAE8F2] text-[#534A72]'
                        }`}>{m.priority}</span>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#534A72]">
                        <strong>{m.job_count}</strong> jobs ({m.required_count} mandatory)
                      </td>
                      <td className="px-4 py-3 text-xs text-[#534A72] max-w-xs">
                        <span className="inline-flex items-start gap-1.5"><BookOpen className="h-3.5 w-3.5 text-[#6D9DB1] shrink-0 mt-0.5" /> {m.suggested_topic}</span>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          className="input !py-1.5 !px-2.5 !text-xs !w-36"
                          value={m.learning_status}
                          onChange={(e) => updateProgress(m.skill_id, e.target.value)}
                        >
                          <option value="Not Started">Not Started</option>
                          <option value="Learning">Learning</option>
                          <option value="Completed">Completed</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
