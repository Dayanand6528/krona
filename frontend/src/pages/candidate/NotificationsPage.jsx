import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { LoadingState, EmptyState } from '../../components/UI';

export default function NotificationsPage() {
  const { setUnreadCount } = useAuth();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);

  const load = () => {
    api.get('/profile/notifications')
      .then((res) => {
        setItems(res.data.notifications || []);
        setUnreadCount(res.data.unread_count || 0);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const markAllRead = async () => {
    await api.patch('/profile/notifications/read-all');
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    toast('All notifications marked as read.', 'success');
  };

  const iconFor = (t) => {
    if (t === 'success') return <CheckCircle2 className="h-5 w-5 text-[#4B7B8F] shrink-0" />;
    if (t === 'error') return <AlertCircle className="h-5 w-5 text-[#C62828] shrink-0" />;
    return <Info className="h-5 w-5 text-[#371E3B] shrink-0" />;
  };

  if (loading) return <LoadingState message="Loading notifications..." />;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#371E3B]">Notifications</h1>
          <p className="text-sm text-[#716893]">Resume processing alerts & recommendation updates.</p>
        </div>
        {items.some((i) => !i.is_read) && (
          <button onClick={markAllRead} className="btn-secondary !py-2 !text-xs">
            <CheckCheck className="h-4 w-4" /> Mark All Read
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState icon={Bell} title="All caught up" description="You have no notifications yet." />
      ) : (
        <div className="card divide-y divide-[#371E3B]/8">
          {items.map((n) => (
            <div key={n.notification_id} className={`flex items-start gap-3.5 p-4 ${n.is_read ? '' : 'bg-[#F0E3B7]/45'}`}>
              {iconFor(n.type)}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#371E3B]">{n.title}</p>
                  <span className="text-[11px] text-[#716893] shrink-0">{new Date(n.created_at).toLocaleString()}</span>
                </div>
                <p className="text-xs text-[#534A72] mt-1">{n.message}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
