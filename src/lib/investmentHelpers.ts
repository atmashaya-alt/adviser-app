import type { TaxParams } from './fnaCalc';

export type RiskCategory = 'CONSERVATIVE' | 'MOD_CONSERVATIVE' | 'MODERATE' | 'MOD_AGGRESSIVE' | 'AGGRESSIVE';
export type WrapperType = 'RA' | 'ENDOWMENT' | 'TFSA' | 'UNIT_TRUST' | 'LIVING_ANNUITY' | 'COMBINATION' | 'OTHER';

export const RISK_LABELS: Record<RiskCategory, { label: string; color: string; bg: string; desc: string }> = {
  CONSERVATIVE:     { label: 'Conservative',          color: '#059669', bg: 'rgba(5,150,105,0.1)',   desc: 'Capital preservation is your priority. You prefer stable, predictable returns and are uncomfortable with significant fluctuations in your investment value.' },
  MOD_CONSERVATIVE: { label: 'Moderate Conservative', color: '#0891B2', bg: 'rgba(8,145,178,0.1)',   desc: 'You are willing to accept modest risk for slightly higher returns. Capital protection remains important, but you understand some short-term fluctuation is normal.' },
  MODERATE:         { label: 'Moderate',               color: '#D97706', bg: 'rgba(217,119,6,0.1)',   desc: 'You seek a balance between growth and stability. You can tolerate moderate fluctuations over your investment horizon in exchange for better long-term returns.' },
  MOD_AGGRESSIVE:   { label: 'Moderate Aggressive',   color: '#7C3AED', bg: 'rgba(124,58,237,0.1)',  desc: 'Growth is your primary objective. You are comfortable with significant short-term fluctuations, understanding that equity-heavy portfolios deliver superior long-term returns.' },
  AGGRESSIVE:       { label: 'Aggressive',             color: '#DC2626', bg: 'rgba(220,38,38,0.1)',   desc: 'Maximum growth is your goal. You can absorb substantial short-term losses and have a long investment horizon. Equity and offshore exposure are appropriate for your profile.' },
};

export const WRAPPER_META: Record<WrapperType, { label: string; icon: string; color: string }> = {
  RA:             { label: 'Retirement Annuity (RA)',        icon: '🏦', color: '#059669' },
  ENDOWMENT:      { label: 'Endowment Policy',               icon: '📃', color: '#7C3AED' },
  TFSA:           { label: 'Tax-Free Savings Account (TFSA)',icon: '🟢', color: '#0891B2' },
  UNIT_TRUST:     { label: 'Unit Trust (Direct)',             icon: '📈', color: '#D97706' },
  LIVING_ANNUITY: { label: 'Living Annuity',                 icon: '🔄', color: '#DC2626' },
  COMBINATION:    { label: 'Combination of wrappers',        icon: '⚡', color: '#0D9488' },
  OTHER:          { label: 'Other',                           icon: '📋', color: '#6B7280' },
};

export function scoreToCategory(score: number): RiskCategory {
  if (score <= 25) return 'CONSERVATIVE';
  if (score <= 45) return 'MOD_CONSERVATIVE';
  if (score <= 65) return 'MODERATE';
  if (score <= 80) return 'MOD_AGGRESSIVE';
  return 'AGGRESSIVE';
}

export function answersToScore(answers: number[]): number {
  const raw = answers.reduce((s, a) => s + a, 0);
  const min = answers.length;
  const max = answers.length * 4;
  return Math.round(((raw - min) / (max - min)) * 100);
}

// ─── Wrapper suitability engine ────────────────────────────────────────────────
// Replaces the old single-branch heuristic (first matching rule wins, one
// wrapper out) with a proper suitability analysis: every wrapper is checked
// against real SA rules — TFSA lifetime room, RA deduction caps and
// Regulation 28 limits, the endowment's flat internal tax rate, FATCA/CRS
// complexity, and whether the client's emergency fund can absorb locking
// capital away — and the verdict documents what was considered and why
// alternatives were set aside, not just the conclusion. This isn't fund-level
// analysis (no live fund/performance data feed exists in this codebase) —
// it's wrapper-level suitability, the layer above individual fund choice.

export type Verdict = 'SUITABLE' | 'CONSIDER' | 'NOT_SUITABLE';

export interface WrapperVerdict {
  wrapper: WrapperType;
  verdict: Verdict;
  reasons: string[];
}

export interface SuitabilityResult {
  verdicts: WrapperVerdict[];
  primary: WrapperType;
  secondary: WrapperType | null;
  flags: string[];
}

