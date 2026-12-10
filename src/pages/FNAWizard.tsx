import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  calculateTax, calcLifeCover, calcDreadDisease, calcCapitalDisability,
  calcIncomeProtection, calcRetirementGap, calcEmergencyFund,
  calcEstateLiquiditySimple, calcEducation,
  FUNERAL_DEFAULTS, FUNERAL_RELATIONSHIPS, FUNERAL_NEED_RELATIONSHIPS, MAIN_LIFE_FUNERAL_CAP,
  SARS_CURRENT,
  fmt, fmtPct,
  type TaxParams,
} from '../lib/fnaCalc';
import {
  type FuneralMember, type EducationChild, type FnaData,
  DEFAULT_DATA, STEPS, AUDIT_FIELDS,
} from './fna/types';
import { generateGapAnalysisHTML } from '../lib/fnaReport';
import { Card, Label, MoneyInput, NumInput, Textarea, GapTable } from '../components/fna/FnaInputs';
import PrioritiesReadout from './client-detail/PrioritiesReadout';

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

// ─── Main Component ───────────────────────────────────────────────────────────

export default function FNAWizard() {
  const { id } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [data, setData] = useState<FnaData>({ ...DEFAULT_DATA });
  const [taxParams, setTaxParams] = useState<TaxParams>(SARS_CURRENT);
  const [funeralMembers, setFuneralMembers] = useState<FuneralMember[]>([]);
  const [educationChildren, setEducationChildren] = useState<EducationChild[]>([]);
  const [stiAssets, setStiAssets] = useState<{
    id: string; category: string; description: string; estimated_value: number;
    is_insured: boolean; insurer: string | null;
  }[]>([]);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [fnaId, setFnaId] = useState<string | null>(id ?? null);
  const [clientSearch, setClientSearch] = useState('');
  const [clientResults, setClientResults] = useState<{ id_number: string; name: string }[]>([]);
  const prevDataRef = useRef<Partial<FnaData>>({});
  const [auditLog, setAuditLog] = useState<{
    id: string; field_name: string; field_label: string;
    old_value: string | null; new_value: string | null;
    changed_by_name: string; source: string; role: string; changed_at: string;
  }[]>([]);
  const [willsReferral, setWillsReferral] = useState<{
    id: string; status: string; consultation_date?: string; consultation_time?: string; created_at: string;
  } | null>(null);
  const [willsReferralLoading, setWillsReferralLoading] = useState(false);
  const [taxReferral, setTaxReferral] = useState<{
    id: string; status: string; consultation_date?: string; consultation_time?: string; created_at: string;
  } | null>(null);
  const [taxReferralLoading, setTaxReferralLoading] = useState(false);
  const [taxPractitioners, setTaxPractitioners] = useState<{ id: string; full_name: string; city: string; province: string }[]>([]);
  const [selectedPractitionerId, setSelectedPractitionerId] = useState('');
  const [releasing, setReleasing] = useState(false);
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [releaseResult, setReleaseResult] = useState<
    { ok: true; alreadyActivated: boolean; linkSent: boolean; link?: string; sentTo: string; expiresAt: string; notes: string[] }
    | { ok: false; msg: string } | null
  >(null);
  const saveTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Prevent auto-save from firing before the existing record has loaded from DB
  const [loaded, setLoaded] = useState(!id);

  // Load approved tax practitioners to pick from when sending a referral —
  // same Supabase project as collaborator-portal, queried directly.
  useEffect(() => {
    supabase.from('collaborators')
      .select('id,full_name,city,province')
      .eq('collaborator_type', 'TAX_PRACTITIONER')
      .eq('status', 'APPROVED')
      .order('full_name')
      .then(({ data }) => { if (data) setTaxPractitioners(data); });
  }, []);

  // Load tax params — hardwired SARS_CURRENT is the default.
  // DB row only overrides if it has real data (notes must not contain 'PLACEHOLDER').
  useEffect(() => {
    supabase.from('tax_parameters')
      .select('*')
      .order('effective_date', { ascending: false })
      .limit(1)
      .single()
      .then(({ data: tp }) => {
        if (tp && !(tp as TaxParams).notes?.includes('PLACEHOLDER')) {
          setTaxParams(tp as unknown as TaxParams);
        }
      });
  }, []);

  // Load wills referral for this FNA
  useEffect(() => {
    if (!fnaId) return;
    supabase.from('wills_referrals')
      .select('id,status,consultation_date,consultation_time,created_at')
      .eq('fna_id', fnaId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single()
      .then(({ data: r }) => { if (r) setWillsReferral(r); });
  }, [fnaId]);

  async function sendWillsReferral() {
    if (!fnaId || !data.client_sa_id) return;
    setWillsReferralLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setWillsReferralLoading(false); return; }
    const { data: r, error } = await supabase.from('wills_referrals').insert({
      adviser_id:       user.id,
      fna_id:           fnaId,
      client_sa_id:     data.client_sa_id,
      client_full_name: data.client_name,
      status:           'PENDING_CLIENT',
    }).select('id,status,consultation_date,consultation_time,created_at').single();
    if (!error && r) setWillsReferral(r);
    setWillsReferralLoading(false);
  }

  // Issue a portal activation invite to the client. The server generates a
  // single-use 48h token, delivers the link only to the contact on file, and
  // stamps gap_analysis_sent_at + the journey. No login exists until the
  // client confirms their ID and sets a password on the /activate page.
  async function releaseToPortal() {
    if (!data.client_sa_id) return;
    setConfirmRelease(false);
    setReleasing(true);
    setReleaseResult(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Not signed in');
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/client-portal-release`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
          body: JSON.stringify({ sa_id_number: data.client_sa_id }),
        },
      );
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || `Release failed (${res.status})`);
      if (!data.gap_analysis_sent_at && json.gap_analysis_sent) {
        setF('gap_analysis_sent_at', new Date().toISOString());
      }
      setReleaseResult({
        ok: true,
        alreadyActivated: !!json.already_activated,
        linkSent: !!json.link_sent,
        link: json.activation_link,
        sentTo: json.sent_to_masked || '',
        expiresAt: json.invite_expires_at || '',
        notes: Array.isArray(json.notes) ? json.notes : [],
      });
    } catch (e) {
      setReleaseResult({ ok: false, msg: (e as Error).message });
    } finally {
      setReleasing(false);
    }
  }

  // Load tax practitioner referral for this FNA
  useEffect(() => {
    if (!fnaId) return;
    supabase.from('tax_referrals')
      .select('id,status,consultation_date,consultation_time,created_at')
      .eq('fna_id', fnaId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single()
      .then(({ data: r }) => { if (r) setTaxReferral(r); });
  }, [fnaId]);

  async function sendTaxReferral() {
    if (!fnaId || !data.client_sa_id) return;
    setTaxReferralLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setTaxReferralLoading(false); return; }
    const picked = taxPractitioners.find(p => p.id === selectedPractitionerId);
    const { data: r, error } = await supabase.from('tax_referrals').insert({
      adviser_id:       user.id,
      fna_id:           fnaId,
      client_sa_id:     data.client_sa_id,
      client_full_name: data.client_name,
      status:           'PENDING_CLIENT',
      // No practitioner selected -> omit both fields, DB default
      // ('Partridg3 Tax Partner') covers it until one is approved.
      ...(picked ? { provider_collaborator_id: picked.id, provider_name: picked.full_name } : {}),
    }).select('id,status,consultation_date,consultation_time,created_at').single();
    if (!error && r) setTaxReferral(r);
    setTaxReferralLoading(false);
  }

  // Load existing FNA
  useEffect(() => {
    if (!fnaId) return;
    supabase.from('fna_records').select('*').eq('id', fnaId).single()
      .then(({ data: row }) => {
        if (row) {
          const fnaData = row as unknown as FnaData;
          // Back-fill DOB and age from SA ID (SA clients) or clients table (foreign nationals)
          if (!fnaData.date_of_birth && fnaData.client_sa_id) {
            const parsed = parseSaId(fnaData.client_sa_id);
            if (parsed) {
              fnaData.date_of_birth = parsed.dob;
              if (!fnaData.client_age) fnaData.client_age = parsed.age;
              if (!fnaData.ret_current_age) fnaData.ret_current_age = parsed.age;
            } else {
              // Foreign national — load DOB from clients table
              supabase.from('clients').select('date_of_birth').eq('sa_id_number', fnaData.client_sa_id).single()
                .then(({ data: cl }) => {
                  if (!cl?.date_of_birth) return;
                  const b = new Date(cl.date_of_birth);
                  const t = new Date();
                  let age = t.getFullYear() - b.getFullYear();
                  if (t < new Date(t.getFullYear(), b.getMonth(), b.getDate())) age--;
                  setData(d => ({
                    ...d,
                    date_of_birth: cl.date_of_birth,
                    client_age: d.client_age || age,
                    ret_current_age: d.ret_current_age || age,
                  }));
                });
            }
          }
          setData(fnaData);
          setStep(row.current_step ?? 0);
          prevDataRef.current = { ...fnaData };
          setLoaded(true);
        }
      });
    supabase.from('fna_funeral_members').select('*').eq('fna_id', fnaId).order('sort_order')
      .then(({ data: rows }) => { if (rows) setFuneralMembers(rows as FuneralMember[]); });
    supabase.from('fna_education_needs').select('*').eq('fna_id', fnaId).order('sort_order')
      .then(({ data: rows }) => { if (rows) setEducationChildren(rows as EducationChild[]); });
    // Load client's self-disclosed STI assets (from Covey /short-term page)
    supabase.from('fna_records').select('client_sa_id').eq('id', fnaId).single()
      .then(({ data: rec }) => {
        if (rec?.client_sa_id) {
          supabase.from('short_term_assets').select('id,category,description,estimated_value,is_insured,insurer')
            .eq('sa_id_number', rec.client_sa_id).order('created_at')
            .then(({ data: assets }) => { if (assets) setStiAssets(assets); });
        }
      });
    supabase.from('fna_audit_log').select('*').eq('fna_id', fnaId)
      .order('changed_at', { ascending: false }).limit(50)
      .then(({ data: rows }) => { if (rows) setAuditLog(rows as typeof auditLog); });
  }, [fnaId]);

  // Pre-fill client from query param
  useEffect(() => {
    const saId = searchParams.get('saId');
    if (saId && !fnaId) {
      const parsed = parseSaId(saId);
      supabase.from('clients').select('sa_id_number,full_name,date_of_birth,id_type').eq('sa_id_number', saId).single()
        .then(({ data: c }) => {
          if (!c) return;
          // For SA IDs, derive DOB from the ID number; for all others use the stored DOB
          const saIdParsed = parsed && (!c.id_type || c.id_type === 'SA_ID') ? parsed : null;
          const dbDob = (c as Record<string, unknown>).date_of_birth as string | null;
          const effectiveDob = saIdParsed?.dob ?? dbDob ?? '';
          const effectiveAge = saIdParsed?.age ?? (dbDob ? (() => {
            const b = new Date(dbDob);
            const t = new Date();
            let a = t.getFullYear() - b.getFullYear();
            if (t < new Date(t.getFullYear(), b.getMonth(), b.getDate())) a--;
            return a;
          })() : 0);
          setData(d => ({
            ...d,
            client_sa_id:    c.sa_id_number,
            client_name:     (c as Record<string, unknown>).full_name as string ?? '',
            ...(effectiveDob ? {
              date_of_birth:   effectiveDob,
              client_age:      d.client_age || effectiveAge,
              ret_current_age: d.ret_current_age || effectiveAge,
            } : {}),
          }));
        });
    }
  }, [searchParams, fnaId]);

  const setF = useCallback(<K extends keyof FnaData>(field: K, value: FnaData[K]) => {
    setData(d => ({ ...d, [field]: value }));
  }, []);

  // Auto-save with debounce — guarded until initial DB load is complete
  useEffect(() => {
    if (!loaded || !data.client_sa_id) return;
    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    saveTimeout.current = setTimeout(() => persistSave(), 2000);
    return () => { if (saveTimeout.current) clearTimeout(saveTimeout.current); };
  }, [data, loaded]);

  async function persistSave() {
    setSaving(true);
    try {
      const { current_step: _cs, ...payload } = data;
      const toSave = { ...payload, current_step: step, updated_at: new Date().toISOString() };
      if (fnaId) {
        const { error } = await supabase.from('fna_records').update(toSave).eq('id', fnaId);
        if (error) {
          setSaveMsg(`Save failed: ${error.message}`);
          setTimeout(() => setSaveMsg(''), 6000);
          return;
        }
        await logChanges(fnaId);
      } else if (data.client_sa_id) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { data: row, error } = await supabase.from('fna_records')
          .insert({ ...toSave, adviser_id: user.id, current_step: step })
          .select('id').single();
        if (error) {
          setSaveMsg(`Save failed: ${error.message}`);
          setTimeout(() => setSaveMsg(''), 6000);
          return;
        }
        if (row) {
          setFnaId(row.id);
          navigate(`/fna/${row.id}`, { replace: true });
          prevDataRef.current = { ...data };
        }
      }
      setSaveMsg('Saved');
      setTimeout(() => setSaveMsg(''), 2000);
    } finally {
      setSaving(false);
    }
  }

  async function logChanges(savedId: string) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const name = user.user_metadata?.full_name || user.email || 'Adviser';
    const prev = prevDataRef.current;
    const entries = Object.keys(AUDIT_FIELDS)
      .filter(field => {
        const key = field as keyof FnaData;
        const oldVal = String(prev[key] ?? '');
        const newVal = String(data[key] ?? '');
        return oldVal !== newVal;
      })
      .map(field => ({
        fna_id: savedId,
        field_name: field,
        field_label: AUDIT_FIELDS[field],
        old_value: String(prev[field as keyof FnaData] ?? '') || null,
        new_value: String(data[field as keyof FnaData] ?? '') || null,
        changed_by: user.id,
        changed_by_name: name,
        source: 'SCRAP3',
        role: 'ADVISER',
      }));
    if (entries.length > 0) {
      await supabase.from('fna_audit_log').insert(entries);
      // Refresh audit log display
      const { data: rows } = await supabase.from('fna_audit_log').select('*').eq('fna_id', savedId)
        .order('changed_at', { ascending: false }).limit(50);
      if (rows) setAuditLog(rows as typeof auditLog);
    }
    prevDataRef.current = { ...data };
  }

  async function confirmClientInfo() {
    if (!fnaId) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const confirmedAt = new Date().toISOString();
    await supabase.from('fna_records').update({
      has_pending_client_update: false,
      client_info_confirmed_at: confirmedAt,
      client_info_confirmed_by: user.id,
    }).eq('id', fnaId);
    // Mark notifications as read
    await supabase.from('fna_client_notifications').update({ read: true })
      .eq('fna_id', fnaId).eq('read', false);
    setF('has_pending_client_update', false);
    setF('client_info_confirmed_at', confirmedAt);
  }

  async function saveFuneralMembers(members: FuneralMember[]) {
    if (!fnaId) return;
    await supabase.from('fna_funeral_members').delete().eq('fna_id', fnaId);
    if (members.length > 0) {
      await supabase.from('fna_funeral_members').insert(
        members.map((m, i) => ({ ...m, fna_id: fnaId, sort_order: i, id: undefined }))
      );
    }
  }

  async function saveEducationChildren(children: EducationChild[]) {
    if (!fnaId) return;
    await supabase.from('fna_education_needs').delete().eq('fna_id', fnaId);
    if (children.length > 0) {
      await supabase.from('fna_education_needs').insert(
        children.map((c, i) => ({ ...c, fna_id: fnaId, sort_order: i, id: undefined }))
      );
    }
  }

  async function goToStep(s: number) {
    await persistSave();
    if (step === 6) await saveFuneralMembers(funeralMembers);
    if (step === 8) await saveEducationChildren(educationChildren);
    setStep(s);
    setF('current_step', s);
  }

  // ── Calculation triggers ──────────────────────────────────────────────────

  const tax = useMemo(() => (
    taxParams && data.gross_monthly_income > 0
      ? calculateTax(data.gross_monthly_income * 12, data.client_age, taxParams)
      : null
  ), [taxParams, data.gross_monthly_income, data.client_age]);

  function runLifeCoverCalc() {
    if (!tax) return;
    const result = calcLifeCover({
      netAnnualIncome: tax.netAnnual,
      incomeNeedPct: data.lc_income_need_pct,
      realReturnRate: data.lc_real_return_rate / 100,
      outstandingBond: data.lc_outstanding_bond,
      otherDebt: data.lc_other_debt,
      educationLumpSum: data.lc_education_lump_sum,
      estateCosts: data.lc_estate_costs,
      existingLiquidAssets: data.lc_existing_liquid_assets,
      existingLifeCover: data.lc_existing_cover + data.employer_group_life,
      spouseAnnualIncome: data.lc_spouse_annual_income,
      yearsToRetirement: data.lc_years_to_retirement,
    });
    setF('lc_system_recommendation', result.total);
    setF('lc_system_motivation', result.motivation);
    if (data.lc_adviser_recommendation === null) setF('lc_adviser_recommendation', result.total);
  }

  function runDDCalc() {
    if (!tax) return;
    const hasMedicalAid = (data.medical_aid_monthly_contribution ?? 0) > 0 || (data.medical_aid_members ?? 0) > 0;
    const r = calcDreadDisease(
      tax.grossAnnual,
      data.dd_ip_in_place,
      hasMedicalAid,
      data.health_has_gap_cover,
      data.tip_waiting_period_months,
    );
    setF('dd_system_recommendation', r.amount);
    setF('dd_system_motivation', r.motivation);
    if (data.dd_adviser_recommendation === null) setF('dd_adviser_recommendation', r.amount);
  }

  function runCDCalc() {
    if (!tax) {
      alert('Gross monthly income must be captured in Step 0 before calculating Capital Disability.');
      return;
    }
    const cdYears = Math.max(1, data.ret_retirement_age - (data.ret_current_age || data.client_age));
    const r = calcCapitalDisability({
      outstandingDebt: data.cd_outstanding_debt,
      grossAnnual: tax.grossAnnual,
      yearsToRetirement: cdYears,
      realReturnRate: data.lc_real_return_rate / 100,
      existingPermanentIPMonthly: (data.pip_existing_monthly_benefit ?? 0) + (data.employer_group_ip_monthly ?? 0),
      adaptationMonths: data.cd_adaptation_months,
    });
    setF('cd_system_recommendation', r.amount);
    setF('cd_system_motivation', r.motivation);
    if (data.cd_adviser_recommendation === null) setF('cd_adviser_recommendation', r.amount);
  }

  function runTIPCalc() {
    const r = calcIncomeProtection(data.gross_monthly_income, data.tip_existing_monthly_benefit + data.employer_group_ip_monthly, 'income protection');
    setF('tip_system_recommendation', r.amount);
    setF('tip_system_motivation', r.motivation);
    if (data.tip_adviser_recommendation === null) setF('tip_adviser_recommendation', r.amount);
  }

  function runPIPCalc() {
    const r = calcIncomeProtection(data.gross_monthly_income, data.pip_existing_monthly_benefit + data.employer_group_ip_monthly, 'income protection');
    setF('pip_system_recommendation', r.amount);
    setF('pip_system_motivation', r.motivation);
    if (data.pip_adviser_recommendation === null) setF('pip_adviser_recommendation', r.amount);
  }

  function runRetirementCalc() {
    if (!tax) return;
    const years = data.ret_retirement_age - (data.ret_current_age || data.client_age);
    if (years <= 0) return;
    const r = calcRetirementGap({
      currentSavings: data.ret_current_savings,
      monthlyContribution: data.ret_monthly_contribution,
      grossAnnual: tax.grossAnnual,
      yearsToRetirement: years,
      retirementAge: data.ret_retirement_age,
      realReturnRate: data.ret_real_return_pct / 100,
      drawdownRate: data.ret_drawdown_rate / 100,
      replacementRatio: data.ret_replacement_ratio,
      marginalTaxRate: tax.marginalRate,
    });
    setData(prev => ({
      ...prev,
      ret_system_gap: r.gap,
      ret_target_capital: r.targetCapital,
      ret_target_income: r.targetIncome,
      ret_monthly_income_retirement: r.monthlyIncomeRetirement,
      ret_fv_savings: r.fvSavings,
      ret_fv_contributions: r.fvContributions,
      ret_projected_portfolio: r.projectedPortfolio,
      ret_additional_monthly_needed: r.additionalMonthlyNeeded,
      ret_additional_monthly_after_tax: r.additionalMonthlyAfterTax,
      ret_early_retirement_flag: r.earlyRetirementFlag,
      // Only default adviser rec if not yet set
      ret_adviser_monthly_rec: prev.ret_adviser_monthly_rec ?? r.additionalMonthlyNeeded,
      ret_system_motivation: r.motivation,
    }));
  }

  function runEFCalc() {
    const r = calcEmergencyFund(data.ef_monthly_essential_expenses, data.ef_months_target, data.ef_existing_liquid_savings);
    setF('ef_system_recommendation', r.gap);
    setF('ef_system_motivation', r.motivation);
    if (data.ef_adviser_recommendation === null) setF('ef_adviser_recommendation', r.gap);
  }

  function runEstateCalc(override?: Partial<FnaData>) {
    if (!taxParams) return;
    const d = override ? { ...data, ...override } : data;
    const gross = d.est_property_value + d.est_investment_value + d.est_business_value + d.est_other_assets_value + d.est_life_cover_in_estate;
    const marginalRate = tax?.marginalRate ?? 0;
    const r = calcEstateLiquiditySimple(
      gross, d.est_cgt_base_cost,
      d.est_liquid_assets, d.est_life_cover_in_estate,
      marginalRate, taxParams, d.est_liabilities, d.est_spousal_bequest
    );
    setData(prev => ({
      ...prev,
      est_gross_estate_value: gross,
      est_executor_fee: r.executorFee,
      est_estate_duty: r.estateDuty,
      est_cgt_tax: r.cgtTax,
      est_total_settlement: r.totalCosts,
      est_system_liquidity_gap: r.gap,
      est_system_motivation: r.motivation,
    }));
  }

  // Auto-recompute retirement whenever any input changes
  useEffect(() => {
    if (!tax) return;
    runRetirementCalc();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    data.ret_current_savings, data.ret_monthly_contribution, data.ret_real_return_pct,
    data.ret_current_age, data.ret_retirement_age, data.ret_drawdown_rate,
    data.ret_replacement_ratio, tax?.grossAnnual,
  ]);

  // Auto-reactive: Life Cover — recompute whenever any LC input or income changes
  useEffect(() => {
    if (!loaded || !tax) return;
    runLifeCoverCalc();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    tax?.netAnnual, data.lc_income_need_pct, data.lc_real_return_rate,
    data.lc_outstanding_bond, data.lc_other_debt, data.lc_education_lump_sum,
    data.lc_estate_costs, data.lc_existing_liquid_assets, data.lc_existing_cover,
    data.employer_group_life, data.lc_spouse_annual_income, data.lc_years_to_retirement, loaded,
  ]);

  // Auto-reactive: Dread Disease
  useEffect(() => {
    if (!loaded || !tax) return;
    runDDCalc();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tax?.grossAnnual, data.dd_existing_cover, data.dd_ip_in_place, loaded]);

  // Auto-reactive: Capital Disability + Permanent IP (shared claims criteria)
  useEffect(() => {
    if (!loaded || !tax) return;
    runCDCalc();
    runPIPCalc();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tax?.grossAnnual, data.cd_outstanding_debt, data.cd_adaptation_months,
      data.pip_existing_monthly_benefit, data.employer_group_ip_monthly, loaded]);

  // Auto-reactive: Temporary Income Protection
  useEffect(() => {
    if (!loaded || !data.gross_monthly_income) return;
    runTIPCalc();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.gross_monthly_income, data.tip_existing_monthly_benefit, data.employer_group_ip_monthly, loaded]);

  // Auto-reactive: Emergency Fund
  useEffect(() => {
    if (!loaded || !data.ef_monthly_essential_expenses) return;
    runEFCalc();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.ef_monthly_essential_expenses, data.ef_months_target, data.ef_existing_liquid_savings, loaded]);

  // Smart auto-detect: dd_ip_in_place from existing IP data
  useEffect(() => {
    if (!loaded) return;
    const hasIP = data.tip_existing_monthly_benefit > 0 || data.pip_existing_monthly_benefit > 0 || data.employer_group_ip_monthly > 0;
    if (hasIP && !data.dd_ip_in_place) setF('dd_ip_in_place', true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.tip_existing_monthly_benefit, data.pip_existing_monthly_benefit, data.employer_group_ip_monthly, loaded]);

  // Re-run estate calc whenever income changes (marginal rate affects CGT)
  useEffect(() => {
    if (!taxParams || !tax) return;
    const gross = data.est_property_value + data.est_investment_value + data.est_business_value + data.est_other_assets_value + data.est_life_cover_in_estate;
    if (gross === 0) return;
    const r = calcEstateLiquiditySimple(gross, data.est_cgt_base_cost, data.est_liquid_assets, data.est_life_cover_in_estate, tax.marginalRate, taxParams, data.est_liabilities, data.est_spousal_bequest);
    setData(prev => ({ ...prev, est_gross_estate_value: gross, est_executor_fee: r.executorFee, est_estate_duty: r.estateDuty, est_cgt_tax: r.cgtTax, est_total_settlement: r.totalCosts, est_system_liquidity_gap: r.gap, est_system_motivation: r.motivation }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tax?.marginalRate]);

  // ── Step completion status ────────────────────────────────────────────────
  function stepStatus(i: number): 'done' | 'partial' | 'empty' {
    switch (i) {
      case 0:  return data.gross_monthly_income > 0 && data.client_name ? 'done' : data.client_name ? 'partial' : 'empty';
      case 1:  return data.est_adviser_notes ? 'done' : data.est_total_settlement !== null ? 'partial' : 'empty';
      case 2:  return data.lc_adviser_motivation ? 'done' : data.lc_system_recommendation !== null ? 'partial' : 'empty';
      case 3:  return data.dd_adviser_motivation ? 'done' : data.dd_system_recommendation !== null ? 'partial' : 'empty';
      case 4:  return (!!data.cd_adviser_motivation && !!data.pip_adviser_motivation) ? 'done' : data.cd_system_recommendation !== null ? 'partial' : 'empty';
      case 5:  return data.tip_adviser_motivation ? 'done' : data.tip_system_recommendation !== null ? 'partial' : 'empty';
      case 6:  return educationChildren.length > 0 ? 'done' : 'empty';
      case 7:  return funeralMembers.length > 0 ? 'done' : 'empty';
      case 8:  return data.ret_adviser_notes ? 'done' : data.ret_system_gap !== null ? 'partial' : 'empty';
      case 9:  return data.ef_adviser_motivation ? 'done' : data.ef_system_recommendation !== null ? 'partial' : 'empty';
      case 10: return data.sti_adviser_recommendation ? 'done' : (data.sti_total_monthly > 0 || data.sti_vehicles_insured) ? 'partial' : 'empty';
      case 11: return data.health_adviser_recommendation ? 'done' : data.health_has_gap_cover ? 'partial' : (data.medical_aid_scheme ? 'partial' : 'empty');
      case 12: return data.bus_adviser_motivation ? 'done' : data.bus_is_business_owner !== null ? 'partial' : 'empty';
      case 13: return data.tax_planning_adviser_notes ? 'done' : data.tax_ra_annual_contribution !== null ? 'partial' : 'empty';
      case 14: return data.gross_monthly_income > 0 ? 'done' : 'empty';
      case 15: return data.adviser_signed_off ? 'done' : 'empty';
      default: return 'empty';
    }
  }

  // ── Step Renderers ────────────────────────────────────────────────────────

  function handleEstateChange<K extends keyof FnaData>(field: K, value: FnaData[K]) {
    const updated = { ...data, [field]: value };
    setData(updated);
    // Auto-calc on every change if taxParams is available
    if (taxParams) {
      const gross = updated.est_property_value + updated.est_investment_value + updated.est_business_value + updated.est_other_assets_value + updated.est_life_cover_in_estate;
      const marginalRate = tax?.marginalRate ?? 0;
      const r = calcEstateLiquiditySimple(gross, updated.est_cgt_base_cost, updated.est_liquid_assets, updated.est_life_cover_in_estate, marginalRate, taxParams, updated.est_liabilities, updated.est_spousal_bequest);
      setData(prev => ({ ...prev, [field]: value, est_gross_estate_value: gross, est_executor_fee: r.executorFee, est_estate_duty: r.estateDuty, est_cgt_tax: r.cgtTax, est_total_settlement: r.totalCosts, est_system_liquidity_gap: r.gap, est_system_motivation: r.motivation }));
    }
  }

  function renderStepClientProfile() {
    const MARITAL_OPTIONS = [
      { value: 'NOT_CAPTURED', label: 'Not captured' },
      { value: 'SINGLE',              label: 'Single' },
      { value: 'MARRIED_COP',         label: 'Married — Community of Property' },
      { value: 'MARRIED_ANC',         label: 'Married — ANC (without Accrual)' },
      { value: 'MARRIED_ANC_ACCRUAL', label: 'Married — ANC with Accrual' },
      { value: 'DIVORCED',            label: 'Divorced' },
      { value: 'WIDOWED',             label: 'Widowed' },
    ];

    const sourceBadge = (source: string) => ({
      SCRAP3:      { bg: 'rgba(52,211,153,0.12)',  color: '#34D399', label: 'Adviser · Scrap3' },
      COVEY:       { bg: 'rgba(99,102,241,0.12)',  color: '#818CF8', label: 'Client · Covey' },
      ADVISER_APP: { bg: 'rgba(251,191,36,0.12)',  color: '#FBBF24', label: 'Adviser · App' },
    }[source] ?? { bg: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.4)', label: source });

    return (
      <div className="space-y-4">

        {/* ── Pending client update banner ──────────────────────────────── */}
        {data.has_pending_client_update && (
          <div className="px-4 py-3 rounded-xl flex items-start justify-between gap-3"
            style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.35)' }}>
            <div>
              <p className="text-sm font-semibold" style={{ color: '#FBBF24' }}>
                ⚠ Client has updated their information
              </p>
              <p className="text-xs mt-0.5" style={{ color: 'rgba(251,191,36,0.7)' }}>
                Review the highlighted changes in the Change History below, then confirm to proceed.
              </p>
            </div>
            <button onClick={confirmClientInfo}
              className="flex-shrink-0 px-4 py-2 rounded-xl text-xs font-bold"
              style={{ background: 'rgba(251,191,36,0.15)', border: '1px solid rgba(251,191,36,0.4)', color: '#FBBF24' }}>
              ✓ Confirm Info
            </button>
          </div>
        )}

        {/* ── Link Client ───────────────────────────────────────────────── */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-3">Link Client</h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="relative">
              <Label>Client ID Number</Label>
              <input value={data.client_sa_id}
                onChange={async e => {
                  setF('client_sa_id', e.target.value);
                  setClientSearch(e.target.value);
                  if (e.target.value.length >= 3) {
                    const { data: res } = await supabase.from('clients')
                      .select('sa_id_number,full_name,email,phone_number')
                      .ilike('sa_id_number', `%${e.target.value}%`)
                      .limit(5);
                    setClientResults((res ?? []).map((r: { sa_id_number: string; full_name: string }) => ({
                      id_number: r.sa_id_number, name: r.full_name,
                    })));
                  }
                }}
                placeholder="Search by ID number…"
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
              {clientResults.length > 0 && clientSearch && (
                <div className="absolute top-full left-0 right-0 mt-1 rounded-xl overflow-hidden z-10"
                  style={{ background: '#0F1E19', border: '1px solid rgba(52,211,153,0.2)' }}>
                  {clientResults.map(c => (
                    <button key={c.id_number} onClick={async () => {
                      setF('client_sa_id', c.id_number);
                      setF('client_name', c.name);
                      // Pre-fill email/phone from clients table if not yet captured
                      const { data: full } = await supabase.from('clients')
                        .select('email,phone_number,date_of_birth')
                        .eq('sa_id_number', c.id_number).single();
                      if (full) {
                        if (full.email && !data.client_email) setF('client_email', full.email);
                        if (full.phone_number && !data.client_phone) setF('client_phone', full.phone_number);
                        if (full.date_of_birth && !data.date_of_birth) setF('date_of_birth', full.date_of_birth);
                      }
                      setClientResults([]);
                      setClientSearch('');
                    }} className="w-full text-left px-4 py-2.5 text-sm hover:bg-white/5" style={{ color: '#fff' }}>
                      <span style={{ color: '#34D399' }}>{c.id_number}</span> — {c.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <Label>Full Name</Label>
              <input value={data.client_name} onChange={e => setF('client_name', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
          </div>
          {data.client_info_confirmed_at && (
            <p className="mt-3 text-xs" style={{ color: 'rgba(52,211,153,0.6)' }}>
              ✓ Client info confirmed {new Date(data.client_info_confirmed_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
          )}
        </Card>

        {/* ── Personal Details ──────────────────────────────────────────── */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Personal Details</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Date of Birth</Label>
              <input type="date" value={data.date_of_birth}
                onChange={e => setF('date_of_birth', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
            <div>
              <Label>Marital Status</Label>
              <select value={data.marital_status} onChange={e => setF('marital_status', e.target.value as FnaData['marital_status'])}
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: data.marital_status === 'NOT_CAPTURED' ? 'rgba(255,255,255,0.3)' : '#fff', outline: 'none' }}>
                {MARITAL_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <NumInput label="Number of Dependants" value={data.number_of_dependants} onChange={v => setF('number_of_dependants', v)} step={1} />
            <NumInput label="Age" value={data.client_age} onChange={v => setF('client_age', v)} step={1} />
          </div>
          {['MARRIED_COP', 'MARRIED_ANC', 'MARRIED_ANC_ACCRUAL'].includes(data.marital_status) && (
            <div className="mt-3 px-3 py-2 rounded-xl text-xs" style={{ background: 'rgba(167,139,250,0.08)', border: '1px solid rgba(167,139,250,0.2)', color: 'rgba(255,255,255,0.6)' }}>
              {data.marital_status === 'MARRIED_COP'
                ? '⚖️ Community of Property — all assets & liabilities shared equally. Estate planning requires joint structuring.'
                : data.marital_status === 'MARRIED_ANC'
                ? '⚖️ ANC without Accrual — estates remain separate. Life cover & estate planning structured independently.'
                : '⚖️ ANC with Accrual — estates separated but growth is shared on dissolution. Consider this in estate planning.'}
            </div>
          )}
        </Card>

        {/* ── Contact Details ───────────────────────────────────────────── */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Contact Details</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Email Address</Label>
              <input type="email" value={data.client_email} onChange={e => setF('client_email', e.target.value)}
                placeholder="client@email.com"
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
            <div>
              <Label>Phone Number</Label>
              <input type="tel" value={data.client_phone} onChange={e => setF('client_phone', e.target.value)}
                placeholder="+27 71 000 0000"
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
          </div>
        </Card>

        {/* ── Employment & Income ───────────────────────────────────────── */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Employment & Income</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Employer Name</Label>
              <input value={data.employer_name} onChange={e => setF('employer_name', e.target.value)}
                placeholder="e.g. Standard Bank, Self-employed"
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
            <div>
              <Label>Occupation / Job Title</Label>
              <input value={data.occupation} onChange={e => setF('occupation', e.target.value)}
                placeholder="e.g. Senior Engineer, Doctor"
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
            <div>
              <Label>Income Type</Label>
              <select value={data.income_type} onChange={e => setF('income_type', e.target.value as FnaData['income_type'])}
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}>
                <option value="SALARIED">Salaried (PAYE)</option>
                <option value="SELF_EMPLOYED">Self-employed / Commission</option>
                <option value="MIXED">Mixed (salary + commission)</option>
              </select>
            </div>
            <MoneyInput label="Gross Monthly Income (R)" value={data.gross_monthly_income} onChange={v => setF('gross_monthly_income', v)} />
          </div>
        </Card>

        {/* ── Group / Employer Benefits ─────────────────────────────────── */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Group / Employer Benefits</h3>
          <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Employer-provided benefits offset individual cover needs. Include only confirmed scheme benefits — not estimates.
          </p>
          <div className="grid grid-cols-2 gap-4">
            <MoneyInput label="Group Life Cover (R lump sum)" value={data.employer_group_life} onChange={v => setF('employer_group_life', v)} />
            <MoneyInput label="Group Capital Disability (R lump sum)" value={data.employer_group_disability_monthly} onChange={v => setF('employer_group_disability_monthly', v)} />
            <MoneyInput label="Group IP Monthly Benefit (R/month)" value={data.employer_group_ip_monthly} onChange={v => setF('employer_group_ip_monthly', v)} />
            <MoneyInput label="Group Funeral Benefit (R lump sum)" value={data.employer_group_funeral} onChange={v => setF('employer_group_funeral', v)} />
          </div>
        </Card>

        {/* ── Medical Aid ───────────────────────────────────────────────── */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Medical Aid</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Medical Aid Scheme</Label>
              <input value={data.medical_aid_scheme} onChange={e => setF('medical_aid_scheme', e.target.value)}
                placeholder="e.g. Discovery Health, Bonitas"
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
            <div>
              <Label>Plan / Option</Label>
              <input value={data.medical_aid_plan} onChange={e => setF('medical_aid_plan', e.target.value)}
                placeholder="e.g. Classic Comprehensive"
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
            <NumInput label="Number of Members on Scheme" value={data.medical_aid_members} onChange={v => setF('medical_aid_members', v)} step={1} />
            <MoneyInput label="Monthly Contribution (R)" value={data.medical_aid_monthly_contribution} onChange={v => setF('medical_aid_monthly_contribution', v)} />
          </div>
        </Card>

        {/* ── Income & Tax Panel ──────────────────────────────────────── */}
        {tax ? (
          <Card>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">Income & Tax Overview</h3>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-medium" style={{ background: 'rgba(201,169,110,0.1)', color: '#C9A96E', border: '1px solid rgba(201,169,110,0.25)' }}>
                Auto-calculated · not tax advice
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3 mb-3">
              {[
                { label: 'Gross Annual Income', value: fmt(tax.grossAnnual) },
                { label: 'Annual Tax (after rebates)', value: fmt(tax.totalTax) },
                { label: 'Effective Tax Rate', value: fmtPct(tax.effectiveRate) },
                { label: 'Marginal Tax Rate', value: fmtPct(tax.marginalRate) },
                { label: 'Net Monthly Take-Home', value: fmt(tax.netMonthly), highlight: true },
                { label: 'After Medical Aid', value: fmt(Math.max(0, tax.netMonthly - (data.medical_aid_monthly_contribution || 0))), highlight: true },
              ].map(({ label, value, highlight }) => (
                <div key={label} className="p-3 rounded-xl" style={{ background: highlight ? 'rgba(52,211,153,0.06)' : 'rgba(255,255,255,0.03)', border: highlight ? '1px solid rgba(52,211,153,0.15)' : '1px solid rgba(255,255,255,0.04)' }}>
                  <div className="text-[10px] mb-1 uppercase tracking-wide" style={{ color: 'rgba(255,255,255,0.35)' }}>{label}</div>
                  <div className="text-sm font-mono font-semibold" style={{ color: highlight ? '#34D399' : '#fff' }}>{value}</div>
                </div>
              ))}
            </div>
            <div className="px-3 py-2.5 rounded-xl" style={{ background: 'rgba(167,139,250,0.07)', border: '1px solid rgba(167,139,250,0.18)' }}>
              <span className="text-xs font-semibold" style={{ color: '#A78BFA' }}>RA Opportunity: </span>
              <span className="text-xs" style={{ color: 'rgba(255,255,255,0.55)' }}>
                Max RA deductible this tax year: <strong className="text-white">{fmt(tax.raMaxDeductible)}</strong>.
                At {fmtPct(tax.marginalRate)} marginal rate, estimated annual tax saving: <strong style={{ color: '#34D399' }}>{fmt(tax.raTaxSaving)}</strong>.
              </span>
            </div>
          </Card>
        ) : data.gross_monthly_income === 0 ? (
          <div className="px-4 py-3 rounded-xl text-xs" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.3)' }}>
            Enter gross monthly income above to see live tax calculations
          </div>
        ) : null}

        {/* ── Audit Trail ───────────────────────────────────────────────── */}
        {auditLog.length > 0 && (
          <Card>
            <h3 className="text-sm font-semibold text-white mb-4">Change History</h3>
            <div className="space-y-0">
              {auditLog.map(entry => {
                const badge = sourceBadge(entry.source);
                const isClientChange = entry.role === 'CLIENT';
                return (
                  <div key={entry.id}
                    className="flex items-start gap-3 py-3"
                    style={{
                      borderBottom: '1px solid rgba(255,255,255,0.05)',
                      background: isClientChange && data.has_pending_client_update ? 'rgba(251,191,36,0.04)' : 'transparent',
                      marginLeft: -4, marginRight: -4, paddingLeft: 4, paddingRight: 4,
                      borderRadius: isClientChange && data.has_pending_client_update ? 8 : 0,
                    }}>
                    <div className="flex-1 min-w-0">
                      <span className="text-xs font-semibold text-white">{entry.field_label}</span>
                      <span className="text-xs mx-1.5" style={{ color: 'rgba(255,255,255,0.3)' }}>changed</span>
                      {entry.old_value && (
                        <>
                          <span className="text-xs font-mono px-1 py-0.5 rounded" style={{ background: 'rgba(248,113,113,0.1)', color: '#F87171' }}>
                            {entry.old_value}
                          </span>
                          <span className="text-xs mx-1" style={{ color: 'rgba(255,255,255,0.2)' }}>→</span>
                        </>
                      )}
                      <span className="text-xs font-mono px-1 py-0.5 rounded" style={{ background: 'rgba(52,211,153,0.1)', color: '#34D399' }}>
                        {entry.new_value || '—'}
                      </span>
                    </div>
                    <div className="text-right flex-shrink-0 space-y-1">
                      <div className="text-xs font-medium" style={{ color: 'rgba(255,255,255,0.6)' }}>
                        {entry.changed_by_name}
                      </div>
                      <div className="flex items-center gap-1 justify-end">
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full"
                          style={{ background: badge.bg, color: badge.color }}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-[10px]" style={{ color: 'rgba(255,255,255,0.25)' }}>
                        {new Date(entry.changed_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}
                        {' '}
                        {new Date(entry.changed_at).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </div>
    );
  }

  function renderStepWillEstate() {
    const gross = data.est_property_value + data.est_investment_value + data.est_business_value + data.est_other_assets_value + data.est_life_cover_in_estate;
    const hasResults = data.est_total_settlement !== null;
    const gap = data.est_system_liquidity_gap ?? 0;

    const ASSET_ROWS: { label: string; field: keyof FnaData; note?: string }[] = [

      { label: 'Primary residence & property (R)', field: 'est_property_value', note: 'Executor fees apply on this value' },
      { label: 'Investment portfolio & savings (R)', field: 'est_investment_value', note: 'Excl. TFSA (passes outside estate)' },
      { label: 'Business interests (R)', field: 'est_business_value' },
      { label: 'Motor vehicles & other assets (R)', field: 'est_other_assets_value' },
      { label: 'Life cover written INTO the estate (R)', field: 'est_life_cover_in_estate', note: 'No beneficiary nominated — attracts executor fees & estate duty' },
    ];

    return (
      <div className="space-y-4">
        {data.client_name && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs"
            style={{ background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.12)' }}>
            <span style={{ color: '#34D399' }}>●</span>
            <span style={{ color: 'rgba(255,255,255,0.6)' }}>Linked to:</span>
            <strong className="text-white">{data.client_name}</strong>
            <span className="font-mono" style={{ color: 'rgba(255,255,255,0.3)' }}>{data.client_sa_id}</span>
          </div>
        )}

        {/* Will Status */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Will Status</h3>
          <div className="flex items-center gap-4 mb-4">
            {[true, false].map(v => (
              <button key={String(v)} onClick={() => setF('will_exists', v)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all"
                style={data.will_exists === v ? {
                  background: v ? 'rgba(52,211,153,0.12)' : 'rgba(248,113,113,0.1)',
                  border: `1px solid ${v ? 'rgba(52,211,153,0.4)' : 'rgba(248,113,113,0.3)'}`,
                  color: v ? '#34D399' : '#F87171',
                } : {
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.07)',
                  color: 'rgba(255,255,255,0.4)',
                }}>
                {v ? '✓ Has a Will' : '✕ No Will'}
              </button>
            ))}
          </div>
          {!data.will_exists && (
            <div className="px-4 py-3 rounded-xl text-xs" style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', color: '#FCD34D' }}>
              Without a valid Will, the estate is wound up under the Intestate Succession Act 81 of 1987. Assets distribute by formula — the client's actual wishes are not guaranteed. A Will is a priority action item.
            </div>
          )}
          {data.will_exists && (
            <div>
              <Label>When was the Will last updated?</Label>
              <input value={data.will_last_updated}
                onChange={e => setF('will_last_updated', e.target.value)}
                placeholder="e.g. March 2024"
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
              <p className="mt-1.5 text-xs" style={{ color: 'rgba(255,255,255,0.3)' }}>
                A Will should be reviewed after every major life event: marriage, divorce, birth of a child, acquisition of a major asset, or death of a beneficiary.
              </p>
            </div>
          )}
        </Card>

        {/* Wills Specialist Referral */}
        {!data.will_exists && fnaId && (
          <Card>
            <div className="flex items-start justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">Wills Specialist Consultation</h3>
              {willsReferral && (
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full" style={{
                  background: willsReferral.status === 'PENDING_CLIENT' ? 'rgba(251,191,36,.12)' :
                    willsReferral.status === 'CLIENT_ACCEPTED' || willsReferral.status === 'SENT_TO_PROVIDER' ? 'rgba(96,165,250,.12)' :
                    willsReferral.status === 'BOOKED' ? 'rgba(52,211,153,.12)' :
                    willsReferral.status === 'CLIENT_DECLINED' ? 'rgba(239,68,68,.12)' : 'rgba(255,255,255,.06)',
                  color: willsReferral.status === 'PENDING_CLIENT' ? '#FBBF24' :
                    willsReferral.status === 'CLIENT_ACCEPTED' || willsReferral.status === 'SENT_TO_PROVIDER' ? '#60A5FA' :
                    willsReferral.status === 'BOOKED' ? '#34D399' :
                    willsReferral.status === 'CLIENT_DECLINED' ? '#FCA5A5' : '#9CA3AF',
                }}>
                  {willsReferral.status.replace(/_/g, ' ')}
                </span>
              )}
            </div>

            {/* No referral yet */}
            {!willsReferral && (
              <>
                <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
                  This client does not have a valid Will. An invite will be sent to the client via Covey. Once they accept, the referral is forwarded to the wills specialist who will arrange a Will &amp; estate plan consultation.
                </p>
                <button onClick={sendWillsReferral} disabled={willsReferralLoading || !data.client_sa_id}
                  className="w-full py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50 transition-opacity"
                  style={{ background: 'rgba(52,211,153,0.12)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }}>
                  {willsReferralLoading ? 'Sending…' : 'Set Up Consultation — Send Invite to Client'}
                </button>
                {!data.client_sa_id && (
                  <p className="mt-2 text-xs text-center" style={{ color: 'rgba(255,255,255,0.3)' }}>Link a client above first</p>
                )}
              </>
            )}

            {/* Awaiting client */}
            {willsReferral?.status === 'PENDING_CLIENT' && (
              <>
                <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl mb-3" style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)' }}>
                  <div className="w-2 h-2 rounded-full bg-amber-400 animate-pulse flex-shrink-0" />
                  <span className="text-xs" style={{ color: '#FBBF24' }}>Awaiting client acceptance in Covey — invite sent {new Date(willsReferral.created_at).toLocaleDateString('en-ZA')}</span>
                </div>
                <button onClick={sendWillsReferral} disabled={willsReferralLoading}
                  className="text-xs px-3 py-1.5 rounded-lg transition-opacity disabled:opacity-50"
                  style={{ color: 'rgba(255,255,255,0.4)', border: '1px solid rgba(255,255,255,0.1)' }}>
                  Resend invite
                </button>
              </>
            )}

            {/* Client accepted — book consultation */}
            {(willsReferral?.status === 'CLIENT_ACCEPTED' || willsReferral?.status === 'SENT_TO_PROVIDER') && (
              <>
                <div className="px-3 py-2.5 rounded-xl mb-4 text-xs" style={{ background: 'rgba(96,165,250,0.08)', border: '1px solid rgba(96,165,250,0.2)', color: '#93C5FD' }}>
                  ✓ Client accepted — referral sent to wills specialist. Book the consultation date below once confirmed.
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Consultation Date</Label>
                    <input type="date" value={willsReferral.consultation_date || ''}
                      onChange={async e => {
                        const val = e.target.value;
                        await supabase.from('wills_referrals').update({ consultation_date: val, status: 'BOOKED', updated_at: new Date().toISOString() }).eq('id', willsReferral.id);
                        setWillsReferral(r => r ? { ...r, consultation_date: val, status: 'BOOKED' } : r);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-sm"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                  </div>
                  <div>
                    <Label>Time</Label>
                    <input type="time" value={willsReferral.consultation_time || ''}
                      onChange={async e => {
                        const val = e.target.value;
                        await supabase.from('wills_referrals').update({ consultation_time: val, updated_at: new Date().toISOString() }).eq('id', willsReferral.id);
                        setWillsReferral(r => r ? { ...r, consultation_time: val } : r);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-sm"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                  </div>
                </div>
              </>
            )}

            {/* Client declined */}
            {willsReferral?.status === 'CLIENT_DECLINED' && (
              <>
                <div className="px-3 py-2.5 rounded-xl mb-3 text-xs" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: '#FCA5A5' }}>
                  Client declined the referral. You can resend the invitation at any time.
                </div>
                <button onClick={sendWillsReferral} disabled={willsReferralLoading}
                  className="w-full py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50"
                  style={{ background: 'rgba(52,211,153,0.12)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }}>
                  Resend Invitation
                </button>
              </>
            )}

            {/* Booked */}
            {willsReferral?.status === 'BOOKED' && (
              <div className="px-3 py-2.5 rounded-xl text-xs" style={{ background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.2)', color: '#34D399' }}>
                ✓ Consultation booked{willsReferral.consultation_date ? ` — ${willsReferral.consultation_date}${willsReferral.consultation_time ? ' at ' + willsReferral.consultation_time : ''}` : ''}
              </div>
            )}
          </Card>
        )}

        {/* Tax Practitioner Referral — adviser's judgment call, no gating flag (unlike
            Wills, there's no "does the client have a tax practitioner" data field yet) */}
        {fnaId && (
          <Card>
            <div className="flex items-start justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">Tax Practitioner Consultation</h3>
              {taxReferral && (
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full" style={{
                  background: taxReferral.status === 'PENDING_CLIENT' ? 'rgba(251,191,36,.12)' :
                    taxReferral.status === 'CLIENT_ACCEPTED' || taxReferral.status === 'SENT_TO_PROVIDER' ? 'rgba(96,165,250,.12)' :
                    taxReferral.status === 'BOOKED' ? 'rgba(52,211,153,.12)' :
                    taxReferral.status === 'CLIENT_DECLINED' ? 'rgba(239,68,68,.12)' : 'rgba(255,255,255,.06)',
                  color: taxReferral.status === 'PENDING_CLIENT' ? '#FBBF24' :
                    taxReferral.status === 'CLIENT_ACCEPTED' || taxReferral.status === 'SENT_TO_PROVIDER' ? '#60A5FA' :
                    taxReferral.status === 'BOOKED' ? '#34D399' :
                    taxReferral.status === 'CLIENT_DECLINED' ? '#FCA5A5' : '#9CA3AF',
                }}>
                  {taxReferral.status.replace(/_/g, ' ')}
                </span>
              )}
            </div>

            {/* No referral yet */}
            {!taxReferral && (
              <>
                <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
                  If this client's tax situation needs expert input — annual return, provisional tax, RA/CGT planning — send an invite via Covey. Once they accept, the referral is forwarded to a registered tax practitioner.
                </p>
                {taxPractitioners.length > 0 && (
                  <div className="mb-3">
                    <Label>Tax Practitioner (optional — leave blank for the general Partridg3 tax partner)</Label>
                    <select value={selectedPractitionerId} onChange={e => setSelectedPractitionerId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg text-sm"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}>
                      <option value="" style={{ color: '#000' }}>General Partridg3 Tax Partner</option>
                      {taxPractitioners.map(p => (
                        <option key={p.id} value={p.id} style={{ color: '#000' }}>
                          {p.full_name}{p.city ? ` — ${p.city}, ${p.province}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <button onClick={sendTaxReferral} disabled={taxReferralLoading || !data.client_sa_id}
                  className="w-full py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50 transition-opacity"
                  style={{ background: 'rgba(180,83,9,0.12)', color: '#D97706', border: '1px solid rgba(180,83,9,0.3)' }}>
                  {taxReferralLoading ? 'Sending…' : 'Set Up Consultation — Send Invite to Client'}
                </button>
                {!data.client_sa_id && (
                  <p className="mt-2 text-xs text-center" style={{ color: 'rgba(255,255,255,0.3)' }}>Link a client above first</p>
                )}
              </>
            )}

            {/* Awaiting client */}
            {taxReferral?.status === 'PENDING_CLIENT' && (
              <>
                <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl mb-3" style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)' }}>
                  <div className="w-2 h-2 rounded-full bg-amber-400 animate-pulse flex-shrink-0" />
                  <span className="text-xs" style={{ color: '#FBBF24' }}>Awaiting client acceptance in Covey — invite sent {new Date(taxReferral.created_at).toLocaleDateString('en-ZA')}</span>
                </div>
                <button onClick={sendTaxReferral} disabled={taxReferralLoading}
                  className="text-xs px-3 py-1.5 rounded-lg transition-opacity disabled:opacity-50"
                  style={{ color: 'rgba(255,255,255,0.4)', border: '1px solid rgba(255,255,255,0.1)' }}>
                  Resend invite
                </button>
              </>
            )}

            {/* Client accepted — book consultation */}
            {(taxReferral?.status === 'CLIENT_ACCEPTED' || taxReferral?.status === 'SENT_TO_PROVIDER') && (
              <>
                <div className="px-3 py-2.5 rounded-xl mb-4 text-xs" style={{ background: 'rgba(96,165,250,0.08)', border: '1px solid rgba(96,165,250,0.2)', color: '#93C5FD' }}>
                  ✓ Client accepted — referral sent to tax practitioner. Book the consultation date below once confirmed.
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Consultation Date</Label>
                    <input type="date" value={taxReferral.consultation_date || ''}
                      onChange={async e => {
                        const val = e.target.value;
                        await supabase.from('tax_referrals').update({ consultation_date: val, status: 'BOOKED', updated_at: new Date().toISOString() }).eq('id', taxReferral.id);
                        setTaxReferral(r => r ? { ...r, consultation_date: val, status: 'BOOKED' } : r);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-sm"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                  </div>
                  <div>
                    <Label>Time</Label>
                    <input type="time" value={taxReferral.consultation_time || ''}
                      onChange={async e => {
                        const val = e.target.value;
                        await supabase.from('tax_referrals').update({ consultation_time: val, updated_at: new Date().toISOString() }).eq('id', taxReferral.id);
                        setTaxReferral(r => r ? { ...r, consultation_time: val } : r);
                      }}
                      className="w-full px-3 py-2 rounded-lg text-sm"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                  </div>
                </div>
              </>
            )}

            {/* Client declined */}
            {taxReferral?.status === 'CLIENT_DECLINED' && (
              <>
                <div className="px-3 py-2.5 rounded-xl mb-3 text-xs" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', color: '#FCA5A5' }}>
                  Client declined the referral. You can resend the invitation at any time.
                </div>
                <button onClick={sendTaxReferral} disabled={taxReferralLoading}
                  className="w-full py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50"
                  style={{ background: 'rgba(180,83,9,0.12)', color: '#D97706', border: '1px solid rgba(180,83,9,0.3)' }}>
                  Resend Invitation
                </button>
              </>
            )}

            {/* Booked */}
            {taxReferral?.status === 'BOOKED' && (
              <div className="px-3 py-2.5 rounded-xl text-xs" style={{ background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.2)', color: '#34D399' }}>
                ✓ Consultation booked{taxReferral.consultation_date ? ` — ${taxReferral.consultation_date}${taxReferral.consultation_time ? ' at ' + taxReferral.consultation_time : ''}` : ''}
              </div>
            )}
          </Card>
        )}

        {/* Asset Breakdown */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Estate Assets</h3>
          <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Enter the current market value of each asset. The system calculates executor fees, estate duty, and CGT automatically.
          </p>
          <div className="space-y-3">
            {ASSET_ROWS.map(({ label, field, note }) => (
              <div key={String(field)}>
                <Label>{label}</Label>
                <input type="number" value={(data[field] as number) || ''}
                  onChange={e => handleEstateChange(field, (parseFloat(e.target.value) || 0) as FnaData[typeof field])}
                  className="w-full px-3 py-2 rounded-lg text-sm font-mono"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                {note && <p className="mt-1 text-xs" style={{ color: 'rgba(255,255,255,0.3)' }}>{note}</p>}
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between px-3 py-2.5 rounded-xl" style={{ background: 'rgba(255,255,255,0.04)' }}>
            <span className="text-xs font-semibold" style={{ color: 'rgba(255,255,255,0.5)' }}>Gross Estate Value</span>
            <span className="text-base font-mono font-bold text-white">{fmt(gross)}</span>
          </div>
        </Card>

        {/* Liabilities */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Liabilities</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Outstanding bond / home loan (R)</Label>
              <input type="number" value={data.est_liabilities || ''}
                onChange={e => {
                  const v = parseFloat(e.target.value) || 0;
                  handleEstateChange('est_liabilities', v);
                }}
                className="w-full px-3 py-2 rounded-lg text-sm font-mono"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
            <div>
              <Label>Bequest / accrual to surviving spouse (R)</Label>
              <input type="number" value={data.est_spousal_bequest || ''}
                onChange={e => {
                  const v = parseFloat(e.target.value) || 0;
                  handleEstateChange('est_spousal_bequest', v);
                }}
                className="w-full px-3 py-2 rounded-lg text-sm font-mono"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
              <p className="mt-1 text-xs" style={{ color: 'rgba(255,255,255,0.3)' }}>Reduces dutiable estate for estate duty. Executor fees still apply on the full gross estate.</p>
            </div>
          </div>
        </Card>

        {/* Asset Cost Base */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Capital Gains Tax (CGT)</h3>
          <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
            On death, SARS deems a disposal of all assets at market value. CGT is levied on the gain. A R300 000 death exemption applies (in addition to the annual R40 000 exclusion).
          </p>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Total original cost of capital assets (R)</Label>
              <input type="number" value={data.est_cgt_base_cost || ''}
                onChange={e => handleEstateChange('est_cgt_base_cost', parseFloat(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-lg text-sm font-mono"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
              <p className="mt-1 text-xs" style={{ color: 'rgba(255,255,255,0.3)' }}>Sum of what was originally paid for property, investments, and business interests.</p>
            </div>
            {!tax && (
              <div className="flex items-center px-3 py-2 rounded-xl text-xs" style={{ background: 'rgba(245,158,11,0.08)', color: '#FCD34D' }}>
                Enter gross income in the Client Profile above — CGT will calculate automatically once the marginal rate is known.
              </div>
            )}
          </div>
        </Card>

        {/* Liquid Assets */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Liquid Assets Available</h3>
          <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Cash, bank accounts, money market, and any assets that can be realised quickly to meet estate costs without selling the family home or business.
          </p>
          <div>
            <Label>Liquid assets (R)</Label>
            <input type="number" value={data.est_liquid_assets || ''}
              onChange={e => handleEstateChange('est_liquid_assets', parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 rounded-lg text-sm font-mono"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
          </div>
        </Card>

        {/* Auto-calculated Settlement Cost Breakdown */}
        {hasResults && (
          <>
            <Card>
              <h3 className="text-sm font-semibold text-white mb-4">Estate Settlement Cost (Auto-Calculated)</h3>
              <div className="space-y-2 mb-4">
                {[
                  { label: 'Executor Fees', value: data.est_executor_fee, note: `${fmt(gross)} × 4.025% (incl. VAT)` },
                  { label: 'Estate Duty', value: data.est_estate_duty, note: 'On dutiable estate after abatement' },
                  { label: 'Capital Gains Tax', value: data.est_cgt_tax, note: tax ? `${fmtPct(tax.marginalRate)} marginal × 40% inclusion` : 'Pending income step' },
                  { label: 'Conveyancing (estimate)', value: 30000, note: 'Transfer duty & legal costs' },
                ].map(({ label, value, note }) => (
                  <div key={label} className="flex items-center justify-between py-2 px-3 rounded-lg" style={{ background: 'rgba(255,255,255,0.02)' }}>
                    <div>
                      <div className="text-sm" style={{ color: 'rgba(255,255,255,0.7)' }}>{label}</div>
                      <div className="text-xs" style={{ color: 'rgba(255,255,255,0.3)' }}>{note}</div>
                    </div>
                    <div className="text-sm font-mono font-semibold" style={{ color: '#F87171' }}>{fmt(value)}</div>
                  </div>
                ))}
                <div className="flex items-center justify-between py-3 px-3 rounded-xl mt-1" style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)' }}>
                  <div className="text-sm font-bold text-white">Total Settlement Cost</div>
                  <div className="text-lg font-mono font-bold" style={{ color: '#F87171' }}>{fmt(data.est_total_settlement)}</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 mt-2">
                {[
                  { label: 'Settlement Cost', value: data.est_total_settlement, color: '#F87171' },
                  { label: 'Liquid Available', value: data.est_liquid_assets, color: '#34D399' },
                  { label: 'Liquidity Gap', value: gap, color: gap > 0 ? '#F87171' : '#34D399' },
                ].map(({ label, value, color }) => (
                  <div key={label} className="p-3 rounded-xl text-center" style={{ background: 'rgba(255,255,255,0.03)' }}>
                    <div className="text-xs mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>{label}</div>
                    <div className="text-sm font-mono font-bold" style={{ color }}>{fmt(value)}</div>
                  </div>
                ))}
              </div>

              {gap > 0 && (
                <div className="mt-4 px-4 py-3 rounded-xl text-xs" style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)', color: '#FCA5A5' }}>
                  Without intervention, the estate has a <strong>{fmt(gap)} shortfall</strong>. The executor may be forced to sell assets — including the family home — to meet these obligations. This gap is typically addressed through life cover written to the estate or a dedicated estate duty policy.
                </div>
              )}
              {gap === 0 && (
                <div className="mt-4 px-4 py-3 rounded-xl text-xs" style={{ background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.2)', color: '#6EE7B7' }}>
                  The estate has sufficient liquid assets to cover settlement costs.
                </div>
              )}
            </Card>

            <GapTable
              clientHas={data.est_liquid_assets}
              systemRec={(data.est_total_settlement ?? 0)}
              systemMotivation={data.est_system_motivation}
              adviserRec={null}
              onAdviserRec={() => {}}
              adviserMotivation={data.est_adviser_notes}
              onAdviserMotivation={v => setF('est_adviser_notes', v)}
            />
          </>
        )}

        {!hasResults && gross > 0 && (
          <div className="px-4 py-3 rounded-xl text-xs text-center" style={{ color: 'rgba(255,255,255,0.3)' }}>
            Fill in asset values above — the settlement cost calculates automatically.
          </div>
        )}
      </div>
    );
  }

  function renderStep0() {
    return (
      <div className="space-y-4">
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Client</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>Client ID Number</Label>
              <div className="relative">
                <input value={data.client_sa_id}
                  onChange={async e => {
                    setF('client_sa_id', e.target.value);
                    setClientSearch(e.target.value);
                    if (e.target.value.length >= 3) {
                      const { data: res } = await supabase.from('clients')
                        .select('sa_id_number,full_name')
                        .ilike('sa_id_number', `%${e.target.value}%`)
                        .limit(5);
                      setClientResults((res ?? []).map((r: { sa_id_number: string; full_name: string }) => ({ id_number: r.sa_id_number, name: r.full_name })));
                    }
                  }}
                  placeholder="Search by ID number…"
                  className="w-full px-3 py-2 rounded-lg text-sm"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                {clientResults.length > 0 && clientSearch && (
                  <div className="absolute top-full left-0 right-0 mt-1 rounded-xl overflow-hidden z-10"
                    style={{ background: '#0F1E19', border: '1px solid rgba(52,211,153,0.2)' }}>
                    {clientResults.map(c => (
                      <button key={c.id_number} onClick={() => {
                        setF('client_sa_id', c.id_number);
                        setF('client_name', c.name);
                        setClientResults([]);
                        setClientSearch('');
                      }} className="w-full text-left px-4 py-2.5 text-sm hover:bg-white/5" style={{ color: '#fff' }}>
                        <span style={{ color: '#34D399' }}>{c.id_number}</span> — {c.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div>
              <Label>Full Name</Label>
              <input value={data.client_name} onChange={e => setF('client_name', e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
            <NumInput label="Age" value={data.client_age} onChange={v => setF('client_age', v)} min={18} step={1} />
            <div>
              <Label>Income Type</Label>
              <select value={data.income_type} onChange={e => setF('income_type', e.target.value as FnaData['income_type'])}
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}>
                <option value="SALARIED">Salaried</option>
                <option value="SELF_EMPLOYED">Self-Employed</option>
                <option value="MIXED">Mixed</option>
              </select>
            </div>
          </div>
        </Card>
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Gross Income</h3>
          <div className="grid grid-cols-2 gap-4">
            <MoneyInput label="Gross Monthly Income (R)" value={data.gross_monthly_income} onChange={v => setF('gross_monthly_income', v)} />
            <div className="flex items-end pb-1">
              {tax && (
                <div className="text-xs space-y-1" style={{ color: 'rgba(255,255,255,0.5)' }}>
                  <div>Annual: <span className="text-white font-mono">{fmt(tax.grossAnnual)}</span></div>
                  <div>Tax: <span className="font-mono" style={{ color: '#F87171' }}>{fmt(tax.totalTax)}</span></div>
                  <div>Net monthly: <span className="font-mono text-green-400">{fmt(tax.netMonthly)}</span></div>
                </div>
              )}
            </div>
          </div>
        </Card>
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Employer Group Benefits (reduces need)</h3>
          <div className="grid grid-cols-3 gap-4">
            <MoneyInput label="Group Life Cover (R lump sum)" value={data.employer_group_life} onChange={v => setF('employer_group_life', v)} />
            <MoneyInput label="Group Capital Disability (R lump sum)" value={data.employer_group_disability_monthly} onChange={v => setF('employer_group_disability_monthly', v)} />
            <MoneyInput label="Group IP Benefit (R/month)" value={data.employer_group_ip_monthly} onChange={v => setF('employer_group_ip_monthly', v)} />
          </div>
        </Card>
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Medical Aid</h3>
          <NumInput label="Number of Medical Aid Members (including main member)" value={data.medical_aid_members} onChange={v => setF('medical_aid_members', v)} step={1} />
        </Card>
      </div>
    );
  }

  function NoIncomeGate() {
    return (
      <div className="flex flex-col items-center justify-center py-14 space-y-4 text-center">
        <div style={{ fontSize: 40, lineHeight: 1 }}>📊</div>
        <div>
          <div className="text-sm font-semibold text-white mb-1">Income not yet captured</div>
          <div className="text-xs max-w-xs mx-auto leading-relaxed" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Return to Client Profile and enter the gross monthly income. Every calculation in this analysis depends on it.
          </div>
        </div>
        <button onClick={() => goToStep(0)}
          className="px-5 py-2.5 rounded-xl text-sm font-semibold"
          style={{ background: 'rgba(52,211,153,0.1)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }}>
          ← Go to Client Profile
        </button>
      </div>
    );
  }

  function renderStep1() {
    if (!tax) return <NoIncomeGate />;
    return (
      <div className="space-y-4">
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Life Cover Inputs — Capital Needs Analysis</h3>
          <div className="grid grid-cols-2 gap-4">
            <MoneyInput label="Existing Personal Life Cover (R)" value={data.lc_existing_cover} onChange={v => setF('lc_existing_cover', v)} />
            <MoneyInput label="Outstanding Bond / Home Loan (R)" value={data.lc_outstanding_bond} onChange={v => setF('lc_outstanding_bond', v)} />
            <MoneyInput label="Other Consumer Debt (R)" value={data.lc_other_debt} onChange={v => setF('lc_other_debt', v)} />
            <MoneyInput label="Education Lump Sum Required (R)" value={data.lc_education_lump_sum} onChange={v => setF('lc_education_lump_sum', v)} />
            <MoneyInput label="Estate Settlement Costs (R)" value={data.lc_estate_costs} onChange={v => setF('lc_estate_costs', v)} />
            <MoneyInput label="Existing Liquid Assets (R)" value={data.lc_existing_liquid_assets} onChange={v => setF('lc_existing_liquid_assets', v)} />
            <MoneyInput label="Surviving Spouse Annual Income (R)" value={data.lc_spouse_annual_income} onChange={v => setF('lc_spouse_annual_income', v)} />
            <NumInput label="Years to Retirement" value={data.lc_years_to_retirement} onChange={v => setF('lc_years_to_retirement', v)} step={1} />
            <NumInput label="Income Need %" value={data.lc_income_need_pct} onChange={v => setF('lc_income_need_pct', v)} step={5} suffix="%" />
            <NumInput label="Real Return Rate" value={data.lc_real_return_rate} onChange={v => setF('lc_real_return_rate', v)} step={0.5} suffix="% real" />
          </div>
          {data.employer_group_life > 0 && (
            <p className="mt-2 text-xs" style={{ color: 'rgba(52,211,153,0.7)' }}>
              Note: Employer group life of {fmt(data.employer_group_life)} has been included in existing cover.
            </p>
          )}
        </Card>
        {data.lc_system_recommendation !== null && (
          <GapTable
            clientHas={data.lc_existing_cover + data.employer_group_life}
            systemRec={data.lc_system_recommendation}
            systemMotivation={data.lc_system_motivation}
            adviserRec={data.lc_adviser_recommendation}
            onAdviserRec={v => setF('lc_adviser_recommendation', v)}
            adviserMotivation={data.lc_adviser_motivation}
            onAdviserMotivation={v => setF('lc_adviser_motivation', v)}
            quoteRef={data.lc_quote_ref}
            onQuoteRef={v => setF('lc_quote_ref', v)}
          />
        )}
      </div>
    );
  }

  function renderStep2() {
    if (!tax) return <NoIncomeGate />;
    return (
      <div className="space-y-4">
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Dread Disease / Severe Illness</h3>
          <div className="grid grid-cols-2 gap-4">
            <MoneyInput label="Existing Dread Disease Cover (R)" value={data.dd_existing_cover} onChange={v => setF('dd_existing_cover', v)} />
            <div>
              <Label>Income Protection in Place?</Label>
              <div className="flex gap-3 mt-2">
                {[true, false].map(b => (
                  <button key={String(b)} onClick={() => setF('dd_ip_in_place', b)}
                    className="px-4 py-2 rounded-xl text-sm font-medium"
                    style={data.dd_ip_in_place === b
                      ? { background: 'rgba(52,211,153,0.15)', border: '1px solid #34D399', color: '#34D399' }
                      : { background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)' }}>
                    {b ? 'Yes' : 'No'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Card>
        {data.dd_system_recommendation !== null && (
          <GapTable
            clientHas={data.dd_existing_cover}
            systemRec={data.dd_system_recommendation}
            systemMotivation={data.dd_system_motivation}
            adviserRec={data.dd_adviser_recommendation}
            onAdviserRec={v => setF('dd_adviser_recommendation', v)}
            adviserMotivation={data.dd_adviser_motivation}
            onAdviserMotivation={v => setF('dd_adviser_motivation', v)}
            quoteRef={data.dd_quote_ref}
            onQuoteRef={v => setF('dd_quote_ref', v)}
          />
        )}
        <div className="px-4 py-3 rounded-xl text-xs" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', color: 'rgba(255,255,255,0.4)' }}>
          <strong style={{ color: 'rgba(255,255,255,0.7)' }}>Note on severity-based payouts:</strong> Current SA market standard pays 25–100% of sum assured based on diagnosis severity (DCAT framework). The sum assured recommended here represents the 100% payout amount — partial severity events will trigger a lower payout.
        </div>
      </div>
    );
  }

  function renderStep3() {
    if (!tax) return <NoIncomeGate />;
    return (
      <div className="space-y-6">

        {/* ── Capital Disability — Lump Sum ─────────────────────────────── */}
        <div className="space-y-4">
          <div className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.35)' }}>
            Capital Disability — Lump Sum
          </div>
          <Card>
            <div className="grid grid-cols-2 gap-4">
              <MoneyInput label="Existing Capital Disability Cover (R)" value={data.cd_existing_cover} onChange={v => setF('cd_existing_cover', v)} />
              <MoneyInput label="Outstanding Debt to Clear on Disability (R)" value={data.cd_outstanding_debt} onChange={v => setF('cd_outstanding_debt', v)} />
              <NumInput label="Adaptation Cost Period (months of income)" value={data.cd_adaptation_months} onChange={v => setF('cd_adaptation_months', v)} step={1} suffix="months" />
            </div>
          </Card>
          {data.cd_system_recommendation !== null && (
            <GapTable
              clientHas={(data.cd_existing_cover || 0) + (data.employer_group_disability_monthly || 0)}
              systemRec={data.cd_system_recommendation}
              systemMotivation={data.cd_system_motivation}
              adviserRec={data.cd_adviser_recommendation}
              onAdviserRec={v => setF('cd_adviser_recommendation', v)}
              adviserMotivation={data.cd_adviser_motivation}
              onAdviserMotivation={v => setF('cd_adviser_motivation', v)}
              quoteRef={data.cd_quote_ref}
              onQuoteRef={v => setF('cd_quote_ref', v)}
            />
          )}
        </div>

        <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }} />

        {/* ── Permanent Income Protection — Monthly to Age 65 ───────────── */}
        <div className="space-y-4">
          <div className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.35)' }}>
            Permanent Income Protection — Monthly to Age 65
          </div>
          <div className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Claims criteria for permanent IP and capital disability are identical — permanent and total inability to work in own occupation. These two benefits are always recommended together.
          </div>
          {renderIPStep('pip')}
        </div>

      </div>
    );
  }

  function renderStepIP() {
    if (!data.gross_monthly_income) return <NoIncomeGate />;
    return (
      <div className="space-y-4">
        <div className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>
          Short-term disability — pays a monthly benefit for temporary inability to work, up to the selected benefit period. Permanent IP is covered in the Disability &amp; Perm IP step.
        </div>
        {renderIPStep('tip')}
      </div>
    );
  }

  function renderIPStep(type: 'tip' | 'pip') {
    const isTip = type === 'tip';
    const prefix = isTip ? 'tip' : 'pip';
    const systemRec = isTip ? data.tip_system_recommendation : data.pip_system_recommendation;
    const sysMotivation = isTip ? data.tip_system_motivation : data.pip_system_motivation;
    const adviserRec = isTip ? data.tip_adviser_recommendation : data.pip_adviser_recommendation;
    const adviserMotivation = isTip ? data.tip_adviser_motivation : data.pip_adviser_motivation;
    const existing = isTip ? data.tip_existing_monthly_benefit : data.pip_existing_monthly_benefit;
    const waiting = isTip ? data.tip_waiting_period_months : data.pip_waiting_period_months;

    return (
      <div className="space-y-4">
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">
            {isTip ? 'Temporary Income Protection (up to 24 months)' : 'Permanent Income Protection (to age 65)'}
          </h3>
          <div className="grid grid-cols-2 gap-4">
            <MoneyInput
              label={`Existing ${isTip ? 'Temporary' : 'Permanent'} IP Monthly Benefit (R)`}
              value={existing}
              onChange={v => setF(`${prefix}_existing_monthly_benefit` as keyof FnaData, v)}
            />
            <div>
              <Label>Waiting Period</Label>
              <select value={waiting} onChange={e => setF(`${prefix}_waiting_period_months` as keyof FnaData, parseInt(e.target.value))}
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}>
                {[1, 3, 6, 12].map(m => <option key={m} value={m}>{m} month{m > 1 ? 's' : ''}</option>)}
              </select>
            </div>
            {isTip && (
              <div>
                <Label>Benefit Period</Label>
                <select value={data.tip_benefit_period_months} onChange={e => setF('tip_benefit_period_months', parseInt(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg text-sm"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}>
                  {[6, 12, 24].map(m => <option key={m} value={m}>{m} months</option>)}
                </select>
              </div>
            )}
          </div>
          <p className="mt-4 text-xs" style={{ color: 'rgba(255,255,255,0.35)' }}>
            75% income cap applies across all IP policies combined. Employer group IP of {fmt(data.employer_group_ip_monthly)}/month is included.
          </p>
        </Card>
        {systemRec !== null && (
          <GapTable
            clientHas={existing + data.employer_group_ip_monthly}
            systemRec={systemRec}
            systemMotivation={sysMotivation}
            adviserRec={adviserRec}
            onAdviserRec={v => setF(`${prefix}_adviser_recommendation` as keyof FnaData, v)}
            adviserMotivation={adviserMotivation}
            onAdviserMotivation={v => setF(`${prefix}_adviser_motivation` as keyof FnaData, v)}
            unit="monthly"
            quoteRef={data[`${prefix}_quote_ref` as keyof FnaData] as string}
            onQuoteRef={v => setF(`${prefix}_quote_ref` as keyof FnaData, v)}
          />
        )}
      </div>
    );
  }

  function renderStep6() {
    const mainLifeIdx = funeralMembers.findIndex(m => m.relationship === 'Main Life');
    const mainLife: FuneralMember = mainLifeIdx >= 0
      ? funeralMembers[mainLifeIdx]
      : {
          relationship: 'Main Life',
          name_label: data.client_name || '',
          age: String(data.client_age || ''),
          existing_cover: 0,
          recommended_cover: 50000,
          adviser_cover: null,
          sort_order: -1,
        };
    const familyWithIdx = funeralMembers
      .map((m, i) => ({ m, i }))
      .filter(({ m }) => m.relationship !== 'Main Life');

    function setMainLife(field: keyof FuneralMember, value: unknown) {
      if (mainLifeIdx >= 0) {
        setFuneralMembers(ms => ms.map((m, i) => i === mainLifeIdx ? { ...m, [field]: value } : m));
      } else {
        setFuneralMembers(ms => [{ ...mainLife, [field]: value }, ...ms]);
      }
    }

    function addMember(rel: string) {
      setFuneralMembers(ms => [...ms, {
        relationship: rel,
        name_label: '',
        age: '',
        existing_cover: 0,
        recommended_cover: FUNERAL_DEFAULTS[rel] ?? 15000,
        adviser_cover: null,
        sort_order: ms.length,
      }]);
    }

    function updateMember(idx: number, field: keyof FuneralMember, value: unknown) {
      setFuneralMembers(ms => ms.map((m, i) => i === idx ? { ...m, [field]: value } : m));
    }

    const mlRec = mainLife.adviser_cover ?? mainLife.recommended_cover;
    const mlGap = Math.max(0, mlRec - mainLife.existing_cover);
    const mlOverCap = mlRec > MAIN_LIFE_FUNERAL_CAP;
    // Extended family (parents, siblings, grandparents, other) can be added
    // and covered, but only Main Life/Spouse/Children count toward the
    // objective funeral need — see FUNERAL_NEED_RELATIONSHIPS.
    const needWithIdx = familyWithIdx.filter(({ m }) => FUNERAL_NEED_RELATIONSHIPS.has(m.relationship));
    const familyExisting = familyWithIdx.reduce((s, { m }) => s + m.existing_cover, 0);
    const needExisting = needWithIdx.reduce((s, { m }) => s + m.existing_cover, 0);
    const familyRecommended = needWithIdx.reduce((s, { m }) => s + (m.adviser_cover ?? m.recommended_cover), 0);
    // "Total Existing" shown to the adviser includes extended family (informational);
    // the gap is scoped to the same need-relationships as totalRecommended, or an
    // extended-family policy would understate the gap on Main Life/Spouse/children.
    const totalExisting = mainLife.existing_cover + familyExisting;
    const totalRecommended = mlRec + familyRecommended;
    const totalGap = Math.max(0, totalRecommended - (mainLife.existing_cover + needExisting));

    return (
      <div className="space-y-4">
        {/* Main Life */}
        <Card>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: '#C9A96E' }} />
            <h3 className="text-sm font-semibold text-white">Main Life — Client's Own Funeral Cover</h3>
          </div>
          <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Capture the client's own funeral need. Objective need is R 50 000 — the client may elect more, up to R 133 000.
          </p>
          <div className="grid grid-cols-12 gap-2 items-end p-3 rounded-xl"
            style={{ background: 'rgba(201,169,110,0.06)', border: '1px solid rgba(201,169,110,0.2)' }}>
            <div className="col-span-3">
              <Label>Name</Label>
              <input value={mainLife.name_label || data.client_name || ''}
                onChange={e => setMainLife('name_label', e.target.value)}
                placeholder={data.client_name || 'Client name'}
                className="w-full px-2 py-1.5 rounded-lg text-xs"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
            <div className="col-span-1">
              <Label>Age</Label>
              <input type="number" value={mainLife.age || String(data.client_age || '')}
                onChange={e => setMainLife('age', e.target.value)}
                className="w-full px-2 py-1.5 rounded-lg text-xs"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
            <div className="col-span-2">
              <Label>Existing Cover (R)</Label>
              <input type="number" value={mainLife.existing_cover}
                onChange={e => setMainLife('existing_cover', parseFloat(e.target.value) || 0)}
                className="w-full px-2 py-1.5 rounded-lg text-xs font-mono"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
            <div className="col-span-2">
              <Label>System Rec (R)</Label>
              <input type="number" value={mainLife.recommended_cover}
                onChange={e => setMainLife('recommended_cover', parseFloat(e.target.value) || 0)}
                className="w-full px-2 py-1.5 rounded-lg text-xs font-mono"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
            </div>
            <div className="col-span-2">
              <Label>Adviser Rec (R)</Label>
              <input type="number" value={mainLife.adviser_cover ?? mainLife.recommended_cover}
                onChange={e => setMainLife('adviser_cover', parseFloat(e.target.value) || 0)}
                className="w-full px-2 py-1.5 rounded-lg text-xs font-mono"
                style={{
                  background: 'rgba(255,255,255,0.05)',
                  border: mlOverCap ? '1px solid #F87171' : '1px solid rgba(52,211,153,0.3)',
                  color: mlOverCap ? '#F87171' : '#34D399', outline: 'none',
                }} />
            </div>
            <div className="col-span-2">
              <Label>Gap</Label>
              <div className="px-2 py-1.5 rounded-lg text-xs font-mono text-right"
                style={{ background: 'rgba(255,255,255,0.03)', color: mlGap > 0 ? '#F87171' : '#34D399' }}>
                {fmt(mlGap)}
              </div>
            </div>
          </div>
          {mlOverCap && (
            <p className="mt-2 text-xs" style={{ color: '#F87171' }}>
              Main Life funeral cover cannot exceed {fmt(MAIN_LIFE_FUNERAL_CAP)}.
            </p>
          )}
        </Card>

        {/* Family Members */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Funeral Cover — Family Members</h3>
          <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Add all dependants and extended family to be covered. Spouse and children count toward the objective need below;
            extended family can be covered but is informational only.
          </p>
          <div className="flex flex-wrap gap-2 mb-5">
            {FUNERAL_RELATIONSHIPS.map(rel => (
              <button key={rel} onClick={() => addMember(rel)}
                className="px-3 py-1.5 rounded-xl text-xs font-medium"
                style={{ background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.2)', color: '#34D399' }}>
                + {rel}
              </button>
            ))}
          </div>

          {familyWithIdx.length === 0 ? (
            <p className="text-sm text-center py-6" style={{ color: 'rgba(255,255,255,0.3)' }}>No family members added yet</p>
          ) : (
            <div className="space-y-3">
              {familyWithIdx.map(({ m, i }) => (
                <div key={i} className="grid grid-cols-12 gap-2 items-end p-3 rounded-xl"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div className="col-span-3">
                    <div className="flex items-center gap-1.5">
                      <Label>{m.relationship}</Label>
                      {!FUNERAL_NEED_RELATIONSHIPS.has(m.relationship) && (
                        <span className="text-[9px] px-1 rounded" style={{ background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.35)' }}>
                          not counted in need
                        </span>
                      )}
                    </div>
                    <input value={m.name_label} onChange={e => updateMember(i, 'name_label', e.target.value)}
                      placeholder="Name / label"
                      className="w-full px-2 py-1.5 rounded-lg text-xs"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                  </div>
                  <div className="col-span-1">
                    <Label>Age</Label>
                    <input type="number" value={m.age} onChange={e => updateMember(i, 'age', e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg text-xs"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                  </div>
                  <div className="col-span-2">
                    <Label>Existing Cover (R)</Label>
                    <input type="number" value={m.existing_cover} onChange={e => updateMember(i, 'existing_cover', parseFloat(e.target.value) || 0)}
                      className="w-full px-2 py-1.5 rounded-lg text-xs font-mono"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                  </div>
                  <div className="col-span-2">
                    <Label>System Rec (R)</Label>
                    <input type="number" value={m.recommended_cover} onChange={e => updateMember(i, 'recommended_cover', parseFloat(e.target.value) || 0)}
                      className="w-full px-2 py-1.5 rounded-lg text-xs font-mono"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                  </div>
                  <div className="col-span-2">
                    <Label>Adviser Rec (R)</Label>
                    <input type="number" value={m.adviser_cover ?? m.recommended_cover} onChange={e => updateMember(i, 'adviser_cover', parseFloat(e.target.value) || 0)}
                      className="w-full px-2 py-1.5 rounded-lg text-xs font-mono"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(52,211,153,0.3)', color: '#34D399', outline: 'none' }} />
                  </div>
                  <div className="col-span-2 flex items-end gap-1">
                    <div className="flex-1 text-xs font-mono text-right" style={{ color: (m.adviser_cover ?? m.recommended_cover) > m.existing_cover ? '#F87171' : '#34D399' }}>
                      Gap: {fmt(Math.max(0, (m.adviser_cover ?? m.recommended_cover) - m.existing_cover))}
                    </div>
                    <button onClick={() => setFuneralMembers(ms => ms.filter((_, j) => j !== i))}
                      className="text-xs px-2 py-1.5 rounded-lg flex-shrink-0"
                      style={{ color: '#F87171' }}>✕</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 grid grid-cols-3 gap-3 pt-4" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <div className="text-center p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)' }}>
              <div className="text-xs mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>Total Existing</div>
              <div className="text-sm font-mono font-semibold text-white">{fmt(totalExisting)}</div>
            </div>
            <div className="text-center p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)' }}>
              <div className="text-xs mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>Total Recommended</div>
              <div className="text-sm font-mono font-semibold" style={{ color: '#34D399' }}>{fmt(totalRecommended)}</div>
            </div>
            <div className="text-center p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)' }}>
              <div className="text-xs mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>Total Gap</div>
              <div className="text-sm font-mono font-semibold" style={{ color: '#F87171' }}>{fmt(totalGap)}</div>
            </div>
          </div>
        </Card>
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Employer / Group Funeral Benefit</h3>
          <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
            If the client has an employer-provided funeral benefit, capture it here. It will be credited in the wellness score alongside individual cover.
          </p>
          <MoneyInput label="Employer Funeral Benefit (R lump sum)" value={data.employer_group_funeral} onChange={v => setF('employer_group_funeral', v)} />
        </Card>
        <Card>
          <Textarea label="Adviser Notes — Funeral Cover" value={data.funeral_adviser_notes}
            onChange={v => setF('funeral_adviser_notes', v)}
            placeholder="Any specific considerations for this client's funeral cover arrangement…" />
        </Card>
      </div>
    );
  }

  function renderStep8() {
    function addChild() {
      setEducationChildren(cs => [...cs, {
        child_name: '', child_age: '', years_to_education: '',
        school_type: 'PRIVATE', current_annual_cost: 80000, education_years: 4,
        existing_savings: 0, system_lump_sum: null, adviser_recommendation: null,
        adviser_notes: '', sort_order: cs.length,
      }]);
    }

    function updateChild(idx: number, field: keyof EducationChild, value: unknown) {
      setEducationChildren(cs => cs.map((c, i) => {
        if (i !== idx) return c;
        const updated = { ...c, [field]: value };
        if (['years_to_education', 'current_annual_cost', 'education_years', 'existing_savings'].includes(field)) {
          const y = parseInt(String(updated.years_to_education)) || 0;
          const r = calcEducation(updated.current_annual_cost, y, updated.education_years, 0.09, updated.existing_savings, updated.school_type as 'PUBLIC' | 'PRIVATE' | 'UNIVERSITY');
          updated.system_lump_sum = r.lumpSumNeeded;
          if (updated.adviser_recommendation === null) updated.adviser_recommendation = r.lumpSumNeeded;
        }
        return updated;
      }));
    }

    const schoolCosts: Record<string, number> = { PUBLIC: 25000, PRIVATE: 80000, UNIVERSITY: 60000 };

    return (
      <div className="space-y-4">
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white">Education Funding — Per Child</h3>
            <button onClick={addChild} className="px-3 py-1.5 rounded-xl text-xs font-medium"
              style={{ background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.2)', color: '#34D399' }}>
              + Add Child
            </button>
          </div>
          <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Education inflation assumption: 8% p.a. Investment return: 9% nominal. Lump sum shows amount needed today.
          </p>

          {educationChildren.length === 0 ? (
            <p className="text-center py-6 text-sm" style={{ color: 'rgba(255,255,255,0.3)' }}>No children added</p>
          ) : (
            <div className="space-y-4">
              {educationChildren.map((c, i) => (
                <div key={i} className="p-4 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div className="flex items-center justify-between mb-3">
                    <input value={c.child_name} onChange={e => updateChild(i, 'child_name', e.target.value)}
                      placeholder="Child's name"
                      className="px-2 py-1 rounded-lg text-sm font-semibold bg-transparent text-white"
                      style={{ border: 'none', outline: 'none' }} />
                    <button onClick={() => setEducationChildren(cs => cs.filter((_, j) => j !== i))}
                      className="text-xs px-2 py-1 rounded" style={{ color: '#F87171' }}>✕</button>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <NumInput label="Child's Age" value={parseInt(c.child_age) || 0} onChange={v => updateChild(i, 'child_age', String(v))} step={1} />
                    <NumInput label="Years to Education Start" value={parseInt(c.years_to_education) || 0} onChange={v => { updateChild(i, 'years_to_education', String(v)); }} step={1} />
                    <div>
                      <Label>School Type</Label>
                      <select value={c.school_type} onChange={e => {
                        const type = e.target.value as EducationChild['school_type'];
                        updateChild(i, 'school_type', type);
                        updateChild(i, 'current_annual_cost', schoolCosts[type]);
                      }}
                        className="w-full px-3 py-2 rounded-lg text-sm"
                        style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}>
                        <option value="PUBLIC">Public School</option>
                        <option value="PRIVATE">Private School</option>
                        <option value="UNIVERSITY">University</option>
                      </select>
                    </div>
                    <MoneyInput label="Current Annual Cost (R)" value={c.current_annual_cost} onChange={v => updateChild(i, 'current_annual_cost', v)} />
                    <NumInput label="Years of Education" value={c.education_years} onChange={v => updateChild(i, 'education_years', v)} step={1} />
                    <MoneyInput label="Existing Education Savings (R)" value={c.existing_savings} onChange={v => updateChild(i, 'existing_savings', v)} />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl" style={{ background: 'rgba(52,211,153,0.05)' }}>
                      <div className="text-xs mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>System: Lump Sum Needed Today</div>
                      <div className="text-lg font-mono font-bold" style={{ color: '#34D399' }}>{fmt(c.system_lump_sum)}</div>
                    </div>
                    <div>
                      <Label>Adviser Recommendation (R)</Label>
                      <input type="number" value={c.adviser_recommendation ?? ''} onChange={e => updateChild(i, 'adviser_recommendation', parseFloat(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-lg text-sm font-mono"
                        style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(52,211,153,0.3)', color: '#34D399', outline: 'none' }} />
                    </div>
                  </div>
                  <div className="mt-3">
                    <Textarea label="Adviser Notes" value={c.adviser_notes}
                      onChange={v => updateChild(i, 'adviser_notes', v)}
                      placeholder="Investment vehicle, TFSA allocation, timing strategy…" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    );
  }

  function renderStep9() {
    return (
      <div className="space-y-4">
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Emergency Fund</h3>
          <div className="grid grid-cols-2 gap-4">
            <MoneyInput label="Monthly Essential Expenses (R)" value={data.ef_monthly_essential_expenses} onChange={v => setF('ef_monthly_essential_expenses', v)} />
            <div>
              <Label>Months Target</Label>
              <select value={data.ef_months_target} onChange={e => setF('ef_months_target', parseInt(e.target.value))}
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}>
                <option value={3}>3 months (salaried, dual income)</option>
                <option value={6}>6 months (salaried, single income)</option>
                <option value={9}>9 months (self-employed)</option>
                <option value={12}>12 months (business owner)</option>
              </select>
            </div>
            <MoneyInput label="Existing Liquid Savings (R)" value={data.ef_existing_liquid_savings} onChange={v => setF('ef_existing_liquid_savings', v)} />
          </div>
        </Card>
        {data.ef_system_recommendation !== null && (
          <GapTable
            clientHas={data.ef_existing_liquid_savings}
            systemRec={(data.ef_monthly_essential_expenses * data.ef_months_target)}
            systemMotivation={data.ef_system_motivation}
            adviserRec={data.ef_adviser_recommendation}
            onAdviserRec={v => setF('ef_adviser_recommendation', v)}
            adviserMotivation={data.ef_adviser_motivation}
            onAdviserMotivation={v => setF('ef_adviser_motivation', v)}
          />
        )}
        <div className="px-4 py-3 rounded-xl text-xs" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', color: 'rgba(255,255,255,0.4)' }}>
          Recommended vehicle: Money market fund (same-day access) or tax-free savings account if annual limit (R{(46000).toLocaleString()}) not yet used.
        </div>
      </div>
    );
  }

  function renderStepInvestmentsRetirement() {
    const retYears = data.ret_retirement_age - (data.ret_current_age || data.client_age);
    const hasResults = data.ret_system_gap !== null;
    const isOnTrack = hasResults && (data.ret_system_gap ?? 0) === 0;
    const additionalNeeded = data.ret_additional_monthly_needed ?? 0;
    const grossMonthly = tax ? tax.grossAnnual / 12 : 0;
    const additionalAsPctIncome = grossMonthly > 0 ? (additionalNeeded / grossMonthly) * 100 : 0;
    const marginalRate = tax?.marginalRate ?? 0;
    const netCostAfterTax = additionalNeeded * (1 - marginalRate);
    // New monthly if adviser rec is set
    const adviserRec = data.ret_adviser_monthly_rec ?? additionalNeeded;

    return (
      <div className="space-y-4">
        {/* ── INPUT — two columns ─────────────────────────────────────────── */}
        <div className="grid grid-cols-2 gap-4">
          <Card>
            <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: 'rgba(255,255,255,0.35)' }}>
              Current Position
            </div>
            <div className="space-y-3">
              <MoneyInput label="Current Retirement Savings (R)" value={data.ret_current_savings} onChange={v => setF('ret_current_savings', v)} />
              <MoneyInput label="Monthly RA / Pension Contribution (R)" value={data.ret_monthly_contribution} onChange={v => setF('ret_monthly_contribution', v)} />
              <NumInput label="Real Return Rate (pre-retirement)" value={data.ret_real_return_pct} onChange={v => setF('ret_real_return_pct', v)} step={0.5} suffix="% real" />
              <NumInput label="Current Age" value={data.ret_current_age || data.client_age} onChange={v => setF('ret_current_age', v)} step={1} />
            </div>
          </Card>

          <Card>
            <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: 'rgba(255,255,255,0.35)' }}>
              Retirement Target
            </div>
            <div className="space-y-3">
              <NumInput label="Income Replacement Target" value={data.ret_replacement_ratio} onChange={v => setF('ret_replacement_ratio', v)} step={5} suffix="% of income" />
              <NumInput label="Sustainable Drawdown Rate" value={data.ret_drawdown_rate} onChange={v => setF('ret_drawdown_rate', v)} step={0.5} suffix="%" />
              <NumInput label="Planned Retirement Age" value={data.ret_retirement_age} onChange={v => setF('ret_retirement_age', v)} step={1} />
              <div className="flex items-center justify-between pt-2">
                <span className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>Years to retirement</span>
                <span className="text-sm font-mono font-semibold" style={{ color: retYears > 0 ? '#34D399' : '#F87171' }}>
                  {retYears > 0 ? `${retYears} yrs` : 'Check ages'}
                </span>
              </div>
            </div>
          </Card>
        </div>

        {/* ── RESULTS ───────────────────────────────────────────────────────── */}
        {hasResults && (
          <Card>
            {/* Section A — What you need */}
            <div className="mb-4">
              <div className="text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: 'rgba(255,255,255,0.3)' }}>What the client needs at retirement</div>
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl" style={{ background: 'rgba(167,139,250,0.06)', border: '1px solid rgba(167,139,250,0.15)' }}>
                  <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: '#A78BFA' }}>Monthly income</div>
                  <div className="text-sm font-mono font-bold text-white">{fmt(data.ret_monthly_income_retirement)}/mo</div>
                  <div className="text-[10px] mt-0.5" style={{ color: 'rgba(255,255,255,0.3)' }}>{data.ret_replacement_ratio}% of salary · today's rand</div>
                </div>
                <div className="p-3 rounded-xl" style={{ background: 'rgba(167,139,250,0.06)', border: '1px solid rgba(167,139,250,0.15)' }}>
                  <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: '#A78BFA' }}>Annual income</div>
                  <div className="text-sm font-mono font-bold text-white">{fmt(data.ret_target_income)}/yr</div>
                  <div className="text-[10px] mt-0.5" style={{ color: 'rgba(255,255,255,0.3)' }}>Drawdown: {data.ret_drawdown_rate}%</div>
                </div>
                <div className="p-3 rounded-xl" style={{ background: 'rgba(167,139,250,0.08)', border: '1px solid rgba(167,139,250,0.2)' }}>
                  <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: '#A78BFA' }}>Capital required</div>
                  <div className="text-lg font-mono font-bold text-white">{fmt(data.ret_target_capital)}</div>
                  <div className="text-[10px] mt-0.5" style={{ color: 'rgba(255,255,255,0.3)' }}>At age {data.ret_retirement_age}</div>
                </div>
              </div>
            </div>

            {/* Section B — What you'll have */}
            <div className="mb-4">
              <div className="text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: 'rgba(255,255,255,0.3)' }}>What the client will have</div>
              <div className="p-3 rounded-xl space-y-2" style={{ background: 'rgba(52,211,153,0.04)', border: '1px solid rgba(52,211,153,0.12)' }}>
                <div className="flex justify-between text-xs">
                  <span style={{ color: 'rgba(255,255,255,0.45)' }}>Current savings grown at {data.ret_real_return_pct}% real</span>
                  <span className="font-mono text-white">{fmt(data.ret_fv_savings)}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span style={{ color: 'rgba(255,255,255,0.45)' }}>Future value of {fmt(data.ret_monthly_contribution)}/mo contributions</span>
                  <span className="font-mono text-white">{fmt(data.ret_fv_contributions)}</span>
                </div>
                <div className="flex justify-between text-xs font-semibold pt-1" style={{ borderTop: '1px solid rgba(52,211,153,0.15)' }}>
                  <span style={{ color: '#34D399' }}>Projected portfolio at age {data.ret_retirement_age}</span>
                  <span className="font-mono" style={{ color: '#34D399' }}>{fmt(data.ret_projected_portfolio)}</span>
                </div>
              </div>
            </div>

            {/* Section C — The gap */}
            <div className="mb-5">
              <div className="text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: 'rgba(255,255,255,0.3)' }}>Capital shortfall</div>
              {isOnTrack ? (
                <div className="p-3 rounded-xl flex items-center gap-3" style={{ background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.2)' }}>
                  <div className="text-2xl">✓</div>
                  <div>
                    <div className="text-sm font-bold" style={{ color: '#34D399' }}>Client is on track for retirement</div>
                    <div className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>Projected portfolio exceeds the required capital</div>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl" style={{ background: 'rgba(248,113,113,0.06)', border: '1px solid rgba(248,113,113,0.18)' }}>
                  <div className="flex justify-between items-baseline mb-1">
                    <span className="text-xs" style={{ color: 'rgba(255,255,255,0.5)' }}>Capital shortfall at retirement</span>
                    <span className="text-xl font-mono font-bold" style={{ color: '#F87171' }}>{fmt(data.ret_system_gap)}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span style={{ color: 'rgba(255,255,255,0.35)' }}>Projected vs required</span>
                    <span className="font-mono" style={{ color: 'rgba(255,255,255,0.5)' }}>
                      {fmt(data.ret_projected_portfolio)} / {fmt(data.ret_target_capital)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Section D — What the client must DO */}
            {!isOnTrack && additionalNeeded > 0 && (
              <div className="mb-5 p-4 rounded-2xl" style={{ background: 'linear-gradient(135deg, rgba(201,169,110,0.12), rgba(201,169,110,0.06))', border: '2px solid rgba(201,169,110,0.35)' }}>
                <div className="text-[10px] font-bold uppercase tracking-widest mb-3" style={{ color: '#C9A96E' }}>What the client must do</div>
                <div className="flex items-baseline gap-2 mb-1">
                  <span className="text-3xl font-mono font-black text-white">{fmt(additionalNeeded)}</span>
                  <span className="text-sm" style={{ color: 'rgba(255,255,255,0.5)' }}>/month additional</span>
                </div>
                <div className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
                  In today's rand — additional monthly contribution needed on top of existing {fmt(data.ret_monthly_contribution)}/mo to close the retirement gap by age {data.ret_retirement_age}.
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-xl text-center" style={{ background: 'rgba(0,0,0,0.25)' }}>
                    <div className="text-[10px] mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>% of gross income</div>
                    <div className="text-sm font-mono font-bold text-white">{additionalAsPctIncome.toFixed(1)}%</div>
                  </div>
                  <div className="p-2.5 rounded-xl text-center" style={{ background: 'rgba(0,0,0,0.25)' }}>
                    <div className="text-[10px] mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>Total with existing</div>
                    <div className="text-sm font-mono font-bold text-white">{fmt(data.ret_monthly_contribution + additionalNeeded)}/mo</div>
                  </div>
                  {marginalRate > 0 && (
                    <div className="p-2.5 rounded-xl text-center" style={{ background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.2)' }}>
                      <div className="text-[10px] mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>Net cost via RA*</div>
                      <div className="text-sm font-mono font-bold" style={{ color: '#34D399' }}>{fmt(netCostAfterTax)}/mo</div>
                    </div>
                  )}
                </div>
                {marginalRate > 0 && (
                  <div className="mt-2 text-[10px]" style={{ color: 'rgba(255,255,255,0.3)' }}>
                    * Via a Retirement Annuity, SARS covers {fmtPct(marginalRate)} of every contribution as a tax deduction — reducing the real out-of-pocket cost.
                  </div>
                )}
              </div>
            )}

            {/* Section E — Adviser recommendation */}
            <div className="mb-4 p-3 rounded-xl" style={{ background: 'rgba(52,211,153,0.05)', border: '1px solid rgba(52,211,153,0.15)' }}>
              <div className="text-[10px] font-bold uppercase tracking-widest mb-3" style={{ color: '#34D399' }}>Adviser Recommendation</div>
              <MoneyInput
                label="Recommended additional monthly contribution (R)"
                value={adviserRec}
                onChange={v => setF('ret_adviser_monthly_rec', v)}
              />
              {tax && taxParams && (
                <div className="mt-3 px-3 py-2.5 rounded-xl text-xs" style={{ background: 'rgba(167,139,250,0.08)', border: '1px solid rgba(167,139,250,0.2)', color: 'rgba(255,255,255,0.6)' }}>
                  <strong style={{ color: '#A78BFA' }}>RA tax benefit on this recommendation:</strong>{' '}
                  Max RA deductible: <strong style={{ color: '#fff' }}>{fmt(tax.raMaxDeductible)}</strong>/yr (27.5% of income, capped at {fmt(taxParams.ra_annual_cap)}).{' '}
                  Estimated annual tax saving at {fmtPct(tax.marginalRate)} marginal rate:{' '}
                  <strong style={{ color: '#34D399' }}>{fmt(tax.raTaxSaving)}</strong>.
                </div>
              )}
            </div>

            <Textarea label="Adviser Strategy Notes" value={data.ret_adviser_notes}
              onChange={v => setF('ret_adviser_notes', v)}
              placeholder="Vehicle strategy (RA vs TFSA vs discretionary), escalation plan, employer matching, preservation fund…" />
          </Card>
        )}

        {/* ── INVESTMENTS SECTION ───────────────────────────────────────────── */}
        {renderInvestmentsSection()}

        {/* ── OFFSHORE / FOREX SECTION ─────────────────────────────────────── */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Offshore &amp; Foreign Currency Investments</h3>
          <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
            SARB allowances: Single Discretionary Allowance (SDA) R1m/year · Foreign Investment Allowance (FIA) R10m/year (Tax Clearance required above R1m)
          </p>

          <div className="mb-4">
            <Label>Does the client have existing offshore investments?</Label>
            <div className="flex gap-2 mt-1">
              {([true, false] as const).map(v => (
                <button key={String(v)} type="button"
                  onClick={() => setF('inv_offshore_exists', v)}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold transition-all"
                  style={{
                    background: data.inv_offshore_exists === v ? (v ? 'rgba(52,211,153,0.15)' : 'rgba(255,255,255,0.06)') : 'rgba(255,255,255,0.04)',
                    color: data.inv_offshore_exists === v ? (v ? '#34D399' : 'rgba(255,255,255,0.6)') : '#4A6B5E',
                    border: `1px solid ${data.inv_offshore_exists === v ? (v ? 'rgba(52,211,153,0.25)' : 'rgba(255,255,255,0.12)') : 'rgba(255,255,255,0.06)'}`,
                  }}>
                  {v ? 'Yes' : 'No'}
                </button>
              ))}
            </div>
          </div>

          {data.inv_offshore_exists === true && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <MoneyInput label="Total Offshore Value (ZAR equivalent)" value={data.inv_offshore_value_zar ?? 0} onChange={v => setF('inv_offshore_value_zar', v)} />
                <div>
                  <Label>Target Offshore Allocation (%)</Label>
                  <input type="number" min={0} max={100}
                    value={data.inv_offshore_target_pct ?? ''}
                    onChange={e => setF('inv_offshore_target_pct', e.target.value ? Number(e.target.value) : null)}
                    placeholder="e.g. 30"
                    className="w-full px-3 py-2 rounded-lg text-sm"
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                </div>
              </div>

              <div>
                <Label>Offshore Platform / Structure</Label>
                <select value={data.inv_offshore_platform}
                  onChange={e => setF('inv_offshore_platform', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}>
                  <option value="">Select platform type…</option>
                  <option value="Direct Foreign Investment">Direct Foreign Investment (brokerage account)</option>
                  <option value="Offshore Endowment">Offshore Endowment (insurer wrapper)</option>
                  <option value="Rand-denominated Offshore Fund">Rand-denominated Offshore Fund (local platform)</option>
                  <option value="Foreign Currency Account">Foreign Currency Bank Account</option>
                  <option value="Property">Direct Offshore Property</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <Label>Countries / Regions of Investment</Label>
                <input type="text"
                  value={data.inv_offshore_countries}
                  onChange={e => setF('inv_offshore_countries', e.target.value)}
                  placeholder="e.g. USA (S&P 500), UK, EU, Global"
                  className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <MoneyInput label="SDA Used This Tax Year (R, max R1m)" value={data.inv_sda_used_ytd ?? 0} onChange={v => setF('inv_sda_used_ytd', v)} />
                <MoneyInput label="FIA Used This Tax Year (R, max R10m)" value={data.inv_fia_used_ytd ?? 0} onChange={v => setF('inv_fia_used_ytd', v)} />
              </div>

              {/* Allowance summary */}
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'SDA Remaining', total: 1_000_000, used: data.inv_sda_used_ytd ?? 0, note: 'No Tax Clearance needed' },
                  { label: 'FIA Remaining', total: 10_000_000, used: data.inv_fia_used_ytd ?? 0, note: 'Tax Clearance required' },
                ].map(({ label, total, used, note }) => {
                  const remaining = Math.max(0, total - used);
                  const pct = Math.min(100, (used / total) * 100);
                  return (
                    <div key={label} className="p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                      <div className="text-[10px] mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>{label}</div>
                      <div className="text-base font-mono font-bold text-white">{fmt(remaining)}</div>
                      <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
                        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: pct > 80 ? '#F87171' : '#34D399' }} />
                      </div>
                      <div className="text-[9px] mt-1" style={{ color: 'rgba(255,255,255,0.25)' }}>{note}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {data.inv_offshore_exists === false && (
            <div className="grid grid-cols-2 gap-4">
              <MoneyInput label="SDA Available (R1m/year — unused)" value={0} onChange={() => {}} />
              <div className="p-3 rounded-xl text-xs" style={{ background: 'rgba(201,169,110,0.06)', color: '#C9A96E', border: '1px solid rgba(201,169,110,0.15)' }}>
                Consider recommending offshore diversification to reduce concentration risk in ZAR-denominated assets.
              </div>
            </div>
          )}

          <div className="mt-4">
            <Textarea label="Offshore Strategy Notes" value={data.inv_offshore_notes}
              onChange={v => setF('inv_offshore_notes', v)}
              placeholder="Platform recommendation, target allocation, currency diversification rationale, SARB allowance planning, Tax Clearance status…" />
          </div>
        </Card>
      </div>
    );
  }

  function renderStepSavings() {
    const efTarget = data.ef_monthly_essential_expenses > 0 ? data.ef_monthly_essential_expenses * data.ef_months_target : 0;
    const efGap = Math.max(0, efTarget - data.ef_existing_liquid_savings);
    const tfsaRemaining = taxParams ? Math.max(0, taxParams.tfsa_lifetime_limit - data.inv_tfsa_lifetime_used) : null;
    const tfsaThisYear = tfsaRemaining !== null && taxParams ? Math.min(tfsaRemaining, taxParams.tfsa_annual_limit) : null;

    return (
      <div className="space-y-4">
        {/* Emergency Fund */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Emergency Fund</h3>
          <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
            A liquid cash reserve covering 3–6 months of essential expenses. Held in a money market or 32-day notice account — never exposed to market risk.
          </p>
          <div className="grid grid-cols-2 gap-4">
            <MoneyInput label="Monthly Essential Expenses (R)" value={data.ef_monthly_essential_expenses} onChange={v => setF('ef_monthly_essential_expenses', v)} />
            <div>
              <Label>Target Months</Label>
              <select value={data.ef_months_target} onChange={e => setF('ef_months_target', parseInt(e.target.value))}
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}>
                {[3, 4, 5, 6].map(m => <option key={m} value={m}>{m} months</option>)}
              </select>
            </div>
            <MoneyInput label="Existing Liquid Savings (R)" value={data.ef_existing_liquid_savings} onChange={v => setF('ef_existing_liquid_savings', v)} />
          </div>
          {efTarget > 0 && (
            <div className="mt-4 grid grid-cols-3 gap-3">
              {[
                { label: 'Target Reserve', value: efTarget, color: '#fff' },
                { label: 'Current Savings', value: data.ef_existing_liquid_savings, color: '#34D399' },
                { label: efGap > 0 ? 'Shortfall' : 'Surplus', value: efGap > 0 ? efGap : data.ef_existing_liquid_savings - efTarget, color: efGap > 0 ? '#F87171' : '#34D399' },
              ].map(({ label, value, color }) => (
                <div key={label} className="p-3 rounded-xl text-center" style={{ background: 'rgba(255,255,255,0.03)' }}>
                  <div className="text-xs mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>{label}</div>
                  <div className="text-sm font-mono font-semibold" style={{ color }}>{fmt(value)}</div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-4">
            <Textarea label="Adviser Notes — Emergency Fund" value={data.ef_adviser_motivation}
              onChange={v => setF('ef_adviser_motivation', v)}
              placeholder="Address the shortfall, recommended vehicle (money market, 32-day notice), and timeline to build the reserve…" />
          </div>
        </Card>

        {/* TFSA */}
        {taxParams && (
          <Card>
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-sm font-semibold text-white">Tax-Free Savings Account (TFSA)</h3>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-medium" style={{ background: 'rgba(52,211,153,0.1)', color: '#34D399', border: '1px solid rgba(52,211,153,0.25)' }}>
                Factual information only
              </span>
            </div>
            <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
              All growth, interest, and withdrawals are completely tax-free. Annual limit: {fmt(taxParams.tfsa_annual_limit)} · Lifetime limit: {fmt(taxParams.tfsa_lifetime_limit)}.
            </p>
            <MoneyInput label="Total TFSA Lifetime Contributions to Date (R)" value={data.inv_tfsa_lifetime_used} onChange={v => setF('inv_tfsa_lifetime_used', v)} />
            {data.inv_tfsa_lifetime_used > 0 && tfsaRemaining !== null && (
              <>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl text-center" style={{ background: 'rgba(255,255,255,0.03)' }}>
                    <div className="text-xs mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>Lifetime Used</div>
                    <div className="text-sm font-mono font-semibold text-white">{fmt(data.inv_tfsa_lifetime_used)}</div>
                  </div>
                  <div className="p-3 rounded-xl text-center" style={{ background: tfsaRemaining > 0 ? 'rgba(52,211,153,0.05)' : 'rgba(248,113,113,0.05)' }}>
                    <div className="text-xs mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>Lifetime Remaining</div>
                    <div className="text-sm font-mono font-semibold" style={{ color: tfsaRemaining > 0 ? '#34D399' : '#F87171' }}>{fmt(tfsaRemaining)}</div>
                  </div>
                </div>
                {tfsaThisYear !== null && tfsaThisYear > 0 && (
                  <div className="mt-3 px-3 py-2.5 rounded-xl text-xs" style={{ background: 'rgba(52,211,153,0.05)', border: '1px solid rgba(52,211,153,0.12)', color: 'rgba(255,255,255,0.55)' }}>
                    This client can contribute up to <strong className="text-white">{fmt(tfsaThisYear)}</strong> this tax year (limited by remaining lifetime allowance vs the annual cap of {fmt(taxParams.tfsa_annual_limit)}).
                  </div>
                )}
                {tfsaRemaining === 0 && (
                  <div className="mt-3 px-3 py-2.5 rounded-xl text-xs" style={{ background: 'rgba(248,113,113,0.06)', border: '1px solid rgba(248,113,113,0.2)', color: '#F87171' }}>
                    Lifetime limit reached — no further TFSA contributions allowed.
                  </div>
                )}
              </>
            )}
          </Card>
        )}
      </div>
    );
  }

  function generateTaxFactsheetHTML(): string {
    if (!tax || !taxParams) return '<p>No tax data.</p>';
    const clientName = data.client_name || 'Client';
    const date = new Date().toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' });
    const R = (n: number) => 'R ' + Math.round(n).toLocaleString('en-ZA');
    const pct = (n: number) => (n * 100).toFixed(1) + '%';

    const rows: { label: string; value: string; note: string }[] = [
      { label: 'Gross Annual Income', value: R(tax.grossAnnual), note: '' },
      { label: 'Estimated Annual Tax', value: R(tax.totalTax), note: 'After primary/secondary/tertiary rebates' },
      { label: 'Effective Tax Rate', value: pct(tax.effectiveRate), note: 'Average rate on total income' },
      { label: 'Marginal Tax Rate', value: pct(tax.marginalRate), note: 'Rate on the next rand earned' },
      { label: 'Net Annual Income', value: R(tax.netAnnual), note: 'After PAYE' },
      { label: 'Net Monthly Take-Home', value: R(tax.netMonthly), note: 'After PAYE — before deductions' },
      { label: '─', value: '', note: '' },
      { label: 'RA Deduction Rate', value: pct(taxParams.ra_deduction_rate), note: '27.5% of remuneration / taxable income' },
      { label: 'Maximum RA Deduction', value: R(tax.raMaxDeductible), note: `Capped at ${R(taxParams.ra_annual_cap)} per annum` },
      { label: 'Estimated Tax Saving (max RA)', value: R(tax.raTaxSaving), note: 'Factual estimate — not financial advice' },
      { label: 'TFSA Annual Limit', value: R(taxParams.tfsa_annual_limit), note: 'Per tax year' },
      { label: 'TFSA Lifetime Limit', value: R(taxParams.tfsa_lifetime_limit), note: 'All years combined' },
      { label: '─', value: '', note: '' },
      { label: 'Interest Exemption', value: R(tax.interestExemption), note: data.client_age >= 65 ? 'Age 65+ rate applies' : 'Under 65 rate' },
      { label: 'CGT Inclusion Rate', value: pct(taxParams.cgt_inclusion_rate), note: 'Portion of gain included in taxable income' },
      { label: 'Effective CGT Rate', value: pct(tax.effectiveCgtRate), note: `${pct(taxParams.cgt_inclusion_rate)} inclusion × ${pct(tax.marginalRate)} marginal` },
      { label: 'Dividend Withholding Tax', value: pct(taxParams.dividend_withholding_tax), note: 'Flat rate deducted at source' },
      { label: '─', value: '', note: '' },
      { label: 'Estate Duty Abatement', value: R(taxParams.estate_duty_abatement), note: 'Per estate — first R3.5m exempt' },
      { label: 'Estate Duty Rate', value: pct(taxParams.estate_duty_rate_standard), note: `On dutiable estate ≤ ${R(taxParams.estate_duty_high_threshold)}` },
      { label: 'CGT Death Exemption', value: R(taxParams.cgt_death_exemption), note: 'Additional annual exclusion on death' },
      { label: 'Executor Fees (incl. VAT)', value: pct(taxParams.executor_fee_rate * (1 + taxParams.executor_fee_vat)), note: 'On gross estate value' },
    ];

    const rowsHtml = rows.map(r => r.label === '─'
      ? `<tr><td colspan="3" style="padding:4px 0;"><hr style="border:none;border-top:1px solid #E5E7EB;margin:0;"/></td></tr>`
      : `<tr style="border-bottom:1px solid #F3F4F6;">
          <td style="padding:10px 12px;font-size:13px;color:#374151;">${r.label}</td>
          <td style="padding:10px 12px;font-size:13px;font-weight:700;color:#0F1E19;text-align:right;font-variant-numeric:tabular-nums;">${r.value}</td>
          <td style="padding:10px 12px;font-size:11px;color:#9CA3AF;text-align:right;">${r.note}</td>
        </tr>`
    ).join('');

    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/>
<title>Tax Factsheet — ${clientName}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #fff; color: #111827; }
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .no-print { display: none !important; }
    @page { margin: 18mm 20mm; size: A4; }
  }
  .page { max-width: 760px; margin: 0 auto; padding: 40px 32px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #0D2C1A; padding-bottom: 20px; margin-bottom: 28px; }
  .header-title { font-size: 22px; font-weight: 800; color: #0D2C1A; }
  .header-sub { font-size: 13px; color: #6B7280; margin-top: 4px; }
  .badge { display: inline-block; background: #F0FDF4; color: #065F46; border: 1px solid #6EE7B7; border-radius: 20px; padding: 3px 12px; font-size: 11px; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; }
  .section-head { background: #F9FAFB; }
  .section-head td { padding: 8px 12px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: #6B7280; }
  .disclaimer { margin-top: 28px; padding: 14px 16px; background: #FFF7ED; border: 1px solid #FED7AA; border-radius: 8px; font-size: 11px; color: #92400E; line-height: 1.6; }
  .print-btn { display: block; margin: 0 auto 24px; padding: 10px 32px; background: #0D2C1A; color: #fff; border: none; border-radius: 8px; font-size: 14px; font-weight: 600; cursor: pointer; }
</style></head><body>
<div class="page">
  <button class="print-btn no-print" onclick="window.print()">🖨 Print / Save as PDF</button>
  <div class="header">
    <div>
      <div class="header-title">Tax Factsheet</div>
      <div class="header-sub">${clientName} &nbsp;·&nbsp; ${taxParams.tax_year} &nbsp;·&nbsp; Prepared ${date}</div>
    </div>
    <span class="badge">Factual information only — not tax advice</span>
  </div>
  <table>
    <tr class="section-head"><td colspan="3">Personal Tax Position</td></tr>
    ${rowsHtml}
  </table>
  <div class="disclaimer">
    <strong>Important:</strong> These figures are derived from SARS-published rates for the ${taxParams.tax_year} tax year (effective ${taxParams.effective_date}). They are factual calculations only and do not constitute tax advice, financial planning advice, or a tax directive. For formal tax planning, consult a registered tax practitioner. Retirement annuity deduction estimates assume contributions are within the 27.5% / R350,000 annual limit and are subject to individual circumstances.
  </div>
</div>
</body></html>`;
  }

  function renderInvestmentsSection() {
    const RISK_QUESTIONS = [
      {
        key: 'inv_risk_q1' as const,
        question: 'What is your investment time horizon?',
        options: ['Less than 3 years', '3–5 years', '5–10 years', '10–20 years', 'More than 20 years'],
      },
      {
        key: 'inv_risk_q2' as const,
        question: 'If your portfolio fell 20% in one year, you would:',
        options: [
          'Sell everything to stop further loss',
          'Sell some to reduce exposure',
          'Do nothing — wait for recovery',
          'Buy more at the lower price',
          'Buy significantly more — excellent opportunity',
        ],
      },
      {
        key: 'inv_risk_q3' as const,
        question: 'Your primary investment objective:',
        options: [
          'Preserve capital — no risk acceptable',
          'Generate income with minimal fluctuation',
          'Balance growth and income with moderate risk',
          'Long-term capital growth, accepting volatility',
          'Maximum growth — prepared for significant short-term losses',
        ],
      },
      {
        key: 'inv_risk_q4' as const,
        question: 'How stable is your income?',
        options: [
          'Highly uncertain / no regular income',
          'Variable / commission-based',
          'Mixed — salary plus variable',
          'Stable salary with small variable component',
          'Highly stable — guaranteed professional/government salary',
        ],
      },
      {
        key: 'inv_risk_q5' as const,
        question: 'Your investment experience:',
        options: [
          'No investment experience',
          'Limited — bank savings accounts only',
          'Some — unit trusts or retirement annuity',
          'Experienced — shares, ETFs, offshore investments',
          'Very experienced — active investor, full market risk understanding',
        ],
      },
    ];

    const PROFILES = [
      { min: 5,  max: 9,  label: 'Conservative',          equity: 10,  income: 75, cash: 15 },
      { min: 10, max: 13, label: 'Cautious',               equity: 25,  income: 60, cash: 15 },
      { min: 14, max: 17, label: 'Moderate',               equity: 50,  income: 40, cash: 10 },
      { min: 18, max: 21, label: 'Moderately Aggressive',  equity: 70,  income: 25, cash: 5  },
      { min: 22, max: 25, label: 'Aggressive',             equity: 85,  income: 10, cash: 5  },
    ];

    const HOLDING_TYPES = ['Unit Trust', 'ETF', 'Endowment', 'Shares / Equities', 'Money Market', 'TFSA', 'Offshore Investment', 'Crypto', 'Property (investment)', 'Other'];

    const score = data.inv_risk_q1 + data.inv_risk_q2 + data.inv_risk_q3 + data.inv_risk_q4 + data.inv_risk_q5;
    const allAnswered = [data.inv_risk_q1, data.inv_risk_q2, data.inv_risk_q3, data.inv_risk_q4, data.inv_risk_q5].every(v => v > 0);
    const profile = allAnswered ? PROFILES.find(p => score >= p.min && score <= p.max) : null;

    function runRiskCalc() {
      if (!profile) return;
      // Risk Required: derived from retirement real return assumption
      const rr = data.ret_real_return_pct;
      const riskRequired = rr >= 8 ? 'High' : rr >= 5 ? 'Medium' : 'Low';

      // Risk Capacity: emergency fund, income stability, time horizon
      const efOk = data.ef_existing_liquid_savings >= data.ef_monthly_essential_expenses * 3;
      const horizon = data.lc_years_to_retirement;
      const capacityScore = (efOk ? 2 : 0) + (data.income_type === 'SALARIED' ? 2 : data.income_type === 'MIXED' ? 1 : 0) + (horizon >= 20 ? 3 : horizon >= 10 ? 2 : horizon >= 5 ? 1 : 0);
      const riskCapacity = capacityScore >= 5 ? 'High' : capacityScore >= 3 ? 'Medium' : 'Low';

      const conflict = riskRequired === 'High' && profile.label === 'Conservative' ||
        riskRequired === 'High' && profile.label === 'Cautious' ||
        (riskRequired === 'Medium' && profile.label === 'Conservative');

      const conflictNote = conflict
        ? `Client's retirement goals require ${riskRequired.toLowerCase()} growth (${data.ret_real_return_pct}% real return assumed) but their risk tolerance profile is ${profile.label}. Discuss this gap — the client may need to either accept more risk, increase contributions, or adjust retirement expectations.`
        : '';

      const motivation =
        `Risk Tolerance Score: ${score}/25 → ${profile.label}. ` +
        `Risk Required: ${riskRequired} (based on ${data.ret_real_return_pct}% real return assumption in retirement plan). ` +
        `Risk Capacity: ${riskCapacity} (emergency fund ${efOk ? 'adequate' : 'inadequate'}, ` +
        `income ${data.income_type.toLowerCase()}, ${horizon}y to retirement). ` +
        `Recommended allocation: ${profile.equity}% equity / ${profile.income}% income / ${profile.cash}% cash. ` +
        (conflict ? `⚠ Conflict detected — see notes.` : 'No dimension conflict identified.');

      setF('inv_risk_tolerance_score', score);
      setF('inv_risk_required', riskRequired);
      setF('inv_risk_capacity', riskCapacity);
      setF('inv_risk_profile', profile.label);
      setF('inv_risk_conflict_flag', conflict);
      setF('inv_risk_conflict_note', conflictNote);
      setF('inv_system_motivation', motivation);
      if (!data.inv_adviser_recommendation) {
        setF('inv_adviser_recommendation', `${profile.label} — ${profile.equity}% equity / ${profile.income}% income / ${profile.cash}% cash`);
      }
    }

    const tfsa = taxParams?.tfsa_annual_limit ?? 46000;
    const tfsaLifetime = taxParams?.tfsa_lifetime_limit ?? 500000;
    const tfsaRemaining = Math.max(0, tfsaLifetime - data.inv_tfsa_lifetime_used);
    const tfsaAnnualRemaining = Math.max(0, tfsa - (data.inv_holdings.filter(h => h.type === 'TFSA').reduce((s, h) => s + h.value, 0)));

    function addHolding() {
      setF('inv_holdings', [...data.inv_holdings, { type: 'Unit Trust', description: '', value: 0, provider: '' }]);
    }

    function updateHolding(idx: number, field: string, value: unknown) {
      const updated = data.inv_holdings.map((h, i) => i === idx ? { ...h, [field]: value } : h);
      setF('inv_holdings', updated);
    }

    return (
      <div className="space-y-4">
        {/* Current Holdings */}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white">Current Investment Holdings</h3>
            <button onClick={addHolding}
              className="px-3 py-1.5 rounded-xl text-xs font-medium"
              style={{ background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.2)', color: '#34D399' }}>
              + Add Holding
            </button>
          </div>

          {data.inv_holdings.length === 0 ? (
            <p className="text-sm text-center py-4" style={{ color: 'rgba(255,255,255,0.3)' }}>No holdings captured yet</p>
          ) : (
            <div className="space-y-2">
              {data.inv_holdings.map((h, i) => (
                <div key={i} className="grid grid-cols-12 gap-2 items-end p-3 rounded-xl"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <div className="col-span-3">
                    <Label>Type</Label>
                    <select value={h.type} onChange={e => updateHolding(i, 'type', e.target.value)}
                      className="w-full px-2 py-1.5 rounded-lg text-xs"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}>
                      {HOLDING_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div className="col-span-3">
                    <Label>Description</Label>
                    <input value={h.description} onChange={e => updateHolding(i, 'description', e.target.value)}
                      placeholder="e.g. Coronation Balanced Plus"
                      className="w-full px-2 py-1.5 rounded-lg text-xs"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                  </div>
                  <div className="col-span-2">
                    <Label>Provider</Label>
                    <input value={h.provider} onChange={e => updateHolding(i, 'provider', e.target.value)}
                      placeholder="e.g. Allan Gray"
                      className="w-full px-2 py-1.5 rounded-lg text-xs"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                  </div>
                  <div className="col-span-3">
                    <Label>Current Value (R)</Label>
                    <input type="number" value={h.value || ''} onChange={e => updateHolding(i, 'value', parseFloat(e.target.value) || 0)}
                      className="w-full px-2 py-1.5 rounded-lg text-xs font-mono"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                  </div>
                  <div className="col-span-1 flex justify-end">
                    <button onClick={() => setF('inv_holdings', data.inv_holdings.filter((_, j) => j !== i))}
                      className="text-xs px-2 py-1.5 rounded" style={{ color: '#F87171' }}>✕</button>
                  </div>
                </div>
              ))}
              <div className="flex justify-between items-center pt-2 px-1">
                <span className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>Total portfolio value</span>
                <span className="text-sm font-mono font-bold" style={{ color: '#34D399' }}>
                  {fmt(data.inv_holdings.reduce((s, h) => s + h.value, 0))}
                </span>
              </div>
            </div>
          )}
        </Card>

        {/* TFSA */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">TFSA Utilisation</h3>
          <div className="grid grid-cols-2 gap-4 mb-4">
            <MoneyInput label="Lifetime TFSA Contributions to Date (R)" value={data.inv_tfsa_lifetime_used} onChange={v => setF('inv_tfsa_lifetime_used', v)} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Annual Limit', value: tfsa, color: '#fff' },
              { label: 'Lifetime Limit', value: tfsaLifetime, color: '#fff' },
              { label: 'Lifetime Remaining', value: tfsaRemaining, color: tfsaRemaining > 0 ? '#34D399' : '#F87171' },
            ].map(({ label, value, color }) => (
              <div key={label} className="p-3 rounded-xl text-center" style={{ background: 'rgba(255,255,255,0.03)' }}>
                <div className="text-xs mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>{label}</div>
                <div className="text-sm font-mono font-semibold" style={{ color }}>{fmt(value)}</div>
              </div>
            ))}
          </div>
          {tfsaAnnualRemaining > 0 && (
            <p className="mt-3 text-xs" style={{ color: 'rgba(52,211,153,0.7)' }}>
              Annual TFSA allowance not fully used — {fmt(tfsaAnnualRemaining)} still available this tax year.
            </p>
          )}
        </Card>

        {/* Risk Profile */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Risk Profile Assessment</h3>
          <p className="text-xs mb-5" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Three dimensions assessed: Risk Tolerance (questionnaire) · Risk Required (from retirement plan) · Risk Capacity (financial position)
          </p>

          <div className="space-y-6">
            {RISK_QUESTIONS.map((q, qi) => {
              const val = data[q.key];
              return (
                <div key={qi}>
                  <p className="text-sm font-medium text-white mb-3">
                    <span className="mr-2 text-xs px-2 py-0.5 rounded-full font-bold" style={{ background: 'rgba(52,211,153,0.15)', color: '#34D399' }}>Q{qi + 1}</span>
                    {q.question}
                  </p>
                  <div className="space-y-2">
                    {q.options.map((opt, oi) => (
                      <button key={oi} onClick={() => setF(q.key, oi + 1)}
                        className="w-full text-left px-4 py-2.5 rounded-xl text-sm transition-all"
                        style={val === oi + 1 ? {
                          background: 'rgba(52,211,153,0.12)', border: '1px solid rgba(52,211,153,0.4)', color: '#34D399',
                        } : {
                          background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', color: 'rgba(255,255,255,0.6)',
                        }}>
                        <span className="mr-3 text-xs" style={{ color: val === oi + 1 ? '#34D399' : 'rgba(255,255,255,0.3)' }}>{oi + 1}</span>
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {allAnswered && (
            <div className="mt-6 p-4 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>Tolerance Score</span>
                <span className="text-lg font-bold font-mono" style={{ color: '#34D399' }}>{score} / 25</span>
              </div>
              {profile && (
                <div className="text-base font-bold text-white">{profile.label}</div>
              )}
            </div>
          )}

          <button onClick={runRiskCalc} disabled={!allAnswered}
            className="mt-4 px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ background: allAnswered ? 'linear-gradient(135deg,#059669,#047857)' : 'rgba(255,255,255,0.05)', color: allAnswered ? '#fff' : 'rgba(255,255,255,0.3)' }}>
            Generate Risk Profile
          </button>
        </Card>

        {/* Results */}
        {data.inv_risk_profile && (
          <Card>
            <h3 className="text-sm font-semibold text-white mb-4">Risk Profile Result</h3>
            <div className="grid grid-cols-3 gap-3 mb-4">
              {[
                { label: 'Risk Tolerance', value: data.inv_risk_profile, sub: `Score ${data.inv_risk_tolerance_score}/25` },
                { label: 'Risk Required', value: data.inv_risk_required, sub: 'From retirement plan' },
                { label: 'Risk Capacity', value: data.inv_risk_capacity, sub: 'Financial position' },
              ].map(({ label, value, sub }) => (
                <div key={label} className="p-3 rounded-xl text-center" style={{ background: 'rgba(255,255,255,0.03)' }}>
                  <div className="text-xs mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>{label}</div>
                  <div className="text-sm font-bold text-white">{value || '—'}</div>
                  <div className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.3)' }}>{sub}</div>
                </div>
              ))}
            </div>

            {data.inv_risk_conflict_flag && (
              <div className="mb-4 px-4 py-3 rounded-xl text-xs" style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', color: '#FCD34D' }}>
                ⚠ <strong>Dimension Conflict:</strong> {data.inv_risk_conflict_note}
              </div>
            )}

            <div className="p-4 rounded-xl mb-4" style={{ background: 'rgba(52,211,153,0.04)', border: '1px solid rgba(52,211,153,0.1)' }}>
              <p className="text-xs font-semibold mb-1" style={{ color: '#34D399' }}>System Analysis (internal)</p>
              <p className="text-xs leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>{data.inv_system_motivation}</p>
            </div>

            <div className="mb-4">
              <Label>Adviser Investment Recommendation</Label>
              <input value={data.inv_adviser_recommendation}
                onChange={e => setF('inv_adviser_recommendation', e.target.value)}
                placeholder="e.g. Moderate — 50% equity / 40% income / 10% cash"
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(52,211,153,0.3)', color: '#34D399', outline: 'none' }} />
            </div>

            <Textarea
              label="Adviser Motivation (printed on client document)"
              value={data.inv_adviser_motivation}
              onChange={v => setF('inv_adviser_motivation', v)}
              required
              placeholder="Explain the recommended asset allocation strategy, rationale for the risk profile, and how it aligns with the client's goals and time horizon…"
            />
          </Card>
        )}
      </div>
    );
  }

  // ── Step 10 — Short-term Insurance ─────────────────────────────────────────
  function renderStepSTI() {
    const catIcon: Record<string, string> = { vehicle: '🚗', home: '🛋️', building: '🏗️', portable: '💎', electronics: '💻', other: '📦' };
    const catLabel: Record<string, string> = { vehicle: 'Vehicle', home: 'Home Contents', building: 'Building / Property', portable: 'Portable Possessions', electronics: 'Electronics', other: 'Other' };
    const totalAssets = stiAssets.reduce((s, a) => s + a.estimated_value, 0);
    const insuredValue = stiAssets.filter(a => a.is_insured).reduce((s, a) => s + a.estimated_value, 0);
    const uninsuredValue = totalAssets - insuredValue;
    const hasMediumRisk = stiAssets.some(a => a.category === 'vehicle' && !a.is_insured);

    return (
      <div className="space-y-4">
        <div className="text-[10px] font-bold uppercase tracking-wider mb-2" style={{ color: 'rgba(255,255,255,0.3)' }}>Step 10 of {STEPS.length} — Short-term Insurance</div>

        {/* Client-disclosed asset summary */}
        {stiAssets.length > 0 ? (
          <div className="p-4 rounded-2xl" style={{ background: 'rgba(37,99,235,0.07)', border: '1px solid rgba(37,99,235,0.2)' }}>
            <div className="text-[10px] font-bold uppercase tracking-wider mb-3" style={{ color: '#60A5FA' }}>
              Client-disclosed assets ({stiAssets.length})
            </div>
            <div className="grid grid-cols-3 gap-2 text-center mb-3">
              <div>
                <div className="text-sm font-black" style={{ color: '#E8F5EE' }}>R {totalAssets.toLocaleString('en-ZA')}</div>
                <div className="text-[9px]" style={{ color: 'rgba(255,255,255,0.3)' }}>Total asset value</div>
              </div>
              <div>
                <div className="text-sm font-black" style={{ color: '#34D399' }}>R {insuredValue.toLocaleString('en-ZA')}</div>
                <div className="text-[9px]" style={{ color: 'rgba(255,255,255,0.3)' }}>Insured</div>
              </div>
              <div>
                <div className="text-sm font-black" style={{ color: uninsuredValue > 0 ? '#F87171' : 'rgba(255,255,255,0.3)' }}>
                  R {uninsuredValue.toLocaleString('en-ZA')}
                </div>
                <div className="text-[9px]" style={{ color: 'rgba(255,255,255,0.3)' }}>Uninsured</div>
              </div>
            </div>
            <div className="space-y-1">
              {stiAssets.map(a => (
                <div key={a.id} className="flex items-center justify-between py-1.5 px-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.04)' }}>
                  <div className="flex items-center gap-2">
                    <span className="text-sm">{catIcon[a.category] ?? '📦'}</span>
                    <div>
                      <div className="text-xs font-semibold" style={{ color: '#E8F5EE' }}>{a.description}</div>
                      <div className="text-[9px]" style={{ color: 'rgba(255,255,255,0.3)' }}>{catLabel[a.category] ?? a.category}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-mono" style={{ color: '#E8F5EE' }}>R {a.estimated_value.toLocaleString('en-ZA')}</div>
                    <div className="text-[9px] font-bold" style={{ color: a.is_insured ? '#34D399' : '#F87171' }}>
                      {a.is_insured ? `✓ ${a.insurer ?? 'Insured'}` : 'Not insured'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl text-xs text-center" style={{ background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.3)' }}>
            Client has not disclosed any assets in Covey. Complete coverage analysis below based on your consultation.
          </div>
        )}

        {/* Coverage toggles */}
        <div className="p-4 rounded-2xl space-y-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'rgba(255,255,255,0.3)' }}>Cover in place</div>
          {([
            ['sti_vehicles_insured',  '🚗', 'All vehicles comprehensively insured'],
            ['sti_buildings_insured', '🏗️', 'Buildings / property insured'],
            ['sti_contents_insured',  '🛋️', 'Home contents insured'],
            ['sti_portables_insured', '💎', 'Portable possessions insured'],
          ] as [keyof FnaData, string, string][]).map(([field, icon, label]) => (
            <div key={field} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-base">{icon}</span>
                <span className="text-xs" style={{ color: '#E8F5EE' }}>{label}</span>
              </div>
              <button
                onClick={() => setData(d => ({ ...d, [field]: !d[field] }))}
                className="w-10 h-5 rounded-full transition-all relative flex-shrink-0"
                style={{ background: data[field] ? '#059669' : 'rgba(255,255,255,0.12)' }}
              >
                <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all"
                  style={{ left: data[field] ? 'calc(100% - 18px)' : '2px' }} />
              </button>
            </div>
          ))}
        </div>

        {/* Flags */}
        <div className="p-4 rounded-2xl space-y-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'rgba(255,255,255,0.3)' }}>Adviser flags</div>
          {([
            ['sti_uninsured_flag',    '⚠️', 'Uninsured assets identified'],
            ['sti_underinsured_flag', '⚠️', 'Underinsured (insured below replacement value)'],
            ['sti_referral_required', '👤', 'Refer to STI specialist / broker'],
          ] as [keyof FnaData, string, string][]).map(([field, icon, label]) => (
            <div key={field} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm">{icon}</span>
                <span className="text-xs" style={{ color: '#E8F5EE' }}>{label}</span>
              </div>
              <button
                onClick={() => setData(d => ({ ...d, [field]: !d[field] }))}
                className="w-10 h-5 rounded-full transition-all relative flex-shrink-0"
                style={{ background: data[field] ? '#F59E0B' : 'rgba(255,255,255,0.12)' }}
              >
                <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all"
                  style={{ left: data[field] ? 'calc(100% - 18px)' : '2px' }} />
              </button>
            </div>
          ))}
        </div>

        {/* Monthly premium */}
        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider mb-1 block" style={{ color: 'rgba(255,255,255,0.3)' }}>
            Total STI monthly premium currently paid (R)
          </label>
          <input
            type="number"
            value={data.sti_total_monthly || ''}
            onChange={e => setData(d => ({ ...d, sti_total_monthly: parseFloat(e.target.value) || 0 }))}
            placeholder="0"
            className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
            style={{ background: 'rgba(255,255,255,0.05)', color: '#E8F5EE', border: '1px solid rgba(255,255,255,0.08)' }}
          />
          {hasMediumRisk && (
            <div className="mt-2 px-3 py-2 rounded-xl text-xs" style={{ background: 'rgba(220,38,38,0.08)', border: '1px solid rgba(220,38,38,0.2)', color: '#FCA5A5' }}>
              ⚠ Uninsured vehicle detected — significant financial risk. Flag and discuss.
            </div>
          )}
        </div>

        {/* Adviser recommendation */}
        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider mb-1 block" style={{ color: 'rgba(255,255,255,0.3)' }}>
            Adviser recommendation / action
          </label>
          <textarea
            value={data.sti_adviser_recommendation}
            onChange={e => setData(d => ({ ...d, sti_adviser_recommendation: e.target.value }))}
            placeholder="e.g. Review vehicle cover — underinsured relative to market value. Recommend reviewing contents sum insured..."
            rows={4}
            className="w-full px-3 py-2.5 rounded-xl text-sm outline-none resize-none"
            style={{ background: 'rgba(255,255,255,0.05)', color: '#E8F5EE', border: '1px solid rgba(255,255,255,0.08)' }}
          />
        </div>
      </div>
    );
  }

  // ── Step 11 — Health Cover ──────────────────────────────────────────────────
  function renderStepHealth() {
    // Medical aid details already captured in Step 0 — read-only display here
    const hasMedAid = !!data.medical_aid_scheme;
    const noGapCoverFlag = hasMedAid && !data.health_has_gap_cover;

    // Keep health_total_monthly in sync
    const totalHealthMonthly = (data.medical_aid_monthly_contribution || 0)
      + (data.health_has_gap_cover ? (data.health_gap_cover_monthly || 0) : 0)
      + (data.health_has_health_insurance ? (data.health_insurance_monthly || 0) : 0);

    return (
      <div className="space-y-4">
        <div className="text-[10px] font-bold uppercase tracking-wider mb-2" style={{ color: 'rgba(255,255,255,0.3)' }}>Step 11 of {STEPS.length} — Health Cover</div>

        {/* Medical aid — pulled from Step 0 */}
        <div className="p-4 rounded-2xl" style={{ background: hasMedAid ? 'rgba(5,150,105,0.07)' : 'rgba(220,38,38,0.07)', border: `1px solid ${hasMedAid ? 'rgba(5,150,105,0.2)' : 'rgba(220,38,38,0.2)'}` }}>
          <div className="flex items-center gap-2 mb-3">
            <span className="text-base">❤️</span>
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: hasMedAid ? '#34D399' : '#F87171' }}>
              Medical Aid {hasMedAid ? '— In place' : '— Not recorded'}
            </div>
          </div>
          {hasMedAid ? (
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span style={{ color: 'rgba(255,255,255,0.4)' }}>Scheme</span>
                <span className="font-semibold" style={{ color: '#E8F5EE' }}>{data.medical_aid_scheme}</span>
              </div>
              {data.medical_aid_plan && (
                <div className="flex justify-between text-xs">
                  <span style={{ color: 'rgba(255,255,255,0.4)' }}>Plan / Option</span>
                  <span className="font-semibold" style={{ color: '#E8F5EE' }}>{data.medical_aid_plan}</span>
                </div>
              )}
              {data.medical_aid_monthly_contribution > 0 && (
                <div className="flex justify-between text-xs">
                  <span style={{ color: 'rgba(255,255,255,0.4)' }}>Monthly contribution</span>
                  <span className="font-semibold font-mono" style={{ color: '#E8F5EE' }}>R {data.medical_aid_monthly_contribution.toLocaleString('en-ZA')}</span>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs" style={{ color: '#F87171' }}>
              No medical aid scheme captured. Return to Step 0 to record, or note below that the client is uninsured for health.
            </p>
          )}
          <div className="text-[9px] mt-2" style={{ color: 'rgba(255,255,255,0.25)' }}>
            Edit medical aid details in Step 0 — Client Profile
          </div>
        </div>

        {/* Gap Cover */}
        <div className="p-4 rounded-2xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-base">🔄</span>
              <div>
                <div className="text-xs font-bold" style={{ color: '#E8F5EE' }}>Gap Cover</div>
                <div className="text-[10px]" style={{ color: 'rgba(255,255,255,0.3)' }}>Covers co-payment shortfall from specialists</div>
              </div>
            </div>
            <button
              onClick={() => setData(d => ({ ...d, health_has_gap_cover: !d.health_has_gap_cover, health_gap_flag: hasMedAid && d.health_has_gap_cover }))}
              className="w-10 h-5 rounded-full transition-all relative flex-shrink-0"
              style={{ background: data.health_has_gap_cover ? '#059669' : 'rgba(255,255,255,0.12)' }}
            >
              <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all"
                style={{ left: data.health_has_gap_cover ? 'calc(100% - 18px)' : '2px' }} />
            </button>
          </div>
          {data.health_has_gap_cover && (
            <div className="space-y-2">
              <input
                type="text"
                value={data.health_gap_cover_provider}
                onChange={e => setData(d => ({ ...d, health_gap_cover_provider: e.target.value }))}
                placeholder="Provider (e.g. Turnberry, Sirago, Zestlife)"
                className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                style={{ background: 'rgba(255,255,255,0.05)', color: '#E8F5EE', border: '1px solid rgba(255,255,255,0.08)' }}
              />
              <div className="flex items-center gap-2">
                <span className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>Monthly premium (R)</span>
                <input
                  type="number"
                  value={data.health_gap_cover_monthly || ''}
                  onChange={e => setData(d => ({ ...d, health_gap_cover_monthly: parseFloat(e.target.value) || 0 }))}
                  placeholder="0"
                  className="flex-1 px-3 py-2 rounded-xl text-sm outline-none font-mono"
                  style={{ background: 'rgba(255,255,255,0.05)', color: '#E8F5EE', border: '1px solid rgba(255,255,255,0.08)' }}
                />
              </div>
            </div>
          )}
          {noGapCoverFlag && (
            <div className="mt-2 px-3 py-2 rounded-xl text-xs" style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', color: '#FCD34D' }}>
              ⚠ Client has medical aid but no gap cover. Specialist co-payments are an uninsured risk.
            </div>
          )}
        </div>

        {/* Health Insurance */}
        <div className="p-4 rounded-2xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="text-base">📋</span>
              <div>
                <div className="text-xs font-bold" style={{ color: '#E8F5EE' }}>Health / Hospital Insurance</div>
                <div className="text-[10px]" style={{ color: 'rgba(255,255,255,0.3)' }}>Short-term product (not a medical scheme)</div>
              </div>
            </div>
            <button
              onClick={() => setData(d => ({ ...d, health_has_health_insurance: !d.health_has_health_insurance }))}
              className="w-10 h-5 rounded-full transition-all relative flex-shrink-0"
              style={{ background: data.health_has_health_insurance ? '#7C3AED' : 'rgba(255,255,255,0.12)' }}
            >
              <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all"
                style={{ left: data.health_has_health_insurance ? 'calc(100% - 18px)' : '2px' }} />
            </button>
          </div>
          {data.health_has_health_insurance && (
            <div className="space-y-2">
              <input
                type="text"
                value={data.health_insurance_provider}
                onChange={e => setData(d => ({ ...d, health_insurance_provider: e.target.value }))}
                placeholder="Provider (e.g. Clientele, 1Life, Stangen)"
                className="w-full px-3 py-2 rounded-xl text-sm outline-none"
                style={{ background: 'rgba(255,255,255,0.05)', color: '#E8F5EE', border: '1px solid rgba(255,255,255,0.08)' }}
              />
              <div className="flex items-center gap-2">
                <span className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>Monthly premium (R)</span>
                <input
                  type="number"
                  value={data.health_insurance_monthly || ''}
                  onChange={e => setData(d => ({ ...d, health_insurance_monthly: parseFloat(e.target.value) || 0 }))}
                  placeholder="0"
                  className="flex-1 px-3 py-2 rounded-xl text-sm outline-none font-mono"
                  style={{ background: 'rgba(255,255,255,0.05)', color: '#E8F5EE', border: '1px solid rgba(255,255,255,0.08)' }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Flags */}
        <div className="p-3 rounded-2xl space-y-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'rgba(255,255,255,0.3)' }}>Adviser flags</div>
          {([
            ['health_gap_flag',       '#FCD34D', '⚠️', 'No gap cover (medical aid without gap cover)'],
            ['health_uninsured_flag', '#F87171', '🚨', 'No medical aid — health uninsured'],
          ] as [keyof FnaData, string, string, string][]).map(([field, color, icon, label]) => (
            <div key={field} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm">{icon}</span>
                <span className="text-xs" style={{ color: '#E8F5EE' }}>{label}</span>
              </div>
              <button
                onClick={() => setData(d => ({ ...d, [field]: !d[field] }))}
                className="w-10 h-5 rounded-full transition-all relative flex-shrink-0"
                style={{ background: data[field] ? color : 'rgba(255,255,255,0.12)' }}
              >
                <span className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all"
                  style={{ left: data[field] ? 'calc(100% - 18px)' : '2px' }} />
              </button>
            </div>
          ))}
        </div>

        {/* Total health spend */}
        {totalHealthMonthly > 0 && (
          <div className="flex justify-between items-center px-4 py-3 rounded-xl" style={{ background: 'rgba(5,150,105,0.07)', border: '1px solid rgba(5,150,105,0.15)' }}>
            <span className="text-xs font-semibold" style={{ color: 'rgba(255,255,255,0.6)' }}>Total monthly health spend</span>
            <span className="text-sm font-black font-mono" style={{ color: '#34D399' }}>
              R {totalHealthMonthly.toLocaleString('en-ZA')}
            </span>
          </div>
        )}

        {/* Adviser recommendation */}
        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider mb-1 block" style={{ color: 'rgba(255,255,255,0.3)' }}>
            Adviser recommendation / action
          </label>
          <textarea
            value={data.health_adviser_recommendation}
            onChange={e => setData(d => ({ ...d, health_adviser_recommendation: e.target.value, health_gap_flag: hasMedAid && !d.health_has_gap_cover, health_uninsured_flag: !hasMedAid, health_total_monthly: totalHealthMonthly }))}
            placeholder="e.g. Client is on a hospital plan without gap cover — high co-payment exposure. Recommend adding gap cover. Monthly cost R380–R520..."
            rows={4}
            className="w-full px-3 py-2.5 rounded-xl text-sm outline-none resize-none"
            style={{ background: 'rgba(255,255,255,0.05)', color: '#E8F5EE', border: '1px solid rgba(255,255,255,0.08)' }}
          />
        </div>
      </div>
    );
  }

  function renderStepBusiness() {
    const isOwner = data.bus_is_business_owner;
    return (
      <div className="space-y-4">
        <Card>
          <h3 className="text-sm font-semibold text-white mb-3">Business Ownership</h3>
          <div className="mb-4">
            <Label>Is the client a business owner or key person?</Label>
            <div className="flex gap-2 mt-1">
              {([true, false] as const).map(v => (
                <button key={String(v)} type="button"
                  onClick={() => setF('bus_is_business_owner', v)}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold transition-all"
                  style={{
                    background: isOwner === v ? (v ? 'rgba(52,211,153,0.15)' : 'rgba(255,255,255,0.06)') : 'rgba(255,255,255,0.04)',
                    color: isOwner === v ? (v ? '#34D399' : 'rgba(255,255,255,0.6)') : '#4A6B5E',
                    border: `1px solid ${isOwner === v ? (v ? 'rgba(52,211,153,0.25)' : 'rgba(255,255,255,0.12)') : 'rgba(255,255,255,0.06)'}`,
                  }}>
                  {v ? 'Yes' : 'No'}
                </button>
              ))}
            </div>
          </div>

          {isOwner === false && (
            <div className="p-3 rounded-xl text-xs" style={{ background: 'rgba(255,255,255,0.03)', color: 'rgba(255,255,255,0.4)', border: '1px solid rgba(255,255,255,0.06)' }}>
              Client is not a business owner. No business insurance analysis required. Proceed to Tax Planning.
            </div>
          )}

          {isOwner === true && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Business Type</Label>
                  <select value={data.bus_type}
                    onChange={e => setF('bus_type', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}>
                    <option value="">Select type…</option>
                    <option value="Sole Proprietor">Sole Proprietor</option>
                    <option value="Partnership">Partnership</option>
                    <option value="Close Corporation (CC)">Close Corporation (CC)</option>
                    <option value="Private Company (Pty Ltd)">Private Company (Pty Ltd)</option>
                    <option value="Family Trust">Family Trust</option>
                    <option value="Professional Practice">Professional Practice (attorney, doctor, accountant)</option>
                  </select>
                </div>
                <div>
                  <Label>Ownership Percentage (%)</Label>
                  <input type="number" min={1} max={100}
                    value={data.bus_ownership_pct ?? ''}
                    onChange={e => setF('bus_ownership_pct', e.target.value ? Number(e.target.value) : null)}
                    placeholder="e.g. 50"
                    className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <MoneyInput label="Annual Turnover (R)" value={data.bus_annual_turnover ?? 0} onChange={v => setF('bus_annual_turnover', v)} />
                <MoneyInput label="Estimated Business Value (R)" value={data.bus_value_estimate ?? 0} onChange={v => setF('bus_value_estimate', v)} />
              </div>
              <div>
                <Label>Number of Partners / Co-shareholders</Label>
                <input type="number" min={0}
                  value={data.bus_num_partners ?? ''}
                  onChange={e => setF('bus_num_partners', e.target.value ? Number(e.target.value) : null)}
                  placeholder="0 if sole owner"
                  className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
              </div>
            </div>
          )}
        </Card>

        {isOwner === true && (
          <>
            {/* Buy-Sell Agreement */}
            <Card>
              <h3 className="text-sm font-semibold text-white mb-3">Buy-Sell / Contingency Planning</h3>
              <div className="mb-4">
                <Label>Does a buy-sell agreement exist between partners?</Label>
                <div className="flex gap-2 mt-1">
                  {([true, false] as const).map(v => (
                    <button key={String(v)} type="button"
                      onClick={() => setF('bus_buysell_agreement', v)}
                      className="px-4 py-1.5 rounded-lg text-xs font-bold transition-all"
                      style={{
                        background: data.bus_buysell_agreement === v ? (v ? 'rgba(52,211,153,0.15)' : 'rgba(248,113,113,0.1)') : 'rgba(255,255,255,0.04)',
                        color: data.bus_buysell_agreement === v ? (v ? '#34D399' : '#F87171') : '#4A6B5E',
                        border: `1px solid ${data.bus_buysell_agreement === v ? (v ? 'rgba(52,211,153,0.25)' : 'rgba(248,113,113,0.2)') : 'rgba(255,255,255,0.06)'}`,
                      }}>
                      {v ? 'Yes' : 'No'}
                    </button>
                  ))}
                </div>
              </div>

              {data.bus_buysell_agreement === false && (
                <div className="mb-4 p-3 rounded-xl text-xs" style={{ background: 'rgba(201,169,110,0.06)', color: '#C9A96E', border: '1px solid rgba(201,169,110,0.15)' }}>
                  No buy-sell agreement in place. On death or disability of a co-owner, the remaining partner(s) may be forced into a forced sale or into partnership with the deceased's heirs. Buy-sell cover is a critical gap.
                </div>
              )}

              <MoneyInput label="Buy-Sell / Contingency Cover Needed (R)" value={data.bus_buysell_cover_needed ?? 0} onChange={v => setF('bus_buysell_cover_needed', v)} />

              {/* Auto-suggest: client's ownership % × business value */}
              {(data.bus_ownership_pct ?? 0) > 0 && (data.bus_value_estimate ?? 0) > 0 && (
                <div className="mt-2 p-2 rounded-lg text-xs" style={{ background: 'rgba(97,130,252,0.06)', color: 'rgba(97,130,252,0.8)', border: '1px solid rgba(97,130,252,0.12)' }}>
                  Suggested: {fmt((data.bus_ownership_pct! / 100) * (data.bus_value_estimate!))} ({data.bus_ownership_pct}% of estimated business value)
                </div>
              )}
            </Card>

            {/* Key Person Cover */}
            <Card>
              <h3 className="text-sm font-semibold text-white mb-3">Key Person Insurance</h3>
              <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
                Protects the business against loss of revenue and costs incurred replacing a key individual (not the owner's personal life cover).
              </p>
              <div className="mb-4">
                <Label>Is key person cover required?</Label>
                <div className="flex gap-2 mt-1">
                  {([true, false] as const).map(v => (
                    <button key={String(v)} type="button"
                      onClick={() => setF('bus_keyperson_cover', v)}
                      className="px-4 py-1.5 rounded-lg text-xs font-bold transition-all"
                      style={{
                        background: data.bus_keyperson_cover === v ? (v ? 'rgba(52,211,153,0.15)' : 'rgba(255,255,255,0.06)') : 'rgba(255,255,255,0.04)',
                        color: data.bus_keyperson_cover === v ? (v ? '#34D399' : 'rgba(255,255,255,0.6)') : '#4A6B5E',
                        border: `1px solid ${data.bus_keyperson_cover === v ? (v ? 'rgba(52,211,153,0.25)' : 'rgba(255,255,255,0.12)') : 'rgba(255,255,255,0.06)'}`,
                      }}>
                      {v ? 'Yes' : 'No'}
                    </button>
                  ))}
                </div>
              </div>
              {data.bus_keyperson_cover === true && (
                <>
                  <MoneyInput label="Key Person Cover Amount (R)" value={data.bus_keyperson_amount ?? 0} onChange={v => setF('bus_keyperson_amount', v)} />
                  <div className="mt-2 p-2 rounded-lg text-xs" style={{ background: 'rgba(255,255,255,0.03)', color: 'rgba(255,255,255,0.4)' }}>
                    Rule of thumb: 3–5× the key person's annual contribution to gross profit. Premium is tax-deductible to the business (Section 11(w) of Income Tax Act).
                  </div>
                </>
              )}
            </Card>

            {/* Overhead Expense Cover */}
            <Card>
              <h3 className="text-sm font-semibold text-white mb-3">Business Overhead Expense Cover</h3>
              <p className="text-xs mb-3" style={{ color: 'rgba(255,255,255,0.4)' }}>
                Covers fixed monthly business expenses (rent, salaries, utilities) during the owner's disability. Typically up to 24 months.
              </p>
              <div className="mb-4">
                <Label>Is overhead expense cover required?</Label>
                <div className="flex gap-2 mt-1">
                  {([true, false] as const).map(v => (
                    <button key={String(v)} type="button"
                      onClick={() => setF('bus_overhead_expense', v)}
                      className="px-4 py-1.5 rounded-lg text-xs font-bold transition-all"
                      style={{
                        background: data.bus_overhead_expense === v ? (v ? 'rgba(52,211,153,0.15)' : 'rgba(255,255,255,0.06)') : 'rgba(255,255,255,0.04)',
                        color: data.bus_overhead_expense === v ? (v ? '#34D399' : 'rgba(255,255,255,0.6)') : '#4A6B5E',
                        border: `1px solid ${data.bus_overhead_expense === v ? (v ? 'rgba(52,211,153,0.25)' : 'rgba(255,255,255,0.12)') : 'rgba(255,255,255,0.06)'}`,
                      }}>
                      {v ? 'Yes' : 'No'}
                    </button>
                  ))}
                </div>
              </div>
            </Card>

            {/* Existing Business Cover */}
            <Card>
              <h3 className="text-sm font-semibold text-white mb-3">Existing Business Cover</h3>
              <Textarea label="List all existing business insurance policies" value={data.bus_existing_cover}
                onChange={v => setF('bus_existing_cover', v)}
                placeholder="e.g. Old Mutual — Buy-Sell R2m (policy no. OM12345), Momentum — Key Person R1.5m, none…" />
            </Card>

            {/* Adviser Recommendation */}
            <Card>
              <h3 className="text-sm font-semibold text-white mb-3">Adviser Recommendation</h3>
              <div className="mb-4">
                <Label>Overall Business Insurance Assessment</Label>
                <div className="flex flex-wrap gap-2 mt-1">
                  {['Adequately Covered', 'Partially Covered', 'Significant Gap', 'No Cover in Place'].map(opt => (
                    <button key={opt} type="button"
                      onClick={() => setF('bus_adviser_recommendation', opt)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
                      style={{
                        background: data.bus_adviser_recommendation === opt ? 'rgba(201,169,110,0.15)' : 'rgba(255,255,255,0.04)',
                        color: data.bus_adviser_recommendation === opt ? '#C9A96E' : 'rgba(255,255,255,0.4)',
                        border: `1px solid ${data.bus_adviser_recommendation === opt ? 'rgba(201,169,110,0.25)' : 'rgba(255,255,255,0.06)'}`,
                      }}>
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
              <Textarea label="Adviser Motivation" value={data.bus_adviser_motivation}
                onChange={v => setF('bus_adviser_motivation', v)}
                placeholder="Summarise the business risk exposure, recommended cover structures, and rationale for the recommendation…" />
            </Card>
          </>
        )}
      </div>
    );
  }

  function renderStepTaxPlanning() {
    const grossIncome = (data.gross_monthly_income ?? 0) * 12;
    const age = data.client_age ?? 0;

    // Section 11F RA deduction cap: lesser of 27.5% of greater of remuneration/taxable income, or the current SARS annual cap
    const raCapPct = grossIncome * 0.275;
    const raCap = Math.min(raCapPct, taxParams.ra_annual_cap);
    const raContrib = data.tax_ra_annual_contribution ?? 0;
    const raHeadroom = Math.max(0, raCap - raContrib);
    const raUtilisedPct = raCap > 0 ? Math.min(100, (raContrib / raCap) * 100) : 0;

    // TFSA limits — from taxParams (SARS_CURRENT), not hardcoded, so this stays correct across Budget Speeches
    const tfsaAnnualLimit = taxParams.tfsa_annual_limit;

    // Estate duty: 20% on first R30m above R3.5m abatement, 25% above R30m
    const estateValue = data.tax_estate_value_estimate ?? 0;
    const abatement = 3_500_000;
    const firstBand = Math.max(0, Math.min(estateValue, 30_000_000) - abatement);
    const secondBand = Math.max(0, estateValue - 30_000_000);
    const estateDutyEstimate = firstBand * 0.20 + secondBand * 0.25;

    const cgtGains = data.tax_cgt_unrealised_gains ?? 0;
    // CGT: 40% inclusion for natural persons, taxed at marginal rate (assume 45% max)
    const cgtMaxExposure = cgtGains * 0.40 * 0.45;

    return (
      <div className="space-y-4">
        {/* RA / Pension Contributions */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Retirement Annuity — Section 11F Deduction</h3>
          <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Lesser of 27.5% of greater of remuneration or taxable income, capped at {fmt(taxParams.ra_annual_cap)} per year.
          </p>
          <MoneyInput label="Current Annual RA / Pension Fund Contribution (R)" value={raContrib} onChange={v => setF('tax_ra_annual_contribution', v)} />

          {grossIncome > 0 && (
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: '27.5% of Income', value: raCapPct, note: 'Statutory % limit' },
                  { label: 'Section 11F Cap', value: raCap, note: `${fmt(taxParams.ra_annual_cap)} hard cap` },
                  { label: 'Unused Headroom', value: raHeadroom, note: raHeadroom > 0 ? 'Tax saving opportunity' : 'Cap fully utilised' },
                ].map(({ label, value, note }) => (
                  <div key={label} className="p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                    <div className="text-[10px] mb-1" style={{ color: 'rgba(255,255,255,0.35)' }}>{label}</div>
                    <div className="text-sm font-mono font-bold" style={{ color: value === raHeadroom && raHeadroom > 0 ? '#34D399' : '#fff' }}>{fmt(value)}</div>
                    <div className="text-[9px] mt-0.5" style={{ color: 'rgba(255,255,255,0.25)' }}>{note}</div>
                  </div>
                ))}
              </div>
              <div>
                <div className="flex justify-between text-[10px] mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>
                  <span>RA utilisation</span>
                  <span>{raUtilisedPct.toFixed(0)}%</span>
                </div>
                <div className="h-2 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.08)' }}>
                  <div className="h-full rounded-full transition-all" style={{ width: `${raUtilisedPct}%`, background: raUtilisedPct >= 100 ? '#34D399' : raUtilisedPct > 60 ? '#C9A96E' : '#6182FC' }} />
                </div>
              </div>
            </div>
          )}
        </Card>

        {/* TFSA */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Tax-Free Savings Account (TFSA)</h3>
          <p className="text-xs mb-3" style={{ color: 'rgba(255,255,255,0.4)' }}>
            {fmt(taxParams.tfsa_annual_limit)}/year annual limit · {fmt(taxParams.tfsa_lifetime_limit)} lifetime limit · All growth and withdrawals tax-free.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
              <div className="text-[10px] mb-1" style={{ color: 'rgba(255,255,255,0.35)' }}>Annual Headroom</div>
              <div className="text-base font-mono font-bold text-white">{fmt(tfsaAnnualLimit)}</div>
              <div className="text-[9px] mt-0.5" style={{ color: 'rgba(255,255,255,0.25)' }}>Per person per tax year</div>
            </div>
            <div className="p-3 rounded-xl" style={{ background: 'rgba(52,211,153,0.04)', border: '1px solid rgba(52,211,153,0.1)' }}>
              <div className="text-[10px] mb-1" style={{ color: 'rgba(52,211,153,0.6)' }}>Tax Benefit</div>
              <div className="text-sm font-bold" style={{ color: '#34D399' }}>Fully exempt</div>
              <div className="text-[9px] mt-0.5" style={{ color: 'rgba(52,211,153,0.4)' }}>No CGT, no income tax on returns</div>
            </div>
          </div>
        </Card>

        {/* Estate Duty */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Estate Duty Exposure</h3>
          <p className="text-xs mb-3" style={{ color: 'rgba(255,255,255,0.4)' }}>
            R3.5m abatement · 20% on next R26.5m · 25% above R30m. Section 4(q) inter-spouse relief may apply.
          </p>
          <MoneyInput label="Estimated Net Estate Value (R)" value={estateValue} onChange={v => setF('tax_estate_value_estimate', v)} />

          {estateValue > abatement && (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl" style={{ background: 'rgba(248,113,113,0.06)', border: '1px solid rgba(248,113,113,0.15)' }}>
                <div className="text-[10px] mb-1" style={{ color: 'rgba(248,113,113,0.6)' }}>Estate Duty Estimate</div>
                <div className="text-base font-mono font-bold" style={{ color: '#F87171' }}>{fmt(estateDutyEstimate)}</div>
                <div className="text-[9px] mt-0.5" style={{ color: 'rgba(248,113,113,0.4)' }}>Payable within 12 months of death</div>
              </div>
              <div className="p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                <div className="text-[10px] mb-1" style={{ color: 'rgba(255,255,255,0.35)' }}>Mitigation Tools</div>
                <div className="text-xs space-y-0.5" style={{ color: 'rgba(255,255,255,0.5)' }}>
                  <div>• Testamentary trust</div>
                  <div>• Inter vivos trust</div>
                  <div>• Section 4(q) bequest</div>
                  <div>• Estate liquidity cover</div>
                </div>
              </div>
            </div>
          )}

          {estateValue > 0 && estateValue <= abatement && (
            <div className="mt-3 p-2 rounded-lg text-xs" style={{ background: 'rgba(52,211,153,0.06)', color: '#34D399', border: '1px solid rgba(52,211,153,0.12)' }}>
              Estate value is within the R3.5m abatement. No estate duty currently payable.
            </div>
          )}
        </Card>

        {/* CGT */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-1">Capital Gains Tax (CGT) — Unrealised Gains</h3>
          <p className="text-xs mb-3" style={{ color: 'rgba(255,255,255,0.4)' }}>
            40% inclusion rate for natural persons · R40,000 annual exclusion · R300,000 exclusion in year of death.
          </p>
          <MoneyInput label="Estimated Unrealised Capital Gains (R)" value={cgtGains} onChange={v => setF('tax_cgt_unrealised_gains', v)} />

          {cgtGains > 40_000 && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl" style={{ background: 'rgba(201,169,110,0.06)', border: '1px solid rgba(201,169,110,0.15)' }}>
                <div className="text-[10px] mb-1" style={{ color: '#C9A96E' }}>Max CGT Exposure</div>
                <div className="text-sm font-mono font-bold" style={{ color: '#C9A96E' }}>{fmt(cgtMaxExposure)}</div>
                <div className="text-[9px] mt-0.5" style={{ color: 'rgba(201,169,110,0.5)' }}>40% inclusion × 45% marginal rate</div>
              </div>
              <div className="p-3 rounded-xl" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                <div className="text-[10px] mb-1" style={{ color: 'rgba(255,255,255,0.35)' }}>Mitigation</div>
                <div className="text-xs space-y-0.5" style={{ color: 'rgba(255,255,255,0.5)' }}>
                  <div>• Endowment wrapper</div>
                  <div>• RA contributions (defer)</div>
                  <div>• Spouse rollover</div>
                  <div>• Staggered disposal</div>
                </div>
              </div>
            </div>
          )}
        </Card>

        {/* Tax Planning Notes */}
        <Card>
          <h3 className="text-sm font-semibold text-white mb-3">Tax Planning Adviser Notes</h3>
          <Textarea label="Observations, recommendations, and specialist referrals" value={data.tax_planning_adviser_notes}
            onChange={v => setF('tax_planning_adviser_notes', v)}
            placeholder="RA top-up recommendation, estate restructuring required, TFSA funding plan, CGT mitigation strategy, tax attorney/accountant referral…" />
        </Card>
      </div>
    );
  }

  function renderStep11() {
    if (!tax || !taxParams) {
      return (
        <div className="text-center py-16" style={{ color: 'rgba(255,255,255,0.4)' }}>
          Enter gross income in the Client Profile on the Will & Estate step first.
        </div>
      );
    }
    const rows = [
      { label: 'Gross Annual Income', value: fmt(tax.grossAnnual), note: '' },
      { label: 'Estimated Annual Tax', value: fmt(tax.totalTax), note: 'After rebates' },
      { label: 'Effective Tax Rate', value: fmtPct(tax.effectiveRate), note: '' },
      { label: 'Marginal Tax Rate', value: fmtPct(tax.marginalRate), note: 'Rate on next rand earned' },
      { label: 'Net Monthly Income', value: fmt(tax.netMonthly), note: 'After tax' },
      { label: '─', value: '', note: '' },
      { label: 'RA Deduction Rate', value: fmtPct(taxParams.ra_deduction_rate), note: '27.5% of income' },
      { label: 'Maximum RA Deduction', value: fmt(tax.raMaxDeductible), note: `Capped at ${fmt(taxParams.ra_annual_cap)}` },
      { label: 'Tax Saving on Max RA Contribution', value: fmt(tax.raTaxSaving), note: 'Factual estimate — not advice' },
      { label: 'TFSA Annual Limit', value: fmt(taxParams.tfsa_annual_limit), note: '' },
      { label: 'TFSA Lifetime Limit', value: fmt(taxParams.tfsa_lifetime_limit), note: '' },
      { label: '─', value: '', note: '' },
      { label: 'Interest Exemption', value: fmt(tax.interestExemption), note: data.client_age >= 65 ? 'Age 65+' : 'Under 65' },
      { label: 'Effective CGT Rate', value: fmtPct(tax.effectiveCgtRate), note: `${fmtPct(taxParams.cgt_inclusion_rate)} inclusion × ${fmtPct(tax.marginalRate)} marginal` },
      { label: 'Dividend Withholding Tax', value: fmtPct(taxParams.dividend_withholding_tax), note: 'Flat rate' },
      { label: '─', value: '', note: '' },
      { label: 'Estate Duty Abatement', value: fmt(taxParams.estate_duty_abatement), note: 'Per estate' },
      { label: 'Estate Duty Rate (standard)', value: fmtPct(taxParams.estate_duty_rate_standard), note: `On dutiable estate ≤ ${fmt(taxParams.estate_duty_high_threshold)}` },
      { label: 'CGT Death Exemption', value: fmt(taxParams.cgt_death_exemption), note: 'Additional to annual exclusion' },
      { label: 'Executor Fees (effective rate)', value: fmtPct(taxParams.executor_fee_rate * (1 + taxParams.executor_fee_vat)), note: 'On GROSS estate incl. VAT' },
    ];

    return (
      <Card>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-white">Tax Factsheet — {taxParams.tax_year}</h3>
          <div className="flex items-center gap-2">
            <span className="text-xs px-2 py-1 rounded-full" style={{ background: 'rgba(52,211,153,0.1)', color: '#34D399' }}>
              Factual information only
            </span>
            <button
              onClick={() => {
                const html = generateTaxFactsheetHTML();
                const w = window.open('', '_blank');
                if (w) { w.document.write(html); w.document.close(); setTimeout(() => w.print(), 600); }
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5"
              style={{ background: 'rgba(201,169,110,0.12)', color: '#C9A96E', border: '1px solid rgba(201,169,110,0.3)' }}>
              🖨 Print / Export
            </button>
          </div>
        </div>
        <div className="space-y-0">
          {rows.map((r, i) => r.label === '─' ? (
            <div key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)', marginBottom: 4, marginTop: 4 }} />
          ) : (
            <div key={i} className="flex items-center justify-between py-2.5" style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
              <span className="text-xs" style={{ color: 'rgba(255,255,255,0.5)' }}>{r.label}</span>
              <div className="text-right">
                <span className="text-sm font-mono font-semibold text-white">{r.value}</span>
                {r.note && <div className="text-xs" style={{ color: 'rgba(255,255,255,0.3)' }}>{r.note}</div>}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs" style={{ color: 'rgba(255,255,255,0.25)' }}>
          Tax rates per {taxParams.tax_year} parameters (effective {taxParams.effective_date}). These are factual figures derived from SARS published rates. This does not constitute tax advice. Consult a registered tax practitioner for formal tax planning.
        </p>
      </Card>
    );
  }

  function renderStep12() {
    const incomplete = [
      { field: data.est_adviser_notes,      label: 'Will & Estate adviser notes' },
      { field: data.lc_adviser_motivation,  label: 'Life Cover motivation' },
      { field: data.dd_adviser_motivation,  label: 'Dread Disease motivation' },
      { field: data.cd_adviser_motivation,  label: 'Capital Disability motivation' },
      { field: data.tip_adviser_motivation, label: 'Temp IP motivation' },
      { field: data.pip_adviser_motivation, label: 'Perm IP motivation' },
      { field: data.inv_adviser_motivation, label: 'Investment risk profile motivation' },
      { field: data.ret_adviser_notes,      label: 'Retirement adviser notes' },
    ].filter(({ field }) => !field);

    // ── Intelligence Layer ────────────────────────────────────────────────

    const income = data.gross_monthly_income || 0;

    // Priority engine: each pillar scored 0-100 (gap severity × urgency × confidence)
    const fmtR2 = (n: number | null) => n ? `R ${Math.round(n).toLocaleString('en-ZA')}` : '—';

    const PILLARS_INTEL = [
      {
        key: 'lc',
        label: 'Life Cover',
        icon: '🛡',
        has:  (data.lc_existing_cover || 0) + (data.employer_group_life || 0),
        rec:  data.lc_adviser_recommendation,
        motivation: data.lc_adviser_motivation,
        urgency: data.lc_outstanding_bond > 0 ? 1.4 : 1.0,
        override_triggers: data.lc_outstanding_bond > 0 ? ['Outstanding bond'] : [],
      },
      {
        key: 'dd',
        label: 'Dread Disease',
        icon: '💊',
        has:  data.dd_existing_cover || 0,
        rec:  data.dd_adviser_recommendation,
        motivation: data.dd_adviser_motivation,
        urgency: data.client_age >= 45 ? 1.4 : data.client_age >= 35 ? 1.2 : 1.0,
        override_triggers: data.client_age >= 45 ? ['Age ≥ 45'] : [],
      },
      {
        key: 'cd',
        label: 'Capital Disability',
        icon: '♿',
        has:  (data.cd_existing_cover || 0) + (data.employer_group_disability_monthly || 0),
        rec:  data.cd_adviser_recommendation,
        motivation: data.cd_adviser_motivation,
        urgency: 1.2,
        override_triggers: [],
      },
      {
        key: 'tip',
        label: 'Temp Income Protection',
        icon: '⏱',
        has:  data.tip_existing_monthly_benefit || 0,
        rec:  data.tip_adviser_recommendation,
        motivation: data.tip_adviser_motivation,
        urgency: income > 0 ? 1.3 : 1.0,
        override_triggers: income > 50000 ? ['High income earner'] : [],
      },
      {
        key: 'pip',
        label: 'Perm Income Protection',
        icon: '🔒',
        has:  data.pip_existing_monthly_benefit || 0,
        rec:  data.pip_adviser_recommendation,
        motivation: data.pip_adviser_motivation,
        urgency: 1.3,
        override_triggers: [],
      },
      {
        key: 'ef',
        label: 'Emergency Fund',
        icon: '💰',
        has:  data.ef_existing_liquid_savings || 0,
        rec:  (data.ef_monthly_essential_expenses || 0) * (data.ef_months_target || 3),
        motivation: '',
        urgency: (data.ef_existing_liquid_savings || 0) === 0 ? 1.5 : 1.0,
        override_triggers: (data.ef_existing_liquid_savings || 0) === 0 ? ['No liquid savings'] : [],
      },
    ].filter(p => p.rec && p.rec > 0).map(p => {
      const gap = Math.max(0, (p.rec || 0) - p.has);
      const gapPct = p.rec ? gap / p.rec : 0;
      const score = Math.round(gapPct * 100 * p.urgency);
      const tier = score >= 80 ? 'critical' : score >= 45 ? 'high' : score >= 20 ? 'medium' : 'low';
      return { ...p, gap, gapPct, score, tier };
    }).sort((a, b) => b.score - a.score);

    // Affordability: estimate total new premiums as ~0.45% of gap for protection, rough heuristic
    // (we don't have actual premium inputs so we use 0.45% of recommended cover as proxy)
    const protectionRecs = [
      data.lc_adviser_recommendation,
      data.dd_adviser_recommendation,
      data.cd_adviser_recommendation,
    ].filter(Boolean) as number[];
    const ipRecs = [
      data.tip_adviser_recommendation,
      data.pip_adviser_recommendation,
    ].filter(Boolean) as number[];

    const estimatedProtectionPremium = protectionRecs.reduce((s, v) => s + v * 0.0045, 0);
    const estimatedIpPremium = ipRecs.reduce((s, v) => s + v * 0.048, 0); // monthly benefit × 4.8%
    const estimatedTotalPremium = estimatedProtectionPremium + estimatedIpPremium;
    const premiumAsPctIncome = income > 0 ? (estimatedTotalPremium / income) * 100 : 0;
    const affordabilityStatus = premiumAsPctIncome <= 15 ? 'green' : premiumAsPctIncome <= 25 ? 'amber' : 'red';
    const affordabilityColors = { green: '#34D399', amber: '#F59E0B', red: '#F87171' };
    const affordabilityLabels = { green: 'Comfortable', amber: 'Review phasing', red: 'Likely unaffordable as lump sum — phase implementation' };

    // Cross-pillar correlation alerts
    const correlationAlerts: string[] = [];
    if ((data.tip_adviser_recommendation || 0) === 0 && (data.pip_adviser_recommendation || 0) === 0 && (data.lc_adviser_recommendation || 0) > 0)
      correlationAlerts.push('Life cover recommended but no income protection — the client\'s income is the asset that funds the cover.');
    if ((data.dd_adviser_recommendation || 0) > 0 && (data.tip_adviser_recommendation || 0) === 0)
      correlationAlerts.push('Dread disease recommended without temp IP — a diagnosis triggers both an income gap and a capital need simultaneously.');
    if ((data.ret_target_capital || 0) > 0 && (data.ef_existing_liquid_savings || 0) < (data.ef_monthly_essential_expenses || 0) * 3)
      correlationAlerts.push('Retirement contributions recommended but emergency fund is below 3 months — an unexpected event will force retirement withdrawals.');
    if ((data.cd_adviser_recommendation || 0) === 0 && (data.pip_adviser_recommendation || 0) > 0)
      correlationAlerts.push('Perm IP recommended without capital disability — permanent impairment requires both an income stream and a lump sum for adaptation costs.');
    if (data.client_age >= 55 && (data.lc_adviser_recommendation || 0) > 5000000)
      correlationAlerts.push('Large life cover at age 55+ — confirm premiums are still affordable to retirement and reassess need vs. estate efficiency.');

    // Assumption confidence flags
    const assumptionFlags: { label: string; detail: string; severity: 'warn' | 'info' }[] = [];
    if (!data.employer_group_life)
      assumptionFlags.push({ label: 'Group life not confirmed', detail: 'Employer group life assumed zero. Confirm with client\'s HR or payslip.', severity: 'warn' });
    if (!data.employer_group_ip_monthly)
      assumptionFlags.push({ label: 'Group IP not confirmed', detail: 'Employer IP benefit assumed zero. Temporary IP recommendation may be over-stated.', severity: 'warn' });
    if (!data.lc_estate_costs && (data.est_total_settlement || 0) > 0)
      assumptionFlags.push({ label: 'Estate costs not linked to LC', detail: 'Estate settlement cost calculated but not carried into life cover need.', severity: 'info' });
    if (!data.ret_monthly_contribution && (data.ret_target_capital || 0) > 0)
      assumptionFlags.push({ label: 'No current retirement contributions', detail: 'Retirement target set but existing contribution is zero — projections assume a fresh start.', severity: 'info' });

    return (
      <div className="space-y-4">
        {incomplete.length > 0 && (
          <div className="px-4 py-3 rounded-xl" style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', color: '#FCD34D' }}>
            <strong>{incomplete.length} section{incomplete.length > 1 ? 's' : ''} still require adviser motivation</strong> before this FNA can be finalised and exported.
            <ul className="mt-2 space-y-0.5 list-disc list-inside text-xs" style={{ color: 'rgba(253,211,77,0.8)' }}>
              {incomplete.map(({ label }) => <li key={label}>{label}</li>)}
            </ul>
          </div>
        )}

        {/* ── Priority Intelligence ─────────────────────────────────────── */}
        {PILLARS_INTEL.length > 0 && (
          <Card>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white">Priority Intelligence</h3>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold" style={{ background: 'rgba(167,139,250,0.12)', color: '#A78BFA' }}>
                GAP × URGENCY ENGINE
              </span>
            </div>
            <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.35)' }}>
              Ranked by gap severity and urgency weighting. Use this to set the phasing conversation with the client — address critical items first, sequence the rest by affordability.
            </p>
            <div className="space-y-2.5">
              {PILLARS_INTEL.map((p, i) => {
                const TIER_COLORS = {
                  critical: { bg: 'rgba(248,113,113,0.1)', border: 'rgba(248,113,113,0.25)', bar: '#F87171', label: 'CRITICAL' },
                  high:     { bg: 'rgba(245,158,11,0.08)', border: 'rgba(245,158,11,0.2)',  bar: '#F59E0B', label: 'HIGH' },
                  medium:   { bg: 'rgba(167,139,250,0.08)', border: 'rgba(167,139,250,0.2)', bar: '#A78BFA', label: 'MEDIUM' },
                  low:      { bg: 'rgba(52,211,153,0.06)', border: 'rgba(52,211,153,0.15)', bar: '#34D399', label: 'LOW' },
                } as const;
                const tierColors = TIER_COLORS[p.tier as keyof typeof TIER_COLORS];
                return (
                  <div key={p.key} className="rounded-xl p-3"
                    style={{ background: tierColors.bg, border: `1px solid ${tierColors.border}` }}>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-base">{p.icon}</span>
                        <div>
                          <span className="text-xs font-semibold text-white">#{i + 1} {p.label}</span>
                          {p.override_triggers.length > 0 && (
                            <span className="ml-2 text-[9px] font-bold px-1.5 py-0.5 rounded" style={{ background: 'rgba(248,113,113,0.15)', color: '#F87171' }}>
                              {p.override_triggers[0]}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                        style={{ background: tierColors.bg, color: tierColors.bar, border: `1px solid ${tierColors.border}` }}>
                        {tierColors.label}
                      </span>
                    </div>
                    {/* Score bar */}
                    <div className="w-full h-1 rounded-full mb-2" style={{ background: 'rgba(255,255,255,0.08)' }}>
                      <div className="h-1 rounded-full transition-all"
                        style={{ width: `${Math.min(100, p.score)}%`, background: tierColors.bar }} />
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-[10px]">
                      <div>
                        <div style={{ color: 'rgba(255,255,255,0.3)' }}>Has</div>
                        <div className="font-mono font-semibold text-white">{fmtR2(p.has)}</div>
                      </div>
                      <div>
                        <div style={{ color: 'rgba(255,255,255,0.3)' }}>Needs</div>
                        <div className="font-mono font-semibold text-white">{fmtR2(p.rec)}</div>
                      </div>
                      <div>
                        <div style={{ color: 'rgba(255,255,255,0.3)' }}>Gap</div>
                        <div className="font-mono font-semibold" style={{ color: tierColors.bar }}>{fmtR2(p.gap)}</div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {/* ── Affordability Snapshot ────────────────────────────────────── */}
        {income > 0 && estimatedTotalPremium > 0 && (
          <Card>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">Affordability Snapshot</h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                style={{ color: affordabilityColors[affordabilityStatus], background: `${affordabilityColors[affordabilityStatus]}18`, border: `1px solid ${affordabilityColors[affordabilityStatus]}30` }}>
                {affordabilityLabels[affordabilityStatus].split(' — ')[0]}
              </span>
            </div>
            <p className="text-[10px] mb-3" style={{ color: 'rgba(255,255,255,0.3)' }}>
              Premium estimates are indicative only (based on cover quantum). Actual quotes determine final affordability.
            </p>
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>Gross monthly income</span>
                <span className="font-mono text-white">R {income.toLocaleString('en-ZA')}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>Est. protection premiums</span>
                <span className="font-mono text-white">R {Math.round(estimatedProtectionPremium).toLocaleString('en-ZA')}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>Est. IP premiums</span>
                <span className="font-mono text-white">R {Math.round(estimatedIpPremium).toLocaleString('en-ZA')}</span>
              </div>
              <div className="flex justify-between text-xs font-bold pt-1" style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }}>
                <span style={{ color: 'rgba(255,255,255,0.7)' }}>Total est. premiums</span>
                <span className="font-mono" style={{ color: affordabilityColors[affordabilityStatus] }}>
                  R {Math.round(estimatedTotalPremium).toLocaleString('en-ZA')} / mo
                </span>
              </div>
            </div>
            {/* Income gauge */}
            <div className="mt-3">
              <div className="flex justify-between text-[10px] mb-1" style={{ color: 'rgba(255,255,255,0.3)' }}>
                <span>0% of income</span>
                <span style={{ color: affordabilityColors[affordabilityStatus] }}>{Math.round(premiumAsPctIncome)}% of gross income</span>
                <span>30%+</span>
              </div>
              <div className="w-full h-2 rounded-full" style={{ background: 'rgba(255,255,255,0.08)' }}>
                <div className="h-2 rounded-full transition-all"
                  style={{ width: `${Math.min(100, (premiumAsPctIncome / 30) * 100)}%`, background: affordabilityColors[affordabilityStatus] }} />
              </div>
              {affordabilityStatus !== 'green' && (
                <p className="mt-2 text-[10px]" style={{ color: affordabilityColors[affordabilityStatus] }}>
                  {affordabilityLabels[affordabilityStatus].includes(' — ') ? affordabilityLabels[affordabilityStatus].split(' — ')[1] : affordabilityLabels[affordabilityStatus]}
                </p>
              )}
            </div>
          </Card>
        )}

        {/* ── Cross-Pillar Correlation Alerts ───────────────────────────── */}
        {correlationAlerts.length > 0 && (
          <Card>
            <div className="flex items-center gap-2 mb-3">
              <h3 className="text-sm font-semibold text-white">Cross-Pillar Alerts</h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: 'rgba(245,158,11,0.1)', color: '#F59E0B' }}>
                {correlationAlerts.length} alert{correlationAlerts.length > 1 ? 's' : ''}
              </span>
            </div>
            <p className="text-[10px] mb-3" style={{ color: 'rgba(255,255,255,0.3)' }}>
              These are structural gaps across pillars — address each in your executive summary.
            </p>
            <div className="space-y-2">
              {correlationAlerts.map((alert, i) => (
                <div key={i} className="flex gap-3 rounded-xl p-3"
                  style={{ background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.15)' }}>
                  <span className="text-sm flex-shrink-0">⚠️</span>
                  <p className="text-xs leading-relaxed" style={{ color: 'rgba(255,255,255,0.6)' }}>{alert}</p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* ── Assumption Confidence Flags ───────────────────────────────── */}
        {assumptionFlags.length > 0 && (
          <Card>
            <div className="flex items-center gap-2 mb-3">
              <h3 className="text-sm font-semibold text-white">Assumption Flags</h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: 'rgba(167,139,250,0.1)', color: '#A78BFA' }}>
                {assumptionFlags.filter(f => f.severity === 'warn').length} to verify
              </span>
            </div>
            <div className="space-y-2">
              {assumptionFlags.map((flag, i) => (
                <div key={i} className="flex gap-3 rounded-xl p-3"
                  style={{
                    background: flag.severity === 'warn' ? 'rgba(248,113,113,0.06)' : 'rgba(167,139,250,0.06)',
                    border: `1px solid ${flag.severity === 'warn' ? 'rgba(248,113,113,0.15)' : 'rgba(167,139,250,0.15)'}`,
                  }}>
                  <span className="text-sm flex-shrink-0">{flag.severity === 'warn' ? '🔴' : '🔵'}</span>
                  <div>
                    <div className="text-xs font-semibold text-white mb-0.5">{flag.label}</div>
                    <div className="text-[11px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.45)' }}>{flag.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Executive Summary</h3>
          <p className="text-xs mb-3" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Write the client-facing summary in your own words. This is printed at the top of the FNA document.
          </p>
          <Textarea
            label="Adviser Executive Summary"
            value={data.adviser_executive_summary}
            onChange={v => setF('adviser_executive_summary', v)}
            required
            placeholder="Provide a holistic summary of the client's financial position and your overall recommendations. Reference the key gaps identified and the priority order of implementation…"
          />
        </Card>
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Summary of All Recommendations</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr style={{ color: 'rgba(255,255,255,0.4)' }}>
                  <th className="text-left pb-3 pr-4">Need</th>
                  <th className="text-right pb-3 pr-4">Client Has</th>
                  <th className="text-right pb-3 pr-4">System Rec</th>
                  <th className="text-right pb-3 pr-4">Adviser Rec</th>
                  <th className="text-right pb-3">Gap</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { label: 'Estate Settlement Cost', has: data.est_liquid_assets, sys: data.est_total_settlement, adv: data.est_total_settlement },
                  { label: 'Life Cover', has: data.lc_existing_cover + data.employer_group_life, sys: data.lc_system_recommendation, adv: data.lc_adviser_recommendation },
                  { label: 'Dread Disease', has: data.dd_existing_cover, sys: data.dd_system_recommendation, adv: data.dd_adviser_recommendation },
                  { label: 'Capital Disability', has: (data.cd_existing_cover || 0) + (data.employer_group_disability_monthly || 0), sys: data.cd_system_recommendation, adv: data.cd_adviser_recommendation },
                  { label: 'Temp IP (monthly)', has: data.tip_existing_monthly_benefit, sys: data.tip_system_recommendation, adv: data.tip_adviser_recommendation },
                  { label: 'Perm IP (monthly)', has: data.pip_existing_monthly_benefit, sys: data.pip_system_recommendation, adv: data.pip_adviser_recommendation },
                  { label: 'Emergency Savings', has: data.ef_existing_liquid_savings, sys: data.ef_monthly_essential_expenses * data.ef_months_target || null, adv: null },
                  { label: 'Retirement Shortfall', has: data.ret_projected_portfolio ?? (data.ret_fv_savings ?? 0) + (data.ret_fv_contributions ?? 0), sys: data.ret_target_capital, adv: null },
                  { label: 'Investments (portfolio)', has: data.inv_holdings.reduce((s, h) => s + h.value, 0), sys: null, adv: null, profileLabel: data.inv_adviser_recommendation || data.inv_risk_profile },
                ].map(row => {
                  const r = row as typeof row & { profileLabel?: string };
                  const gap = r.adv != null ? Math.max(0, r.adv - r.has) : null;
                  return (
                    <tr key={r.label} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                      <td className="py-2.5 pr-4 text-white">{r.label}</td>
                      <td className="py-2.5 pr-4 text-right font-mono" style={{ color: 'rgba(255,255,255,0.5)' }}>{fmt(r.has)}</td>
                      <td className="py-2.5 pr-4 text-right font-mono text-white">
                        {r.profileLabel ? <span className="text-xs" style={{ color: 'rgba(255,255,255,0.6)' }}>{r.profileLabel}</span> : fmt(r.sys)}
                      </td>
                      <td className="py-2.5 pr-4 text-right font-mono" style={{ color: '#34D399' }}>
                        {r.profileLabel ? null : fmt(r.adv)}
                      </td>
                      <td className="py-2.5 text-right font-mono" style={{ color: gap ? '#F87171' : '#34D399' }}>
                        {r.profileLabel ? (r.profileLabel ? '✓' : '—') : (gap ? fmt(gap) : '✓')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <h3 className="text-sm font-semibold text-white mb-4">Adviser Sign-Off</h3>
          <div className="flex items-start gap-3">
            <input type="checkbox" id="signoff" checked={data.adviser_signed_off}
              onChange={e => {
                setF('adviser_signed_off', e.target.checked);
                if (e.target.checked) {
                  setF('status', 'FINALISED');
                }
              }}
              className="mt-1 w-4 h-4 flex-shrink-0"
              style={{ accentColor: '#34D399' }} />
            <label htmlFor="signoff" className="text-sm cursor-pointer" style={{ color: 'rgba(255,255,255,0.7)' }}>
              I confirm that this Financial Needs Analysis has been completed in accordance with the FAIS General Code of Conduct (BN 80/2003), that the information provided by the client is accurate to the best of my knowledge, and that my recommendations are appropriate to the client's identified needs and risk profile.
            </label>
          </div>
        </Card>
        {data.adviser_signed_off && (
          <Card>
            <h3 className="text-sm font-semibold text-white mb-1">Gap Analysis</h3>
            <p className="text-xs mb-4" style={{ color: 'rgba(255,255,255,0.4)' }}>
              Send the client a clear picture of their financial gaps before the 2nd appointment — what they have, what they need, and the shortfall. No products or solutions yet. The client arrives at the next meeting already understanding the problem.
            </p>
            {data.gap_analysis_sent_at && (
              <div className="mb-3 text-xs px-3 py-2 rounded-lg" style={{ background: 'rgba(52,211,153,0.08)', color: '#34D399', border: '1px solid rgba(52,211,153,0.2)' }}>
                ✓ Last opened {new Date(data.gap_analysis_sent_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })}
              </div>
            )}
            <button
              onClick={async () => {
                const { data: { user } } = await supabase.auth.getUser();
                const adviserName = user?.user_metadata?.full_name || user?.email || 'Your Adviser';
                const practiceId = user?.user_metadata?.practice_id || user?.id;
                const { data: brandingRow } = await supabase
                  .from('fsp_branding').select('*').eq('practice_id', practiceId).single();
                const html = generateGapAnalysisHTML(data, adviserName, brandingRow ?? undefined, funeralMembers);
                const w = window.open('', '_blank');
                if (w) { w.document.write(html); w.document.close(); setTimeout(() => w.print(), 600); }
              }}
              className="w-full py-2.5 rounded-xl text-sm font-semibold border"
              style={{ background: 'transparent', color: '#34D399', borderColor: 'rgba(52,211,153,0.35)' }}>
              Preview / print gap analysis
            </button>

            <div className="mt-4 pt-4" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              <div className="text-xs mb-2" style={{ color: 'rgba(255,255,255,0.4)' }}>
                Send the client an activation link for their own live view — the wellness ring and this gap analysis inside Covey.
                The link alone opens nothing: the client confirms their ID number and sets a password first. Valid 48 hours, single use.
              </div>

              {!confirmRelease && !releasing && (
                <button
                  onClick={() => { setReleaseResult(null); setConfirmRelease(true); }}
                  disabled={!data.client_sa_id}
                  className="w-full py-3 rounded-xl text-sm font-semibold disabled:opacity-40"
                  style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
                  {releaseResult && releaseResult.ok ? '↻ Re-send activation link' : 'Release to client portal'}
                </button>
              )}

              {confirmRelease && (
                <div className="rounded-xl p-3 space-y-2" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid #2D4A3E' }}>
                  <div className="text-xs" style={{ color: 'rgba(255,255,255,0.6)' }}>
                    Send a portal activation link for:
                  </div>
                  <div className="text-sm text-white font-semibold">{data.client_name || 'This client'}</div>
                  <div className="text-[11px] font-mono" style={{ color: 'rgba(255,255,255,0.45)' }}>
                    ID {data.client_sa_id}<br />
                    {data.client_email ? `→ ${data.client_email}` : ''}{data.client_phone ? `  ·  ${data.client_phone}` : ''}
                  </div>
                  <div className="text-[11px]" style={{ color: 'rgba(255,255,255,0.4)' }}>
                    The link goes only to the contact on file. Check this is the right person before sending.
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button onClick={releaseToPortal}
                      className="flex-1 py-2 rounded-lg text-xs font-semibold"
                      style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
                      Confirm &amp; send
                    </button>
                    <button onClick={() => setConfirmRelease(false)}
                      className="px-3 py-2 rounded-lg text-xs font-semibold"
                      style={{ background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.6)' }}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {releasing && (
                <div className="w-full py-3 rounded-xl text-sm font-semibold text-center"
                  style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff', opacity: 0.7 }}>
                  Sending…
                </div>
              )}

              {releaseResult && releaseResult.ok && (
                <div className="mt-3 text-xs px-3 py-2.5 rounded-lg space-y-1"
                  style={{ background: 'rgba(52,211,153,0.08)', color: '#34D399', border: '1px solid rgba(52,211,153,0.2)' }}>
                  <div>✓ Activation link issued{releaseResult.alreadyActivated ? ' (password reset — client already has a login)' : ''}.</div>
                  <div>
                    {releaseResult.linkSent
                      ? `Sent by WhatsApp to ${releaseResult.sentTo}.`
                      : 'Not auto-sent — copy the link below and send it to the client yourself.'}
                    {releaseResult.expiresAt && (
                      <> Expires {new Date(releaseResult.expiresAt).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</>
                    )}
                  </div>
                  {!releaseResult.linkSent && releaseResult.link && (
                    <div className="mt-1 space-y-1">
                      <div className="px-2 py-1.5 rounded-md text-[10px] font-mono break-all select-all"
                        style={{ background: 'rgba(0,0,0,0.25)', color: 'rgba(255,255,255,0.7)' }}>
                        {releaseResult.link}
                      </div>
                      <button
                        onClick={() => navigator.clipboard?.writeText(releaseResult.link!)}
                        className="px-2 py-1 rounded-md text-[11px] font-semibold"
                        style={{ background: 'rgba(52,211,153,0.15)', color: '#6EE7B7' }}>
                        Copy activation link
                      </button>
                    </div>
                  )}
                  {releaseResult.notes.map((n, i) => (
                    <div key={i} style={{ color: 'rgba(255,255,255,0.55)' }}>· {n}</div>
                  ))}
                </div>
              )}
              {releaseResult && !releaseResult.ok && (
                <div className="mt-3 text-xs px-3 py-2 rounded-lg"
                  style={{ background: 'rgba(248,113,113,0.08)', color: '#F87171', border: '1px solid rgba(248,113,113,0.2)' }}>
                  {releaseResult.msg}
                </div>
              )}
            </div>

            <PrioritiesReadout saId={data.client_sa_id} />

            <div className="mt-4 pt-4" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              <div className="text-xs mb-2" style={{ color: 'rgba(255,255,255,0.4)' }}>
                Advice engagement record — a platform record that allocates responsibility to you and your FSP. Not the statutory Record of Advice.
                Assembled from this FNA + priorities + chosen solution; you confirm by selecting canned statements. Replacement detected automatically.
              </div>
              <button
                onClick={() => fnaId && navigate(`/roa/${fnaId}`)}
                disabled={!fnaId}
                className="w-full py-3 rounded-xl text-sm font-semibold border disabled:opacity-40"
                style={{ background: 'transparent', color: '#34D399', borderColor: 'rgba(52,211,153,0.35)' }}>
                Build engagement record →
              </button>
            </div>
          </Card>
        )}
      </div>
    );
  }

  const stepRenderers = [
    renderStepClientProfile,         // 0 — Client Profile (personal info, income, audit trail)
    renderStepWillEstate,            // 1 — Will & Estate
    renderStep1,                     // 2 — Life Cover
    renderStep2,                     // 3 — Dread Disease
    renderStep3,                     // 4 — Capital Disability
    renderStepIP,                    // 5 — Income Protection (Temp + Perm)
    renderStep8,                     // 6 — Education
    renderStep6,                     // 7 — Funeral Cover
    renderStepInvestmentsRetirement, // 8 — Investments & Retirement
    renderStepSavings,               // 9 — Savings & Emergency Fund
    renderStepSTI,                   // 10 — Short-term Insurance
    renderStepHealth,                // 11 — Health Cover
    renderStepBusiness,              // 12 — Business / Key Person Insurance
    renderStepTaxPlanning,           // 13 — Tax Planning
    renderStep11,                    // 14 — Tax Factsheet
    renderStep12,                    // 15 — Review & Sign-Off
  ];

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-6 pt-5 pb-0 flex-shrink-0">
        <div className="flex items-center justify-between mb-4">
          <div>
            <button onClick={() => navigate('/fna')} className="text-xs mb-1 flex items-center gap-1"
              style={{ color: 'rgba(255,255,255,0.4)' }}>
              ← FNA Records
            </button>
            <h1 className="text-lg font-bold text-white">
              {data.client_name || 'New FNA'} — Financial Needs Analysis
            </h1>
            <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.35)' }}>
              {data.client_sa_id || 'No client selected'} · Tax year {data.tax_year}
              <span className="ml-2 px-1.5 py-0.5 rounded text-[10px]" style={{ background: 'rgba(52,211,153,0.1)', color: '#34D399' }}>
                SARS {taxParams.tax_year}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            {saving && <span className="text-xs" style={{ color: 'rgba(255,255,255,0.3)' }}>Saving…</span>}
            {saveMsg && <span className="text-xs" style={{ color: '#34D399' }}>✓ {saveMsg}</span>}
            <span className="text-xs px-2 py-1 rounded-full" style={{
              background: data.status === 'FINALISED' ? 'rgba(52,211,153,0.15)' : 'rgba(251,191,36,0.1)',
              color: data.status === 'FINALISED' ? '#34D399' : '#FBBF24',
            }}>
              {data.status}
            </span>
          </div>
        </div>

        {/* Step progress */}
        <div className="overflow-x-auto pb-1">
          <div className="flex gap-1 min-w-max">
            {STEPS.map((s, i) => {
              const status = stepStatus(i);
              return (
                <button key={i} onClick={() => goToStep(i)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-all whitespace-nowrap"
                  style={i === step ? {
                    background: 'rgba(52,211,153,0.15)', border: '1px solid rgba(52,211,153,0.4)', color: '#34D399',
                  } : {
                    background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', color: 'rgba(255,255,255,0.3)',
                  }}>
                  <span>{s.icon}</span>
                  <span>{s.label}</span>
                  {status === 'done' && (
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#34D399', display: 'inline-block', flexShrink: 0 }} />
                  )}
                  {status === 'partial' && (
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#D97706', display: 'inline-block', flexShrink: 0 }} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Step content */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="max-w-3xl">
          <h2 className="text-base font-bold text-white mb-4">
            {STEPS[step].icon} {STEPS[step].label}
          </h2>
          {stepRenderers[step]?.()}
        </div>
      </div>

      {/* Footer navigation */}
      <div className="flex-shrink-0 px-6 py-4 flex items-center justify-between"
        style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
        <button onClick={() => goToStep(Math.max(0, step - 1))} disabled={step === 0}
          className="px-4 py-2.5 rounded-xl text-sm font-medium"
          style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: step === 0 ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.6)' }}>
          ← Previous
        </button>
        <span className="text-xs" style={{ color: 'rgba(255,255,255,0.3)' }}>
          Step {step + 1} of {STEPS.length}
        </span>
        <button onClick={() => goToStep(Math.min(STEPS.length - 1, step + 1))} disabled={step === STEPS.length - 1}
          className="px-4 py-2.5 rounded-xl text-sm font-semibold"
          style={{ background: step === STEPS.length - 1 ? 'rgba(255,255,255,0.05)' : 'linear-gradient(135deg,#059669,#047857)', color: '#fff', opacity: step === STEPS.length - 1 ? 0.3 : 1 }}>
          Save & Continue →
        </button>
      </div>
    </div>
  );
}
