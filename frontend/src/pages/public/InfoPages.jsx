import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Database, Server, Sliders, Layers, Upload, FileCheck2, CheckCircle2, Target, Briefcase, ShieldCheck, Send, BarChart3, BookOpen, ArrowRight } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { EditorialTag } from '../../components/KronaBrand';

export function AboutPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 space-y-12">
      <div className="grid lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-7 space-y-4">
          <EditorialTag label="About KRONA" />
          <h1 className="font-display text-4xl font-bold text-[#371E3B] leading-tight">
            Built to make job matching clearer, calmer, and more honest
          </h1>
          <p className="text-base text-[#534A72] leading-relaxed">
            KRONA keeps everything on your own computer—from your resume files and skills to job listings and scores.
            Instead of giving you a mysterious number, it shows you exactly which skills matched, which ones are missing,
            and what simple changes will improve your chances.
          </p>
        </div>
        <div className="lg:col-span-5 flex justify-center">
          <img src="/brand-artwork.png" alt="KRONA graphic" className="w-72 sm:w-80 object-contain drop-shadow-[0_18px_28px_rgba(55,30,59,0.16)] anim-float" />
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        {[
          { icon: Layers, bg: '#FFFCF4', title: 'Friendly Web App', desc: 'Clean, smooth pages designed for easy reading on laptops, tablets, and phones.' },
          { icon: Server, bg: '#E3EFEC', title: 'Private Local Backend', desc: 'Node.js and SQLite store your profile and resume history securely on your own machine.' },
          { icon: Sliders, bg: '#F5EED6', title: 'Local Scoring Engine', desc: 'Python reads PDF and DOCX documents and evaluates them using transparent rules and trained local models.' },
        ].map((card) => (
          <div key={card.title} className="card p-6" style={{ backgroundColor: card.bg }}>
            <div className="w-fit rounded-2xl bg-[#FFFCF4] p-3 mb-4 shadow-soft">
              <card.icon className="h-5 w-5 text-[#371E3B]" />
            </div>
            <h3 className="font-display font-bold text-[#371E3B]">{card.title}</h3>
            <p className="mt-2 text-sm text-[#534A72]">{card.desc}</p>
          </div>
        ))}
      </div>

      <div className="card-sand p-6 text-sm text-[#371E3B]">
        <strong>Open registration:</strong> Everyone can create a free account directly from the Sign Up page with instant access to resume checking, enhancement advice, ATS scoring, and PDF export.
      </div>
    </div>
  );
}

export function HowItWorksPage() {
  const steps = [
    { num: '1', icon: Upload, bg: '#F0E3B7', title: 'Upload Your Resume', desc: 'Drop in your PDF or DOCX file. We make sure it is readable and store it privately on your device.' },
    { num: '2', icon: FileCheck2, bg: '#E3EFEC', title: 'Read Key Details', desc: 'We automatically pull out your contact info, summary, skills, work history, education, projects, and certificates.' },
    { num: '3', icon: Database, bg: '#E1EEF3', title: 'Match Skill Names', desc: 'Shortcuts like JS, ML, ReactJS, or Postgres are recognized and grouped cleanly so nothing is missed.' },
    { num: '4', icon: Sliders, bg: '#EAE8F2', title: 'Check Readiness Score', desc: 'You receive a friendly 0–100 score with practical suggestions to make your resume stronger.' },
    { num: '5', icon: Target, bg: '#F5EED6', title: 'Benchmark Against Role Skills', desc: 'Compare your skills against real role profiles to uncover high-impact ATS keywords and gaps.' },
    { num: '6', icon: Briefcase, bg: '#E3EFEC', title: 'Enhance & Download PDF', desc: 'Follow clear editing advice and export a clean single-page black & white resume PDF plus a full readiness report.' },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="text-center max-w-2xl mx-auto mb-12">
        <EditorialTag label="How It Works" />
        <h1 className="mt-3 font-display text-4xl font-bold text-[#371E3B]">Six simple steps from upload to job match</h1>
        <p className="mt-3 text-[#534A72]">Everything runs right on your machine in just a few seconds.</p>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {steps.map((s) => (
          <div key={s.num} className="card card-hover p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="rounded-2xl p-3" style={{ backgroundColor: s.bg }}>
                <s.icon className="h-5 w-5 text-[#371E3B]" />
              </div>
              <span className="rounded-full bg-[#FAF6E9] px-3 py-1 text-xs font-bold text-[#716893]">Step {s.num}</span>
            </div>
            <h3 className="font-display text-lg font-bold text-[#371E3B]">{s.title}</h3>
            <p className="mt-2 text-sm text-[#534A72] leading-relaxed">{s.desc}</p>
          </div>
        ))}
      </div>
      <div className="mt-12 text-center">
        <Link to="/register" className="btn-primary !px-7 !py-3">Try It Now <ArrowRight className="h-4 w-4" /></Link>
      </div>
    </div>
  );
}

