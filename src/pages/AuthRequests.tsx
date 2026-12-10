import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// ─── Rebuilt 2026-08-26 ──────────────────────────────────────────────────────
// This page previously assumed consent_requests held a bundled multi-permission
// POPIA-style consent (permissions: string[], sa_id_number, adviser_name,
// message, response_note) — none of those columns exist on the live table.
// The real schema (client_sa_id, request_type default 'DEBICHECK', insurer,
// product_type, monthly_premium, expires_at, notes) plus the one seeded row
// ("David Chen · Liberty · Life Cover · R1,450/mo · Debit order mandate for
// premium collection") make it unambiguous what this table actually is: a
// DebiCheck debit-order mandate authorization request, not a generic consent
// bundle. Rebuilt around that real shape instead of forcing a mismatched one.

type MandateRequest = {
  id: string;
  adviser_id: string;
  client_sa_id: string;
  client_name: string | null;
  request_type: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED';
  monthly_premium: number | null;
  insurer: string | null;
  product_type: string | null;
  notes: string | null;
  expires_at: string | null;
  created_at: string;
  responded_at: string | null;
};

type AuditRow = {
  id: string;
  action: string;
  performed_by: string;
  performed_by_role: string;
  created_at: string;
};

const STATUS_META: Record<string, { label: string; color: string }> = {
  PENDING:  { label: 'Pending',  color: '#D97706' },
  ACCEPTED: { label: 'Accepted', color: '#059669' },
  DECLINED: { label: 'Declined', color: '#DC2626' },
  EXPIRED:  { label: 'Expired',  color: '#4A6B5E' },
};

