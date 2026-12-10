// ─── Types ────────────────────────────────────────────────────────────────────

export interface FuneralMember {
  id?: string;
  relationship: string;
  name_label: string;
  age: string;
  existing_cover: number;
  recommended_cover: number;
  adviser_cover: number | null;
  sort_order: number;
}

export interface EducationChild {
  id?: string;
  child_name: string;
  child_age: string;
  years_to_education: string;
  school_type: 'PUBLIC' | 'PRIVATE' | 'UNIVERSITY';
  current_annual_cost: number;
  education_years: number;
  existing_savings: number;
  system_lump_sum: number | null;
  adviser_recommendation: number | null;
  adviser_notes: string;
  sort_order: number;
}

export interface FnaData {
  id?: string;
  client_sa_id: string;
  client_name: string;
  tax_year: string;
  status: string;
  current_step: number;

  // Step 0 — Income & Tax
  gross_monthly_income: number;
  income_type: 'SALARIED' | 'SELF_EMPLOYED' | 'MIXED';
  client_age: number;
  employer_group_life: number;
  employer_group_ip_monthly: number;
  employer_group_disability_monthly: number;
  employer_group_funeral: number;
  medical_aid_members: number;

  // Step 1 — Life Cover
  lc_quote_ref: string;
  lc_existing_cover: number;
  lc_outstanding_bond: number;
  lc_other_debt: number;
  lc_income_need_pct: number;
  lc_real_return_rate: number;
  lc_years_to_retirement: number;
  lc_existing_liquid_assets: number;
  lc_spouse_annual_income: number;
  lc_estate_costs: number;
  lc_education_lump_sum: number;
  lc_system_recommendation: number | null;
  lc_system_motivation: string;
  lc_adviser_recommendation: number | null;
  lc_adviser_motivation: string;

  // Step 2 — Dread Disease
  dd_quote_ref: string;
  dd_existing_cover: number;
  dd_ip_in_place: boolean;
  dd_system_recommendation: number | null;
  dd_system_motivation: string;
  dd_adviser_recommendation: number | null;
  dd_adviser_motivation: string;

  // Step 3 — Capital Disability
  cd_quote_ref: string;
  cd_existing_cover: number;
  cd_outstanding_debt: number;
  cd_adaptation_months: number;
  cd_system_recommendation: number | null;
  cd_system_motivation: string;
  cd_adviser_recommendation: number | null;
  cd_adviser_motivation: string;

  // Step 4 — Temporary IP
  tip_quote_ref: string;
  tip_existing_monthly_benefit: number;
  tip_waiting_period_months: number;
  tip_benefit_period_months: number;
  tip_system_recommendation: number | null;
  tip_system_motivation: string;
  tip_adviser_recommendation: number | null;
  tip_adviser_motivation: string;

  // Step 5 — Permanent IP
  pip_quote_ref: string;
  pip_existing_monthly_benefit: number;
  pip_waiting_period_months: number;
  pip_system_recommendation: number | null;
  pip_system_motivation: string;
  pip_adviser_recommendation: number | null;
  pip_adviser_motivation: string;

  // Step 6 — Funeral (members in separate state)
  funeral_adviser_notes: string;

  // Step 7 — Retirement
  ret_current_savings: number;
  ret_monthly_contribution: number;
  ret_current_age: number;
  ret_retirement_age: number;
  ret_real_return_pct: number;
  ret_drawdown_rate: number;
  ret_replacement_ratio: number;
  ret_system_gap: number | null;
  ret_target_capital: number | null;
  ret_target_income: number | null;
  ret_monthly_income_retirement: number | null;
  ret_fv_savings: number | null;
  ret_fv_contributions: number | null;
  ret_projected_portfolio: number | null;
  ret_additional_monthly_needed: number | null;
  ret_additional_monthly_after_tax: number | null;
  ret_early_retirement_flag: boolean;
  ret_adviser_monthly_rec: number | null;
  ret_system_motivation: string;
  ret_adviser_notes: string;

  // Step 8 — Education (children in separate state)

  // Step 9 — Emergency Fund
  ef_monthly_essential_expenses: number;
  ef_months_target: number;
  ef_existing_liquid_savings: number;
  ef_system_recommendation: number | null;
  ef_system_motivation: string;
  ef_adviser_recommendation: number | null;
  ef_adviser_motivation: string;

