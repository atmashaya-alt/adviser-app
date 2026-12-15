import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type DocRow    = { sa_id_number: string; document_type: string; status: string };
type ClientRow = { sa_id_number: string; full_name?: string };

const KYC_TYPES        = ['ID_COPY', 'PROOF_OF_ADDRESS', 'BANK_STATEMENT'];
const COMPLIANCE_TYPES = ['DISCLOSURE', 'FNA', 'ROA', 'DEBICHECK_MANDATE', 'COMPLIANCE_PACK'];
const ALL_TYPES        = [...KYC_TYPES, ...COMPLIANCE_TYPES];

const DOC_LABELS: Record<string, string> = {
  ID_COPY: 'ID Copy', PROOF_OF_ADDRESS: 'Proof of Address', BANK_STATEMENT: 'Bank Statement',
  DISCLOSURE: 'FAIS Disclosure', FNA: 'FNA', ROA: 'Record of Advice',
  DEBICHECK_MANDATE: 'DebiCheck Mandate', COMPLIANCE_PACK: 'Compliance Pack',
};

function statusColor(s: string) {
  if (['SIGNED','RECEIVED'].includes(s)) return '#34D399';
  if (s === 'OUTSTANDING') return '#F87171';
  if (s === 'PENDING')     return '#FBBF24';
  return '#4A6B5E';
}
function isDone(s: string) { return ['SIGNED','RECEIVED'].includes(s); }