function fmt(iso?: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function fmtRand(n: number | null) {
  if (n == null) return '—';
  return 'R ' + n.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function addDays(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export default function AuthRequests() {
  const [tab, setTab]           = useState<'pending' | 'history'>('pending');
  const [requests, setRequests] = useState<MandateRequest[]>([]);
  const [auditMap, setAuditMap] = useState<Record<string, AuditRow[]>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saId, setSaId]         = useState('');
  const [clientName, setClientName] = useState<string | null>(null);
  const [insurer, setInsurer]   = useState('');
  const [productType, setProductType] = useState('');
  const [monthlyPremium, setMonthlyPremium] = useState('');
  const [expiresAt, setExpiresAt] = useState(addDays(10));
  const [notes, setNotes]       = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [success, setSuccess]   = useState('');
  const [respondingId, setRespondingId] = useState<string | null>(null);

  useEffect(() => { load(); }, []);

  // Resolve the client's name as the adviser types a valid SA ID — stored
  // directly on the request row (client_name) since consent_requests has no
  // FK/join to clients, only a plain text client_sa_id.
  useEffect(() => {
    if (saId.length !== 13) { setClientName(null); return; }
    let cancelled = false;
    supabase.from('clients').select('full_name').eq('sa_id_number', saId).maybeSingle()
      .then(({ data }) => { if (!cancelled) setClientName(data?.full_name ?? null); });
    return () => { cancelled = true; };
  }, [saId]);

  async function load() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    const { data } = await supabase
      .from('consent_requests')
      .select('*')
      .eq('adviser_id', user.id)
      .order('created_at', { ascending: false });
    setRequests((data as MandateRequest[]) || []);
    setLoading(false);
  }

  async function loadAudit(requestId: string) {
    if (auditMap[requestId]) { setExpandedId(expandedId === requestId ? null : requestId); return; }
    const { data } = await supabase
      .from('consent_audit_log')
      .select('id,action,performed_by,performed_by_role,created_at')
      .eq('consent_request_id', requestId)
      .order('created_at', { ascending: true });
    setAuditMap(prev => ({ ...prev, [requestId]: (data as AuditRow[]) || [] }));
    setExpandedId(requestId);
  }

  function resetForm() {
    setSaId(''); setClientName(null); setInsurer(''); setProductType('');
    setMonthlyPremium(''); setExpiresAt(addDays(10)); setNotes('');
  }

  async function submit() {
    setError('');
    if (saId.trim().length !== 13 || !/^\d{13}$/.test(saId.trim())) {
      setError('SA ID must be exactly 13 digits.'); return;
    }
    const premium = parseFloat(monthlyPremium);
    if (!monthlyPremium || isNaN(premium) || premium <= 0) {
      setError('Enter the monthly premium the debit order will collect.'); return;
    }
    if (!insurer.trim()) { setError('Select the insurer.'); return; }
    setSubmitting(true);

    const { data: { user } } = await supabase.auth.getUser();

    const { data: req, error: insertErr } = await supabase
      .from('consent_requests')
      .insert({
        adviser_id:      user?.id,
        client_sa_id:    saId.trim(),
        client_name:     clientName,
        request_type:    'DEBICHECK',
        status:          'PENDING',
        monthly_premium: premium,
        insurer:         insurer.trim(),
        product_type:    productType.trim() || null,
        notes:           notes.trim() || null,
        expires_at:      expiresAt ? new Date(expiresAt).toISOString() : null,
      })
      .select()
      .single();

    if (insertErr || !req) {
      setError(insertErr?.message || 'Failed to send request.');
      setSubmitting(false); return;
    }

    await supabase.from('consent_audit_log').insert({
      consent_request_id: req.id,
      action:              'CREATED',
      performed_by:        (user?.user_metadata?.full_name as string) || user?.email || 'Adviser',
      performed_by_role:   'adviser',
      metadata:            { insurer, product_type: productType, monthly_premium: premium },
    });

    setSubmitting(false);
    setShowForm(false);
    resetForm();
    setSuccess('DebiCheck mandate request sent.');
    setTimeout(() => setSuccess(''), 4000);
    load();
  }

  // An adviser can also record how a client responded outside the portal
  // (e.g. verbally confirmed, or declined over the phone) — same real-world
  // gap the Disclosure tab's consent logging covers for data-sharing consent.
  async function recordResponse(req: MandateRequest, status: 'ACCEPTED' | 'DECLINED') {
    setRespondingId(req.id);
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from('consent_requests')
      .update({ status, responded_at: new Date().toISOString() })
      .eq('id', req.id);
    await supabase.from('consent_audit_log').insert({
      consent_request_id: req.id,
      action:              status,
      performed_by:        (user?.user_metadata?.full_name as string) || user?.email || 'Adviser',
      performed_by_role:   'adviser',
      metadata:            { recorded_manually: true },
    });
    setRespondingId(null);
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
          <h1 className="text-white text-xl font-bold">DebiCheck Mandate Requests</h1>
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

      {success && (
        <div className="mb-4 p-3 rounded-xl bg-[#059669]/10 border border-[#059669]/30 text-[#059669] text-xs font-semibold">
          ✓ {success}
        </div>
      )}

      {showForm && (
        <div className="card p-4 mb-5">
          <div className="text-[10px] font-bold uppercase tracking-widest text-[#4A6B5E] mb-1">New DebiCheck Mandate Request</div>
          <p className="text-[#4A6B5E] text-[10px] mb-4 leading-relaxed">
            Asks the client to bank-authenticate a debit order mandate for premium collection on a specific policy. This is a real, authenticated instruction to their bank — not a general consent form.
          </p>

          <label className="block mb-3">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E] block mb-1">Client SA ID</span>
            <input
              type="text" inputMode="numeric" maxLength={13} placeholder="13-digit ID number"
              value={saId} onChange={e => setSaId(e.target.value.replace(/\D/g, '').slice(0, 13))}
              className="input"
            />
            {saId.length === 13 && clientName && (
              <div className="mt-1 text-[#059669] text-[10px] font-semibold">✓ {clientName}</div>
            )}
            {saId.length === 13 && !clientName && (
              <div className="mt-1 text-[#D97706] text-[10px]">No client found with this SA ID — request will still be sent.</div>
            )}
          </label>

          <div className="grid grid-cols-2 gap-3 mb-3">
            <label className="block">
              <span className="text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E] block mb-1">Insurer</span>
              <input type="text" placeholder="e.g. Liberty" value={insurer} onChange={e => setInsurer(e.target.value)} className="input" />
            </label>
            <label className="block">
              <span className="text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E] block mb-1">Product</span>
              <input type="text" placeholder="e.g. Life Cover" value={productType} onChange={e => setProductType(e.target.value)} className="input" />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4">
            <label className="block">
              <span className="text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E] block mb-1">Monthly Premium (R)</span>
              <input type="number" min="0" step="0.01" placeholder="e.g. 1450" value={monthlyPremium} onChange={e => setMonthlyPremium(e.target.value)} className="input" />
            </label>
            <label className="block">
              <span className="text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E] block mb-1">Expires</span>
              <input type="date" value={expiresAt} onChange={e => setExpiresAt(e.target.value)} className="input" />
            </label>
          </div>

          <label className="block mb-4">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#4A6B5E] block mb-1">Notes (optional)</span>
            <textarea
              rows={2} placeholder="e.g. First premium collects on the 1st, thereafter the 25th."
              value={notes} onChange={e => setNotes(e.target.value)}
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
            {submitting ? 'Sending…' : 'Send Mandate Request'}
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
          <div className="text-4xl mb-3">🏦</div>
          <div className="text-white font-semibold text-sm mb-1">
            {tab === 'pending' ? 'No pending requests' : 'No completed requests yet'}
          </div>
          <div className="text-[#4A6B5E] text-xs">
            {tab === 'pending' ? 'Create a new request to authorise a debit order mandate.' : 'Completed requests will appear here.'}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map(req => {
            const sm = STATUS_META[req.status] || STATUS_META.PENDING;
            const audit = auditMap[req.id];
            const isExpanded = expandedId === req.id;
            return (
              <div key={req.id} className="card overflow-hidden">
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <div className="text-white font-semibold text-sm">{req.client_name || 'Unnamed client'}</div>
                      <div className="text-[#4A6B5E] text-[10px] font-mono">{req.client_sa_id}</div>
                    </div>
                    <span className="text-[9px] font-bold px-2 py-1 rounded-full flex-shrink-0"
                      style={{ color: sm.color, background: sm.color + '18' }}>
                      {sm.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1 mb-2">
                    {req.insurer && <span className="text-[8px] font-semibold px-2 py-0.5 rounded-full bg-[#1A2E26] text-[#4A6B5E]">{req.insurer}</span>}
                    {req.product_type && <span className="text-[8px] font-semibold px-2 py-0.5 rounded-full bg-[#1A2E26] text-[#4A6B5E]">{req.product_type}</span>}
                    <span className="text-[8px] font-semibold px-2 py-0.5 rounded-full bg-[#059669]/10 text-[#059669]">{fmtRand(req.monthly_premium)}/mo</span>
                  </div>

                  {req.notes && (
                    <div className="text-[#4A6B5E] text-[10px] italic mb-2">"{req.notes}"</div>
                  )}

                  <div className="flex items-center justify-between">
                    <span className="text-[#2D4A3E] text-[9px]">Sent {fmt(req.created_at)}{req.expires_at ? ` · expires ${fmt(req.expires_at)}` : ''}</span>
                    {req.responded_at && (
                      <span className="text-[#2D4A3E] text-[9px]">Responded {fmt(req.responded_at)}</span>
                    )}
                  </div>

                  {req.status === 'PENDING' && (
                    <div className="grid grid-cols-2 gap-2 mt-3">
                      <button
                        disabled={respondingId === req.id}
                        onClick={() => recordResponse(req, 'DECLINED')}
                        className="py-2 rounded-lg text-xs font-bold border border-[#DC2626]/30 text-[#DC2626] bg-[#DC2626]/5 hover:bg-[#DC2626]/10 transition-colors disabled:opacity-40"
                      >
                        Record decline
                      </button>
                      <button
                        disabled={respondingId === req.id}
                        onClick={() => recordResponse(req, 'ACCEPTED')}
                        className="py-2 rounded-lg text-xs font-bold bg-[#059669] text-white hover:bg-[#047857] transition-colors disabled:opacity-40"
                      >
                        {respondingId === req.id ? 'Saving…' : 'Record acceptance'}
                      </button>
                    </div>
                  )}
                </div>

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
                              <span className="text-[#4A6B5E] text-[9px]">by {a.performed_by_role}</span>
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
