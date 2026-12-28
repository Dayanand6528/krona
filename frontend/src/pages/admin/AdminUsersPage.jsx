import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Eye, Upload, FileDown, ExternalLink, FileText, Search, RefreshCw, Download } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { LoadingState, Modal } from '../../components/UI';
import CloudUnlockBar from '../../components/CloudUnlockBar';

const EDU_LABELS = ['Not specified', 'High School', 'Diploma', "Bachelor's", "Master's", 'PhD'];

export default function AdminUsersPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [users, setUsers] = useState([]);
  const [dataSource, setDataSource] = useState('local');
  const [needsCloudAuth, setNeedsCloudAuth] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [inspectResume, setInspectResume] = useState(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectTab, setInspectTab] = useState('structured'); // 'structured' | 'raw' | 'ats'
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'active'

  const handleViewResume = async (resumeId) => {
    setInspectLoading(true);
    setInspectTab('structured');
    setInspectResume({ resume_id: resumeId, loading: true });
    try {
      const { data } = await api.get(`/admin/resumes/${resumeId}`);
      setInspectResume(data.resume);
    } catch (err) {
      toast(err.message || 'Could not load resume.', 'error');
      setInspectResume(null);
    } finally {
      setInspectLoading(false);
    }
  };

  const handleDownloadOriginal = (resObj) => {
    if (!resObj) return;
    if (resObj.file_base64) {
      const bin = atob(resObj.file_base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: resObj.mime_type || 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = resObj.file_name || 'resume.pdf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('Original resume downloaded!', 'success');
    } else if (resObj.download_url) {
      window.open(resObj.download_url, '_blank');
    } else {
      toast('Original file bytes were not stored for this older upload — check Structured View or Extracted Text.', 'info');
    }
  };

  const load = (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    api.get('/admin/users')
      .then((res) => {
        setUsers(res.data.users || []);
        setDataSource(res.data.source || (api.isBrowserMode ? 'local' : 'sqlite'));
        setNeedsCloudAuth(Boolean(res.data.needs_cloud_auth));
      })
      .finally(() => { setLoading(false); setRefreshing(false); });
  };

  useEffect(() => { load(); }, []);

  const updateUser = async (userId, patch) => {
    try {
      await api.patch(`/admin/users/${userId}`, patch);
      toast('User account updated.', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  if (loading) return <LoadingState message="Loading all registered users..." />;

  const totalUploads = users.reduce((sum, u) => sum + Number(u.upload_count || 0), 0);
  const totalDownloads = users.reduce((sum, u) => sum + Number(u.report_downloads || 0) + Number(u.edited_resume_downloads || 0), 0);
  const filteredUsers = users.filter((u) => {
    if (filterMode === 'active' && !((u.upload_count || 0) > 0 || (u.activity_count || 0) > 0 || (u.resume_count || 0) > 0)) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      return `${u.name || ''} ${u.email || ''} ${u.profile?.phone || ''} ${u.profile?.location || ''}`.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#371E3B]">User Management &amp; Data</h1>
          <p className="text-sm text-[#716893] mt-0.5">
            {users.length} registered account{users.length === 1 ? '' : 's'} &middot; {totalUploads} resume uploader use{totalUploads === 1 ? '' : 's'} &middot; {totalDownloads} PDF download{totalDownloads === 1 ? '' : 's'}
            {dataSource === 'supabase' ? ' · Live database' : ''}.
          </p>
        </div>
        <button type="button" onClick={() => load(true)} disabled={refreshing} className="btn-secondary !py-2 !text-xs shrink-0">
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing...' : 'Refresh Users'}
        </button>
      </div>

      {needsCloudAuth && <CloudUnlockBar onUnlocked={() => load(true)} />}

      {/* Search & Filter */}
      <div className="card p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-[#716893] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            className="input pl-10 !text-sm"
            placeholder="Search by name, email, phone, or location..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${filterMode === 'all' ? 'bg-[#371E3B] text-[#FAF6E9]' : 'bg-[#F5EED6] text-[#534A72] hover:bg-[#F0E3B7]'}`}
          >
            All Users ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('active')}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${filterMode === 'active' ? 'bg-[#371E3B] text-[#FAF6E9]' : 'bg-[#F5EED6] text-[#534A72] hover:bg-[#F0E3B7]'}`}
          >
            With Uploads/Activity
          </button>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#FAF6E9] text-[11px] uppercase text-[#716893]">
            <tr>
              <th className="px-4 py-3">User &amp; Contact</th>
              <th className="px-4 py-3">Role / Status</th>
              <th className="px-4 py-3">Uploader Uses</th>
              <th className="px-4 py-3">Resumes / ATS</th>
              <th className="px-4 py-3">Downloads</th>
              <th className="px-4 py-3">Activity</th>
              <th className="px-4 py-3">Last Active</th>
              <th className="px-4 py-3">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#371E3B]/8">
            {filteredUsers.map((u) => {
              const dlTotal = (u.report_downloads || 0) + (u.edited_resume_downloads || 0);
              return (
                <tr key={u.user_id} className="hover:bg-[#F0E3B7]/30 align-top">
                  <td className="px-4 py-3 min-w-[200px]">
                    <p className="font-semibold text-[#371E3B]">{u.name}</p>
                    <p className="text-xs text-[#716893]">{u.email}</p>
                    {(u.profile?.phone || u.profile?.location) && (
                      <p className="text-[11px] text-[#534A72] mt-0.5">
                        {[u.profile?.phone, u.profile?.location].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    <p className="text-[10px] text-[#716893] mt-0.5">Joined {new Date(u.created_at).toLocaleDateString()}</p>
                  </td>
                  <td className="px-4 py-3 space-y-1.5">
                    <select className="input !py-1 !px-2 !text-xs !w-28" value={u.role} onChange={(e) => updateUser(u.user_id, { role: e.target.value })}>
                      <option value="candidate">candidate</option>
                      <option value="admin">admin</option>
                    </select>
                    <select className="input !py-1 !px-2 !text-xs !w-28 block" value={u.status} onChange={(e) => updateUser(u.user_id, { status: e.target.value })}>
                      <option value="active">active</option>
                      <option value="suspended">suspended</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5EED6] px-2.5 py-1 text-xs font-bold text-[#371E3B]">
                      <Upload className="h-3.5 w-3.5 text-[#6D9DB1]" />
                      {u.upload_count ?? u.resume_count ?? 0}x
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <p className="font-semibold text-[#371E3B]">{u.resume_count} saved</p>
                    <p className="text-[#4B7B8F] font-semibold">Best ATS: {u.best_ats_score ?? '—'}</p>
                    {u.latest_domain && <p className="text-[10px] text-[#716893]">{u.latest_domain}</p>}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#371E3B]">
                      <FileDown className="h-3.5 w-3.5 text-[#4B7B8F]" /> {dlTotal}
                    </span>
                    <p className="text-[10px] text-[#716893] mt-0.5">
                      {u.report_downloads || 0} rep · {u.edited_resume_downloads || 0} res
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <Link
                      to={`/admin/activity?user=${u.user_id}`}
                      className="inline-flex items-center gap-1 rounded-full bg-[#E1EEF3] px-2.5 py-1 text-[11px] font-semibold text-[#371E3B] hover:bg-[#6D9DB1] hover:text-white transition"
                    >
                      <Activity className="h-3 w-3" /> {u.activity_count ?? 0} events
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-xs text-[#716893]">
                    {u.last_active_at ? new Date(u.last_active_at).toLocaleString() : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <button
                      type="button"
                      onClick={() => setSelectedUser(u)}
                      className="btn-secondary !py-1.5 !px-3 !text-xs"
                    >
                      <Eye className="h-3.5 w-3.5" /> View Data
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Full User Data Modal */}
      <Modal
        open={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        title={selectedUser ? `Full Data — ${selectedUser.name}` : ''}
        maxWidth="max-w-3xl"
      >
        {selectedUser && (
          <div className="space-y-5 text-xs">
            {/* Summary counters */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-[#F5EED6] p-3.5">
                <p className="text-[#716893]">Uploader Uses</p>
                <p className="font-mono text-xl font-bold text-[#371E3B] mt-0.5">{selectedUser.upload_count ?? 0}</p>
              </div>
              <div className="rounded-2xl bg-[#E3EFEC] p-3.5">
                <p className="text-[#4B7B8F]">Best ATS Score</p>
                <p className="font-mono text-xl font-bold text-[#371E3B] mt-0.5">{selectedUser.best_ats_score ?? '—'}</p>
              </div>
              <div className="rounded-2xl bg-[#E1EEF3] p-3.5">
                <p className="text-[#4B7B8F]">PDF Downloads</p>
                <p className="font-mono text-xl font-bold text-[#371E3B] mt-0.5">
                  {(selectedUser.report_downloads || 0) + (selectedUser.edited_resume_downloads || 0)}
                </p>
              </div>
              <div className="rounded-2xl bg-[#EAE8F2] p-3.5">
                <p className="text-[#534A72]">Total Actions</p>
                <p className="font-mono text-xl font-bold text-[#371E3B] mt-0.5">{selectedUser.activity_count ?? 0}</p>
              </div>
            </div>

            {/* Account & Profile */}
            <div className="rounded-2xl bg-[#FAF6E9] p-4 space-y-2">
              <h3 className="font-display text-sm font-bold text-[#371E3B]">Account &amp; Profile</h3>
              <div className="grid sm:grid-cols-2 gap-2.5 text-[#534A72]">
                <div><span className="text-[#716893]">Email:</span> <strong className="text-[#371E3B]">{selectedUser.email}</strong></div>
                <div><span className="text-[#716893]">Role / Status:</span> <strong className="text-[#371E3B]">{selectedUser.role} / {selectedUser.status}</strong></div>
                <div><span className="text-[#716893]">Phone:</span> <strong className="text-[#371E3B]">{selectedUser.profile?.phone || '—'}</strong></div>
                <div><span className="text-[#716893]">Location:</span> <strong className="text-[#371E3B]">{selectedUser.profile?.location || '—'}</strong></div>
                <div><span className="text-[#716893]">Experience:</span> <strong className="text-[#371E3B]">{selectedUser.profile?.years_of_experience ?? 0} yrs</strong></div>
                <div><span className="text-[#716893]">Education:</span> <strong className="text-[#371E3B]">{EDU_LABELS[selectedUser.profile?.highest_education_tier || 0] || 'Not specified'}</strong></div>
                <div><span className="text-[#716893]">Joined:</span> <strong className="text-[#371E3B]">{new Date(selectedUser.created_at).toLocaleString()}</strong></div>
              </div>
              {(selectedUser.profile?.linkedin_url || selectedUser.profile?.github_url || selectedUser.profile?.portfolio_url) && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {[selectedUser.profile?.linkedin_url, selectedUser.profile?.github_url, selectedUser.profile?.portfolio_url]
                    .filter(Boolean)
                    .map((url) => {
                      const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
                      return (
                        <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full bg-[#FFFCF4] border border-[#6D9DB1]/40 px-2.5 py-1 text-[11px] font-medium text-[#23566B] hover:bg-[#6D9DB1] hover:text-white transition">
                          <ExternalLink className="h-3 w-3" /> {url}
                        </a>
                      );
                    })}
                </div>
              )}
              {selectedUser.profile?.summary && (
                <p className="pt-2 border-t border-[#371E3B]/8 text-[#534A72] leading-relaxed">{selectedUser.profile.summary}</p>
              )}
            </div>

            {/* Resumes history */}
            <div className="space-y-2">
              <h3 className="font-display text-sm font-bold text-[#371E3B]">Uploaded Resumes ({selectedUser.resumes?.length || 0})</h3>
              {(selectedUser.resumes || []).length > 0 ? (
                <div className="space-y-1.5">
                  {selectedUser.resumes.map((r) => (
                    <div key={r.resume_id} className="rounded-xl bg-[#FFFCF4] border border-[#371E3B]/10 p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex items-center gap-2">
                        <FileText className="h-4 w-4 text-[#6D9DB1] shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#371E3B] truncate">{r.file_name}</p>
                          <p className="text-[11px] text-[#716893]">
                            {r.predicted_domain || 'General'} · {new Date(r.uploaded_at).toLocaleString()}
                            {r.expires_at ? ` · Auto-deletes ${new Date(r.expires_at).toLocaleDateString()}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="rounded-full bg-[#E3EFEC] px-2.5 py-0.5 font-mono font-bold text-[#371E3B]">
                          {r.ats_readiness_score ?? '—'}/100
                        </span>
                        <button
                          type="button"
                          onClick={() => handleViewResume(r.resume_id)}
                          className="btn-primary !py-1 !px-2.5 !text-[11px]"
                        >
                          <Eye className="h-3 w-3" /> View Resume
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[#716893]">No resumes uploaded yet.</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#371E3B]/8">
              <Link to={`/admin/activity?user=${selectedUser.user_id}`} className="btn-cerulean !py-2 !text-xs">
                <Activity className="h-3.5 w-3.5" /> Open Full Activity Timeline
              </Link>
              <button type="button" onClick={() => setSelectedUser(null)} className="btn-secondary !py-2 !text-xs">Close</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Manual Resume Inspector Modal for Admin */}
      <Modal
        open={Boolean(inspectResume)}
        onClose={() => setInspectResume(null)}
        title={inspectResume && !inspectResume.loading ? `Inspect Resume — ${inspectResume.file_name}` : 'Loading Resume...'}
        maxWidth="max-w-4xl"
      >
        {inspectLoading || inspectResume?.loading ? (
          <LoadingState message="Loading resume content for manual review..." />
        ) : inspectResume ? (
          <div className="space-y-4 text-xs">
            <div className="rounded-2xl bg-[#FAF6E9] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm text-[#371E3B]">{inspectResume.owner_name || 'User'} <span className="font-normal text-[#716893]">({inspectResume.owner_email})</span></p>
                <p className="text-[#534A72] mt-0.5">
                  ATS: <strong>{inspectResume.ats_readiness_score ?? '—'}/100</strong> · Area: <strong>{inspectResume.predicted_domain || 'General'}</strong> · Uploaded {new Date(inspectResume.uploaded_at).toLocaleString()}
                </p>
              </div>
              {inspectResume.has_original_file || inspectResume.download_url ? (
                <button type="button" onClick={() => handleDownloadOriginal(inspectResume)} className="btn-primary !py-2 !px-3.5 !text-xs shrink-0">
                  <Download className="h-3.5 w-3.5" /> Download Original File
                </button>
              ) : (
                <span className="rounded-full bg-[#F0E3B7] px-3 py-1 text-[10px] font-semibold text-[#371E3B] shrink-0">Text view only (older upload)</span>
              )}
            </div>

            <div className="inline-flex rounded-xl bg-[#FAF6E9] p-1 gap-1 border border-[#371E3B]/10">
              {[['structured', 'Structured View'], ['raw', 'Raw Extracted Text'], ['ats', 'ATS Breakdown']].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setInspectTab(k)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${inspectTab === k ? 'bg-[#371E3B] text-[#FAF6E9]' : 'text-[#534A72] hover:text-[#371E3B]'}`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {inspectTab === 'structured' && (() => {
              const pd = inspectResume.parsed_data || {};
              const hasAny = pd.summary || pd.contact?.email || (pd.education?.length || 0) > 0 || (pd.projects?.length || 0) > 0 || (pd.experience?.length || 0) > 0 || (pd.skill_lines?.length || 0) > 0;
              if (!hasAny) {
                return <div className="rounded-2xl bg-[#FFFCF4] border border-[#371E3B]/10 p-5 text-[#534A72]">This resume was uploaded before full content storage was enabled. All new uploads automatically store full parsed details, extracted text, and the original PDF/DOCX for manual review.</div>;
              }
              return (
                <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
                  {pd.contact && (
                    <div className="rounded-2xl bg-[#FFFCF4] border border-[#371E3B]/10 p-4 space-y-1">
                      <p className="font-bold text-[#371E3B] text-sm">{pd.contact.name || inspectResume.owner_name}</p>
                      <p className="text-[#534A72]">{[pd.contact.location, pd.contact.phone, pd.contact.email, pd.contact.linkedin_url, pd.contact.github_url, pd.contact.instagram_url, pd.contact.portfolio_url].filter(Boolean).join(' · ')}</p>
                    </div>
                  )}
                  {pd.summary && (
                    <div className="rounded-2xl bg-[#FFFCF4] border border-[#371E3B]/10 p-4">
                      <p className="font-bold text-[#371E3B] mb-1">Summary</p>
                      <p className="text-[#534A72] leading-relaxed">{pd.summary}</p>
                    </div>
                  )}
                  {(pd.education || []).length > 0 && (
                    <div className="rounded-2xl bg-[#F5EED6]/60 p-4 space-y-1.5">
                      <p className="font-bold text-[#371E3B]">Education</p>
                      {pd.education.map((e, i) => (
                        <p key={i} className="text-[#371E3B]"><strong>{e.degree || e.title}</strong> — {[e.institution !== e.degree ? e.institution : '', e.date, e.grade].filter(Boolean).join(' · ')}</p>
                      ))}
                    </div>
                  )}
                  {(pd.experience || []).length > 0 && (
                    <div className="rounded-2xl bg-[#FFFCF4] border border-[#371E3B]/10 p-4 space-y-2">
                      <p className="font-bold text-[#371E3B]">Experience</p>
                      {pd.experience.map((e, i) => (
                        <div key={i}><p className="font-semibold text-[#371E3B]">{e.title} {e.date ? `(${e.date})` : ''}</p><p className="text-[#534A72]">{e.details}</p></div>
                      ))}
                    </div>
                  )}
                  {(pd.projects || []).length > 0 && (
                    <div className="rounded-2xl bg-[#FFFCF4] border border-[#371E3B]/10 p-4 space-y-2">
                      <p className="font-bold text-[#371E3B]">Projects ({pd.projects.length})</p>
                      {pd.projects.map((p, i) => (
                        <div key={i} className="rounded-xl bg-[#FAF6E9] p-3">
                          <p className="font-bold text-[#371E3B]">{p.title}</p>
                          {p.subtitle && <p className="text-[#4B7B8F] text-[11px]">{p.subtitle}</p>}
                          <p className="text-[#534A72] mt-0.5">{p.details}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {(pd.skill_lines || []).length > 0 && (
                    <div className="rounded-2xl bg-[#E3EFEC]/70 p-4 space-y-1">
                      <p className="font-bold text-[#371E3B]">Skills</p>
                      {pd.skill_lines.map((row, i) => (
                        <p key={i} className="text-[#371E3B]"><strong>{row.label}:</strong> {row.items}</p>
                      ))}
                    </div>
                  )}
                  {(pd.certifications || []).length > 0 && (
                    <div className="rounded-2xl bg-[#FAF6E9] p-4">
                      <p className="font-bold text-[#371E3B] mb-1">Certifications</p>
                      <p className="text-[#534A72]">{pd.certifications.join(' · ')}</p>
                    </div>
                  )}
                </div>
              );
            })()}

            {inspectTab === 'raw' && (
              <pre className="rounded-2xl bg-[#1F1722] text-[#FAF6E9] p-4 max-h-[55vh] overflow-auto whitespace-pre-wrap text-[11px] leading-relaxed font-mono">
                {inspectResume.extracted_text || 'No extracted text stored for this older upload.'}
              </pre>
            )}

            {inspectTab === 'ats' && (
              <div className="space-y-2 max-h-[55vh] overflow-y-auto">
                {(inspectResume.ats_breakdown?.breakdown || []).map((b) => (
                  <div key={b.key} className="rounded-xl bg-[#FAF6E9] p-3 flex items-center justify-between gap-3">
                    <div><p className="font-bold text-[#371E3B]">{b.label}</p><p className="text-[11px] text-[#534A72]">{b.note}</p></div>
                    <span className="font-mono font-bold text-[#371E3B] shrink-0">{b.score}/{b.max_score}</span>
                  </div>
                ))}
                {(inspectResume.ats_breakdown?.breakdown || []).length === 0 && (
                  <p className="text-[#716893] p-4">No ATS breakdown stored for this older upload.</p>
                )}
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-[#371E3B]/8">
              <button type="button" onClick={() => setInspectResume(null)} className="btn-secondary !py-2 !text-xs">Close</button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
