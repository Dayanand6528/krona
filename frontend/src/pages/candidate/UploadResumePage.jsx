import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { UploadCloud, FileText, CheckCircle2, Trash2, AlertCircle, ArrowRight, Download } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { EditorialTag } from '../../components/KronaBrand';
import { ShardMeter } from '../../components/UI';

export default function UploadResumePage() {
  const { toast } = useToast();
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const inputRef = useRef(null);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [resumes, setResumes] = useState([]);

  const loadResumes = () => {
    api.get('/resumes').then((r) => setResumes(r.data.resumes || [])).catch(() => {});
  };

  useEffect(() => { loadResumes(); }, []);

  const validateFile = (file) => {
    const allowedExt = ['.pdf', '.docx', '.txt'];
    const name = (file.name || '').toLowerCase();
    if (!allowedExt.some((e) => name.endsWith(e))) return 'Please pick a PDF, DOCX, or TXT resume file.';
    if (file.size === 0) return 'This file looks empty. Please choose another file.';
    if (file.size > 10 * 1024 * 1024) return 'Please choose a file smaller than 10 MB.';
    return '';
  };

  const handleFilePick = (file) => {
    if (!file) return;
    const err = validateFile(file);
    if (err) { setErrorMsg(err); setSelectedFile(null); return; }
    setErrorMsg('');
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setUploading(true);
    setErrorMsg('');
    setProgress(16);
    setStage('Checking your file safely...');

    const formData = new FormData();
    formData.append('resume', selectedFile);

    try {
      const t1 = setTimeout(() => { setProgress(48); setStage('Reading text and sections...'); }, 400);
      const t2 = setTimeout(() => { setProgress(76); setStage('Calculating your ATS score and editing tips...'); }, 1100);
      const { data } = await api.post('/resumes/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      clearTimeout(t1);
      clearTimeout(t2);
      setProgress(100);
      setStage('All done! Opening your report...');
      toast(`Resume scored ${data.resume.ats_readiness_score}/100 with ${data.recommendations_count} role benchmarks ready.`, 'success');
      setSelectedFile(null);
      loadResumes();
      await refreshUser();
      setTimeout(() => navigate(`/analysis?resume_id=${data.resume.resume_id}`), 750);
    } catch (err) {
      setErrorMsg(err.message);
      setProgress(0);
      setStage('');
      toast(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id, fileName) => {
    if (!window.confirm(`Remove "${fileName}" and its matched job scores?`)) return;
    try {
      await api.delete(`/resumes/${id}`);
      toast('Resume removed.', 'info');
      loadResumes();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const handleDownload = async (id, fileName) => {
    try {
      const endpoint = api.isBrowserMode ? `/resumes/${id}/report-pdf` : `/resumes/${id}/download`;
      const res = await api.get(endpoint, { responseType: 'blob' });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = api.isBrowserMode ? fileName.replace(/\.[^.]+$/, '') + '_Report.pdf' : fileName;
      a.click();
      window.URL.revokeObjectURL(url);
      toast('Download started!', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <EditorialTag label="Resume Upload" />
        <h1 className="mt-2 font-display text-3xl font-bold text-[#371E3B]">Upload your resume</h1>
        <p className="text-sm text-[#534A72] mt-1">
          Upload your PDF or DOCX resume to extract skills, evaluate your ATS score, and download an enhanced single-page PDF.
        </p>
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#E3EFEC] px-3 py-1 text-[11px] font-medium text-[#371E3B]">
          Privacy policy: Uploaded resumes are automatically deleted from storage 7 days after upload.
        </p>
      </div>

      {/* Smooth Drag & Drop Card */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => { e.preventDefault(); setDragActive(false); handleFilePick(e.dataTransfer.files?.[0]); }}
        className={`rounded-3xl p-10 text-center border-2 border-dashed transition-all duration-200 ${
          dragActive ? 'bg-[#E3EFEC] border-[#6D9DB1] scale-[1.01]' : 'bg-[#FFFCF4] border-[#371E3B]/20 shadow-soft'
        }`}
      >
        <input ref={inputRef} type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={(e) => handleFilePick(e.target.files?.[0])} />
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F0E3B7] text-[#371E3B] mb-4 shadow-soft">
          <UploadCloud className="h-8 w-8" />
        </div>
        <h2 className="font-display text-xl font-bold text-[#371E3B]">Drag & drop your file here</h2>
        <p className="text-sm text-[#716893] mt-1">Works with PDF, DOCX, or TXT files up to 10 MB</p>
        <button type="button" onClick={() => inputRef.current?.click()} className="btn-secondary mt-5">
          Browse Files
        </button>

        {selectedFile && (
          <div className="mt-6 mx-auto max-w-md rounded-2xl bg-[#F5EED6] p-4 flex items-center justify-between gap-3 text-left shadow-soft">
            <div className="flex items-center gap-3 min-w-0">
              <div className="rounded-xl bg-[#FFFCF4] p-2">
                <FileText className="h-5 w-5 text-[#371E3B]" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#371E3B] truncate">{selectedFile.name}</p>
                <p className="text-xs text-[#716893]">{(selectedFile.size / 1024).toFixed(1)} KB</p>
              </div>
            </div>
            <button onClick={handleUpload} disabled={uploading} className="btn-primary !py-2 !px-4 !text-xs shrink-0">
              {uploading ? 'Checking...' : 'Check My Resume'}
            </button>
          </div>
        )}

        {uploading && (
          <div className="mt-6 mx-auto max-w-md text-left space-y-2">
            <div className="flex justify-between text-xs font-medium text-[#371E3B]">
              <span>{stage}</span>
              <span>{progress}%</span>
            </div>
            <ShardMeter percentage={progress} tone="cerulean" height="h-2.5" />
          </div>
        )}

        {errorMsg && (
          <div className="mt-5 mx-auto max-w-md flex items-center gap-2 rounded-2xl bg-[#C62828]/10 px-4 py-3 text-xs font-medium text-[#8C1D1D] text-left">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Friendly 4-step strip */}
      <div className="grid sm:grid-cols-4 gap-3">
        {[
          { num: '1', step: 'Verify file', desc: 'Safe format check', bg: '#F5EED6' },
          { num: '2', step: 'Read text', desc: 'Finds key sections', bg: '#E3EFEC' },
          { num: '3', step: 'Score resume', desc: 'Clear 0–100 rating', bg: '#E1EEF3' },
          { num: '4', step: 'Match jobs', desc: 'Ranked by skill fit', bg: '#EAE8F2' },
        ].map((p) => (
          <div key={p.num} className="rounded-2xl p-4 flex items-center gap-3 shadow-soft" style={{ backgroundColor: p.bg }}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FFFCF4] text-xs font-bold text-[#371E3B]">{p.num}</span>
            <div>
              <p className="text-xs font-bold text-[#371E3B]">{p.step}</p>
              <p className="text-[11px] text-[#534A72]">{p.desc}</p>
            </div>
          </div>
        ))}
      </div>

      {/* History */}
      <div className="card p-6">
        <h2 className="font-display text-base font-bold text-[#371E3B] mb-4">Your Uploaded Resumes ({resumes.length})</h2>
        {resumes.length === 0 ? (
          <p className="text-sm text-[#716893]">You haven’t uploaded any resumes yet.</p>
        ) : (
          <div className="divide-y divide-[#371E3B]/8">
            {resumes.map((r) => (
              <div key={r.resume_id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="rounded-xl bg-[#F0E3B7] p-2.5 text-[#371E3B]">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-[#371E3B] truncate">{r.file_name}</p>
                      {r.is_primary && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#E3EFEC] px-2.5 py-0.5 text-[10px] font-semibold text-[#371E3B]">
                          <CheckCircle2 className="h-3 w-3 text-[#4B7B8F]" /> Active
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#716893] mt-0.5">
                      Uploaded {new Date(r.uploaded_at).toLocaleString()} · {r.skill_count} skills · Score: <strong className="text-[#371E3B]">{r.ats_readiness_score}/100</strong>
                      {typeof r.days_remaining === 'number' && (
                        <> · <span className="text-[#4B7B8F] font-medium">Auto-deletes in {r.days_remaining}d</span></>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link to={`/analysis?resume_id=${r.resume_id}`} className="btn-secondary !py-1.5 !px-3 !text-xs">
                    View Score <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <button onClick={() => handleDownload(r.resume_id, r.file_name)} className="rounded-xl border border-[#371E3B]/15 bg-[#FFFCF4] p-2 text-[#534A72] hover:bg-[#F0E3B7]" title="Download copy">
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => handleDelete(r.resume_id, r.file_name)} className="rounded-xl border border-[#371E3B]/15 bg-[#FFFCF4] p-2 text-[#C62828] hover:bg-[#C62828]/10" title="Remove">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
