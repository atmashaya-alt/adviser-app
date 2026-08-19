import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Row, Section } from './shared';
import type { Client, RefEvent } from './types';

const PROVINCES    = ['Eastern Cape','Free State','Gauteng','KwaZulu-Natal','Limpopo','Mpumalanga','Northern Cape','North West','Western Cape'];
const LEAD_SOURCES = ['Referral','Social Media','Cold Call','Walk In','Website','WhatsApp Campaign','Existing Client','Corporate','Other'];
const INSURERS     = ['Discovery Life','Momentum','Old Mutual','Sanlam','Liberty','Hollard','FNB Life','Nedgroup Life','African Unity','BrightRock','Other'];
const STATUSES     = ['LEAD','ACTIVE','INACTIVE','LAPSED','CANCELLED'];

interface ProfileTabProps {
  client: Client;
  saId: string;
  refEvents: RefEvent[];
  onClientSaved: (updated: Partial<Client>) => void;
}

export default function ProfileTab({ client, saId, refEvents, onClientSaved }: ProfileTabProps) {
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileSaving,  setProfileSaving]  = useState(false);
  const [profileForm,    setProfileForm]    = useState({
    full_name:       client.full_name       || '',
    phone_number:    client.phone_number    || '',
    email:           client.email           || '',
    date_of_birth:   client.date_of_birth   || '',
    province:        client.province        || '',
    employer:        client.employer        || '',
    adviser_name:    client.adviser_name    || '',
    lead_source:     client.lead_source     || '',
    insurer:         client.insurer         || '',
    product:         client.product         || '',
    monthly_premium: client.monthly_premium != null ? String(client.monthly_premium) : '',
    status:          client.status          || '',
    next_review_date: client.next_review_date || '',
  });

  async function saveProfile() {
    if (!saId) return;
    setProfileSaving(true);
    const payload: Record<string, string | number | null> = {};
    Object.entries(profileForm).forEach(([k, v]) => {
      if (k === 'monthly_premium') payload[k] = v ? Number(v) : null;
      else payload[k] = v || null;
    });
    const { error } = await supabase.from('clients').update(payload).eq('sa_id_number', saId);
    if (!error) {
      onClientSaved(payload as Partial<Client>);
      setEditingProfile(false);
    }
    setProfileSaving(false);
  }

  return (
    <>
      {/* Edit / Save / Cancel bar */}
      <div className="flex gap-2 mb-3">
        {!editingProfile ? (
          <button
            onClick={() => setEditingProfile(true)}
            className="flex-1 py-2 rounded-xl text-xs font-bold border border-[#059669] text-[#34D399] hover:bg-[#05966920] transition-colors">
            Edit Profile
          </button>
        ) : (
          <>
            <button
              onClick={() => setEditingProfile(false)}
              className="flex-1 py-2 rounded-xl text-xs font-semibold border border-[#2D4A3E] text-[#4A6B5E] hover:text-white transition-colors">
              Cancel
            </button>
            <button
              onClick={saveProfile}
              disabled={profileSaving}
              className="flex-1 py-2 rounded-xl text-xs font-bold bg-[#059669] text-white hover:bg-[#047857] transition-colors disabled:opacity-50">
              {profileSaving ? 'Saving…' : 'Save Changes'}
            </button>
          </>
        )}
      </div>

      {!editingProfile ? (
        <>
          <Section title="Personal Details">
            <Row label="Full Name"     value={client.full_name} />
            <Row
              label={client.id_type === 'PASSPORT' ? 'Passport Number' : client.id_type === 'PERMIT' ? 'Permit / Visa Number' : client.id_type === 'REFUGEE_ID' ? 'Refugee ID Number' : 'SA ID Number'}
              value={client.sa_id_number}
            />
            {client.id_type && client.id_type !== 'SA_ID' && (
              <div className="flex items-start justify-between py-2.5 border-b border-[#2D4A3E]">
                <span className="text-[#4A6B5E] text-xs w-36 flex-shrink-0">Identity Type</span>
                <span className="text-sm font-semibold text-amber-400">
                  {client.id_type === 'PASSPORT' ? '🌍 Foreign Passport' : client.id_type === 'PERMIT' ? '📋 Work / Visa Permit' : '🔵 Refugee Document'}
                </span>
              </div>
            )}
            {client.nationality && <Row label="Nationality" value={client.nationality} />}
            {client.country_of_issue && <Row label="Country of Issue" value={client.country_of_issue} />}
            {client.permit_type && <Row label="Permit Type" value={client.permit_type} />}
            {client.permit_expiry_date && (() => {
              const exp = new Date(client.permit_expiry_date);
              const daysLeft = Math.floor((exp.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
              const expStr = exp.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
              const warn = daysLeft < 0 ? '⛔ EXPIRED' : daysLeft < 90 ? `⚠️ Expires in ${daysLeft} days` : null;
              return (
                <div className="flex items-start justify-between py-2.5 border-b border-[#2D4A3E]">
                  <span className="text-[#4A6B5E] text-xs w-36 flex-shrink-0">Permit Expiry</span>
                  <div className="text-right">
                    <div className="text-sm text-white">{expStr}</div>
                    {warn && <div className="text-xs font-bold mt-0.5" style={{ color: daysLeft < 0 ? '#FCA5A5' : '#FCD34D' }}>{warn}</div>}
                  </div>
                </div>
              );
            })()}
            <Row label="Date of Birth" value={client.date_of_birth ? new Date(client.date_of_birth).toLocaleDateString('en-ZA') : null} />
            <Row label="Phone Number"  value={client.phone_number} />
            <Row label="Email Address" value={client.email} />
            <Row label="Province"      value={client.province} />
            <Row label="Employer"      value={client.employer} />
          </Section>
          <Section title="Policy Information">
            <Row label="Insurer"         value={client.insurer} />
            <Row label="Product"         value={client.product} />
            <Row label="Monthly Premium" value={client.monthly_premium ? `R ${Number(client.monthly_premium).toLocaleString('en-ZA')}` : null} />
            <Row label="Status"          value={client.status} />
            <Row label="Next Review"     value={client.next_review_date ? new Date(client.next_review_date).toLocaleDateString('en-ZA') : null} />
          </Section>
          <Section title="Adviser Details">
            <Row label="Adviser"     value={client.adviser_name} />
            <Row label="Lead Source" value={client.lead_source} />
          </Section>
        </>
      ) : (
        <>
          <div className="card p-4 mb-3 space-y-3">
            <div className="label">Personal Details</div>
            {([
              { key: 'full_name',    label: 'Full Name',     type: 'text', placeholder: 'Full name as per ID' },
              { key: 'phone_number', label: 'Phone Number',  type: 'tel',  placeholder: '+27 82 000 0000' },
              { key: 'email',        label: 'Email',         type: 'email',placeholder: 'email@example.com' },
              { key: 'date_of_birth',label: 'Date of Birth', type: 'date', placeholder: '' },
              { key: 'employer',     label: 'Employer',      type: 'text', placeholder: 'Current employer' },
            ] as { key: keyof typeof profileForm; label: string; type: string; placeholder: string }[]).map(f => (
              <div key={f.key}>
                <div className="text-[#4A6B5E] text-[10px] mb-1">{f.label}</div>
                <input
                  type={f.type}
                  className="input"
                  value={profileForm[f.key]}
                  placeholder={f.placeholder}
                  onChange={e => setProfileForm(p => ({ ...p, [f.key]: e.target.value }))}
                />
              </div>
            ))}
            <div>
              <div className="text-[#4A6B5E] text-[10px] mb-1">Province</div>
              <select className="input" value={profileForm.province} onChange={e => setProfileForm(p => ({ ...p, province: e.target.value }))}>
                <option value="">Select province…</option>
                {PROVINCES.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
          </div>
          <div className="card p-4 mb-3 space-y-3">
            <div className="label">Policy Information</div>
            <div>
              <div className="text-[#4A6B5E] text-[10px] mb-1">Insurer</div>
              <select className="input" value={profileForm.insurer} onChange={e => setProfileForm(p => ({ ...p, insurer: e.target.value }))}>
                <option value="">Select insurer…</option>
                {INSURERS.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div>
              <div className="text-[#4A6B5E] text-[10px] mb-1">Product</div>
              <input className="input" value={profileForm.product} placeholder="e.g. Myriad, Tempo…"
                onChange={e => setProfileForm(p => ({ ...p, product: e.target.value }))} />
            </div>
            <div>
              <div className="text-[#4A6B5E] text-[10px] mb-1">Monthly Premium (R)</div>
              <input type="number" className="input" value={profileForm.monthly_premium} placeholder="0"
                onChange={e => setProfileForm(p => ({ ...p, monthly_premium: e.target.value }))} />
            </div>
            <div>
              <div className="text-[#4A6B5E] text-[10px] mb-1">Status</div>
              <select className="input" value={profileForm.status} onChange={e => setProfileForm(p => ({ ...p, status: e.target.value }))}>
                <option value="">Select status…</option>
                {STATUSES.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div>
              <div className="text-[#4A6B5E] text-[10px] mb-1">Next Review Date</div>
              <input type="date" className="input" value={profileForm.next_review_date}
                onChange={e => setProfileForm(p => ({ ...p, next_review_date: e.target.value }))} />
            </div>
          </div>
          <div className="card p-4 mb-3 space-y-3">
            <div className="label">Adviser Details</div>
            <div>
              <div className="text-[#4A6B5E] text-[10px] mb-1">Adviser Name</div>
              <input className="input" value={profileForm.adviser_name} placeholder="Adviser name"
                onChange={e => setProfileForm(p => ({ ...p, adviser_name: e.target.value }))} />
            </div>
            <div>
              <div className="text-[#4A6B5E] text-[10px] mb-1">Lead Source</div>
              <select className="input" value={profileForm.lead_source} onChange={e => setProfileForm(p => ({ ...p, lead_source: e.target.value }))}>
                <option value="">Select source…</option>
                {LEAD_SOURCES.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
          </div>
        </>
      )}

      {/* Referral activity */}
      <Section title="Referral Activity">
        <Row label="Referral Code" value={client.referral_code || '—'} />
        <Row label="QR Views"      value={refEvents.filter(e => e.event_type === 'QR_VIEWED').length || null} />
        <Row label="QR Shares"     value={refEvents.filter(e => e.event_type === 'QR_SHARED').length || null} />
        {refEvents.length > 0 && (
          <div className="mt-3 pt-3 border-t border-[#2D4A3E]">
            <div className="label mb-2">Recent Events</div>
            {refEvents.slice(0, 5).map((e, i) => (
              <div key={i} className="flex items-center justify-between py-1.5 border-b border-[#2D4A3E] last:border-0">
                <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${e.event_type === 'QR_SHARED' ? 'bg-[#05966920] text-[#34D399]' : 'bg-[#2563EB10] text-[#60A5FA]'}`}>
                  {e.event_type === 'QR_SHARED' ? 'Shared' : 'Viewed'}
                </span>
                <span className="text-[10px] text-[#4A6B5E]">
                  {new Date(e.created_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        )}
        {refEvents.length === 0 && (
          <div className="text-[#4A6B5E] text-xs italic pt-1">No referral activity yet</div>
        )}
      </Section>
    </>
  );
}
