import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { KronaLoader } from './Curtains';

/**
 * Smooth Orbital Gauge (keeps the unique artwork-inspired reticle while feeling soft & approachable)
 */
export function ScoreRing({ score = 0, size = 120, stroke = 9, label = 'Resume Score', sublabel }) {
  const num = Math.max(0, Math.min(100, Number(score || 0)));
  const r = (size - stroke - 18) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (num / 100) * c;
  const color =
    num >= 80 ? '#6D9DB1' : num >= 65 ? '#716893' : num >= 45 ? '#E5941C' : '#C62828';

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle cx={size / 2} cy={size / 2} r={r + 8} fill="none" stroke="#371E3B" strokeOpacity="0.12" strokeWidth="1" strokeDasharray="3 5" />
          <circle cx={size / 2} cy={size / 2} r={r} fill="#FFFCF4" stroke="#E2CF91" strokeOpacity="0.55" strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            className="transition-all duration-700 ease-out"
          />
          <circle cx={size / 2} cy="4" r="2.5" fill="#C62828" fillOpacity="0.8" />
          <circle cx={size - 4} cy={size / 2} r="2.5" fill="#0D5AC4" fillOpacity="0.8" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-2xl font-bold text-[#371E3B] leading-none">{Math.round(num)}</span>
          <span className="text-[10px] font-medium text-[#716893] mt-1">out of 100</span>
        </div>
      </div>
      {label && <p className="mt-2 font-display text-sm font-bold text-[#371E3B]">{label}</p>}
      {sublabel && <p className="text-[11px] text-[#716893] max-w-[200px] text-center mt-0.5 leading-snug">{sublabel}</p>}
    </div>
  );
}

/** Smooth rounded progress bar with subtle soft ticks */
export function ShardMeter({ percentage = 0, tone = 'cerulean', height = 'h-3' }) {
  const pct = Math.max(0, Math.min(100, Number(percentage || 0)));
  const bg = {
    cerulean: 'bg-[#6D9DB1]',
    sage: 'bg-[#97BAB3]',
    amethyst: 'bg-[#716893]',
    plum: 'bg-[#371E3B]',
    amber: 'bg-[#E5941C]',
    crimson: 'bg-[#C62828]',
  }[tone] || 'bg-[#6D9DB1]';

  return (
    <div className={`relative w-full ${height} rounded-full bg-[#F0E3B7]/75 overflow-hidden`}>
      <div
        className={`h-full rounded-full ${bg} transition-all duration-700 ease-out`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** Friendly rounded pill badge for job eligibility */
export function EligibilityBadge({ status }) {
  const styles = {
    Eligible: 'bg-[#C5DBD6]/70 text-[#2A172D]',
    'Partially Eligible': 'bg-[#F0E3B7] text-[#371E3B]',
    'Not Eligible': 'bg-[#C62828]/12 text-[#8C1D1D]',
    'Pending Mapping': 'bg-[#EAE8F2] text-[#534A72]',
  };
  const labels = {
    Eligible: 'Good Fit',
    'Partially Eligible': 'Partial Fit',
    'Not Eligible': 'Missing Requirement',
    'Pending Mapping': 'Details Pending',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${styles[status] || styles['Pending Mapping']}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {labels[status] || status || 'Pending'}
    </span>
  );
}

/** Soft rounded skill pill */
export function SkillBadge({ name, variant = 'default' }) {
  const styles = {
    matched: 'bg-[#E3EFEC] text-[#2A172D] ring-1 ring-[#97BAB3]/60',
    missing: 'bg-[#C62828]/10 text-[#8C1D1D] ring-1 ring-[#C62828]/25',
    required: 'bg-[#E1EEF3] text-[#2A172D] ring-1 ring-[#6D9DB1]/40',
    preferred: 'bg-[#F5EED6] text-[#534A72] ring-1 ring-[#E2CF91]/70',
    default: 'bg-[#FFFCF4] text-[#371E3B] ring-1 ring-[#371E3B]/15',
  };
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${styles[variant] || styles.default}`}>
      {name}
    </span>
  );
}

/** Soft rounded stat card with gentle accent ribbon */
export function StatCard({ icon: Icon, label, value, hint, accent = 'cerulean', onClick }) {
  const colorMap = {
    indigo: '#716893',
    amethyst: '#716893',
    emerald: '#97BAB3',
    sage: '#97BAB3',
    cerulean: '#6D9DB1',
    amber: '#E5941C',
    rose: '#C62828',
    slate: '#371E3B',
  };
  const tintMap = {
    indigo: 'bg-[#EAE8F2]',
    amethyst: 'bg-[#EAE8F2]',
    emerald: 'bg-[#E3EFEC]',
    sage: 'bg-[#E3EFEC]',
    cerulean: 'bg-[#E1EEF3]',
    amber: 'bg-[#F5EED6]',
    rose: 'bg-[#C62828]/10',
    slate: 'bg-[#F0E3B7]',
  };
  const accentHex = colorMap[accent] || '#6D9DB1';

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') onClick(e); } : undefined}
      className={`card card-hover p-5 overflow-hidden ${onClick ? 'cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#6D9DB1]/50' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#716893]">{label}</p>
          <p className="mt-2 font-display text-3xl font-bold tracking-tight text-[#371E3B]">{value}</p>
          {hint && <p className="mt-1 text-xs text-[#534A72]">{hint}</p>}
        </div>
        {Icon && (
          <div className={`rounded-2xl p-3 ${tintMap[accent] || tintMap.cerulean}`} style={{ color: accentHex === '#97BAB3' ? '#4B7B8F' : accentHex }}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}

export function LoadingState({ message = 'Loading...' }) {
  return <KronaLoader message={message} />;
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="card p-10 flex flex-col items-center text-center">
      {Icon && (
        <div className="mb-4 rounded-2xl bg-[#F0E3B7] p-4 text-[#371E3B]">
          <Icon className="h-6 w-6" />
        </div>
      )}
      <h3 className="font-display text-lg font-bold text-[#371E3B]">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-[#534A72]">{description}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

let openModalCount = 0;

export function resetBodyScrollLock() {
  openModalCount = 0;
  if (typeof document !== 'undefined') {
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
  }
}

export function Modal({ open, onClose, title, children, maxWidth = 'max-w-lg' }) {
  useEffect(() => {
    if (!open) return;
    openModalCount += 1;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => {
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';
      }
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[150] flex items-start justify-center overflow-y-auto bg-[#241127]/55 p-4 pt-6 sm:pt-10 pb-10 backdrop-blur-[2px]"
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div className={`w-full ${maxWidth} max-h-[88vh] flex flex-col bg-[#FFFCF4] rounded-3xl shadow-lift border border-[#371E3B]/10 anim-page`}>
        <div className="shrink-0 flex items-center justify-between border-b border-[#371E3B]/10 bg-[#FAF6E9] px-6 py-4 rounded-t-3xl">
          <h3 className="font-display text-base font-bold text-[#371E3B]">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#534A72] hover:bg-[#F0E3B7] hover:text-[#371E3B] transition"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>,
    document.body
  );
}
