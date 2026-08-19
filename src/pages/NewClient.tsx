import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

// ── SA ID parser ──────────────────────────────────────────────────────────────
function parseSaId(id: string): { dob: string; age: number } | null {
  if (!/^\d{13}$/.test(id)) return null;
  const yy = parseInt(id.slice(0, 2), 10);
  const mm = id.slice(2, 4);
  const dd = id.slice(4, 6);
  const century = yy > (new Date().getFullYear() % 100) ? 1900 : 2000;
  const yyyy = century + yy;
  const dob = `${yyyy}-${mm}-${dd}`;
  const birth = new Date(yyyy, parseInt(mm, 10) - 1, parseInt(dd, 10));
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (today < new Date(today.getFullYear(), birth.getMonth(), birth.getDate())) age--;
  return { dob, age };
}

// ── Reference data ────────────────────────────────────────────────────────────
const PROVINCES    = ['Eastern Cape','Free State','Gauteng','KwaZulu-Natal','Limpopo','Mpumalanga','Northern Cape','North West','Western Cape'];
const LEAD_SOURCES = ['Referral','Social Media','Cold Call','Walk In','Website','WhatsApp Campaign','Existing Client','Corporate','Other'];
const INSURERS     = ['Discovery Life','Momentum','Old Mutual','Sanlam','Liberty','Hollard','FNB Life','Nedgroup Life','African Unity','BrightRock','Other'];

const PERMIT_TYPES = [
  'Critical Skills Work Visa',
  'General Work Visa',
  'Intra-company Transfer Visa',
  'Business Visa',
  'Study Visa',
  'Spousal / Life Partner Visa',
  'Zimbabwe Special Permit (ZEP / ZDP)',
  'SADC Special Permit',
  'Asylum Seeker Permit (Sec. 22)',
  'Refugee Status (Sec. 24)',
  'Permanent Residency Permit',
  'Treaty Permit',
  'Other',
];

// Countries sorted by prevalence in South Africa first
const COUNTRIES = [
  'Zimbabwe','Mozambique','Malawi','Lesotho','Eswatini','Zambia','Botswana','Namibia',
  'Democratic Republic of Congo','Nigeria','Ethiopia','Somalia','Tanzania','Kenya',
  'Uganda','Rwanda','Ghana','Côte d\'Ivoire','Cameroon','Senegal','Angola','Madagascar',
  'India','Pakistan','Bangladesh','China','Philippines','Sri Lanka',
  'United Kingdom','Germany','Netherlands','Portugal','France','Italy','Spain',
  'United States','Canada','Australia','New Zealand','Brazil','Argentina',
  'Afghanistan','Iraq','Syria','Turkey','Iran',
  'Other',
];

type IdType = 'SA_ID' | 'PASSPORT' | 'PERMIT' | 'REFUGEE_ID';

const ID_TYPE_META: Record<IdType, { label: string; icon: string; docLabel: string; docPlaceholder: string; docHint: string }> = {
  SA_ID:      { label: 'SA ID Document',    icon: '🇿🇦', docLabel: 'SA ID Number',       docPlaceholder: '8001015009087', docHint: '13-digit ID number' },
  PASSPORT:   { label: 'Foreign Passport',  icon: '🌍', docLabel: 'Passport Number',    docPlaceholder: 'A12345678',     docHint: '6–20 alphanumeric characters' },
  PERMIT:     { label: 'Work / Visa Permit',icon: '📋', docLabel: 'Permit / Visa Number',docPlaceholder: 'Permit reference number', docHint: 'As shown on the permit document' },
  REFUGEE_ID: { label: 'Refugee Document',  icon: '🔵', docLabel: 'Refugee ID Number',  docPlaceholder: 'RB/0/12345',   docHint: 'Section 22 or Section 24 document number' },
};

