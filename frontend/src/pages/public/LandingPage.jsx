import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Upload, FileCheck2, Target, ShieldCheck, Layers, BarChart3, CheckCircle2 } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { BOLIVIAN_BANDS, EditorialTag, OrbitalMotif } from '../../components/KronaBrand';

export default function LandingPage() {
  const { user } = useAuth();
  const dashboardPath = user?.role === 'admin' ? '/admin' : '/dashboard';
  const [stats, setStats] = useState(null);
  const [model, setModel] = useState(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  useEffect(() => {
    api.get('/public/stats')
      .then((res) => {
        setStats(res.data.stats);
        setModel(res.data.model);
      })
      .catch(() => {});
  }, []);

  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setTilt({
      x: ((e.clientX - rect.left) / rect.width - 0.5) * 14,
      y: ((e.clientY - rect.top) / rect.height - 0.5) * -14,
    });
  };

  return (
    <div>
      {/* Friendly, airy Hero with smooth rounded surfaces & parallax artwork */}
      <section className="relative overflow-hidden">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <EditorialTag label="Resume enhancement & ATS scoring" />

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[56px] font-bold tracking-tight text-[#371E3B] leading-[1.08]">
                Understand your resume.
                <span className="block text-[#6D9DB1] mt-1">
                  Boost your ATS score.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-[#534A72] leading-relaxed max-w-xl">
                Upload your PDF or DOCX resume to get an honest, explainable ATS readiness score, clear line-by-line editing advice,
                missing skill insights, and a polished single-page black &amp; white resume PDF.
              </p>

              <div className="flex flex-wrap gap-3.5 pt-1">
                {user ? (
                  <>
                    <Link to={dashboardPath} className="btn-primary !px-6 !py-3.5 !text-sm">
                      Open Dashboard <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link to="/upload" className="btn-secondary !px-6 !py-3.5 !text-sm">
                      Upload Resume
                    </Link>
                  </>
                ) : (
                  <>
                    <Link to="/register" className="btn-primary !px-6 !py-3.5 !text-sm">
                      Get Started Free <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link to="/login" className="btn-secondary !px-6 !py-3.5 !text-sm">
                      Sign In
                    </Link>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs font-medium text-[#534A72]">
                <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-[#6D9DB1]" /> Stays 100% on your system</span>
                <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-[#6D9DB1]" /> Clear score explanations</span>
                <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-[#6D9DB1]" /> No sign-up fees</span>
              </div>
            </div>

            {/* Smooth Parallax Artwork Showcase */}
            <div
              className="lg:col-span-6 relative flex items-center justify-center min-h-[380px] sm:min-h-[460px]"
              onMouseMove={handleMove}
              onMouseLeave={() => setTilt({ x: 0, y: 0 })}
            >
              <OrbitalMotif size={390} className="absolute anim-spin-slow opacity-70" />

              <div className="absolute h-80 w-80 rounded-[48px] bg-[#97BAB3]/35 -rotate-6" />
              <div className="absolute h-72 w-72 rounded-[44px] bg-[#F0E3B7]/65 rotate-6 translate-x-6" />

              <div
                className="relative z-10 transition-transform duration-300 ease-out"
                style={{ transform: `perspective(900px) rotateX(${tilt.y}deg) rotateY(${tilt.x}deg)` }}
              >
                <img
                  src="/brand-artwork.png"
                  alt="KRONA geometric portrait"
                  className="w-[310px] sm:w-[420px] lg:w-[460px] object-contain drop-shadow-[0_22px_32px_rgba(55,30,59,0.18)] anim-float select-none"
                />
              </div>

              <Link to="/jobs" className="hidden sm:flex items-center gap-2 absolute top-6 right-4 rounded-full bg-[#FFFCF4] px-4 py-2 shadow-card ring-1 ring-[#371E3B]/10 text-xs font-semibold text-[#371E3B] hover:bg-[#F0E3B7] transition">
                <span className="h-2 w-2 rounded-full bg-[#E5941C] anim-node" />
                {stats?.total_skills ?? 151} recognized skills
              </Link>
              <Link to="/jobs" className="hidden sm:flex items-center gap-2 absolute bottom-6 left-4 rounded-full bg-[#371E3B] text-[#FAF6E9] px-4 py-2 shadow-card text-xs font-semibold hover:bg-[#4C2D51] transition">
                <span className="h-2 w-2 rounded-full bg-[#97BAB3]" />
                {stats?.active_jobs ?? 31} role benchmarks
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Rounded Stats Strip */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 -mt-2 mb-16">
        <div className="rounded-3xl bg-[#371E3B] text-[#FAF6E9] shadow-card overflow-hidden">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#FAF6E9]/10">
            {[
              { num: stats?.active_jobs ?? '31', label: 'Role Skill Benchmarks', accent: '#97BAB3', to: '/jobs' },
              { num: stats?.total_skills ?? '151', label: 'Tracked Skills', accent: '#6D9DB1', to: '/features' },
              { num: model?.trained ? `${Math.round(model.metrics.ats_regressor.r2_holdout * 100)}%` : '95%', label: 'Score Accuracy Fit', accent: '#F0E3B7', to: '/how-it-works' },
              { num: model?.trained ? `${Math.round(model.metrics.domain_classifier.accuracy_holdout * 100)}%` : '86%', label: 'Role Category Match', accent: '#C5DBD6', to: '/about' },
            ].map((m) => (
              <Link key={m.label} to={m.to} className="p-6 sm:p-8 text-center hover:bg-[#4C2D51]/70 transition block">
                <p className="font-display text-3xl sm:text-4xl font-bold" style={{ color: m.accent }}>{m.num}</p>
                <p className="mt-1 text-xs font-medium text-[#FAF6E9]/75">{m.label}</p>
              </Link>
            ))}
          </div>
          <div className="flex h-1.5 w-full">
            {BOLIVIAN_BANDS.map((hex) => <span key={hex} className="flex-1" style={{ backgroundColor: hex }} />)}
          </div>
        </div>
      </section>

      {/* 3-Step Friendly How It Works Preview */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <EditorialTag label="What you can do" />
          <h2 className="mt-3 font-display text-3xl sm:text-4xl font-bold text-[#371E3B]">
            Designed to be simple from the first click
          </h2>
          <p className="mt-3 text-[#534A72]">
            No confusing jargon or hidden scoring. Every match shows you what you already have and exactly what to improve next.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[
            { icon: Upload, bg: '#FFFCF4', chip: '#E1EEF3', to: '/upload', title: 'Easy Resume Upload', desc: 'Drag and drop your PDF or DOCX file. We safely verify the document before reading its text and sections.' },
            { icon: FileCheck2, bg: '#E3EFEC', chip: '#FFFCF4', to: '/analysis', title: 'Honest Readiness Score', desc: 'See a clear 0–100 score broken into seven everyday parts: skills, experience, layout, keywords, education, projects, and contact info.' },
            { icon: Target, bg: '#F5EED6', chip: '#FFFCF4', to: '/jobs', title: 'Role Keyword Benchmarks', desc: 'Compare your resume skills against real role requirements to spot missing ATS keywords quickly.' },
            { icon: Layers, bg: '#EAE8F2', chip: '#FFFCF4', to: '/skill-gaps', title: 'Smart Skill Recognition', desc: 'Common abbreviations like JS, ML, ReactJS, and Postgres are recognized automatically and matched cleanly.' },
            { icon: BarChart3, bg: '#E1EEF3', chip: '#FFFCF4', to: '/skill-gaps', title: 'Clear Learning Roadmap', desc: 'Discover which missing skills show up most often in the roles you want, and track your learning progress.' },
            { icon: ShieldCheck, bg: '#FFFCF4', chip: '#F5EED6', to: user ? dashboardPath : '/login', title: 'Private Admin Tools', desc: 'Admins can easily add jobs, adjust skill priorities, manage users, and retrain the local scoring model anytime.' },
          ].map((f) => (
            <Link key={f.title} to={f.to} className="card card-hover p-6 block" style={{ backgroundColor: f.bg }}>
              <div className="w-fit rounded-2xl p-3 mb-4 shadow-soft" style={{ backgroundColor: f.chip }}>
                <f.icon className="h-5 w-5 text-[#371E3B]" />
              </div>
              <h3 className="font-display text-lg font-bold text-[#371E3B]">{f.title}</h3>
              <p className="mt-2 text-sm text-[#534A72] leading-relaxed">{f.desc}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Friendly CTA Band */}
      <section className="mx-auto max-w-5xl px-4 pb-20 sm:px-6">
        <div className="rounded-[32px] bg-[#6D9DB1] p-8 sm:p-12 text-center shadow-card text-[#FAF6E9]">
          <h2 className="font-display text-2xl sm:text-3xl font-bold">
            Ready to see how your resume stacks up?
          </h2>
          <p className="mt-3 text-sm sm:text-base text-[#FAF6E9]/90 max-w-xl mx-auto">
            Upload your resume in seconds and get your explainable ATS score, editing guidance, and a ready-to-use enhanced PDF.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            {user ? (
              <Link to={dashboardPath} className="btn-primary !px-7 !py-3">
                Open Dashboard <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link to="/register" className="btn-primary !px-7 !py-3">
                Get Started Free <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            <Link to="/how-it-works" className="rounded-xl bg-[#FFFCF4]/20 hover:bg-[#FFFCF4]/30 px-6 py-3 text-sm font-semibold text-white transition">
              See How It Works
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