  // Will & Estate (step 0)
  will_exists: boolean;
  will_last_updated: string;
  est_property_value: number;
  est_investment_value: number;
  est_business_value: number;
  est_other_assets_value: number;
  est_liabilities: number;
  est_spousal_bequest: number;
  est_gross_estate_value: number;
  est_liquid_assets: number;
  est_life_cover_in_estate: number;
  est_cgt_base_cost: number;
  est_system_liquidity_gap: number | null;
  est_executor_fee: number | null;
  est_estate_duty: number | null;
  est_cgt_tax: number | null;
  est_total_settlement: number | null;
  est_system_motivation: string;
  est_adviser_notes: string;

  // Step 10 — Investments & Risk Profile
  inv_total_current_value: number;
  inv_tfsa_lifetime_used: number;
  inv_holdings: { type: string; description: string; value: number; provider: string }[];
  inv_risk_q1: number;
  inv_risk_q2: number;
  inv_risk_q3: number;
  inv_risk_q4: number;
  inv_risk_q5: number;
  inv_risk_tolerance_score: number | null;
  inv_risk_required: string;
  inv_risk_capacity: string;
  inv_risk_profile: string;
  inv_risk_conflict_flag: boolean;
  inv_risk_conflict_note: string;
  inv_system_motivation: string;
  inv_adviser_recommendation: string;
  inv_adviser_motivation: string;

  // Step 13 — Adviser Sign-Off
  adviser_executive_summary: string;
  adviser_signed_off: boolean;
  gap_analysis_sent_at: string;

  // Step 0 — Client Profile (personal & contact info)
  marital_status: 'NOT_CAPTURED' | 'SINGLE' | 'MARRIED_COP' | 'MARRIED_ANC' | 'MARRIED_ANC_ACCRUAL' | 'DIVORCED' | 'WIDOWED';
  number_of_dependants: number;
  employer_name: string;
  occupation: string;
  client_email: string;
  client_phone: string;
  date_of_birth: string;
  medical_aid_scheme: string;
  medical_aid_plan: string;
  medical_aid_monthly_contribution: number;
  has_pending_client_update: boolean;
  client_info_confirmed_at: string;

  // Step 10 — Short-term Insurance
  sti_vehicles_insured: boolean;
  sti_buildings_insured: boolean;
  sti_contents_insured: boolean;
  sti_portables_insured: boolean;
  sti_total_monthly: number;
  sti_uninsured_flag: boolean;
  sti_underinsured_flag: boolean;
  sti_referral_required: boolean;
  sti_adviser_recommendation: string;

  // Step 11 — Health Cover
  health_has_gap_cover: boolean;
  health_gap_cover_provider: string;
  health_gap_cover_monthly: number;
  health_has_health_insurance: boolean;
  health_insurance_provider: string;
  health_insurance_monthly: number;
  health_total_monthly: number;
  health_gap_flag: boolean;
  health_uninsured_flag: boolean;
  health_adviser_recommendation: string;

  // Step 12 — Business / Key Person Insurance
  bus_is_business_owner: boolean | null;
  bus_type: string;
  bus_ownership_pct: number | null;
  bus_annual_turnover: number | null;
  bus_num_partners: number | null;
  bus_value_estimate: number | null;
  bus_buysell_agreement: boolean | null;
  bus_buysell_cover_needed: number | null;
  bus_keyperson_cover: boolean | null;
  bus_keyperson_amount: number | null;
  bus_overhead_expense: boolean | null;
  bus_existing_cover: string;
  bus_adviser_recommendation: string;
  bus_adviser_motivation: string;

  // Step 13 — Tax Planning
  tax_ra_annual_contribution: number | null;
  tax_estate_value_estimate: number | null;
  tax_cgt_unrealised_gains: number | null;
  tax_planning_adviser_notes: string;

  // Investments step — Offshore / Forex
  inv_offshore_exists: boolean | null;
  inv_offshore_value_zar: number | null;
  inv_offshore_platform: string;
  inv_offshore_countries: string;
  inv_offshore_target_pct: number | null;
  inv_sda_used_ytd: number | null;
  inv_fia_used_ytd: number | null;
  inv_offshore_notes: string;
}

