import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, RefreshCw, Search, User, Clock } from 'lucide-react';
import api from '../../services/api';
import { LoadingState } from '../../components/UI';
import CloudUnlockBar from '../../components/CloudUnlockBar';

const CATEGORIES = ['All', 'Auth', 'Resumes', 'Jobs', 'Profile', 'Navigation', 'Admin'];

function badgeTone(action = '') {
  if (action.includes('FAILED') || action.includes('BLOCKED') || action.includes('DELETED')) {
    return 'bg-[#FDECEC] text-[#C62828] border-[#C62828]/20';
  }
  if (action.startsWith('RESUME_') || action.includes('PDF_DOWNLOADED')) {
    return 'bg-[#E1EEF3] text-[#371E3B] border-[#6D9DB1]/30';
  }
  if (action.startsWith('USER_') || action.includes('PASSWORD_')) {
    return 'bg-[#EAE8F2] text-[#371E3B] border-[#716893]/25';
  }
  if (action.startsWith('APPLICATION_') || action.startsWith('JOB_')) {
    return 'bg-[#E3EFEC] text-[#371E3B] border-[#97BAB3]/40';
  }
  if (action === 'PAGE_VISITED') {
    return 'bg-[#F5EED6] text-[#534A72] border-[#E2CF91]/60';
  }
  return 'bg-[#F0E3B7]/80 text-[#371E3B] border-[#E2CF91]/70';
}

export default function AdminActivityPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [needsCloudAuth, setNeedsCloudAuth] = useState(false);
  const [dataSource, setDataSource] = useState('');
  const [logs, setLogs] = useState([]);
  const [users, setUsers] = useState([]);
  const [userId, setUserId] = useState(searchParams.get('user') || '');
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const params = { limit: 250, category };
      if (userId) params.user_id = userId;
      if (query.trim()) params.q = query.trim();
      const { data } = await api.get('/admin/activity', { params });
      setLogs(data.logs || []);
      setUsers(data.users || []);
      setNeedsCloudAuth(Boolean(data.needs_cloud_auth));
      setDataSource(data.source || '');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId, category, query]);

  useEffect(() => {
    const t = setTimeout(() => load(false), 180);
    return () => clearTimeout(t);
  }, [load]);

  const handleUserChange = (val) => {
    setUserId(val);
    const next = new URLSearchParams(searchParams);
    if (val) next.set('user', val);
    else next.delete('user');
    setSearchParams(next, { replace: true });
  };

  if (loading) return <LoadingState message="Loading user activity log..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#371E3B] flex items-center gap-2">
            <Activity className="h-5 w-5 text-[#6D9DB1]" /> User Activity & Movements
          </h1>
          <p className="text-sm text-[#716893] mt-0.5">
            {dataSource === 'supabase' ? '100% live synced events across every user and device.' : 'Track every sign-in, page visit, resume upload, PDF download, and role benchmark across all registered users.'}
          </p>
        </div>
        <button
          onClick={() => load(true)}
          disabled={refreshing}
          className="btn-secondary !py-2 !text-xs shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing...' : 'Refresh Log'}
        </button>
      </div>

      {needsCloudAuth && <CloudUnlockBar onUnlocked={() => load(true)} />}

      {/* Filters */}
      <div className="card p-4 space-y-4">
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="relative sm:col-span-2">
            <Search className="h-4 w-4 text-[#716893] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              className="input pl-10 !text-sm"
              placeholder="Search user name, email, action, or details..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div>
            <select
              className="input !text-sm"
              value={userId}
              onChange={(e) => handleUserChange(e.target.value)}
              aria-label="Filter by user"
            >
              <option value="">All Users ({users.length})</option>
              {users.map((u) => (
                <option key={u.user_id} value={u.user_id}>
                  {u.name} — {u.email}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                category === cat
                  ? 'bg-[#371E3B] text-[#FAF6E9] shadow-soft'
                  : 'bg-[#F5EED6] text-[#534A72] hover:bg-[#F0E3B7] hover:text-[#371E3B]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Activity Timeline */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 bg-[#FAF6E9] border-b border-[#371E3B]/8 flex items-center justify-between text-xs text-[#716893]">
          <span className="font-semibold text-[#371E3B]">{logs.length} event{logs.length === 1 ? '' : 's'} shown</span>
          <span>Newest first</span>
        </div>

        <div className="divide-y divide-[#371E3B]/8 max-h-[65vh] overflow-y-auto">
          {logs.map((log) => (
            <div key={log.log_id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#F0E3B7]/25 transition">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${badgeTone(log.action)}`}>
                    {log.action}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#371E3B]">
                    <User className="h-3 w-3 text-[#6D9DB1]" />
                    {log.actor_name || 'System'}
                    {log.actor_email ? <span className="font-normal text-[#716893]">({log.actor_email})</span> : null}
                  </span>
                  {log.actor_role === 'admin' && (
                    <span className="rounded-full bg-[#371E3B] px-2 py-0.5 text-[10px] font-semibold text-[#F0E3B7]">admin</span>
                  )}
                </div>
                <p className="text-xs text-[#534A72] break-words">{log.details || `${log.entity_type || ''} ${log.entity_id || ''}`}</p>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-[#716893] shrink-0">
                <Clock className="h-3 w-3" />
                <span>{new Date(log.created_at).toLocaleString()}</span>
              </div>
            </div>
          ))}

          {logs.length === 0 && (
            <div className="p-10 text-center text-sm text-[#716893]">
              No activity matches these filters yet.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
