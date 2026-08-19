import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

// ── Types ────────────────────────────────────────────────────────────────────

type AllRiskItem = { description: string; value: string };

// Products a disclosure can cover. Underwriting depth is product-tiered in
// real insurer practice (Capital Legacy only asks medical questions on its
// Gold/Platinum/Diamond tiers; Liberty fast-tracks funeral cover) — which
// products are selected here drives which sections of this form appear.
const PRODUCTS = [
  { value: 'LIFE', label: 'Life Cover' },
  { value: 'DISABILITY', label: 'Disability' },
  { value: 'SEVERE_ILLNESS', label: 'Severe Illness / Dread Disease' },
  { value: 'INCOME_PROTECTION', label: 'Income Protection' },
  { value: 'FUNERAL', label: 'Funeral Cover' },
  { value: 'STI', label: 'Short-term Insurance' },
  { value: 'MEDICAL_AID', label: 'Medical Aid / Gap Cover' },
  { value: 'INVESTMENT', label: 'Investment' },
] as const;
type ProductCode = typeof PRODUCTS[number]['value'];
// Products needing full medical underwriting — funeral alone stays lightweight.
const FULL_MEDICAL_PRODUCTS: ProductCode[] = ['LIFE', 'DISABILITY', 'SEVERE_ILLNESS', 'INCOME_PROTECTION'];

interface DisclosureData {
  id?: string;
  products_quoted: string[];
  // General
  gen_good_health: boolean | null;
  gen_health_deviation: string;
  gen_ever_declined: boolean | null;
  gen_declined_detail: string;
  gen_pending_applications: boolean | null;
  gen_pending_detail: string;
  gen_existing_cover: boolean | null;
  gen_existing_cover_detail: string;
  gen_previous_cancelled: boolean | null;
  gen_previous_cancelled_detail: string;
  // Life
  life_height_cm: string;
  life_weight_kg: string;
  life_blood_pressure: string;
  life_cholesterol: string;
  life_occupation_title: string;
  life_occupation_duties: string;
  life_smoker: boolean | null;
  life_smoker_type: string;
  life_smoker_count_daily: string;
  life_quit_date: string;
  life_alcohol: boolean | null;
  life_alcohol_units_pw: string;
  life_recreational_drugs: boolean | null;
  life_recreational_drugs_detail: string;
  life_hazardous_hobby: boolean | null;
  life_hobby_detail: string;
  life_aviation: boolean | null;
  life_aviation_detail: string;
  life_hazardous_occupation: boolean | null;
  life_occupation_detail: string;
  life_license_action: boolean | null;
  life_license_detail: string;
  life_hiv_tested: boolean | null;
  life_hiv_positive: boolean | null;
  life_hiv_treatment: string;
  life_hiv_diagnosis_date: string;
  life_hiv_cd4_count: string;
  life_hiv_viral_load: string;
  life_hiv_on_art: boolean | null;
  life_hiv_adherence_good: boolean | null;
  life_hiv_aids_defining_illness: boolean | null;
  life_chronic: boolean | null;
  life_chronic_detail: string;
  life_diabetic: boolean | null;
  life_diabetes_type: string;
  life_diabetes_diagnosis_date: string;
  life_diabetes_hba1c: string;
  life_diabetes_treatment: string;
  life_diabetes_complications: boolean | null;
  life_diabetes_complications_detail: string;
  life_cardiac_event: boolean | null;
  life_cardiac_event_type: string;
  life_cardiac_event_date: string;
  life_cardiac_treatment: string;
  life_cardiac_ongoing_symptoms: boolean | null;
  life_mental_health: boolean | null;
  life_mental_health_detail: string;
  life_mental_health_treatment: boolean | null;
  life_pregnant: boolean | null;
  life_medications: boolean | null;
  life_medications_detail: string;
  life_hospitalized_5yrs: boolean | null;
  life_hospital_detail: string;
  life_surgery_5yrs: boolean | null;
  life_surgery_detail: string;
  life_family_cardiac: boolean | null;
  life_family_cancer: boolean | null;
  life_family_diabetes: boolean | null;
  life_family_detail: string;
  life_travel_high_risk: boolean | null;
  life_travel_countries: string;
  life_non_rsa_citizen: boolean | null;
  // FICA foreign national compliance
  fica_passport_certified: boolean | null;
  fica_proof_of_address: boolean | null;
  fica_permit_copy: boolean | null;
  fica_permit_valid: boolean | null;
  fica_sa_tax_resident: boolean | null;
  fica_source_funds_confirmed: boolean | null;
  fica_notes: string;
  // STI
  sti_vehicle_make: string;
  sti_vehicle_model: string;
  sti_vehicle_year: string;
  sti_vehicle_reg: string;
  sti_vehicle_value: string;
  sti_vehicle_finance_house: string;
  sti_vehicle_tracking: boolean | null;
  sti_vehicle_tracker: string;
  sti_vehicle_overnight: string;
  sti_vehicle_claims_3yrs: boolean | null;
  sti_vehicle_claims_detail: string;
  sti_additional_vehicles: string;
  sti_property_address: string;
  sti_property_type: string;
  sti_walls: string;
  sti_roof: string;
  sti_alarm: boolean | null;
  sti_armed_response: boolean | null;
  sti_security_gates: boolean | null;
  sti_burglar_bars: boolean | null;
  sti_replacement_value: string;
  sti_contents_value: string;
  sti_all_risk_items: AllRiskItem[];
  sti_claims_3yrs: boolean | null;
  sti_claims_detail: string;
  sti_prev_declined: boolean | null;
  sti_prev_declined_detail: string;
  sti_vehicle_usage: string;
  sti_vehicle_license_years: string;
  // Medical
  med_prev_scheme: string;
  med_prev_scheme_end_date: string;
  med_late_joiner: boolean | null;
  med_pre_existing: boolean | null;
  med_pre_existing_detail: string;
  med_chronic_register: boolean | null;
  med_chronic_conditions: string;
  med_current_treatment: boolean | null;
  med_treatment_detail: string;
  med_prev_claim_3yrs: boolean | null;
  med_claim_detail: string;
  // Investment
  inv_tax_number: string;
  inv_fatca_us_person: boolean | null;
  inv_crs_other_residency: boolean | null;
  inv_crs_countries: string;
  inv_source_of_funds: string;
  inv_source_of_funds_detail: string;
  inv_beneficial_owner: boolean | null;
  inv_beneficial_detail: string;
  inv_pep: boolean | null;
  inv_pep_detail: string;
  inv_fund_preference: string;
  inv_platform: string;
  inv_lump_sum: string;
  inv_monthly_contribution: string;
  inv_debit_order_date: string;
  // Completion
  adviser_notes: string;
  disclosure_complete: boolean;
  disclosure_completed_at: string | null;
}

