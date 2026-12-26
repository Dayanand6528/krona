import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, MapPin, Bookmark, BookmarkCheck, Briefcase, Clock, ArrowRight, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { EditorialTag } from '../../components/KronaBrand';
import { EligibilityBadge, SkillBadge, ShardMeter, LoadingState, EmptyState } from '../../components/UI';

export default function JobsPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [jobs, setJobs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({
    q: '', category: 'All', work_mode: 'All', employment_type: 'All', experience: 'All', min_match: '', sort: 'match', page: 1,
  });

  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => ({ ...f, q: searchInput, page: 1 })), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchJobs = async () => {
    setLoading(true);
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== '' && v !== 'All'));
      const { data } = await api.get('/jobs', { params: { ...params, limit: 9 } });
      setJobs(data.jobs || []);
      setCategories(data.categories || []);
      setTotal(data.total || 0);
      setTotalPages(data.total_pages || 1);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchJobs(); }, [filters]);

  const toggleSave = async (job) => {
    try {
      if (job.is_saved) { await api.delete(`/jobs/${job.job_id}/save`); toast('Removed from saved jobs.', 'info'); }
      else { await api.post(`/jobs/${job.job_id}/save`); toast('Saved to your list!', 'success'); }
      setJobs((prev) => prev.map((j) => (j.job_id === job.job_id ? { ...j, is_saved: !j.is_saved } : j)));
    } catch (err) { toast(err.message, 'error'); }
  };

  const handleApply = async (job) => {
    try {
      await api.post('/applications', { job_id: job.job_id });
      toast(`Added ${job.title} to your application tracker!`, 'success');
      setJobs((prev) => prev.map((j) => (j.job_id === job.job_id ? { ...j, application_status: 'Applied' } : j)));
    } catch (err) { toast(err.message, 'error'); }
  };

  const handleRegenerate = async () => {
    setRefreshing(true);
    try {
      const { data } = await api.post('/recommendations/generate', {});
      toast(data.message, 'success');
      fetchJobs();
    } catch (err) { toast(err.message, 'error'); }
    finally { setRefreshing(false); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <EditorialTag label="Matching Jobs" />
          <h1 className="mt-2 font-display text-3xl font-bold text-[#371E3B]">Jobs matched to your skills</h1>
          <p className="text-sm text-[#534A72] mt-0.5">Showing {total} open sample roles, ordered by your best fit first.</p>
        </div>
        <button onClick={handleRegenerate} disabled={refreshing} className="btn-secondary !py-2 !text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh Matches
        </button>
      </div>

      {/* Smooth Filter Bar */}
      <div className="card-sand p-4 space-y-3">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="h-4 w-4 text-[#716893] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input className="input pl-10" placeholder="Search by job title, company, or skill..." value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
          </div>
          <select className="input" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value, page: 1 })}>
            <option value="All">All Categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="input" value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value, page: 1 })}>
            <option value="match">Sort: Best Match</option>
            <option value="newest">Sort: Newest</option>
            <option value="title">Sort: Title (A–Z)</option>
          </select>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <select className="input !py-2 !text-xs" value={filters.work_mode} onChange={(e) => setFilters({ ...filters, work_mode: e.target.value, page: 1 })}>
            <option value="All">Any Work Style</option><option value="Remote">Remote</option><option value="Hybrid">Hybrid</option><option value="Onsite">Onsite</option>
          </select>
          <select className="input !py-2 !text-xs" value={filters.employment_type} onChange={(e) => setFilters({ ...filters, employment_type: e.target.value, page: 1 })}>
            <option value="All">Any Job Type</option><option value="Full-time">Full-time</option><option value="Internship">Internship</option><option value="Part-time">Part-time</option>
          </select>
          <select className="input !py-2 !text-xs" value={filters.experience} onChange={(e) => setFilters({ ...filters, experience: e.target.value, page: 1 })}>
            <option value="All">Any Experience</option><option value="entry">Entry / Fresher</option><option value="mid">Mid (1–3 yrs)</option><option value="senior">Senior (3+ yrs)</option>
          </select>
          <select className="input !py-2 !text-xs" value={filters.min_match} onChange={(e) => setFilters({ ...filters, min_match: e.target.value, page: 1 })}>
            <option value="">Any Match %</option><option value="25">25%+ Match</option><option value="50">50%+ Match</option><option value="70">70%+ Match</option>
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingState message="Finding matching jobs..." />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No jobs matched those filters"
          description="Try clearing a filter or searching with a broader keyword."
          action={<button className="btn-secondary" onClick={() => { setSearchInput(''); setFilters({ q: '', category: 'All', work_mode: 'All', employment_type: 'All', experience: 'All', min_match: '', sort: 'match', page: 1 }); }}>Clear Filters</button>}
        />
      ) : (
        <>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
            {jobs.map((job) => (
              <div key={job.job_id} className="card card-hover p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[11px] font-medium text-[#716893]">{job.category}</span>
                      <h3 className="font-display text-base font-bold text-[#371E3B] mt-0.5 leading-snug">{job.title}</h3>
                      <p className="text-xs font-medium text-[#534A72]">{job.company}</p>
                    </div>
                    <button onClick={() => toggleSave(job)} className="rounded-xl border border-[#371E3B]/10 bg-[#FAF6E9] p-2 text-[#534A72] hover:bg-[#F0E3B7] hover:text-[#371E3B] shrink-0 transition" title={job.is_saved ? 'Remove bookmark' : 'Save job'}>
                      {job.is_saved ? <BookmarkCheck className="h-4 w-4 text-[#6D9DB1]" /> : <Bookmark className="h-4 w-4" />}
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#534A72]">
                    <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-[#6D9DB1]" /> {job.location}</span>
                    <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-[#716893]" /> {job.experience_required}</span>
                  </div>

                  <div className="mt-4 rounded-2xl bg-[#FAF6E9] p-3.5 space-y-2">
                    {job.match_score !== null ? (
                      <>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-[#534A72]">Skill Match</span>
                          <span className="font-mono text-sm font-bold text-[#371E3B]">{Math.round(job.match_score)}%</span>
                        </div>
                        <ShardMeter percentage={job.match_score} tone={job.match_score >= 70 ? 'sage' : job.match_score >= 45 ? 'cerulean' : 'amber'} height="h-2.5" />
                        <div className="flex items-center justify-between pt-0.5">
                          <EligibilityBadge status={job.eligibility_status} />
                          <span className="text-[11px] font-medium text-[#534A72]">{job.salary_range}</span>
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-[#534A72]">Upload a resume to see how well you match this job.</p>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(job.skills || []).slice(0, 5).map((s) => (
                      <SkillBadge key={s.skill_id} name={s.skill_name} variant={s.is_required ? 'required' : 'preferred'} />
                    ))}
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[#371E3B]/8 flex items-center gap-2">
                  {job.recommendation_id ? (
                    <Link to={`/recommendations/${job.recommendation_id}`} className="btn-secondary flex-1 !py-2 !text-xs">
                      See Details <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : (
                    <Link to="/upload" className="btn-secondary flex-1 !py-2 !text-xs">Upload Resume</Link>
                  )}
                  <button
                    disabled={Boolean(job.application_status)}
                    onClick={() => handleApply(job)}
                    className={`flex-1 !py-2 !text-xs ${job.application_status ? 'btn-emerald opacity-80' : 'btn-primary'}`}
                  >
                    {job.application_status ? job.application_status : 'Apply'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <button disabled={filters.page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })} className="btn-secondary !py-2 !px-3.5 !text-xs">
                <ChevronLeft className="h-4 w-4" /> Previous
              </button>
              <span className="text-xs font-semibold text-[#534A72]">Page {filters.page} of {totalPages}</span>
              <button disabled={filters.page >= totalPages} onClick={() => setFilters({ ...filters, page: filters.page + 1 })} className="btn-secondary !py-2 !px-3.5 !text-xs">
                Next <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
