import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Search } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { LoadingState } from '../../components/UI';

export default function AdminSkillsPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [skills, setSkills] = useState([]);
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Programming');

  const load = () => {
    api.get('/admin/skills').then((res) => setSkills(res.data.skills || [])).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const addSkill = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/skills', { skill_name: name, category });
      toast(`Added "${name}" to canonical catalogue!`, 'success');
      setName('');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const delSkill = async (s) => {
    if (!window.confirm(`Remove "${s.skill_name}" from catalogue?`)) return;
    try {
      await api.delete(`/admin/skills/${s.skill_id}`);
      toast('Skill removed.', 'info');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const filtered = skills.filter((s) =>
    s.skill_name.toLowerCase().includes(q.toLowerCase()) || (s.category || '').toLowerCase().includes(q.toLowerCase())
  );

  if (loading) return <LoadingState message="Loading skills catalogue..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#371E3B]">Skills Library</h1>
        <p className="text-sm text-[#716893] mt-0.5">{skills.length} unique skills used for resume normalization & job mapping.</p>
      </div>

      <form onSubmit={addSkill} className="card p-4 grid sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-5">
          <label className="label">New Skill Name</label>
          <input className="input" required placeholder="e.g. LangChain" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="sm:col-span-4">
          <label className="label">Category</label>
          <input className="input" required placeholder="e.g. AI / ML" value={category} onChange={(e) => setCategory(e.target.value)} />
        </div>
        <button type="submit" className="btn-primary sm:col-span-3"><Plus className="h-4 w-4" /> Add Skill</button>
      </form>

      <div className="relative max-w-sm">
        <Search className="h-4 w-4 text-[#716893] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input className="input pl-10" placeholder="Filter skills or category..." value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#FAF6E9] text-xs uppercase text-[#716893]">
            <tr>
              <th className="px-4 py-3">ID</th>
              <th className="px-4 py-3">Skill Name</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Used In Jobs</th>
              <th className="px-4 py-3">Resumes</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#371E3B]/8">
            {filtered.map((s) => (
              <tr key={s.skill_id} className="hover:bg-[#F0E3B7]/35">
                <td className="px-4 py-2.5 text-xs text-[#716893] font-mono">#{s.skill_id}</td>
                <td className="px-4 py-2.5 font-semibold text-[#371E3B]">{s.skill_name}</td>
                <td className="px-4 py-2.5 text-xs text-[#534A72]">{s.category}</td>
                <td className="px-4 py-2.5 text-xs font-semibold text-[#371E3B]">{s.job_count}</td>
                <td className="px-4 py-2.5 text-xs text-[#534A72]">{s.resume_count}</td>
                <td className="px-4 py-2.5 text-right">
                  <button onClick={() => delSkill(s)} className="rounded-2xl border border-[#371E3B]/12 p-1.5 text-[#716893] hover:text-[#C62828] hover:bg-[#C62828]/10"><Trash2 className="h-3.5 w-3.5" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