export const DEFAULT_DATA: FnaData = {
  client_sa_id: '', client_name: '', tax_year: '2026/27', status: 'DRAFT', current_step: 0,
  gross_monthly_income: 0, income_type: 'SALARIED', client_age: 35,
  employer_group_life: 0, employer_group_ip_monthly: 0, employer_group_disability_monthly: 0, employer_group_funeral: 0, medical_aid_members: 0,
  lc_quote_ref: '',
  lc_existing_cover: 0, lc_outstanding_bond: 0, lc_other_debt: 0,
  lc_income_need_pct: 75, lc_real_return_rate: 4.5, lc_years_to_retirement: 30,
  lc_existing_liquid_assets: 0, lc_spouse_annual_income: 0, lc_estate_costs: 0, lc_education_lump_sum: 0,
  lc_system_recommendation: null, lc_system_motivation: '', lc_adviser_recommendation: null, lc_adviser_motivation: '',
  dd_quote_ref: '',
  dd_existing_cover: 0, dd_ip_in_place: false,
  dd_system_recommendation: null, dd_system_motivation: '', dd_adviser_recommendation: null, dd_adviser_motivation: '',
  cd_quote_ref: '',
  cd_existing_cover: 0, cd_outstanding_debt: 0, cd_adaptation_months: 24,
  cd_system_recommendation: null, cd_system_motivation: '', cd_adviser_recommendation: null, cd_adviser_motivation: '',
  tip_quote_ref: '',
  tip_existing_monthly_benefit: 0, tip_waiting_period_months: 3, tip_benefit_period_months: 24,
  tip_system_recommendation: null, tip_system_motivation: '', tip_adviser_recommendation: null, tip_adviser_motivation: '',
  pip_quote_ref: '',
  pip_existing_monthly_benefit: 0, pip_waiting_period_months: 3,
  pip_system_recommendation: null, pip_system_motivation: '', pip_adviser_recommendation: null, pip_adviser_motivation: '',
  funeral_adviser_notes: '',
  ret_current_savings: 0, ret_monthly_contribution: 0, ret_current_age: 35, ret_retirement_age: 65,
  ret_real_return_pct: 6, ret_drawdown_rate: 3.5, ret_replacement_ratio: 75,
  ret_system_gap: null, ret_target_capital: null, ret_target_income: null,
  ret_monthly_income_retirement: null, ret_fv_savings: null, ret_fv_contributions: null,
  ret_projected_portfolio: null, ret_additional_monthly_needed: null,
  ret_additional_monthly_after_tax: null, ret_early_retirement_flag: false,
  ret_adviser_monthly_rec: null,
  ret_system_motivation: '', ret_adviser_notes: '',
  ef_monthly_essential_expenses: 0, ef_months_target: 3, ef_existing_liquid_savings: 0,
  ef_system_recommendation: null, ef_system_motivation: '', ef_adviser_recommendation: null, ef_adviser_motivation: '',
  will_exists: false, will_last_updated: '',
  est_property_value: 0, est_investment_value: 0, est_business_value: 0, est_other_assets_value: 0,
  est_liabilities: 0, est_spousal_bequest: 0,
  est_gross_estate_value: 0, est_liquid_assets: 0, est_life_cover_in_estate: 0, est_cgt_base_cost: 0,
  est_system_liquidity_gap: null, est_executor_fee: null, est_estate_duty: null, est_cgt_tax: null, est_total_settlement: null,
  est_system_motivation: '', est_adviser_notes: '',
  inv_total_current_value: 0, inv_tfsa_lifetime_used: 0, inv_holdings: [],
  inv_risk_q1: 0, inv_risk_q2: 0, inv_risk_q3: 0, inv_risk_q4: 0, inv_risk_q5: 0,
  inv_risk_tolerance_score: null, inv_risk_required: '', inv_risk_capacity: '',
  inv_risk_profile: '', inv_risk_conflict_flag: false, inv_risk_conflict_note: '',
  inv_system_motivation: '', inv_adviser_recommendation: '', inv_adviser_motivation: '',
  adviser_executive_summary: '', adviser_signed_off: false, gap_analysis_sent_at: '',
  marital_status: 'NOT_CAPTURED', number_of_dependants: 0,
  employer_name: '', occupation: '', client_email: '', client_phone: '', date_of_birth: '',
  medical_aid_scheme: '', medical_aid_plan: '', medical_aid_monthly_contribution: 0,
  has_pending_client_update: false, client_info_confirmed_at: '',
  sti_vehicles_insured: false, sti_buildings_insured: false, sti_contents_insured: false,
  sti_portables_insured: false, sti_total_monthly: 0,
  sti_uninsured_flag: false, sti_underinsured_flag: false, sti_referral_required: false,
  sti_adviser_recommendation: '',
  health_has_gap_cover: false, health_gap_cover_provider: '', health_gap_cover_monthly: 0,
  health_has_health_insurance: false, health_insurance_provider: '', health_insurance_monthly: 0,
  health_total_monthly: 0, health_gap_flag: false, health_uninsured_flag: false,
  health_adviser_recommendation: '',
  // Business Insurance
  bus_is_business_owner: null, bus_type: '', bus_ownership_pct: null,
  bus_annual_turnover: null, bus_num_partners: null, bus_value_estimate: null,
  bus_buysell_agreement: null, bus_buysell_cover_needed: null,
  bus_keyperson_cover: null, bus_keyperson_amount: null,
  bus_overhead_expense: null, bus_existing_cover: '',
  bus_adviser_recommendation: '', bus_adviser_motivation: '',
  // Tax Planning
  tax_ra_annual_contribution: null, tax_estate_value_estimate: null,
  tax_cgt_unrealised_gains: null, tax_planning_adviser_notes: '',
  // Offshore
  inv_offshore_exists: null, inv_offshore_value_zar: null,
  inv_offshore_platform: '', inv_offshore_countries: '',
  inv_offshore_target_pct: null, inv_sda_used_ytd: null,
  inv_fia_used_ytd: null, inv_offshore_notes: '',
};

