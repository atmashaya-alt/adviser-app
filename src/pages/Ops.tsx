import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

// ─── SHARED TYPES ──────────────────────────────────────────────────────────────

type Claim = { id: string; sa_id_number: string; claim_type: string; current_stage: string; notes?: string; created_at: string };
type ClientName = { sa_id_number: string; full_name?: string };
type DocRow  = { sa_id_number: string; document_type: string; status: string };
type PendingPolicy = {
  id: string; client_sa_id: string; insurer: string | null; policy_number: string | null;
  policy_type: string | null; sum_assured: number | null; benefit_amount: number | null;
  monthly_premium: number | null; annual_premium: number | null; waiting_period: string | null;
  exclusions: string | null; loadings: string | null; source_document_path: string | null;
  extraction_confidence: { uncertain_fields?: string[]; product_name?: string | null } | null;
  created_at: string;
};

// ─── CLAIMS SECTION ────────────────────────────────────────────────────────────

const CLAIM_STAGE_META: Record<string, { label: string; color: string }> = {
  CLAIM_RECEIVED:    { label: 'Received',       color: '#4A6B5E' },
  DOCS_REQUESTED:    { label: 'Docs Requested', color: '#D97706' },
  DOCS_RECEIVED:     { label: 'Docs Received',  color: '#2563EB' },
  SUBMITTED_INSURER: { label: 'At Insurer',     color: '#5B21B6' },
  UNDER_ASSESSMENT:  { label: 'Assessing',      color: '#D97706' },
  ASSESSMENT_DONE:   { label: 'Assessed',       color: '#0891B2' },
  APPROVED:          { label: 'Approved',       color: '#059669' },
  PAID:              { label: 'Paid',           color: '#059669' },
  DECLINED:          { label: 'Declined',       color: '#DC2626' },
  APPEAL_LODGED:     { label: 'Appeal Lodged',  color: '#D97706' },
  CLOSED:            { label: 'Closed',         color: '#374151' },
};

const CLAIM_TYPE_LABELS: Record<string, string> = {
  LIFE: 'Life / Death', DISABILITY: 'Disability', INCOME_PROT: 'Income Protection',
  DREAD_DISEASE: 'Dread Disease', RETRENCHMENT: 'Retrenchment', FUNERAL: 'Funeral',
  SHORT_TERM: 'Short-term', MEDICAL_AID: 'Medical Aid', OTHER: 'Other',
};

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
}

// ─── COMPLIANCE SECTION ────────────────────────────────────────────────────────

const KYC_TYPES        = ['ID_COPY', 'PROOF_OF_ADDRESS', 'BANK_STATEMENT'];
const COMPLIANCE_TYPES = ['DISCLOSURE', 'FNA', 'ROA', 'COMPLIANCE_PACK'];
const DOC_LABELS: Record<string, string> = {
  ID_COPY: 'ID Copy', PROOF_OF_ADDRESS: 'Proof of Address', BANK_STATEMENT: 'Bank Statement',
  DISCLOSURE: 'Disclosure', FNA: 'FNA', ROA: 'Record of Advice', COMPLIANCE_PACK: 'Compliance Pack',
};

function statusColor(s: string) {
  if (['SIGNED', 'RECEIVED'].includes(s)) return '#059669';
  if (s === 'OUTSTANDING') return '#DC2626';
  if (s === 'PENDING') return '#D97706';
  return '#4A6B5E';
}

// ─── MAIN COMPONENT ────────────────────────────────────────────────────────────