export function FeaturesPage() {
  const groups = [
    {
      title: 'For Resume Builders',
      bg: '#FFFCF4',
      icon: CheckCircle2,
      items: [
        'Simple dashboard with your ATS score and editing checklist',
        'Easy drag-and-drop resume upload for PDF and DOCX',
        'Edit and fix any parsed resume details anytime',
        'Clear 7-part ATS readiness breakdown with examples',
        'Download a balanced single-page B&W enhanced resume PDF',
        'Download a complete visual Resume Readiness Report PDF',
        'Keep original hyperlinks intact across projects and profile',
      ],
    },
    {
      title: 'Smart Matching & Insights',
      bg: '#E3EFEC',
      icon: BarChart3,
      items: [
        'Combines clear rules with a locally trained scoring model',
        'Predicts your strongest career category automatically',
        'Matches descriptions using semantic text similarity',
        'Covers 151 skills across 21+ career areas',
        'Highlights the most requested missing skills first',
        'Retrain the local scoring model in one click from Admin',
      ],
    },
    {
      title: 'Admin & Privacy',
      bg: '#F5EED6',
      icon: ShieldCheck,
      items: [
        'Separate admin area protected on the server',
        'Add, edit, pause, or delete jobs with custom skill weights',
        'Keep the shared skill list clean and duplicate-free',
        'Manage user roles and review recent activity logs',
        'Resumes stay private inside your local folder',
        'Secure login with hashed passwords and session protection',
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="max-w-2xl mb-12">
        <EditorialTag label="Features" />
        <h1 className="mt-3 font-display text-4xl font-bold text-[#371E3B]">Everything you need in one place</h1>
      </div>
      <div className="grid md:grid-cols-3 gap-6">
        {groups.map((g) => (
          <div key={g.title} className="card p-7" style={{ backgroundColor: g.bg }}>
            <div className="flex items-center gap-2.5 mb-5">
              <g.icon className="h-5 w-5 text-[#4B7B8F]" />
              <h2 className="font-display text-lg font-bold text-[#371E3B]">{g.title}</h2>
            </div>
            <ul className="space-y-3 text-sm text-[#371E3B]/85">
              {g.items.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-[#6D9DB1] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ContactPage() {
  const { toast } = useToast();
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [sending, setSending] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    try {
      const { data } = await api.post('/contact', form);
      toast(data.message, 'success');
      setForm({ name: '', email: '', subject: '', message: '' });
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="grid md:grid-cols-5 gap-10">
        <div className="md:col-span-2 space-y-5">
          <EditorialTag label="Contact" />
          <h1 className="font-display text-3xl font-bold text-[#371E3B]">Need help? Send us a note</h1>
          <p className="text-sm text-[#534A72] leading-relaxed">
            Your message is saved privately in your local database so everything keeps working even offline.
          </p>
          <div className="card-sand p-5 text-xs text-[#371E3B] space-y-2">
            <p className="font-bold flex items-center gap-1.5 text-sm"><BookOpen className="h-4 w-4 text-[#6D9DB1]" /> Open Access</p>
            <p>Anyone can create a free account on the <strong>Sign Up</strong> page in seconds with instant access—no invite or verification required.</p>
          </div>
        </div>
        <form onSubmit={onSubmit} className="md:col-span-3 card p-7 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Your Name</label>
              <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Full name" />
            </div>
            <div>
              <label className="label">Email Address</label>
              <input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" />
            </div>
          </div>
          <div>
            <label className="label">Subject</label>
            <input className="input" required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="What can we help with?" />
          </div>
          <div>
            <label className="label">Message</label>
            <textarea className="input min-h-[130px]" required value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Write your message here..." />
          </div>
          <button type="submit" disabled={sending} className="btn-primary w-full">
            <Send className="h-4 w-4" /> {sending ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      </div>
    </div>
  );
}
