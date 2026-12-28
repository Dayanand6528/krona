import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, KeyRound, Eye, EyeOff, RefreshCw } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { BOLIVIAN_BANDS, ColorSpine, OrbitalMotif, EditorialTag } from '../../components/KronaBrand';

const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Please enter your password'),
});

const registerSchema = z.object({
  name: z.string().min(2, 'Please enter your full name'),
  email: z.string().email('Please enter a valid email address'),
  password: z.string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Include at least one uppercase letter (A–Z)')
    .regex(/[a-z]/, 'Include at least one lowercase letter (a–z)')
    .regex(/[0-9]/, 'Include at least one number (0–9)'),
});

function useCountdown() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (seconds <= 0) return undefined;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [seconds]);
  return [seconds, setSeconds];
}

/**
 * Google-style 6-box OTP entry:
 * - Auto-advance on digit entry
 * - Backspace jumps back cleanly
 * - Full Ctrl+V paste support (accepts "482913" or "482 913")
 * - Native mobile/browser one-time-code autofill
 */
function OtpBoxesInput({ value = '', onChange }) {
  const refs = useRef([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '');

  const setAt = (idx, char) => {
    const next = [...digits];
    next[idx] = char;
    onChange(next.join('').slice(0, 6));
  };

  const handleChange = (idx, e) => {
    const clean = e.target.value.replace(/\D/g, '');
    if (!clean) {
      setAt(idx, '');
      return;
    }
    if (clean.length > 1) {
      const merged = clean.slice(0, 6);
      onChange(merged);
      refs.current[Math.min(5, merged.length - 1)]?.focus();
      return;
    }
    setAt(idx, clean);
    if (idx < 5) refs.current[idx + 1]?.focus();
  };

  const handleKeyDown = (idx, e) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      refs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      refs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      refs.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    const pasted = (e.clipboardData?.getData('text') || '').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    refs.current[Math.min(5, pasted.length - 1)]?.focus();
  };

  return (
    <div className="flex items-center justify-between gap-2" onPaste={handlePaste}>
      {digits.map((d, idx) => (
        <input
          key={idx}
          ref={(el) => { refs.current[idx] = el; }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          autoFocus={idx === 0}
          value={d}
          onChange={(e) => handleChange(idx, e)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          aria-label={`Verification digit ${idx + 1}`}
          className="h-12 w-full rounded-xl border-2 border-[#371E3B]/15 bg-[#FFFFFF] text-center font-mono text-xl font-bold text-[#371E3B] shadow-soft transition focus:border-[#6D9DB1] focus:outline-none focus:ring-4 focus:ring-[#6D9DB1]/20"
        />
      ))}
    </div>
  );
}

function AnimatedAuthShell({ children, badge, headline, subline }) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const handleMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setTilt({
      x: ((e.clientX - r.left) / r.width - 0.5) * 16,
      y: ((e.clientY - r.top) / r.height - 0.5) * -12,
    });
  };

  return (
    <div className="min-h-[calc(100vh-80px)] grid lg:grid-cols-12">
      <div
        className="relative hidden lg:flex lg:col-span-6 bg-[#371E3B] overflow-hidden flex-col justify-between p-10 rounded-br-[44px]"
        onMouseMove={handleMove}
        onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      >
        <div className="absolute inset-0 grid grid-cols-5 opacity-15 pointer-events-none">
          {BOLIVIAN_BANDS.map((hex) => (
            <div key={hex} style={{ backgroundColor: hex }} className="h-full" />
          ))}
        </div>

        <div className="absolute top-16 right-16 h-14 w-14 rounded-2xl bg-[#E5941C]/80 anim-shard-a" />
        <div className="absolute bottom-24 left-12 h-16 w-8 rounded-full bg-[#6D9DB1]/80 anim-shard-b" />
        <div className="absolute top-1/2 left-10 h-3 w-3 rounded-full bg-[#C62828] anim-node" />
        <div className="absolute bottom-14 right-20 h-4 w-4 rounded-full bg-[#97BAB3] anim-node" />

        <div className="relative z-10 flex items-center justify-end">
          <span className="rounded-full bg-[#FAF6E9]/12 ring-1 ring-[#FAF6E9]/20 px-3.5 py-1 text-xs font-medium text-[#F0E3B7]">
            {badge}
          </span>
        </div>

        <div className="relative z-10 flex-1 flex items-center justify-center py-4">
          <OrbitalMotif size={360} className="absolute anim-spin-slow opacity-55" />
          <OrbitalMotif size={260} className="absolute anim-spin-rev opacity-35" />

          <div
            className="relative transition-transform duration-300 ease-out"
            style={{ transform: `perspective(900px) rotateX(${tilt.y}deg) rotateY(${tilt.x}deg)` }}
          >
            <div className="absolute inset-0 rounded-[36px] bg-[#97BAB3]/35 translate-x-3 translate-y-3 blur-[1px]" />
            <div className="relative rounded-[36px] bg-[#FFFCF4] p-5 shadow-lift ring-2 ring-[#F0E3B7]/60">
              <img
                src="/brand-artwork.png"
                alt="KRONA geometric art"
                className="w-[300px] xl:w-[340px] object-contain anim-float select-none"
              />
            </div>
          </div>
        </div>

        <div className="relative z-10 space-y-2 pr-4">
          <p className="font-display text-2xl font-bold text-[#F0E3B7] leading-snug">{headline}</p>
          {subline && <p className="text-sm text-[#C5DBD6] max-w-md">{subline}</p>}
        </div>
      </div>

      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md anim-page">
          <div className="card p-7 sm:p-9 shadow-card overflow-hidden">
            <div className="absolute top-0 inset-x-0">
              <ColorSpine thickness="h-1.5" />
            </div>
            <div className="pt-2">{children}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);

  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(loginSchema),
  });

  const onSubmitPassword = async (vals) => {
    setBusy(true);
    try {
      const user = await login(vals.email, vals.password);
      toast(`Welcome back, ${user.name}!`, 'success');
      navigate(user.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatedAuthShell
      badge="Sign In"
      headline="Your next role starts with clarity."
      subline="Sign in with your email and password to access your resume score, ATS insights, and PDF enhancements."
    >
      <div className="mb-5 grid grid-cols-2 rounded-2xl bg-[#F5EED6] p-1 gap-1">
        <span className="rounded-xl bg-[#371E3B] py-2 text-center text-xs font-semibold text-[#FAF6E9] shadow-soft">Sign In</span>
        <Link to="/register" className="rounded-xl py-2 text-center text-xs font-semibold text-[#534A72] hover:bg-[#FFFCF4]/70 hover:text-[#371E3B] transition">Sign Up</Link>
      </div>
      <EditorialTag label="Welcome back" />
      <h1 className="mt-3 font-display text-3xl font-bold text-[#371E3B]">Sign in to your account</h1>
      <p className="text-sm text-[#534A72] mt-1 mb-6">Enter your registered email and password to continue.</p>

      <form onSubmit={handleSubmit(onSubmitPassword)} className="space-y-4">
        <div>
          <label className="label">Email Address</label>
          <input className="input" type="email" placeholder="yourname@gmail.com" {...register('email')} />
          {errors.email && <p className="text-xs text-[#C62828] mt-1 font-medium">{errors.email.message}</p>}
        </div>
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="label !mb-0">Password</label>
            <Link to="/forgot-password" className="text-xs font-semibold text-[#6D9DB1] hover:text-[#371E3B] transition">
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input className="input pr-10" type={showPw ? 'text' : 'password'} placeholder="Enter your password" {...register('password')} />
            <button
              type="button"
              onClick={() => setShowPw(!showPw)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#716893] hover:text-[#371E3B]"
              aria-label={showPw ? 'Hide password' : 'Show password'}
            >
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.password && <p className="text-xs text-[#C62828] mt-1 font-medium">{errors.password.message}</p>}
        </div>

        <button type="submit" disabled={busy} className="btn-primary w-full !py-3 mt-2">
          {busy ? 'Signing in...' : 'Sign In'} <ArrowRight className="h-4 w-4" />
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-[#534A72]">
        New to KRONA?{' '}
        <Link to="/register" className="font-semibold text-[#371E3B] underline decoration-[#6D9DB1] decoration-2 underline-offset-4 hover:text-[#6D9DB1]">
          Create a free account
        </Link>
      </p>
    </AnimatedAuthShell>
  );
}

export function RegisterPage() {
  const { register: registerUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(1); // 1 = details, 2 = verify genuine email OTP
  const [pendingVals, setPendingVals] = useState(null);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useCountdown();

  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(registerSchema),
  });

  const sendSignupCode = async (vals) => {
    setBusy(true);
    try {
      const { data } = await api.post('/auth/send-signup-otp', {
        name: vals.name.trim(),
        email: vals.email.trim(),
      });
      setPendingVals(vals);
      setMaskedEmail(data.masked_email || vals.email);
      setStep(2);
      setCooldown(30);
      toast(data.message, 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const onVerifyAndCreate = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp.trim())) {
      toast('Enter the 6-digit verification code sent to your inbox.', 'error');
      return;
    }
    setBusy(true);
    try {
      await registerUser(pendingVals.name.trim(), pendingVals.email.trim(), pendingVals.password, otp.trim());
      toast('Email verified and account created! Upload your resume to get started.', 'success');
      navigate('/upload');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatedAuthShell
      badge="Create Account"
      headline="Genuine email. Instant access."
      subline="We verify your real Gmail or email address with a quick 6-digit code so every account is genuine and secure."
    >
      <div className="mb-5 grid grid-cols-2 rounded-2xl bg-[#F5EED6] p-1 gap-1">
        <Link to="/login" className="rounded-xl py-2 text-center text-xs font-semibold text-[#534A72] hover:bg-[#FFFCF4]/70 hover:text-[#371E3B] transition">Sign In</Link>
        <span className="rounded-xl bg-[#371E3B] py-2 text-center text-xs font-semibold text-[#FAF6E9] shadow-soft">Sign Up</span>
      </div>
      <EditorialTag label={step === 1 ? 'Step 1 of 2 · Free signup' : 'Step 2 of 2 · Verify email'} />
      <h1 className="mt-3 font-display text-3xl font-bold text-[#371E3B]">
        {step === 1 ? 'Create your account' : 'Verify your inbox'}
      </h1>
      <p className="text-sm text-[#534A72] mt-1 mb-6">
        {step === 1
          ? 'Open for everyone — enter your real Gmail/email to receive a 6-digit confirmation code.'
          : `Enter the 6-digit code sent to ${maskedEmail} (check Spam/Promotions if not in Inbox).`}
      </p>

      {step === 1 ? (
        <form onSubmit={handleSubmit(sendSignupCode)} className="space-y-4">
          <div>
            <label className="label">Full Name</label>
            <input className="input" placeholder="e.g. Priya Sharma" {...register('name')} />
            {errors.name && <p className="text-xs text-[#C62828] mt-1">{errors.name.message}</p>}
          </div>
          <div>
            <label className="label">Genuine Gmail / Email Address</label>
            <input className="input" type="email" placeholder="yourname@gmail.com" {...register('email')} />
            {errors.email && <p className="text-xs text-[#C62828] mt-1">{errors.email.message}</p>}
          </div>
          <div>
            <label className="label">Password</label>
            <input className="input" type="password" placeholder="8+ chars, A–Z, a–z, and a number" {...register('password')} />
            <p className="text-[11px] text-[#716893] mt-1">Minimum 8 characters with uppercase, lowercase, and at least one number.</p>
            {errors.password && <p className="text-xs text-[#C62828] mt-1">{errors.password.message}</p>}
          </div>
          <button type="submit" disabled={busy} className="btn-emerald w-full !py-3 mt-2">
            {busy ? 'Sending code...' : 'Send Verification Code'} <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      ) : (
        <form onSubmit={onVerifyAndCreate} className="space-y-4">
          <div>
            <label className="label">Enter the 6-digit verification code</label>
            <OtpBoxesInput value={otp} onChange={setOtp} />
          </div>
          <button type="submit" disabled={busy} className="btn-emerald w-full !py-3">
            {busy ? 'Verifying & creating...' : 'Verify & Create Account'} <ArrowRight className="h-4 w-4" />
          </button>
          <div className="flex items-center justify-between text-xs pt-1">
            <button type="button" onClick={() => { setStep(1); setOtp(''); }} className="text-[#534A72] hover:text-[#371E3B] underline">
              Change email
            </button>
            <button
              type="button"
              disabled={cooldown > 0 || busy}
              onClick={() => sendSignupCode(pendingVals)}
              className="inline-flex items-center gap-1 font-semibold text-[#6D9DB1] disabled:opacity-50"
            >
              <RefreshCw className="h-3 w-3" /> {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </button>
          </div>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-[#534A72]">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-[#371E3B] underline decoration-[#97BAB3] decoration-2 underline-offset-4 hover:text-[#6D9DB1]">
          Sign in
        </Link>
      </p>
    </AnimatedAuthShell>
  );
}

export function ForgotPasswordPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [step, setStep] = useState(1); // 1 = request code, 2 = enter code & new password
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useCountdown();

  const handleSendReset = async (e) => {
    if (e) e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email: email.trim() });
      setMaskedEmail(data.masked_email || email.trim());
      setStep(2);
      setCooldown(30);
      toast(data.message, 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/auth/reset-password', {
        email: email.trim(),
        code: code.trim(),
        password,
      });
      toast(data.message, 'success');
      navigate('/login');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatedAuthShell
      badge="Password Help"
      headline="Instant reset, delivered by email."
      subline=""
    >
      <div className="w-fit rounded-2xl bg-[#F0E3B7] p-3 mb-4">
        <KeyRound className="h-5 w-5 text-[#371E3B]" />
      </div>
      <h1 className="font-display text-2xl font-bold text-[#371E3B]">
        {step === 1 ? 'Forgot your password?' : 'Enter reset code'}
      </h1>
      <p className="text-sm text-[#534A72] mt-1 mb-5">
        {step === 1
          ? 'Enter your registered Gmail/email address to receive a 6-digit reset code.'
          : `Check ${maskedEmail} for your 6-digit reset code and choose a new password.`}
      </p>

      {step === 1 ? (
        <form onSubmit={handleSendReset} className="space-y-4">
          <div>
            <label className="label">Registered Email Address</label>
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="yourname@gmail.com" />
          </div>
          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? 'Sending reset code...' : 'Send Reset Code'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="label">Enter the 6-digit reset code</label>
            <OtpBoxesInput value={code} onChange={setCode} />
          </div>
          <div>
            <label className="label">New Password</label>
            <input className="input" type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="8+ chars, A–Z, a–z, and a number" />
          </div>
          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? 'Updating password...' : 'Save New Password'}
          </button>
          <div className="flex items-center justify-between text-xs pt-1">
            <button type="button" onClick={() => { setStep(1); setCode(''); }} className="text-[#534A72] hover:text-[#371E3B] underline">
              Change email
            </button>
            <button
              type="button"
              disabled={cooldown > 0 || busy}
              onClick={handleSendReset}
              className="inline-flex items-center gap-1 font-semibold text-[#6D9DB1] disabled:opacity-50"
            >
              <RefreshCw className="h-3 w-3" /> {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
            </button>
          </div>
        </form>
      )}
    </AnimatedAuthShell>
  );
}

export function ResetPasswordPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get('email') || '');
  const [code, setCode] = useState(params.get('code') || params.get('token') || '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/auth/reset-password', { email: email.trim(), code: code.trim(), password });
      toast(data.message, 'success');
      navigate('/login');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatedAuthShell
      badge="New Password"
      headline="Almost back in."
      subline="Enter your email, the 6-digit code from your inbox, and choose a new password."
    >
      <h1 className="font-display text-2xl font-bold text-[#371E3B] mb-1">Set a new password</h1>
      <p className="text-sm text-[#534A72] mb-5">Pick a strong password (8+ chars, uppercase, lowercase, and a number).</p>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="label">Email Address</label>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="yourname@gmail.com" />
        </div>
        <div>
          <label className="label">Enter the 6-digit reset code</label>
          <OtpBoxesInput value={code} onChange={setCode} />
        </div>
        <div>
          <label className="label">New Password</label>
          <input className="input" type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="8+ chars, A–Z, a–z, and a number" />
        </div>
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? 'Saving...' : 'Save New Password'}
        </button>
      </form>
    </AnimatedAuthShell>
  );
}
