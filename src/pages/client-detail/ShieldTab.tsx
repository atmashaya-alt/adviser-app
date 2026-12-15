import { useEffect, useState, useRef } from 'react';
import { supabase } from '../../lib/supabase';

type ShieldRequest = {
  id: string;
  request_type: string;
  sub_type: string | null;
  message: string | null;
  status: 'open' | 'in_progress' | 'resolved';
  created_at: string;
  resolved_at?: string | null;
};

type Policy = {
  id: string;
  insurer: string | null;
  product_type: string | null;
  policy_number: string | null;
  monthly_premium: number | null;
};

type Beneficiary = {
  id: string;
  beneficiary_name: string;
  relationship: string | null;
  percentage: number | null;
  contact_number: string | null;
  policy_number: string | null;
};

const REQUEST_LABELS: Record<string, string> = {
  update_beneficiaries: 'Update Beneficiaries',
  update_will: 'Update Will',
  review_cover: 'Review Cover',
  add_policy: 'Add Policy',
  report_death: 'Report Death',
  report_incapacity: 'Report Incapacity',
  claim_assistance: 'Claim Assistance',
  document_request: 'Document Request',
  adviser_callback: 'Adviser Callback',
  emergency_contact: 'Emergency Contact',
  policy_query: 'Policy Query',
  general: 'General Enquiry',
};

const PRODUCT_TYPES = [
  'LIFE','DISABILITY','DREAD_DISEASE','INCOME_PROTECTION',
  'RETIREMENT','INVESTMENT','SAVINGS','TAX',
];

const STATUS_SEQUENCE: ShieldRequest['status'][] = ['open', 'in_progress', 'resolved'];

function StatusPill({ status }: { status: ShieldRequest['status'] }) {
  if (status === 'open') return (
    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: '#78350F20', color: '#FBBF24', border: '1px solid #FBBF2440' }}>Open</span>
  );
  if (status === 'in_progress') return (
    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: '#1D3B6E20', color: '#60A5FA', border: '1px solid #60A5FA40' }}>In Progress</span>
  );
  return (
    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: '#05966920', color: '#34D399', border: '1px solid #34D39940' }}>Resolved</span>
  );
}

