import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

// ─── Constants ───────────────────────────────────────────────────────────────

const PILLARS = [
  { key: 'life_cover',         label: 'Life Cover',          icon: '🛡' },
  { key: 'dread_disease',      label: 'Dread Disease',        icon: '💊' },
  { key: 'capital_disability', label: 'Capital Disability',   icon: '♿' },
  { key: 'income_protection',  label: 'Income Protection',    icon: '⏱' },
  { key: 'funeral',            label: 'Funeral Cover',        icon: '⚰️' },
  { key: 'education',          label: 'Education',            icon: '🎓' },
  { key: 'retirement',         label: 'Retirement',           icon: '🏦' },
  { key: 'emergency_fund',     label: 'Emergency Fund',       icon: '💰' },
];

// Critical dimensions per pillar — ALWAYS = must be acknowledged by client
const DIMS: Record<string, { key: string; label: string; type: 'ALWAYS' | 'IF_DIFFERENT' | 'STANDARD'; placeholder: string }[]> = {
  life_cover: [
    { key: 'benefit',         label: 'Benefit Amount',       type: 'ALWAYS',       placeholder: 'e.g. R 2 800 000' },
    { key: 'premium',         label: 'Monthly Premium',      type: 'ALWAYS',       placeholder: 'e.g. R 1 240 pm' },
    { key: 'waiting_period',  label: 'Waiting Period',       type: 'ALWAYS',       placeholder: 'e.g. None (accidental); 6 months (natural)' },
    { key: 'claims_criteria', label: 'Claims Criteria',      type: 'ALWAYS',       placeholder: 'e.g. Death or terminal illness (<12 months)' },
    { key: 'exclusions',      label: 'Key Exclusions',       type: 'ALWAYS',       placeholder: 'e.g. Suicide within 24 months; pre-existing' },
    { key: 'loading',         label: 'Premium Loading',      type: 'IF_DIFFERENT', placeholder: 'e.g. +15% smoker loading; None' },
    { key: 'escalation',      label: 'Premium Escalation',   type: 'STANDARD',     placeholder: 'e.g. CPI-linked annually' },
  ],
  dread_disease: [
    { key: 'benefit',         label: 'Benefit Amount',       type: 'ALWAYS',       placeholder: 'e.g. R 1 500 000' },
    { key: 'premium',         label: 'Monthly Premium',      type: 'ALWAYS',       placeholder: 'e.g. R 890 pm' },
    { key: 'waiting_period',  label: 'Waiting Period',       type: 'ALWAYS',       placeholder: 'e.g. 90 days from diagnosis' },
    { key: 'severity_scale',  label: 'Severity Scale / Staging', type: 'ALWAYS',  placeholder: 'e.g. 25% / 50% / 100% staged payout' },
    { key: 'claims_criteria', label: 'Claims Criteria',      type: 'ALWAYS',       placeholder: 'e.g. Confirmed diagnosis by specialist' },
    { key: 'exclusions',      label: 'Key Exclusions',       type: 'ALWAYS',       placeholder: 'e.g. Pre-existing conditions; HIV-related' },
    { key: 'loading',         label: 'Premium Loading',      type: 'IF_DIFFERENT', placeholder: 'e.g. +20% family history loading; None' },
  ],
  capital_disability: [
    { key: 'benefit',         label: 'Benefit Amount',       type: 'ALWAYS',       placeholder: 'e.g. R 3 500 000' },
    { key: 'premium',         label: 'Monthly Premium',      type: 'ALWAYS',       placeholder: 'e.g. R 760 pm' },
    { key: 'waiting_period',  label: 'Waiting Period',       type: 'ALWAYS',       placeholder: 'e.g. 3 months continuous disability' },
    { key: 'impairment_scale',label: 'Functional Impairment Scale', type: 'ALWAYS', placeholder: 'e.g. Own occupation; any occupation >25%' },
    { key: 'claims_criteria', label: 'Claims Criteria',      type: 'ALWAYS',       placeholder: 'e.g. Permanent total inability to perform occupation' },
    { key: 'exclusions',      label: 'Key Exclusions',       type: 'ALWAYS',       placeholder: 'e.g. Self-inflicted; pre-existing; war' },
    { key: 'loading',         label: 'Premium Loading',      type: 'IF_DIFFERENT', placeholder: 'e.g. +10% occupation loading; None' },
  ],
  income_protection: [
    { key: 'benefit',         label: 'Monthly Benefit',      type: 'ALWAYS',       placeholder: 'e.g. R 28 500 pm' },
    { key: 'premium',         label: 'Monthly Premium',      type: 'ALWAYS',       placeholder: 'e.g. R 1 640 pm' },
    { key: 'waiting_period',  label: 'Waiting / Deferral Period', type: 'ALWAYS',  placeholder: 'e.g. 3 months (TIP); 6 months (PIP)' },
    { key: 'occupation_def',  label: 'Occupational Definition', type: 'ALWAYS',    placeholder: 'e.g. Own occupation (first 24m); any suited' },
    { key: 'claims_criteria', label: 'Claims Criteria',      type: 'ALWAYS',       placeholder: 'e.g. Inability to perform own occupation duties' },
    { key: 'benefit_period',  label: 'Benefit Period',       type: 'ALWAYS',       placeholder: 'e.g. To age 65; 24 months (TIP)' },
    { key: 'two_policy_rule', label: 'Two-Policy Rule / Benefit Offset', type: 'ALWAYS', placeholder: 'e.g. 75% of gross income max; employer IP offset' },
    { key: 'exclusions',      label: 'Key Exclusions',       type: 'ALWAYS',       placeholder: 'e.g. Pre-existing; stress/burnout <24m; substance' },
    { key: 'loading',         label: 'Premium Loading',      type: 'IF_DIFFERENT', placeholder: 'e.g. +25% back loading; None' },
  ],
  funeral: [
    { key: 'benefit',         label: 'Main Member Benefit',  type: 'ALWAYS',       placeholder: 'e.g. R 50 000' },
    { key: 'premium',         label: 'Monthly Premium',      type: 'ALWAYS',       placeholder: 'e.g. R 385 pm (family)' },
    { key: 'waiting_period',  label: 'Waiting Period',       type: 'ALWAYS',       placeholder: 'e.g. 6 months (natural death); None (accidental)' },
    { key: 'exclusions',      label: 'Key Exclusions',       type: 'ALWAYS',       placeholder: 'e.g. Suicide within 12 months; stillbirth' },
    { key: 'loading',         label: 'Premium Loading',      type: 'IF_DIFFERENT', placeholder: 'e.g. Age loading; None' },
  ],
  education: [
    { key: 'target',          label: 'Education Target',     type: 'ALWAYS',       placeholder: 'e.g. R 1 200 000 in current money terms' },
    { key: 'premium',         label: 'Monthly Contribution', type: 'ALWAYS',       placeholder: 'e.g. R 2 400 pm' },
    { key: 'claims_criteria', label: 'Payout Conditions',    type: 'ALWAYS',       placeholder: 'e.g. At age 18; on proof of enrolment' },
    { key: 'exclusions',      label: 'Key Restrictions',     type: 'ALWAYS',       placeholder: 'e.g. Early withdrawal penalties; tax treatment' },
  ],
  retirement: [
    { key: 'target',          label: 'Retirement Target',    type: 'ALWAYS',       placeholder: 'e.g. R 8.4M at retirement' },
    { key: 'premium',         label: 'Monthly Contribution', type: 'ALWAYS',       placeholder: 'e.g. R 5 500 pm' },
    { key: 'fund_type',       label: 'Fund / Wrapper Type',  type: 'ALWAYS',       placeholder: 'e.g. Retirement Annuity (RA); Living Annuity' },
    { key: 'exclusions',      label: 'Access Restrictions',  type: 'ALWAYS',       placeholder: 'e.g. No access before age 55; preservation rules' },
  ],
  emergency_fund: [
    { key: 'target',          label: 'Emergency Fund Target',type: 'ALWAYS',       placeholder: 'e.g. R 84 000 (3 months expenses)' },
    { key: 'premium',         label: 'Monthly Contribution', type: 'ALWAYS',       placeholder: 'e.g. R 2 000 pm until target reached' },
    { key: 'fund_type',       label: 'Vehicle',              type: 'ALWAYS',       placeholder: 'e.g. Money Market account; 32-day notice' },
  ],
};

