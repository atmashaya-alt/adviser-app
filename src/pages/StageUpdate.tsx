import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

const STAGES = [
  { key: 'PROFILE_CREATED',           label: 'Profile Created',            col: 'profile_created_at' },
  { key: 'INFO_GATHERING',            label: 'Information Gathering',      col: 'info_gathering_complete_at' },
  { key: 'FNA_IN_PROGRESS',           label: 'Financial Needs Analysis',   col: 'fna_started_at' },
  { key: 'FNA_COMPLETE',              label: 'FNA Complete',               col: 'fna_complete_at' },
  { key: 'QUOTES_REQUESTED',          label: 'Quotes Requested',           col: 'quotes_requested_at' },
  { key: 'QUOTES_RECEIVED',           label: 'Quotes Received',            col: 'quotes_received_at' },
  { key: 'RECOMMENDATION_PRESENTED',  label: 'Recommendation Presented',   col: 'recommendation_presented_at' },
  { key: 'SOLUTION_SELECTED',         label: 'Solution Selected',          col: 'solution_selected_at' },
  { key: 'DOCUMENTS_SUBMITTED',       label: 'Documents Submitted',        col: 'documents_submitted_at' },
  { key: 'MEDICALS_REQUESTED',        label: 'Medical Assessment Requested', col: 'medicals_requested_at' },
  { key: 'MEDICALS_COMPLETE',         label: 'Medicals Complete',          col: 'medicals_complete_at' },
  { key: 'CASE_SUBMITTED',            label: 'Case Submitted',             col: 'case_submitted_at' },
  { key: 'UNDERWRITING',              label: 'Underwriting in Progress',   col: 'underwriting_started_at' },
  { key: 'UNDERWRITING_DECISION',     label: 'Underwriting Decision',      col: 'underwriting_decision_at' },
  { key: 'POLICY_ISSUED',             label: 'Policy Issued',              col: 'policy_issued_at' },
  { key: 'FIRST_PREMIUM',             label: 'First Premium Collected',    col: 'first_premium_at' },
  { key: 'POLICY_ACTIVE',             label: 'Policy Active',              col: 'policy_active_at' },
];

type YesSignal = {
  key: 'proceed_to_quotes' | 'solution_selected' | 'quotes_confirmed';
  atCol: 'proceed_to_quotes_at' | 'solution_selected_at' | 'quotes_confirmed_at';
  byCol: 'proceed_to_quotes_by' | 'solution_selected_by' | 'quotes_confirmed_by';
  targetStage: string; // current_stage required before this can be logged
  nextStage?: string;  // current_stage to move to once logged
  label: string;
  hint: string;
};

const YES_SIGNALS: YesSignal[] = [
  {
    key: 'proceed_to_quotes', atCol: 'proceed_to_quotes_at', byCol: 'proceed_to_quotes_by',
    targetStage: 'FNA_COMPLETE', nextStage: 'QUOTES_REQUESTED',
    label: 'Proceed to quotes', hint: 'Client agreed to get quotes requested (after FNA + disclosures)',
  },
  {
    key: 'quotes_confirmed', atCol: 'quotes_confirmed_at', byCol: 'quotes_confirmed_by',
    targetStage: 'QUOTES_RECEIVED',
    label: 'Quotes reviewed', hint: 'Client confirmed they’ve reviewed the quotes received',
  },
  {
    key: 'solution_selected', atCol: 'solution_selected_at', byCol: 'solution_selected_by',
    targetStage: 'RECOMMENDATION_PRESENTED', nextStage: 'SOLUTION_SELECTED',
    label: 'Proceed with plan', hint: 'Client agreed to proceed with the recommended solution — disclosures should follow within 24h',
  },
];

