// ─── SARS Published Tax Parameters ───────────────────────────────────────────
// Source: National Treasury Budget 2025 / SARS Tax Tables
// These are the actual published SARS rates. The system uses these as the
// primary source. The Supabase tax_parameters table can store overrides for
// future years but will never override with placeholder data.

// 2025/26 tax year — effective 1 March 2025
// Brackets identical to 2024/25 (frozen in March 2025 budget)
export const SARS_2025_26: TaxParams = {
  tax_year: '2025/26',
  effective_date: '2025-03-01',
  brackets: [
    { from: 0,        to: 237100,   rate: 0.18, base_tax: 0      },
    { from: 237100,   to: 370500,   rate: 0.26, base_tax: 42678  },
    { from: 370500,   to: 512800,   rate: 0.31, base_tax: 77362  },
    { from: 512800,   to: 673000,   rate: 0.36, base_tax: 121475 },
    { from: 673000,   to: 857900,   rate: 0.39, base_tax: 179147 },
    { from: 857900,   to: 1817000,  rate: 0.41, base_tax: 251258 },
    { from: 1817000,  to: null,     rate: 0.45, base_tax: 644489 },
  ],
  primary_rebate:   17235,
  secondary_rebate:  9444,
  tertiary_rebate:   3145,
  medical_credit_main:       364,
  medical_credit_additional: 246,
  ra_deduction_rate: 0.275,
  ra_annual_cap:     350000,
  tfsa_annual_limit:   36000,
  tfsa_lifetime_limit: 500000,
  interest_exemption_under65: 23800,
  interest_exemption_over65:  34500,
  cgt_annual_exclusion: 40000,
  cgt_death_exemption:  300000,
  cgt_inclusion_rate:   0.40,
  estate_duty_abatement:       3500000,
  estate_duty_rate_standard:   0.20,
  estate_duty_rate_high:       0.25,
  estate_duty_high_threshold:  30000000,
  executor_fee_rate: 0.035,
  executor_fee_vat:  0.15,
  dividend_withholding_tax: 0.20,
  notes: 'SARS 2025/26 — National Treasury Budget 2025. Effective 1 March 2025. Brackets frozen (unchanged from 2024/25).',
} as const;

// 2026/27 tax year — effective 1 March 2026
export const SARS_2026_27: TaxParams = {
  ...SARS_2025_26,
  tax_year: '2026/27',
  effective_date: '2026-03-01',
  tfsa_annual_limit: 46000,
  ra_annual_cap:     430000,
  notes: 'SARS 2026/27 — 2026 Budget. Effective 1 March 2026. TFSA limit R46 000; RA cap R430 000. Brackets unchanged from 2025/26.',
};

export const SARS_CURRENT = SARS_2026_27;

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

export function calculateTax(grossAnnual: number, age: number, tp: TaxParams): TaxResult {
  let taxBeforeRebates = 0;
  let marginalRate = 0;

  for (const b of tp.brackets) {
    const upper = b.to ?? Infinity;
    if (grossAnnual > b.from) {
      const inBracket = Math.min(grossAnnual, upper) - b.from;
      taxBeforeRebates = b.base_tax + inBracket * b.rate;
      marginalRate = b.rate;
    }
  }

  let totalRebates = tp.primary_rebate;
  if (age >= 65) totalRebates += tp.secondary_rebate;
  if (age >= 75) totalRebates += tp.tertiary_rebate;

  const totalTax = Math.max(0, taxBeforeRebates - totalRebates);
  const netAnnual = grossAnnual - totalTax;
  const raMaxDeductible = Math.min(grossAnnual * tp.ra_deduction_rate, tp.ra_annual_cap);
  const raTaxSaving = raMaxDeductible * marginalRate;
  const interestExemption = age >= 65 ? tp.interest_exemption_over65 : tp.interest_exemption_under65;
  const effectiveCgtRate = tp.cgt_inclusion_rate * marginalRate;

  return {
    grossAnnual,
    taxBeforeRebates,
    totalRebates,
    totalTax,
    netAnnual,
    netMonthly: netAnnual / 12,
    marginalRate,
    effectiveRate: grossAnnual > 0 ? totalTax / grossAnnual : 0,
    raMaxDeductible,
    raTaxSaving,
    interestExemption,
    effectiveCgtRate,
  };
}

