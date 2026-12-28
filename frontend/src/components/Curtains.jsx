import React, { useEffect, useRef, useState } from 'react';
import { BOLIVIAN_BANDS, OrbitalMotif } from './KronaBrand';

/**
 * Smooth Intro Shutter Animation (retained!):
 * 5 vertical Bolivian Beauty bands lift in a staggered wave revealing the app.
 */
export function IntroCurtain({ onComplete }) {
  const [phase, setPhase] = useState('hold');
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;

  useEffect(() => {
    const t1 = setTimeout(() => setPhase('wipe'), 1550);
    const t2 = setTimeout(() => {
      setPhase('done');
      completeRef.current?.();
    }, 2450);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      className={`fixed inset-0 z-[200] flex items-center justify-center ${
        phase === 'wipe' ? 'pointer-events-none' : ''
      }`}
      aria-label="Welcome to KRONA"
    >
      <div className="absolute inset-0 grid grid-cols-5">
        {BOLIVIAN_BANDS.map((color, idx) => (
          <div
            key={color}
            style={{
              backgroundColor: color,
              transform: phase === 'wipe' ? 'translateY(-105%)' : 'translateY(0%)',
              transition: `transform 760ms cubic-bezier(0.77, 0, 0.175, 1) ${idx * 75}ms`,
            }}
            className="h-full w-full"
          />
        ))}
      </div>

      <div
        className="relative z-10 flex flex-col items-center text-center transition-all duration-500"
        style={{
          opacity: phase === 'wipe' ? 0 : 1,
          transform: phase === 'wipe' ? 'scale(0.92) translateY(-28px)' : 'scale(1)',
        }}
      >
        <div className="relative flex items-center justify-center">
          <OrbitalMotif size={230} className="anim-spin-slow opacity-70" />
          <div className="absolute h-32 w-32 rounded-[28px] bg-[#FFFCF4] shadow-lift ring-1 ring-[#371E3B]/10 flex items-center justify-center p-2.5">
            <img src="/brand-logo.png" alt="KRONA" className="h-full w-full object-contain" />
          </div>
        </div>

        <h1 className="mt-4 font-display text-4xl sm:text-5xl font-bold tracking-[0.2em] text-[#371E3B] bg-[#F0E3B7]/95 rounded-2xl px-6 py-2 shadow-card anim-reveal">
          KRONA
        </h1>
        <p className="mt-3 text-sm font-medium text-[#371E3B] bg-[#FFFCF4]/90 rounded-full px-4 py-1 shadow-soft">
          Find roles that truly fit your skills
        </p>

        <button
          onClick={() => {
            setPhase('wipe');
            setTimeout(() => { setPhase('done'); onComplete?.(); }, 650);
          }}
          className="mt-6 rounded-full bg-[#371E3B]/10 hover:bg-[#371E3B]/20 px-4 py-1.5 text-xs font-semibold text-[#371E3B] transition"
        >
          Skip intro
        </button>
      </div>
    </div>
  );
}

/**
 * Smooth Outro Curtain Animation (retained!):
 * Triggered on Sign Out, closing the 5 color waves cleanly before navigating to login.
 */
export function OutroCurtain({ active, message = 'Signing you out', submessage = 'See you again soon!' }) {
  if (!active) return null;
  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center">
      <div className="absolute inset-0 grid grid-cols-5">
        {BOLIVIAN_BANDS.map((color, idx) => (
          <div
            key={color}
            style={{
              backgroundColor: color,
              animation: `bandSlideIn 580ms cubic-bezier(0.77, 0, 0.175, 1) ${idx * 65}ms both`,
            }}
            className="h-full w-full"
          />
        ))}
      </div>
      <div className="relative z-10 flex flex-col items-center text-center anim-page">
        <div className="relative flex items-center justify-center">
          <OrbitalMotif size={180} className="anim-spin-rev opacity-75" />
          <div className="absolute h-24 w-24 rounded-3xl bg-[#F0E3B7] shadow-lift p-2 flex items-center justify-center">
            <img src="/brand-logo.png" alt="KRONA" className="h-full w-full object-contain" />
          </div>
        </div>
        <p className="mt-4 font-display text-2xl font-bold text-[#371E3B] bg-[#F0E3B7] rounded-2xl px-6 py-2 shadow-card">
          {message}
        </p>
        <p className="mt-2 text-sm font-medium text-[#FAF6E9] bg-[#371E3B]/90 rounded-full px-4 py-1">
          {submessage}
        </p>
      </div>
    </div>
  );
}

/**
 * Smooth Animated Loading Screen (retained!):
 * Rotating orbital arcs + breathing emblem + 5-color flowing pill bar.
 */
export function KronaLoader({ message = 'Getting things ready...', fullScreen = false }) {
  return (
    <div
      className={`flex flex-col items-center justify-center ${
        fullScreen ? 'min-h-screen bg-[#FAF6E9]' : 'py-20'
      }`}
    >
      <div className="relative flex items-center justify-center">
        <svg width="136" height="136" viewBox="0 0 136 136" className="anim-spin-slow">
          <circle cx="68" cy="68" r="58" fill="none" stroke="#371E3B" strokeOpacity="0.14" strokeWidth="1.5" strokeDasharray="5 7" />
          <path d="M68 6 A62 62 0 0 1 130 68" fill="none" stroke="#6D9DB1" strokeWidth="4" strokeLinecap="round" />
          <path d="M68 130 A62 62 0 0 1 6 68" fill="none" stroke="#716893" strokeWidth="4" strokeLinecap="round" />
          <circle cx="68" cy="10" r="4.5" fill="#C62828" />
          <circle cx="68" cy="126" r="4.5" fill="#E5941C" />
        </svg>
        <div className="absolute h-20 w-20 rounded-2xl bg-[#F0E3B7] shadow-card p-1.5 flex items-center justify-center anim-float">
          <img src="/brand-logo.png" alt="Loading" className="h-full w-full object-contain" />
        </div>
      </div>

      <div className="mt-6 w-52 h-2 rounded-full bg-[#F0E3B7] overflow-hidden relative shadow-inner">
        <div className="absolute inset-y-0 w-24 rounded-full overflow-hidden flex anim-sweep">
          {BOLIVIAN_BANDS.map((hex) => (
            <span key={hex} className="flex-1 h-full" style={{ backgroundColor: hex }} />
          ))}
        </div>
      </div>
      <p className="mt-3 text-xs font-medium text-[#534A72]">{message}</p>
    </div>
  );
}