export default function StageUpdate() {
  const { saId } = useParams<{ saId: string }>();
  const navigate = useNavigate();
  const [currentStage, setCurrentStage] = useState<string | null>(null);
  const [selectedStage, setSelectedStage] = useState<string>('');
  const [policyNumber, setPolicyNumber]   = useState('');
  const [uwNotes, setUwNotes]             = useState('');
  const [noSaleReason, setNoSaleReason]   = useState('');
  const [signals, setSignals]   = useState<Record<string, { at: string | null; by: string | null }>>({});
  const [signalling, setSignalling] = useState<string | null>(null);
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState('');

  async function load() {
    if (!saId) return;
    const { data } = await supabase
      .from('client_case_status')
      .select('current_stage,policy_number,underwriting_notes,no_sale_reason,proceed_to_quotes_at,proceed_to_quotes_by,solution_selected_at,solution_selected_by,quotes_confirmed_at,quotes_confirmed_by')
      .eq('sa_id_number', saId)
      .single();
    if (data) {
      setCurrentStage(data.current_stage);
      setSelectedStage(data.current_stage === 'NO_SALE' ? 'PROFILE_CREATED' : data.current_stage);
      setPolicyNumber(data.policy_number || '');
      setUwNotes(data.underwriting_notes || '');
      setNoSaleReason(data.no_sale_reason || '');
      setSignals({
        proceed_to_quotes: { at: data.proceed_to_quotes_at, by: data.proceed_to_quotes_by },
        solution_selected: { at: data.solution_selected_at, by: data.solution_selected_by },
        quotes_confirmed:  { at: data.quotes_confirmed_at,  by: data.quotes_confirmed_by },
      });
    } else {
      setSelectedStage('PROFILE_CREATED');
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saId]);

  async function logSignal(signal: YesSignal) {
    if (!saId) return;
    setSignalling(signal.key); setError('');
    const now = new Date().toISOString();
    const payload: Record<string, string> = {
      [signal.atCol]: now, [signal.byCol]: 'ADVISER',
    };
    if (signal.nextStage) {
      payload.current_stage = signal.nextStage;
      const nextCol = STAGES.find(s => s.key === signal.nextStage)?.col;
      if (nextCol) payload[nextCol] = now;
    }
    const { error: err } = await supabase
      .from('client_case_status')
      .update(payload)
      .eq('sa_id_number', saId);
    if (err) setError(err.message);
    else await load();
    setSignalling(null);
  }

  async function save() {
    if (!selectedStage || !saId) return;
    setSaving(true); setError('');

    const now = new Date().toISOString();
    const stageIdx = STAGES.findIndex(s => s.key === selectedStage);

    // Build timestamp fields — set all stages up to and including selected
    const timestamps: Record<string, string> = {};
    STAGES.slice(0, stageIdx + 1).forEach(s => {
      timestamps[s.col] = now;
    });

    const payload = {
      sa_id_number: saId,
      current_stage: selectedStage,
      policy_number: policyNumber || null,
      underwriting_notes: uwNotes || null,
      ...timestamps,
      updated_at: now,
    };

    const { error: err } = await supabase
      .from('client_case_status')
      .upsert(payload, { onConflict: 'sa_id_number' });

    if (err) {
      setError(err.message);
    } else {
      // WhatsApp notification when quotes arrive (fire-and-forget)
      if (selectedStage === 'QUOTES_RECEIVED') {
        supabase.auth.getSession().then(({ data: { session } }) => {
          if (!session) return;
          fetch(
            `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/wa-stage-notify`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
              body: JSON.stringify({ type: 'quotes_received', client_sa_id: saId }),
            },
          ).catch(() => {});
        });
      }
      navigate(`/clients/${saId}`);
    }
    setSaving(false);
  }

  async function saveNoSale() {
    if (!saId) return;
    setSaving(true); setError('');
    const now = new Date().toISOString();
    const { error: err } = await supabase
      .from('client_case_status')
      .upsert({
        sa_id_number: saId,
        current_stage: 'NO_SALE',
        no_sale_at: now,
        no_sale_reason: noSaleReason || null,
        updated_at: now,
      }, { onConflict: 'sa_id_number' });
    if (err) setError(err.message);
    else navigate(`/clients/${saId}`);
    setSaving(false);
  }

  if (loading) return (
    <div className="px-4 pt-6 max-w-lg mx-auto">
      <div className="h-96 card animate-pulse" />
    </div>
  );

  const currentIdx  = STAGES.findIndex(s => s.key === currentStage);
  const selectedIdx = STAGES.findIndex(s => s.key === selectedStage);

  return (
    <div className="px-4 pt-4 pb-4 max-w-lg mx-auto">
      <div className="flex items-center gap-3 mb-5">
        <button onClick={() => navigate(`/clients/${saId}`)} className="text-[#4A6B5E] hover:text-white text-sm">←</button>
        <div>
          <h1 className="text-white font-bold text-lg">Update Stage</h1>
          <p className="text-[#4A6B5E] text-xs">{saId}</p>
        </div>
      </div>

      {/* Client "yes" confirmations — either the client self-serves in Covey,
          or the adviser logs it here after a call. Whichever happens first. */}
      <div className="card p-4 mb-4">
        <div className="label mb-1">Client Confirmations</div>
        <p className="text-[#4A6B5E] text-xs mb-3">Log a "yes" the client gave you by phone. If they confirm in Covey themselves, this fills in automatically.</p>
        <div className="space-y-2">
          {YES_SIGNALS.map(signal => {
            const state = signals[signal.key];
            const done = Boolean(state?.at);
            const eligible = currentStage === signal.targetStage || done;
            return (
              <div key={signal.key} className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border ${
                done ? 'border-[#059669]/40 bg-[#059669]/10' : 'border-[#2D4A3E]'
              } ${!eligible ? 'opacity-40' : ''}`}>
                <div>
                  <div className={`text-sm font-medium ${done ? 'text-[#34D399]' : 'text-white'}`}>{signal.label}</div>
                  <div className="text-[#4A6B5E] text-[11px] mt-0.5">
                    {done
                      ? `Confirmed by ${state!.by === 'CLIENT' ? 'client in Covey' : 'you'} — ${new Date(state!.at!).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                      : signal.hint}
                  </div>
                </div>
                {!done && (
                  <button
                    onClick={() => logSignal(signal)}
                    disabled={!eligible || signalling === signal.key}
                    className="flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg border border-[#059669]/50 text-[#34D399] hover:bg-[#059669]/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  >
                    {signalling === signal.key ? '…' : 'Log yes'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Stage selector */}
      <div className="card p-4 mb-4">
        <div className="label mb-3">Select New Stage</div>
        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
          {STAGES.map((s, i) => {
            const isPast     = i < currentIdx;
            const isCurrent  = s.key === currentStage;
            const isSelected = s.key === selectedStage;
            return (
              <button key={s.key} onClick={() => setSelectedStage(s.key)}
                className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors flex items-center gap-3 ${
                  isSelected
                    ? 'bg-[#059669]/20 border-[#059669] text-white'
                    : 'border-[#2D4A3E] text-[#4A6B5E] hover:border-[#4A6B5E] hover:text-white'
                }`}>
                <div className={`w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center text-[10px] font-bold border ${
                  isSelected ? 'bg-[#059669] border-[#059669] text-white' :
                  isPast || isCurrent ? 'border-[#059669] text-[#059669]' : 'border-[#2D4A3E]'
                }`}>
                  {isPast || isCurrent ? '✓' : i + 1}
                </div>
                <span className="text-sm">{s.label}</span>
                {isCurrent && !isSelected && (
                  <span className="ml-auto badge-blue">Current</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Extra fields */}
      {selectedIdx >= STAGES.findIndex(s => s.key === 'POLICY_ISSUED') && (
        <div className="card p-4 mb-4 space-y-3">
          <div className="label">Policy Details</div>
          <input placeholder="Policy number" value={policyNumber}
            onChange={e => setPolicyNumber(e.target.value)} className="input" />
        </div>
      )}

      {(selectedStage === 'UNDERWRITING' || selectedStage === 'UNDERWRITING_DECISION') && (
        <div className="card p-4 mb-4">
          <div className="label mb-2">Underwriting Notes</div>
          <textarea placeholder="Outstanding requirements, decisions, loadings…"
            value={uwNotes} onChange={e => setUwNotes(e.target.value)}
            rows={3} className="input resize-none" />
        </div>
      )}

      {selectedStage !== currentStage && (
        <div className="bg-amber-900/30 border border-amber-700/40 rounded-xl p-3 mb-4 text-amber-300 text-xs">
          Moving from <strong>{currentStage ? STAGES.find(s=>s.key===currentStage)?.label : 'None'}</strong> → <strong>{STAGES.find(s=>s.key===selectedStage)?.label}</strong>.
          All intermediate stages will be timestamped now.
        </div>
      )}

      {error && <p className="text-red-400 text-xs mb-3">{error}</p>}

      <button onClick={save} disabled={saving || selectedStage === currentStage || currentStage === 'NO_SALE'} className="btn-primary">
        {saving ? 'Saving…' : 'Save Stage Update'}
      </button>

      {/* No Sale outcome — terminal, separate from the pipeline progression */}
      <div className="mt-6">
        <div className="flex items-center gap-3 mb-3">
          <div className="flex-1 h-px bg-[#2D4A3E]" />
          <span className="text-[#4A6B5E] text-xs uppercase tracking-widest">or</span>
          <div className="flex-1 h-px bg-[#2D4A3E]" />
        </div>

        <div className={`card p-4 border ${currentStage === 'NO_SALE' ? 'border-red-700/60 bg-red-900/10' : 'border-[#2D4A3E]'}`}>
          <div className="flex items-center justify-between mb-3">
            <div className="label text-red-400">No Sale</div>
            {currentStage === 'NO_SALE' && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-red-900/40 text-red-400 border border-red-700/50">Recorded</span>
            )}
          </div>
          <p className="text-[#4A6B5E] text-xs mb-3">
            Record that this client did not proceed. This closes the pipeline stage — it does not affect compliance documents or case history.
          </p>
          <textarea
            placeholder="Reason (optional) — e.g. premium too high, chose competitor, not ready…"
            value={noSaleReason}
            onChange={e => setNoSaleReason(e.target.value)}
            rows={2}
            className="input resize-none mb-3 text-xs"
          />
          <button
            onClick={saveNoSale}
            disabled={saving || currentStage === 'NO_SALE'}
            className="w-full py-2.5 rounded-xl text-sm font-semibold border border-red-700/60 text-red-400 hover:bg-red-900/20 disabled:opacity-40 transition-colors"
          >
            {saving ? 'Saving…' : currentStage === 'NO_SALE' ? 'No Sale Recorded' : 'Record No Sale'}
          </button>
        </div>
      </div>
    </div>
  );
}
