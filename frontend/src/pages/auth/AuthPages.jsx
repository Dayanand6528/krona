import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, KeyRound, Eye, EyeOff } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { BOLIVIAN_BANDS, ColorSpine, KronaLogo, OrbitalMotif, EditorialTag } from '../../components/KronaBrand';

const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Please enter your password'),
});

const registerSchema = z.object({
  name: z.string().min(2, 'Please enter your full name'),
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

/**
 * Smooth Animated Split-Canvas Auth Shell (all animations retained!):
 * Left: Bolivian Beauty showcase with rotating orbitals, floating artwork & mouse parallax.
 * Right: Soft rounded, calm, inviting auth card.
 */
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
      {/* Animated Art Showcase */}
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

        {/* Soft floating rounded geometric accents */}
        <div className="absolute top-16 right-16 h-14 w-14 rounded-2xl bg-[#E5941C]/80 anim-shard-a" />
        <div className="absolute bottom-24 left-12 h-16 w-8 rounded-full bg-[#6D9DB1]/80 anim-shard-b" />
        <div className="absolute top-1/2 left-10 h-3 w-3 rounded-full bg-[#C62828] anim-node" />
        <div className="absolute bottom-14 right-20 h-4 w-4 rounded-full bg-[#97BAB3] anim-node" />

        <div className="relative z-10 flex items-center justify-between">
          <KronaLogo size="md" light showSubtitle />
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
          <p className="text-sm text-[#C5DBD6] max-w-md">{subline}</p>
        </div>
      </div>

      {/* Smooth Form Panel */}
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

  const onSubmit = async (vals) => {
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
      subline="Sign in to view your resume score, matched jobs, and personalized skills to learn."
    >
      <div className="mb-5 grid grid-cols-2 rounded-2xl bg-[#F5EED6] p-1 gap-1">
        <span className="rounded-xl bg-[#371E3B] py-2 text-center text-xs font-semibold text-[#FAF6E9] shadow-soft">Sign In</span>
        <Link to="/register" className="rounded-xl py-2 text-center text-xs font-semibold text-[#534A72] hover:bg-[#FFFCF4]/70 hover:text-[#371E3B] transition">Sign Up</Link>
      </div>
      <EditorialTag label="Welcome back" />
      <h1 className="mt-3 font-display text-3xl font-bold text-[#371E3B]">Sign in to your account</h1>
      <p className="text-sm text-[#534A72] mt-1 mb-6">Everything stays private on your computer.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label className="label">Email Address</label>
          <input className="input" type="email" placeholder="you@example.com" {...register('email')} />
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

  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (vals) => {
    setBusy(true);
    try {
      await registerUser(vals.name, vals.email, vals.password);
      toast('Account created! Upload your resume to get started.', 'success');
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
      headline="Start matching in under a minute."
      subline="Upload your resume, see your real strengths, and discover roles tailored to your skills."
    >
      <div className="mb-5 grid grid-cols-2 rounded-2xl bg-[#F5EED6] p-1 gap-1">
        <Link to="/login" className="rounded-xl py-2 text-center text-xs font-semibold text-[#534A72] hover:bg-[#FFFCF4]/70 hover:text-[#371E3B] transition">Sign In</Link>
        <span className="rounded-xl bg-[#371E3B] py-2 text-center text-xs font-semibold text-[#FAF6E9] shadow-soft">Sign Up</span>
      </div>
      <EditorialTag label="Open & free for everyone" />
      <h1 className="mt-3 font-display text-3xl font-bold text-[#371E3B]">Create your account</h1>
      <p className="text-sm text-[#534A72] mt-1 mb-6">Anyone can register instantly — no verification, no invite code, completely free.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label className="label">Full Name</label>
          <input className="input" placeholder="e.g. Priya Sharma" {...register('name')} />
          {errors.name && <p className="text-xs text-[#C62828] mt-1">{errors.name.message}</p>}
        </div>
        <div>
          <label className="label">Email Address</label>
          <input className="input" type="email" placeholder="you@example.com" {...register('email')} />
          {errors.email && <p className="text-xs text-[#C62828] mt-1">{errors.email.message}</p>}
        </div>
        <div>
          <label className="label">Password</label>
          <input className="input" type="password" placeholder="At least 6 characters" {...register('password')} />
          {errors.password && <p className="text-xs text-[#C62828] mt-1">{errors.password.message}</p>}
        </div>
        <button type="submit" disabled={busy} className="btn-emerald w-full !py-3 mt-2">
          {busy ? 'Creating account...' : 'Create Account'} <ArrowRight className="h-4 w-4" />
        </button>
      </form>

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
  const [email, setEmail] = useState('');
  const [resetToken, setResetToken] = useState(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { email });
      setResetToken(data.local_reset_token);
      toast(data.message, 'info');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatedAuthShell
      badge="Password Help"
      headline="Easy recovery, right offline."
      subline="Generate a temporary reset code locally to choose a new password."
    >
      <div className="w-fit rounded-2xl bg-[#F0E3B7] p-3 mb-4">
        <KeyRound className="h-5 w-5 text-[#371E3B]" />
      </div>
      <h1 className="font-display text-2xl font-bold text-[#371E3B]">Forgot your password?</h1>
      <p className="text-sm text-[#534A72] mt-1 mb-5">Enter your email to generate a local reset code.</p>
      <form onSubmit={onSubmit} className="space-y-4">
        <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email address" />
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? 'Creating code...' : 'Create Reset Code'}
        </button>
      </form>
      {resetToken && (
        <div className="mt-5 rounded-2xl bg-[#E3EFEC] p-4 text-xs space-y-2 border border-[#97BAB3]/50">
          <p className="font-semibold text-[#371E3B]">Your local reset code:</p>
          <code className="block break-all rounded-xl bg-[#FFFCF4] p-2.5 border border-[#371E3B]/10 text-[#371E3B]">{resetToken}</code>
          <Link to={`/reset-password?token=${resetToken}`} className="font-semibold text-[#371E3B] underline inline-block pt-1">
            Continue to set a new password →
          </Link>
        </div>
      )}
    </AnimatedAuthShell>
  );
}

export function ResetPasswordPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const params = new URLSearchParams(window.location.search);
  const [token, setToken] = useState(params.get('token') || '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/auth/reset-password', { token, password });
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
      subline="Paste your reset code below and choose a new password."
    >
      <h1 className="font-display text-2xl font-bold text-[#371E3B] mb-1">Set a new password</h1>
      <p className="text-sm text-[#534A72] mb-5">Enter the code you received and pick a password with at least 6 characters.</p>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="label">Reset Code</label>
          <input className="input font-mono text-xs" required value={token} onChange={(e) => setToken(e.target.value)} />
        </div>
        <div>
          <label className="label">New Password</label>
          <input className="input" type="password" minLength={6} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" />
        </div>
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? 'Saving...' : 'Save New Password'}
        </button>
      </form>
    </AnimatedAuthShell>
  );
}
