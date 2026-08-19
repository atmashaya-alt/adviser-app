import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

type SubmittedCase = {
  id: string;
  client_sa_id: string;
  client_full_name?: string;
  insurer?: string;
  product_type?: string;
  policy_number?: string;
  monthly_premium?: number;
  submitted_date?: string;
  status?: string;
  underwriting_notes?: string;
  created_at: string;
};

const PRODUCT_CHECKLISTS: Record<string, { label: string; items: string[] }> = {
  LIFE: {
    label: 'Life Cover',
    items: [
      'Signed application form',
      'FAIS disclosure document (Section 4)',
      'Record of Advice (ROA)',
      'Copy of client ID document',
      'Proof of income (payslip / last 3 months bank statements)',
      'Medical report / non-medical questionnaire (if required)',
      'Beneficiary nomination form',
      'Debit order mandate / DebiCheck authorisation',
      'Policy schedule issued by insurer',
    ],
  },
  INCOME_PROTECTION: {
    label: 'Income Protection',
    items: [
      'Signed application form',
      'FAIS disclosure document (Section 4)',
      'Record of Advice (ROA)',
      'Copy of client ID document',
      'Employer letter confirming employment & income',
      'Last 3 months payslips',
      'Occupation class confirmation',
      'Group scheme exclusion evidence (if applicable)',
      'Debit order mandate / DebiCheck authorisation',
      'Policy schedule issued by insurer',
    ],
  },
  DISABILITY: {
    label: 'Capital Disability',
    items: [
      'Signed application form',
      'FAIS disclosure document (Section 4)',
      'Record of Advice (ROA)',
      'Copy of client ID document',
      'Income evidence (payslip / financials for self-employed)',
      'Occupation class confirmation',
      'Disability definition confirmation (lump sum / IP split)',
      'Debit order mandate / DebiCheck authorisation',
      'Policy schedule issued by insurer',
    ],
  },
  DREAD_DISEASE: {
    label: 'Dread Disease / Severe Illness',
    items: [
      'Signed application form',
      'FAIS disclosure document (Section 4)',
      'Record of Advice (ROA)',
      'Copy of client ID document',
      'Medical questionnaire / non-medical statement',
      'Medical aid details (if applicable)',
      'Cover amount motivation in ROA',
      'Debit order mandate / DebiCheck authorisation',
      'Policy schedule issued by insurer',
    ],
  },
  INVESTMENT: {
    label: 'Investment / Savings',
    items: [
      'Signed application / investment instruction form',
      'FAIS disclosure document (Section 4)',
      'Record of Advice (ROA)',
      'Copy of client ID document',
      'FICA: proof of address (utility bill < 3 months)',
      'Risk profile questionnaire (signed)',
      'Source of funds declaration',
      'Debit order mandate / DebiCheck authorisation (for recurring premium)',
      'Investment schedule / policy document issued',
    ],
  },
  MEDICAL_AID: {
    label: 'Medical Aid',
    items: [
      'Signed membership application',
      'FAIS disclosure document (Section 4)',
      'Copy of all member IDs / birth certificates for dependants',
      'Employer contribution certificate (if employer-subsidised)',
      'Option plan confirmation',
      'Previous medical aid termination letter (if switching)',
      'Continuity certificate from previous scheme (if applicable)',
      'Debit order mandate',
      'Welcome letter / membership certificate from scheme',
    ],
  },
  FUNERAL: {
    label: 'Funeral Cover',
    items: [
      'Signed application form',
      'FAIS disclosure document (Section 4)',
      'Copy of client ID document',
      'Details of members to be covered (IDs)',
      'Beneficiary nomination form',
      'Waiting period acknowledgement (signed)',
      'Debit order mandate / DebiCheck authorisation',
      'Policy schedule issued by insurer',
    ],
  },
};

function checklistForCase(c: SubmittedCase): string[] {
  const key = (c.product_type ?? '').toUpperCase().replace(' ', '_');
  return PRODUCT_CHECKLISTS[key]?.items ?? PRODUCT_CHECKLISTS['LIFE'].items;
}

function productLabel(productType?: string) {
  const key = (productType ?? '').toUpperCase().replace(' ', '_');
  return PRODUCT_CHECKLISTS[key]?.label ?? productType ?? 'Unknown';
}

