import React, { useEffect, useState } from 'react';
import { Plus, Edit3, Trash2, CheckCircle2, XCircle } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { LoadingState, Modal } from '../../components/UI';

const BLANK_JOB = {
  title: '', company: '', category: 'Software & Web Development', location: 'Remote',
  work_mode: 'Remote', employment_type: 'Full-time', experience_required: '0–2 years',
  min_years_exp: 0, education_required: "Bachelor's Degree or equivalent",
  salary_range: '', description: '', application_url: '', is_active: true, skills: [],
};

export default function AdminJobsPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [jobs, setJobs] = useState([]);
  const [catalogue, setCatalogue] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(BLANK_JOB);
  const [editId, setEditId] = useState(null);
  const [pickSkillId, setPickSkillId] = useState('');
  const [pickWeight, setPickWeight] = useState(2);
  const [pickRequired, setPickRequired] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [jRes, sRes] = await Promise.all([api.get('/admin/jobs'), api.get('/admin/skills')]);
      setJobs(jRes.data.jobs || []);
      setCatalogue(sRes.data.skills || []);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openCreate = () => {
    setEditId(null);
    setForm(BLANK_JOB);
    setModalOpen(true);
  };

  const openEdit = (job) => {
    setEditId(job.job_id);
    setForm({
      ...job,
      skills: (job.skills || []).map((s) => ({
        skill_id: s.skill_id, skill_name: s.skill_name, is_required: s.is_required, weight: s.weight,
      })),
    });
    setModalOpen(true);
  };

  const addSkillMapping = () => {
    const sk = catalogue.find((c) => String(c.skill_id) === String(pickSkillId));
    if (!sk) return;
    if (form.skills.some((s) => s.skill_id === sk.skill_id)) {
      toast('Skill already mapped to this job.', 'info');
      return;
    }
    setForm({
      ...form,
      skills: [...form.skills, { skill_id: sk.skill_id, skill_name: sk.skill_name, is_required: pickRequired, weight: Number(pickWeight) }],
    });
    setPickSkillId('');
  };

  const saveJob = async (e) => {
    e.preventDefault();
    try {
      if (editId) {
        await api.put(`/admin/jobs/${editId}`, form);
        toast('Job updated!', 'success');
      } else {
        await api.post('/admin/jobs', form);
        toast('Job created!', 'success');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const toggleActive = async (job) => {
    try {
      await api.put(`/admin/jobs/${job.job_id}`, { is_active: !job.is_active });
      toast(`Job ${job.is_active ? 'deactivated' : 'activated'}.`, 'info');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const deleteJob = async (job) => {
    if (!window.confirm(`Delete "${job.title}" permanently?`)) return;
    try {
      await api.delete(`/admin/jobs/${job.job_id}`);
      toast('Job deleted.', 'info');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  if (loading) return <LoadingState message="Loading jobs..." />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#371E3B]">Manage Jobs & Skill Weights</h1>
          <p className="text-sm text-[#716893] mt-0.5">{jobs.length} total job listings in local SQLite.</p>
        </div>
        <button onClick={openCreate} className="btn-primary"><Plus className="h-4 w-4" /> Add Job</button>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#FAF6E9] text-xs uppercase text-[#716893]">
            <tr>
              <th className="px-4 py-3">Role / Company</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Mapped Skills</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#371E3B]/8">
            {jobs.map((j) => (
              <tr key={j.job_id} className="hover:bg-[#F0E3B7]/35">
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#371E3B]">{j.title}</p>
                  <p className="text-xs text-[#716893]">{j.company} · {j.location} ({j.work_mode})</p>
                </td>
                <td className="px-4 py-3 text-xs text-[#534A72]">{j.category}</td>
                <td className="px-4 py-3 text-xs font-semibold text-[#371E3B]">{j.skills?.length || 0} skills</td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => toggleActive(j)}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      j.is_active ? 'bg-[#DDEBE7] text-[#371E3B] border border-[#371E3B]' : 'bg-[#EAE8F2] text-[#716893] border border-[#371E3B]/12'
                    }`}
                  >
                    {j.is_active ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                    {j.is_active ? 'Active' : 'Inactive'}
                  </button>
                </td>
                <td className="px-4 py-3 text-right space-x-1.5">
                  <button onClick={() => openEdit(j)} className="rounded-2xl border border-[#371E3B]/12 p-1.5 text-[#534A72] hover:bg-[#EAE8F2]"><Edit3 className="h-3.5 w-3.5" /></button>
                  <button onClick={() => deleteJob(j)} className="rounded-2xl border border-[#371E3B]/12 p-1.5 text-[#716893] hover:text-[#C62828] hover:bg-[#C62828]/10"><Trash2 className="h-3.5 w-3.5" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editId ? 'Edit Job' : 'Add New Job'} maxWidth="max-w-2xl">
        <form onSubmit={saveJob} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className="label">Title *</label><input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
            <div><label className="label">Company</label><input className="input" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></div>
            <div><label className="label">Category</label><input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
            <div><label className="label">Location</label><input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div>
            <div>
              <label className="label">Work Mode</label>
              <select className="input" value={form.work_mode} onChange={(e) => setForm({ ...form, work_mode: e.target.value })}>
                <option>Remote</option><option>Hybrid</option><option>Onsite</option>
              </select>
            </div>
            <div>
              <label className="label">Employment Type</label>
              <select className="input" value={form.employment_type} onChange={(e) => setForm({ ...form, employment_type: e.target.value })}>
                <option>Full-time</option><option>Internship</option><option>Part-time</option><option>Contract</option>
              </select>
            </div>
            <div><label className="label">Experience Required</label><input className="input" value={form.experience_required} onChange={(e) => setForm({ ...form, experience_required: e.target.value })} /></div>
            <div><label className="label">Min Years Exp (numeric)</label><input className="input" type="number" step="0.5" min="0" value={form.min_years_exp} onChange={(e) => setForm({ ...form, min_years_exp: e.target.value })} /></div>
            <div><label className="label">Education Criteria</label><input className="input" value={form.education_required} onChange={(e) => setForm({ ...form, education_required: e.target.value })} /></div>
            <div><label className="label">Salary Range</label><input className="input" value={form.salary_range} onChange={(e) => setForm({ ...form, salary_range: e.target.value })} /></div>
          </div>
          <div><label className="label">Description</label><textarea className="input min-h-[90px]" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>

          {/* Skill weights mapper */}
          <div className="rounded-2xl border border-[#371E3B]/12 bg-[#FAF6E9] p-4 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wide text-[#534A72]">Mapped Skills & Weights</p>
            <div className="grid sm:grid-cols-12 gap-2">
              <select className="input sm:col-span-5 !py-2 !text-xs" value={pickSkillId} onChange={(e) => setPickSkillId(e.target.value)}>
                <option value="">Select canonical skill...</option>
                {catalogue.map((s) => <option key={s.skill_id} value={s.skill_id}>{s.skill_name} ({s.category})</option>)}
              </select>
              <input className="input sm:col-span-2 !py-2 !text-xs" type="number" step="0.5" min="0.5" max="5" value={pickWeight} onChange={(e) => setPickWeight(e.target.value)} />
              <select className="input sm:col-span-3 !py-2 !text-xs" value={String(pickRequired)} onChange={(e) => setPickRequired(e.target.value === 'true')}>
                <option value="true">Required</option>
                <option value="false">Preferred</option>
              </select>
              <button type="button" onClick={addSkillMapping} className="btn-secondary sm:col-span-2 !py-2 !text-xs">Add</button>
            </div>
            <div className="flex flex-wrap gap-2">
              {form.skills.map((s) => (
                <span key={s.skill_id} className="inline-flex items-center gap-1.5 rounded-2xl border border-[#371E3B] bg-white px-2.5 py-1 text-xs font-medium text-[#371E3B]">
                  {s.skill_name} · w={s.weight} · {s.is_required ? 'Req' : 'Pref'}
                  <button type="button" className="text-rose-500 font-bold" onClick={() => setForm({ ...form, skills: form.skills.filter((x) => x.skill_id !== s.skill_id) })}>×</button>
                </span>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">{editId ? 'Save Changes' : 'Create Job'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