// ─── Life Cover ───────────────────────────────────────────────────────────────
//
// Uses a finite income-replacement annuity (PV of n-year income stream at real
// return r), NOT a perpetuity. This produces a time-limited capital need that
// correctly expires at the surviving family's self-sufficiency horizon.
//
// Formula: PV = AnnualNeed × [(1 − (1+r)^−n) / r]
//
// Perpetuity (capital preservation) would be AnnualNeed / r and overstates the
// need by 32–71% depending on the time horizon. The finite annuity is the
// CFP Board standard for income-replacement capital needs analysis.

export interface LifeCoverInputs {
  netAnnualIncome: number;
  incomeNeedPct: number;       // % of net income the family needs to replace (typically 75%)
  realReturnRate: number;      // real (above-inflation) investment return on capital
  yearsToRetirement: number;   // income replacement horizon (years until youngest dependant is self-sufficient)
  outstandingBond: number;
  otherDebt: number;
  educationLumpSum: number;
  estateCosts: number;         // estate admin costs NOT separately covered in estate liquidity calc
  existingLiquidAssets: number;
  existingLifeCover: number;
  spouseAnnualIncome: number;
}

export function calcLifeCover(p: LifeCoverInputs): {
  incomeReplacementCapital: number;
  spousePV: number;
  total: number;
  motivation: string;
} {
  const annualNeed = p.netAnnualIncome * (p.incomeNeedPct / 100);
  const n = Math.max(1, p.yearsToRetirement);
  const r = p.realReturnRate;

  // Finite annuity: PV of income stream over n years at real return r
  const incomeReplacementCapital = r > 0
    ? annualNeed * ((1 - Math.pow(1 + r, -n)) / r)
    : annualNeed * n;

  // Spouse income: reduce need by PV of spouse's income over the same horizon
  const spousePV = p.spouseAnnualIncome > 0 && r > 0
    ? p.spouseAnnualIncome * ((1 - Math.pow(1 + r, -n)) / r)
    : p.spouseAnnualIncome * n;

  const total = Math.max(0,
    incomeReplacementCapital
    + p.outstandingBond
    + p.otherDebt
    + p.educationLumpSum
    + p.estateCosts
    - p.existingLiquidAssets
    - p.existingLifeCover
    - spousePV
  );

  const motivation =
    `Income Replacement (${n}-year finite annuity): ` +
    `net income R${Math.round(p.netAnnualIncome / 12).toLocaleString()}/month × ${p.incomeNeedPct}% = ` +
    `R${Math.round(annualNeed / 12).toLocaleString()}/month needed. ` +
    `PV over ${n} years at ${(r * 100).toFixed(1)}% real return = ${fmt(incomeReplacementCapital)}. ` +
    `+ Bond/debt ${fmt(p.outstandingBond + p.otherDebt)} ` +
    `+ Education ${fmt(p.educationLumpSum)} ` +
    `+ Estate costs ${fmt(p.estateCosts)} ` +
    `− Liquid assets ${fmt(p.existingLiquidAssets)} ` +
    `− Existing cover ${fmt(p.existingLifeCover)} ` +
    (spousePV > 0 ? `− Spouse income PV ${fmt(spousePV)} ` : '') +
    `= ${fmt(total)}. ` +
    `(Real return = net of CPI. Income need grows with inflation; capital is fully deployed — not preserved as a perpetuity.)`;

  return { incomeReplacementCapital, spousePV, total, motivation };
}

// ─── Dread Disease ────────────────────────────────────────────────────────────
//
// Medical gap is calibrated to the client's health cover:
//   - No medical aid:              R750 000 (full hospitalisation + specialist shortfall)
//   - Medical aid, no gap cover:   R500 000 (gap cover shortfall + co-payments)
//   - Medical aid + gap cover:     R200 000 (residual co-payments and non-covered expenses)
//
// Income buffer uses the ACTUAL IP waiting period rather than a flat 6 months.
// Without IP: 18 months of gross income (extended recovery, no insurer benefit).
// Minimum floor: 3× annual gross income (industry convention).

