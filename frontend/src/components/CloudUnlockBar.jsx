import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { useToast } from '../context/ToastContext';

export default function CloudUnlockBar({ onUnlocked }) {
  const { toast } = useToast();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);

  const handleUnlock = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch('/api/cloud/admin-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'dayanand6528@gmail.com', password: pw }),
      });
      const j = await r.json();
      if (!r.ok || !j.admin_token) throw new Error(j.error || 'Incorrect admin password.');
      localStorage.setItem('krona_cloud_admin_token', j.admin_token);
      setPw('');
      toast('Live database synced! Showing real data across all devices.', 'success');
      if (onUnlocked) onUnlocked();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleUnlock} className="card-sand p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-2.5 text-xs text-[#371E3B]">
        <Lock className="h-4 w-4 text-[#6D9DB1] shrink-0 mt-0.5" />
        <div>
          <p className="font-bold text-sm">Unlock Live Synced Database</p>
          <p className="text-[#534A72] mt-0.5">
            Enter your admin password once to load 100% live synced users, uploads, downloads, and activity from Supabase.
          </p>
        </div>
      </div>
      <div className="flex gap-2 shrink-0">
        <input
          type="password"
          required
          className="input !py-2 !text-xs !w-44"
          placeholder="Admin password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
        <button type="submit" disabled={busy} className="btn-primary !py-2 !px-4 !text-xs">
          {busy ? 'Syncing...' : 'Unlock Sync Data'}
        </button>
      </div>
    </form>
  );
}
