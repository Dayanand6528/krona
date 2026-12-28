import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, Upload, FileDown, Activity, LogIn, RefreshCw, Cpu, Tags, Megaphone, Send } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { StatCard, LoadingState } from '../../components/UI';
import CloudUnlockBar from '../../components/CloudUnlockBar';

export default function AdminOverviewPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState(null);
  const [recentLogins, setRecentLogins] = useState([]);
  const [bTitle, setBTitle] = useState('');
  const [bMessage, setBMessage] = useState('');
  const [bEmail, setBEmail] = useState(false);
  const [bConfirm, setBConfirm] = useState(false);
  const [bSending, setBSending] = useState(false);

  const handleBroadcastSend = async (e) => {
    e.preventDefault();
    if (!bConfirm) {
      if (bTitle.trim().length < 2 || bMessage.trim().length < 5) {
        toast('Please enter both a title and update message first.', 'error');
        return;
      }
      setBConfirm(true);
      return;
    }
    setBSending(true);
    try {
      const { data: res } = await api.post('/admin/broadcast', {
        title: bTitle.trim(),
        message: bMessage.trim(),
        send_email: bEmail,
      });
      toast(res.message || 'Update notification sent to all users!', 'success');
      setBTitle('');
      setBMessage('');
      setBEmail(false);
      setBConfirm(false);
      load(true);
    } catch (err) {
      toast(err.message || 'Could not send update.', 'error');
    } finally {
      setBSending(false);
    }
  };

  const load = useCallback((isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    Promise.all([
      api.get('/admin/dashboard'),
      api.get('/admin/activity', { params: { category: 'Auth', limit: 30 } }).catch(() => ({ data: { logs: [] } })),
    ])
      .then(([dash, authLogs]) => {
        setData(dash.data);
        setRecentLogins((authLogs.data?.logs || []).filter((l) => l.action === 'USER_LOGIN' || l.action === 'USER_LOGIN_FAILED' || l.action === 'USER_REGISTERED').slice(0, 8));
      })
      .finally(() => { setLoading(false); setRefreshing(false); });
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <LoadingState message="Loading synced admin overview..." />;
  const s = data?.stats || {};
  const model = data?.model_info || {};
  const needsUnlock = Boolean(data?.needs_cloud_auth);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#371E3B]">Admin Dashboard</h1>
          <p className="text-sm text-[#716893] mt-0.5">
            {data?.source === 'supabase' ? '100% live synced data from your Supabase database.' : 'Synced platform overview across users, uploads, downloads, and activity.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => load(true)} disabled={refreshing} className="btn-secondary !py-2 !text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> {refreshing ? 'Syncing...' : 'Refresh'}
          </button>
          <Link to="/admin/users" className="btn-primary !py-2 !text-xs">All Users</Link>
        </div>
      </div>

      {needsUnlock && <CloudUnlockBar onUnlocked={() => load(true)} />}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard onClick={() => navigate('/admin/users')} icon={Users} label="Registered Users" value={s.total_users ?? 0} hint="Synced from database" accent="indigo" />
        <StatCard onClick={() => navigate('/admin/users')} icon={Upload} label="Uploader Uses" value={s.total_uploads ?? s.total_resumes ?? 0} hint={`${s.total_resumes ?? 0} saved · Avg ATS: ${s.avg_ats_score ?? 0}`} accent="emerald" />
        <StatCard onClick={() => navigate('/admin/users')} icon={FileDown} label="PDF Downloads" value={s.total_downloads ?? 0} hint="Reports + Enhanced PDFs" accent="amber" />
        <StatCard onClick={() => navigate('/admin/activity')} icon={Activity} label="Tracked Events" value={s.total_events ?? (data?.recent_activity || []).length} hint="Click to view all activity" accent="indigo" />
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

      {/* Recent Sign-Ins & Registrations (shown right here instead of email spam!) */}
      <div className="card p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-bold text-[#371E3B] flex items-center gap-2">
            <LogIn className="h-4 w-4 text-[#6D9DB1]" /> Recent User Sign-Ins
          </h2>
          <Link to="/admin/activity" className="text-xs font-semibold text-[#6D9DB1] hover:text-[#371E3B] underline underline-offset-4">
            Filter Auth Events →
          </Link>
        </div>
        {recentLogins.length === 0 ? (
          <p className="text-xs text-[#716893]">No user sign-ins recorded yet.</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {recentLogins.map((l) => (
              <Link
                key={l.log_id}
                to={l.actor_user_id ? `/admin/activity?user=${l.actor_user_id}` : '/admin/activity'}
                className="rounded-2xl bg-[#FAF6E9] border border-[#371E3B]/8 p-3.5 hover:bg-[#F0E3B7]/50 transition space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    l.action === 'USER_LOGIN_FAILED'
                      ? 'bg-[#FDECEC] text-[#C62828]'
                      : l.action === 'USER_REGISTERED'
                      ? 'bg-[#E3EFEC] text-[#371E3B]'
                      : 'bg-[#E1EEF3] text-[#371E3B]'
                  }`}>
                    {l.action === 'USER_LOGIN_FAILED' ? 'Failed' : l.action === 'USER_REGISTERED' ? 'New Sign-Up' : 'Signed In'}
                  </span>
                  <span className="text-[10px] text-[#716893]">{new Date(l.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <p className="text-xs font-bold text-[#371E3B] truncate">{l.actor_name || 'Unknown'}</p>
                <p className="text-[11px] text-[#716893] truncate">{l.actor_email}</p>
                <p className="text-[10px] text-[#534A72]">{new Date(l.created_at).toLocaleDateString()}</p>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Manual Admin Update Notification Block — ONLY sends when admin writes message & clicks Send */}
      <form onSubmit={handleBroadcastSend} className="card-sand p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-3">
            <div className="rounded-2xl bg-[#FFFCF4] p-2.5 text-[#371E3B] shadow-soft shrink-0">
              <Megaphone className="h-5 w-5 text-[#6D9DB1]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#371E3B]">Send Update Notification to All Users</h2>
              <p className="text-xs text-[#534A72] mt-0.5">
                Manual control only — notifications are never sent automatically. Write a feature update below and click Send to notify all {s.total_users ?? 0} registered user{(s.total_users ?? 0) === 1 ? '' : 's'}.
              </p>
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="label">Update Title</label>
            <input
              className="input bg-[#FFFCF4]"
              placeholder="e.g. New Feature: Improved Resume Project Splitter & ATS Report"
              value={bTitle}
              onChange={(e) => { setBTitle(e.target.value); setBConfirm(false); }}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Update Message</label>
            <textarea
              className="input bg-[#FFFCF4] min-h-[85px]"
              placeholder="Write the exact update message you want every user to receive..."
              value={bMessage}
              onChange={(e) => { setBMessage(e.target.value); setBConfirm(false); }}
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#371E3B] cursor-pointer">
            <input
              type="checkbox"
              checked={bEmail}
              onChange={(e) => { setBEmail(e.target.checked); setBConfirm(false); }}
              className="rounded border-[#371E3B]/30 accent-[#371E3B]"
            />
            Also send this update via email to every registered user
          </label>
          <div className="flex items-center gap-2">
            {bConfirm && (
              <button type="button" onClick={() => setBConfirm(false)} className="btn-secondary !py-2 !text-xs">
                Cancel
              </button>
            )}
            <button type="submit" disabled={bSending || needsUnlock} className="btn-primary !py-2 !text-xs">
              <Send className="h-3.5 w-3.5" />
              {bSending
                ? 'Sending...'
                : bConfirm
                ? `Confirm & Send to All ${s.total_users ?? 0} Users`
                : 'Send Notification to All Users'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