export function calcDreadDisease(
  grossAnnual: number,
  hasIP: boolean,
  hasMedicalAid: boolean,
  hasGapCover: boolean,
  ipWaitingPeriodMonths: number = 3,
): {
  amount: number;
  medicalGap: number;
  incomeBuffer: number;
  motivation: string;
} {
  const medicalGap = !hasMedicalAid ? 750_000
    : !hasGapCover                  ? 500_000
    : 200_000;

  const bufferMonths = hasIP ? ipWaitingPeriodMonths : 18;
  const incomeBuffer = (grossAnnual / 12) * bufferMonths;
  const calculated   = medicalGap + incomeBuffer;
  const minimum      = grossAnnual * 3;
  const amount       = Math.max(calculated, minimum);

  const coverDesc = !hasMedicalAid
    ? 'no medical aid — full private hospitalisation exposure'
    : !hasGapCover
    ? 'medical aid without gap cover — significant shortfall risk'
    : 'medical aid + gap cover — residual exposure only';

  const motivation =
    `Medical gap (${coverDesc}): ${fmt(medicalGap)}. ` +
    (hasIP
      ? `Income buffer: ${bufferMonths}-month IP waiting period × ${fmt(grossAnnual / 12)}/month = ${fmt(incomeBuffer)}.`
      : `Income buffer: 18 months (no income protection in place) × ${fmt(grossAnnual / 12)}/month = ${fmt(incomeBuffer)}.`) +
    ` Subtotal: ${fmt(calculated)}. ` +
    `Minimum floor (3× annual income): ${fmt(minimum)}. ` +
    `Recommendation: ${fmt(amount)}.`;

  return { amount, medicalGap, incomeBuffer, motivation };
}

// ─── Capital Disability ───────────────────────────────────────────────────────
//
// Capital disability covers a PERMANENT, total inability to work. It is NOT
// a duplicate of income protection — IP pays monthly; CD pays a lump sum for:
//   1. Outstanding debt (can no longer be serviced from income)
//   2. Home/vehicle adaptation and specialist care costs (24 months gross income)
//   3. Income supplement capital: PV of the monthly shortfall between the 75% IP
//      aggregate cap and 100% of income, invested to generate the deficit to
//      retirement age
//
// This is the actuarially correct three-component model.

export interface CapitalDisabilityInputs {
  outstandingDebt: number;
  grossAnnual: number;
  yearsToRetirement: number;
  realReturnRate: number;
  existingPermanentIPMonthly: number;  // existing permanent IP monthly benefit (employer + personal)
  adaptationMonths?: number;           // default 24 per CFP Board guidance
}

export function calcCapitalDisability(p: CapitalDisabilityInputs): {
  debtComponent: number;
  adaptationComponent: number;
  incomeSupplementCapital: number;
  amount: number;
  motivation: string;
} {
  const adaptationMonths = p.adaptationMonths ?? 24;
  const grossMonthly     = p.grossAnnual / 12;

  // Component 1: clear outstanding debt
  const debtComponent = p.outstandingDebt;

  // Component 2: adaptation and care costs (24 months gross income)
  const adaptationComponent = grossMonthly * adaptationMonths;

  // Component 3: income supplement capital
  // The 75% IP aggregate cap leaves a 25% monthly shortfall vs full income.
  // Existing permanent IP may already cover part of this.
  // Capital needed to generate the remaining monthly shortfall to retirement.
  const ipCap              = grossMonthly * 0.75;
  const monthlyShortfall   = Math.max(0, ipCap - p.existingPermanentIPMonthly);
  const annualShortfall    = monthlyShortfall * 12;
  const n                  = Math.max(1, p.yearsToRetirement);
  const r                  = p.realReturnRate;
  const incomeSupplementCapital = r > 0
    ? annualShortfall * ((1 - Math.pow(1 + r, -n)) / r)
    : annualShortfall * n;

  const amount = debtComponent + adaptationComponent + incomeSupplementCapital;

  const motivation =
    `Capital Disability — three-component lump sum need: ` +
    `(1) Debt clearance: ${fmt(debtComponent)}. ` +
    `(2) Home/vehicle adaptation & care (${adaptationMonths} months × ${fmt(grossMonthly)}/month): ${fmt(adaptationComponent)}. ` +
    `(3) Income supplement capital: 75% IP cap = ${fmt(ipCap)}/month; existing permanent IP = ${fmt(p.existingPermanentIPMonthly)}/month; ` +
    `monthly shortfall = ${fmt(monthlyShortfall)}; PV over ${n} years at ${(r * 100).toFixed(1)}% real return = ${fmt(incomeSupplementCapital)}. ` +
    `Total lump sum need: ${fmt(amount)}. ` +
    `Deduct existing capital disability cover and group CD benefit to determine additional cover required.`;

  return { debtComponent, adaptationComponent, incomeSupplementCapital, amount, motivation };
}

