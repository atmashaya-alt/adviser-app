import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// ─── Consent types (BROKER_CHANGE deliberately excluded) ────────────────────
const CONSENT_TYPES = [
  {
    key: 'POPIA_CONSENT',
    label: 'POPIA Consent',
    description: 'Consent to process personal information under the Protection of Personal Information Act.',
    required: true,
  },
  {
    key: 'ASTUTE',
    label: 'Astute Data Submission',
    description: 'Consent to submit data to Astute for regulatory compliance and policy management.',
    required: false,
  },
  {
    key: 'NEEDS_ANALYSIS',
    label: 'Financial Needs Analysis',
    description: 'Consent for Partridg3 to conduct a Financial Needs Analysis (FNA) on behalf of the client.',
    required: false,
  },
  {
    key: 'RECORD_OF_ADVICE',
    label: 'Record of Advice',
    description: 'Acknowledgement of receipt of a Record of Advice (ROA) as required under FAIS.',
    required: false,
  },
  {
    key: 'DATA_SHARING',
    label: 'Product Provider Data Sharing',
    description: 'Consent to share information with approved product providers for quotation and application purposes.',
    required: false,
  },
  {
    key: 'MARKETING',
    label: 'Marketing Communications',
    description: 'Consent to receive product information, newsletters, and marketing communications from Partridg3.',
    required: false,
  },
] as const;

type ConsentKey = typeof CONSENT_TYPES[number]['key'];

type ConsentRequest = {
  id: string;
  sa_id_number: string;
  adviser_name?: string;
  permissions: ConsentKey[];
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';
  message?: string;
  response_note?: string;
  responded_at?: string;
  created_at: string;
};

type AuditRow = {
  id: string;
  action: string;
  actor_role: string;
  metadata: Record<string, unknown>;
  created_at: string;
};

const STATUS_META: Record<string, { label: string; color: string }> = {
  PENDING:  { label: 'Pending',  color: '#D97706' },
  ACCEPTED: { label: 'Accepted', color: '#059669' },
  DECLINED: { label: 'Declined', color: '#DC2626' },
  EXPIRED:  { label: 'Expired',  color: '#4A6B5E' },
};