export interface SuitabilityInputs {
  riskCategory: RiskCategory;
  termYears: number;
  purpose: string;
  taxBracket: number;
  amountType: string;
  investmentAmount: number;
  grossMonthlyIncome: number;
  existingTfsaLifetimeUsed: number;
  existingRaAnnualContribution: number;
  emergencyFundLiquidSavings: number;
  emergencyFundMonthlyExpenses: number;
  emergencyFundMonthsTarget: number;
  fatcaUsPerson: boolean;
  crsOtherResidency: boolean;
  // Sourced from SARS_CURRENT / the live tax_parameters table — never
  // hardcode these inline, they change every Budget (see fnaCalc.ts).
  taxParams: TaxParams;
}

const VERDICT_WEIGHT: Record<Verdict, number> = { SUITABLE: 2, CONSIDER: 1, NOT_SUITABLE: 0 };
// Tie-break order when two wrappers land on the same verdict weight.
const PRIORITY: WrapperType[] = ['RA', 'TFSA', 'ENDOWMENT', 'UNIT_TRUST', 'LIVING_ANNUITY'];

export function analyseWrapperSuitability(inputs: SuitabilityInputs): SuitabilityResult {
  const {
    riskCategory, termYears, purpose, taxBracket, amountType, investmentAmount,
    grossMonthlyIncome, existingTfsaLifetimeUsed, existingRaAnnualContribution,
    emergencyFundLiquidSavings, emergencyFundMonthlyExpenses, emergencyFundMonthsTarget,
    fatcaUsPerson, crsOtherResidency, taxParams,
  } = inputs;
  const raDeductionPct = taxParams.ra_deduction_rate;
  const raDeductionAbsCap = taxParams.ra_annual_cap;
  const tfsaAnnualCap = taxParams.tfsa_annual_limit;
  const tfsaLifetimeCap = taxParams.tfsa_lifetime_limit;

  const flags: string[] = [];
  const monthsCovered = emergencyFundMonthlyExpenses > 0 ? emergencyFundLiquidSavings / emergencyFundMonthlyExpenses : emergencyFundMonthsTarget;
  const emergencyFundShort = emergencyFundMonthsTarget > 0 && monthsCovered < emergencyFundMonthsTarget;
  if (emergencyFundShort) {
    flags.push(`Emergency fund covers ${monthsCovered.toFixed(1)} of ${emergencyFundMonthsTarget} target months — locking capital into a restricted wrapper before the buffer is built increases the client's liquidity risk.`);
  }
  if (fatcaUsPerson) {
    flags.push('Client is a US person for tax purposes (FATCA) — most SA RA/TFSA/endowment providers restrict or complicate onboarding for US persons, and offshore fund exposure may trigger PFIC reporting. Confirm the specific provider\'s FATCA policy before proceeding.');
  }
  if (crsOtherResidency) {
    flags.push('Client is tax resident in another country (CRS) — cross-border reporting obligations apply to any SA wrapper selected. Confirm treatment with a cross-border tax specialist before finalising.');
  }

  // ── RA ──
  const raReasons: string[] = [];
  let raVerdict: Verdict = 'SUITABLE';
  const annualIncome = grossMonthlyIncome * 12;
  const raDeductionCap = Math.min(annualIncome * raDeductionPct, raDeductionAbsCap);
  raReasons.push(`Contributions are tax-deductible at ${taxBracket}% up to ${(raDeductionPct * 100).toFixed(1)}% of taxable income (capped at R${raDeductionAbsCap.toLocaleString('en-ZA')}/year for ${taxParams.tax_year}) — for this client, the deduction cap is approximately R${Math.round(raDeductionCap).toLocaleString('en-ZA')}/year.`);
  if (existingRaAnnualContribution >= raDeductionCap && raDeductionCap > 0) {
    raVerdict = 'CONSIDER';
    raReasons.push(`Existing RA contributions (R${existingRaAnnualContribution.toLocaleString('en-ZA')}/year) already meet or exceed the deduction cap — further contributions this tax year would not be additionally deductible.`);
  }
  if (purpose !== 'RETIREMENT' && termYears < 10) {
    raVerdict = 'NOT_SUITABLE';
    raReasons.push('Not aligned to a retirement goal, and funds cannot be accessed before age 55 — a poor fit for this term/purpose.');
  } else if (termYears < 5) {
    raVerdict = 'NOT_SUITABLE';
    raReasons.push('Investment horizon is too short relative to the age-55 access restriction.');
  }
  if (emergencyFundShort && raVerdict !== 'NOT_SUITABLE') {
    raVerdict = 'CONSIDER';
    raReasons.push('Emergency fund shortfall (see flag above) — consider building the buffer before locking capital until age 55.');
  }
  if ((riskCategory === 'AGGRESSIVE' || riskCategory === 'MOD_AGGRESSIVE') && raVerdict !== 'NOT_SUITABLE') {
    raReasons.push('Regulation 28 caps RA exposure at 75% equity and 45% offshore — an aggressive risk preference will be capped inside an RA in a way it would not be in a TFSA or unit trust.');
  }

  // ── TFSA ──
  const tfsaReasons: string[] = [];
  let tfsaVerdict: Verdict = 'SUITABLE';
  const tfsaRoomLeft = tfsaLifetimeCap - existingTfsaLifetimeUsed;
  if (tfsaRoomLeft <= 0) {
    tfsaVerdict = 'NOT_SUITABLE';
    tfsaReasons.push(`Lifetime TFSA limit of R${tfsaLifetimeCap.toLocaleString('en-ZA')} already reached (R${existingTfsaLifetimeUsed.toLocaleString('en-ZA')} used) — further contributions attract a 40% penalty tax on the excess.`);
  } else {
    tfsaReasons.push(`R${tfsaRoomLeft.toLocaleString('en-ZA')} of lifetime TFSA room remains (of R${tfsaLifetimeCap.toLocaleString('en-ZA')}); annual contributions are separately capped at R${tfsaAnnualCap.toLocaleString('en-ZA')} for ${taxParams.tax_year}.`);
    if (amountType === 'LUMP_SUM' && investmentAmount > tfsaRoomLeft) {
      tfsaVerdict = 'CONSIDER';
      tfsaReasons.push(`The full R${investmentAmount.toLocaleString('en-ZA')} exceeds remaining TFSA room — suitable for the first R${tfsaRoomLeft.toLocaleString('en-ZA')}, with the balance needing a complementary wrapper.`);
    }
    if (amountType === 'LUMP_SUM' && investmentAmount > tfsaAnnualCap && investmentAmount <= tfsaRoomLeft) {
      tfsaVerdict = 'CONSIDER';
      tfsaReasons.push(`The R${tfsaAnnualCap.toLocaleString('en-ZA')} annual limit means this contribution will need to be split across tax years to use fully.`);
    }
    tfsaReasons.push('All growth — interest, dividends, and capital gains — is completely tax-free, with no restriction on withdrawal.');
  }

  // ── ENDOWMENT ──
  const endowReasons: string[] = [];
  let endowVerdict: Verdict = 'SUITABLE';
  if (taxBracket < 31) {
    endowVerdict = 'NOT_SUITABLE';
    endowReasons.push(`Personal marginal rate (${taxBracket}%) is below the endowment's flat internal tax rate of 30% — a direct unit trust or TFSA is more tax-efficient at this income level.`);
  } else {
    endowReasons.push(`At a ${taxBracket}% marginal rate, the endowment's flat internal tax rate of 30% on income and capital gains is favourable — the gap widens the higher the client's bracket.`);
    if (taxBracket < 36) endowVerdict = 'CONSIDER';
  }
  if (termYears < 5) {
    endowVerdict = 'NOT_SUITABLE';
    endowReasons.push('The mandatory 5-year restriction period does not fit a shorter investment horizon.');
  } else {
    endowReasons.push('5-year restriction period aligns with this horizon; also offers creditor protection and bypasses executor\'s fees via beneficiary nomination — relevant if the purpose has an estate-planning element.');
  }

  // ── UNIT TRUST ──
  const utReasons: string[] = ['Full liquidity with no restriction period — the correct overflow vehicle once TFSA/RA tax-advantaged room is exhausted, or when funds may be needed within the stated term.'];
  let utVerdict: Verdict = (termYears < 3 || purpose === 'EMERGENCY') ? 'SUITABLE' : 'CONSIDER';
  if (utVerdict === 'SUITABLE') utReasons.push('Short horizon or liquidity-driven purpose — no wrapper with a restriction period is appropriate here.');
  utReasons.push(`Growth is taxed at the client's personal rate — capital gains at an effective ~${Math.round(taxBracket * 0.4)}%, dividends at 20% withholding, interest at ${taxBracket}% marginal.`);

  // ── LIVING ANNUITY ──
  const laReasons: string[] = [];
  let laVerdict: Verdict;
  if (purpose === 'INCOME' && termYears < 5) {
    laVerdict = 'SUITABLE';
    laReasons.push('Purpose is post-retirement income drawdown — the correct vehicle for this stage, not a pre-retirement accumulation wrapper.');
  } else {
    laVerdict = 'NOT_SUITABLE';
    laReasons.push('A Living Annuity is a post-retirement income-drawdown vehicle, not applicable to a pre-retirement accumulation goal.');
  }

  const verdicts: WrapperVerdict[] = [
    { wrapper: 'RA', verdict: raVerdict, reasons: raReasons },
    { wrapper: 'TFSA', verdict: tfsaVerdict, reasons: tfsaReasons },
    { wrapper: 'ENDOWMENT', verdict: endowVerdict, reasons: endowReasons },
    { wrapper: 'UNIT_TRUST', verdict: utVerdict, reasons: utReasons },
    { wrapper: 'LIVING_ANNUITY', verdict: laVerdict, reasons: laReasons },
  ];

  const ranked = [...verdicts].sort((a, b) => {
    const w = VERDICT_WEIGHT[b.verdict] - VERDICT_WEIGHT[a.verdict];
    if (w !== 0) return w;
    return PRIORITY.indexOf(a.wrapper) - PRIORITY.indexOf(b.wrapper);
  });

  const primary = ranked[0].wrapper;
  const secondCandidate = ranked.find(v => v.wrapper !== primary && v.verdict === 'SUITABLE');
  const secondary = secondCandidate ? secondCandidate.wrapper : null;

  return { verdicts, primary, secondary, flags };
}