// ─── Income Protection ────────────────────────────────────────────────────────
//
// 75% of gross monthly income is the South African industry aggregate cap
// (across all IP policies and employer benefits combined).
// Existing employer group IP benefit is subtracted before recommending
// additional personal cover.

export function calcIncomeProtection(grossMonthly: number, existingBenefit: number, label: string): {
  amount: number;
  motivation: string;
} {
  const maxBenefit = grossMonthly * 0.75;
  const amount = Math.max(0, maxBenefit - existingBenefit);
  const motivation =
    `75% of gross monthly income ${fmt(grossMonthly)} = ${fmt(maxBenefit)} ` +
    `(industry aggregate cap — applies across all IP policies and employer benefits combined). ` +
    (existingBenefit > 0 ? `Less employer ${label} benefit ${fmt(existingBenefit)}. ` : '') +
    `Recommended additional monthly benefit: ${fmt(amount)}. ` +
    `Benefit period: to age 65. Waiting period and escalation rate to be confirmed with insurer.`;
  return { amount, motivation };
}

// ─── Retirement ───────────────────────────────────────────────────────────────
//
// All rates are REAL (above CPI). The target income and capital are in today's
// rand — the model assumes contributions and income both escalate with inflation.
//
// Target income: grossAnnual × replacementRatio% (gross-to-gross comparison;
// retirement income from a living annuity is taxable at individual rates, so
// gross basis is internally consistent).
//
// Drawdown rate: sustainable withdrawal rate as % of portfolio per year.
// A longevity flag is raised when retirement age < 60 — at 3.5% real drawdown
// over 35+ years, capital may be insufficient. Adviser should consider 2.5–3%.
//
// RA tax saving: the after-tax cost of the recommended additional contribution
// is disclosed so the adviser can present the true cost to the client.

export interface RetirementInputs {
  currentSavings: number;
  monthlyContribution: number;
  grossAnnual: number;
  yearsToRetirement: number;
  retirementAge: number;
  realReturnRate: number;
  drawdownRate: number;
  replacementRatio: number;
  marginalTaxRate: number;     // from calculateTax() — used for RA tax saving disclosure
}