export const STEPS = [
  { label: 'Client Profile', icon: '👤' },
  { label: 'Will & Estate', icon: '⚖️' },
  { label: 'Life Cover', icon: '🛡️' },
  { label: 'Dread Disease', icon: '🏥' },
  { label: 'Disability & Perm IP', icon: '♿' },
  { label: 'Income Protection', icon: '⏱' },
  { label: 'Education', icon: '🎓' },
  { label: 'Funeral Cover', icon: '🕊️' },
  { label: 'Investments & Retirement', icon: '📈' },
  { label: 'Savings & Emergency Fund', icon: '💰' },
  { label: 'Short-term Insurance', icon: '🏠' },
  { label: 'Health Cover', icon: '❤️' },
  { label: 'Business Insurance', icon: '🏢' },
  { label: 'Tax Planning', icon: '🧮' },
  { label: 'Tax Factsheet', icon: '📊' },
  { label: 'Review & Sign-Off', icon: '✅' },
];

// Fields tracked in the audit log with human-readable labels
export const AUDIT_FIELDS: Record<string, string> = {
  gross_monthly_income:             'Gross Monthly Income',
  income_type:                      'Income Type',
  client_age:                       'Age',
  employer_group_life:    'Group Life Cover',
  employer_group_ip_monthly:      'Group IP Monthly Benefit',
  employer_group_disability_monthly:      'Group Capital Disability (Lump Sum)',
  employer_group_funeral: 'Group Funeral Benefit',
  medical_aid_members:              'Medical Aid Members',
  marital_status:                   'Marital Status',
  number_of_dependants:             'Number of Dependants',
  employer_name:                    'Employer Name',
  occupation:                       'Occupation / Job Title',
  client_email:                     'Email Address',
  client_phone:                     'Phone Number',
  date_of_birth:                    'Date of Birth',
  medical_aid_scheme:               'Medical Aid Scheme',
  medical_aid_plan:                 'Medical Aid Plan / Option',
  medical_aid_monthly_contribution: 'Medical Aid Monthly Contribution',
};

// ─── Gap Analysis HTML generator ──────────────────────────────────────────────

export type FspBranding = {
  practice_name?: string;
  fsp_number?: string;
  logo_url?: string;
  primary_color?: string;
  accent_color?: string;
  address_line1?: string;
  city?: string;
  postal_code?: string;
  tel?: string;
  email?: string;
  website?: string;
  compliance_officer?: string;
};
