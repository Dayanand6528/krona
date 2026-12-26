import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Save, Plus, Trash2, KeyRound, AlertTriangle } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { LoadingState } from '../../components/UI';

export default function ProfilePage() {
  const { refreshUser, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({});
  const [edu, setEdu] = useState([]);
  const [exp, setExp] = useState([]);
  const [projects, setProjects] = useState([]);
  const [certs, setCerts] = useState([]);
  const [completion, setCompletion] = useState(0);

  const [newEdu, setNewEdu] = useState({ degree: '', institution: '', graduation_year: '' });
  const [newExp, setNewExp] = useState({ role_title: '', company: '', start_date: '', end_date: '' });
  const [newProj, setNewProj] = useState({ title: '', tech_stack: '', description: '' });
  const [newCert, setNewCert] = useState({ name: '', issuer: '', issue_year: '' });
  const [pw, setPw] = useState({ current_password: '', new_password: '' });

  const load = async () => {
    try {
      const { data } = await api.get('/profile');
      setForm({
        name: data.user?.name || '',
        phone: data.profile?.phone || '',
        location: data.profile?.location || '',
        headline: data.profile?.headline || '',
        summary: data.profile?.summary || '',
        linkedin_url: data.profile?.linkedin_url || '',
        github_url: data.profile?.github_url || '',
        portfolio_url: data.profile?.portfolio_url || '',
        years_of_experience: data.profile?.years_of_experience ?? 0,
        highest_education_tier: data.profile?.highest_education_tier ?? 0,
        preferred_locations: data.profile?.preferred_locations || '',
        preferred_work_mode: data.profile?.preferred_work_mode || 'Any',
      });
      setEdu(data.education || []);
      setExp(data.experience || []);
      setProjects(data.projects || []);
      setCerts(data.certifications || []);
      setCompletion(data.completion_percentage || 0);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/profile', form);
      await refreshUser();
      toast('Profile updated!', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const addItem = async (section, payload, reset) => {
    try {
      await api.post(`/profile/${section}`, payload);
      reset();
      toast('Added successfully!', 'success');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const delItem = async (section, id) => {
    try {
      await api.delete(`/profile/${section}/${id}`);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/auth/change-password', pw);
      toast(data.message, 'success');
      setPw({ current_password: '', new_password: '' });
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const deleteAccount = async () => {
    if (!window.confirm('Permanently delete your account, resumes, and all local data? This cannot be undone.')) return;
    try {
      await api.delete('/auth/account');
      await logout();
      toast('Account deleted.', 'info');
      navigate('/');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  if (loading) return <LoadingState message="Loading profile..." />;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#371E3B]">Profile & Settings</h1>
          <p className="text-sm text-[#716893] mt-0.5">Profile completion: <strong>{completion}%</strong></p>
        </div>
        <div className="h-2.5 w-48 rounded-full bg-[#E2CF91] overflow-hidden">
          <div className="h-full rounded-full bg-[#DDEBE7]0" style={{ width: `${completion}%` }} />
        </div>
      </div>

      {/* Main Profile */}
      <form onSubmit={saveProfile} className="card p-6 space-y-4">
        <h2 className="text-base font-bold text-[#371E3B]">Personal Details & Preferences</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div><label className="label">Full Name</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label">Phone</label><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          <div><label className="label">Headline</label><input className="input" placeholder="e.g. Full Stack Developer" value={form.headline} onChange={(e) => setForm({ ...form, headline: e.target.value })} /></div>
          <div><label className="label">Location</label><input className="input" placeholder="City, Country" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div>
          <div><label className="label">Years of Experience</label><input className="input" type="number" step="0.5" min="0" value={form.years_of_experience} onChange={(e) => setForm({ ...form, years_of_experience: e.target.value })} /></div>
          <div>
            <label className="label">Preferred Work Mode</label>
            <select className="input" value={form.preferred_work_mode} onChange={(e) => setForm({ ...form, preferred_work_mode: e.target.value })}>
              <option value="Any">Any</option>
              <option value="Remote">Remote</option>
              <option value="Hybrid">Hybrid</option>
              <option value="Onsite">Onsite</option>
            </select>
          </div>
          <div><label className="label">LinkedIn URL</label><input className="input" value={form.linkedin_url} onChange={(e) => setForm({ ...form, linkedin_url: e.target.value })} /></div>
          <div><label className="label">GitHub URL</label><input className="input" value={form.github_url} onChange={(e) => setForm({ ...form, github_url: e.target.value })} /></div>
        </div>
        <div><label className="label">Summary</label><textarea className="input min-h-[80px]" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} /></div>
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary"><Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Profile'}</button>
        </div>
      </form>

      {/* Education */}
      <div className="card p-6 space-y-4">
        <h2 className="text-base font-bold text-[#371E3B]">Education</h2>
        <div className="space-y-2">
          {edu.map((e) => (
            <div key={e.education_id} className="flex items-center justify-between rounded-2xl bg-[#FAF6E9] px-4 py-2.5 text-sm">
              <span><strong>{e.degree}</strong> — {e.institution} {e.graduation_year ? `(${e.graduation_year})` : ''}</span>
              <button onClick={() => delItem('education', e.education_id)} className="text-[#716893] hover:text-[#C62828]"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
        <div className="grid sm:grid-cols-4 gap-2">
          <input className="input !py-2 !text-xs" placeholder="Degree" value={newEdu.degree} onChange={(e) => setNewEdu({ ...newEdu, degree: e.target.value })} />
          <input className="input !py-2 !text-xs sm:col-span-2" placeholder="Institution" value={newEdu.institution} onChange={(e) => setNewEdu({ ...newEdu, institution: e.target.value })} />
          <button type="button" onClick={() => newEdu.degree && newEdu.institution && addItem('education', newEdu, () => setNewEdu({ degree: '', institution: '', graduation_year: '' }))} className="btn-secondary !py-2 !text-xs">
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>
      </div>

      {/* Experience */}
      <div className="card p-6 space-y-4">
        <h2 className="text-base font-bold text-[#371E3B]">Experience</h2>
        <div className="space-y-2">
          {exp.map((x) => (
            <div key={x.experience_id} className="flex items-center justify-between rounded-2xl bg-[#FAF6E9] px-4 py-2.5 text-sm">
              <span><strong>{x.role_title}</strong> at {x.company} {x.start_date ? `(${x.start_date} – ${x.end_date || 'Present'})` : ''}</span>
              <button onClick={() => delItem('experience', x.experience_id)} className="text-[#716893] hover:text-[#C62828]"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
        <div className="grid sm:grid-cols-4 gap-2">
          <input className="input !py-2 !text-xs" placeholder="Role Title" value={newExp.role_title} onChange={(e) => setNewExp({ ...newExp, role_title: e.target.value })} />
          <input className="input !py-2 !text-xs" placeholder="Company" value={newExp.company} onChange={(e) => setNewExp({ ...newExp, company: e.target.value })} />
          <input className="input !py-2 !text-xs" placeholder="Start (e.g. 2023)" value={newExp.start_date} onChange={(e) => setNewExp({ ...newExp, start_date: e.target.value })} />
          <button type="button" onClick={() => newExp.role_title && newExp.company && addItem('experience', newExp, () => setNewExp({ role_title: '', company: '', start_date: '', end_date: '' }))} className="btn-secondary !py-2 !text-xs">
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>
      </div>

      {/* Projects & Certifications */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="card p-6 space-y-3">
          <h2 className="text-base font-bold text-[#371E3B]">Projects</h2>
          {projects.map((p) => (
            <div key={p.project_id} className="flex items-center justify-between rounded-2xl bg-[#FAF6E9] px-3 py-2 text-xs">
              <span><strong>{p.title}</strong> {p.tech_stack ? `· ${p.tech_stack}` : ''}</span>
              <button onClick={() => delItem('projects', p.project_id)} className="text-[#716893] hover:text-[#C62828]"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
          <input className="input !py-2 !text-xs" placeholder="Project Title" value={newProj.title} onChange={(e) => setNewProj({ ...newProj, title: e.target.value })} />
          <input className="input !py-2 !text-xs" placeholder="Tech Stack (e.g. Python, React)" value={newProj.tech_stack} onChange={(e) => setNewProj({ ...newProj, tech_stack: e.target.value })} />
          <button type="button" onClick={() => newProj.title && addItem('projects', newProj, () => setNewProj({ title: '', tech_stack: '', description: '' }))} className="btn-secondary !py-2 !text-xs w-full"><Plus className="h-3.5 w-3.5" /> Add Project</button>
        </div>

        <div className="card p-6 space-y-3">
          <h2 className="text-base font-bold text-[#371E3B]">Certifications</h2>
          {certs.map((c) => (
            <div key={c.certification_id} className="flex items-center justify-between rounded-2xl bg-[#FAF6E9] px-3 py-2 text-xs">
              <span><strong>{c.name}</strong> {c.issuer ? `· ${c.issuer}` : ''}</span>
              <button onClick={() => delItem('certifications', c.certification_id)} className="text-[#716893] hover:text-[#C62828]"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
          <input className="input !py-2 !text-xs" placeholder="Certificate Name" value={newCert.name} onChange={(e) => setNewCert({ ...newCert, name: e.target.value })} />
          <input className="input !py-2 !text-xs" placeholder="Issuer" value={newCert.issuer} onChange={(e) => setNewCert({ ...newCert, issuer: e.target.value })} />
          <button type="button" onClick={() => newCert.name && addItem('certifications', newCert, () => setNewCert({ name: '', issuer: '', issue_year: '' }))} className="btn-secondary !py-2 !text-xs w-full"><Plus className="h-3.5 w-3.5" /> Add Certification</button>
        </div>
      </div>

      {/* Password & Delete Account */}
      <div className="grid md:grid-cols-2 gap-6">
        <form onSubmit={changePassword} className="card p-6 space-y-3">
          <h2 className="text-base font-bold text-[#371E3B] flex items-center gap-2"><KeyRound className="h-4 w-4 text-[#371E3B]" /> Change Password</h2>
          <input className="input" type="password" required placeholder="Current Password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} />
          <input className="input" type="password" required minLength={6} placeholder="New Password (min 6 chars)" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} />
          <button type="submit" className="btn-secondary w-full">Update Password</button>
        </form>

        <div className="card p-6 border-[#C62828] bg-[#C62828]/10 space-y-3">
          <h2 className="text-base font-bold text-[#8C1D1D] flex items-center gap-2"><AlertTriangle className="h-4 w-4" /> Delete Account</h2>
          <p className="text-xs text-[#8C1D1D] leading-relaxed">
            Deleting your account permanently removes your profile, uploaded resume files, skill mappings, and recommendations from the local database.
          </p>
          <button type="button" onClick={deleteAccount} className="btn-danger w-full">Delete My Account</button>
        </div>
      </div>
    </div>
  );
}