export function calcRetirementGap(p: RetirementInputs): {
  targetCapital: number;
  targetIncome: number;
  monthlyIncomeRetirement: number;
  fvSavings: number;
  fvContributions: number;
  projectedPortfolio: number;
  gap: number;
  additionalMonthlyNeeded: number;
  additionalMonthlyAfterTax: number;
  earlyRetirementFlag: boolean;
  motivation: string;
} {
  const targetIncome           = p.grossAnnual * (p.replacementRatio / 100);
  const monthlyIncomeRetirement = targetIncome / 12;
  const targetCapital          = targetIncome / p.drawdownRate;
  const n  = p.yearsToRetirement;
  const r  = p.realReturnRate;
  const rm = r / 12;
  const nm = n * 12;

  const fvSavings = p.currentSavings * Math.pow(1 + r, n);
  const fvContributions = p.monthlyContribution > 0 && rm > 0
    ? p.monthlyContribution * ((Math.pow(1 + rm, nm) - 1) / rm) * (1 + rm)
    : p.monthlyContribution * nm;

  const projectedPortfolio = fvSavings + fvContributions;
  const gap = Math.max(0, targetCapital - projectedPortfolio);

  // Additional monthly contribution (annuity due) needed to close the gap
  const additionalMonthlyNeeded = (() => {
    if (gap <= 0) return 0;
    if (rm <= 0)  return nm > 0 ? gap / nm : 0;
    return gap * rm / ((Math.pow(1 + rm, nm) - 1) * (1 + rm));
  })();

  // After-tax cost of the additional contribution (RA deduction benefit)
  const additionalMonthlyAfterTax = additionalMonthlyNeeded * (1 - p.marginalTaxRate);

  // Longevity warning: retiring before 60 with 3.5% drawdown over 35+ years
  // may not sustain capital. Adviser should consider a lower drawdown rate.
  const earlyRetirementFlag = p.retirementAge < 60 && p.drawdownRate > 0.03;

  const motivation =
    `WHAT THE CLIENT HAS: ` +
    `Current savings ${fmt(p.currentSavings)} → ${fmt(fvSavings)} in ${n} years at ${(r * 100).toFixed(1)}% real return. ` +
    `Monthly contributions ${fmt(p.monthlyContribution)}/month → ${fmt(fvContributions)} at retirement. ` +
    `Projected portfolio: ${fmt(projectedPortfolio)}. ` +
    `WHAT THE CLIENT NEEDS: ` +
    `${p.replacementRatio}% of gross income = ${fmt(targetIncome)}/year (${fmt(monthlyIncomeRetirement)}/month) in today's rand. ` +
    `At ${(p.drawdownRate * 100).toFixed(1)}% sustainable drawdown, target capital = ${fmt(targetCapital)}. ` +
    (gap > 0
      ? `SHORTFALL: ${fmt(gap)}. Additional contribution needed: ${fmt(additionalMonthlyNeeded)}/month in real terms. ` +
        `After-tax cost (${(p.marginalTaxRate * 100).toFixed(0)}% marginal rate RA deduction): ${fmt(additionalMonthlyAfterTax)}/month. `
      : `ON TRACK: Surplus of ${fmt(projectedPortfolio - targetCapital)} projected. `) +
    (earlyRetirementFlag
      ? `⚠️ LONGEVITY WARNING: Retirement at age ${p.retirementAge} with ${(p.drawdownRate * 100).toFixed(1)}% drawdown over ${Math.round(90 - p.retirementAge)}+ years. ` +
        `Consider reducing drawdown rate to 2.5–3.0% to guard against sequence-of-returns risk.`
      : '');

  return {
    targetCapital, targetIncome, monthlyIncomeRetirement,
    fvSavings, fvContributions, projectedPortfolio,
    gap, additionalMonthlyNeeded, additionalMonthlyAfterTax,
    earlyRetirementFlag, motivation,
  };
}

// ─── Emergency Fund ───────────────────────────────────────────────────────────

export function calcEmergencyFund(monthlyEssential: number, monthsTarget: number, existingLiquid: number): {
  target: number;
  gap: number;
  motivation: string;
} {
  const target = monthlyEssential * monthsTarget;
  const gap    = Math.max(0, target - existingLiquid);
  const motivation =
    `Essential monthly expenses ${fmt(monthlyEssential)} × ${monthsTarget} months = ${fmt(target)}. ` +
    `Existing liquid savings: ${fmt(existingLiquid)}. ` +
    `Shortfall: ${fmt(gap)}.`;
  return { target, gap, motivation };
}

// ─── Estate Liquidity ─────────────────────────────────────────────────────────
//
// Executor fees (Administration of Estates Act 66 of 1965):
//   3.5% + 15% VAT applies ONLY to assets falling into the deceased estate.
//   Assets passing outside the estate via nomination (life policies, retirement
//   funds to nominated beneficiaries) do NOT attract executor fees.
//   The caller must split the gross estate into in-estate and out-of-estate
//   components and pass only the in-estate value for executor fee calculation.
//
// CGT at deemed disposal on death (Section 9(4) of the Income Tax Act):
//   Assets bequeathed to a surviving spouse receive a Section 9(2)(a) rollover
//   — CGT is deferred and no immediate liability arises on those assets.
//   The spousal bequest is therefore excluded from the CGT base before computing
//   the deemed disposal gain.
//
// Conveyancing: calculated from property value using the published tariff
//   (R30 000 floor, approximate for planning purposes up to R3m).
//   For higher-value estates, the adviser should obtain a formal conveyancing
//   cost estimate.

export interface EstateLiquidityInputs {
  grossInEstateAssets: number;     // assets that fall into the estate (attract executor fees)
  grossOutOfEstateAssets: number;  // life policies/RAs to nominees — outside estate
  cgtBaseCost: number;             // total original acquisition cost of all assets
  liquidAssets: number;            // immediately available liquid assets (cash, money market)
  lifeCoverInEstate: number;       // life cover NOT nominated to beneficiaries (falls into estate)
  marginalRate: number;            // from calculateTax() for CGT computation
  tp: TaxParams;
  liabilities: number;
  spousalBequest: number;          // value of assets bequeathed to surviving spouse (CGT rollover)
  propertyValue: number;           // for conveyancing estimate
}

