import React from 'react';

export const BOLIVIAN_BANDS = ['#F0E3B7', '#97BAB3', '#6D9DB1', '#716893', '#371E3B'];

/** Signature 5-band Bolivian Beauty ribbon */
export function ColorSpine({ orientation = 'horizontal', thickness = 'h-1.5' }) {
  if (orientation === 'vertical') {
    return (
      <div className="flex flex-col w-2 shrink-0 h-full" aria-hidden="true">
        {BOLIVIAN_BANDS.map((hex) => (
          <span key={hex} className="flex-1 w-full" style={{ backgroundColor: hex }} />
        ))}
      </div>
    );
  }
  return (
    <div className={`flex w-full ${thickness} shrink-0`} aria-hidden="true">
      {BOLIVIAN_BANDS.map((hex) => (
        <span key={hex} className="flex-1 h-full" style={{ backgroundColor: hex }} />
      ))}
    </div>
  );
}

/** Smooth rounded official logo emblem built directly from the user's artwork */
export function KronaLogo({ size = 'md', light = false, showSubtitle = false }) {
  const dims = {
    sm: { box: 'h-9 w-9 rounded-xl', img: 'h-7 w-7', title: 'text-base' },
    md: { box: 'h-11 w-11 rounded-2xl', img: 'h-9 w-9', title: 'text-xl' },
    lg: { box: 'h-14 w-14 rounded-2xl', img: 'h-12 w-12', title: 'text-2xl' },
  }[size];

  return (
    <div className="inline-flex items-center gap-3 select-none group">
      <div
        className={`relative ${dims.box} flex items-center justify-center overflow-hidden shadow-soft transition-transform duration-300 group-hover:scale-105 ${
          light
            ? 'bg-[#F0E3B7] ring-2 ring-[#F0E3B7]/30'
            : 'bg-[#F0E3B7] ring-1 ring-[#371E3B]/15'
        }`}
      >
        <img
          src="/brand-logo.png"
          alt="KRONA logo"
          className={`${dims.img} object-contain transition-transform duration-500 group-hover:rotate-3`}
        />
      </div>
      <div className="leading-tight">
        <span
          className={`font-display font-bold tracking-[0.08em] ${dims.title} ${
            light ? 'text-[#FAF6E9]' : 'text-[#371E3B]'
          }`}
        >
          KRONA
        </span>
        {showSubtitle && (
          <span
            className={`block text-[11px] font-medium mt-0.5 ${
              light ? 'text-[#C5DBD6]' : 'text-[#716893]'
            }`}
          >
            Career & Resume Guide
          </span>
        )}
      </div>
    </div>
  );
}

/** Smooth orbital motif echoing the uploaded artwork's radiating lines & dots */
export function OrbitalMotif({ className = '', size = 240 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 240 240"
      fill="none"
      className={`pointer-events-none select-none ${className}`}
      aria-hidden="true"
    >
      <circle cx="120" cy="120" r="102" stroke="#371E3B" strokeOpacity="0.14" strokeWidth="1.2" strokeDasharray="5 7" />
      <circle cx="120" cy="120" r="72" stroke="#6D9DB1" strokeOpacity="0.45" strokeWidth="1.5" />
      <line x1="20" y1="120" x2="220" y2="120" stroke="#371E3B" strokeOpacity="0.10" strokeWidth="1" />
      <line x1="120" y1="20" x2="120" y2="220" stroke="#371E3B" strokeOpacity="0.10" strokeWidth="1" />
      <circle cx="120" cy="18" r="4.5" fill="#C62828" fillOpacity="0.85" />
      <circle cx="222" cy="120" r="4" fill="#0D5AC4" fillOpacity="0.85" />
      <circle cx="48" cy="192" r="5" fill="#E5941C" fillOpacity="0.9" />
      <circle cx="120" cy="120" r="10" stroke="#C62828" strokeOpacity="0.7" strokeWidth="1.4" />
      <circle cx="120" cy="120" r="3" fill="#371E3B" fillOpacity="0.6" />
      <polygon points="184,48 214,34 198,66" fill="#0D5AC4" fillOpacity="0.7" />
      <polygon points="24,78 52,64 40,94" fill="#E5941C" fillOpacity="0.75" />
    </svg>
  );
}

/** Friendly pill section tag */
export function EditorialTag({ label, dark = false }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-semibold tracking-wide ${
        dark
          ? 'bg-[#F0E3B7]/15 text-[#F0E3B7] ring-1 ring-[#F0E3B7]/25'
          : 'bg-[#F0E3B7]/85 text-[#371E3B] ring-1 ring-[#371E3B]/10'
      }`}
    >
      <span className="inline-block h-2 w-2 rounded-full bg-[#E5941C]" />
      <span>{label}</span>
    </span>
  );
}