function statusColor(s?: string) {
  switch (s) {
    case 'APPROVED':      return '#34D399';
    case 'IN_REVIEW':     return '#FBBF24';
    case 'PENDING':       return '#93C5FD';
    case 'DECLINED':      return '#F87171';
    case 'COUNTER_OFFER': return '#F97316';
    case 'LAPSED':        return 'rgba(255,255,255,0.3)';
    default:              return 'rgba(255,255,255,0.4)';
  }
}

export default function AdvisoryCompliance() {
  const [cases, setCases] = useState<SubmittedCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [checked, setChecked] = useState<Record<string, Record<number, boolean>>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      supabase
        .from('submitted_cases')
        .select('*')
        .order('submitted_date', { ascending: false })
        .then(({ data }) => {
          setCases((data as SubmittedCase[]) ?? []);
          setLoading(false);
        });
    });
  }, []);

  function toggle(caseId: string, idx: number) {
    setChecked(prev => ({
      ...prev,
      [caseId]: { ...(prev[caseId] ?? {}), [idx]: !(prev[caseId]?.[idx] ?? false) },
    }));
  }

  function toggleExpand(caseId: string) {
    setExpanded(prev => ({ ...prev, [caseId]: !prev[caseId] }));
  }

  function caseCompliancePct(c: SubmittedCase) {
    const items = checklistForCase(c);
    const ticked = items.filter((_, i) => checked[c.id]?.[i]).length;
    return Math.round((ticked / items.length) * 100);
  }

  function isCompliant(c: SubmittedCase) { return caseCompliancePct(c) === 100; }

  const compliantCount  = cases.filter(c => isCompliant(c)).length;
  const pendingCount    = cases.filter(c => !isCompliant(c)).length;

  return (
    <div className="px-4 pt-4 pb-6 max-w-lg mx-auto">

      {/* Header */}
      <div className="mb-5">
        <h1 className="text-lg font-extrabold" style={{ color: '#ECFDF5' }}>Advisory Compliance</h1>
        <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>
          Submitted business · per-product document checklist
        </p>
      </div>

      {/* Summary bar */}
      {!loading && (
        <div className="grid grid-cols-3 gap-2 mb-5">
          {[
            { label: 'Cases', value: cases.length, color: '#C9A96E' },
            { label: 'Compliant', value: compliantCount, color: '#34D399' },
            { label: 'Action needed', value: pendingCount, color: '#F87171' },
          ].map(s => (
            <div key={s.label} className="rounded-xl py-3 text-center"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <p className="text-xl font-extrabold" style={{ color: s.color }}>{s.value}</p>
              <p className="text-[9px] font-semibold mt-0.5" style={{ color: 'rgba(255,255,255,0.3)' }}>{s.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Non-compliant banner */}
      {!loading && pendingCount > 0 && (
        <div className="mb-4 rounded-xl px-4 py-3"
          style={{ background: 'rgba(248,113,113,0.07)', border: '1px solid rgba(248,113,113,0.2)' }}>
          <p className="text-xs font-bold" style={{ color: '#F87171' }}>
            ⚠️ {pendingCount} case{pendingCount > 1 ? 's' : ''} require action
          </p>
          <p className="text-[11px] mt-1" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Leads will be paused and rerouted to fully compliant advisers until all outstanding documents are received. Complete each checklist to restore lead flow.
          </p>
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center py-16">
          <div className="w-7 h-7 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {!loading && cases.length === 0 && (
        <div className="text-center py-14">
          <p className="text-3xl mb-2">📋</p>
          <p className="text-sm font-semibold" style={{ color: 'rgba(255,255,255,0.3)' }}>No submitted cases yet</p>
          <p className="text-xs mt-1" style={{ color: 'rgba(255,255,255,0.18)' }}>
            Cases will appear here once submitted business is logged
          </p>
        </div>
      )}

      <div className="space-y-3">
        {cases.map(c => {
          const pct = caseCompliancePct(c);
          const compliant = pct === 100;
          const isOpen = expanded[c.id] ?? false;
          const items = checklistForCase(c);

          return (
            <div key={c.id} className="rounded-2xl overflow-hidden"
              style={{
                background: 'rgba(255,255,255,0.03)',
                border: compliant
                  ? '1px solid rgba(52,211,153,0.18)'
                  : '1px solid rgba(248,113,113,0.18)',
              }}>

              {/* Case header — always visible */}
              <button className="w-full text-left px-4 py-3.5" onClick={() => toggleExpand(c.id)}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold truncate" style={{ color: '#ECFDF5' }}>
                      {c.client_full_name ?? c.client_sa_id}
                    </p>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                        style={{ background: 'rgba(201,169,110,0.12)', color: '#C9A96E', border: '1px solid rgba(201,169,110,0.2)' }}>
                        {productLabel(c.product_type)}
                      </span>
                      {c.insurer && (
                        <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.3)' }}>{c.insurer}</span>
                      )}
                      {c.policy_number && (
                        <span className="text-[10px] font-mono" style={{ color: 'rgba(255,255,255,0.25)' }}>#{c.policy_number}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="text-[10px] font-bold" style={{ color: statusColor(c.status) }}>
                        {c.status ?? 'PENDING'}
                      </span>
                      {c.submitted_date && (
                        <span className="text-[9px]" style={{ color: 'rgba(255,255,255,0.2)' }}>
                          · {new Date(c.submitted_date).toLocaleDateString('en-ZA')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Compliance ring */}
                  <div className="flex flex-col items-center gap-1 flex-shrink-0">
                    <div className="relative w-10 h-10">
                      <svg viewBox="0 0 40 40" className="w-full h-full -rotate-90">
                        <circle cx="20" cy="20" r="15" fill="none" strokeWidth="3"
                          stroke="rgba(255,255,255,0.07)" />
                        <circle cx="20" cy="20" r="15" fill="none" strokeWidth="3"
                          stroke={compliant ? '#34D399' : pct > 50 ? '#FBBF24' : '#F87171'}
                          strokeDasharray={`${(pct / 100) * 94.2} 94.2`}
                          strokeLinecap="round" />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center text-[9px] font-black"
                        style={{ color: compliant ? '#34D399' : '#ECFDF5' }}>
                        {pct}%
                      </span>
                    </div>
                    <span className="text-[8px]" style={{ color: 'rgba(255,255,255,0.25)' }}>
                      {isOpen ? '▲' : '▼'}
                    </span>
                  </div>
                </div>
              </button>

              {/* Checklist — expandable */}
              {isOpen && (
                <div className="px-4 pb-4 space-y-1.5"
                  style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                  <p className="text-[9px] font-bold uppercase tracking-widest pt-3 mb-2"
                    style={{ color: 'rgba(255,255,255,0.2)' }}>Required Documents & Actions</p>
                  {items.map((item, idx) => {
                    const ticked = checked[c.id]?.[idx] ?? false;
                    return (
                      <button key={idx} onClick={() => toggle(c.id, idx)}
                        className="w-full flex items-start gap-3 text-left py-2 px-2 rounded-xl active:scale-95 transition-transform"
                        style={{
                          background: ticked ? 'rgba(52,211,153,0.05)' : 'transparent',
                          border: ticked ? '1px solid rgba(52,211,153,0.12)' : '1px solid transparent',
                        }}>
                        <div className="w-4 h-4 rounded flex-shrink-0 mt-0.5 flex items-center justify-center"
                          style={{
                            background: ticked ? '#34D399' : 'rgba(255,255,255,0.07)',
                            border: ticked ? 'none' : '1.5px solid rgba(255,255,255,0.2)',
                          }}>
                          {ticked && (
                            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                              <path d="M2 5l2.5 2.5L8 3" stroke="#0F1E19" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                          )}
                        </div>
                        <span className="text-[11px] leading-snug"
                          style={{ color: ticked ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.7)', textDecoration: ticked ? 'line-through' : 'none' }}>
                          {item}
                        </span>
                      </button>
                    );
                  })}

                  {c.underwriting_notes && (
                    <div className="mt-3 rounded-xl px-3 py-2.5"
                      style={{ background: 'rgba(251,191,36,0.06)', border: '1px solid rgba(251,191,36,0.15)' }}>
                      <p className="text-[9px] font-bold uppercase tracking-widest mb-1" style={{ color: 'rgba(251,191,36,0.6)' }}>
                        Underwriting Notes
                      </p>
                      <p className="text-[11px] leading-snug" style={{ color: 'rgba(255,255,255,0.5)' }}>
                        {c.underwriting_notes}
                      </p>
                    </div>
                  )}

                  {compliant && (
                    <div className="mt-3 rounded-xl px-3 py-2.5 text-center"
                      style={{ background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.18)' }}>
                      <p className="text-xs font-bold" style={{ color: '#34D399' }}>✓ Fully compliant</p>
                      <p className="text-[10px] mt-0.5" style={{ color: 'rgba(255,255,255,0.3)' }}>All required documents received</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