export function calcEstateLiquidity(p: EstateLiquidityInputs): {
  grossEstate: number;
  dutiableEstate: number;
  estateDuty: number;
  executorFee: number;
  cgtTax: number;
  conveyancing: number;
  totalCosts: number;
  gap: number;
  motivation: string;
} {
  const grossEstate = p.grossInEstateAssets + p.grossOutOfEstateAssets;

  // Estate duty: on dutiable estate (after liabilities, spousal bequest, abatement)
  const dutiableEstate = Math.max(
    0,
    grossEstate - p.liabilities - p.spousalBequest - p.tp.estate_duty_abatement,
  );
  let estateDuty = 0;
  if (dutiableEstate > 0) {
    if (dutiableEstate <= p.tp.estate_duty_high_threshold) {
      estateDuty = dutiableEstate * p.tp.estate_duty_rate_standard;
    } else {
      estateDuty = p.tp.estate_duty_high_threshold * p.tp.estate_duty_rate_standard
        + (dutiableEstate - p.tp.estate_duty_high_threshold) * p.tp.estate_duty_rate_high;
    }
  }

  // Executor fee: 3.5% + VAT on IN-ESTATE assets ONLY
  const executorFee = p.grossInEstateAssets * p.tp.executor_fee_rate * (1 + p.tp.executor_fee_vat);

  // CGT: deemed disposal at death, excluding assets rolling over to surviving spouse
  // Section 9(2)(a) rollover — no CGT on assets bequeathed to spouse
  const cgtableEstate    = Math.max(0, grossEstate - p.spousalBequest);
  const spousalBaseCost  = p.spousalBequest > 0 && grossEstate > 0
    ? p.cgtBaseCost * (p.spousalBequest / grossEstate)
    : 0;
  const cgtableBaseCost  = p.cgtBaseCost - spousalBaseCost;
  const cgtGain          = Math.max(0, cgtableEstate - cgtableBaseCost - p.tp.cgt_death_exemption);
  const cgtTax           = cgtGain * p.tp.cgt_inclusion_rate * p.marginalRate;

  // Conveyancing: floor R30 000, scales with property value
  const conveyancing = Math.max(30_000, Math.round(p.propertyValue * 0.012));

  const totalCosts = estateDuty + executorFee + cgtTax + conveyancing;
  const available  = p.liquidAssets + p.lifeCoverInEstate;
  const gap        = Math.max(0, totalCosts - available);

  const motivation =
    `Gross estate (in-estate ${fmt(p.grossInEstateAssets)} + out-of-estate via nomination ${fmt(p.grossOutOfEstateAssets)}) = ${fmt(grossEstate)}. ` +
    (p.liabilities > 0    ? `− Liabilities ${fmt(p.liabilities)}. ` : '') +
    (p.spousalBequest > 0 ? `− Spousal bequest ${fmt(p.spousalBequest)} (Section 4(q) deduction + Section 9(2)(a) CGT rollover). ` : '') +
    `− Abatement ${fmt(p.tp.estate_duty_abatement)} = Dutiable estate ${fmt(dutiableEstate)}. ` +
    `Estate duty: ${fmt(estateDuty)}. ` +
    `Executor fees (3.5% + VAT on in-estate assets ${fmt(p.grossInEstateAssets)} only — assets passing outside estate excluded): ${fmt(executorFee)}. ` +
    `CGT on deemed disposal at death (assets to spouse excluded per S9(2)(a)): gain ${fmt(cgtGain)} × ${(p.tp.cgt_inclusion_rate * 100).toFixed(0)}% × ${(p.marginalRate * 100).toFixed(0)}% marginal rate = ${fmt(cgtTax)}${p.marginalRate === 0 ? ' (complete income step first)' : ''}. ` +
    `Conveyancing estimate: ${fmt(conveyancing)}. ` +
    `Total estate settlement cost: ${fmt(totalCosts)}. ` +
    `Available (liquid + in-estate life cover): ${fmt(available)}. ` +
    `Liquidity gap: ${fmt(gap)}.`;

  return { grossEstate, dutiableEstate, estateDuty, executorFee, cgtTax, conveyancing, totalCosts, gap, motivation };
}

