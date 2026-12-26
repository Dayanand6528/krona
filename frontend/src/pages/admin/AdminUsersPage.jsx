import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { LoadingState } from '../../components/UI';

export default function AdminUsersPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState([]);

  const load = () => {
    api.get('/admin/users').then((res) => setUsers(res.data.users || [])).finally(() => setLoading(false));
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

  if (loading) return <LoadingState message="Loading users..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#371E3B]">User Management</h1>
        <p className="text-sm text-[#716893] mt-0.5">{users.length} registered account{users.length === 1 ? '' : 's'}. Click Activity to inspect any user's full movement history.</p>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#FAF6E9] text-xs uppercase text-[#716893]">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Resumes</th>
              <th className="px-4 py-3">Best ATS</th>
              <th className="px-4 py-3">Actions</th>
              <th className="px-4 py-3">Last Active</th>
              <th className="px-4 py-3">Joined</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#371E3B]/8">
            {users.map((u) => (
              <tr key={u.user_id} className="hover:bg-[#F0E3B7]/35">
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#371E3B]">{u.name}</p>
                  <p className="text-xs text-[#716893]">{u.email}</p>
                </td>
                <td className="px-4 py-3">
                  <select className="input !py-1 !px-2 !text-xs !w-28" value={u.role} onChange={(e) => updateUser(u.user_id, { role: e.target.value })}>
                    <option value="candidate">candidate</option>
                    <option value="admin">admin</option>
                  </select>
                </td>
                <td className="px-4 py-3">
                  <select className="input !py-1 !px-2 !text-xs !w-28" value={u.status} onChange={(e) => updateUser(u.user_id, { status: e.target.value })}>
                    <option value="active">active</option>
                    <option value="suspended">suspended</option>
                  </select>
                </td>
                <td className="px-4 py-3 text-xs font-semibold">{u.resume_count}</td>
                <td className="px-4 py-3 text-xs font-semibold text-[#371E3B]">{u.best_ats_score ?? '—'}</td>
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
                <td className="px-4 py-3 text-xs text-[#716893]">{new Date(u.created_at).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