interface PolicyOption {
  label: string;
  provider: string;
  product: string;
  premium: string;
  cover: string;
  dims: Record<string, string>;
}

interface PillarComparison {
  id?: string;
  pillar: string;
  recommendedTarget: { amount?: string; label?: string };
  options: PolicyOption[];
  chosenLabel: string;
  locked: boolean;
  lockedAt?: string;
  saving?: boolean;
  saved?: boolean;
}

interface FnaRecord {
  id: string;
  client_name: string;
  client_sa_id: string;
  status: string;
  lc_adviser_recommendation: number | null;
  dd_adviser_recommendation: number | null;
  cd_adviser_recommendation: number | null;
  tip_adviser_recommendation: number | null;
  pip_adviser_recommendation: number | null;
  funeral_total_recommended: number | null;
  ret_target_capital: number | null;
  ef_existing_liquid_savings: number | null;
  ef_monthly_essential_expenses: number | null;
  ef_months_target: number | null;
}

function fmtR(n: number | null | undefined) {
  if (!n) return null;
  return 'R ' + Math.round(n).toLocaleString('en-ZA');
}

function emptyOption(label: string): PolicyOption {
  return { label, provider: '', product: '', premium: '', cover: '', dims: {} };
}

export default function PostQuote() {
  const { saId, fnaId } = useParams<{ saId: string; fnaId: string }>();
  const navigate = useNavigate();

  const [fna,         setFna]         = useState<FnaRecord | null>(null);
  const [comparisons, setComparisons] = useState<Record<string, PillarComparison>>({});
  const [loading,     setLoading]     = useState(true);
  const [sendingAll,  setSendingAll]  = useState(false);
  const [allSent,     setAllSent]     = useState(false);
  const [sendingSnapshot, setSendingSnapshot] = useState(false);
  const [snapshotResult,  setSnapshotResult]  = useState<{ todayScore: number; projectedScore: number } | null>(null);
  const [snapshotError,   setSnapshotError]   = useState('');
  const [expandedPillar, setExpandedPillar] = useState<string | null>(null);

  useEffect(() => {
    if (!fnaId) return;
    async function load() {
      const [fnaRes, cmpRes] = await Promise.all([
        supabase.from('fna_records').select(
          'id,client_name,client_sa_id,status,lc_adviser_recommendation,dd_adviser_recommendation,cd_adviser_recommendation,tip_adviser_recommendation,pip_adviser_recommendation,funeral_total_recommended,ret_target_capital,ef_existing_liquid_savings,ef_monthly_essential_expenses,ef_months_target'
        ).eq('id', fnaId).single(),
        supabase.from('fna_policy_comparisons').select('*').eq('fna_id', fnaId),
      ]);

      if (fnaRes.data) setFna(fnaRes.data as FnaRecord);

      // Build comparisons map
      const map: Record<string, PillarComparison> = {};
      (cmpRes.data || []).forEach((row: Record<string, unknown>) => {
        const opts = (row.options as PolicyOption[]) || [];
        map[row.pillar as string] = {
          id:               row.id as string,
          pillar:           row.pillar as string,
          recommendedTarget: (row.recommended_target as { amount?: string; label?: string }) || {},
          options:          opts.length ? opts : [emptyOption('Option A')],
          chosenLabel:      (row.chosen_option_label as string) || '',
          locked:           row.locked as boolean,
          lockedAt:         row.locked_at as string | undefined,
        };
      });
      setComparisons(map);
      setLoading(false);
    }
    load();
  }, [fnaId]);

  // Which pillars have adviser recommendations in the FNA
  function activePillars(rec: FnaRecord): { key: string; amount: string | null }[] {
    return [
      { key: 'life_cover',         amount: fmtR(rec.lc_adviser_recommendation) },
      { key: 'dread_disease',      amount: fmtR(rec.dd_adviser_recommendation) },
      { key: 'capital_disability', amount: fmtR(rec.cd_adviser_recommendation) },
      { key: 'income_protection',  amount: fmtR((rec.tip_adviser_recommendation ?? 0) + (rec.pip_adviser_recommendation ?? 0)) },
      { key: 'funeral',            amount: fmtR(rec.funeral_total_recommended) },
      { key: 'retirement',         amount: fmtR(rec.ret_target_capital) },
      { key: 'emergency_fund',     amount: rec.ef_monthly_essential_expenses && rec.ef_months_target
          ? fmtR(rec.ef_monthly_essential_expenses * rec.ef_months_target) : null },
    ].filter(p => p.amount);
  }

  function getCmp(pillar: string, rec: FnaRecord): PillarComparison {
    if (comparisons[pillar]) return comparisons[pillar];
    const amountMap: Record<string, string | null> = {
      life_cover:         fmtR(rec.lc_adviser_recommendation),
      dread_disease:      fmtR(rec.dd_adviser_recommendation),
      capital_disability: fmtR(rec.cd_adviser_recommendation),
      income_protection:  fmtR((rec.tip_adviser_recommendation ?? 0) + (rec.pip_adviser_recommendation ?? 0)),
      funeral:            fmtR(rec.funeral_total_recommended),
      retirement:         fmtR(rec.ret_target_capital),
      emergency_fund:     rec.ef_monthly_essential_expenses && rec.ef_months_target
                            ? fmtR(rec.ef_monthly_essential_expenses * rec.ef_months_target) : null,
    };
    return {
      pillar,
      recommendedTarget: { amount: amountMap[pillar] ?? '' },
      options: [emptyOption('Option A')],
      chosenLabel: '',
      locked: false,
    };
  }

  function setCmp(pillar: string, update: Partial<PillarComparison>) {
    setComparisons(prev => ({
      ...prev,
      [pillar]: { ...getCmp(pillar, fna!), ...prev[pillar], ...update },
    }));
  }

  function setOption(pillar: string, idx: number, update: Partial<PolicyOption>) {
    const cmp = comparisons[pillar] || getCmp(pillar, fna!);
    const opts = [...cmp.options];
    opts[idx] = { ...opts[idx], ...update };
    setCmp(pillar, { options: opts });
  }

  function setDim(pillar: string, optIdx: number, dimKey: string, val: string) {
    const cmp = comparisons[pillar] || getCmp(pillar, fna!);
    const opts = [...cmp.options];
    opts[optIdx] = { ...opts[optIdx], dims: { ...opts[optIdx].dims, [dimKey]: val } };
    setCmp(pillar, { options: opts });
  }

  function addOption(pillar: string) {
    const cmp = comparisons[pillar] || getCmp(pillar, fna!);
    if (cmp.options.length >= 3) return;
    const labels = ['Option A', 'Option B', 'Option C'];
    setCmp(pillar, { options: [...cmp.options, emptyOption(labels[cmp.options.length])] });
  }

  function removeOption(pillar: string, idx: number) {
    const cmp = comparisons[pillar] || getCmp(pillar, fna!);
    if (cmp.options.length <= 1) return;
    const opts = cmp.options.filter((_, i) => i !== idx);
    setCmp(pillar, {
      options: opts,
      chosenLabel: cmp.chosenLabel === cmp.options[idx].label ? '' : cmp.chosenLabel,
    });
  }

  const saveCmp = useCallback(async (pillar: string) => {
    if (!fnaId || !fna) return;
    const cmp = comparisons[pillar];
    if (!cmp) return;

    setCmp(pillar, { saving: true, saved: false });

    const payload = {
      fna_id:               fnaId,
      pillar,
      recommended_target:   cmp.recommendedTarget,
      options:              cmp.options,
      chosen_option_label:  cmp.chosenLabel,
      updated_at:           new Date().toISOString(),
    };

    if (cmp.id) {
      await supabase.from('fna_policy_comparisons').update(payload).eq('id', cmp.id);
    } else {
      const { data } = await supabase.from('fna_policy_comparisons').insert(payload).select('id').single();
      if (data) setCmp(pillar, { id: (data as { id: string }).id });
    }

    setCmp(pillar, { saving: false, saved: true });
    setTimeout(() => setCmp(pillar, { saved: false }), 2000);
  }, [fnaId, fna, comparisons]);

  async function lockAndSendToClient() {
    if (!fnaId || !fna) return;
    setSendingAll(true);

    const active = activePillars(fna).map(p => p.key);
    await Promise.all(active.map(async pillar => {
      const cmp = comparisons[pillar];
      if (!cmp?.id || cmp.locked) return;
      if (!cmp.chosenLabel) return;

      await supabase.from('fna_policy_comparisons')
        .update({ locked: true, locked_at: new Date().toISOString() })
        .eq('id', cmp.id);

      setCmp(pillar, { locked: true, lockedAt: new Date().toISOString() });
    }));

    // Create signoff record (blank — client fills it in Covey)
    const { data: existing } = await supabase
      .from('fna_comparison_signoffs')
      .select('id')
      .eq('fna_id', fnaId)
      .maybeSingle();

    if (!existing) {
      await supabase.from('fna_comparison_signoffs').insert({
        fna_id:   fnaId,
        ack_complete: false,
        locked:   false,
      });

      // Notify client via WhatsApp that acknowledgement is ready to sign (fire-and-forget)
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (!session) return;
        fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/wa-stage-notify`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
            body: JSON.stringify({ type: 'ack_ready', client_sa_id: saId, fna_id: fnaId }),
          },
        ).catch(() => {});
      });
    }

    setSendingAll(false);
    setAllSent(true);
  }

  async function sendWellnessSnapshot() {
    if (!fnaId || !saId) return;
    setSendingSnapshot(true); setSnapshotError(''); setSnapshotResult(null);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { setSnapshotError('Session expired'); setSendingSnapshot(false); return; }
    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/wa-wellness-snapshot`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
        body: JSON.stringify({ client_sa_id: saId, fna_id: fnaId }),
      },
    );
    const json = await res.json();
    if (!res.ok) { setSnapshotError(json.error ?? 'Something went wrong'); setSendingSnapshot(false); return; }
    setSnapshotResult({ todayScore: json.todayScore, projectedScore: json.projectedScore });
    setSendingSnapshot(false);
  }

  if (loading || !fna) {
    return (
      <div className="px-4 pt-6 max-w-2xl mx-auto space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-40 card animate-pulse" />
        ))}
      </div>
    );
  }

  const active = activePillars(fna);
  const allLocked = active.every(p => comparisons[p.key]?.locked);
  const readyToSend = active.some(p => {
    const cmp = comparisons[p.key];
    return cmp?.chosenLabel && !cmp.locked;
  });

  return (
    <div className="px-4 pt-6 pb-10 max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between mb-6 gap-4">
        <div>
          <button onClick={() => navigate(`/clients/${saId}`)}
            className="text-xs mb-1.5 flex items-center gap-1" style={{ color: 'rgba(255,255,255,0.35)' }}>
            ← {fna.client_name}
          </button>
          <h1 className="text-xl font-bold text-white tracking-tight">Post-Quote Comparison</h1>
          <p className="text-xs mt-1" style={{ color: 'rgba(255,255,255,0.35)' }}>
            Track 3 · FAIS BN 80/2003 · Record of Advice
          </p>
        </div>
        {allSent ? (
          <span className="text-xs font-bold px-3 py-1.5 rounded-full flex-shrink-0"
            style={{ background: 'rgba(52,211,153,0.12)', color: '#34D399', border: '1px solid rgba(52,211,153,0.25)' }}>
            ✓ Sent to Covey
          </span>
        ) : (
          <button
            onClick={lockAndSendToClient}
            disabled={!readyToSend || sendingAll}
            className="text-xs font-bold px-4 py-2 rounded-xl flex-shrink-0 transition-all disabled:opacity-40"
            style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
            {sendingAll ? 'Sending…' : 'Lock & Send to Client'}
          </button>
        )}
      </div>

      {/* Wellness snapshot — send the client "based on what you're leaning
          toward" projection, separate from locking/sending the full ROA */}
      {active.some(p => comparisons[p.key]?.chosenLabel) && (
        <div className="card p-4 mb-6 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="text-sm font-bold text-white">Wellness Snapshot</div>
            <div className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>
              {snapshotResult
                ? `Sent — ${snapshotResult.todayScore}% → ${snapshotResult.projectedScore}% projected`
                : 'Send a "here\'s where this puts you" preview based on the options chosen so far'}
            </div>
            {snapshotError && <div className="text-xs mt-1 text-red-400">{snapshotError}</div>}
          </div>
          <button
            onClick={sendWellnessSnapshot}
            disabled={sendingSnapshot}
            className="text-xs font-bold px-4 py-2 rounded-xl flex-shrink-0 transition-all disabled:opacity-40"
            style={{ background: 'rgba(255,255,255,0.06)', color: 'white', border: '1px solid rgba(255,255,255,0.12)' }}>
            {sendingSnapshot ? 'Sending…' : snapshotResult ? 'Send Again' : 'Send via WhatsApp'}
          </button>
        </div>
      )}

      {/* Pillar cards */}
      <div className="space-y-3">
        {active.map(({ key: pillar, amount }) => {
          const meta  = PILLARS.find(p => p.key === pillar)!;
          const cmp   = comparisons[pillar] || getCmp(pillar, fna);
          const dims  = DIMS[pillar] || [];
          const isOpen = expandedPillar === pillar;

          return (
            <div key={pillar} className="card overflow-hidden"
              style={cmp.locked ? { borderColor: 'rgba(52,211,153,0.25)' } : {}}>
              {/* Pillar header */}
              <button
                onClick={() => setExpandedPillar(isOpen ? null : pillar)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] transition-colors">
                <div className="flex items-center gap-3">
                  <span className="text-lg">{meta.icon}</span>
                  <div>
                    <div className="text-sm font-semibold text-white">{meta.label}</div>
                    {amount && (
                      <div className="text-[10px] mt-0.5" style={{ color: 'rgba(255,255,255,0.35)' }}>
                        FNA target: {amount}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {cmp.locked ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                      style={{ background: 'rgba(52,211,153,0.12)', color: '#34D399' }}>
                      ✓ Locked — {cmp.chosenLabel || 'Option selected'}
                    </span>
                  ) : cmp.chosenLabel ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                      style={{ background: 'rgba(245,158,11,0.1)', color: '#F59E0B' }}>
                      {cmp.chosenLabel} selected
                    </span>
                  ) : (
                    <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.25)' }}>
                      Not started
                    </span>
                  )}
                  <span className="text-[#4A6B5E] text-xs">{isOpen ? '▲' : '▼'}</span>
                </div>
              </button>

              {/* Expanded content */}
              {isOpen && !cmp.locked && (
                <div className="px-4 pb-4 border-t border-[#2D4A3E]">
                  {/* Options */}
                  {cmp.options.map((opt, optIdx) => (
                    <div key={optIdx} className="mt-4">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white">{opt.label}</span>
                          <button
                            onClick={() => setCmp(pillar, { chosenLabel: opt.label === cmp.chosenLabel ? '' : opt.label })}
                            className="text-[10px] font-bold px-2.5 py-1 rounded-full transition-all"
                            style={opt.label === cmp.chosenLabel
                              ? { background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }
                              : { background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.35)', border: '1px solid rgba(255,255,255,0.08)' }}>
                            {opt.label === cmp.chosenLabel ? '✓ Recommended' : 'Mark as Recommended'}
                          </button>
                        </div>
                        {cmp.options.length > 1 && (
                          <button onClick={() => removeOption(pillar, optIdx)}
                            className="text-[10px] px-2 py-0.5 rounded" style={{ color: '#F87171' }}>
                            Remove
                          </button>
                        )}
                      </div>

                      {/* Provider + Product */}
                      <div className="grid grid-cols-2 gap-2 mb-2">
                        <div>
                          <div className="label mb-1">Provider</div>
                          <input className="input text-xs py-2"
                            placeholder="e.g. Discovery Life"
                            value={opt.provider}
                            onChange={e => setOption(pillar, optIdx, { provider: e.target.value })} />
                        </div>
                        <div>
                          <div className="label mb-1">Product</div>
                          <input className="input text-xs py-2"
                            placeholder="e.g. Plan 3 Life Cover"
                            value={opt.product}
                            onChange={e => setOption(pillar, optIdx, { product: e.target.value })} />
                        </div>
                      </div>

                      {/* Critical dimensions */}
                      <div className="space-y-2">
                        {dims.map(dim => (
                          <div key={dim.key}>
                            <div className="flex items-center gap-1.5 mb-1">
                              <div className="label">{dim.label}</div>
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                                style={dim.type === 'ALWAYS'
                                  ? { background: 'rgba(251,113,133,0.1)', color: '#FB7185' }
                                  : dim.type === 'IF_DIFFERENT'
                                    ? { background: 'rgba(245,158,11,0.1)', color: '#F59E0B' }
                                    : { background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.3)' }}>
                                {dim.type === 'ALWAYS' ? 'Must acknowledge' : dim.type === 'IF_DIFFERENT' ? 'If different' : 'Standard'}
                              </span>
                            </div>
                            <input className="input text-xs py-2"
                              placeholder={dim.placeholder}
                              value={opt.dims[dim.key] || ''}
                              onChange={e => setDim(pillar, optIdx, dim.key, e.target.value)} />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  {/* Add option */}
                  {cmp.options.length < 3 && (
                    <button onClick={() => addOption(pillar)}
                      className="mt-4 w-full py-2 rounded-xl text-xs font-semibold border border-dashed border-[#2D4A3E] text-[#4A6B5E] hover:border-[#4A6B5E] hover:text-white transition-colors">
                      + Add {['Option B', 'Option C'][cmp.options.length - 1]}
                    </button>
                  )}

                  {/* Save */}
                  <button
                    onClick={() => saveCmp(pillar)}
                    disabled={cmp.saving}
                    className="mt-4 w-full py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-50"
                    style={{ background: 'rgba(5,150,105,0.12)', color: '#34D399', border: '1px solid rgba(5,150,105,0.2)' }}>
                    {cmp.saving ? 'Saving…' : cmp.saved ? '✓ Saved' : 'Save Comparison'}
                  </button>
                </div>
              )}

              {/* Locked state */}
              {isOpen && cmp.locked && (
                <div className="px-4 pb-4 border-t border-[#2D4A3E]">
                  <div className="mt-3 text-xs py-2 px-3 rounded-lg"
                    style={{ background: 'rgba(52,211,153,0.06)', color: '#34D399', border: '1px solid rgba(52,211,153,0.15)' }}>
                    Locked {cmp.lockedAt ? new Date(cmp.lockedAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' }) : ''} · Sent to client for acknowledgement
                  </div>
                  <div className="mt-3 space-y-2">
                    {(comparisons[pillar]?.options || []).map(opt => (
                      <div key={opt.label} className="text-xs py-2 px-3 rounded-lg flex items-center justify-between"
                        style={{ background: opt.label === cmp.chosenLabel ? 'rgba(52,211,153,0.06)' : 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
                        <span style={{ color: opt.label === cmp.chosenLabel ? '#34D399' : 'rgba(255,255,255,0.4)' }}>
                          {opt.label} {opt.provider ? `— ${opt.provider}` : ''}
                        </span>
                        {opt.label === cmp.chosenLabel && (
                          <span className="text-[9px] font-bold" style={{ color: '#34D399' }}>Recommended</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom CTA when all locked */}
      {allLocked && (
        <div className="mt-6 card p-4 text-center"
          style={{ borderColor: 'rgba(52,211,153,0.2)', background: 'rgba(52,211,153,0.04)' }}>
          <div className="text-sm font-semibold text-white mb-1">All comparisons sent to client</div>
          <div className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>
            The client will review and acknowledge each dimension in Covey. You will be notified once they have signed.
          </div>
        </div>
      )}
    </div>
  );
}
