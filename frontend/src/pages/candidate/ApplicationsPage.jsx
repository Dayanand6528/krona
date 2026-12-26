import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Briefcase, Trash2, ArrowRight } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { EligibilityBadge, LoadingState, EmptyState } from '../../components/UI';

export default function ApplicationsPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState('applied');
  const [loading, setLoading] = useState(true);
  const [applications, setApplications] = useState([]);
  const [savedJobs, setSavedJobs] = useState([]);

  const load = async () => {
    setLoading(true);
    try {
      const [appRes, savedRes] = await Promise.all([api.get('/applications'), api.get('/jobs/saved')]);
      setApplications(appRes.data.applications || []);
      setSavedJobs(savedRes.data.jobs || []);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const updateStatus = async (appId, status) => {
    try {
      await api.patch(`/applications/${appId}`, { status });
      setApplications((prev) => prev.map((a) => (a.application_id === appId ? { ...a, status } : a)));
      toast('Application status updated.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const unsave = async (jobId) => {
    try {
      await api.delete(`/jobs/${jobId}/save`);
      setSavedJobs((prev) => prev.filter((j) => j.job_id !== jobId));
      toast('Removed from saved jobs.', 'info');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  if (loading) return <LoadingState message="Loading applications & saved jobs..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#371E3B]">Saved Jobs & Applications</h1>
          <p className="text-sm text-[#716893] mt-0.5">All records are saved locally in your SQLite database.</p>
        </div>
        <div className="inline-flex rounded-2xl border border-[#371E3B]/12 bg-white p-1">
          <button
            onClick={() => setTab('applied')}
            className={`rounded-2xl px-4 py-1.5 text-xs font-semibold transition ${tab === 'applied' ? 'bg-[#371E3B] text-white' : 'text-[#534A72] hover:bg-[#FAF6E9]'}`}
          >
            Applied ({applications.length})
          </button>
          <button
            onClick={() => setTab('saved')}
            className={`rounded-2xl px-4 py-1.5 text-xs font-semibold transition ${tab === 'saved' ? 'bg-[#371E3B] text-white' : 'text-[#534A72] hover:bg-[#FAF6E9]'}`}
          >
            Saved ({savedJobs.length})
          </button>
        </div>
      </div>

      {tab === 'applied' ? (
        applications.length === 0 ? (
          <EmptyState
            icon={Briefcase}
            title="No tracked applications yet"
            description="Browse recommended jobs and click Apply Now to track your progress here."
            action={<Link to="/jobs" className="btn-primary">Explore Jobs</Link>}
          />
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#FAF6E9] text-xs uppercase text-[#716893]">
                <tr>
                  <th className="px-5 py-3.5">Job</th>
                  <th className="px-5 py-3.5">Match</th>
                  <th className="px-5 py-3.5">Applied On</th>
                  <th className="px-5 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#371E3B]/8">
                {applications.map((a) => (
                  <tr key={a.application_id} className="hover:bg-[#F0E3B7]/35">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-[#371E3B]">{a.title}</p>
                      <p className="text-xs text-[#716893]">{a.company} · {a.location} ({a.work_mode})</p>
                    </td>
                    <td className="px-5 py-4">
                      {a.match_score !== null ? (
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[#371E3B]">{Math.round(a.match_score)}%</span>
                          <EligibilityBadge status={a.eligibility_status} />
                        </div>
                      ) : '—'}
                    </td>
                    <td className="px-5 py-4 text-xs text-[#716893]">{new Date(a.applied_at).toLocaleDateString()}</td>
                    <td className="px-5 py-4">
                      <select
                        className="input !py-1.5 !text-xs !w-36"
                        value={a.status}
                        onChange={(e) => updateStatus(a.application_id, e.target.value)}
                      >
                        {['Applied', 'Shortlisted', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn'].map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : savedJobs.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title="No saved jobs"
          description="Bookmark roles that interest you while browsing recommendations."
          action={<Link to="/jobs" className="btn-primary">Browse Jobs</Link>}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {savedJobs.map((j) => (
            <div key={j.job_id} className="card p-5 flex items-center justify-between gap-4">
              <div>
                <p className="font-bold text-[#371E3B]">{j.title}</p>
                <p className="text-xs text-[#716893]">{j.company} · {j.location} ({j.work_mode})</p>
                {j.match_score !== null && <p className="text-xs font-semibold text-[#371E3B] mt-1">Match: {Math.round(j.match_score)}%</p>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {j.recommendation_id && (
                  <Link to={`/recommendations/${j.recommendation_id}`} className="btn-secondary !py-1.5 !px-3 !text-xs">
                    Details <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
                <button onClick={() => unsave(j.job_id)} className="rounded-2xl border border-[#371E3B]/12 p-2 text-[#716893] hover:text-[#C62828]">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