export default function Ops() {
  const [tab, setTab]           = useState<'claims' | 'compliance' | 'extractions'>('claims');
  const [claims, setClaims]     = useState<Claim[]>([]);
  const [clientMap, setClientMap] = useState<Record<string, ClientName>>({});
  const [docs, setDocs]         = useState<DocRow[]>([]);
  const [clients, setClients]   = useState<ClientName[]>([]);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [submitted, setSubmitted]   = useState<Set<string>>(new Set());
  const [pending, setPending]   = useState<PendingPolicy[]>([]);
  const [edits, setEdits]       = useState<Record<string, Partial<PendingPolicy>>>({});
  const [acting, setActing]     = useState<string | null>(null);
  const [loading, setLoading]   = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    async function load() {
      const [claimRes, docRes, clientRes, polRes] = await Promise.all([
        supabase.from('claims_tracker').select('id,sa_id_number,claim_type,current_stage,notes,created_at').order('created_at', { ascending: false }),
        supabase.from('client_documents').select('sa_id_number,document_type,status').in('document_type', [...KYC_TYPES, ...COMPLIANCE_TYPES]),
        supabase.from('clients').select('sa_id_number,full_name'),
        supabase.from('policies')
          .select('id,client_sa_id,insurer,policy_number,policy_type,sum_assured,benefit_amount,monthly_premium,annual_premium,waiting_period,exclusions,loadings,source_document_path,extraction_confidence,created_at')
          .eq('extraction_status', 'PENDING_REVIEW')
          .order('created_at', { ascending: false }),
      ]);

      const claimsData = (claimRes.data as Claim[]) || [];
      const docsData   = (docRes.data as DocRow[]) || [];
      const clientsData = (clientRes.data as ClientName[]) || [];

      setClaims(claimsData);
      setDocs(docsData);
      setClients(clientsData);
      setPending((polRes.data as PendingPolicy[]) || []);

      const map: Record<string, ClientName> = {};
      clientsData.forEach(c => { map[c.sa_id_number] = c; });
      setClientMap(map);
      setLoading(false);
    }
    load();
  }, []);

  function editField(id: string, field: keyof PendingPolicy, value: string | number) {
    setEdits(prev => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  }

  async function confirmPolicy(p: PendingPolicy) {
    setActing(p.id);
    const patch = { ...edits[p.id], extraction_status: 'CONFIRMED' as const };
    await supabase.from('policies').update(patch).eq('id', p.id);
    setPending(prev => prev.filter(x => x.id !== p.id));
    setActing(null);
  }

  async function rejectPolicy(p: PendingPolicy) {
    setActing(p.id);
    await supabase.from('policies').delete().eq('id', p.id);
    setPending(prev => prev.filter(x => x.id !== p.id));
    setActing(null);
  }

  // ── Claims data ──
  const openClaims   = claims.filter(c => !['PAID', 'CLOSED', 'DECLINED'].includes(c.current_stage));
  const closedClaims = claims.filter(c => ['PAID', 'CLOSED', 'DECLINED'].includes(c.current_stage));

  // ── Compliance data ──
  const docMap: Record<string, Record<string, string>> = {};
  docs.forEach(d => {
    if (!docMap[d.sa_id_number]) docMap[d.sa_id_number] = {};
    docMap[d.sa_id_number][d.document_type] = d.status;
  });
  const allIds = [...new Set(docs.map(d => d.sa_id_number))];

  function kycComplete(id: string)        { return KYC_TYPES.every(t => ['SIGNED', 'RECEIVED'].includes(docMap[id]?.[t] || '')); }
  function complianceComplete(id: string) { return COMPLIANCE_TYPES.every(t => ['SIGNED', 'RECEIVED'].includes(docMap[id]?.[t] || '')); }

  const outstanding = allIds.filter(id => !kycComplete(id) || !complianceComplete(id));
  const complete    = allIds.filter(id => kycComplete(id) && complianceComplete(id));

  async function submitForReview(saId: string) {
    setSubmitting(saId);
    await supabase.from('activity_log').insert({
      sa_id_number: saId, action_type: 'STATUS_UPDATE',
      action_detail: 'Compliance pack submitted for review', channel: 'INPUT_APP',
    });
    setSubmitted(prev => new Set([...prev, saId]));
    setSubmitting(null);
  }

  return (
    <div className="px-4 pt-6 pb-4 max-w-lg mx-auto">
      <div className="mb-5">
        <h1 className="text-white text-xl font-bold">Operations</h1>
        <p className="text-[#4A6B5E] text-xs mt-0.5">{openClaims.length} open claims · {outstanding.length} compliance outstanding · {pending.length} policy extractions to review</p>
      </div>

      {/* Tab strip */}
      <div className="flex gap-1 mb-5 bg-[#1A2E26] rounded-xl p-1">
        {(['claims', 'compliance', 'extractions'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
              tab === t ? 'bg-[#059669] text-white' : 'text-[#4A6B5E] hover:text-white'
            }`}>
            {t === 'claims' ? `Claims${openClaims.length > 0 ? ` (${openClaims.length})` : ''}`
              : t === 'compliance' ? 'Compliance'
              : `Extractions${pending.length > 0 ? ` (${pending.length})` : ''}`}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-20 card animate-pulse" />)}</div>
      ) : tab === 'claims' ? (
        /* ── CLAIMS TAB ── */
        claims.length === 0 ? (
          <div className="card p-10 text-center">
            <div className="text-4xl mb-3">⚖️</div>
            <div className="text-white font-semibold text-sm mb-1">No claims on record</div>
            <div className="text-[#4A6B5E] text-xs">Claims submitted via the client portal will appear here.</div>
          </div>
        ) : (
          <>
            {openClaims.length > 0 && (
              <div className="mb-5">
                <div className="label mb-3">Open</div>
                <div className="space-y-3">
                  {openClaims.map(claim => {
                    const sm = CLAIM_STAGE_META[claim.current_stage] || { label: claim.current_stage, color: '#4A6B5E' };
                    return (
                      <button key={claim.id} onClick={() => navigate(`/clients/${claim.sa_id_number}`)}
                        className="card p-4 w-full text-left hover:border-[#059669]/40 transition-colors">
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <div className="text-white font-semibold text-sm">{clientMap[claim.sa_id_number]?.full_name || claim.sa_id_number}</div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                            style={{ color: sm.color, background: sm.color + '20' }}>{sm.label}</span>
                        </div>
                        <div className="text-[#4A6B5E] text-xs">{CLAIM_TYPE_LABELS[claim.claim_type] || claim.claim_type}</div>
                        {claim.notes && <div className="text-[#4A6B5E] text-xs mt-1 truncate">{claim.notes}</div>}
                        <div className="text-[#2D4A3E] text-[10px] mt-2">{fmtDate(claim.created_at)}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {closedClaims.length > 0 && (
              <div>
                <div className="label mb-3">Closed</div>
                <div className="space-y-2">
                  {closedClaims.map(claim => {
                    const sm = CLAIM_STAGE_META[claim.current_stage] || { label: claim.current_stage, color: '#4A6B5E' };
                    return (
                      <div key={claim.id} className="card p-3 opacity-60">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-white text-sm font-semibold">{clientMap[claim.sa_id_number]?.full_name || claim.sa_id_number}</div>
                            <div className="text-[#4A6B5E] text-xs">{CLAIM_TYPE_LABELS[claim.claim_type] || claim.claim_type} · {fmtDate(claim.created_at)}</div>
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                            style={{ color: sm.color, background: sm.color + '20' }}>{sm.label}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )
      ) : tab === 'compliance' ? (
        /* ── COMPLIANCE TAB ── */
        allIds.length === 0 ? (
          <div className="card p-10 text-center">
            <div className="text-4xl mb-3">📁</div>
            <div className="text-white font-semibold text-sm mb-1">No documents on file</div>
            <div className="text-[#4A6B5E] text-xs">Client documents will appear here once captured.</div>
          </div>
        ) : (
          <>
            {outstanding.length > 0 && (
              <div className="mb-3">
                <div className="label mb-3">Outstanding</div>
                {outstanding.map(id => {
                  const isSubmitted = submitted.has(id);
                  return (
                    <div key={id} className="card p-4 mb-3">
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div>
                          <div className="text-white font-semibold text-sm">{clientMap[id]?.full_name || id}</div>
                          <div className="text-[#4A6B5E] text-xs font-mono">{id}</div>
                        </div>
                        <button onClick={() => navigate(`/clients/${id}`)}
                          className="text-[10px] text-[#4A6B5E] border border-[#2D4A3E] px-2 py-1 rounded-lg hover:text-white hover:border-[#059669] transition-colors flex-shrink-0">
                          View →
                        </button>
                      </div>
                      <div className="space-y-1 mb-2">
                        <div className="text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-1">KYC</div>
                        {KYC_TYPES.map(t => {
                          const status = docMap[id]?.[t] || 'OUTSTANDING';
                          return (
                            <div key={t} className="flex items-center justify-between">
                              <span className="text-xs text-[#4A6B5E]">{DOC_LABELS[t]}</span>
                              <span className="text-[10px] font-semibold" style={{ color: statusColor(status) }}>{status}</span>
                            </div>
                          );
                        })}
                      </div>
                      <div className="space-y-1 mb-3 pt-2 border-t border-[#2D4A3E]">
                        <div className="text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-1">Compliance</div>
                        {COMPLIANCE_TYPES.map(t => {
                          const status = docMap[id]?.[t] || 'OUTSTANDING';
                          return (
                            <div key={t} className="flex items-center justify-between">
                              <span className="text-xs text-[#4A6B5E]">{DOC_LABELS[t]}</span>
                              <span className="text-[10px] font-semibold" style={{ color: statusColor(status) }}>{status}</span>
                            </div>
                          );
                        })}
                      </div>
                      {isSubmitted ? (
                        <div className="text-center text-[#059669] text-xs font-semibold py-1">✓ Submitted for review</div>
                      ) : (
                        <button onClick={() => submitForReview(id)} disabled={submitting === id}
                          className="w-full py-2 rounded-xl text-xs font-semibold bg-amber-700/30 text-amber-300 border border-amber-700/40 hover:bg-amber-700/50 transition-colors">
                          {submitting === id ? 'Submitting…' : 'Submit for Review'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {complete.length > 0 && (
              <div>
                <div className="label mb-3">Complete</div>
                {complete.map(id => (
                  <div key={id} className="card p-3 mb-2 flex items-center justify-between opacity-70">
                    <div>
                      <div className="text-white text-sm font-semibold">{clientMap[id]?.full_name || id}</div>
                      <div className="text-[#059669] text-xs">✓ KYC & Compliance complete</div>
                    </div>
                    <button onClick={() => navigate(`/clients/${id}`)}
                      className="text-[10px] text-[#4A6B5E] border border-[#2D4A3E] px-2 py-1 rounded-lg">
                      View →
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )
      ) : (
        /* ── EXTRACTIONS TAB — Life-cover pilot ── */
        pending.length === 0 ? (
          <div className="card p-10 text-center">
            <div className="text-4xl mb-3">📄</div>
            <div className="text-white font-semibold text-sm mb-1">Nothing to review</div>
            <div className="text-[#4A6B5E] text-xs">Life cover policy schedules a client uploads to Covey are read automatically and land here as drafts for you to confirm.</div>
          </div>
        ) : (
          <div className="space-y-3">
            {pending.map(p => {
              const e = edits[p.id] || {};
              const uncertain = new Set(p.extraction_confidence?.uncertain_fields || []);
              const field = (key: keyof PendingPolicy, label: string, type: 'text' | 'number' = 'text') => (
                <div>
                  <label className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-1">
                    {label}
                    {uncertain.has(key) && <span className="text-amber-400 normal-case">· low confidence</span>}
                  </label>
                  <input
                    type={type}
                    defaultValue={(e[key] ?? p[key] ?? '') as string | number}
                    onChange={ev => editField(p.id, key, type === 'number' ? Number(ev.target.value) : ev.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg text-xs"
                    style={{ background: 'rgba(255,255,255,0.05)', border: uncertain.has(key) ? '1px solid rgba(245,158,11,0.4)' : '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}
                  />
                </div>
              );
              return (
                <div key={p.id} className="card p-4">
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                      <div className="text-white font-semibold text-sm">{clientMap[p.client_sa_id]?.full_name || p.client_sa_id}</div>
                      <div className="text-[#4A6B5E] text-[10px] mt-0.5">
                        {p.extraction_confidence?.product_name || 'Life policy schedule'} · extracted {fmtDate(p.created_at)}
                      </div>
                    </div>
                    {p.source_document_path && (
                      <button
                        onClick={async () => {
                          const { data } = await supabase.storage.from('policy-schedules').createSignedUrl(p.source_document_path!, 3600);
                          if (data?.signedUrl) window.open(data.signedUrl, '_blank');
                        }}
                        className="text-[10px] text-[#4A6B5E] border border-[#2D4A3E] px-2 py-1 rounded-lg hover:text-white hover:border-[#059669] transition-colors flex-shrink-0">
                        View PDF ↗
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    {field('insurer', 'Insurer')}
                    {field('policy_number', 'Policy Number')}
                  </div>
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    {field('sum_assured', 'Sum Assured (R)', 'number')}
                    {field('monthly_premium', 'Monthly Premium (R)', 'number')}
                  </div>
                  <div className="grid grid-cols-2 gap-2 mb-3">
                    {field('waiting_period', 'Waiting Period')}
                    {field('exclusions', 'Exclusions')}
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => confirmPolicy(p)} disabled={acting === p.id}
                      className="flex-1 py-2 rounded-xl text-xs font-semibold"
                      style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
                      {acting === p.id ? '…' : '✓ Confirm'}
                    </button>
                    <button onClick={() => rejectPolicy(p)} disabled={acting === p.id}
                      className="px-4 py-2 rounded-xl text-xs font-semibold bg-red-900/20 text-red-300 border border-red-900/40 hover:bg-red-900/40 transition-colors">
                      Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}
    </div>
  );
}