export default function ShieldTab({
  clientSaId,
  clientId,
  willDocumentUrl,
}: {
  clientSaId: string;
  clientId: string;
  willDocumentUrl?: string | null;
}) {
  const [requests,     setRequests]     = useState<ShieldRequest[]>([]);
  const [policies,     setPolicies]     = useState<Policy[]>([]);
  const [beneficiaries,setBeneficiaries]= useState<Beneficiary[]>([]);
  const [willUrl,      setWillUrl]      = useState<string | null>(willDocumentUrl ?? null);
  const [loading,      setLoading]      = useState(true);
  const [updatingId,   setUpdatingId]   = useState<string | null>(null);

  // Add policy modal
  const [showAddPolicy, setShowAddPolicy] = useState(false);
  const [policyForm, setPolicyForm] = useState({ insurer: '', product_type: 'LIFE', policy_number: '', monthly_premium: '' });
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Add beneficiary modal: keyed by policy id
  const [addBenefPolicyId, setAddBenefPolicyId] = useState<string | null>(null);
  const [addBenefPolicyNumber, setAddBenefPolicyNumber] = useState<string | null>(null);
  const [benefForm, setBenefForm] = useState({ beneficiary_name: '', relationship: '', percentage: '', contact_number: '' });
  const [savingBenef, setSavingBenef] = useState(false);

  // Will upload
  const [uploadingWill, setUploadingWill] = useState(false);
  const willInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { load(); }, [clientSaId, clientId]);

  async function load() {
    setLoading(true);
    const [reqRes, polRes] = await Promise.all([
      supabase.from('shield_requests').select('*').eq('client_sa_id', clientSaId).order('created_at', { ascending: false }),
      supabase.from('existing_cover').select('*').eq('client_id', clientId),
    ]);
    const pols = (polRes.data as Policy[]) || [];
    setPolicies(pols);
    setRequests((reqRes.data as ShieldRequest[]) || []);
    if (pols.length > 0) {
      const pNums = pols.map(p => p.policy_number).filter(Boolean) as string[];
      if (pNums.length > 0) {
        const { data: benData } = await supabase
          .from('policy_beneficiaries')
          .select('*')
          .in('policy_number', pNums);
        setBeneficiaries((benData as Beneficiary[]) || []);
      }
    }
    setLoading(false);
  }

  async function updateRequestStatus(req: ShieldRequest, newStatus: ShieldRequest['status']) {
    setUpdatingId(req.id);
    const { data: { user } } = await supabase.auth.getUser();
    const patch: Record<string, unknown> = { status: newStatus };
    if (newStatus === 'resolved') {
      patch.resolved_at = new Date().toISOString();
      patch.resolved_by = user?.id ?? null;
    }
    await supabase.from('shield_requests').update(patch).eq('id', req.id);
    setRequests(rs => rs.map(r => r.id === req.id ? { ...r, ...patch } as ShieldRequest : r));
    setUpdatingId(null);
  }

  async function addPolicy() {
    if (!policyForm.insurer.trim() || !policyForm.policy_number.trim()) return;
    setSavingPolicy(true);
    await supabase.from('existing_cover').insert({
      client_id: clientId,
      insurer: policyForm.insurer,
      product_type: policyForm.product_type,
      policy_number: policyForm.policy_number,
      monthly_premium: policyForm.monthly_premium ? parseFloat(policyForm.monthly_premium) : null,
    });
    setSavingPolicy(false);
    setShowAddPolicy(false);
    setPolicyForm({ insurer: '', product_type: 'LIFE', policy_number: '', monthly_premium: '' });
    load();
  }

  async function addBeneficiary() {
    if (!benefForm.beneficiary_name.trim() || !addBenefPolicyNumber) return;
    setSavingBenef(true);
    await supabase.from('policy_beneficiaries').insert({
      policy_number: addBenefPolicyNumber,
      client_id: clientId,
      beneficiary_name: benefForm.beneficiary_name,
      relationship: benefForm.relationship || null,
      percentage: benefForm.percentage ? parseFloat(benefForm.percentage) : null,
      contact_number: benefForm.contact_number || null,
    });
    setSavingBenef(false);
    setAddBenefPolicyId(null);
    setAddBenefPolicyNumber(null);
    setBenefForm({ beneficiary_name: '', relationship: '', percentage: '', contact_number: '' });
    load();
  }

  async function uploadWill(file: File) {
    setUploadingWill(true);
    const path = `${clientId}/will_${Date.now()}_${file.name}`;
    const { error: upErr } = await supabase.storage.from('documents').upload(path, file, { upsert: true });
    if (!upErr) {
      const { data: urlData } = supabase.storage.from('documents').getPublicUrl(path);
      const publicUrl = urlData.publicUrl;
      await supabase.from('clients').update({ will_document_url: publicUrl }).eq('id', clientId);
      setWillUrl(publicUrl);
    }
    setUploadingWill(false);
  }

  if (loading) return (
    <div className="space-y-2">
      {[1,2,3].map(i => <div key={i} className="h-14 card animate-pulse" />)}
    </div>
  );

  return (
    <div className="space-y-5">

      {/* ── Shield Requests ────────────────────────────────── */}
      <div>
        <div className="label mb-2">Shield Requests</div>
        {requests.length === 0 ? (
          <div className="card p-5 text-center text-[#4A6B5E] text-sm">No shield requests yet</div>
        ) : (
          <div className="space-y-2">
            {requests.map(req => (
              <div key={req.id} className="card p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-white text-sm font-semibold leading-snug">
                      {REQUEST_LABELS[req.request_type] || req.request_type}
                    </div>
                    {req.sub_type && (
                      <div className="text-[#4A6B5E] text-xs mt-0.5">{req.sub_type}</div>
                    )}
                    {req.message && (
                      <div className="text-white/60 text-xs mt-1 leading-relaxed">{req.message}</div>
                    )}
                    <div className="text-[#4A6B5E] text-[10px] mt-1">
                      {new Date(req.created_at).toLocaleDateString('en-ZA', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                    <StatusPill status={req.status} />
                    {req.status !== 'resolved' && (
                      <select
                        disabled={updatingId === req.id}
                        value={req.status}
                        onChange={e => updateRequestStatus(req, e.target.value as ShieldRequest['status'])}
                        className="text-[10px] px-1.5 py-0.5 rounded focus:outline-none"
                        style={{ background: '#1A2E26', border: '1px solid #2D4A3E', color: '#94A3B8' }}
                      >
                        {STATUS_SEQUENCE.map(s => (
                          <option key={s} value={s} style={{ background: '#1A2E26', color: 'white' }}>
                            {s === 'open' ? 'Open' : s === 'in_progress' ? 'In Progress' : 'Resolved'}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Will Document ──────────────────────────────────── */}
      <div>
        <div className="label mb-2">Will Document</div>
        <div className="card p-3 flex items-center gap-3">
          {willUrl ? (
            <a
              href={willUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg"
              style={{ background: '#05966920', color: '#34D399', border: '1px solid #34D39930' }}
            >
              View Will ↗
            </a>
          ) : (
            <span className="text-xs text-[#4A6B5E] italic">No will document on file</span>
          )}
          <button
            onClick={() => willInputRef.current?.click()}
            disabled={uploadingWill}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg disabled:opacity-40"
            style={{ background: '#1A2E26', color: 'rgba(255,255,255,0.65)', border: '1px solid #2D4A3E' }}
          >
            {uploadingWill ? 'Uploading…' : willUrl ? 'Replace Will' : 'Upload Will'}
          </button>
          <input
            ref={willInputRef}
            type="file"
            accept=".pdf,.doc,.docx"
            className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) uploadWill(f); }}
          />
        </div>
      </div>

      {/* ── Policies & Beneficiaries ────────────────────────── */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="label">Policies &amp; Beneficiaries</div>
          <button
            onClick={() => setShowAddPolicy(s => !s)}
            className="text-xs font-semibold px-3 py-1 bg-[#059669] text-white rounded-lg hover:bg-[#047857]"
          >
            + Add Policy
          </button>
        </div>

        {showAddPolicy && (
          <div className="card p-3 mb-3 space-y-2">
            <div className="text-xs font-semibold text-white/70 mb-1">New Policy</div>
            <input
              value={policyForm.insurer}
              onChange={e => setPolicyForm({ ...policyForm, insurer: e.target.value })}
              placeholder="Insurer *"
              className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none"
            />
            <select
              value={policyForm.product_type}
              onChange={e => setPolicyForm({ ...policyForm, product_type: e.target.value })}
              className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none"
            >
              {PRODUCT_TYPES.map(t => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
            </select>
            <input
              value={policyForm.policy_number}
              onChange={e => setPolicyForm({ ...policyForm, policy_number: e.target.value })}
              placeholder="Policy number *"
              className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none"
            />
            <input
              type="number"
              value={policyForm.monthly_premium}
              onChange={e => setPolicyForm({ ...policyForm, monthly_premium: e.target.value })}
              placeholder="Monthly premium (R)"
              className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none"
            />
            <div className="flex gap-2 justify-end">
              <button onClick={() => setShowAddPolicy(false)} className="text-xs text-[#4A6B5E] border border-[#2D4A3E] rounded-lg px-3 py-1.5">Cancel</button>
              <button
                onClick={addPolicy}
                disabled={savingPolicy || !policyForm.insurer.trim() || !policyForm.policy_number.trim()}
                className="text-xs bg-[#059669] text-white rounded-lg px-3 py-1.5 font-semibold disabled:opacity-40"
              >
                {savingPolicy ? '…' : 'Save'}
              </button>
            </div>
          </div>
        )}

        {policies.length === 0 ? (
          <div className="card p-5 text-center text-[#4A6B5E] text-sm">No policies on file</div>
        ) : (
          <div className="space-y-3">
            {policies.map(pol => {
              const polBenefs = beneficiaries.filter(b => b.policy_number === pol.policy_number);
              const isAddingBenef = addBenefPolicyId === pol.id;
              return (
                <div key={pol.id} className="card overflow-hidden">
                  {/* Policy header */}
                  <div className="p-3 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-white text-sm font-semibold">{pol.insurer || 'Unknown Insurer'}</div>
                        <div className="text-[#4A6B5E] text-xs mt-0.5">
                          {pol.product_type?.replace(/_/g, ' ')} {pol.policy_number ? `· ${pol.policy_number}` : ''}
                        </div>
                      </div>
                      {pol.monthly_premium != null && (
                        <div className="text-[#34D399] text-sm font-bold flex-shrink-0">
                          R{pol.monthly_premium.toLocaleString('en-ZA', { minimumFractionDigits: 2 })}<span className="text-[10px] font-normal text-[#4A6B5E]">/mo</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Beneficiaries */}
                  <div className="border-t border-[#2D4A3E] px-3 py-2">
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-[#4A6B5E]">Beneficiaries</div>
                      <button
                        onClick={() => {
                          setAddBenefPolicyId(isAddingBenef ? null : pol.id);
                          setAddBenefPolicyNumber(isAddingBenef ? null : pol.policy_number);
                          setBenefForm({ beneficiary_name: '', relationship: '', percentage: '', contact_number: '' });
                        }}
                        className="text-[10px] px-2 py-0.5 rounded font-semibold"
                        style={{ background: '#05966920', color: '#34D399', border: '1px solid #34D39930' }}
                      >
                        + Add
                      </button>
                    </div>

                    {isAddingBenef && (
                      <div className="space-y-1.5 mb-2 p-2 rounded-xl" style={{ background: '#111E18', border: '1px solid #2D4A3E' }}>
                        <input
                          value={benefForm.beneficiary_name}
                          onChange={e => setBenefForm({ ...benefForm, beneficiary_name: e.target.value })}
                          placeholder="Full name *"
                          className="w-full bg-transparent border border-[#2D4A3E] text-white text-xs px-2 py-1.5 rounded-lg focus:outline-none"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            value={benefForm.relationship}
                            onChange={e => setBenefForm({ ...benefForm, relationship: e.target.value })}
                            placeholder="Relationship"
                            className="bg-transparent border border-[#2D4A3E] text-white text-xs px-2 py-1.5 rounded-lg focus:outline-none"
                          />
                          <input
                            type="number" min="0" max="100"
                            value={benefForm.percentage}
                            onChange={e => setBenefForm({ ...benefForm, percentage: e.target.value })}
                            placeholder="% share"
                            className="bg-transparent border border-[#2D4A3E] text-white text-xs px-2 py-1.5 rounded-lg focus:outline-none"
                          />
                        </div>
                        <input
                          value={benefForm.contact_number}
                          onChange={e => setBenefForm({ ...benefForm, contact_number: e.target.value })}
                          placeholder="Contact number"
                          className="w-full bg-transparent border border-[#2D4A3E] text-white text-xs px-2 py-1.5 rounded-lg focus:outline-none"
                        />
                        <div className="flex gap-1.5 justify-end">
                          <button onClick={() => { setAddBenefPolicyId(null); setAddBenefPolicyNumber(null); }}
                            className="text-[10px] text-[#4A6B5E] border border-[#2D4A3E] rounded px-2 py-1">Cancel</button>
                          <button
                            onClick={addBeneficiary}
                            disabled={savingBenef || !benefForm.beneficiary_name.trim()}
                            className="text-[10px] bg-[#059669] text-white rounded px-2 py-1 font-semibold disabled:opacity-40"
                          >
                            {savingBenef ? '…' : 'Save'}
                          </button>
                        </div>
                      </div>
                    )}

                    {polBenefs.length === 0 && !isAddingBenef ? (
                      <div className="text-xs text-[#4A6B5E] italic py-1">No beneficiaries recorded</div>
                    ) : (
                      <div className="space-y-1">
                        {polBenefs.map(b => (
                          <div key={b.id} className="flex items-center justify-between gap-2 py-1">
                            <div className="min-w-0 flex-1">
                              <div className="text-white text-xs font-medium truncate">{b.beneficiary_name}</div>
                              {(b.relationship || b.contact_number) && (
                                <div className="text-[#4A6B5E] text-[10px]">
                                  {[b.relationship, b.contact_number].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </div>
                            {b.percentage != null && (
                              <span className="text-xs font-bold text-[#C9A96E] flex-shrink-0">{b.percentage}%</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