// ── Field wrapper ─────────────────────────────────────────────────────────────
function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[#4A6B5E] text-[10px] mb-1">{label}{required && ' *'}</div>
      {children}
      {hint && <div className="text-[9px] mt-0.5" style={{ color: 'rgba(255,255,255,0.25)' }}>{hint}</div>}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function NewClient() {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState('');

  const [idType, setIdType] = useState<IdType>('SA_ID');

  const [form, setForm] = useState({
    sa_id_number:       '',
    full_name:          '',
    phone_number:       '',
    email:              '',
    date_of_birth:      '',
    province:           '',
    employer:           '',
    adviser_name:       '',
    lead_source:        '',
    insurer:            '',
    next_review_date:   '',
    nationality:        '',
    country_of_issue:   '',
    permit_type:        '',
    permit_expiry_date: '',
  });

  function set(field: string) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm(f => ({ ...f, [field]: e.target.value }));
  }

  function handleIdChange(e: React.ChangeEvent<HTMLInputElement>) {
    const id = e.target.value.toUpperCase();
    if (idType === 'SA_ID') {
      const parsed = parseSaId(id);
      setForm(f => ({ ...f, sa_id_number: id, ...(parsed ? { date_of_birth: parsed.dob } : {}) }));
    } else {
      setForm(f => ({ ...f, sa_id_number: id }));
    }
  }

  function handleIdTypeChange(t: IdType) {
    setIdType(t);
    // Clear document number and derived fields when switching type
    setForm(f => ({ ...f, sa_id_number: '', date_of_birth: '', nationality: '', country_of_issue: '', permit_type: '', permit_expiry_date: '' }));
    setError('');
  }

  // ── Derived age display ───────────────────────────────────────────────────
  function ageFromDob(dob: string): string {
    if (!dob) return '';
    const birth = new Date(dob);
    if (isNaN(birth.getTime())) return '';
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    if (today < new Date(today.getFullYear(), birth.getMonth(), birth.getDate())) age--;
    return age >= 0 ? `${age} years old` : '';
  }

  // ── Permit expiry warning ─────────────────────────────────────────────────
  function permitExpiryWarning(): string | null {
    if (!form.permit_expiry_date) return null;
    const exp = new Date(form.permit_expiry_date);
    if (isNaN(exp.getTime())) return null;
    const daysLeft = Math.floor((exp.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (daysLeft < 0) return '⛔ Permit has already expired — cover may be declined';
    if (daysLeft < 90) return `⚠️ Permit expires in ${daysLeft} days — insurer may require renewal before placement`;
    if (daysLeft < 365) return `ℹ️ Permit expires in ${Math.round(daysLeft / 30)} months — flag for review at renewal`;
    return null;
  }

  // ── Validate + save ───────────────────────────────────────────────────────
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    // Document number validation
    if (idType === 'SA_ID') {
      if (!/^\d{13}$/.test(form.sa_id_number)) {
        setError('SA ID must be exactly 13 digits'); return;
      }
    } else {
      if (!/^[A-Z0-9\-\/]{4,25}$/i.test(form.sa_id_number)) {
        setError('Document number must be 4–25 alphanumeric characters'); return;
      }
      if (!form.date_of_birth) {
        setError('Date of birth is required for non-SA clients'); return;
      }
      if (!form.nationality) {
        setError('Nationality is required'); return;
      }
      if (idType === 'PERMIT' && !form.permit_expiry_date) {
        setError('Permit expiry date is required'); return;
      }
    }

    if (!form.full_name.trim()) { setError('Full name is required'); return; }
    if (!form.adviser_name.trim()) { setError('Adviser name is required'); return; }

    setSaving(true);

    const { data: { user: creatingUser } } = await supabase.auth.getUser();

    const payload: Record<string, string | null> = {
      sa_id_number:       form.sa_id_number || null,
      adviser_id:         creatingUser?.id || null,
      full_name:          form.full_name || null,
      phone_number:       form.phone_number || null,
      email:              form.email || null,
      date_of_birth:      form.date_of_birth || null,
      province:           form.province || null,
      employer:           form.employer || null,
      adviser_name:       form.adviser_name || null,
      lead_source:        form.lead_source || null,
      insurer:            form.insurer || null,
      next_review_date:   form.next_review_date || null,
      nationality:        form.nationality || null,
      country_of_issue:   form.country_of_issue || null,
      permit_type:        form.permit_type || null,
      permit_expiry_date: form.permit_expiry_date || null,
      id_type:            idType,
      status:             'LEAD',
    };

    const { error: err } = await supabase.from('clients').insert(payload);
    if (err) { setError(err.message); setSaving(false); return; }

    await supabase.from('client_case_status').insert({
      sa_id_number:       form.sa_id_number,
      current_stage:      'PROFILE_CREATED',
      profile_created_at: new Date().toISOString(),
    });

    await supabase.from('activity_log').insert({
      sa_id_number:  form.sa_id_number,
      adviser_name:  form.adviser_name,
      action_type:   'FIELD_CAPTURE',
      action_detail: `Client profile created for ${form.full_name} (${ID_TYPE_META[idType].label})`,
      channel:       'INPUT_APP',
    });

    // Fire-and-forget: Covey auth + WhatsApp welcome
    if (form.phone_number) {
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (!session) return;
        fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/client-onboard`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
          body: JSON.stringify({
            sa_id_number: form.sa_id_number,
            full_name:    form.full_name,
            email:        form.email || undefined,
            phone_number: form.phone_number,
          }),
        }).catch(() => {});
      });
    }

    navigate(`/clients/${form.sa_id_number}`);
  }

  const meta = ID_TYPE_META[idType];
  const isForeign = idType !== 'SA_ID';
  const ageDisplay = ageFromDob(form.date_of_birth);
  const expiryWarn = permitExpiryWarning();

  return (
    <div className="px-4 pt-4 pb-10 max-w-lg mx-auto">
      <div className="flex items-center gap-3 mb-5">
        <button onClick={() => navigate('/clients')} className="text-[#4A6B5E] hover:text-white text-sm">←</button>
        <div>
          <h1 className="text-white font-bold text-lg">New Client</h1>
          <p className="text-[#4A6B5E] text-xs">Create a client profile</p>
        </div>
      </div>

      <form onSubmit={save} className="space-y-4">

        {/* ── Document Type ── */}
        <div className="card p-4 space-y-3">
          <div className="label">Identity Document Type</div>
          <div className="grid grid-cols-2 gap-2">
            {(Object.entries(ID_TYPE_META) as [IdType, typeof ID_TYPE_META[IdType]][]).map(([key, m]) => (
              <button
                key={key}
                type="button"
                onClick={() => handleIdTypeChange(key)}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-left transition-all"
                style={{
                  background: idType === key ? 'rgba(5,150,105,0.15)' : 'rgba(255,255,255,0.04)',
                  border: `1.5px solid ${idType === key ? '#059669' : 'rgba(255,255,255,0.08)'}`,
                }}
              >
                <span className="text-base">{m.icon}</span>
                <span className="text-[11px] font-bold" style={{ color: idType === key ? 'white' : '#4A6B5E' }}>
                  {m.label}
                </span>
              </button>
            ))}
          </div>

          {isForeign && (
            <div className="px-3 py-2 rounded-xl text-[10px] leading-relaxed"
              style={{ background: 'rgba(245,158,11,0.08)', color: '#FCD34D', border: '1px solid rgba(245,158,11,0.2)' }}>
              <strong>FICA requirements:</strong> Certified copy of {idType === 'PASSPORT' ? 'passport' : idType === 'PERMIT' ? 'permit/visa' : 'refugee document'} + proof of South African residential address required before cover can be placed.
            </div>
          )}
        </div>

        {/* ── Identity Document ── */}
        <div className="card p-4 space-y-3">
          <div className="label">{meta.label} Details</div>

          <Field label={meta.docLabel} required hint={meta.docHint}>
            <input
              className="input"
              value={form.sa_id_number}
              onChange={handleIdChange}
              placeholder={meta.docPlaceholder}
              maxLength={idType === 'SA_ID' ? 13 : 25}
              required
            />
          </Field>

          {isForeign && (
            <>
              <Field label="Nationality" required>
                <select className="input" value={form.nationality} onChange={set('nationality')} required>
                  <option value="">Select nationality…</option>
                  {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>

              <Field label="Country of Issue" required>
                <select className="input" value={form.country_of_issue} onChange={set('country_of_issue')} required>
                  <option value="">Select country…</option>
                  {COUNTRIES.filter(c => c !== 'Other').map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
            </>
          )}

          {idType === 'PERMIT' && (
            <>
              <Field label="Permit / Visa Type" required>
                <select className="input" value={form.permit_type} onChange={set('permit_type')} required>
                  <option value="">Select type…</option>
                  {PERMIT_TYPES.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </Field>

              <Field label="Permit Expiry Date" required hint="Insurance cover may not be placed on an expired or near-expiry permit">
                <input type="date" className="input" value={form.permit_expiry_date} onChange={set('permit_expiry_date')} required />
              </Field>

              {expiryWarn && (
                <div className="px-3 py-2 rounded-lg text-[11px] font-semibold"
                  style={{
                    background: expiryWarn.startsWith('⛔') ? 'rgba(239,68,68,0.12)' : 'rgba(245,158,11,0.10)',
                    color: expiryWarn.startsWith('⛔') ? '#FCA5A5' : '#FCD34D',
                    border: `1px solid ${expiryWarn.startsWith('⛔') ? 'rgba(239,68,68,0.3)' : 'rgba(245,158,11,0.25)'}`,
                  }}>
                  {expiryWarn}
                </div>
              )}
            </>
          )}
        </div>

        {/* ── Personal Details ── */}
        <div className="card p-4 space-y-3">
          <div className="label">Personal Details</div>

          <Field label="Full Name (as per identity document)" required>
            <input className="input" value={form.full_name} onChange={set('full_name')}
              placeholder="Full legal name" required />
          </Field>

          <Field
            label="Date of Birth"
            required={isForeign}
            hint={idType === 'SA_ID' ? 'Auto-populated from SA ID' : 'Required — cannot be derived from passport/permit'}
          >
            <input
              type="date"
              className="input"
              value={form.date_of_birth}
              onChange={set('date_of_birth')}
              readOnly={idType === 'SA_ID' && !!form.date_of_birth}
              style={{ opacity: idType === 'SA_ID' && !!form.date_of_birth ? 0.6 : 1 }}
            />
            {ageDisplay && (
              <div className="text-[10px] mt-0.5" style={{ color: '#34D399' }}>{ageDisplay}</div>
            )}
          </Field>

          <div className="grid grid-cols-2 gap-2">
            <Field label="Phone Number">
              <input className="input" value={form.phone_number} onChange={set('phone_number')}
                placeholder="+27 82 000 0000" />
            </Field>
            <Field label="Email">
              <input type="email" className="input" value={form.email} onChange={set('email')}
                placeholder="email@example.com" />
            </Field>
          </div>

          <Field label="Province">
            <select className="input" value={form.province} onChange={set('province')}>
              <option value="">Select province…</option>
              {PROVINCES.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </Field>

          <Field label="Employer">
            <input className="input" value={form.employer} onChange={set('employer')}
              placeholder="Current employer" />
          </Field>
        </div>

        {/* ── Product coverage note for foreign nationals ── */}
        {isForeign && (
          <div className="card p-4 space-y-2">
            <div className="label">Coverage Considerations</div>
            <div className="text-[11px] space-y-2" style={{ color: 'rgba(255,255,255,0.55)' }}>
              <p>
                <span className="text-white font-semibold">Life & disability:</span> Available to foreign nationals with a valid SA permit. Some products require SA tax residency. Adviser must confirm with insurer.
              </p>
              <p>
                <span className="text-white font-semibold">Retirement Annuity:</span> Contributions only while SA tax resident. Fund can be transferred abroad on emigration (Section 15).
              </p>
              <p>
                <span className="text-white font-semibold">Medical aid:</span> Available with valid permit. Late joiner penalties apply if no prior South African cover.
              </p>
              <p>
                <span className="text-white font-semibold">Short-term insurance:</span> Generally no restrictions — vehicles and property registered in SA insurable.
              </p>
              {idType === 'PERMIT' && (
                <p>
                  <span className="text-amber-400 font-semibold">⚠️ Permit holders:</span> Cover may be cancelled or not renewed if the permit expires and is not renewed. Adviser must advise client of this risk in writing.
                </p>
              )}
            </div>
          </div>
        )}

        {/* ── Adviser & Lead Info ── */}
        <div className="card p-4 space-y-3">
          <div className="label">Adviser & Lead Info</div>
          <Field label="Adviser Name" required>
            <input className="input" value={form.adviser_name} onChange={set('adviser_name')}
              placeholder="Your name" required />
          </Field>
          <Field label="Lead Source">
            <select className="input" value={form.lead_source} onChange={set('lead_source')}>
              <option value="">Select source…</option>
              {LEAD_SOURCES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Insurer (if known)">
            <select className="input" value={form.insurer} onChange={set('insurer')}>
              <option value="">Select insurer…</option>
              {INSURERS.map(i => <option key={i} value={i}>{i}</option>)}
            </select>
          </Field>
          <Field label="Next Review Date">
            <input type="date" className="input" value={form.next_review_date} onChange={set('next_review_date')} />
          </Field>
        </div>

        {error && (
          <div className="px-3 py-2 rounded-xl text-xs font-semibold"
            style={{ background: 'rgba(239,68,68,0.12)', color: '#FCA5A5', border: '1px solid rgba(239,68,68,0.25)' }}>
            {error}
          </div>
        )}

        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? 'Creating profile…' : 'Create Client Profile'}
        </button>
      </form>
    </div>
  );
}
