import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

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

const MARITAL = ['Single', 'Married', 'Divorced', 'Widowed'];

type Section = 'income' | 'group' | 'covers' | 'debts' | 'retirement' | 'emergency';

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card p-4 space-y-3">
      <div className="label">{title}</div>
      {children}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[#4A6B5E] text-[10px] mb-1">{label}</div>
      {children}
    </div>
  );
}

function MoneyInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <Field label={label}>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#4A6B5E] text-xs">R</span>
        <input
          type="number" min={0} step={100}
          value={value || ''}
          onChange={e => onChange(parseFloat(e.target.value) || 0)}
          className="input pl-7"
          placeholder="0"
        />
      </div>
    </Field>
  );
}

function NumInput({ label, value, onChange, suffix }: { label: string; value: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <Field label={label}>
      <div className="relative">
        <input
          type="number" min={0}
          value={value || ''}
          onChange={e => onChange(parseFloat(e.target.value) || 0)}
          className={`input ${suffix ? 'pr-14' : ''}`}
          placeholder="0"
        />
        {suffix && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#4A6B5E] text-[10px]">{suffix}</span>
        )}
      </div>
    </Field>
  );
}

export default function FNACapture() {
  const { saId } = useParams<{ saId: string }>();
  const navigate = useNavigate();

  const [clientName, setClientName] = useState('');
  const [fnaId, setFnaId]           = useState<string | null>(null);
  const [saving, setSaving]         = useState(false);
  const [saved, setSaved]           = useState(false);
  const [open, setOpen]             = useState<Section>('income');

  // ── FNA fields ──────────────────────────────────────────────────────────
  const [grossMonthly,       setGrossMonthly]       = useState(0);
  const [clientAge,          setClientAge]          = useState(0);
  const [maritalStatus,      setMaritalStatus]      = useState('');
  const [dependants,         setDependants]         = useState(0);
  const [medicalAidMembers,  setMedicalAidMembers]  = useState(0);

  const [grpLife,    setGrpLife]    = useState(0);
  const [grpCd,      setGrpCd]      = useState(0);
  const [grpIp,      setGrpIp]      = useState(0);
  const [grpFuneral, setGrpFuneral] = useState(0);

  const [lcExisting, setLcExisting] = useState(0);
  const [ddExisting, setDdExisting] = useState(0);
  const [cdExisting, setCdExisting] = useState(0);
  const [tipExisting,setTipExisting]= useState(0);
  const [pipExisting,setPipExisting]= useState(0);

  const [lcDebt,       setLcDebt]       = useState(0);
  const [lcDepYears,   setLcDepYears]   = useState(10);
  const [cdDebt,       setCdDebt]       = useState(0);
  const [cdAdaptMonths,setCdAdaptMonths]= useState(12);

  const [retSavings,   setRetSavings]   = useState(0);
  const [retMonthly,   setRetMonthly]   = useState(0);
  const [retTargetAge, setRetTargetAge] = useState(65);

  const [efSavings,    setEfSavings]    = useState(0);
  const [efMonthly,    setEfMonthly]    = useState(0);
  const [efMonths,     setEfMonths]     = useState(3);

  // Load client name + existing FNA record
  useEffect(() => {
    if (!saId) return;
    // Auto-fill age from SA ID digits
    const parsed = parseSaId(saId);
    if (parsed) setClientAge(a => a === 0 ? parsed.age : a);

    supabase.from('clients').select('full_name').eq('sa_id_number', saId).single()
      .then(({ data }) => { if (data) setClientName(data.full_name || saId); });

    supabase.from('fna_records').select('*').eq('client_sa_id', saId)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data: row }) => {
        if (!row) return;
        setFnaId(row.id);
        setGrossMonthly(row.gross_monthly_income || 0);
        setClientAge(row.client_age || 0);
        setMaritalStatus(row.marital_status || '');
        setDependants(row.number_of_dependants || 0);
        setMedicalAidMembers(row.medical_aid_members || 0);
        setGrpLife(row.employer_group_life || 0);
        setGrpCd(row.employer_group_disability_monthly || 0);
        setGrpIp(row.employer_group_ip_monthly || 0);
        setGrpFuneral(row.employer_group_funeral || 0);
        setLcExisting(row.lc_existing_cover || 0);
        setDdExisting(row.dd_existing_cover || 0);
        setCdExisting(row.cd_existing_cover || 0);
        setTipExisting(row.tip_existing_monthly_benefit || 0);
        setPipExisting(row.pip_existing_monthly_benefit || 0);
        setLcDebt(row.lc_outstanding_bond || 0);
        setLcDepYears(row.lc_years_to_retirement || 10);
        setCdDebt(row.cd_outstanding_debt || 0);
        setCdAdaptMonths(row.cd_adaptation_months || 12);
        setRetSavings(row.ret_current_savings || 0);
        setRetMonthly(row.ret_monthly_contribution || 0);
        setRetTargetAge(row.ret_retirement_age || 65);
        setEfSavings(row.ef_existing_liquid_savings || 0);
        setEfMonthly(row.ef_monthly_essential_expenses || 0);
        setEfMonths(row.ef_months_target || 3);
      });
  }, [saId]);

  async function save() {
    if (!saId) return;
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();

    const payload = {
      client_sa_id:              saId,
      client_name:               clientName || null,
      gross_monthly_income:      grossMonthly,
      client_age:                clientAge,
      // marital_status/number_of_dependants/group benefits — re-enable after PostgREST restart in Supabase dashboard
      // marital_status:         maritalStatus || null,
      // number_of_dependants:   dependants,
      medical_aid_members:       medicalAidMembers,
      employer_group_life:       grpLife,
      // employer_group_disability_monthly:      grpCd,
      // employer_group_ip_monthly:      grpIp,
      // employer_group_funeral: grpFuneral,
      lc_existing_cover:         lcExisting,
      dd_existing_cover:         ddExisting,
      cd_existing_cover:         cdExisting,
      tip_existing_monthly_benefit: tipExisting,
      pip_existing_monthly_benefit: pipExisting,
      lc_outstanding_bond:       lcDebt,
      lc_years_to_retirement:    lcDepYears,
      cd_outstanding_debt:       cdDebt,
      cd_adaptation_months:      cdAdaptMonths,
      ret_current_savings:       retSavings,
      ret_monthly_contribution:  retMonthly,
      ret_retirement_age:        retTargetAge,
      ef_existing_liquid_savings: efSavings,
      ef_monthly_essential_expenses: efMonthly,
      ef_months_target:          efMonths,
      updated_at:                new Date().toISOString(),
    };

    if (fnaId) {
      const { error: updErr } = await supabase.from('fna_records').update(payload).eq('id', fnaId);
      if (updErr) { alert('Save failed: ' + updErr.message); setSaving(false); return; }
    } else {
      // Generate UUID client-side to avoid INSERT+RETURNING which triggers SELECT RLS policies
      const newId = crypto.randomUUID();
      const { error: insErr } = await supabase.from('fna_records')
        .insert({ id: newId, ...payload, adviser_id: user?.id, status: 'DRAFT', current_step: 0, tax_year: '2026/27' });
      if (insErr) { alert('Save failed: ' + insErr.message); setSaving(false); return; }
      setFnaId(newId);

      // Mark stage as FNA started
      await supabase.from('client_case_status').upsert({
        sa_id_number: saId,
        current_stage: 'FNA_IN_PROGRESS',
        fna_started_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'sa_id_number' });
    }

    await supabase.from('activity_log').insert({
      sa_id_number: saId,
      action_type: 'FIELD_CAPTURE',
      action_detail: `FNA data captured — gross income R${grossMonthly.toLocaleString('en-ZA')}/month`,
      channel: 'INPUT_APP',
    });

    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  function toggle(s: Section) { setOpen(o => o === s ? o : s); }

  return (
    <div className="px-4 pt-4 pb-10 max-w-lg mx-auto">

      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <button onClick={() => navigate(`/clients/${saId}`)} className="text-[#4A6B5E] hover:text-white text-sm">←</button>
        <div>
          <h1 className="text-white font-bold text-lg">FNA Data Capture</h1>
          <p className="text-[#4A6B5E] text-xs truncate">{clientName || saId}</p>
        </div>
      </div>

      {fnaId && (
        <div className="card p-3 mb-4 flex items-center justify-between">
          <div className="text-[10px] text-[#4A6B5E]">Existing FNA record found — editing in place</div>
          <button
            onClick={() => navigate(`/fna/${fnaId}`)}
            className="text-[10px] font-semibold text-[#34D399]">
            Open FNA →
          </button>
        </div>
      )}

      <div className="space-y-3">

        {/* ── Income & Personal ─────────────────────────────────── */}
        <div className="card overflow-hidden">
          <button onClick={() => toggle('income')}
            className="w-full flex items-center justify-between p-4 text-left">
            <div className="flex items-center gap-2">
              <span className="text-base">💼</span>
              <span className="text-white font-semibold text-sm">Income & Personal</span>
              {grossMonthly > 0 && <span className="text-[10px] text-[#34D399]">✓ R{grossMonthly.toLocaleString('en-ZA')}/m</span>}
            </div>
            <span className="text-[#4A6B5E] text-xs">{open === 'income' ? '▲' : '▼'}</span>
          </button>
          {open === 'income' && (
            <div className="px-4 pb-4 space-y-3 border-t border-[#2D4A3E] pt-3">
              <MoneyInput label="Gross Monthly Income (R)" value={grossMonthly} onChange={setGrossMonthly} />
              <div className="grid grid-cols-2 gap-3">
                <NumInput label="Age" value={clientAge} onChange={setClientAge} />
                <Field label="Marital Status">
                  <select className="input" value={maritalStatus} onChange={e => setMaritalStatus(e.target.value)}>
                    <option value="">Select…</option>
                    {MARITAL.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <NumInput label="Dependants" value={dependants} onChange={setDependants} />
                <NumInput label="Medical Aid Members" value={medicalAidMembers} onChange={setMedicalAidMembers} />
              </div>
            </div>
          )}
        </div>

        {/* ── Group Benefits ────────────────────────────────────── */}
        <div className="card overflow-hidden">
          <button onClick={() => toggle('group')}
            className="w-full flex items-center justify-between p-4 text-left">
            <div className="flex items-center gap-2">
              <span className="text-base">🏢</span>
              <span className="text-white font-semibold text-sm">Employer Group Benefits</span>
              {(grpLife + grpCd + grpIp + grpFuneral) > 0 && <span className="text-[10px] text-[#34D399]">✓</span>}
            </div>
            <span className="text-[#4A6B5E] text-xs">{open === 'group' ? '▲' : '▼'}</span>
          </button>
          {open === 'group' && (
            <div className="px-4 pb-4 space-y-3 border-t border-[#2D4A3E] pt-3">
              <MoneyInput label="Group Life Cover (R lump sum)" value={grpLife} onChange={setGrpLife} />
              <MoneyInput label="Group Capital Disability (R lump sum)" value={grpCd} onChange={setGrpCd} />
              <MoneyInput label="Group IP Monthly Benefit (R/month)" value={grpIp} onChange={setGrpIp} />
              <MoneyInput label="Group Funeral Benefit (R lump sum)" value={grpFuneral} onChange={setGrpFuneral} />
            </div>
          )}
        </div>

        {/* ── Existing Personal Covers ──────────────────────────── */}
        <div className="card overflow-hidden">
          <button onClick={() => toggle('covers')}
            className="w-full flex items-center justify-between p-4 text-left">
            <div className="flex items-center gap-2">
              <span className="text-base">🛡️</span>
              <span className="text-white font-semibold text-sm">Existing Personal Covers</span>
              {(lcExisting + ddExisting + cdExisting + tipExisting + pipExisting) > 0 && <span className="text-[10px] text-[#34D399]">✓</span>}
            </div>
            <span className="text-[#4A6B5E] text-xs">{open === 'covers' ? '▲' : '▼'}</span>
          </button>
          {open === 'covers' && (
            <div className="px-4 pb-4 space-y-3 border-t border-[#2D4A3E] pt-3">
              <MoneyInput label="Life Cover (R)" value={lcExisting} onChange={setLcExisting} />
              <MoneyInput label="Dread Disease Cover (R)" value={ddExisting} onChange={setDdExisting} />
              <MoneyInput label="Capital Disability Cover (R)" value={cdExisting} onChange={setCdExisting} />
              <MoneyInput label="Income Protection — Temporary (R/month)" value={tipExisting} onChange={setTipExisting} />
              <MoneyInput label="Income Protection — Permanent (R/month)" value={pipExisting} onChange={setPipExisting} />
            </div>
          )}
        </div>

        {/* ── Debts & Obligations ───────────────────────────────── */}
        <div className="card overflow-hidden">
          <button onClick={() => toggle('debts')}
            className="w-full flex items-center justify-between p-4 text-left">
            <div className="flex items-center gap-2">
              <span className="text-base">📋</span>
              <span className="text-white font-semibold text-sm">Debts & Obligations</span>
              {(lcDebt + cdDebt) > 0 && <span className="text-[10px] text-[#34D399]">✓</span>}
            </div>
            <span className="text-[#4A6B5E] text-xs">{open === 'debts' ? '▲' : '▼'}</span>
          </button>
          {open === 'debts' && (
            <div className="px-4 pb-4 space-y-3 border-t border-[#2D4A3E] pt-3">
              <MoneyInput label="Outstanding Debt — Life Cover (R)" value={lcDebt} onChange={setLcDebt} />
              <NumInput label="Dependant Income Replacement (years)" value={lcDepYears} onChange={setLcDepYears} suffix="yrs" />
              <MoneyInput label="Outstanding Debt — Capital Disability (R)" value={cdDebt} onChange={setCdDebt} />
              <NumInput label="Adaptation Cost Period (months of income)" value={cdAdaptMonths} onChange={setCdAdaptMonths} suffix="mths" />
            </div>
          )}
        </div>

        {/* ── Retirement ────────────────────────────────────────── */}
        <div className="card overflow-hidden">
          <button onClick={() => toggle('retirement')}
            className="w-full flex items-center justify-between p-4 text-left">
            <div className="flex items-center gap-2">
              <span className="text-base">📈</span>
              <span className="text-white font-semibold text-sm">Retirement</span>
              {(retSavings + retMonthly) > 0 && <span className="text-[10px] text-[#34D399]">✓</span>}
            </div>
            <span className="text-[#4A6B5E] text-xs">{open === 'retirement' ? '▲' : '▼'}</span>
          </button>
          {open === 'retirement' && (
            <div className="px-4 pb-4 space-y-3 border-t border-[#2D4A3E] pt-3">
              <MoneyInput label="Current Retirement Savings (R)" value={retSavings} onChange={setRetSavings} />
              <MoneyInput label="Monthly Retirement Contribution (R/month)" value={retMonthly} onChange={setRetMonthly} />
              <NumInput label="Target Retirement Age" value={retTargetAge} onChange={setRetTargetAge} suffix="yrs" />
            </div>
          )}
        </div>

        {/* ── Emergency Fund ────────────────────────────────────── */}
        <div className="card overflow-hidden">
          <button onClick={() => toggle('emergency')}
            className="w-full flex items-center justify-between p-4 text-left">
            <div className="flex items-center gap-2">
              <span className="text-base">💰</span>
              <span className="text-white font-semibold text-sm">Emergency Fund</span>
              {efSavings > 0 && <span className="text-[10px] text-[#34D399]">✓</span>}
            </div>
            <span className="text-[#4A6B5E] text-xs">{open === 'emergency' ? '▲' : '▼'}</span>
          </button>
          {open === 'emergency' && (
            <div className="px-4 pb-4 space-y-3 border-t border-[#2D4A3E] pt-3">
              <MoneyInput label="Existing Liquid Savings (R)" value={efSavings} onChange={setEfSavings} />
              <MoneyInput label="Monthly Essential Expenses (R/month)" value={efMonthly} onChange={setEfMonthly} />
              <NumInput label="Target Emergency Cover (months)" value={efMonths} onChange={setEfMonths} suffix="mths" />
            </div>
          )}
        </div>

      </div>

      {/* Save */}
      <div className="mt-5 space-y-3">
        <button onClick={save} disabled={saving || !grossMonthly}
          className="btn-primary">
          {saving ? 'Saving…' : saved ? '✓ Saved' : fnaId ? 'Update FNA Data' : 'Save FNA Data'}
        </button>
        {!grossMonthly && (
          <p className="text-amber-400 text-[10px] text-center">Gross monthly income is required before saving</p>
        )}
        {fnaId && (
          <button
            onClick={() => navigate(`/fna/${fnaId}`)}
            className="block w-full text-center py-3 rounded-2xl text-sm font-semibold"
            style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
            Start FNA →
          </button>
        )}
      </div>
    </div>
  );
}