export default function Compliance() {
  const [docs,       setDocs]       = useState<DocRow[]>([]);
  const [clients,    setClients]    = useState<ClientRow[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [search,     setSearch]     = useState('');
  const [filter,     setFilter]     = useState<'all'|'outstanding'|'complete'>('outstanding');
  const [marking,    setMarking]    = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [submitted,  setSubmitted]  = useState<Set<string>>(new Set());
  const navigate = useNavigate();

  useEffect(() => {
    async function load() {
      const [dRes, cRes] = await Promise.all([
        supabase.from('client_documents').select('sa_id_number,document_type,status').in('document_type', ALL_TYPES),
        supabase.from('clients').select('sa_id_number,full_name').order('full_name').limit(500),
      ]);
      setDocs((dRes.data as DocRow[]) || []);
      setClients((cRes.data as ClientRow[]) || []);
      setLoading(false);
    }
    load();
  }, []);

  const clientMap = useMemo(() => Object.fromEntries(clients.map(c => [c.sa_id_number, c])), [clients]);

  const docMap = useMemo(() => {
    const m: Record<string, Record<string, string>> = {};
    docs.forEach(d => { if (!m[d.sa_id_number]) m[d.sa_id_number] = {}; m[d.sa_id_number][d.document_type] = d.status; });
    return m;
  }, [docs]);

  const allIds = useMemo(() => [...new Set(docs.map(d => d.sa_id_number))], [docs]);

  function score(id: string) {
    const done = ALL_TYPES.filter(t => isDone(docMap[id]?.[t] || '')).length;
    return Math.round((done / ALL_TYPES.length) * 100);
  }

  const outstanding = allIds.filter(id => score(id) < 100);
  const complete    = allIds.filter(id => score(id) === 100);

  const visible = useMemo(() => {
    let ids = filter === 'outstanding' ? outstanding : filter === 'complete' ? complete : allIds;
    if (search.trim()) {
      const q = search.toLowerCase();
      ids = ids.filter(id => (clientMap[id]?.full_name || id).toLowerCase().includes(q));
    }
    return ids.sort((a, b) => score(a) - score(b));
  }, [filter, search, allIds, outstanding, complete, docMap, clientMap]);

  async function markDoc(saId: string, docType: string, newStatus: 'RECEIVED' | 'OUTSTANDING') {
    const key = `${saId}:${docType}`;
    setMarking(key);
    const existing = docs.find(d => d.sa_id_number === saId && d.document_type === docType);
    if (existing) {
      await supabase.from('client_documents').update({ status: newStatus }).eq('sa_id_number', saId).eq('document_type', docType);
    } else {
      await supabase.from('client_documents').insert({ sa_id_number: saId, document_type: docType, status: newStatus });
    }
    setDocs(prev => {
      const without = prev.filter(d => !(d.sa_id_number === saId && d.document_type === docType));
      return [...without, { sa_id_number: saId, document_type: docType, status: newStatus }];
    });
    setMarking(null);
  }

  async function submitForReview(saId: string) {
    setSubmitting(saId);
    await supabase.from('activity_log').insert({
      sa_id_number: saId, action_type: 'STATUS_UPDATE',
      action_detail: 'Compliance pack submitted for review', channel: 'INPUT_APP',
    });
    setSubmitted(prev => new Set([...prev, saId]));
    setSubmitting(null);
  }

  function ScoreRing({ pct }: { pct: number }) {
    const r = 14, circ = 2 * Math.PI * r;
    const dash = (pct / 100) * circ;
    const color = pct === 100 ? '#34D399' : pct >= 60 ? '#FBBF24' : '#F87171';
    return (
      <svg width="36" height="36" style={{ transform: 'rotate(-90deg)', flexShrink: 0 }}>
        <circle cx="18" cy="18" r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="3" />
        <circle cx="18" cy="18" r={r} fill="none" stroke={color} strokeWidth="3"
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round" />
        <text x="18" y="18" textAnchor="middle" dominantBaseline="central" fill={color}
          style={{ fontSize: 8, fontWeight: 800, transform: 'rotate(90deg)', transformOrigin: '18px 18px' }}>
          {pct}%
        </text>
      </svg>
    );
  }

  function ClientCard({ id }: { id: string }) {
    const client = clientMap[id];
    const pct    = score(id);
    const isSubmitted = submitted.has(id);

    return (
      <div className="card p-4 mb-3">
        <div className="flex items-center gap-3 mb-3">
          <ScoreRing pct={pct} />
          <div className="flex-1 min-w-0">
            <div className="text-white font-semibold text-sm truncate">{client?.full_name || id}</div>
            <div className="text-[10px] font-mono mt-0.5" style={{ color: 'rgba(255,255,255,0.3)' }}>{id}</div>
          </div>
          <button onClick={() => navigate(`/clients/${id}`)}
            className="text-[10px] px-2.5 py-1 rounded-lg flex-shrink-0"
            style={{ background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.4)', border: '1px solid rgba(255,255,255,0.08)' }}>
            Open →
          </button>
        </div>

        {/* KYC */}
        <div className="mb-3">
          <div className="text-[9px] font-bold uppercase tracking-widest mb-1.5" style={{ color: '#4A6B5E' }}>KYC</div>
          <div className="grid grid-cols-3 gap-1.5">
            {KYC_TYPES.map(t => {
              const status = docMap[id]?.[t] || 'OUTSTANDING';
              const done   = isDone(status);
              const key    = `${id}:${t}`;
              return (
                <button key={t} onClick={() => markDoc(id, t, done ? 'OUTSTANDING' : 'RECEIVED')}
                  disabled={marking === key}
                  className="rounded-xl px-2 py-1.5 text-center"
                  style={{ background: done ? 'rgba(52,211,153,0.1)' : 'rgba(248,113,113,0.07)', border: `1px solid ${done ? 'rgba(52,211,153,0.2)' : 'rgba(248,113,113,0.2)'}` }}>
                  <div className="text-[9px] font-bold" style={{ color: done ? '#34D399' : '#F87171' }}>
                    {done ? '✓' : '✕'}
                  </div>
                  <div className="text-[8px] mt-0.5 leading-tight" style={{ color: 'rgba(255,255,255,0.4)' }}>
                    {DOC_LABELS[t].split(' ')[0]}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Compliance docs */}
        <div className="mb-3">
          <div className="text-[9px] font-bold uppercase tracking-widest mb-1.5" style={{ color: '#4A6B5E' }}>Compliance Docs</div>
          <div className="space-y-1">
            {COMPLIANCE_TYPES.map(t => {
              const status = docMap[id]?.[t] || 'OUTSTANDING';
              const done   = isDone(status);
              const key    = `${id}:${t}`;
              return (
                <div key={t} className="flex items-center justify-between gap-2">
                  <span className="text-[11px]" style={{ color: 'rgba(255,255,255,0.5)' }}>{DOC_LABELS[t]}</span>
                  <button onClick={() => markDoc(id, t, done ? 'OUTSTANDING' : 'RECEIVED')}
                    disabled={marking === key}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                    style={{ color: statusColor(status), background: statusColor(status) + '15', border: `1px solid ${statusColor(status)}30` }}>
                    {done ? '✓ Done' : status === 'PENDING' ? 'Pending' : 'Missing'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {isSubmitted ? (
          <div className="text-center text-[11px] font-semibold py-1.5" style={{ color: '#34D399' }}>✓ Submitted for review</div>
        ) : (
          <button onClick={() => submitForReview(id)} disabled={submitting === id}
            className="w-full py-2.5 rounded-xl text-xs font-bold disabled:opacity-40"
            style={pct === 100
              ? { background: 'rgba(52,211,153,0.12)', color: '#34D399', border: '1px solid rgba(52,211,153,0.25)' }
              : { background: 'rgba(251,191,36,0.08)', color: '#FBBF24', border: '1px solid rgba(251,191,36,0.2)' }}>
            {submitting === id ? 'Submitting…' : pct === 100 ? 'Submit for Review' : `Submit (${pct}% complete)`}
          </button>
        )}
      </div>
    );
  }

  const FILTER_TABS = [
    { key: 'outstanding', label: 'Outstanding', count: outstanding.length },
    { key: 'complete',    label: 'Complete',    count: complete.length    },
    { key: 'all',         label: 'All',         count: allIds.length      },
  ] as const;

  return (
    <div className="px-4 pt-4 pb-6 max-w-lg mx-auto">
      <div className="mb-4">
        <h1 className="text-white text-xl font-bold">Compliance</h1>
        <p className="text-xs mt-0.5" style={{ color: '#4A6B5E' }}>
          {outstanding.length} incomplete · {complete.length} fully compliant
        </p>
      </div>

      {/* Search */}
      <input type="text" placeholder="Search clients…" value={search} onChange={e => setSearch(e.target.value)}
        className="w-full rounded-2xl px-4 py-2.5 text-sm text-white outline-none mb-3"
        style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }} />

      {/* Filter tabs */}
      <div className="flex gap-2 mb-4">
        {FILTER_TABS.map(t => (
          <button key={t.key} onClick={() => setFilter(t.key)}
            className="flex-1 py-2 rounded-xl text-[11px] font-bold"
            style={filter === t.key
              ? { background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }
              : { background: 'rgba(255,255,255,0.03)', color: 'rgba(255,255,255,0.3)', border: '1px solid rgba(255,255,255,0.07)' }}>
            {t.label} ({t.count})
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">{Array.from({length:3}).map((_,i)=><div key={i} className="h-48 card animate-pulse"/>)}</div>
      ) : visible.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-4xl mb-3">📁</div>
          <div className="text-white font-semibold text-sm">Nothing here</div>
          <div className="text-[#4A6B5E] text-xs mt-1">Try a different filter or search term.</div>
        </div>
      ) : (
        visible.map(id => <ClientCard key={id} id={id} />)
      )}
    </div>
  );
}