// Backward-compatible wrapper for callers that pass a flat grossEstate value.
// Assumes all assets are in-estate and no out-of-estate assets.
export function calcEstateLiquiditySimple(
  grossEstate: number,
  cgtBaseCost: number,
  liquidAssets: number,
  lifeCoverInEstate: number,
  marginalRate: number,
  tp: TaxParams,
  liabilities: number = 0,
  spousalBequest: number = 0,
  propertyValue: number = 0,
) {
  return calcEstateLiquidity({
    grossInEstateAssets: grossEstate,
    grossOutOfEstateAssets: 0,
    cgtBaseCost,
    liquidAssets,
    lifeCoverInEstate,
    marginalRate,
    tp,
    liabilities,
    spousalBequest,
    propertyValue,
  });
}

// ─── Education ────────────────────────────────────────────────────────────────
//
// Education inflation rates by school type (source: Stats SA, SAIRR, BankservAfrica):
//   Private school: 9% p.a. (historically 8–11% since 2010)
//   Public school:  6% p.a. (regulated fee schedule increases)
//   University:     5% p.a. (government cap post-2016 #FeesMustFall)
//
// The investment return is the real return on education savings invested in a
// suitable vehicle (e.g., unit trust, TFSA, endowment).

const EDU_INFLATION: Record<string, number> = {
  PRIVATE:    0.09,
  PUBLIC:     0.06,
  UNIVERSITY: 0.05,
};

export function calcEducation(
  currentAnnualCost: number,
  yearsToEducation: number,
  educationYears: number,
  investmentReturn: number,
  existingSavings: number,
  schoolType: 'PUBLIC' | 'PRIVATE' | 'UNIVERSITY' = 'PRIVATE',
): { totalFutureCost: number; lumpSumNeeded: number; gap: number; inflationRate: number } {
  const inflationRate = EDU_INFLATION[schoolType] ?? EDU_INFLATION.PRIVATE;
  let totalFutureCost = 0;
  let lumpSumNeeded   = 0;
  for (let y = 0; y < educationYears; y++) {
    const yearsFromNow = yearsToEducation + y;
    const futureCost   = currentAnnualCost * Math.pow(1 + inflationRate, yearsFromNow);
    totalFutureCost   += futureCost;
    lumpSumNeeded     += futureCost / Math.pow(1 + investmentReturn, yearsFromNow);
  }
  return {
    totalFutureCost,
    lumpSumNeeded,
    gap: Math.max(0, lumpSumNeeded - existingSavings),
    inflationRate,
  };
}

// ─── Funeral cover defaults ───────────────────────────────────────────────────
// Objective need schedule (business rule, set 2026-08-14): Main Life and
// Spouse R50 000 each, children R30 000 (age 6+) or R15 000 (under 6). Only
// these relationships count toward the calculated "need" — extended family
// (parents, siblings, grandparents, other) can still be added and covered,
// but are informational only and are excluded from the objective total.
// Main Life's R50 000 is a floor, not a ceiling — the adviser may raise it,
// capped at MAIN_LIFE_FUNERAL_CAP.

export const FUNERAL_DEFAULTS: Record<string, number> = {
  'Main Life':                50000,
  'Spouse / Life Partner':    50000,
  'Child (under 6)':          15000,
  'Child (6 and older)':      30000,
  'Parent':                   30000,
  'Parent-in-law':            30000,
  'Sibling':                  20000,
  'Grandparent':              20000,
  'Extended Family Member':   15000,
};

export const FUNERAL_RELATIONSHIPS = Object.keys(FUNERAL_DEFAULTS);

// Relationships that count toward the objective funeral need total.
export const FUNERAL_NEED_RELATIONSHIPS = new Set([
  'Main Life', 'Spouse / Life Partner', 'Child (under 6)', 'Child (6 and older)',
]);

export const MAIN_LIFE_FUNERAL_CAP = 133000;

// ─── Formatters ───────────────────────────────────────────────────────────────

export function fmt(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return '—';
  return 'R ' + Math.round(n).toLocaleString('en-ZA');
}

export function fmtPct(n: number): string {
  return (n * 100).toFixed(1) + '%';
}