function fmt(iso?: string) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function AuthRequests() {
  const [tab, setTab]           = useState<'pending' | 'history'>('pending');
  const [requests, setRequests] = useState<ConsentRequest[]>([]);
  const [clientMap, setClientMap] = useState<Record<string, string>>({});
  const [auditMap, setAuditMap] = useState<Record<string, AuditRow[]>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saId, setSaId]         = useState('');
  const [selected, setSelected] = useState<Set<ConsentKey>>(new Set(['POPIA_CONSENT']));
  const [message, setMessage]   = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [success, setSuccess]   = useState('');

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    const [reqRes, clientRes] = await Promise.all([
      supabase.from('consent_requests')
        .select('*')
        .eq('adviser_id', user.id)
        .order('created_at', { ascending: false }),
      supabase.from('clients').select('sa_id_number,full_name').eq('adviser_id', user.id),
    ]);

    setRequests((reqRes.data as ConsentRequest[]) || []);

    const map: Record<string, string> = {};
    ((clientRes.data || []) as { sa_id_number: string; full_name?: string }[])
      .forEach(c => { map[c.sa_id_number] = c.full_name || c.sa_id_number; });
    setClientMap(map);
    setLoading(false);
  }

  async function loadAudit(requestId: string) {
    if (auditMap[requestId]) { setExpandedId(expandedId === requestId ? null : requestId); return; }
    const { data } = await supabase
      .from('consent_audit_log')
      .select('id,action,actor_role,metadata,created_at')
      .eq('consent_request_id', requestId)
      .order('created_at', { ascending: true });
    setAuditMap(prev => ({ ...prev, [requestId]: (data as AuditRow[]) || [] }));
    setExpandedId(requestId);
  }

  function togglePermission(key: ConsentKey) {
    const type = CONSENT_TYPES.find(t => t.key === key);
    if (type?.required) return;
    setSelected(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  async function submit() {
    setError('');
    if (saId.trim().length !== 13 || !/^\d{13}$/.test(saId.trim())) {
      setError('SA ID must be exactly 13 digits.'); return;
    }
    if (selected.size === 0) { setError('Select at least one consent type.'); return; }
    setSubmitting(true);

    const { data: { user } } = await supabase.auth.getUser();
    const adviserName = user?.user_metadata?.full_name || user?.email || 'Your adviser';

    const { data: req, error: insertErr } = await supabase
      .from('consent_requests')
      .insert({
        sa_id_number: saId.trim(),
        adviser_id:   user?.id,
        adviser_name: adviserName,
        permissions:  Array.from(selected),
        message:      message.trim() || null,
        status:       'PENDING',
      })
      .select()
      .single();

    if (insertErr || !req) {
      setError(insertErr?.message || 'Failed to send request.');
      setSubmitting(false); return;
    }

    await supabase.from('consent_audit_log').insert({
      consent_request_id: req.id,
      sa_id_number:       saId.trim(),
      action:             'CREATED',
      actor_role:         'ADVISER',
      actor_id:           user?.id,
      metadata:           { permissions: Array.from(selected), adviser_name: adviserName },
    });

    setSubmitting(false);
    setShowForm(false);
    setSaId('');
    setMessage('');
    setSelected(new Set(['POPIA_CONSENT']));
    setSuccess('Auth request sent successfully.');
    setTimeout(() => setSuccess(''), 4000);
    load();
  }

  const pending  = requests.filter(r => r.status === 'PENDING');
  const history  = requests.filter(r => r.status !== 'PENDING');
  const displayed = tab === 'pending' ? pending : history;

  return (
    <div className="px-4 pt-6 pb-6 max-w-lg mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-white text-xl font-bold">Auth Requests</h1>
          <p className="text-[#4A6B5E] text-xs mt-0.5">
            {pending.length} pending · {history.length} completed
          </p>
        </div>
        <button
          onClick={() => { setShowForm(v => !v); setError(''); }}
          className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${
            showForm ? 'bg-[#2D4A3E] text-[#4A6B5E]' : 'bg-[#059669] text-white hover:bg-[#047857]'
          }`}
        >
          {showForm ? 'Cancel' : '+ New Request'}
        </button>
      </div>

      {/* Success toast */}
      {success && (
        <div className="mb-4 p-3 rounded-xl bg-[#059669]/10 border border-[#059669]/30 text-[#059669] text-xs font-semibold">
          ✓ {success}
        </div>
      )}

      {/* New request form */}
      {showForm && (
        <div className="card p-4 mb-5">
          <div className="text-[10px] font-bold uppercase tracking-widest text-[#4A6B5E] mb-4">New Consent Request</div>

          {/* SA ID */}
          <label className="block mb-3">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E] block mb-1">Client SA ID</span>
            <input
              type="text" inputMode="numeric" maxLength={13} placeholder="13-digit ID number"
              value={saId} onChange={e => setSaId(e.target.value.replace(/\D/g, '').slice(0, 13))}
              className="input"
            />
            {saId.length > 0 && clientMap[saId] && (
              <div className="mt-1 text-[#059669] text-[10px] font-semibold">✓ {clientMap[saId]}</div>
            )}
          </label>

          {/* Permission checkboxes */}
          <div className="mb-4">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E] block mb-2">Permissions Requested</span>
            <div className="space-y-2">
              {CONSENT_TYPES.map(ct => {
                const checked = selected.has(ct.key);
                return (
                  <button
                    key={ct.key}
                    onClick={() => togglePermission(ct.key)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      checked
                        ? 'border-[#059669]/40 bg-[#059669]/5'
                        : 'border-[#2D4A3E] bg-[#0F1E19]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`w-4 h-4 rounded flex-shrink-0 mt-0.5 flex items-center justify-center border ${
                        checked ? 'bg-[#059669] border-[#059669]' : 'border-[#2D4A3E]'
                      }`}>
                        {checked && <span className="text-white text-[10px] leading-none font-bold">✓</span>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-white text-xs font-semibold">{ct.label}</span>
                          {ct.required && (
                            <span className="text-[8px] font-bold text-[#D97706] bg-[#D97706]/10 px-1.5 py-0.5 rounded">REQUIRED</span>
                          )}
                        </div>
                        <div className="text-[#4A6B5E] text-[10px] mt-0.5 leading-relaxed">{ct.description}</div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional message */}
          <label className="block mb-4">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E] block mb-1">Note to client (optional)</span>
            <textarea
              rows={2} placeholder="e.g. Please review and accept before our meeting on Thursday."
              value={message} onChange={e => setMessage(e.target.value)}
              className="input resize-none text-xs"
            />
          </label>

          {error && (
            <div className="mb-3 text-[#DC2626] text-xs font-semibold">{error}</div>
          )}

          <button
            onClick={submit} disabled={submitting || saId.length !== 13}
            className="w-full py-3 rounded-xl text-sm font-bold bg-[#059669] text-white hover:bg-[#047857] transition-colors disabled:opacity-40"
          >
            {submitting ? 'Sending…' : 'Send Auth Request'}
          </button>
        </div>
      )}

      {/* Tab strip */}
      <div className="flex gap-1 mb-4 bg-[#1A2E26] rounded-xl p-1">
        {(['pending', 'history'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
              tab === t ? 'bg-[#059669] text-white' : 'text-[#4A6B5E] hover:text-white'
            }`}>
            {t === 'pending' ? `Pending${pending.length > 0 ? ` (${pending.length})` : ''}` : 'History'}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-24 card animate-pulse" />)}</div>
      ) : displayed.length === 0 ? (
        <div className="card p-12 text-center">
          <div className="text-4xl mb-3">🔐</div>
          <div className="text-white font-semibold text-sm mb-1">
            {tab === 'pending' ? 'No pending requests' : 'No completed requests yet'}
          </div>
          <div className="text-[#4A6B5E] text-xs">
            {tab === 'pending' ? 'Create a new request to send consent to a client.' : 'Completed requests will appear here.'}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map(req => {
            const sm = STATUS_META[req.status] || STATUS_META.PENDING;
            const clientName = clientMap[req.sa_id_number] || req.sa_id_number;
            const audit = auditMap[req.id];
            const isExpanded = expandedId === req.id;
            return (
              <div key={req.id} className="card overflow-hidden">
                <div className="p-4">
                  {/* Row 1: client + status */}
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <div className="text-white font-semibold text-sm">{clientName}</div>
                      <div className="text-[#4A6B5E] text-[10px] font-mono">{req.sa_id_number}</div>
                    </div>
                    <span className="text-[9px] font-bold px-2 py-1 rounded-full flex-shrink-0"
                      style={{ color: sm.color, background: sm.color + '18' }}>
                      {sm.label}
                    </span>
                  </div>

                  {/* Permissions chips */}
                  <div className="flex flex-wrap gap-1 mb-2">
                    {req.permissions.map(p => {
                      const ct = CONSENT_TYPES.find(c => c.key === p);
                      return (
                        <span key={p} className="text-[8px] font-semibold px-2 py-0.5 rounded-full bg-[#1A2E26] text-[#4A6B5E]">
                          {ct?.label || p}
                        </span>
                      );
                    })}
                  </div>

                  {/* Message */}
                  {req.message && (
                    <div className="text-[#4A6B5E] text-[10px] italic mb-2">"{req.message}"</div>
                  )}

                  {/* Client response note */}
                  {req.response_note && (
                    <div className="text-[10px] text-[#059669] bg-[#059669]/5 rounded-lg px-3 py-2 mb-2">
                      Client note: "{req.response_note}"
                    </div>
                  )}

                  {/* Dates */}
                  <div className="flex items-center justify-between">
                    <span className="text-[#2D4A3E] text-[9px]">Sent {fmt(req.created_at)}</span>
                    {req.responded_at && (
                      <span className="text-[#2D4A3E] text-[9px]">Responded {fmt(req.responded_at)}</span>
                    )}
                  </div>
                </div>

                {/* Audit trail toggle */}
                <button
                  onClick={() => loadAudit(req.id)}
                  className="w-full border-t border-[#2D4A3E] px-4 py-2 flex items-center justify-between hover:bg-[#0F1E19] transition-colors">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E]">Audit Trail</span>
                  <span className="text-[#4A6B5E] text-xs">{isExpanded ? '▲' : '▼'}</span>
                </button>

                {isExpanded && (
                  <div className="bg-[#0F1E19] px-4 py-3 space-y-2">
                    {!audit ? (
                      <div className="text-[#4A6B5E] text-[10px]">Loading…</div>
                    ) : audit.length === 0 ? (
                      <div className="text-[#4A6B5E] text-[10px]">No audit entries yet.</div>
                    ) : (
                      audit.map(a => (
                        <div key={a.id} className="flex items-start gap-3">
                          <div className="w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 bg-[#4A6B5E]" />
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-white text-[10px] font-semibold">{a.action}</span>
                              <span className="text-[#4A6B5E] text-[9px]">by {a.actor_role}</span>
                            </div>
                            <div className="text-[#2D4A3E] text-[9px]">{fmt(a.created_at)}</div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
