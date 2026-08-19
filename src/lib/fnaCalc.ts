// Thin re-export layer over the canonical shared calculator module.
//
// The actual formulas live in ./shared/calc-core.js — a vendored copy of
// partridg3-shared-calc/calc-core.js (see that repo's README for the sync
// workflow). Do not reimplement calculations here; edit the upstream source
// and re-run sync.ps1.
//
// This file exists to (a) preserve the exact import surface every other file
// in this app already depends on (FNAWizard.tsx, FnaTab.tsx,
// ClientReadinessBrief.tsx, fnaReport.ts, EstateCosts.tsx), and (b) give
// downstream TypeScript files named interfaces to annotate against — the JS
// module's JSDoc types are structurally equivalent but not nominally
// importable the same way.

export {
  SARS_2025_26,
  SARS_2026_27,
  SARS_CURRENT,
  calculateTax,
  calcLifeCover,
  calcDreadDisease,
  calcCapitalDisability,
  calcIncomeProtection,
  calcRetirementGap,
  calcEmergencyFund,
  calcEstateLiquidity,
  calcEstateLiquiditySimple,
  calcEducation,
  FUNERAL_DEFAULTS,
  FUNERAL_RELATIONSHIPS,
  FUNERAL_NEED_RELATIONSHIPS,
  MAIN_LIFE_FUNERAL_CAP,
  fmt,
  fmtPct,
} from './shared/calc-core.js';

export interface TaxBracket {
  from: number;
  to: number | null;
  rate: number;
  base_tax: number;
}

export interface TaxParams {
  tax_year: string;
  effective_date: string;
  brackets: TaxBracket[];
  primary_rebate: number;
  secondary_rebate: number;
  tertiary_rebate: number;
  medical_credit_main: number;
  medical_credit_additional: number;
  ra_deduction_rate: number;
  ra_annual_cap: number;
  tfsa_annual_limit: number;
  tfsa_lifetime_limit: number;
  interest_exemption_under65: number;
  interest_exemption_over65: number;
  cgt_annual_exclusion: number;
  cgt_death_exemption: number;
  cgt_inclusion_rate: number;
  estate_duty_abatement: number;
  estate_duty_rate_standard: number;
  estate_duty_rate_high: number;
  estate_duty_high_threshold: number;
  executor_fee_rate: number;
  executor_fee_vat: number;
  dividend_withholding_tax: number;
  notes?: string;
}

export interface TaxResult {
  grossAnnual: number;
  taxBeforeRebates: number;
  totalRebates: number;
  totalTax: number;
  netAnnual: number;
  netMonthly: number;
  marginalRate: number;
  effectiveRate: number;
  raMaxDeductible: number;
  raTaxSaving: number;
  interestExemption: number;
  effectiveCgtRate: number;
}

export interface LifeCoverInputs {
  netAnnualIncome: number;
  incomeNeedPct: number;
  realReturnRate: number;
  yearsToRetirement: number;
  outstandingBond: number;
  otherDebt: number;
  educationLumpSum: number;
  estateCosts: number;
  existingLiquidAssets: number;
  existingLifeCover: number;
  spouseAnnualIncome: number;
}

export interface CapitalDisabilityInputs {
  outstandingDebt: number;
  grossAnnual: number;
  yearsToRetirement: number;
  realReturnRate: number;
  existingPermanentIPMonthly: number;
  adaptationMonths?: number;
}

export interface RetirementInputs {
  currentSavings: number;
  monthlyContribution: number;
  grossAnnual: number;
  yearsToRetirement: number;
  retirementAge: number;
  realReturnRate: number;
  drawdownRate: number;
  replacementRatio: number;
  marginalTaxRate: number;
}

export interface EstateLiquidityInputs {
  grossInEstateAssets: number;
  grossOutOfEstateAssets: number;
  cgtBaseCost: number;
  liquidAssets: number;
  lifeCoverInEstate: number;
  marginalRate: number;
  tp: TaxParams;
  liabilities: number;
  spousalBequest: number;
  propertyValue: number;
}