// Builds a defensible written rationale from the full suitability result —
// states the primary recommendation, documents which alternatives were
// considered and why they were set aside (or kept as a secondary), and lists
// any cross-cutting flags (FATCA/CRS/liquidity). This is the FAIS
// record-of-advice-relevant piece: showing the analysis, not just asserting
// a conclusion.
export function generateSuitabilityNarrative(opts: {
  clientName: string;
  result: SuitabilityResult;
  riskLabel: string;
  taxBracket: number;
  termYears: number;
  amountType: string;
  amount: number;
  purposeLabel: string;
  targetedReturn: string;
}): string {
  const { clientName, result, riskLabel, taxBracket, termYears, amountType, amount, purposeLabel, targetedReturn } = opts;
  const fmtAmt = `R${amount.toLocaleString('en-ZA')}`;
  const amtDesc = amountType === 'LUMP_SUM' ? `${fmtAmt} lump sum` : `${fmtAmt} per month`;
  const { verdicts, primary, secondary, flags } = result;

  const byWrapper = (w: WrapperType) => verdicts.find(v => v.wrapper === w)!;
  const primaryV = byWrapper(primary);
  const secondaryV = secondary ? byWrapper(secondary) : null;

  const lines: string[] = [];
  lines.push(
    `Based on ${clientName}'s ${riskLabel} risk profile, ${purposeLabel} goal, ${taxBracket}% marginal tax rate, and ${termYears}-year horizon, the recommended primary wrapper for the ${amtDesc} investment is ${WRAPPER_META[primary].label}.`
  );
  lines.push(primaryV.reasons.join(' '));

  if (secondaryV) {
    lines.push(
      `\nA secondary allocation to ${WRAPPER_META[secondary!].label} is also suitable and should be considered once ${WRAPPER_META[primary].label} contributions are in place: ${secondaryV.reasons.join(' ')}`
    );
  }

  const others = verdicts.filter(v => v.wrapper !== primary && v.wrapper !== secondary);
  const worthNoting = others.filter(v => v.verdict !== 'NOT_SUITABLE' || v.reasons.length > 0);
  if (worthNoting.length > 0) {
    lines.push('\nOther wrappers considered:');
    worthNoting.forEach(v => {
      const tag = v.verdict === 'CONSIDER' ? 'possible but secondary' : 'not recommended here';
      lines.push(`— ${WRAPPER_META[v.wrapper].label} (${tag}): ${v.reasons[0]}`);
    });
  }

  if (flags.length > 0) {
    lines.push('\nFlags for the adviser to address before proceeding:');
    flags.forEach(f => lines.push(`⚠ ${f}`));
  }

  lines.push(`\nThe recommended wrapper(s) should be invested in a portfolio aligned to the ${riskLabel} risk category, targeting approximately ${targetedReturn} per annum.`);

  return lines.join('\n');
}

export const PURPOSE_LABELS: Record<string, string> = {
  RETIREMENT: 'retirement savings',
  EDUCATION:  'education funding',
  PROPERTY:   'property purchase',
  WEALTH:     'long-term wealth building',
  INCOME:     'supplementary income',
  EMERGENCY:  'emergency fund',
  OTHER:      'specific financial goal',
};

export const SOURCE_LABELS: Record<string, string> = {
  SAVINGS:         'Personal savings',
  INHERITANCE:     'Inheritance',
  SALE_OF_ASSET:   'Sale of an asset',
  BONUS:           'Employment bonus / windfall',
  BUSINESS:        'Business proceeds',
  OTHER:           'Other',
};
