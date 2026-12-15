import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type Claim = {
  id: string;
  sa_id_number: string;
  claim_type: string;
  current_stage: string;
  notes?: string;
  created_at: string;
  updated_at?: string;
};

const STAGE_ORDER = [
  'CLAIM_RECEIVED','DOCS_REQUESTED','DOCS_RECEIVED','SUBMITTED_INSURER',
  'UNDER_ASSESSMENT','ASSESSMENT_DONE','APPROVED','PAID',
];
const TERMINAL = ['PAID','CLOSED','DECLINED'];

const STAGE_META: Record<string, { label: string; color: string }> = {
  CLAIM_RECEIVED:    { label: 'Received',         color: '#4A6B5E' },
  DOCS_REQUESTED:    { label: 'Docs Requested',   color: '#D97706' },
  DOCS_RECEIVED:     { label: 'Docs Received',    color: '#2563EB' },
  SUBMITTED_INSURER: { label: 'At Insurer',       color: '#5B21B6' },
  UNDER_ASSESSMENT:  { label: 'Assessing',        color: '#D97706' },
  ASSESSMENT_DONE:   { label: 'Assessed',         color: '#0891B2' },
  APPROVED:          { label: 'Approved',         color: '#059669' },
  PAID:              { label: 'Paid',             color: '#059669' },
  DECLINED:          { label: 'Declined',         color: '#DC2626' },
  APPEAL_LODGED:     { label: 'Appeal Lodged',    color: '#D97706' },
  CLOSED:            { label: 'Closed',           color: '#374151' },
};

const CLAIM_TYPE_LABELS: Record<string, string> = {
  LIFE: 'Life / Death', DISABILITY: 'Disability', INCOME_PROT: 'Income Protection',
  DREAD_DISEASE: 'Dread Disease', RETRENCHMENT: 'Retrenchment', FUNERAL: 'Funeral',
  SHORT_TERM: 'Short-term', MEDICAL_AID: 'Medical Aid', OTHER: 'Other',
};

const STAGE_FILTER_TABS = [
  { key: 'open',     label: 'Open'     },
  { key: 'stale',    label: 'Stale 30d' },
  { key: 'approved', label: 'Approved' },
  { key: 'closed',   label: 'Closed'   },
];

function daysOpen(iso: string) {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}

function nextStage(current: string): string | null {
  const idx = STAGE_ORDER.indexOf(current);
  return idx >= 0 && idx < STAGE_ORDER.length - 1 ? STAGE_ORDER[idx + 1] : null;
}

const EMPTY_FORM = { sa_id_number: '', claim_type: 'LIFE', notes: '' };

