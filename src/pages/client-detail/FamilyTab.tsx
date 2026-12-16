import { useEffect, useState } from 'react';
import type { FamilyMember } from './types';
import { supabase } from '../../lib/supabase';

function age(dob: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  const today = new Date();
  let a = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) a--;
  return a;
}

type IceLink = {
  id: string;
  beneficiary_sa_id: string;
  relationship: string | null;
  verified_at: string | null;
  ice_snapshot: Record<string, unknown> | null;
};

type Props = {
  family: FamilyMember[];
  clientSaId: string;
  clientName: string;
  adviserName: string;
};

const EMPTY_ICE_FORM = { beneficiary_sa_id: '', relationship: 'Spouse', ice_note: '' };
const RELATIONSHIPS = ['Spouse', 'Partner', 'Child', 'Parent', 'Sibling', 'Other'];

export default function FamilyTab({ family, clientSaId, clientName, adviserName }: Props) {
  const beneficiaries = family.filter(f => f.is_beneficiary);

  const [iceLinks, setIceLinks] = useState<IceLink[]>([]);
  const [iceLoading, setIceLoading] = useState(true);
  const [iceForm, setIceForm] = useState(EMPTY_ICE_FORM);
  const [iceFormOpen, setIceFormOpen] = useState(false);
  const [iceSaving, setIceSaving] = useState(false);
  const [iceError, setIceError] = useState('');

  useEffect(() => {
    if (!clientSaId) return;
    supabase
      .from('beneficiary_ice_links')
      .select('id,beneficiary_sa_id,relationship,verified_at,ice_snapshot')
      .eq('policyholder_sa_id', clientSaId)
      .then(({ data }) => {
        setIceLinks((data as IceLink[]) || []);
        setIceLoading(false);
      });
  }, [clientSaId]);

  async function grantIceAccess() {
    if (!iceForm.beneficiary_sa_id.trim()) {
      setIceError('Enter the beneficiary\'s SA ID number.');
      return;
    }
    setIceSaving(true);
    setIceError('');
    try {
      // Fetch adviser contact from adviser_profiles for the snapshot
      const { data: ap } = await supabase
        .from('adviser_profiles')
        .select('display_name,phone,email,whatsapp_number')
        .maybeSingle();

      const snapshot = {
        policyholder_name: clientName,
        adviser_name: ap?.display_name ?? adviserName,
        adviser_phone: ap?.phone ?? null,
        adviser_whatsapp: ap?.whatsapp_number ?? ap?.phone ?? null,
        adviser_email: ap?.email ?? null,
        policies: [],
        claim_steps: [
          'Contact your adviser immediately via WhatsApp or phone',
          'Notify the relevant insurer(s) of the claim event',
          'Obtain a certified copy of the death/disability certificate',
          'Your adviser will compile and submit the claim on your behalf',
          'Provide your bank account details for the claim payout',
        ],
        ice_note: iceForm.ice_note.trim() || null,
      };

      const { data, error } = await supabase
        .from('beneficiary_ice_links')
        .upsert({
          policyholder_sa_id: clientSaId,
          beneficiary_sa_id: iceForm.beneficiary_sa_id.trim(),
          relationship: iceForm.relationship,
          verified_at: new Date().toISOString(),
          ice_snapshot: snapshot,
        }, { onConflict: 'policyholder_sa_id,beneficiary_sa_id' })
        .select('id,beneficiary_sa_id,relationship,verified_at,ice_snapshot')
        .single();

      if (error) throw error;
      setIceLinks(prev => {
        const existing = prev.findIndex(l => l.beneficiary_sa_id === iceForm.beneficiary_sa_id.trim());
        if (existing >= 0) {
          const updated = [...prev];
          updated[existing] = data as IceLink;
          return updated;
        }
        return [...prev, data as IceLink];
      });
      setIceFormOpen(false);
      setIceForm(EMPTY_ICE_FORM);
    } catch (err: unknown) {
      setIceError(err instanceof Error ? err.message : 'Failed to grant access.');
    } finally {
      setIceSaving(false);
    }
  }

  async function revokeIceAccess(id: string) {
    await supabase.from('beneficiary_ice_links').delete().eq('id', id);
    setIceLinks(prev => prev.filter(l => l.id !== id));
  }

  if (family.length === 0) {
    return (
      <div className="card p-8 text-center">
        <div className="text-3xl mb-2">👨‍👩‍👧</div>
        <div className="text-white font-semibold text-sm">No family members on record</div>
        <div className="text-[#4A6B5E] text-xs mt-1">The client can add dependants and beneficiaries from Covey's "My Family &amp; Beneficiaries" page.</div>
      </div>
    );
  }

  return (
    <>
      <div className="card p-4 mb-3">
        <div className="label mb-3">Family Members · {family.length}</div>
        <div className="space-y-0">
          {family.map(f => (
            <div key={f.id} className="py-2.5 border-b border-[#2D4A3E] last:border-0">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-white text-sm font-semibold truncate">{f.full_name}</div>
                  <div className="text-[#4A6B5E] text-xs mt-0.5">
                    {f.relationship}
                    {age(f.date_of_birth) !== null && ` · Age ${age(f.date_of_birth)}`}
                    {f.date_of_birth && ` · ${new Date(f.date_of_birth).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}`}
                  </div>
                </div>
                {f.is_beneficiary && (
                  <span className="flex-shrink-0 text-[9px] font-bold px-2 py-0.5 rounded-full"
                    style={{ background: 'rgba(52,211,153,0.12)', color: '#34D399', border: '1px solid rgba(52,211,153,0.25)' }}>
                    Beneficiary
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card p-4 mb-3">
        <div className="label mb-3">Nominated Beneficiaries · {beneficiaries.length}</div>
        {beneficiaries.length === 0 ? (
          <p className="text-[#4A6B5E] text-xs">No beneficiaries nominated yet.</p>
        ) : (
          <div className="space-y-0">
            {beneficiaries.map(b => (
              <div key={b.id} className="flex items-center justify-between py-2 border-b border-[#2D4A3E] last:border-0">
                <span className="text-white text-sm">{b.full_name}</span>
                <span className="text-[#4A6B5E] text-xs">{b.relationship}</span>
              </div>
            ))}
          </div>
        )}
        <p className="text-[#4A6B5E] text-[10px] mt-3 leading-relaxed">
          Client-entered on Covey — informational for planning purposes, not a binding legal beneficiary
          nomination on any policy. Formal nominations are made through each product provider directly.
        </p>
      </div>

      {/* ICE File Access */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="label">ICE File Access</div>
          {!iceFormOpen && (
            <button
              onClick={() => { setIceFormOpen(true); setIceError(''); }}
              className="text-xs font-semibold px-3 py-1 rounded-xl"
              style={{ background: 'rgba(52,211,153,0.12)', color: '#34D399' }}>
              + Grant Access
            </button>
          )}
        </div>

        {iceFormOpen && (
          <div className="rounded-xl p-3 mb-3 space-y-2.5" style={{ background: 'rgba(52,211,153,0.05)', border: '1px solid rgba(52,211,153,0.15)' }}>
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: '#34D399' }}>
              Grant Beneficiary ICE Access
            </div>
            <div>
              <label className="block text-xs mb-1 text-[#4A6B5E]">Beneficiary SA ID Number</label>
              <input
                value={iceForm.beneficiary_sa_id}
                onChange={e => setIceForm(f => ({ ...f, beneficiary_sa_id: e.target.value }))}
                placeholder="e.g. 8901234567890"
                maxLength={13}
                className="w-full px-3 py-2 rounded-xl text-sm border outline-none focus:ring-1 focus:ring-emerald-500"
                style={{ borderColor: '#2D4A3E', background: '#0D1F19', color: 'white' }}
              />
            </div>
            <div>
              <label className="block text-xs mb-1 text-[#4A6B5E]">Relationship to policyholder</label>
              <select
                value={iceForm.relationship}
                onChange={e => setIceForm(f => ({ ...f, relationship: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl text-sm border outline-none focus:ring-1 focus:ring-emerald-500"
                style={{ borderColor: '#2D4A3E', background: '#0D1F19', color: 'white' }}>
                {RELATIONSHIPS.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs mb-1 text-[#4A6B5E]">Personal note (optional)</label>
              <textarea
                value={iceForm.ice_note}
                onChange={e => setIceForm(f => ({ ...f, ice_note: e.target.value }))}
                placeholder="e.g. Contact John before the insurer. Policy documents are in the home safe."
                rows={2}
                className="w-full px-3 py-2 rounded-xl text-sm border outline-none focus:ring-1 focus:ring-emerald-500 resize-none"
                style={{ borderColor: '#2D4A3E', background: '#0D1F19', color: 'white' }}
              />
            </div>
            {iceError && <div className="text-xs" style={{ color: '#F87171' }}>{iceError}</div>}
            <div className="flex gap-2">
              <button onClick={() => { setIceFormOpen(false); setIceForm(EMPTY_ICE_FORM); setIceError(''); }}
                className="flex-1 py-2 rounded-xl text-xs font-semibold text-[#4A6B5E]"
                style={{ background: 'rgba(255,255,255,0.05)' }}>
                Cancel
              </button>
              <button onClick={grantIceAccess} disabled={iceSaving || !iceForm.beneficiary_sa_id.trim()}
                className="flex-1 py-2 rounded-xl text-xs font-bold disabled:opacity-50"
                style={{ background: '#34D399', color: '#0D1F19' }}>
                {iceSaving ? 'Granting…' : 'Grant ICE Access'}
              </button>
            </div>
          </div>
        )}

        {iceLoading ? (
          <div className="text-[#4A6B5E] text-xs">Loading…</div>
        ) : iceLinks.length === 0 ? (
          <div className="text-[#4A6B5E] text-xs leading-relaxed">
            No beneficiaries have been granted ICE file access yet. When you grant access,
            the beneficiary can view emergency contact and claim details on Covey.
          </div>
        ) : (
          <div className="space-y-2">
            {iceLinks.map(link => (
              <div key={link.id} className="flex items-center justify-between py-2.5 border-b border-[#2D4A3E] last:border-0">
                <div>
                  <div className="text-white text-sm font-mono">{link.beneficiary_sa_id}</div>
                  <div className="text-[#4A6B5E] text-[10px] mt-0.5">
                    {link.relationship ?? 'Beneficiary'}
                    {link.verified_at && ` · Granted ${new Date(link.verified_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}`}
                  </div>
                </div>
                <button
                  onClick={() => revokeIceAccess(link.id)}
                  className="text-[10px] px-2.5 py-1 rounded-xl font-semibold"
                  style={{ background: 'rgba(248,113,113,0.1)', color: '#F87171' }}>
                  Revoke
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