const EMPTY: DisclosureData = {
  products_quoted: [],
  gen_good_health: null, gen_health_deviation: '', gen_ever_declined: null,
  gen_declined_detail: '', gen_pending_applications: null, gen_pending_detail: '',
  gen_existing_cover: null, gen_existing_cover_detail: '',
  gen_previous_cancelled: null, gen_previous_cancelled_detail: '',
  life_height_cm: '', life_weight_kg: '', life_blood_pressure: '', life_cholesterol: '',
  life_occupation_title: '', life_occupation_duties: '',
  life_smoker: null, life_smoker_type: '',
  life_smoker_count_daily: '', life_quit_date: '', life_alcohol: null, life_alcohol_units_pw: '',
  life_recreational_drugs: null, life_recreational_drugs_detail: '',
  life_hazardous_hobby: null, life_hobby_detail: '', life_aviation: null, life_aviation_detail: '',
  life_hazardous_occupation: null, life_occupation_detail: '',
  life_license_action: null, life_license_detail: '',
  life_hiv_tested: null,
  life_hiv_positive: null, life_hiv_treatment: '',
  life_hiv_diagnosis_date: '', life_hiv_cd4_count: '', life_hiv_viral_load: '',
  life_hiv_on_art: null, life_hiv_adherence_good: null, life_hiv_aids_defining_illness: null,
  life_chronic: null, life_chronic_detail: '',
  life_diabetic: null, life_diabetes_type: '', life_diabetes_diagnosis_date: '',
  life_diabetes_hba1c: '', life_diabetes_treatment: '',
  life_diabetes_complications: null, life_diabetes_complications_detail: '',
  life_cardiac_event: null, life_cardiac_event_type: '', life_cardiac_event_date: '',
  life_cardiac_treatment: '', life_cardiac_ongoing_symptoms: null,
  life_mental_health: null, life_mental_health_detail: '', life_mental_health_treatment: null,
  life_pregnant: null,
  life_medications: null, life_medications_detail: '', life_hospitalized_5yrs: null,
  life_hospital_detail: '', life_surgery_5yrs: null, life_surgery_detail: '',
  life_family_cardiac: null, life_family_cancer: null, life_family_diabetes: null,
  life_family_detail: '', life_travel_high_risk: null, life_travel_countries: '',
  life_non_rsa_citizen: null,
  fica_passport_certified: null, fica_proof_of_address: null, fica_permit_copy: null,
  fica_permit_valid: null, fica_sa_tax_resident: null, fica_source_funds_confirmed: null,
  fica_notes: '',
  sti_vehicle_make: '', sti_vehicle_model: '', sti_vehicle_year: '', sti_vehicle_reg: '',
  sti_vehicle_value: '', sti_vehicle_finance_house: '', sti_vehicle_tracking: null,
  sti_vehicle_tracker: '', sti_vehicle_overnight: '', sti_vehicle_claims_3yrs: null,
  sti_vehicle_claims_detail: '', sti_additional_vehicles: '',
  sti_vehicle_usage: '', sti_vehicle_license_years: '',
  sti_property_address: '', sti_property_type: '', sti_walls: '', sti_roof: '',
  sti_alarm: null, sti_armed_response: null, sti_security_gates: null, sti_burglar_bars: null,
  sti_replacement_value: '', sti_contents_value: '', sti_all_risk_items: [],
  sti_claims_3yrs: null, sti_claims_detail: '', sti_prev_declined: null, sti_prev_declined_detail: '',
  med_prev_scheme: '', med_prev_scheme_end_date: '', med_late_joiner: null,
  med_pre_existing: null, med_pre_existing_detail: '', med_chronic_register: null,
  med_chronic_conditions: '', med_current_treatment: null, med_treatment_detail: '',
  med_prev_claim_3yrs: null, med_claim_detail: '',
  inv_tax_number: '', inv_fatca_us_person: null, inv_crs_other_residency: null,
  inv_crs_countries: '', inv_source_of_funds: '', inv_source_of_funds_detail: '',
  inv_beneficial_owner: null, inv_beneficial_detail: '', inv_pep: null, inv_pep_detail: '',
  inv_fund_preference: '', inv_platform: '', inv_lump_sum: '', inv_monthly_contribution: '',
  inv_debit_order_date: '',
  adviser_notes: '', disclosure_complete: false, disclosure_completed_at: null,
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function toBool(v: boolean | null): 'yes' | 'no' | '' {
  if (v === true) return 'yes';
  if (v === false) return 'no';
  return '';
}

function fromBool(v: string): boolean | null {
  if (v === 'yes') return true;
  if (v === 'no') return false;
  return null;
}

function toDbNum(v: string): number | null {
  const n = parseFloat(v);
  return isNaN(n) ? null : n;
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SectionHeader({ title, icon, open, onToggle, complete }: {
  title: string; icon: string; open: boolean; onToggle: () => void; complete: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="w-full flex items-center gap-3 p-4 text-left"
    >
      <span className="text-base">{icon}</span>
      <span className="flex-1 text-[13px] font-bold text-white">{title}</span>
      {complete && (
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full mr-2"
          style={{ background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.25)' }}>
          ✓ Captured
        </span>
      )}
      <span className="text-[#4A6B5E] text-sm">{open ? '▲' : '▼'}</span>
    </button>
  );
}

function Field({ label, children, flag }: { label: string; children: React.ReactNode; flag?: boolean }) {
  return (
    <div>
      <div className={`text-[10px] mb-1 font-semibold ${flag ? 'text-amber-400' : 'text-[#4A6B5E]'}`}>{label}{flag ? ' ⚠' : ''}</div>
      {children}
    </div>
  );
}

function YesNo({ value, onChange }: { value: boolean | null; onChange: (v: boolean | null) => void }) {
  const v = toBool(value);
  return (
    <div className="flex gap-2">
      {(['yes', 'no'] as const).map(opt => (
        <button
          key={opt}
          type="button"
          onClick={() => onChange(v === opt ? null : fromBool(opt))}
          className="px-4 py-1.5 rounded-lg text-xs font-bold transition-all"
          style={{
            background: v === opt ? (opt === 'yes' ? 'rgba(239,68,68,0.2)' : 'rgba(52,211,153,0.15)') : 'rgba(255,255,255,0.04)',
            color: v === opt ? (opt === 'yes' ? '#FCA5A5' : '#34D399') : '#4A6B5E',
            border: `1px solid ${v === opt ? (opt === 'yes' ? 'rgba(239,68,68,0.3)' : 'rgba(52,211,153,0.25)') : 'rgba(255,255,255,0.06)'}`,
          }}
        >
          {opt === 'yes' ? 'Yes' : 'No'}
        </button>
      ))}
    </div>
  );
}

function TextArea({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <textarea
      rows={2}
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder ?? 'Provide detail…'}
      className="input w-full resize-none text-xs"
    />
  );
}

function TextInput({ value, onChange, placeholder, type = 'text' }: {
  value: string; onChange: (v: string) => void; placeholder?: string; type?: string;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      className="input w-full"
    />
  );
}

function SelectInput({ value, onChange, options, placeholder }: {
  value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; placeholder?: string;
}) {
  return (
    <select className="input w-full" value={value} onChange={e => onChange(e.target.value)}>
      <option value="">{placeholder ?? 'Select…'}</option>
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean | null; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2 text-xs"
    >
      <div className="w-8 h-4 rounded-full relative transition-colors"
        style={{ background: checked ? '#059669' : 'rgba(255,255,255,0.1)' }}>
        <div className="absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all shadow"
          style={{ left: checked ? '17px' : '2px' }} />
      </div>
      <span style={{ color: checked ? 'white' : '#4A6B5E' }}>{label}</span>
    </button>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function UnderwritingDisclosure() {
  const { saId, fnaId } = useParams<{ saId: string; fnaId: string }>();
  const navigate = useNavigate();

  const [d, setD] = useState<DisclosureData>(EMPTY);
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [saved, setSaved]       = useState(false);
  const [completing, setCompleting] = useState(false);
  const [error, setError]       = useState('');
  const [clientName, setClientName] = useState('');

  // Section open state
  const [open, setOpen] = useState({ general: true, life: false, sti: false, medical: false, investment: false });
  const toggleSection = (s: keyof typeof open) => setOpen(prev => ({ ...prev, [s]: !prev[s] }));

  // Helper: update a field
  const set = useCallback(<K extends keyof DisclosureData>(key: K, val: DisclosureData[K]) => {
    setD(prev => ({ ...prev, [key]: val }));
  }, []);

  // ── Load ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    async function load() {
      if (!saId || !fnaId) return;

      const [clientRes, discRes] = await Promise.all([
        supabase.from('clients').select('full_name').eq('sa_id_number', saId).maybeSingle(),
        supabase.from('underwriting_disclosures').select('*').eq('fna_id', fnaId).maybeSingle(),
      ]);

      if (clientRes.data) setClientName(clientRes.data.full_name ?? '');

      if (discRes.data) {
        const r = discRes.data as Record<string, unknown>;
        setD({
          ...EMPTY,
          id: r.id as string,
          products_quoted: Array.isArray(r.products_quoted) ? (r.products_quoted as string[]) : [],
          gen_good_health: r.gen_good_health as boolean | null,
          gen_health_deviation: (r.gen_health_deviation as string) ?? '',
          gen_ever_declined: r.gen_ever_declined as boolean | null,
          gen_declined_detail: (r.gen_declined_detail as string) ?? '',
          gen_pending_applications: r.gen_pending_applications as boolean | null,
          gen_pending_detail: (r.gen_pending_detail as string) ?? '',
          gen_existing_cover: r.gen_existing_cover as boolean | null,
          gen_existing_cover_detail: (r.gen_existing_cover_detail as string) ?? '',
          gen_previous_cancelled: r.gen_previous_cancelled as boolean | null,
          gen_previous_cancelled_detail: (r.gen_previous_cancelled_detail as string) ?? '',
          life_height_cm: r.life_height_cm != null ? String(r.life_height_cm) : '',
          life_weight_kg: r.life_weight_kg != null ? String(r.life_weight_kg) : '',
          life_blood_pressure: (r.life_blood_pressure as string) ?? '',
          life_cholesterol: (r.life_cholesterol as string) ?? '',
          life_occupation_title: (r.life_occupation_title as string) ?? '',
          life_occupation_duties: (r.life_occupation_duties as string) ?? '',
          life_smoker: r.life_smoker as boolean | null,
          life_smoker_type: (r.life_smoker_type as string) ?? '',
          life_smoker_count_daily: r.life_smoker_count_daily != null ? String(r.life_smoker_count_daily) : '',
          life_quit_date: (r.life_quit_date as string) ?? '',
          life_alcohol: r.life_alcohol as boolean | null,
          life_alcohol_units_pw: r.life_alcohol_units_pw != null ? String(r.life_alcohol_units_pw) : '',
          life_recreational_drugs: r.life_recreational_drugs as boolean | null,
          life_recreational_drugs_detail: (r.life_recreational_drugs_detail as string) ?? '',
          life_hazardous_hobby: r.life_hazardous_hobby as boolean | null,
          life_hobby_detail: (r.life_hobby_detail as string) ?? '',
          life_aviation: r.life_aviation as boolean | null,
          life_aviation_detail: (r.life_aviation_detail as string) ?? '',
          life_hazardous_occupation: r.life_hazardous_occupation as boolean | null,
          life_occupation_detail: (r.life_occupation_detail as string) ?? '',
          life_license_action: r.life_license_action as boolean | null,
          life_license_detail: (r.life_license_detail as string) ?? '',
          life_hiv_tested: r.life_hiv_tested as boolean | null,
          life_hiv_positive: r.life_hiv_positive as boolean | null,
          life_hiv_treatment: (r.life_hiv_treatment as string) ?? '',
          life_hiv_diagnosis_date: (r.life_hiv_diagnosis_date as string) ?? '',
          life_hiv_cd4_count: (r.life_hiv_cd4_count as string) ?? '',
          life_hiv_viral_load: (r.life_hiv_viral_load as string) ?? '',
          life_hiv_on_art: r.life_hiv_on_art as boolean | null,
          life_hiv_adherence_good: r.life_hiv_adherence_good as boolean | null,
          life_hiv_aids_defining_illness: r.life_hiv_aids_defining_illness as boolean | null,
          life_chronic: r.life_chronic as boolean | null,
          life_chronic_detail: (r.life_chronic_detail as string) ?? '',
          life_diabetic: r.life_diabetic as boolean | null,
          life_diabetes_type: (r.life_diabetes_type as string) ?? '',
          life_diabetes_diagnosis_date: (r.life_diabetes_diagnosis_date as string) ?? '',
          life_diabetes_hba1c: (r.life_diabetes_hba1c as string) ?? '',
          life_diabetes_treatment: (r.life_diabetes_treatment as string) ?? '',
          life_diabetes_complications: r.life_diabetes_complications as boolean | null,
          life_diabetes_complications_detail: (r.life_diabetes_complications_detail as string) ?? '',
          life_cardiac_event: r.life_cardiac_event as boolean | null,
          life_cardiac_event_type: (r.life_cardiac_event_type as string) ?? '',
          life_cardiac_event_date: (r.life_cardiac_event_date as string) ?? '',
          life_cardiac_treatment: (r.life_cardiac_treatment as string) ?? '',
          life_cardiac_ongoing_symptoms: r.life_cardiac_ongoing_symptoms as boolean | null,
          life_mental_health: r.life_mental_health as boolean | null,
          life_mental_health_detail: (r.life_mental_health_detail as string) ?? '',
          life_mental_health_treatment: r.life_mental_health_treatment as boolean | null,
          life_pregnant: r.life_pregnant as boolean | null,
          life_medications: r.life_medications as boolean | null,
          life_medications_detail: (r.life_medications_detail as string) ?? '',
          life_hospitalized_5yrs: r.life_hospitalized_5yrs as boolean | null,
          life_hospital_detail: (r.life_hospital_detail as string) ?? '',
          life_surgery_5yrs: r.life_surgery_5yrs as boolean | null,
          life_surgery_detail: (r.life_surgery_detail as string) ?? '',
          life_family_cardiac: r.life_family_cardiac as boolean | null,
          life_family_cancer: r.life_family_cancer as boolean | null,
          life_family_diabetes: r.life_family_diabetes as boolean | null,
          life_family_detail: (r.life_family_detail as string) ?? '',
          life_travel_high_risk: r.life_travel_high_risk as boolean | null,
          life_travel_countries: (r.life_travel_countries as string) ?? '',
          life_non_rsa_citizen: r.life_non_rsa_citizen as boolean | null,
          fica_passport_certified: r.fica_passport_certified as boolean | null,
          fica_proof_of_address: r.fica_proof_of_address as boolean | null,
          fica_permit_copy: r.fica_permit_copy as boolean | null,
          fica_permit_valid: r.fica_permit_valid as boolean | null,
          fica_sa_tax_resident: r.fica_sa_tax_resident as boolean | null,
          fica_source_funds_confirmed: r.fica_source_funds_confirmed as boolean | null,
          fica_notes: (r.fica_notes as string) ?? '',
          sti_vehicle_make: (r.sti_vehicle_make as string) ?? '',
          sti_vehicle_model: (r.sti_vehicle_model as string) ?? '',
          sti_vehicle_year: r.sti_vehicle_year != null ? String(r.sti_vehicle_year) : '',
          sti_vehicle_reg: (r.sti_vehicle_reg as string) ?? '',
          sti_vehicle_value: r.sti_vehicle_value != null ? String(r.sti_vehicle_value) : '',
          sti_vehicle_finance_house: (r.sti_vehicle_finance_house as string) ?? '',
          sti_vehicle_tracking: r.sti_vehicle_tracking as boolean | null,
          sti_vehicle_tracker: (r.sti_vehicle_tracker as string) ?? '',
          sti_vehicle_overnight: (r.sti_vehicle_overnight as string) ?? '',
          sti_vehicle_claims_3yrs: r.sti_vehicle_claims_3yrs as boolean | null,
          sti_vehicle_claims_detail: (r.sti_vehicle_claims_detail as string) ?? '',
          sti_additional_vehicles: (r.sti_additional_vehicles as string) ?? '',
          sti_vehicle_usage: (r.sti_vehicle_usage as string) ?? '',
          sti_vehicle_license_years: r.sti_vehicle_license_years != null ? String(r.sti_vehicle_license_years) : '',
          sti_property_address: (r.sti_property_address as string) ?? '',
          sti_property_type: (r.sti_property_type as string) ?? '',
          sti_walls: (r.sti_walls as string) ?? '',
          sti_roof: (r.sti_roof as string) ?? '',
          sti_alarm: r.sti_alarm as boolean | null,
          sti_armed_response: r.sti_armed_response as boolean | null,
          sti_security_gates: r.sti_security_gates as boolean | null,
          sti_burglar_bars: r.sti_burglar_bars as boolean | null,
          sti_replacement_value: r.sti_replacement_value != null ? String(r.sti_replacement_value) : '',
          sti_contents_value: r.sti_contents_value != null ? String(r.sti_contents_value) : '',
          sti_all_risk_items: Array.isArray(r.sti_all_risk_items) ? (r.sti_all_risk_items as AllRiskItem[]) : [],
          sti_claims_3yrs: r.sti_claims_3yrs as boolean | null,
          sti_claims_detail: (r.sti_claims_detail as string) ?? '',
          sti_prev_declined: r.sti_prev_declined as boolean | null,
          sti_prev_declined_detail: (r.sti_prev_declined_detail as string) ?? '',
          med_prev_scheme: (r.med_prev_scheme as string) ?? '',
          med_prev_scheme_end_date: (r.med_prev_scheme_end_date as string) ?? '',
          med_late_joiner: r.med_late_joiner as boolean | null,
          med_pre_existing: r.med_pre_existing as boolean | null,
          med_pre_existing_detail: (r.med_pre_existing_detail as string) ?? '',
          med_chronic_register: r.med_chronic_register as boolean | null,
          med_chronic_conditions: (r.med_chronic_conditions as string) ?? '',
          med_current_treatment: r.med_current_treatment as boolean | null,
          med_treatment_detail: (r.med_treatment_detail as string) ?? '',
          med_prev_claim_3yrs: r.med_prev_claim_3yrs as boolean | null,
          med_claim_detail: (r.med_claim_detail as string) ?? '',
          inv_tax_number: (r.inv_tax_number as string) ?? '',
          inv_fatca_us_person: r.inv_fatca_us_person as boolean | null,
          inv_crs_other_residency: r.inv_crs_other_residency as boolean | null,
          inv_crs_countries: (r.inv_crs_countries as string) ?? '',
          inv_source_of_funds: (r.inv_source_of_funds as string) ?? '',
          inv_source_of_funds_detail: (r.inv_source_of_funds_detail as string) ?? '',
          inv_beneficial_owner: r.inv_beneficial_owner as boolean | null,
          inv_beneficial_detail: (r.inv_beneficial_detail as string) ?? '',
          inv_pep: r.inv_pep as boolean | null,
          inv_pep_detail: (r.inv_pep_detail as string) ?? '',
          inv_fund_preference: (r.inv_fund_preference as string) ?? '',
          inv_platform: (r.inv_platform as string) ?? '',
          inv_lump_sum: r.inv_lump_sum != null ? String(r.inv_lump_sum) : '',
          inv_monthly_contribution: r.inv_monthly_contribution != null ? String(r.inv_monthly_contribution) : '',
          inv_debit_order_date: r.inv_debit_order_date != null ? String(r.inv_debit_order_date) : '',
          adviser_notes: (r.adviser_notes as string) ?? '',
          disclosure_complete: (r.disclosure_complete as boolean) ?? false,
          disclosure_completed_at: (r.disclosure_completed_at as string) ?? null,
        });
      }
      setLoading(false);
    }
    load();
  }, [saId, fnaId]);

  // ── Save ─────────────────────────────────────────────────────────────────
  async function save() {
    if (!saId || !fnaId) return;
    setSaving(true); setError(''); setSaved(false);

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { setError('Session expired'); setSaving(false); return; }

    const payload = {
      fna_id:                    fnaId,
      client_sa_id:              saId,
      adviser_id:                session.user.id,
      updated_at:                new Date().toISOString(),
      products_quoted:           d.products_quoted,
      gen_good_health:           d.gen_good_health,
      gen_health_deviation:      d.gen_health_deviation || null,
      gen_ever_declined:         d.gen_ever_declined,
      gen_declined_detail:       d.gen_declined_detail || null,
      gen_pending_applications:  d.gen_pending_applications,
      gen_pending_detail:        d.gen_pending_detail || null,
      gen_existing_cover:        d.gen_existing_cover,
      gen_existing_cover_detail: d.gen_existing_cover_detail || null,
      gen_previous_cancelled:    d.gen_previous_cancelled,
      gen_previous_cancelled_detail: d.gen_previous_cancelled_detail || null,
      life_height_cm:            toDbNum(d.life_height_cm),
      life_weight_kg:            toDbNum(d.life_weight_kg),
      life_blood_pressure:       d.life_blood_pressure || null,
      life_cholesterol:          d.life_cholesterol || null,
      life_occupation_title:     d.life_occupation_title || null,
      life_occupation_duties:    d.life_occupation_duties || null,
      life_smoker:               d.life_smoker,
      life_smoker_type:          d.life_smoker_type || null,
      life_smoker_count_daily:   toDbNum(d.life_smoker_count_daily),
      life_quit_date:            d.life_quit_date || null,
      life_alcohol:              d.life_alcohol,
      life_alcohol_units_pw:     toDbNum(d.life_alcohol_units_pw),
      life_recreational_drugs:   d.life_recreational_drugs,
      life_recreational_drugs_detail: d.life_recreational_drugs_detail || null,
      life_hazardous_hobby:      d.life_hazardous_hobby,
      life_hobby_detail:         d.life_hobby_detail || null,
      life_aviation:             d.life_aviation,
      life_aviation_detail:      d.life_aviation_detail || null,
      life_hazardous_occupation: d.life_hazardous_occupation,
      life_occupation_detail:    d.life_occupation_detail || null,
      life_license_action:       d.life_license_action,
      life_license_detail:       d.life_license_detail || null,
      life_hiv_tested:           d.life_hiv_tested,
      life_hiv_positive:         d.life_hiv_positive,
      life_hiv_treatment:        d.life_hiv_treatment || null,
      life_hiv_diagnosis_date:   d.life_hiv_diagnosis_date || null,
      life_hiv_cd4_count:        d.life_hiv_cd4_count || null,
      life_hiv_viral_load:       d.life_hiv_viral_load || null,
      life_hiv_on_art:           d.life_hiv_on_art,
      life_hiv_adherence_good:   d.life_hiv_adherence_good,
      life_hiv_aids_defining_illness: d.life_hiv_aids_defining_illness,
      life_chronic:              d.life_chronic,
      life_chronic_detail:       d.life_chronic_detail || null,
      life_diabetic:             d.life_diabetic,
      life_diabetes_type:        d.life_diabetes_type || null,
      life_diabetes_diagnosis_date: d.life_diabetes_diagnosis_date || null,
      life_diabetes_hba1c:       d.life_diabetes_hba1c || null,
      life_diabetes_treatment:   d.life_diabetes_treatment || null,
      life_diabetes_complications: d.life_diabetes_complications,
      life_diabetes_complications_detail: d.life_diabetes_complications_detail || null,
      life_cardiac_event:        d.life_cardiac_event,
      life_cardiac_event_type:   d.life_cardiac_event_type || null,
      life_cardiac_event_date:   d.life_cardiac_event_date || null,
      life_cardiac_treatment:    d.life_cardiac_treatment || null,
      life_cardiac_ongoing_symptoms: d.life_cardiac_ongoing_symptoms,
      life_mental_health:        d.life_mental_health,
      life_mental_health_detail: d.life_mental_health_detail || null,
      life_mental_health_treatment: d.life_mental_health_treatment,
      life_pregnant:             d.life_pregnant,
      life_medications:          d.life_medications,
      life_medications_detail:   d.life_medications_detail || null,
      life_hospitalized_5yrs:    d.life_hospitalized_5yrs,
      life_hospital_detail:      d.life_hospital_detail || null,
      life_surgery_5yrs:         d.life_surgery_5yrs,
      life_surgery_detail:       d.life_surgery_detail || null,
      life_family_cardiac:       d.life_family_cardiac,
      life_family_cancer:        d.life_family_cancer,
      life_family_diabetes:      d.life_family_diabetes,
      life_family_detail:        d.life_family_detail || null,
      life_travel_high_risk:     d.life_travel_high_risk,
      life_travel_countries:       d.life_travel_countries || null,
      life_non_rsa_citizen:        d.life_non_rsa_citizen,
      fica_passport_certified:     d.fica_passport_certified,
      fica_proof_of_address:       d.fica_proof_of_address,
      fica_permit_copy:            d.fica_permit_copy,
      fica_permit_valid:           d.fica_permit_valid,
      fica_sa_tax_resident:        d.fica_sa_tax_resident,
      fica_source_funds_confirmed: d.fica_source_funds_confirmed,
      fica_notes:                  d.fica_notes || null,
      sti_vehicle_make:            d.sti_vehicle_make || null,
      sti_vehicle_model:         d.sti_vehicle_model || null,
      sti_vehicle_year:          toDbNum(d.sti_vehicle_year),
      sti_vehicle_reg:           d.sti_vehicle_reg || null,
      sti_vehicle_value:         toDbNum(d.sti_vehicle_value),
      sti_vehicle_finance_house: d.sti_vehicle_finance_house || null,
      sti_vehicle_tracking:      d.sti_vehicle_tracking,
      sti_vehicle_tracker:       d.sti_vehicle_tracker || null,
      sti_vehicle_overnight:     d.sti_vehicle_overnight || null,
      sti_vehicle_claims_3yrs:   d.sti_vehicle_claims_3yrs,
      sti_vehicle_claims_detail: d.sti_vehicle_claims_detail || null,
      sti_additional_vehicles:   d.sti_additional_vehicles || null,
      sti_vehicle_usage:         d.sti_vehicle_usage || null,
      sti_vehicle_license_years: toDbNum(d.sti_vehicle_license_years),
      sti_property_address:      d.sti_property_address || null,
      sti_property_type:         d.sti_property_type || null,
      sti_walls:                 d.sti_walls || null,
      sti_roof:                  d.sti_roof || null,
      sti_alarm:                 d.sti_alarm,
      sti_armed_response:        d.sti_armed_response,
      sti_security_gates:        d.sti_security_gates,
      sti_burglar_bars:          d.sti_burglar_bars,
      sti_replacement_value:     toDbNum(d.sti_replacement_value),
      sti_contents_value:        toDbNum(d.sti_contents_value),
      sti_all_risk_items:        d.sti_all_risk_items.filter(i => i.description).length > 0
                                   ? d.sti_all_risk_items.filter(i => i.description) : null,
      sti_claims_3yrs:           d.sti_claims_3yrs,
      sti_claims_detail:         d.sti_claims_detail || null,
      sti_prev_declined:         d.sti_prev_declined,
      sti_prev_declined_detail:  d.sti_prev_declined_detail || null,
      med_prev_scheme:           d.med_prev_scheme || null,
      med_prev_scheme_end_date:  d.med_prev_scheme_end_date || null,
      med_late_joiner:           d.med_late_joiner,
      med_pre_existing:          d.med_pre_existing,
      med_pre_existing_detail:   d.med_pre_existing_detail || null,
      med_chronic_register:      d.med_chronic_register,
      med_chronic_conditions:    d.med_chronic_conditions || null,
      med_current_treatment:     d.med_current_treatment,
      med_treatment_detail:      d.med_treatment_detail || null,
      med_prev_claim_3yrs:       d.med_prev_claim_3yrs,
      med_claim_detail:          d.med_claim_detail || null,
      inv_tax_number:            d.inv_tax_number || null,
      inv_fatca_us_person:       d.inv_fatca_us_person,
      inv_crs_other_residency:   d.inv_crs_other_residency,
      inv_crs_countries:         d.inv_crs_countries || null,
      inv_source_of_funds:       d.inv_source_of_funds || null,
      inv_source_of_funds_detail: d.inv_source_of_funds_detail || null,
      inv_beneficial_owner:      d.inv_beneficial_owner,
      inv_beneficial_detail:     d.inv_beneficial_detail || null,
      inv_pep:                   d.inv_pep,
      inv_pep_detail:            d.inv_pep_detail || null,
      inv_fund_preference:       d.inv_fund_preference || null,
      inv_platform:              d.inv_platform || null,
      inv_lump_sum:              toDbNum(d.inv_lump_sum),
      inv_monthly_contribution:  toDbNum(d.inv_monthly_contribution),
      inv_debit_order_date:      toDbNum(d.inv_debit_order_date),
      adviser_notes:             d.adviser_notes || null,
    };

    let err;
    if (d.id) {
      ({ error: err } = await supabase.from('underwriting_disclosures').update(payload).eq('id', d.id));
    } else {
      const { data, error: insErr } = await supabase.from('underwriting_disclosures').insert(payload).select('id').single();
      err = insErr;
      if (data) setD(prev => ({ ...prev, id: (data as { id: string }).id }));
    }

    if (err) setError(err.message);
    else setSaved(true);
    setSaving(false);
  }

  async function markComplete() {
    if (!allComplete) return;
    if (!d.id) await save();
    setCompleting(true);
    const now = new Date().toISOString();
    const { error: err } = await supabase
      .from('underwriting_disclosures')
      .update({ disclosure_complete: true, disclosure_completed_at: now })
      .eq('id', d.id!);
    if (!err) {
      setD(prev => ({ ...prev, disclosure_complete: true, disclosure_completed_at: now }));
      // Notify client via WhatsApp (fire-and-forget)
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (!session || !saId) return;
        fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/wa-stage-notify`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` },
            body: JSON.stringify({ type: 'disclosure_ready', client_sa_id: saId }),
          },
        ).catch(() => {});
      });
    }
    setCompleting(false);
  }

  // ── Product-aware section visibility ────────────────────────────────────────
  // Underwriting depth is product-tiered in real insurer practice (e.g.
  // Capital Legacy only asks medical questions on its higher tiers; Liberty
  // fast-tracks funeral cover) — show only what's relevant to what's being
  // quoted rather than one fixed form for every case.
  const showFullLife     = FULL_MEDICAL_PRODUCTS.some(p => d.products_quoted.includes(p));
  const showSTISection   = d.products_quoted.includes('STI');
  const showMedAidSection = d.products_quoted.includes('MEDICAL_AID');
  const showInvSection   = d.products_quoted.includes('INVESTMENT');
  const toggleProduct = (code: ProductCode) => {
    set('products_quoted', d.products_quoted.includes(code)
      ? d.products_quoted.filter(p => p !== code)
      : [...d.products_quoted, code]);
  };

  // ── Completeness check ──────────────────────────────────────────────────────
  // Every relevant question for the selected products must actually be
  // answered before this can be marked complete — not just "some data
  // entered somewhere in the section". Conditional follow-up fields (e.g.
  // diabetes detail) only count as required once their trigger question is
  // answered "Yes". Returns the missing questions, grouped by section, so
  // the adviser sees exactly what's outstanding rather than a button that's
  // just inexplicably disabled.
  type Missing = { section: 'General' | 'Life, Dread Disease & Disability' | 'Short-term Insurance' | 'Medical Aid & Gap Cover' | 'Investments & Retirement' | 'FICA — Foreign National'; label: string };
  const missing: Missing[] = [];
  const need = (section: Missing['section'], label: string, ok: boolean) => { if (!ok) missing.push({ section, label }); };

  // General — always required
  need('General', 'In good health at present', d.gen_good_health !== null);
  if (d.gen_good_health === false) need('General', 'Health deviation detail', d.gen_health_deviation !== '');
  need('General', 'Any prior application declined / postponed / special terms', d.gen_ever_declined !== null);
  if (d.gen_ever_declined === true) need('General', 'Decline detail', d.gen_declined_detail !== '');
  need('General', 'Other pending applications', d.gen_pending_applications !== null);
  if (d.gen_pending_applications === true) need('General', 'Pending application detail', d.gen_pending_detail !== '');
  need('General', 'Existing life / disability / dread disease / funeral cover', d.gen_existing_cover !== null);
  if (d.gen_existing_cover === true) need('General', 'Existing cover detail', d.gen_existing_cover_detail !== '');
  need('General', 'Previous insurer cancellation', d.gen_previous_cancelled !== null);
  if (d.gen_previous_cancelled === true) need('General', 'Cancellation detail', d.gen_previous_cancelled_detail !== '');

  if (showFullLife) {
    const S = 'Life, Dread Disease & Disability' as const;
    need(S, 'Height', d.life_height_cm !== '');
    need(S, 'Weight', d.life_weight_kg !== '');
    need(S, 'Occupation / job title', d.life_occupation_title !== '');
    need(S, 'Smoker / tobacco / vaping', d.life_smoker !== null);
    if (d.life_smoker === true) need(S, 'Smoker type & daily count', d.life_smoker_type !== '' && d.life_smoker_count_daily !== '');
    need(S, 'Alcohol consumption', d.life_alcohol !== null);
    if (d.life_alcohol === true) need(S, 'Alcohol units per week', d.life_alcohol_units_pw !== '');
    need(S, 'Recreational / non-prescribed drug use', d.life_recreational_drugs !== null);
    if (d.life_recreational_drugs === true) need(S, 'Substance detail', d.life_recreational_drugs_detail !== '');
    need(S, 'Hazardous hobbies', d.life_hazardous_hobby !== null);
    if (d.life_hazardous_hobby === true) need(S, 'Hobby detail', d.life_hobby_detail !== '');
    need(S, 'Aviation (pilot or private)', d.life_aviation !== null);
    if (d.life_aviation === true) need(S, 'Aviation detail', d.life_aviation_detail !== '');
    need(S, 'Hazardous occupation', d.life_hazardous_occupation !== null);
    if (d.life_hazardous_occupation === true) need(S, 'Occupation hazard detail', d.life_occupation_detail !== '');
    need(S, 'Licence suspension / reckless or drunk driving conviction', d.life_license_action !== null);
    if (d.life_license_action === true) need(S, 'Licence action detail', d.life_license_detail !== '');
    need(S, 'HIV tested', d.life_hiv_tested !== null);
    if (d.life_hiv_tested === true) {
      need(S, 'HIV status', d.life_hiv_positive !== null);
      if (d.life_hiv_positive === true) {
        need(S, 'HIV diagnosis date', d.life_hiv_diagnosis_date !== '');
        need(S, 'On antiretroviral therapy', d.life_hiv_on_art !== null);
        need(S, 'AIDS-defining illness history', d.life_hiv_aids_defining_illness !== null);
      }
    }
    need(S, 'Diabetic', d.life_diabetic !== null);
    if (d.life_diabetic === true) {
      need(S, 'Diabetes type', d.life_diabetes_type !== '');
      need(S, 'Diabetes diagnosis date', d.life_diabetes_diagnosis_date !== '');
      need(S, 'Diabetes complications', d.life_diabetes_complications !== null);
    }
    need(S, 'Own cardiac history', d.life_cardiac_event !== null);
    if (d.life_cardiac_event === true) {
      need(S, 'Cardiac event type & date', d.life_cardiac_event_type !== '' && d.life_cardiac_event_date !== '');
      need(S, 'Ongoing cardiac symptoms', d.life_cardiac_ongoing_symptoms !== null);
    }
    need(S, 'Other diagnosed chronic conditions', d.life_chronic !== null);
    if (d.life_chronic === true) need(S, 'Chronic condition detail', d.life_chronic_detail !== '');
    need(S, 'Mental health diagnosis / treatment', d.life_mental_health !== null);
    if (d.life_mental_health === true) need(S, 'Mental health detail', d.life_mental_health_detail !== '');
    need(S, 'On chronic medication', d.life_medications !== null);
    if (d.life_medications === true) need(S, 'Medication detail', d.life_medications_detail !== '');
    need(S, 'Hospitalised in last 5 years', d.life_hospitalized_5yrs !== null);
    if (d.life_hospitalized_5yrs === true) need(S, 'Hospitalisation detail', d.life_hospital_detail !== '');
    need(S, 'Surgery in last 5 years', d.life_surgery_5yrs !== null);
    if (d.life_surgery_5yrs === true) need(S, 'Surgery detail', d.life_surgery_detail !== '');
    need(S, 'Family history — cardiac', d.life_family_cardiac !== null);
    need(S, 'Family history — cancer', d.life_family_cancer !== null);
    need(S, 'Family history — diabetes', d.life_family_diabetes !== null);
    if (d.life_family_cardiac || d.life_family_cancer || d.life_family_diabetes) need(S, 'Family history detail', d.life_family_detail !== '');
    need(S, 'Currently pregnant', d.life_pregnant !== null);
    need(S, 'Travel to high-risk countries', d.life_travel_high_risk !== null);
    if (d.life_travel_high_risk === true) need(S, 'Travel countries', d.life_travel_countries !== '');
    need(S, 'Non-RSA citizen / resident', d.life_non_rsa_citizen !== null);
  }

  if (showSTISection) {
    const S = 'Short-term Insurance' as const;
    need(S, 'At least a vehicle or property captured', d.sti_vehicle_make !== '' || d.sti_property_address !== '');
    if (d.sti_vehicle_make !== '') {
      need(S, 'Motor claims in last 3 years', d.sti_vehicle_claims_3yrs !== null);
      if (d.sti_vehicle_claims_3yrs === true) need(S, 'Motor claims detail', d.sti_vehicle_claims_detail !== '');
    }
    if (d.sti_property_address !== '') {
      need(S, 'Property / contents claims in last 3 years', d.sti_claims_3yrs !== null);
      if (d.sti_claims_3yrs === true) need(S, 'Property claims detail', d.sti_claims_detail !== '');
    }
    need(S, 'Prior STI application declined', d.sti_prev_declined !== null);
    if (d.sti_prev_declined === true) need(S, 'STI decline detail', d.sti_prev_declined_detail !== '');
  }

  if (showMedAidSection) {
    const S = 'Medical Aid & Gap Cover' as const;
    need(S, 'Pre-existing conditions (last 12 months)', d.med_pre_existing !== null);
    if (d.med_pre_existing === true) need(S, 'Pre-existing condition detail', d.med_pre_existing_detail !== '');
    need(S, 'On Chronic Disease Register (CDR)', d.med_chronic_register !== null);
    if (d.med_chronic_register === true) need(S, 'CDR condition detail', d.med_chronic_conditions !== '');
    need(S, 'Currently receiving medical treatment', d.med_current_treatment !== null);
    if (d.med_current_treatment === true) need(S, 'Treatment detail', d.med_treatment_detail !== '');
    need(S, 'Medical claims in last 3 years', d.med_prev_claim_3yrs !== null);
    if (d.med_prev_claim_3yrs === true) need(S, 'Claim detail', d.med_claim_detail !== '');
  }

  if (showInvSection) {
    const S = 'Investments & Retirement' as const;
    need(S, 'SARS tax number', d.inv_tax_number !== '');
    need(S, 'US person / citizen (FATCA)', d.inv_fatca_us_person !== null);
    need(S, 'Tax resident in another country (CRS)', d.inv_crs_other_residency !== null);
    if (d.inv_crs_other_residency === true) need(S, 'CRS countries', d.inv_crs_countries !== '');
    need(S, 'Source of investment funds', d.inv_source_of_funds !== '');
    need(S, 'Beneficial owner of funds', d.inv_beneficial_owner !== null);
    if (d.inv_beneficial_owner === false) need(S, 'Beneficial owner detail', d.inv_beneficial_detail !== '');
    need(S, 'Politically Exposed Person (PEP)', d.inv_pep !== null);
    if (d.inv_pep === true) need(S, 'PEP detail', d.inv_pep_detail !== '');
  }

  if (d.life_non_rsa_citizen === true) {
    const S = 'FICA — Foreign National' as const;
    need(S, 'Certified passport / refugee document', d.fica_passport_certified === true);
    need(S, 'Proof of SA residential address', d.fica_proof_of_address === true);
    need(S, 'Source of funds verbally confirmed', d.fica_source_funds_confirmed === true);
  }

  const missingBySection = missing.reduce<Record<string, string[]>>((acc, m) => {
    (acc[m.section] ??= []).push(m.label);
    return acc;
  }, {});

  const genComplete   = !missingBySection['General'];
  const lifeComplete  = !missingBySection['Life, Dread Disease & Disability'];
  const stiComplete   = !missingBySection['Short-term Insurance'];
  const medComplete   = !missingBySection['Medical Aid & Gap Cover'];
  const invComplete   = !missingBySection['Investments & Retirement'];
  const allComplete   = missing.length === 0;

  const visibleSections = [
    { done: genComplete, visible: true },
    { done: lifeComplete, visible: showFullLife },
    { done: stiComplete, visible: showSTISection },
    { done: medComplete, visible: showMedAidSection },
    { done: invComplete, visible: showInvSection },
  ].filter(s => s.visible);

  if (loading) return (
    <div className="px-4 pt-6 max-w-2xl mx-auto space-y-3">
      {[1,2,3].map(i => <div key={i} className="h-24 card animate-pulse" />)}
    </div>
  );

  return (
    <div className="px-4 pt-4 pb-10 max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <button onClick={() => navigate(`/clients/${saId}`)} className="text-[#4A6B5E] hover:text-white text-sm">←</button>
        <div className="flex-1">
          <h1 className="text-white font-bold text-base">Pre-Quote Disclosures</h1>
          <p className="text-[#4A6B5E] text-xs">{clientName} · Capture before requesting quotes</p>
        </div>
        {d.disclosure_complete && (
          <span className="text-[10px] font-bold px-3 py-1 rounded-full"
            style={{ background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.25)' }}>
            ✓ Disclosure Complete
          </span>
        )}
      </div>

      {/* Compliance notice */}
      <div className="mb-4 px-3 py-2 rounded-xl text-[10px] leading-relaxed"
        style={{ background: 'rgba(245,158,11,0.08)', color: '#FCD34D', border: '1px solid rgba(245,158,11,0.2)' }}>
        <strong>FAIS / Long-term Insurance Act:</strong> All disclosures must be captured accurately as stated by the client. Non-disclosure or misrepresentation may result in claims repudiation. Adviser is responsible for explaining the duty of disclosure before proceeding.
      </div>

      {/* ── Product picker — drives which sections below are shown ── */}
      <div className="card mb-4 p-4">
        <div className="label mb-1">What's being quoted?</div>
        <p className="text-[10px] mb-3" style={{ color: '#4A6B5E' }}>
          Select every product this client is being quoted for — the sections below adjust to match, so nothing irrelevant gets asked.
        </p>
        <div className="flex flex-wrap gap-2">
          {PRODUCTS.map(p => {
            const active = d.products_quoted.includes(p.value);
            return (
              <button
                key={p.value}
                type="button"
                onClick={() => toggleProduct(p.value)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold transition-all"
                style={{
                  background: active ? 'rgba(52,211,153,0.15)' : 'rgba(255,255,255,0.04)',
                  color: active ? '#34D399' : '#4A6B5E',
                  border: `1px solid ${active ? 'rgba(52,211,153,0.3)' : 'rgba(255,255,255,0.08)'}`,
                }}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {d.products_quoted.length === 0 && (
        <div className="card mb-4 p-4 text-center text-xs" style={{ color: '#4A6B5E' }}>
          Select at least one product above to see the relevant disclosure questions.
        </div>
      )}

      {/* Progress bar */}
      {d.products_quoted.length > 0 && (() => {
        const done = visibleSections.filter(s => s.done).length;
        const total = visibleSections.length;
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        return (
          <div className="mb-5">
            <div className="flex justify-between text-[10px] mb-1" style={{ color: '#4A6B5E' }}>
              <span>{done}/{total} sections captured</span>
              <span>{pct}%</span>
            </div>
            <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
              <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: pct === 100 ? '#059669' : '#D97706' }} />
            </div>
          </div>
        );
      })()}

      {d.products_quoted.length > 0 && <>
      {/* ── SECTION 1: General ── */}
      <div className="card mb-3 overflow-hidden">
        <SectionHeader title="General Disclosures" icon="📋" open={open.general} onToggle={() => toggleSection('general')} complete={genComplete} />
        {open.general && (
          <div className="px-4 pb-4 space-y-4 border-t border-[#1A2E26]">
            <div className="pt-4 text-[11px] text-amber-300 bg-amber-900/20 rounded-lg px-3 py-2 leading-relaxed">
              Read to client: "I need to ask you a few questions before we proceed. Your answers form part of your application and incomplete or incorrect information could affect future claims. Do you understand and agree?"
            </div>

            <Field label="Is the client in good health at present?">
              <YesNo value={d.gen_good_health} onChange={v => set('gen_good_health', v)} />
            </Field>
            {d.gen_good_health === false && (
              <Field label="Describe the health deviation" flag>
                <TextArea value={d.gen_health_deviation} onChange={v => set('gen_health_deviation', v)} />
              </Field>
            )}

            <Field label="Has any life / disability / health / STI application ever been declined, postponed, or accepted on special terms?" flag>
              <YesNo value={d.gen_ever_declined} onChange={v => set('gen_ever_declined', v)} />
            </Field>
            {d.gen_ever_declined === true && (
              <Field label="Provide full detail (insurer, year, reason, outcome)" flag>
                <TextArea value={d.gen_declined_detail} onChange={v => set('gen_declined_detail', v)} />
              </Field>
            )}

            <Field label="Are there any other insurance applications currently pending?">
              <YesNo value={d.gen_pending_applications} onChange={v => set('gen_pending_applications', v)} />
            </Field>
            {d.gen_pending_applications === true && (
              <Field label="Detail pending applications">
                <TextArea value={d.gen_pending_detail} onChange={v => set('gen_pending_detail', v)} />
              </Field>
            )}

            <Field label="Does the client already hold any life / disability / dread disease / funeral cover?" flag>
              <YesNo value={d.gen_existing_cover} onChange={v => set('gen_existing_cover', v)} />
            </Field>
            {d.gen_existing_cover === true && (
              <Field label="Insurer(s), product(s), and total sum assured" flag>
                <TextArea value={d.gen_existing_cover_detail} onChange={v => set('gen_existing_cover_detail', v)} placeholder="e.g. Discovery Life — R2.5m life cover; Old Mutual — R500k dread disease" />
              </Field>
            )}

            <Field label="Has any previous insurer ever cancelled or refused to renew a policy for this client?" flag>
              <YesNo value={d.gen_previous_cancelled} onChange={v => set('gen_previous_cancelled', v)} />
            </Field>
            {d.gen_previous_cancelled === true && (
              <Field label="Insurer, product, and reason" flag>
                <TextArea value={d.gen_previous_cancelled_detail} onChange={v => set('gen_previous_cancelled_detail', v)} />
              </Field>
            )}
          </div>
        )}
      </div>

      {/* ── SECTION 2: Life, Dread Disease & Disability ── */}
      {showFullLife && <div className="card mb-3 overflow-hidden">
        <SectionHeader title="Life, Dread Disease & Disability" icon="❤️" open={open.life} onToggle={() => toggleSection('life')} complete={lifeComplete} />
        {open.life && (
          <div className="px-4 pb-4 space-y-4 border-t border-[#1A2E26]">
            <div className="pt-4 grid grid-cols-2 gap-3">
              <Field label="Height (cm)">
                <TextInput value={d.life_height_cm} onChange={v => set('life_height_cm', v)} placeholder="175" type="number" />
              </Field>
              <Field label="Weight (kg)">
                <TextInput value={d.life_weight_kg} onChange={v => set('life_weight_kg', v)} placeholder="80.5" type="number" />
              </Field>
            </div>
            {(() => {
              const h = parseFloat(d.life_height_cm) / 100;
              const w = parseFloat(d.life_weight_kg);
              if (h > 0 && w > 0) {
                const bmi = (w / (h * h)).toFixed(1);
                const cat = parseFloat(bmi) < 18.5 ? 'Underweight' : parseFloat(bmi) < 25 ? 'Normal' : parseFloat(bmi) < 30 ? 'Overweight' : 'Obese';
                const col = parseFloat(bmi) < 25 ? '#34D399' : parseFloat(bmi) < 30 ? '#FCD34D' : '#F87171';
                return <div className="text-[10px] text-center" style={{ color: col }}>BMI: {bmi} — {cat}</div>;
              }
              return null;
            })()}

            <div className="grid grid-cols-2 gap-3">
              <Field label="Blood pressure (if known)">
                <TextInput value={d.life_blood_pressure} onChange={v => set('life_blood_pressure', v)} placeholder="e.g. 120/80" />
              </Field>
              <Field label="Cholesterol (if known)">
                <TextInput value={d.life_cholesterol} onChange={v => set('life_cholesterol', v)} placeholder="e.g. 4.8 mmol/L" />
              </Field>
            </div>

            <div className="border-t border-[#1A2E26] pt-4">
              <div className="text-[10px] text-[#4A6B5E] uppercase tracking-wider mb-3">Occupation</div>
            </div>
            <Field label="Job title">
              <TextInput value={d.life_occupation_title} onChange={v => set('life_occupation_title', v)} placeholder="e.g. Site Foreman" />
            </Field>
            <Field label="Main duties">
              <TextArea value={d.life_occupation_duties} onChange={v => set('life_occupation_duties', v)} placeholder="Describe day-to-day tasks — insurers rate occupation class on actual duties, not job titles" />
            </Field>

            <Field label="Does the client smoke or use tobacco / vaping products?">
              <YesNo value={d.life_smoker} onChange={v => set('life_smoker', v)} />
            </Field>
            {d.life_smoker === true && (
              <div className="space-y-3">
                <Field label="Type">
                  <SelectInput value={d.life_smoker_type} onChange={v => set('life_smoker_type', v)}
                    options={[{value:'cigarettes',label:'Cigarettes'},{value:'vape',label:'Vaping'},{value:'pipe',label:'Pipe'},{value:'other',label:'Other'}]} />
                </Field>
                <Field label="Daily count / frequency">
                  <TextInput value={d.life_smoker_count_daily} onChange={v => set('life_smoker_count_daily', v)} placeholder="20 per day" />
                </Field>
              </div>
            )}
            {d.life_smoker === false && (
              <Field label="If previously smoked, when did they quit?">
                <TextInput value={d.life_quit_date} onChange={v => set('life_quit_date', v)} placeholder="e.g. January 2022" />
              </Field>
            )}

            <Field label="Does the client consume alcohol?">
              <YesNo value={d.life_alcohol} onChange={v => set('life_alcohol', v)} />
            </Field>
            {d.life_alcohol === true && (
              <Field label="Units per week (1 unit = 1 tot / 1 beer / 1 glass wine)">
                <TextInput value={d.life_alcohol_units_pw} onChange={v => set('life_alcohol_units_pw', v)} placeholder="e.g. 10" type="number" />
              </Field>
            )}

            <Field label="Does the client use any recreational or non-prescribed drugs?" flag>
              <YesNo value={d.life_recreational_drugs} onChange={v => set('life_recreational_drugs', v)} />
            </Field>
            {d.life_recreational_drugs === true && (
              <Field label="Substance(s) and frequency" flag>
                <TextArea value={d.life_recreational_drugs_detail} onChange={v => set('life_recreational_drugs_detail', v)} />
              </Field>
            )}

            <Field label="Does the client engage in hazardous hobbies? (extreme sports, motorsport, mountaineering, etc.)">
              <YesNo value={d.life_hazardous_hobby} onChange={v => set('life_hazardous_hobby', v)} />
            </Field>
            {d.life_hazardous_hobby === true && (
              <Field label="Describe hobbies and frequency" flag>
                <TextArea value={d.life_hobby_detail} onChange={v => set('life_hobby_detail', v)} />
              </Field>
            )}

            <Field label="Does the client fly as a pilot or regular private aircraft passenger?">
              <YesNo value={d.life_aviation} onChange={v => set('life_aviation', v)} />
            </Field>
            {d.life_aviation === true && (
              <Field label="Type of flying, licence, hours per year" flag>
                <TextArea value={d.life_aviation_detail} onChange={v => set('life_aviation_detail', v)} />
              </Field>
            )}

            <Field label="Does the client work in a hazardous occupation? (mining, construction, security, explosives, etc.)">
              <YesNo value={d.life_hazardous_occupation} onChange={v => set('life_hazardous_occupation', v)} />
            </Field>
            {d.life_hazardous_occupation === true && (
              <Field label="Occupation and specific hazard" flag>
                <TextArea value={d.life_occupation_detail} onChange={v => set('life_occupation_detail', v)} />
              </Field>
            )}

            <Field label="Has the client ever had a driver's licence suspended, or been convicted of reckless/drunk driving?" flag>
              <YesNo value={d.life_license_action} onChange={v => set('life_license_action', v)} />
            </Field>
            {d.life_license_action === true && (
              <Field label="Date, offence, and outcome" flag>
                <TextArea value={d.life_license_detail} onChange={v => set('life_license_detail', v)} />
              </Field>
            )}

            <div className="border-t border-[#1A2E26] pt-4">
              <div className="text-[10px] text-[#4A6B5E] uppercase tracking-wider mb-3">Medical History</div>
            </div>

            <Field label="Has the client been tested for HIV/AIDS?">
              <YesNo value={d.life_hiv_tested} onChange={v => set('life_hiv_tested', v)} />
            </Field>
            {d.life_hiv_tested === true && (
              <>
                <Field label="HIV status" flag>
                  <SelectInput value={d.life_hiv_positive === true ? 'positive' : d.life_hiv_positive === false ? 'negative' : ''}
                    onChange={v => set('life_hiv_positive', v === 'positive' ? true : v === 'negative' ? false : null)}
                    options={[{value:'negative',label:'Negative'},{value:'positive',label:'Positive'}]} />
                </Field>
                {d.life_hiv_positive === true && (
                  <div className="rounded-xl p-3 space-y-3" style={{ background: 'rgba(239,68,68,0.04)', border: '1px solid rgba(239,68,68,0.15)' }}>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Date of diagnosis" flag>
                        <TextInput value={d.life_hiv_diagnosis_date} onChange={v => set('life_hiv_diagnosis_date', v)} placeholder="e.g. March 2019" />
                      </Field>
                      <Field label="Current CD4 count" flag>
                        <TextInput value={d.life_hiv_cd4_count} onChange={v => set('life_hiv_cd4_count', v)} placeholder="e.g. 650" />
                      </Field>
                    </div>
                    <Field label="Current viral load" flag>
                      <TextInput value={d.life_hiv_viral_load} onChange={v => set('life_hiv_viral_load', v)} placeholder="e.g. Undetectable / <50 copies/mL" />
                    </Field>
                    <Field label="On antiretroviral therapy (ART)?">
                      <YesNo value={d.life_hiv_on_art} onChange={v => set('life_hiv_on_art', v)} />
                    </Field>
                    {d.life_hiv_on_art === true && (
                      <Field label="Adherent to treatment (no missed doses)?">
                        <YesNo value={d.life_hiv_adherence_good} onChange={v => set('life_hiv_adherence_good', v)} />
                      </Field>
                    )}
                    <Field label="Any AIDS-defining illness / opportunistic infection history?" flag>
                      <YesNo value={d.life_hiv_aids_defining_illness} onChange={v => set('life_hiv_aids_defining_illness', v)} />
                    </Field>
                    <Field label="Additional treatment notes">
                      <TextArea value={d.life_hiv_treatment} onChange={v => set('life_hiv_treatment', v)} />
                    </Field>
                  </div>
                )}
              </>
            )}

            <Field label="Does the client have diabetes?" flag>
              <YesNo value={d.life_diabetic} onChange={v => set('life_diabetic', v)} />
            </Field>
            {d.life_diabetic === true && (
              <div className="rounded-xl p-3 space-y-3" style={{ background: 'rgba(239,68,68,0.04)', border: '1px solid rgba(239,68,68,0.15)' }}>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Type" flag>
                    <SelectInput value={d.life_diabetes_type} onChange={v => set('life_diabetes_type', v)}
                      options={[{value:'type_1',label:'Type 1'},{value:'type_2',label:'Type 2'},{value:'gestational',label:'Gestational'},{value:'other',label:'Other'}]} />
                  </Field>
                  <Field label="Date of diagnosis" flag>
                    <TextInput value={d.life_diabetes_diagnosis_date} onChange={v => set('life_diabetes_diagnosis_date', v)} placeholder="e.g. 2016" />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Most recent HbA1c" flag>
                    <TextInput value={d.life_diabetes_hba1c} onChange={v => set('life_diabetes_hba1c', v)} placeholder="e.g. 6.8%" />
                  </Field>
                  <Field label="Treatment">
                    <SelectInput value={d.life_diabetes_treatment} onChange={v => set('life_diabetes_treatment', v)}
                      options={[{value:'diet',label:'Diet-controlled'},{value:'oral',label:'Oral medication'},{value:'insulin',label:'Insulin'},{value:'other',label:'Other'}]} />
                  </Field>
                </div>
                <Field label="Any diabetes-related complications? (nephropathy, retinopathy, neuropathy, cardiovascular)" flag>
                  <YesNo value={d.life_diabetes_complications} onChange={v => set('life_diabetes_complications', v)} />
                </Field>
                {d.life_diabetes_complications === true && (
                  <Field label="Describe complications" flag>
                    <TextArea value={d.life_diabetes_complications_detail} onChange={v => set('life_diabetes_complications_detail', v)} />
                  </Field>
                )}
              </div>
            )}

            <Field label="Has the client ever had a cardiac event or been diagnosed with a heart condition? (own history — not family)" flag>
              <YesNo value={d.life_cardiac_event} onChange={v => set('life_cardiac_event', v)} />
            </Field>
            {d.life_cardiac_event === true && (
              <div className="rounded-xl p-3 space-y-3" style={{ background: 'rgba(239,68,68,0.04)', border: '1px solid rgba(239,68,68,0.15)' }}>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Event / condition type" flag>
                    <SelectInput value={d.life_cardiac_event_type} onChange={v => set('life_cardiac_event_type', v)}
                      options={[{value:'mi',label:'Heart attack (MI)'},{value:'angina',label:'Angina'},{value:'arrhythmia',label:'Arrhythmia'},{value:'hypertension',label:'Hypertension only'},{value:'other',label:'Other'}]} />
                  </Field>
                  <Field label="Date" flag>
                    <TextInput value={d.life_cardiac_event_date} onChange={v => set('life_cardiac_event_date', v)} placeholder="e.g. 2021" />
                  </Field>
                </div>
                <Field label="Treatment">
                  <SelectInput value={d.life_cardiac_treatment} onChange={v => set('life_cardiac_treatment', v)}
                    options={[{value:'medication',label:'Medication only'},{value:'pci_stent',label:'Stent / PCI'},{value:'cabg',label:'Bypass surgery (CABG)'},{value:'other',label:'Other'}]} />
                </Field>
                <Field label="Ongoing symptoms or functional limitation?" flag>
                  <YesNo value={d.life_cardiac_ongoing_symptoms} onChange={v => set('life_cardiac_ongoing_symptoms', v)} />
                </Field>
              </div>
            )}

            <Field label="Does the client have any other diagnosed chronic conditions? (excluding diabetes / cardiac / HIV above — hypertension, cancer, etc.)">
              <YesNo value={d.life_chronic} onChange={v => set('life_chronic', v)} />
            </Field>
            {d.life_chronic === true && (
              <Field label="List all conditions and date of diagnosis" flag>
                <TextArea value={d.life_chronic_detail} onChange={v => set('life_chronic_detail', v)} />
              </Field>
            )}

            <div className="border-t border-[#1A2E26] pt-4">
              <div className="text-[10px] text-[#4A6B5E] uppercase tracking-wider mb-3">Mental Health</div>
            </div>
            <Field label="Has the client ever been diagnosed with, or treated for, depression, anxiety, bipolar disorder, an eating disorder, or any other mental health condition?" flag>
              <YesNo value={d.life_mental_health} onChange={v => set('life_mental_health', v)} />
            </Field>
            {d.life_mental_health === true && (
              <>
                <Field label="Diagnosis, date, and treating professional" flag>
                  <TextArea value={d.life_mental_health_detail} onChange={v => set('life_mental_health_detail', v)} />
                </Field>
                <Field label="Currently under treatment or on medication for this?">
                  <YesNo value={d.life_mental_health_treatment} onChange={v => set('life_mental_health_treatment', v)} />
                </Field>
              </>
            )}

            <Field label="Is the client currently on any chronic medication?">
              <YesNo value={d.life_medications} onChange={v => set('life_medications', v)} />
            </Field>
            {d.life_medications === true && (
              <Field label="List medications, dosage, and prescribing condition" flag>
                <TextArea value={d.life_medications_detail} onChange={v => set('life_medications_detail', v)} />
              </Field>
            )}

            <Field label="Has the client been hospitalised in the last 5 years?">
              <YesNo value={d.life_hospitalized_5yrs} onChange={v => set('life_hospitalized_5yrs', v)} />
            </Field>
            {d.life_hospitalized_5yrs === true && (
              <Field label="Reason, dates, hospital" flag>
                <TextArea value={d.life_hospital_detail} onChange={v => set('life_hospital_detail', v)} />
              </Field>
            )}

            <Field label="Has the client had any surgery or procedures in the last 5 years?">
              <YesNo value={d.life_surgery_5yrs} onChange={v => set('life_surgery_5yrs', v)} />
            </Field>
            {d.life_surgery_5yrs === true && (
              <Field label="Type of surgery, date, outcome" flag>
                <TextArea value={d.life_surgery_detail} onChange={v => set('life_surgery_detail', v)} />
              </Field>
            )}

            <div className="border-t border-[#1A2E26] pt-4">
              <div className="text-[10px] text-[#4A6B5E] uppercase tracking-wider mb-3">Family History (parents / siblings)</div>
            </div>

            <div className="space-y-2">
              <Toggle label="Heart attack or stroke before age 60" checked={d.life_family_cardiac} onChange={v => set('life_family_cardiac', v)} />
              <Toggle label="Cancer before age 60" checked={d.life_family_cancer} onChange={v => set('life_family_cancer', v)} />
              <Toggle label="Type 2 diabetes" checked={d.life_family_diabetes} onChange={v => set('life_family_diabetes', v)} />
            </div>
            {(d.life_family_cardiac || d.life_family_cancer || d.life_family_diabetes) && (
              <Field label="Relationship and detail" flag>
                <TextArea value={d.life_family_detail} onChange={v => set('life_family_detail', v)} placeholder="e.g. Father — heart attack at 54" />
              </Field>
            )}

            <Field label="If applicable — is the client currently pregnant?">
              <YesNo value={d.life_pregnant} onChange={v => set('life_pregnant', v)} />
            </Field>

            <Field label="Does the client travel to high-risk countries? (conflict zones, malaria areas, etc.)">
              <YesNo value={d.life_travel_high_risk} onChange={v => set('life_travel_high_risk', v)} />
            </Field>
            {d.life_travel_high_risk === true && (
              <Field label="Countries and frequency">
                <TextArea value={d.life_travel_countries} onChange={v => set('life_travel_countries', v)} />
              </Field>
            )}

            <Field label="Is the client a non-RSA citizen or permanent resident?">
              <YesNo value={d.life_non_rsa_citizen} onChange={v => set('life_non_rsa_citizen', v)} />
            </Field>
          </div>
        )}
      </div>}

      {/* ── SECTION 3: Short-term Insurance ── */}
      {showSTISection && <div className="card mb-3 overflow-hidden">
        <SectionHeader title="Short-term Insurance" icon="🏠" open={open.sti} onToggle={() => toggleSection('sti')} complete={stiComplete} />
        {open.sti && (
          <div className="px-4 pb-4 space-y-4 border-t border-[#1A2E26]">
            <div className="pt-4">
              <div className="text-[10px] text-[#4A6B5E] uppercase tracking-wider mb-3">Motor Vehicle (primary)</div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Make">
                <TextInput value={d.sti_vehicle_make} onChange={v => set('sti_vehicle_make', v)} placeholder="Toyota" />
              </Field>
              <Field label="Model">
                <TextInput value={d.sti_vehicle_model} onChange={v => set('sti_vehicle_model', v)} placeholder="Hilux" />
              </Field>
              <Field label="Year">
                <TextInput value={d.sti_vehicle_year} onChange={v => set('sti_vehicle_year', v)} placeholder="2023" type="number" />
              </Field>
              <Field label="Registration">
                <TextInput value={d.sti_vehicle_reg} onChange={v => set('sti_vehicle_reg', v)} placeholder="GP 123-456" />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Market value (R)">
                <TextInput value={d.sti_vehicle_value} onChange={v => set('sti_vehicle_value', v)} placeholder="350000" type="number" />
              </Field>
              <Field label="Finance house (if financed)">
                <TextInput value={d.sti_vehicle_finance_house} onChange={v => set('sti_vehicle_finance_house', v)} placeholder="WesBank" />
              </Field>
            </div>

            <Field label="Tracking device installed?">
              <YesNo value={d.sti_vehicle_tracking} onChange={v => set('sti_vehicle_tracking', v)} />
            </Field>
            {d.sti_vehicle_tracking === true && (
              <Field label="Tracker provider">
                <TextInput value={d.sti_vehicle_tracker} onChange={v => set('sti_vehicle_tracker', v)} placeholder="Tracker / Netstar / MiWay etc." />
              </Field>
            )}

            <Field label="Overnight parking">
              <SelectInput value={d.sti_vehicle_overnight} onChange={v => set('sti_vehicle_overnight', v)}
                options={[
                  {value:'locked_garage',label:'Locked garage'},
                  {value:'carport',label:'Open carport / driveway'},
                  {value:'complex_parking',label:'Complex / secure parking'},
                  {value:'street',label:'Street parking'},
                ]} />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Primary use">
                <SelectInput value={d.sti_vehicle_usage} onChange={v => set('sti_vehicle_usage', v)}
                  options={[{value:'personal',label:'Personal use'},{value:'business',label:'Business use'}]} />
              </Field>
              <Field label="Years licensed">
                <TextInput value={d.sti_vehicle_license_years} onChange={v => set('sti_vehicle_license_years', v)} placeholder="e.g. 12" type="number" />
              </Field>
            </div>

            <Field label="Any motor claims in the last 3 years?" flag>
              <YesNo value={d.sti_vehicle_claims_3yrs} onChange={v => set('sti_vehicle_claims_3yrs', v)} />
            </Field>
            {d.sti_vehicle_claims_3yrs === true && (
              <Field label="Nature, date, amount" flag>
                <TextArea value={d.sti_vehicle_claims_detail} onChange={v => set('sti_vehicle_claims_detail', v)} />
              </Field>
            )}

            <Field label="Additional vehicles (make, model, year, reg)">
              <TextArea value={d.sti_additional_vehicles} onChange={v => set('sti_additional_vehicles', v)} placeholder="e.g. 2021 VW Polo, GP 777-888" />
            </Field>

            <div className="border-t border-[#1A2E26] pt-4">
              <div className="text-[10px] text-[#4A6B5E] uppercase tracking-wider mb-3">Home & Contents</div>
            </div>

            <Field label="Property address">
              <TextArea value={d.sti_property_address} onChange={v => set('sti_property_address', v)} placeholder="Full street address" />
            </Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Property type">
                <SelectInput value={d.sti_property_type} onChange={v => set('sti_property_type', v)}
                  options={[{value:'freehold',label:'Freehold'},{value:'sectional_title',label:'Sectional title'},{value:'complex',label:'Estate/complex'}]} />
              </Field>
              <Field label="Walls">
                <SelectInput value={d.sti_walls} onChange={v => set('sti_walls', v)}
                  options={[{value:'brick',label:'Brick'},{value:'wendy',label:'Wendy'},{value:'other',label:'Other'}]} />
              </Field>
              <Field label="Roof">
                <SelectInput value={d.sti_roof} onChange={v => set('sti_roof', v)}
                  options={[{value:'tiles',label:'Tiles'},{value:'ibr',label:'IBR sheet'},{value:'thatch',label:'Thatch'},{value:'other',label:'Other'}]} />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Security measures">
                <div className="space-y-1.5">
                  <Toggle label="Alarm system" checked={d.sti_alarm} onChange={v => set('sti_alarm', v)} />
                  <Toggle label="Armed response" checked={d.sti_armed_response} onChange={v => set('sti_armed_response', v)} />
                  <Toggle label="Security / trellis gates" checked={d.sti_security_gates} onChange={v => set('sti_security_gates', v)} />
                  <Toggle label="Burglar bars on all windows" checked={d.sti_burglar_bars} onChange={v => set('sti_burglar_bars', v)} />
                </div>
              </Field>
              <div className="space-y-3">
                <Field label="Building replacement value (R)">
                  <TextInput value={d.sti_replacement_value} onChange={v => set('sti_replacement_value', v)} placeholder="1200000" type="number" />
                </Field>
                <Field label="Contents value (R)">
                  <TextInput value={d.sti_contents_value} onChange={v => set('sti_contents_value', v)} placeholder="250000" type="number" />
                </Field>
              </div>
            </div>

            <Field label="All-risk items (jewellery, laptops, cameras, watches)">
              {d.sti_all_risk_items.map((item, i) => (
                <div key={i} className="flex gap-2 mb-2">
                  <input className="input flex-1 text-xs" placeholder="Description" value={item.description}
                    onChange={e => {
                      const items = [...d.sti_all_risk_items];
                      items[i] = { ...items[i], description: e.target.value };
                      set('sti_all_risk_items', items);
                    }} />
                  <input className="input w-28 text-xs" placeholder="Value (R)" value={item.value} type="number"
                    onChange={e => {
                      const items = [...d.sti_all_risk_items];
                      items[i] = { ...items[i], value: e.target.value };
                      set('sti_all_risk_items', items);
                    }} />
                  <button type="button" onClick={() => set('sti_all_risk_items', d.sti_all_risk_items.filter((_, j) => j !== i))}
                    className="text-red-400 text-xs px-2">✕</button>
                </div>
              ))}
              <button type="button" onClick={() => set('sti_all_risk_items', [...d.sti_all_risk_items, { description: '', value: '' }])}
                className="text-xs text-[#4A6B5E] hover:text-white">+ Add item</button>
            </Field>

            <Field label="Any property / contents claims in the last 3 years?" flag>
              <YesNo value={d.sti_claims_3yrs} onChange={v => set('sti_claims_3yrs', v)} />
            </Field>
            {d.sti_claims_3yrs === true && (
              <Field label="Nature, date, amount" flag>
                <TextArea value={d.sti_claims_detail} onChange={v => set('sti_claims_detail', v)} />
              </Field>
            )}

            <Field label="Has any STI application ever been declined or cancelled by an insurer?" flag>
              <YesNo value={d.sti_prev_declined} onChange={v => set('sti_prev_declined', v)} />
            </Field>
            {d.sti_prev_declined === true && (
              <Field label="Insurer, date, reason" flag>
                <TextArea value={d.sti_prev_declined_detail} onChange={v => set('sti_prev_declined_detail', v)} />
              </Field>
            )}
          </div>
        )}
      </div>}

      {/* ── SECTION 4: Medical Aid & Gap Cover ── */}
      {showMedAidSection && <div className="card mb-3 overflow-hidden">
        <SectionHeader title="Medical Aid & Gap Cover" icon="🏥" open={open.medical} onToggle={() => toggleSection('medical')} complete={medComplete} />
        {open.medical && (
          <div className="px-4 pb-4 space-y-4 border-t border-[#1A2E26]">
            <div className="pt-4">
              <Field label="Previous medical aid scheme (within last 3 months — late joiner penalties may apply)">
                <TextInput value={d.med_prev_scheme} onChange={v => set('med_prev_scheme', v)} placeholder="e.g. Discovery Health" />
              </Field>
            </div>
            {d.med_prev_scheme && (
              <>
                <Field label="End date of previous scheme membership">
                  <TextInput value={d.med_prev_scheme_end_date} onChange={v => set('med_prev_scheme_end_date', v)} placeholder="e.g. March 2024" />
                </Field>
                <Field label="Is the client a late joiner (member after age 35 with < 12 months prior cover)?" flag>
                  <YesNo value={d.med_late_joiner} onChange={v => set('med_late_joiner', v)} />
                </Field>
              </>
            )}

            <Field label="Does the client have any pre-existing conditions that required treatment in the last 12 months?" flag>
              <YesNo value={d.med_pre_existing} onChange={v => set('med_pre_existing', v)} />
            </Field>
            {d.med_pre_existing === true && (
              <Field label="List all conditions, dates, and treatment received" flag>
                <TextArea value={d.med_pre_existing_detail} onChange={v => set('med_pre_existing_detail', v)} />
              </Field>
            )}

            <Field label="Is the client on the Chronic Disease Register (CDR)?">
              <YesNo value={d.med_chronic_register} onChange={v => set('med_chronic_register', v)} />
            </Field>
            {d.med_chronic_register === true && (
              <Field label="CDR conditions" flag>
                <TextArea value={d.med_chronic_conditions} onChange={v => set('med_chronic_conditions', v)} placeholder="e.g. Hypertension, Diabetes Type 2" />
              </Field>
            )}

            <Field label="Is the client currently receiving any ongoing medical treatment?">
              <YesNo value={d.med_current_treatment} onChange={v => set('med_current_treatment', v)} />
            </Field>
            {d.med_current_treatment === true && (
              <Field label="Describe treatment, specialist, medication">
                <TextArea value={d.med_treatment_detail} onChange={v => set('med_treatment_detail', v)} />
              </Field>
            )}

            <Field label="Has the client submitted any significant medical claims in the last 3 years?">
              <YesNo value={d.med_prev_claim_3yrs} onChange={v => set('med_prev_claim_3yrs', v)} />
            </Field>
            {d.med_prev_claim_3yrs === true && (
              <Field label="Nature and approximate value of claims">
                <TextArea value={d.med_claim_detail} onChange={v => set('med_claim_detail', v)} />
              </Field>
            )}
          </div>
        )}
      </div>}

      {/* ── SECTION 5: Investments & Retirement ── */}
      {showInvSection && <div className="card mb-3 overflow-hidden">
        <SectionHeader title="Investments & Retirement" icon="📈" open={open.investment} onToggle={() => toggleSection('investment')} complete={invComplete} />
        {open.investment && (
          <div className="px-4 pb-4 space-y-4 border-t border-[#1A2E26]">
            <div className="pt-4">
              <Field label="SARS tax number">
                <TextInput value={d.inv_tax_number} onChange={v => set('inv_tax_number', v)} placeholder="e.g. 1234567890" />
              </Field>
            </div>

            <div className="border-t border-[#1A2E26] pt-4">
              <div className="text-[10px] text-[#4A6B5E] uppercase tracking-wider mb-3">FATCA / CRS Declarations</div>
              <div className="text-[10px] text-amber-300 mb-3 leading-relaxed">
                FATCA: Foreign Account Tax Compliance Act (US). CRS: Common Reporting Standard (OECD). Required for all investment products.
              </div>
            </div>

            <Field label="Is the client a US citizen, US person, or US green card holder? (FATCA)" flag>
              <YesNo value={d.inv_fatca_us_person} onChange={v => set('inv_fatca_us_person', v)} />
            </Field>

            <Field label="Is the client tax resident in any country other than South Africa? (CRS)">
              <YesNo value={d.inv_crs_other_residency} onChange={v => set('inv_crs_other_residency', v)} />
            </Field>
            {d.inv_crs_other_residency === true && (
              <Field label="Country/countries and tax ID numbers" flag>
                <TextArea value={d.inv_crs_countries} onChange={v => set('inv_crs_countries', v)} />
              </Field>
            )}

            <Field label="Source of investment funds" flag>
              <SelectInput value={d.inv_source_of_funds} onChange={v => set('inv_source_of_funds', v)}
                options={[
                  {value:'employment',label:'Employment income'},
                  {value:'business',label:'Business income'},
                  {value:'inheritance',label:'Inheritance / estate'},
                  {value:'sale_asset',label:'Sale of asset (property / shares)'},
                  {value:'gift',label:'Gift'},
                  {value:'retrenchment',label:'Retrenchment / retirement payout'},
                  {value:'other',label:'Other'},
                ]} />
            </Field>
            {(d.inv_source_of_funds === 'other' || d.inv_source_of_funds === 'gift') && (
              <Field label="Describe source of funds" flag>
                <TextArea value={d.inv_source_of_funds_detail} onChange={v => set('inv_source_of_funds_detail', v)} />
              </Field>
            )}

            <Field label="Is the client the beneficial owner of these funds? (POCA / FICA)" flag>
              <YesNo value={d.inv_beneficial_owner} onChange={v => set('inv_beneficial_owner', v)} />
            </Field>
            {d.inv_beneficial_owner === false && (
              <Field label="Who is the beneficial owner? Relationship to client?" flag>
                <TextArea value={d.inv_beneficial_detail} onChange={v => set('inv_beneficial_detail', v)} />
              </Field>
            )}

            <Field label="Is the client a Politically Exposed Person (PEP) or related to one? (FICA)" flag>
              <YesNo value={d.inv_pep} onChange={v => set('inv_pep', v)} />
            </Field>
            {d.inv_pep === true && (
              <Field label="Position held and relationship (if relative)" flag>
                <TextArea value={d.inv_pep_detail} onChange={v => set('inv_pep_detail', v)} />
              </Field>
            )}

            <div className="border-t border-[#1A2E26] pt-4">
              <div className="text-[10px] text-[#4A6B5E] uppercase tracking-wider mb-3">Fund & Contribution Details</div>
            </div>

            <Field label="Fund preference (for RA / unit trust)">
              <TextInput value={d.inv_fund_preference} onChange={v => set('inv_fund_preference', v)} placeholder="e.g. Balanced / CPI+4% / Aggressive Equity" />
            </Field>
            <Field label="LISP platform preference">
              <SelectInput value={d.inv_platform} onChange={v => set('inv_platform', v)}
                options={[
                  {value:'allan_gray',label:'Allan Gray Orbit'},
                  {value:'discovery',label:'Discovery Invest'},
                  {value:'momentum',label:'Momentum Wealth'},
                  {value:'old_mutual',label:'Old Mutual Wealth'},
                  {value:'sanlam',label:'Sanlam iChoice'},
                  {value:'liberty',label:'Liberty STANLIB'},
                  {value:'coronation',label:'Coronation'},
                  {value:'ninety_one',label:'Ninety One'},
                  {value:'other',label:'Other / No preference'},
                ]} />
            </Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Lump sum (R)">
                <TextInput value={d.inv_lump_sum} onChange={v => set('inv_lump_sum', v)} placeholder="0" type="number" />
              </Field>
              <Field label="Monthly contrib. (R)">
                <TextInput value={d.inv_monthly_contribution} onChange={v => set('inv_monthly_contribution', v)} placeholder="0" type="number" />
              </Field>
              <Field label="Debit order date">
                <SelectInput value={d.inv_debit_order_date} onChange={v => set('inv_debit_order_date', v)}
                  placeholder="Day"
                  options={[1,5,7,15,20,25,28].map(n => ({value:String(n),label:`${n}${n===1?'st':n===2?'nd':n===3?'rd':'th'}`}))} />
              </Field>
            </div>
          </div>
        )}
      </div>}

      {/* ── FICA Compliance — foreign nationals only ── */}
      {d.life_non_rsa_citizen === true && (
        <div className="card mb-4 overflow-hidden" style={{ border: '1.5px solid rgba(245,158,11,0.3)' }}>
          <div className="px-4 pt-4 pb-3 flex items-center gap-2"
            style={{ background: 'rgba(245,158,11,0.06)', borderBottom: '1px solid rgba(245,158,11,0.2)' }}>
            <span className="text-base">🌍</span>
            <div>
              <div className="text-[13px] font-bold text-white">FICA Compliance — Foreign National</div>
              <div className="text-[10px] mt-0.5" style={{ color: '#FCD34D' }}>
                FICA Act 38 of 2001 — all items must be confirmed before cover can be placed
              </div>
            </div>
          </div>

          <div className="p-4 space-y-4">
            <Field label="Certified copy of passport / refugee document obtained and verified?">
              <Toggle
                label={d.fica_passport_certified ? 'Confirmed — copy on file' : 'Not yet obtained'}
                checked={d.fica_passport_certified}
                onChange={v => set('fica_passport_certified', v)}
              />
            </Field>

            <Field label="Proof of South African residential address obtained?">
              <Toggle
                label={d.fica_proof_of_address ? 'Confirmed — address verified' : 'Not yet obtained'}
                checked={d.fica_proof_of_address}
                onChange={v => set('fica_proof_of_address', v)}
              />
            </Field>

            <Field label="Permit / visa copy obtained (if applicable)?">
              <Toggle
                label={d.fica_permit_copy ? 'Confirmed — permit on file' : 'Not applicable / not obtained'}
                checked={d.fica_permit_copy}
                onChange={v => set('fica_permit_copy', v)}
              />
            </Field>

            <Field label="Permit is valid for 12+ months from today?" flag={d.fica_permit_valid === false}>
              <Toggle
                label={d.fica_permit_valid === null ? 'Not assessed' : d.fica_permit_valid ? 'Yes — permit valid 12+ months' : '⚠️ No — permit expiry is within 12 months'}
                checked={d.fica_permit_valid}
                onChange={v => set('fica_permit_valid', v)}
              />
            </Field>

            <Field label="Client has declared South African tax residency?">
              <Toggle
                label={d.fica_sa_tax_resident ? 'Yes — SA tax resident' : 'No — not SA tax resident'}
                checked={d.fica_sa_tax_resident}
                onChange={v => set('fica_sa_tax_resident', v)}
              />
            </Field>

            <Field label="Source of funds verbally confirmed and noted?">
              <Toggle
                label={d.fica_source_funds_confirmed ? 'Confirmed — source documented' : 'Not yet confirmed'}
                checked={d.fica_source_funds_confirmed}
                onChange={v => set('fica_source_funds_confirmed', v)}
              />
            </Field>

            <Field label="FICA Notes (permit details, special circumstances, insurer instructions)">
              <TextArea
                value={d.fica_notes}
                onChange={v => set('fica_notes', v)}
                placeholder="E.g. Critical Skills Work Visa — expires 2027-03-15. Client is SA tax resident. Source of funds: employment income. Checked with compliance."
              />
            </Field>

            {/* FICA readiness check */}
            {(() => {
              const required = [d.fica_passport_certified, d.fica_proof_of_address, d.fica_source_funds_confirmed];
              const allDone = required.every(v => v === true);
              return allDone ? (
                <div className="px-3 py-2 rounded-xl text-xs font-semibold"
                  style={{ background: 'rgba(52,211,153,0.08)', color: '#34D399', border: '1px solid rgba(52,211,153,0.2)' }}>
                  ✓ Core FICA requirements confirmed — case can proceed
                </div>
              ) : (
                <div className="px-3 py-2 rounded-xl text-xs"
                  style={{ background: 'rgba(245,158,11,0.08)', color: '#FCD34D', border: '1px solid rgba(245,158,11,0.2)' }}>
                  ⚠️ Confirm passport copy, proof of address, and source of funds before marking complete
                </div>
              );
            })()}
          </div>
        </div>
      )}
      </>}

      {/* ── Adviser Notes ── */}
      <div className="card mb-5 p-4">
        <div className="label mb-2">Adviser Notes</div>
        <TextArea value={d.adviser_notes} onChange={v => set('adviser_notes', v)} placeholder="Any additional observations, instructions to underwriter, or client context…" />
      </div>

      {/* ── Action buttons ── */}
      {error && <p className="text-red-400 text-xs mb-3">{error}</p>}

      <div className="space-y-3">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="w-full py-3 rounded-xl text-sm font-semibold"
          style={{ background: 'rgba(255,255,255,0.06)', color: 'white', border: '1px solid rgba(255,255,255,0.12)' }}
        >
          {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save Progress'}
        </button>

        {!d.disclosure_complete && !allComplete && missing.length > 0 && (
          <div className="rounded-xl p-3" style={{ background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.2)' }}>
            <div className="text-[11px] font-bold mb-2" style={{ color: '#FCD34D' }}>
              {missing.length} question{missing.length !== 1 ? 's' : ''} still need{missing.length === 1 ? 's' : ''} an answer
            </div>
            <div className="space-y-2">
              {Object.entries(missingBySection).map(([section, labels]) => (
                <div key={section}>
                  <div className="text-[10px] font-semibold" style={{ color: '#FCD34D' }}>{section}</div>
                  <ul className="text-[10px] mt-0.5 space-y-0.5" style={{ color: '#FCD34D', opacity: 0.85 }}>
                    {labels.map(l => <li key={l}>· {l}</li>)}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}

        {!d.disclosure_complete && (
          <button
            type="button"
            onClick={markComplete}
            disabled={completing || !allComplete}
            className="w-full py-3 rounded-xl text-sm font-bold"
            style={{
              background: allComplete ? 'linear-gradient(135deg,#059669,#047857)' : 'rgba(255,255,255,0.04)',
              color: allComplete ? 'white' : '#4A6B5E',
              cursor: allComplete ? 'pointer' : 'not-allowed',
            }}
          >
            {completing ? 'Saving & notifying client…' : 'Mark Complete & Notify Client via WhatsApp'}
          </button>
        )}
        {d.disclosure_complete && d.disclosure_completed_at && (
          <div className="text-center text-[11px]" style={{ color: '#34D399' }}>
            ✓ Disclosure completed {new Date(d.disclosure_completed_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' })}
          </div>
        )}
      </div>
    </div>
  );
}
