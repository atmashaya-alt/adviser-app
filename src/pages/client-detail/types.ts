import type { RiskCategory, WrapperType } from '../../lib/investmentHelpers';

export type Client = {
  id?: string;
  sa_id_number: string; full_name?: string; phone_number?: string;
  email?: string; adviser_name?: string; insurer?: string; product?: string;
  monthly_premium?: number; status?: string; next_review_date?: string;
  date_of_birth?: string; province?: string; employer?: string; lead_source?: string;
  referral_code?: string; wellness_score?: number; wellness_score_updated_at?: string;
  will_document_url?: string | null;
  // Foreign national fields
  id_type?: string; nationality?: string; country_of_issue?: string;
  permit_type?: string; permit_expiry_date?: string;
};

export type RefEvent = { event_type: string; created_at: string; metadata?: Record<string, string> };

export type FamilyMember = {
  id: string;
  full_name: string;
  relationship: string;
  date_of_birth: string | null;
  is_beneficiary: boolean;
};

export type FnaRecord = {
  id: string;
  status: string;
  current_step: number;
  adviser_signed_off: boolean;
  lc_existing_cover: number;
  employer_group_life: number;
  lc_adviser_recommendation: number | null;
  dd_existing_cover: number;
  dd_adviser_recommendation: number | null;
  ret_system_gap: number | null;
  ret_target_capital: number | null;
  ef_existing_liquid_savings: number;
  ef_monthly_essential_expenses: number;
  ef_months_target: number;
  est_adviser_notes: string;
  lc_adviser_motivation: string;
  dd_adviser_motivation: string;
  cd_adviser_motivation: string;
  tip_adviser_motivation: string;
  pip_adviser_motivation: string;
  inv_adviser_motivation: string;
  ret_adviser_notes: string;
  updated_at: string;
  // STI
  sti_vehicles_insured: boolean;
  sti_buildings_insured: boolean;
  sti_contents_insured: boolean;
  sti_portables_insured: boolean;
  sti_total_monthly: number;
  sti_uninsured_flag: boolean;
  sti_underinsured_flag: boolean;
  sti_referral_required: boolean;
  // Health
  health_has_gap_cover: boolean;
  health_gap_flag: boolean;
  health_uninsured_flag: boolean;
  // Investment suitability inputs
  gross_monthly_income: number;
  inv_tfsa_lifetime_used: number;
  tax_ra_annual_contribution: number | null;
  inv_total_current_value: number;
  inv_offshore_exists: boolean | null;
  inv_offshore_value_zar: number | null;
  gap_analysis_sent_at: string | null;
};

export type CaseStatus = {
  current_stage?: string; policy_number?: string; underwriting_notes?: string;
  intake_pack_sent_at?: string;
  profile_created_at?: string; info_gathering_complete_at?: string;
  fna_started_at?: string; fna_complete_at?: string;
  quotes_requested_at?: string; quotes_received_at?: string;
  recommendation_presented_at?: string; solution_selected_at?: string;
  documents_submitted_at?: string; medicals_requested_at?: string;
  medicals_complete_at?: string; case_submitted_at?: string;
  underwriting_started_at?: string; underwriting_decision_at?: string;
  policy_issued_at?: string; first_premium_at?: string; policy_active_at?: string;
};

export type Tab = 'profile' | 'info' | 'fna' | 'disclosure' | 'quotes' | 'underwriting' | 'investment' | 'intake' | 'family' | 'tasks' | 'meetings' | 'shield' | 'comms';

export interface InvestmentProfile {
  id?: string;
  risk_score?: number;
  risk_category?: RiskCategory;
  targeted_return?: string;
  investment_term_years?: number;
  amount_type?: string;
  investment_amount?: number;
  recurring_frequency?: string;
  source_of_funds?: string;
  source_of_funds_detail?: string;
  investment_purpose?: string;
  investment_purpose_detail?: string;
  estimated_tax_bracket?: number;
}

export interface InvestmentRec {
  id?: string;
  wrapper?: WrapperType;
  wrapper_detail?: string;
  rationale?: string;
  status?: string;
  suggested_wrapper?: WrapperType;
  suggested_rationale?: string;
  created_at?: string;
}

export interface InvChangeLog {
  id: string;
  logged_at: string;
  changed_by: string;
  change_summary: string;
}

export type IntakeProfile = {
  q1_answer: string | null; q2_answer: string | null; q3_answer: string | null;
  complexity_score: number; recommended_tier: string; assigned_tier: string;
  override_triggered: boolean; override_reason: string | null;
  estate_planning_flag: boolean; tax_specialist_flag: boolean; prior_adviser_flag: boolean;
  intake_completed_at: string | null; intake_incomplete: boolean;
  assigned_adviser_name: string | null;
};
