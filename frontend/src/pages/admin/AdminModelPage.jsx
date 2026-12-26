import React, { useEffect, useState } from 'react';
import { Cpu, RefreshCw, CheckCircle2, Database } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { LoadingState } from '../../components/UI';

export default function AdminModelPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const [info, setInfo] = useState(null);

  const load = () => {
    api.get('/admin/dashboard')
      .then((res) => setInfo(res.data.model_info))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const retrain = async () => {
    setRetraining(true);
    try {
      const { data } = await api.post('/admin/model/retrain');
      setInfo({ trained: true, metrics: data.metrics });
      toast('Models retrained cleanly on your local SQLite dataset!', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setRetraining(false);
    }
  };

  if (loading) return <LoadingState message="Loading ML model metrics..." />;
  const m = info?.metrics;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#371E3B]">Scoring Model</h1>
          <p className="text-sm text-[#716893] mt-0.5">Train and inspect your on-device Scikit-learn models built from `data/resume_jobs.db`.</p>
        </div>
        <button onClick={retrain} disabled={retraining} className="btn-primary">
          <RefreshCw className={`h-4 w-4 ${retraining ? 'animate-spin' : ''}`} />
          {retraining ? 'Retraining...' : 'Retrain Models Now'}
        </button>
      </div>

      {!m ? (
        <div className="card p-8 text-center text-sm text-[#534A72]">Models have not been trained yet. Click <strong>Retrain Models Now</strong>.</div>
      ) : (
        <>
          <div className="card p-5 flex items-center gap-3 bg-[#DDEBE7] border-[#371E3B] text-xs text-[#371E3B]">
            <CheckCircle2 className="h-5 w-5 text-[#4B7B8F] shrink-0" />
            <div>
              <strong>Trained locally on {new Date(m.trained_at).toLocaleString()}</strong> ·{' '}
              {m.training_samples} stratified multi-domain samples across {m.active_jobs_count} active jobs and {m.skills_count} canonical skills.
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-5">
            <div className="card p-5 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#371E3B]">ATS Readiness Ensemble</p>
              <p className="text-sm font-bold text-[#371E3B]">{m.ats_regressor.algorithm}</p>
              <div className="pt-2 space-y-1.5 text-xs text-[#534A72]">
                <div className="flex justify-between"><span>Holdout R²</span><strong className="text-[#4B7B8F]">{m.ats_regressor.r2_holdout}</strong></div>
                <div className="flex justify-between"><span>5-Fold CV R²</span><strong>{m.ats_regressor.r2_cv5}</strong></div>
                <div className="flex justify-between"><span>Holdout MAE</span><strong>{m.ats_regressor.mae_points} pts</strong></div>
                <div className="flex justify-between"><span>Holdout RMSE</span><strong>{m.ats_regressor.rmse_points} pts</strong></div>
                <div className="flex justify-between"><span>Features</span><strong>{m.feature_count}</strong></div>
              </div>
            </div>

            <div className="card p-5 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#4B7B8F]">Job Domain Classifier</p>
              <p className="text-sm font-bold text-[#371E3B]">{m.domain_classifier.algorithm}</p>
              <div className="pt-2 space-y-1.5 text-xs text-[#534A72]">
                <div className="flex justify-between"><span>Holdout Accuracy</span><strong className="text-[#4B7B8F]">{(m.domain_classifier.accuracy_holdout * 100).toFixed(1)}%</strong></div>
                <div className="flex justify-between"><span>Holdout Macro F1</span><strong>{(m.domain_classifier.macro_f1_holdout * 100).toFixed(1)}%</strong></div>
                <div className="flex justify-between"><span>Domain Classes</span><strong>{m.domain_classes?.length}</strong></div>
              </div>
            </div>

            <div className="card p-5 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#E5941C]">Semantic Matcher</p>
              <p className="text-sm font-bold text-[#371E3B]">{m.similarity_vectorizer.algorithm}</p>
              <div className="pt-2 space-y-1.5 text-xs text-[#534A72]">
                <div className="flex justify-between"><span>Vocabulary Size</span><strong>{m.similarity_vectorizer.vocabulary_size}</strong></div>
                <div className="flex justify-between"><span>Stored Locally</span><strong className="text-[#4B7B8F]">ml-service/models/</strong></div>
              </div>
            </div>
          </div>

          <div className="card p-6 space-y-3">
            <h2 className="text-sm font-bold text-[#371E3B] flex items-center gap-2"><Database className="h-4 w-4 text-[#371E3B]" /> Trained Job Domains ({m.domain_classes?.length})</h2>
            <div className="flex flex-wrap gap-2">
              {(m.domain_classes || []).map((c) => (
                <span key={c} className="rounded-2xl bg-[#EAE8F2] px-2.5 py-1 text-xs font-medium text-[#371E3B]">{c}</span>
              ))}
            </div>
            <p className="text-xs text-[#716893] pt-2 border-t border-[#371E3B]/8 flex items-start gap-2">
              <Cpu className="h-4 w-4 text-[#716893] shrink-0 mt-0.5" />
              <span>{m.corpus_note}</span>
            </p>
          </div>
        </>
      )}
    </div>
  );
}