export default function Claims() {
  const [claims,   setClaims]   = useState<Claim[]>([]);
  const [names,    setNames]    = useState<Record<string, string>>({});
  const [clients,  setClients]  = useState<{ sa_id_number: string; full_name: string }[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [tab,      setTab]      = useState<'open'|'stale'|'approved'|'closed'>('open');
  const [advancing, setAdvancing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form,     setForm]     = useState(EMPTY_FORM);
  const [saving,   setSaving]   = useState(false);
  const navigate = useNavigate();

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const { data: claimData } = await supabase
      .from('claims_tracker')
      .select('id,sa_id_number,claim_type,current_stage,notes,created_at,updated_at')
      .order('created_at', { ascending: false });
    const all = (claimData as Claim[]) || [];
    setClaims(all);
    if (all.length > 0) {
      const ids = [...new Set(all.map(c => c.sa_id_number))];
      const { data: cd } = await supabase.from('clients').select('sa_id_number,full_name').in('sa_id_number', ids);
      const map: Record<string, string> = {};
      ((cd || []) as { sa_id_number: string; full_name: string }[]).forEach(c => { map[c.sa_id_number] = c.full_name; });
      setNames(map);
    }
    const { data: cd2 } = await supabase.from('clients').select('sa_id_number,full_name').order('full_name').limit(500);
    setClients((cd2 || []) as { sa_id_number: string; full_name: string }[]);
    setLoading(false);
  }

  async function advance(claim: Claim) {
    const next = nextStage(claim.current_stage);
    if (!next) return;
    setAdvancing(claim.id);
    await supabase.from('claims_tracker').update({ current_stage: next, updated_at: new Date().toISOString() }).eq('id', claim.id);
    setClaims(prev => prev.map(c => c.id === claim.id ? { ...c, current_stage: next } : c));
    setAdvancing(null);
  }

  async function logClaim() {
    if (!form.sa_id_number) return;
    setSaving(true);
    await supabase.from('claims_tracker').insert({
      sa_id_number: form.sa_id_number,
      claim_type: form.claim_type,
      current_stage: 'CLAIM_RECEIVED',
      notes: form.notes || null,
    });
    setForm(EMPTY_FORM);
    setShowForm(false);
    await load();
    setSaving(false);
  }

  const open     = claims.filter(c => !TERMINAL.includes(c.current_stage));
  const stale    = open.filter(c => daysOpen(c.created_at) > 30);
  const approved = claims.filter(c => c.current_stage === 'APPROVED');
  const closed   = claims.filter(c => TERMINAL.includes(c.current_stage));

  const visible = tab === 'open' ? open : tab === 'stale' ? stale : tab === 'approved' ? approved : closed;

  const TAB_COUNTS: Record<string, number> = { open: open.length, stale: stale.length, approved: approved.length, closed: closed.length };

  const INPUT_S: React.CSSProperties = {
    width: '100%', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: 12, color: '#fff', padding: '10px 14px', fontSize: 13, outline: 'none', boxSizing: 'border-box',
  };

  return (
    <div className="px-4 pt-4 pb-6 max-w-lg mx-auto">

      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-white text-xl font-bold">Claims</h1>
          <p className="text-[#4A6B5E] text-xs mt-0.5">{open.length} open · {stale.length > 0 ? `${stale.length} stale · ` : ''}{closed.length} finalised</p>
        </div>
        <button onClick={() => setShowForm(true)}
          className="px-4 py-2 rounded-xl text-xs font-bold"
          style={{ background: 'rgba(5,150,105,0.12)', color: '#34D399', border: '1px solid rgba(5,150,105,0.2)' }}>
          + Log claim
        </button>
      </div>

      {/* Stats row */}
      {!loading && (
        <div className="grid grid-cols-4 gap-2 mb-4">
          {[
            { label: 'Open',    value: open.length,     color: '#60A5FA' },
            { label: 'Stale',   value: stale.length,    color: '#F87171' },
            { label: 'Approved',value: approved.length,  color: '#34D399' },
            { label: 'Paid',    value: claims.filter(c=>c.current_stage==='PAID').length, color: '#FBBF24' },
          ].map(s => (
            <div key={s.label} className="rounded-2xl p-2.5 text-center"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <div className="text-lg font-black" style={{ color: s.color }}>{s.value}</div>
              <div className="text-[9px] font-semibold mt-0.5" style={{ color: 'rgba(255,255,255,0.3)' }}>{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex gap-2 mb-4 overflow-x-auto pb-1">
        {STAGE_FILTER_TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key as typeof tab)}
            className="flex-shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold"
            style={tab === t.key
              ? { background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }
              : { background: 'rgba(255,255,255,0.03)', color: 'rgba(255,255,255,0.3)', border: '1px solid rgba(255,255,255,0.07)' }}>
            {t.label} {TAB_COUNTS[t.key] > 0 && <span style={{ opacity: 0.6 }}>({TAB_COUNTS[t.key]})</span>}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">{Array.from({length:4}).map((_,i)=><div key={i} className="h-24 card animate-pulse"/>)}</div>
      ) : visible.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-4xl mb-3">⚖️</div>
          <div className="text-white font-semibold text-sm mb-1">No claims in this view</div>
          <div className="text-[#4A6B5E] text-xs">Use + Log claim to add one.</div>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map(claim => {
            const sm    = STAGE_META[claim.current_stage] || { label: claim.current_stage, color: '#4A6B5E' };
            const days  = daysOpen(claim.created_at);
            const isStale = days > 30 && !TERMINAL.includes(claim.current_stage);
            const next  = nextStage(claim.current_stage);
            const nextMeta = next ? STAGE_META[next] : null;
            return (
              <div key={claim.id} className="card p-4"
                style={{ borderColor: isStale ? 'rgba(248,113,113,0.3)' : undefined }}>
                <div className="flex items-start justify-between gap-2 mb-1">
                  <button className="text-white font-semibold text-sm text-left hover:text-[#34D399] transition-colors"
                    onClick={() => navigate(`/clients/${claim.sa_id_number}`)}>
                    {names[claim.sa_id_number] || claim.sa_id_number}
                  </button>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                    style={{ color: sm.color, background: sm.color + '20' }}>
                    {sm.label}
                  </span>
                </div>

                <div className="flex items-center gap-3 text-xs mb-2">
                  <span style={{ color: '#4A6B5E' }}>{CLAIM_TYPE_LABELS[claim.claim_type] || claim.claim_type}</span>
                  <span style={{ color: isStale ? '#F87171' : '#2D4A3E' }}>
                    {isStale ? '⚠ ' : ''}{days}d open
                  </span>
                </div>

                {claim.notes && (
                  <div className="text-[11px] mb-2 leading-relaxed" style={{ color: 'rgba(255,255,255,0.35)' }}>{claim.notes}</div>
                )}

                {next && !TERMINAL.includes(claim.current_stage) && (
                  <button onClick={() => advance(claim)} disabled={advancing === claim.id}
                    className="w-full py-2 rounded-xl text-[11px] font-bold mt-1 disabled:opacity-40"
                    style={{ background: (nextMeta?.color || '#059669') + '15', color: nextMeta?.color || '#059669', border: `1px solid ${(nextMeta?.color || '#059669')}30` }}>
                    {advancing === claim.id ? 'Advancing…' : `Advance → ${nextMeta?.label || next}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Log claim modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)' }}>
          <div className="w-full max-w-lg rounded-t-3xl pb-10"
            style={{ background: '#071510', border: '1px solid rgba(255,255,255,0.08)', borderBottom: 'none', padding: '24px 20px 40px' }}>
            <div className="flex items-center justify-between mb-5">
              <div className="font-bold text-white text-base">Log New Claim</div>
              <button onClick={() => setShowForm(false)}
                style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.4)', border: 'none', fontSize: 18, cursor: 'pointer' }}>×</button>
            </div>

            <div className="space-y-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest mb-1.5" style={{ color: '#4A6B5E' }}>Client *</div>
                <select value={form.sa_id_number} onChange={e => setForm(f=>({...f, sa_id_number: e.target.value}))} style={{ ...INPUT_S, appearance: 'none' }}>
                  <option value="">Select client…</option>
                  {clients.map(c => <option key={c.sa_id_number} value={c.sa_id_number}>{c.full_name}</option>)}
                </select>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest mb-1.5" style={{ color: '#4A6B5E' }}>Claim type *</div>
                <select value={form.claim_type} onChange={e => setForm(f=>({...f, claim_type: e.target.value}))} style={{ ...INPUT_S, appearance: 'none' }}>
                  {Object.entries(CLAIM_TYPE_LABELS).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-widest mb-1.5" style={{ color: '#4A6B5E' }}>Notes</div>
                <textarea value={form.notes} onChange={e => setForm(f=>({...f, notes: e.target.value}))}
                  placeholder="Reference number, insurer, context…" rows={3}
                  style={{ ...INPUT_S, resize: 'none' }} />
              </div>
            </div>

            <button onClick={logClaim} disabled={!form.sa_id_number || saving}
              className="mt-5 w-full py-3.5 rounded-2xl font-bold text-sm disabled:opacity-40"
              style={{ background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }}>
              {saving ? 'Logging…' : 'Log Claim'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
