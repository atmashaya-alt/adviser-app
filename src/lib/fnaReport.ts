import type { FnaData, FspBranding, FuneralMember } from '../pages/fna/types';
import { SARS_CURRENT } from './fnaCalc';

function escapeHtml(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateGapAnalysisHTML(data: FnaData, adviserName: string, branding?: FspBranding, funeralMembers: FuneralMember[] = []): string {
  const date = new Date().toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' });
  // Escaped at the boundary: every downstream interpolation of these is then
  // safe by construction. fsp_branding rows were writable by any user who
  // forged practice_role/practice_id until that was closed server-side, so
  // stored values are not automatically trustworthy.
  const bizName  = escapeHtml(branding?.practice_name) || 'PARTRIDG3';
  const fspNum   = escapeHtml(branding?.fsp_number);
  const addressParts = ([branding?.address_line1, branding?.city, branding?.postal_code]
    .filter(Boolean) as string[]).map(escapeHtml);
  const complianceOfficer = escapeHtml(branding?.compliance_officer);
  const advName = escapeHtml(adviserName);

  // ── Formatters ───────────────────────────────────────────────────────────────
  const Rn = (n: number | null | undefined) =>
    n != null && n > 0 ? 'R ' + Math.round(n).toLocaleString('en-ZA') : '—';
  const Rm = (n: number | null | undefined) =>
    n != null && n > 0 ? 'R ' + Math.round(n).toLocaleString('en-ZA') + '/mo' : '—';

  // ── Pillar computations ───────────────────────────────────────────────────────
  const clientAge = data.client_age || data.ret_current_age || 0;
  const retYears  = data.ret_retirement_age - (data.ret_current_age || data.client_age || 38);
  const retHave   = data.ret_projected_portfolio ?? ((data.ret_fv_savings ?? 0) + (data.ret_fv_contributions ?? 0));
  const retNeed   = data.ret_target_capital || 0;
  const retPct    = retNeed > 0 ? Math.min(100, Math.round(retHave / retNeed * 100)) : 0;
  const retGap    = retNeed > 0 ? Math.max(0, retNeed - retHave) : 0;
  const retMonthlyIncome = data.ret_monthly_income_retirement ?? (data.ret_target_income ? data.ret_target_income / 12 : null);
  const retAddlMonthly   = data.ret_additional_monthly_needed ?? null;
  const retAdviserRec    = data.ret_adviser_monthly_rec ?? retAddlMonthly;
  const grossMonthly     = data.gross_monthly_income || 0;
  const addlAsPct        = grossMonthly > 0 && retAddlMonthly ? ((retAddlMonthly / grossMonthly) * 100).toFixed(1) : null;
  const totalNewMonthly  = retAdviserRec != null ? (data.ret_monthly_contribution || 0) + retAdviserRec : null;

  const lcHas = (data.lc_existing_cover || 0) + (data.employer_group_life || 0);
  const lcNeed = data.lc_system_recommendation || 0;
  const lcPct = lcNeed > 0 ? Math.min(100, Math.round(lcHas / lcNeed * 100)) : 0;

  const ipHas = (data.tip_existing_monthly_benefit || 0) + (data.pip_existing_monthly_benefit || 0) + (data.employer_group_ip_monthly || 0);
  const ipNeed = data.ef_monthly_essential_expenses || Math.round(grossMonthly * 0.75) || 0;
  const ipPct = ipNeed > 0 ? Math.min(100, Math.round(ipHas / ipNeed * 100)) : 0;
  const ipGap = ipNeed > 0 ? Math.max(0, ipNeed - ipHas) : 0;

  const ddHas = data.dd_existing_cover || 0;
  const ddNeed = data.dd_system_recommendation || 0;
  const ddPct = ddNeed > 0 ? Math.min(100, Math.round(ddHas / ddNeed * 100)) : 0;

  const cdHas = (data.cd_existing_cover || 0) + (data.employer_group_disability_monthly || 0);
  const cdNeed = data.cd_system_recommendation || 0;
  const cdPct = cdNeed > 0 ? Math.min(100, Math.round(cdHas / cdNeed * 100)) : 0;

  const efNeedVal = data.ef_system_recommendation || (data.ef_monthly_essential_expenses > 0 ? data.ef_monthly_essential_expenses * data.ef_months_target : 0);
  const efHas = data.ef_existing_liquid_savings || 0;
  const efPct = efNeedVal > 0 ? Math.min(100, Math.round(efHas / efNeedVal * 100)) : 0;

  const estHas = data.est_liquid_assets || 0;
  const estNeed = data.est_total_settlement || 0;
  const estPct = estNeed > 0 ? Math.min(100, Math.round(estHas / estNeed * 100)) : (estHas > 0 ? 100 : 0);

  const willPct = data.will_exists ? 100 : 0;

  const funeralTotal = funeralMembers.reduce((s, m) => s + (m.existing_cover || 0), 0);
  const funeralPct = funeralMembers.length > 0 && funeralTotal > 0 ? 100 : (funeralMembers.length > 0 ? 50 : 0);

  // ── Wellness score ────────────────────────────────────────────────────────────
  const pillarsW = [
    { score: lcNeed > 0 ? lcPct : null, weight: 0.22 },
    { score: ipNeed > 0 ? ipPct : null, weight: 0.20 },
    { score: retNeed > 0 ? retPct : null, weight: 0.15 },
    { score: ddNeed > 0 ? ddPct : null, weight: 0.11 },
    { score: cdNeed > 0 ? cdPct : null, weight: 0.09 },
    { score: efNeedVal > 0 ? efPct : null, weight: 0.08 },
    { score: estNeed > 0 ? estPct : null, weight: 0.06 },
    { score: willPct, weight: 0.05 },
    { score: funeralPct, weight: 0.04 },
  ];
  const scoredPillars = pillarsW.filter(p => p.score !== null);
  const totalWeight = scoredPillars.reduce((s, p) => s + p.weight, 0);
  const wellnessScore = totalWeight > 0
    ? Math.round(scoredPillars.reduce((s, p) => s + (p.score! * p.weight), 0) / totalWeight)
    : 0;
  const wellnessLabel = wellnessScore >= 80 ? 'Excellent' : wellnessScore >= 60 ? 'Good' : wellnessScore >= 40 ? 'Developing' : 'At Risk';
  const wellnessColor = wellnessScore >= 80 ? '#059669' : wellnessScore >= 60 ? '#059669' : '#D97706';

  // ── Life stage ────────────────────────────────────────────────────────────────
  const lifeStage = clientAge < 36 ? 'Foundation · 18–35'
    : clientAge < 51 ? 'Building · 36–50'
    : clientAge < 61 ? 'Growth · 51–60'
    : 'Preservation · 61+';

  // ── SVG ring helpers ──────────────────────────────────────────────────────────
  function pillarColor(pct: number): string {
    if (pct === 0) return '#DC2626';
    if (pct < 80) return '#D97706';
    return '#059669';
  }

  function ringLg(pct: number): string {
    // Large wellness ring: r=76, w=176
    const C = 477.5;
    const offset = Math.round(C * (1 - pct / 100));
    return `<svg width="176" height="176" viewBox="0 0 176 176">
      <circle cx="88" cy="88" r="76" fill="none" stroke="rgba(255,255,255,.06)" stroke-width="13"/>
      <circle cx="88" cy="88" r="76" fill="none"
        stroke="url(#arc-g)" stroke-width="13"
        stroke-dasharray="477.5" stroke-dashoffset="${offset}"
        stroke-linecap="round"
        filter="url(#arc-glow)"
        transform="rotate(-90 88 88)"/>
      <text x="88" y="88" text-anchor="middle" dominant-baseline="central"
        font-family="-apple-system,BlinkMacSystemFont,sans-serif"
        font-size="36" font-weight="800" fill="${wellnessColor}">${pct}%</text>
    </svg>`;
  }

  function ringSm(pct: number, forceColor?: string): string {
    // Small pillar ring: r=26, w=64
    const C = 163.4;
    const color = forceColor || pillarColor(pct);
    if (pct === 0) {
      return `<svg width="64" height="64" viewBox="0 0 64 64" style="flex-shrink:0">
        <circle cx="32" cy="32" r="26" fill="none" stroke="${color}20" stroke-width="6"/>
        <text x="32" y="32" text-anchor="middle" dominant-baseline="central"
          font-family="-apple-system,sans-serif" font-size="18" font-weight="800" fill="${color}">!</text>
      </svg>`;
    }
    const offset = (C * (1 - pct / 100)).toFixed(1);
    const label = pct >= 100 ? '✓' : `${pct}%`;
    const fs = pct >= 100 ? 16 : 11;
    return `<svg width="64" height="64" viewBox="0 0 64 64" style="flex-shrink:0">
      <circle cx="32" cy="32" r="26" fill="none" stroke="${pct >= 100 ? color + '26' : 'rgba(10,26,20,.07)'}" stroke-width="6"/>
      <circle cx="32" cy="32" r="26" fill="none" stroke="${color}" stroke-width="6"
        stroke-dasharray="${C}" stroke-dashoffset="${offset}" stroke-linecap="round" transform="rotate(-90 32 32)"/>
      <text x="32" y="32" text-anchor="middle" dominant-baseline="central"
        font-family="-apple-system,sans-serif" font-size="${fs}" font-weight="800" fill="${color}">${label}</text>
    </svg>`;
  }

  function ringBc(pct: number, forceColor?: string): string {
    // Benefit card ring: r=26, w=66
    const C = 163.4;
    const color = forceColor || pillarColor(pct);
    if (pct === 0) {
      return `<svg width="66" height="66" viewBox="0 0 66 66">
        <circle cx="33" cy="33" r="26" fill="none" stroke="${color}1A" stroke-width="6.5"/>
        <text x="33" y="33" text-anchor="middle" dominant-baseline="central"
          font-family="-apple-system,sans-serif" font-size="20" font-weight="800" fill="${color}">!</text>
      </svg>`;
    }
    const offset = (C * (1 - pct / 100)).toFixed(1);
    const label = pct >= 100 ? '✓' : `${pct}%`;
    const fs = pct >= 100 ? 16 : 11;
    return `<svg width="66" height="66" viewBox="0 0 66 66">
      <circle cx="33" cy="33" r="26" fill="none" stroke="${pct >= 100 ? color + '26' : 'rgba(10,26,20,.07)'}" stroke-width="6.5"/>
      <circle cx="33" cy="33" r="26" fill="none" stroke="${color}" stroke-width="6.5"
        stroke-dasharray="${C}" stroke-dashoffset="${offset}" stroke-linecap="round" transform="rotate(-90 33 33)"/>
      <text x="33" y="33" text-anchor="middle" dominant-baseline="central"
        font-family="-apple-system,sans-serif" font-size="${fs}" font-weight="800" fill="${color}">${label}</text>
    </svg>`;
  }

  function ringRet(pct: number): string {
    // Retirement ring: r=38, w=96
    const C = 238.8;
    const color = pillarColor(pct);
    const offset = (C * (1 - pct / 100)).toFixed(1);
    return `<svg width="96" height="96" viewBox="0 0 96 96">
      <circle cx="48" cy="48" r="38" fill="none" stroke="rgba(10,26,20,.07)" stroke-width="8"/>
      <circle cx="48" cy="48" r="38" fill="none" stroke="${color}" stroke-width="8"
        stroke-dasharray="${C}" stroke-dashoffset="${offset}" stroke-linecap="round" transform="rotate(-90 48 48)"/>
      <text x="48" y="44" text-anchor="middle" dominant-baseline="central"
        font-family="-apple-system,sans-serif" font-size="14" font-weight="800" fill="${color}">${pct}%</text>
      <text x="48" y="60" text-anchor="middle"
        font-family="-apple-system,sans-serif" font-size="8" fill="#9AB0A8">funded</text>
    </svg>`;
  }

  // ── Key Findings ──────────────────────────────────────────────────────────────
  function finding(cls: 'cr'|'wa'|'ok', dot: string, html: string): string {
    return `<div style="display:flex;align-items:flex-start;gap:10px;padding:13px 15px;border-radius:14px;background:${cls==='cr'?'rgba(220,38,38,.055)':cls==='wa'?'rgba(217,119,6,.055)':'rgba(5,150,105,.055)'};border:1px solid ${cls==='cr'?'rgba(220,38,38,.12)':cls==='wa'?'rgba(217,119,6,.12)':'rgba(5,150,105,.12)'};">
      <div style="width:6px;height:6px;border-radius:50%;flex-shrink:0;margin-top:6px;background:${dot};"></div>
      <div style="font-size:11px;color:#0A1A14;line-height:1.65;">${html}</div>
    </div>`;
  }

  const findingsHtml = [
    ddNeed > 0 && ddPct === 0 ? finding('cr','#DC2626',`<strong>Critical — Dread Disease:</strong> ${Rn(ddNeed)} cover needed. Zero cover in place.`) : null,
    ipNeed > 0 && ipPct < 20 ? finding('cr','#DC2626',`<strong>Critical — Income Protection:</strong> Existing benefit covers ${ipPct}% of essential monthly expenses. A disability event removes ${100-ipPct}% of household income.`) : null,
    ipNeed > 0 && ipPct >= 20 && ipPct < 80 ? finding('wa','#D97706',`<strong>Important — Income Protection:</strong> ${Rm(ipGap)} shortfall. Existing cover insufficient for essential expenses.`) : null,
    lcNeed > 0 && lcPct < 80 ? finding('wa','#D97706',`<strong>Important — Life Cover:</strong> ${Rn(Math.max(0,lcNeed-lcHas))} gap. Family and bond are partially exposed on a death event today.`) : null,
    retNeed > 0 && retPct < 100 ? finding(retPct < 50 ? 'wa' : 'ok','#D97706',`<strong>${retPct < 50 ? 'Important' : 'Action'} — Retirement:</strong> ${retPct}% funded.${retAddlMonthly ? ` Bridgeable with an additional ${Rm(retAddlMonthly)} to RA over ${retYears} years.` : ''}`) : null,
    cdNeed > 0 && cdPct < 80 ? finding('wa','#D97706',`<strong>Action — Capital Disability:</strong> ${Rn(Math.max(0,cdNeed-cdHas))} gap. Existing cover requires a benefit upgrade.`) : null,
    !data.will_exists ? finding('wa','#D97706','<strong>Action — Will &amp; Testament:</strong> No valid will on record. Your estate will follow intestate succession law, not your wishes.') : null,
    lcNeed > 0 && lcPct >= 80 && ddNeed > 0 && ddPct >= 80 && estPct >= 100 ? finding('ok','#059669','<strong>Covered — Protection Core:</strong> Life cover and estate liquidity are within acceptable range.') : null,
    funeralPct >= 100 ? finding('ok','#059669',`<strong>Covered — Funeral:</strong> ${funeralMembers.length} member${funeralMembers.length===1?'':'s'} covered. No action required.`) : null,
  ].filter(Boolean).join('');

  // ── Budget cashflow ───────────────────────────────────────────────────────────
  const taxAmount = grossMonthly > 0 ? Math.round(grossMonthly * 0.23) : 0; // rough estimate if tax not available
  const netMonthly = grossMonthly - taxAmount;
  const essentialExp = data.ef_monthly_essential_expenses || 0;
  const raContrib = data.ret_monthly_contribution || 0;
  const freeCashflow = netMonthly - essentialExp - raContrib;

  // ── Phased priorities ─────────────────────────────────────────────────────────
  function phaseItem(dot: string, name: string, note: string): string {
    return `<div style="display:flex;align-items:flex-start;gap:8px;padding:5px 0;border-bottom:1px solid rgba(10,26,20,.04);font-size:10.5px;color:#4D6459;line-height:1.4;">
      <span style="width:6px;height:6px;border-radius:50%;flex-shrink:0;margin-top:4px;background:${dot};display:inline-block;"></span>
      <div><div style="font-weight:600;color:#0A1A14;">${name}</div><div style="font-size:9px;color:#9AB0A8;margin-top:1px;">${note}</div></div>
    </div>`;
  }

  const phase1Items = [
    !data.will_exists ? phaseItem('#DC2626','Will — Step Zero','No cost · arranged through adviser · do this first') : null,
    ddNeed > 0 && ddPct < 20 ? phaseItem('#DC2626','Dread Disease Cover',`${Rn(ddNeed)} needed · zero or minimal cover in place`) : null,
    ipNeed > 0 && ipPct < 20 ? phaseItem('#DC2626','Income Protection',`${Rm(ipGap)} shortfall · household income severely exposed`) : null,
  ].filter(Boolean).join('');

  const phase2Items = [
    lcNeed > 0 && lcPct < 80 ? phaseItem('#D97706','Life Cover Top-Up',`${Rn(Math.max(0,lcNeed-lcHas))} gap · bond and dependants partially exposed`) : null,
    cdNeed > 0 && cdPct < 80 ? phaseItem('#D97706','Capital Disability Upgrade',`${Rn(Math.max(0,cdNeed-cdHas))} gap · existing cover under-covers lifestyle`) : null,
    retNeed > 0 && retGap > 0 ? phaseItem('#D97706','RA Contribution Increase',retAddlMonthly ? `Additional ${Rm(retAddlMonthly)} closes retirement gap over ${retYears} years` : `${retPct}% funded — increase contributions`) : null,
    ipNeed > 0 && ipPct >= 20 && ipPct < 80 ? phaseItem('#D97706','Income Protection Top-Up',`${Rm(ipGap)} shortfall to address`) : null,
  ].filter(Boolean).join('');

  const phase3Items = [
    phaseItem('#059669','TFSA — R 3 000/month','Tax-free savings · start as soon as budget allows'),
    phaseItem('#059669','Debt Acceleration','Reducing bond frees permanent cashflow'),
    phaseItem('#059669','Review &amp; Reassess','Annual review · adjust as income grows'),
  ].join('');

  // ── Benefit card builder ──────────────────────────────────────────────────────
  function bcBar(cls: 'r'|'a'|'g'): string {
    return `<div style="height:3px;background:${cls==='r'?'linear-gradient(90deg,#DC2626,#F87171)':cls==='a'?'linear-gradient(90deg,#D97706,#FBBF24)':'linear-gradient(90deg,#059669,#34D399)'};"></div>`;
  }

  function bcCard(opts: {
    pct: number; color: string; barCls: 'r'|'a'|'g';
    title: string; sub: string;
    has: number; need: number; unit: 'lump'|'monthly';
    gap: number; motivation?: string;
  }): string {
    const hasStr = opts.unit === 'monthly' ? Rm(opts.has) : Rn(opts.has);
    const needStr = opts.unit === 'monthly' ? Rm(opts.need) : Rn(opts.need);
    const gapStr = opts.unit === 'monthly' ? Rm(opts.gap) : Rn(opts.gap);
    const covered = opts.gap === 0;
    return `<div style="background:rgba(255,255,255,.85);backdrop-filter:blur(24px);border:1px solid rgba(255,255,255,.95);box-shadow:0 8px 32px rgba(10,26,20,.08),inset 0 1px 0 #fff;border-radius:20px;overflow:hidden;">
  ${bcBar(opts.barCls)}
  <div style="padding:17px 19px;display:flex;gap:13px;align-items:flex-start;">
    <div style="flex-shrink:0;">${ringBc(opts.pct, opts.color)}</div>
    <div style="flex:1;">
      <div style="font-size:12.5px;font-weight:700;color:#0A1A14;margin-bottom:2px;">${opts.title}</div>
      <div style="font-size:10px;color:#9AB0A8;line-height:1.55;margin-bottom:10px;">${opts.sub}</div>
      <div style="display:flex;gap:12px;margin-bottom:${opts.motivation ? '10px' : '0'};">
        <div><div style="font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#9AB0A8;margin-bottom:2px;">You Have</div><div style="font-size:13px;font-weight:800;font-variant-numeric:tabular-nums;color:#0A1A14;">${hasStr}</div></div>
        <div><div style="font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#9AB0A8;margin-bottom:2px;">You Need</div><div style="font-size:13px;font-weight:800;font-variant-numeric:tabular-nums;color:#0A1A14;">${needStr}</div></div>
        <div><div style="font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#9AB0A8;margin-bottom:2px;">${covered ? 'Status' : 'Gap'}</div><div style="font-size:13px;font-weight:800;font-variant-numeric:tabular-nums;color:${covered ? '#059669' : '#DC2626'};">${covered ? '✓ Covered' : gapStr}</div></div>
      </div>
      ${opts.motivation ? `<details><summary style="font-size:9.5px;color:#9AB0A8;cursor:pointer;list-style:none;margin-top:9px;display:flex;align-items:center;gap:4px;">&#9658; Calculation detail</summary><div style="margin-top:7px;padding:9px 11px;background:rgba(10,26,20,.03);border-radius:8px;font-size:10px;color:#4D6459;line-height:1.75;">${escapeHtml(opts.motivation)}</div></details>` : ''}
    </div>
  </div>
</div>`;
  }

  const benefitCards = [
    ddNeed > 0 ? bcCard({ pct: ddPct, color: pillarColor(ddPct), barCls: ddPct < 20 ? 'r' : ddPct < 80 ? 'a' : 'g', title: 'Dread Disease', sub: 'Lump sum on diagnosis of cancer, cardiac, or neurological event.', has: ddHas, need: ddNeed, unit: 'lump', gap: Math.max(0,ddNeed-ddHas), motivation: data.dd_system_motivation }) : '',
    ipNeed > 0 ? bcCard({ pct: ipPct, color: pillarColor(ipPct), barCls: ipPct < 20 ? 'r' : ipPct < 80 ? 'a' : 'g', title: 'Income Protection', sub: `Monthly benefit if illness or injury prevents you from working. Employer benefit: ${Rm(data.employer_group_ip_monthly||0)}.`, has: ipHas, need: ipNeed, unit: 'monthly', gap: ipGap, motivation: data.tip_system_motivation || data.pip_system_motivation }) : '',
    lcNeed > 0 ? bcCard({ pct: lcPct, color: pillarColor(lcPct), barCls: lcPct < 20 ? 'r' : lcPct < 80 ? 'a' : 'g', title: 'Life Cover', sub: 'Lump sum to your family on death — replaces income, settles bond, covers estate costs.', has: lcHas, need: lcNeed, unit: 'lump', gap: Math.max(0,lcNeed-lcHas), motivation: data.lc_system_motivation }) : '',
    cdNeed > 0 ? bcCard({ pct: cdPct, color: pillarColor(cdPct), barCls: cdPct < 20 ? 'r' : cdPct < 80 ? 'a' : 'g', title: 'Capital Disability', sub: 'Lump sum on permanent disability — clears all debt and funds lifestyle adaptation.', has: cdHas, need: cdNeed, unit: 'lump', gap: Math.max(0,cdNeed-cdHas), motivation: data.cd_system_motivation }) : '',
    estNeed > 0 ? bcCard({ pct: estPct, color: pillarColor(estPct), barCls: estPct >= 100 ? 'g' : estPct >= 50 ? 'a' : 'r', title: 'Estate Liquidity', sub: 'Cash available at death for executor fees and estate duty. No forced asset sales.', has: estHas, need: estNeed, unit: 'lump', gap: Math.max(0,estNeed-estHas), motivation: data.est_system_motivation }) : '',
    efNeedVal > 0 ? bcCard({ pct: efPct, color: pillarColor(efPct), barCls: efPct >= 100 ? 'g' : efPct >= 60 ? 'a' : 'r', title: 'Emergency Fund', sub: `${data.ef_months_target || 3} months of essential expenses as liquid savings — buffer against unexpected events.`, has: efHas, need: efNeedVal, unit: 'lump', gap: Math.max(0,efNeedVal-efHas), motivation: data.ef_system_motivation }) : '',
  ].filter(Boolean).join('\n');

  // ── TFSA opportunity cost ─────────────────────────────────────────────────────
  // Monthly figure = maxing the current SARS annual limit, spread evenly across the year.
  const tfsaAnnualLimit = SARS_CURRENT.tfsa_annual_limit;
  const tfsaLifetimeLimit = SARS_CURRENT.tfsa_lifetime_limit;
  const tfsaMonthly = Math.round(tfsaAnnualLimit / 12);
  const tfsaYears = retYears > 0 ? retYears : 27;
  const tfsaN = tfsaYears * 12;
  const nomRate = (data.ret_real_return_pct || 6) / 100 + 0.04; // real + CPI approx
  const rm12 = nomRate / 12;
  const fvTfsa = rm12 > 0 ? Math.round(tfsaMonthly * ((Math.pow(1 + rm12, tfsaN) - 1) / rm12) * (1 + rm12)) : tfsaMonthly * tfsaN;
  const fvTaxable = rm12 > 0 ? Math.round(tfsaMonthly * ((Math.pow(1 + rm12 * 0.82, tfsaN) - 1) / (rm12 * 0.82)) * (1 + rm12 * 0.82)) : tfsaMonthly * tfsaN;
  const tfsaTaxCost = Math.max(0, fvTfsa - fvTaxable);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>Financial Gap Analysis &mdash; ${escapeHtml(data.client_name) || 'Client'}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0;}
:root{
  --dark:#06120E;--dark2:#0C2018;--dark3:#0A1A14;
  --green:#059669;--green-b:#10B981;
  --gold:#C9A96E;--gold-b:#E2C48A;
  --amber:#D97706;--amber-b:#FBBF24;
  --red:#DC2626;--red-b:#F87171;
  --bg:#E8EDF0;
  --text:#0A1A14;--text2:#4D6459;--text3:#9AB0A8;
  --glass:rgba(255,255,255,0.82);
  --glass-border:rgba(255,255,255,0.95);
  --glass-shadow:0 8px 40px rgba(10,26,20,0.09),0 2px 8px rgba(10,26,20,0.05),inset 0 1px 0 rgba(255,255,255,1);
  --r:20px;
}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Helvetica Neue',Arial,sans-serif;background:var(--bg);color:var(--text);-webkit-font-smoothing:antialiased;min-height:100vh;}
.page{max-width:880px;margin:32px auto 64px;border-radius:10px;overflow:hidden;box-shadow:0 32px 96px rgba(6,18,14,.22),0 8px 24px rgba(6,18,14,.10);}
details summary{font-size:9.5px;color:var(--text3);cursor:pointer;list-style:none;margin-top:9px;display:flex;align-items:center;gap:4px;}
details summary::-webkit-details-marker{display:none;}
.sec{margin-bottom:32px;}
.sec-eye{font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:.16em;color:var(--text3);margin-bottom:14px;}
.pgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;}
.cgrid{display:grid;grid-template-columns:repeat(2,1fr);gap:11px;}
font-variant-numeric:tabular-nums;
@media print{.no-print{display:none!important;}body{background:#fff;}.page{box-shadow:none;margin:0;border-radius:0;}@page{margin:10mm 12mm;size:A4;}}
</style>
</head>
<body>

<svg width="0" height="0" style="position:absolute;overflow:hidden">
  <defs>
    <symbol id="bird" viewBox="0 0 110 80">
      <path d="M27,50C18,38,7,24,3,16C7,18,16,34,27,54Z" fill="#C9A96E"/>
      <path d="M27,50C18,38,7,24,3,16C5,16,10,22,16,32Z" fill="white" opacity=".2"/>
      <path d="M27,53C14,49,3,45,0,43C4,47,14,51,27,62Z" fill="#C9A96E" opacity=".82"/>
      <path d="M33,60C22,64,12,67,8,70C12,68,22,65,33,64Z" fill="#C9A96E" opacity=".65"/>
      <path d="M100,16L83,13C77,7,68,5,61,8C55,11,49,17,43,24C37,31,30,40,27,53C25,58,31,66,44,70C54,74,68,72,78,64C86,56,90,42,87,30C86,26,84,24,83,24Z" fill="#047857"/>
      <path d="M43,50C37,56,30,62,27,53C25,58,31,66,44,70C52,73,62,72,65,69C56,66,46,60,43,50Z" fill="black" opacity=".22"/>
      <path d="M83,13C77,7,68,5,61,8C57,10,53,14,50,19C60,13,74,12,84,20C87,23,87,29,87,30C89,24,87,17,83,13Z" fill="white" opacity=".2"/>
      <path d="M43,42C51,38,63,36,72,33L73,39C62,44,50,46,43,45Z" fill="#94A3A8" opacity=".88"/>
      <path d="M60,9C56,2,59,0,62,1C67,4,65,9,63,10Z" fill="#C9A96E"/>
      <path d="M83,13L100,16L83,24Z" fill="#C9A96E"/>
      <circle cx="73" cy="18" r="3.8" fill="white"/>
      <circle cx="73.5" cy="19" r="2" fill="#0B1912"/>
      <circle cx="72" cy="17.2" r="1" fill="white"/>
      <line x1="46" y1="70" x2="44" y2="77" stroke="#C9A96E" stroke-width="2" stroke-linecap="round"/>
      <line x1="44" y1="77" x2="38" y2="79" stroke="#C9A96E" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="44" y1="77" x2="44" y2="79" stroke="#C9A96E" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="44" y1="77" x2="50" y2="79" stroke="#C9A96E" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="60" y1="70" x2="62" y2="77" stroke="#C9A96E" stroke-width="2" stroke-linecap="round"/>
      <line x1="62" y1="77" x2="56" y2="79" stroke="#C9A96E" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="62" y1="77" x2="62" y2="79" stroke="#C9A96E" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="62" y1="77" x2="68" y2="79" stroke="#C9A96E" stroke-width="1.5" stroke-linecap="round"/>
    </symbol>
    <filter id="arc-glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="3" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <linearGradient id="arc-g" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#D97706"/>
      <stop offset="100%" stop-color="#FBBF24"/>
    </linearGradient>
  </defs>
</svg>

<button class="no-print" onclick="window.print()" style="position:fixed;top:20px;right:20px;z-index:100;background:#059669;color:#fff;border:none;padding:11px 26px;border-radius:10px;cursor:pointer;font-weight:700;font-size:13px;box-shadow:0 4px 20px rgba(5,150,105,.4);">&#8595; Save as PDF</button>

<div class="page">

<!-- ══ HEADER ══ -->
<div style="background:linear-gradient(160deg,#06120E 0%,#0C2018 55%,#06120E 100%);position:relative;overflow:hidden;">
  <div style="position:absolute;top:-80px;right:-60px;width:360px;height:360px;background:radial-gradient(circle,rgba(5,150,105,.13) 0%,transparent 65%);pointer-events:none;"></div>
  <div style="position:relative;padding:36px 48px 0;">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:32px;">
      <div style="display:flex;align-items:center;gap:13px;">
        <div style="width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;">
          <svg width="32" height="32" viewBox="0 0 110 80"><use href="#bird"/></svg>
        </div>
        <span style="font-size:16px;font-weight:700;letter-spacing:.1em;color:rgba(255,255,255,.88);">${bizName}</span>
      </div>
      <div style="text-align:right;">
        <div style="font-size:8.5px;font-weight:600;text-transform:uppercase;letter-spacing:.14em;color:rgba(255,255,255,.25);margin-bottom:4px;">Prepared by</div>
        <div style="font-size:13px;font-weight:600;color:rgba(255,255,255,.65);">${advName}</div>
        ${fspNum ? `<div style="font-size:10.5px;color:rgba(255,255,255,.28);margin-top:2px;">FSP ${fspNum}</div>` : ''}
      </div>
    </div>
  </div>
  <div style="height:1px;background:rgba(255,255,255,.07);margin:0 48px;"></div>
  <div style="padding:24px 48px 36px;">
    <div style="font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:.18em;color:#10B981;margin-bottom:9px;">Financial Gap Analysis</div>
    <div style="font-size:34px;font-weight:800;letter-spacing:-.035em;color:#fff;line-height:1.05;">${escapeHtml(data.client_name) || 'Client'}</div>
    <div style="display:flex;gap:18px;margin-top:8px;">
      ${clientAge ? `<span style="font-size:11px;color:rgba(255,255,255,.32);">Age ${clientAge}</span>` : ''}
      <span style="font-size:11px;color:rgba(255,255,255,.32);">${lifeStage}</span>
      <span style="font-size:11px;color:rgba(255,255,255,.32);">${date}</span>
    </div>
  </div>
</div>

${addressParts.length ? `<div style="background:rgba(5,150,105,.06);padding:9px 48px;font-size:10.5px;color:#4D6459;border-bottom:1px solid rgba(10,26,20,.05);">&#128205; ${addressParts.join(', ')}</div>` : ''}

<!-- ══ BODY ══ -->
<div style="background:#E8EDF0;padding:36px 40px 0;">

  <!-- WELLNESS RING -->
  <div style="background:linear-gradient(150deg,#06120E 0%,#0C2018 65%,#06120E 100%);border-radius:24px;padding:36px 40px 32px;position:relative;overflow:hidden;margin-bottom:32px;">
    <div style="position:absolute;top:-60px;right:-40px;width:300px;height:300px;background:radial-gradient(circle,rgba(5,150,105,.15) 0%,transparent 65%);pointer-events:none;"></div>
    <div style="font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:.18em;color:rgba(255,255,255,.25);margin-bottom:24px;position:relative;">Financial Wellness Score</div>
    <div style="display:flex;align-items:center;gap:44px;position:relative;">
      <div style="flex-shrink:0;">${ringLg(wellnessScore)}</div>
      <div style="flex:1;">
        <div style="font-size:54px;font-weight:800;letter-spacing:-.04em;color:#fff;line-height:1;margin-bottom:6px;"><em style="color:${wellnessColor};font-style:normal;">${wellnessScore}</em> <span style="font-size:24px;color:rgba(255,255,255,.25);letter-spacing:.02em;">/ 100</span></div>
        <div style="display:inline-flex;align-items:center;gap:6px;background:rgba(217,119,6,.14);border:1px solid rgba(217,119,6,.22);border-radius:30px;padding:4px 13px;font-size:10.5px;font-weight:700;color:#FCD34D;margin-bottom:5px;">
          <span style="width:6px;height:6px;border-radius:50%;background:#FCD34D;display:inline-block;"></span>${wellnessLabel}
        </div>
        <div style="font-size:11.5px;color:rgba(255,255,255,.4);line-height:1.75;margin-bottom:22px;">${
          wellnessScore < 40
            ? 'Critical gaps remain open. Priority action required on income protection and dread disease — these carry the highest probability of a claim at your life stage.'
            : wellnessScore < 60
            ? 'Developing stage. Key protection gaps identified. Addressing these in priority order will significantly improve your financial resilience.'
            : wellnessScore < 80
            ? 'Good progress. A few key areas still need attention to provide comprehensive financial protection.'
            : 'Excellent financial health. Your protection pillars are well covered.'
        }</div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:9px;">
          <div style="padding:11px 13px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07);border-radius:12px;">
            <div style="font-size:8px;font-weight:600;text-transform:uppercase;letter-spacing:.09em;margin-bottom:5px;color:rgba(255,255,255,.3);">Total Required</div>
            <div style="font-size:14px;font-weight:800;font-variant-numeric:tabular-nums;color:#fff;">${Rn((lcNeed||0)+(ddNeed||0)+(cdNeed||0)+(retNeed||0))}</div>
          </div>
          <div style="padding:11px 13px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07);border-radius:12px;">
            <div style="font-size:8px;font-weight:600;text-transform:uppercase;letter-spacing:.09em;margin-bottom:5px;color:rgba(52,211,153,.5);">In Place</div>
            <div style="font-size:14px;font-weight:800;font-variant-numeric:tabular-nums;color:#34D399;">${Rn((lcHas||0)+(ddHas||0)+(cdHas||0)+(retHave||0))}</div>
          </div>
          <div style="padding:11px 13px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07);border-radius:12px;">
            <div style="font-size:8px;font-weight:600;text-transform:uppercase;letter-spacing:.09em;margin-bottom:5px;color:rgba(248,113,113,.5);">Total Gap</div>
            <div style="font-size:14px;font-weight:800;font-variant-numeric:tabular-nums;color:#F87171;">${Rn(Math.max(0,(lcNeed-lcHas))+(Math.max(0,ddNeed-ddHas))+(Math.max(0,cdNeed-cdHas))+(retGap||0))}</div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- KEY FINDINGS -->
  ${findingsHtml ? `<div class="sec">
    <div class="sec-eye">Key Findings</div>
    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:9px;">${findingsHtml}</div>
  </div>` : ''}

  <!-- WILL — STEP ZERO -->
  ${!data.will_exists ? `<div class="sec">
    <div style="background:linear-gradient(135deg,#06120E 0%,#0C2018 100%);border-radius:20px;padding:28px 32px;position:relative;overflow:hidden;border:1px solid rgba(255,255,255,.06);">
      <div style="position:absolute;top:-30px;right:-30px;width:200px;height:200px;background:radial-gradient(circle,rgba(201,169,110,.10) 0%,transparent 65%);pointer-events:none;"></div>
      <div style="display:inline-flex;align-items:center;gap:8px;font-size:8.5px;font-weight:800;text-transform:uppercase;letter-spacing:.18em;color:#C9A96E;margin-bottom:14px;padding:4px 12px;background:rgba(201,169,110,.12);border:1px solid rgba(201,169,110,.2);border-radius:20px;">Step Zero</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:28px;position:relative;">
        <div>
          <div style="font-size:18px;font-weight:800;color:#fff;letter-spacing:-.02em;line-height:1.2;margin-bottom:12px;">Draft your will — before anything else.</div>
          <div style="font-size:11.5px;color:rgba(255,255,255,.45);line-height:1.8;">You do not currently have a valid will. This means that if you were to die today, your estate would be distributed according to the <strong style="color:rgba(255,255,255,.7);">Intestate Succession Act</strong> — not according to your wishes.</div>
          <div style="font-size:11.5px;color:rgba(255,255,255,.45);line-height:1.8;margin-top:10px;">A will costs nothing to draft through your adviser. It is the single highest-impact, zero-cost step in this entire plan.</div>
        </div>
        <div style="padding-left:28px;border-left:1px solid rgba(255,255,255,.07);">
          <div style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.13em;color:rgba(255,255,255,.28);margin-bottom:12px;">Without a will today</div>
          ${['Your estate follows intestate law, not your plan','Minor children\'s inheritance held by the state','No guardian nominated for your children','Estate winding up takes significantly longer'].map(s => `<div style="display:flex;align-items:flex-start;gap:9px;margin-bottom:9px;font-size:11px;color:rgba(255,255,255,.45);line-height:1.5;"><span style="color:#DC2626;font-size:12px;flex-shrink:0;margin-top:1px;font-weight:700;">✕</span><span>${s}</span></div>`).join('')}
          <div style="margin-top:14px;padding:10px 14px;background:rgba(5,150,105,.12);border-radius:10px;font-size:11px;font-weight:700;color:#059669;">&#10003; Your adviser will arrange this at no cost. Do it first.</div>
        </div>
      </div>
    </div>
  </div>` : ''}

  <!-- BUDGET & PRIORITISATION -->
  ${grossMonthly > 0 ? `<div class="sec">
    <div class="sec-eye">Budget &amp; Prioritisation</div>
    <div style="background:var(--glass);backdrop-filter:blur(24px) saturate(180%);border:1px solid rgba(255,255,255,.95);box-shadow:var(--glass-shadow);border-radius:var(--r);overflow:hidden;">
      <div style="display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid rgba(10,26,20,.07);">
        <div style="padding:24px 28px;">
          <div style="font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:.14em;color:#9AB0A8;margin-bottom:16px;">Available Monthly Resource</div>
          ${[
            ['Gross monthly income', Rn(grossMonthly), false],
            ['Tax &amp; UIF (est.)', '− ' + Rn(taxAmount), true],
            ['Net monthly income', Rn(netMonthly), false],
            ...(essentialExp > 0 ? [['Essential living expenses', '− ' + Rn(essentialExp), true]] : []),
            ...(raContrib > 0 ? [['Current RA contribution', '− ' + Rn(raContrib), true]] : []),
          ].map(([k,v,red]) => `<div style="display:flex;justify-content:space-between;align-items:baseline;padding:5px 0;border-bottom:1px solid rgba(10,26,20,.04);font-size:11px;color:#4D6459;"><span>${k}</span><span style="font-weight:700;color:${red ? '#DC2626' : '#0A1A14'};font-variant-numeric:tabular-nums;">${v}</span></div>`).join('')}
          ${freeCashflow >= 0 && essentialExp > 0 ? `<div style="display:flex;justify-content:space-between;align-items:baseline;padding:10px 0 0;margin-top:4px;border-top:2px solid rgba(10,26,20,.09);font-size:11px;"><span style="font-weight:700;color:#0A1A14;font-size:11.5px;">Free cashflow for cover</span><span style="font-size:17px;color:#059669;font-weight:800;font-variant-numeric:tabular-nums;">${Rn(freeCashflow)}</span></div>` : ''}
        </div>
        <div style="padding:24px 28px;background:linear-gradient(135deg,rgba(5,150,105,.05) 0%,rgba(5,150,105,.02) 100%);border-left:1px solid rgba(10,26,20,.07);">
          <div style="font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:.14em;color:#9AB0A8;margin-bottom:12px;">The Partridg3 Principle</div>
          <div style="font-size:11.5px;color:#4D6459;line-height:1.8;">Our obligation is <strong style="color:#0A1A14;">maximum protection per rand</strong> — not maximum cover at any cost. We identify the gaps that carry the greatest risk to your household, address those first within what you can genuinely afford, and build the rest in phases as your income grows.<br><br>A policy that stretches you financially gets cancelled when life gets harder. <strong style="color:#0A1A14;">The right plan is one you can sustain.</strong></div>
          <div style="margin-top:12px;padding:10px 14px;background:rgba(5,150,105,.08);border:1px solid rgba(5,150,105,.15);border-radius:10px;font-size:10.5px;font-weight:600;color:#059669;">&#10003;&nbsp; We will never recommend a solution that puts you in financial distress.</div>
        </div>
      </div>
      <div style="padding:24px 28px;">
        <div style="font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:.14em;color:#9AB0A8;margin-bottom:14px;">Phased Implementation Plan — by priority and affordability</div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;">
          <div style="border-radius:14px;overflow:hidden;">
            <div style="padding:10px 14px;font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:.12em;background:rgba(220,38,38,.1);color:#DC2626;">Phase 1 — Address Now</div>
            <div style="padding:10px 14px 12px;background:rgba(10,26,20,.025);border:1px solid rgba(10,26,20,.06);border-top:none;border-radius:0 0 14px 14px;">
              ${phase1Items || phaseItem('#DC2626','Review all critical gaps','Assess and address highest-risk exposures first')}
            </div>
          </div>
          <div style="border-radius:14px;overflow:hidden;">
            <div style="padding:10px 14px;font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:.12em;background:rgba(217,119,6,.1);color:#D97706;">Phase 2 — Within 6 Months</div>
            <div style="padding:10px 14px 12px;background:rgba(10,26,20,.025);border:1px solid rgba(10,26,20,.06);border-top:none;border-radius:0 0 14px 14px;">
              ${phase2Items || phaseItem('#D97706','Important gap review','Address remaining coverage shortfalls')}
            </div>
          </div>
          <div style="border-radius:14px;overflow:hidden;">
            <div style="padding:10px 14px;font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:.12em;background:rgba(5,150,105,.1);color:#059669;">Phase 3 — Wealth Building</div>
            <div style="padding:10px 14px 12px;background:rgba(10,26,20,.025);border:1px solid rgba(10,26,20,.06);border-top:none;border-radius:0 0 14px 14px;">
              ${phase3Items}
            </div>
          </div>
        </div>
      </div>
      <div style="padding:0 28px 20px;font-size:10px;color:#9AB0A8;line-height:1.7;">Premium quotations will be provided separately following a market comparison across providers. The order of priority above is based on statistical risk, household impact, and available budget — not product preference or commission.</div>
    </div>
  </div>` : ''}

  <!-- PILLAR GRID -->
  <div class="sec">
    <div class="sec-eye">Score by Pillar</div>
    <div class="pgrid">
      ${lcNeed > 0 ? `<div style="background:rgba(255,255,255,.85);backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.95);box-shadow:0 4px 16px rgba(10,26,20,.07),inset 0 1px 0 #fff;border-radius:15px;padding:13px;display:flex;align-items:center;gap:10px;">${ringSm(lcPct)}<div><div style="font-size:11px;font-weight:700;color:#0A1A14;">Life Cover</div><div style="font-size:9.5px;color:#9AB0A8;margin-top:2px;">${Rn(lcHas)} of ${Rn(lcNeed)}</div><div style="font-size:8.5px;font-weight:700;color:#9AB0A8;margin-top:4px;">Weight · 22%</div></div></div>` : ''}
      ${ipNeed > 0 ? `<div style="background:rgba(255,255,255,.85);backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.95);box-shadow:0 4px 16px rgba(10,26,20,.07),inset 0 1px 0 #fff;border-radius:15px;padding:13px;display:flex;align-items:center;gap:10px;">${ringSm(ipPct)}<div><div style="font-size:11px;font-weight:700;color:#0A1A14;">Income Protection</div><div style="font-size:9.5px;color:#9AB0A8;margin-top:2px;">${Rm(ipHas)} of ${Rm(ipNeed)}</div><div style="font-size:8.5px;font-weight:700;color:#9AB0A8;margin-top:4px;">Weight · 20%</div></div></div>` : ''}
      ${retNeed > 0 ? `<div style="background:rgba(255,255,255,.85);backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.95);box-shadow:0 4px 16px rgba(10,26,20,.07),inset 0 1px 0 #fff;border-radius:15px;padding:13px;display:flex;align-items:center;gap:10px;">${ringSm(retPct)}<div><div style="font-size:11px;font-weight:700;color:#0A1A14;">Retirement</div><div style="font-size:9.5px;color:#9AB0A8;margin-top:2px;">${Rn(retHave)} of ${Rn(retNeed)}</div><div style="font-size:8.5px;font-weight:700;color:#9AB0A8;margin-top:4px;">Weight · 15%</div></div></div>` : ''}
      ${ddNeed > 0 ? `<div style="background:rgba(255,255,255,.85);backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.95);box-shadow:0 4px 16px rgba(10,26,20,.07),inset 0 1px 0 #fff;border-radius:15px;padding:13px;display:flex;align-items:center;gap:10px;">${ringSm(ddPct)}<div><div style="font-size:11px;font-weight:700;color:#0A1A14;">Dread Disease</div><div style="font-size:9.5px;color:#9AB0A8;margin-top:2px;">${Rn(ddHas)} of ${Rn(ddNeed)}</div><div style="font-size:8.5px;font-weight:700;color:#9AB0A8;margin-top:4px;">Weight · 11%</div></div></div>` : ''}
      ${cdNeed > 0 ? `<div style="background:rgba(255,255,255,.85);backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.95);box-shadow:0 4px 16px rgba(10,26,20,.07),inset 0 1px 0 #fff;border-radius:15px;padding:13px;display:flex;align-items:center;gap:10px;">${ringSm(cdPct)}<div><div style="font-size:11px;font-weight:700;color:#0A1A14;">Capital Disability</div><div style="font-size:9.5px;color:#9AB0A8;margin-top:2px;">${Rn(cdHas)} of ${Rn(cdNeed)}</div><div style="font-size:8.5px;font-weight:700;color:#9AB0A8;margin-top:4px;">Weight · 9%</div></div></div>` : ''}
      ${efNeedVal > 0 ? `<div style="background:rgba(255,255,255,.85);backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.95);box-shadow:0 4px 16px rgba(10,26,20,.07),inset 0 1px 0 #fff;border-radius:15px;padding:13px;display:flex;align-items:center;gap:10px;">${ringSm(efPct)}<div><div style="font-size:11px;font-weight:700;color:#0A1A14;">Emergency Fund</div><div style="font-size:9.5px;color:#9AB0A8;margin-top:2px;">${Rn(efHas)} of ${Rn(efNeedVal)}</div><div style="font-size:8.5px;font-weight:700;color:#9AB0A8;margin-top:4px;">Weight · 8%</div></div></div>` : ''}
      ${estNeed > 0 ? `<div style="background:rgba(255,255,255,.85);backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.95);box-shadow:0 4px 16px rgba(10,26,20,.07),inset 0 1px 0 #fff;border-radius:15px;padding:13px;display:flex;align-items:center;gap:10px;">${ringSm(estPct,'#059669')}<div><div style="font-size:11px;font-weight:700;color:#0A1A14;">Estate Liquidity</div><div style="font-size:9.5px;color:#9AB0A8;margin-top:2px;">${Rn(estHas)} ${estPct>=100?'&gt; '+Rn(estNeed):'of '+Rn(estNeed)}</div><div style="font-size:8.5px;font-weight:700;color:#9AB0A8;margin-top:4px;">Weight · 6%</div></div></div>` : ''}
      <div style="background:rgba(255,255,255,.85);backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.95);box-shadow:0 4px 16px rgba(10,26,20,.07),inset 0 1px 0 #fff;border-radius:15px;padding:13px;display:flex;align-items:center;gap:10px;">${ringSm(willPct)}<div><div style="font-size:11px;font-weight:700;color:#0A1A14;">Will &amp; Testament</div><div style="font-size:9.5px;color:#9AB0A8;margin-top:2px;">${data.will_exists ? 'Valid will in place' : 'No valid will'}</div><div style="font-size:8.5px;font-weight:700;color:#9AB0A8;margin-top:4px;">Weight · 5%</div></div></div>
      <div style="background:rgba(255,255,255,.85);backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.95);box-shadow:0 4px 16px rgba(10,26,20,.07),inset 0 1px 0 #fff;border-radius:15px;padding:13px;display:flex;align-items:center;gap:10px;">${ringSm(funeralPct,'#059669')}<div><div style="font-size:11px;font-weight:700;color:#0A1A14;">Funeral Cover</div><div style="font-size:9.5px;color:#9AB0A8;margin-top:2px;">${funeralMembers.length > 0 ? funeralMembers.length + ' member' + (funeralMembers.length===1?'':'s') + ' covered' : 'Not captured'}</div><div style="font-size:8.5px;font-weight:700;color:#9AB0A8;margin-top:4px;">Weight · 4%</div></div></div>
    </div>
  </div>

  <!-- BENEFIT CARDS -->
  ${benefitCards ? `<div class="sec">
    <div class="sec-eye">Protection Gaps — Priority Order</div>
    <div class="cgrid">${benefitCards}</div>
  </div>` : ''}

  <!-- RETIREMENT -->
  ${retNeed > 0 ? `<div class="sec">
    <div class="sec-eye">Wealth &amp; Retirement</div>
    <div style="background:rgba(255,255,255,.85);backdrop-filter:blur(24px);border:1px solid rgba(255,255,255,.95);box-shadow:0 8px 32px rgba(10,26,20,.08),inset 0 1px 0 #fff;border-radius:var(--r);overflow:hidden;">
      <div style="height:3px;background:linear-gradient(90deg,#DC2626 0%,#D97706 50%,#FBBF24 100%);"></div>
      <div style="padding:20px 24px;display:flex;gap:22px;align-items:flex-start;">
        <div style="flex-shrink:0;display:flex;flex-direction:column;align-items:center;gap:5px;">
          ${ringRet(retPct)}
          <div style="font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:.09em;color:#9AB0A8;text-align:center;">${retYears > 0 ? retYears + ' yrs<br>to go' : 'At<br>retirement'}</div>
        </div>
        <div style="flex:1;">
          <div style="font-size:14px;font-weight:700;color:#0A1A14;margin-bottom:2px;">Retirement Capital</div>
          <div style="font-size:10.5px;color:#9AB0A8;line-height:1.6;margin-bottom:13px;">Capital required at age ${data.ret_retirement_age} to sustain ${data.ret_replacement_ratio}% of current income${retMonthlyIncome ? ` — ${Rm(retMonthlyIncome)}/year` : ''} at a ${data.ret_drawdown_rate}% sustainable drawdown rate.</div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin-bottom:12px;">
            <div style="padding:11px 13px;background:#F0FDF4;border-radius:11px;">
              <div style="font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;margin-bottom:3px;line-height:1.3;color:#059669;">Projected at ${data.ret_retirement_age}</div>
              <div style="font-size:14px;font-weight:800;font-variant-numeric:tabular-nums;color:#0A1A14;">${Rn(retHave)}</div>
            </div>
            <div style="padding:11px 13px;background:#EDE9FE;border-radius:11px;">
              <div style="font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;margin-bottom:3px;line-height:1.3;color:#7C3AED;">Capital Required</div>
              <div style="font-size:14px;font-weight:800;font-variant-numeric:tabular-nums;color:#0A1A14;">${Rn(retNeed)}</div>
            </div>
            <div style="padding:11px 13px;background:${retGap > 0 ? '#FEF2F2' : '#F0FDF4'};border-radius:11px;">
              <div style="font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;margin-bottom:3px;line-height:1.3;color:${retGap > 0 ? '#DC2626' : '#059669'};">${retGap > 0 ? 'Shortfall' : 'Status'}</div>
              <div style="font-size:14px;font-weight:800;font-variant-numeric:tabular-nums;color:${retGap > 0 ? '#DC2626' : '#059669'};">${retGap > 0 ? Rn(retGap) : '✓ On Track'}</div>
            </div>
          </div>
          ${retGap > 0 && retAddlMonthly ? `
          <div style="background:linear-gradient(135deg,#06120E 0%,#0C2018 100%);border-radius:12px;padding:20px 22px;margin-bottom:12px;">
            <div style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:rgba(255,255,255,.35);margin-bottom:12px;">What you must do to close the gap</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:14px;">
              <div>
                <div style="font-size:11px;color:rgba(255,255,255,.5);margin-bottom:4px;">Additional monthly saving needed</div>
                <div style="font-size:24px;font-weight:900;color:#fff;font-variant-numeric:tabular-nums;letter-spacing:-.02em;">${Rm(retAddlMonthly)}</div>
                <div style="font-size:10px;color:rgba(255,255,255,.35);margin-top:4px;">On top of existing ${Rm(data.ret_monthly_contribution||0)}${addlAsPct ? ' — ' + addlAsPct + '% of gross income' : ''}</div>
              </div>
              ${totalNewMonthly ? `<div>
                <div style="font-size:11px;color:rgba(255,255,255,.5);margin-bottom:4px;">Total monthly retirement saving</div>
                <div style="font-size:24px;font-weight:900;color:#34D399;font-variant-numeric:tabular-nums;letter-spacing:-.02em;">${Rm(totalNewMonthly)}</div>
                <div style="font-size:10px;color:rgba(255,255,255,.35);margin-top:4px;">Existing + recommended additional</div>
              </div>` : ''}
            </div>
            <div style="background:rgba(52,211,153,.08);border:1px solid rgba(52,211,153,.2);border-radius:8px;padding:10px 13px;font-size:10px;color:rgba(255,255,255,.6);line-height:1.7;">
              <strong style="color:#34D399;">RA tax advantage:</strong> Contributions are tax-deductible (up to 27.5% of income). SARS co-funds a portion of every rand you contribute. Your adviser will confirm the optimal RA vs TFSA allocation.
            </div>
          </div>` : ''}
          <div style="padding:11px 14px;background:rgba(5,150,105,.06);border:1px solid rgba(5,150,105,.12);border-radius:10px;">
            <div style="font-size:8px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#059669;margin-bottom:3px;">Adviser Note</div>
            <div style="font-size:10.5px;color:#4D6459;line-height:1.7;">${data.ret_adviser_notes || (retAddlMonthly ? `An additional ${Rm(retAddlMonthly)} to RA over ${retYears} years at ${data.ret_real_return_pct}% real return closes this gap entirely${retAdviserRec && retAdviserRec !== retAddlMonthly ? ` — adviser recommendation: ${Rm(retAdviserRec)}.` : '.'}` : 'Complete the retirement analysis for detailed projections and recommendations.')}</div>
          </div>
        </div>
      </div>
    </div>
  </div>` : ''}

  <!-- TFSA OPPORTUNITY COST -->
  <div class="sec">
    <div class="sec-eye">Savings &amp; Investments — Opportunity Cost</div>
    <div style="background:rgba(255,255,255,.88);backdrop-filter:blur(24px) saturate(180%);border:1px solid rgba(255,255,255,.95);box-shadow:var(--glass-shadow);border-radius:var(--r);overflow:hidden;">
      <div style="background:linear-gradient(135deg,#064E3B 0%,#065F46 100%);padding:24px 28px;display:flex;align-items:flex-start;justify-content:space-between;gap:20px;">
        <div>
          <div style="font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:.16em;color:rgba(255,255,255,.4);margin-bottom:7px;">Tax-Free Savings Account</div>
          <div style="font-size:20px;font-weight:800;color:#fff;letter-spacing:-.02em;line-height:1.15;margin-bottom:8px;">You could be giving away ${Rn(tfsaTaxCost)} in tax.</div>
          <div style="font-size:11.5px;color:rgba(255,255,255,.45);line-height:1.75;max-width:520px;">Every month without a TFSA is a contribution allowance you permanently lose. SARS allows ${Rn(tfsaMonthly)}/month (${Rn(tfsaAnnualLimit)}/year) completely tax-free — no income tax on interest, no dividend withholding tax, no capital gains tax, ever. That allowance does not roll over.</div>
        </div>
        <div style="flex-shrink:0;background:rgba(220,38,38,.2);border:1px solid rgba(220,38,38,.3);border-radius:20px;padding:5px 14px;font-size:10px;font-weight:700;color:#FCA5A5;white-space:nowrap;">Not started</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr auto 1fr;gap:0;padding:24px 28px;align-items:center;">
        <div>
          <div style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.12em;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid rgba(10,26,20,.07);color:#DC2626;">Without TFSA (taxable account)</div>
          ${[['Monthly investment',Rn(tfsaMonthly)],['Years invested (to retirement)',tfsaYears+' years'],['Growth rate (nominal)',(Math.round(nomRate*100))+'% p.a.'],['Tax drag on growth','~18% per year']].map(([k,v])=>`<div style="display:flex;justify-content:space-between;align-items:baseline;padding:5px 0;border-bottom:1px solid rgba(10,26,20,.04);font-size:11px;color:#4D6459;"><span>${k}</span><span style="font-weight:700;color:#0A1A14;font-variant-numeric:tabular-nums;">${v}</span></div>`).join('')}
          <div style="display:flex;justify-content:space-between;align-items:baseline;padding:9px 0 0;margin-top:4px;border-top:2px solid rgba(10,26,20,.08);font-size:11px;"><span style="font-weight:700;color:#0A1A14;font-size:11.5px;">Estimated value at retirement</span><span style="font-size:15px;font-weight:800;color:#DC2626;font-variant-numeric:tabular-nums;">${Rn(fvTaxable)}</span></div>
        </div>
        <div style="padding:0 20px;font-size:11px;font-weight:800;color:#9AB0A8;letter-spacing:.08em;">VS</div>
        <div>
          <div style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.12em;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid rgba(10,26,20,.07);color:#059669;">With TFSA (tax-free)</div>
          ${[['Monthly investment',Rn(tfsaMonthly)],['Years invested (to retirement)',tfsaYears+' years'],['Growth rate (nominal)',(Math.round(nomRate*100))+'% p.a.'],['Tax on growth','R 0']].map(([k,v])=>`<div style="display:flex;justify-content:space-between;align-items:baseline;padding:5px 0;border-bottom:1px solid rgba(10,26,20,.04);font-size:11px;color:#4D6459;"><span>${k}</span><span style="font-weight:700;color:${v==='R 0'?'#059669':'#0A1A14'};font-variant-numeric:tabular-nums;">${v}</span></div>`).join('')}
          <div style="display:flex;justify-content:space-between;align-items:baseline;padding:9px 0 0;margin-top:4px;border-top:2px solid rgba(10,26,20,.08);font-size:11px;"><span style="font-weight:700;color:#0A1A14;font-size:11.5px;">Estimated value at retirement</span><span style="font-size:15px;font-weight:800;color:#059669;font-variant-numeric:tabular-nums;">${Rn(fvTfsa)}</span></div>
        </div>
      </div>
      <div style="margin:0 28px;padding:16px 20px;background:linear-gradient(135deg,rgba(5,150,105,.08) 0%,rgba(5,150,105,.04) 100%);border:1px solid rgba(5,150,105,.15);border-radius:14px;display:flex;align-items:center;gap:18px;">
        <div style="font-size:28px;font-weight:800;color:#059669;letter-spacing:-.03em;flex-shrink:0;font-variant-numeric:tabular-nums;">${Rn(tfsaTaxCost)}</div>
        <div style="font-size:12px;color:#4D6459;line-height:1.65;">additional wealth from using the tax-free wrapper — money you would otherwise hand to SARS on growth you already earned.</div>
      </div>
      <div style="padding:20px 28px 24px;display:flex;flex-direction:column;gap:9px;">
        ${[
          ['#059669',`<strong>Annual limit:</strong> ${Rn(tfsaAnnualLimit)} (${Rn(tfsaMonthly)}/month). Unused allowance is permanently forfeited — it does not carry forward.`],
          ['#059669',`<strong>Lifetime limit:</strong> ${Rn(tfsaLifetimeLimit)} total contributions. At ${Rn(tfsaMonthly)}/month, the limit is reached in approximately ${Math.round(tfsaLifetimeLimit / tfsaMonthly / 12)} years.`],
          ['#059669','<strong>Tax treatment:</strong> Zero tax on interest, dividends, and capital gains — now and at retirement.'],
          ['#DC2626','<strong>Starting later costs more:</strong> Every year of delay permanently reduces your lifetime tax-free growth window.'],
        ].map(([dot,text])=>`<div style="display:flex;align-items:flex-start;gap:10px;font-size:11px;color:#4D6459;line-height:1.6;"><span style="width:7px;height:7px;border-radius:50%;flex-shrink:0;margin-top:5px;background:${dot};display:inline-block;"></span><span style="color:#0A1A14;">${text}</span></div>`).join('')}
      </div>
    </div>
  </div>

</div><!-- /body -->

<!-- CTA -->
<div style="background:#E8EDF0;padding:0 40px 0;">
  <div style="background:linear-gradient(150deg,#06120E 0%,#0C2018 60%,#06120E 100%);border-radius:22px;padding:28px 32px;display:flex;align-items:center;justify-content:space-between;gap:24px;position:relative;overflow:hidden;">
    <div style="position:absolute;inset:0;background:radial-gradient(ellipse 55% 90% at 88% 50%,rgba(5,150,105,.13) 0%,transparent 70%);pointer-events:none;"></div>
    <div style="flex:1;position:relative;">
      <div style="font-size:16px;font-weight:800;color:#fff;letter-spacing:-.02em;margin-bottom:5px;">Your solutions appointment is the next step.</div>
      <div style="font-size:11.5px;color:rgba(255,255,255,.38);line-height:1.65;">${
        data.adviser_executive_summary
          ? data.adviser_executive_summary
          : 'Your adviser will present tailored product recommendations and a phased implementation plan at your next appointment — closing the most critical gaps first within what you can genuinely afford.'
      }</div>
    </div>
    <div style="position:relative;text-align:right;padding-left:26px;border-left:1px solid rgba(255,255,255,.07);flex-shrink:0;">
      <div style="font-size:8.5px;text-transform:uppercase;letter-spacing:.11em;color:rgba(255,255,255,.25);margin-bottom:4px;">Adviser sign-off</div>
      <div style="font-size:13px;font-weight:700;color:rgba(255,255,255,.7);">${advName}</div>
      <div style="font-size:10px;color:rgba(255,255,255,.25);margin-top:2px;">${date}</div>
    </div>
  </div>
</div>

<div style="background:#E8EDF0;padding:24px 40px 0;">
  <div style="font-size:9px;color:#9AB0A8;line-height:1.9;border-top:1px solid rgba(10,26,20,.07);padding-top:16px;">
    <strong style="color:#4D6459;">Financial Advice Disclosure.</strong> This document constitutes financial advice as defined in the Financial Advisory and Intermediary Services Act, 37 of 2002 (FAIS Act). It has been prepared by <strong style="color:#4D6459;">${advName}</strong>, an authorised financial adviser${fspNum ? ` (FSP ${fspNum})` : ''}, who accepts full professional responsibility for the analysis, recommendations, and conclusions contained herein. ${bizName} is the financial planning platform through which this analysis was generated. Recommendations are appropriate to the client's financial situation, needs, objectives, and risk profile as established at the time of this engagement, in accordance with the FAIS General Code of Conduct (BN 80/2003), section 8. A Record of Advice (ROA) will be provided within five business days of the solutions appointment per BN 80/2003, section 9.${complianceOfficer ? ` Compliance Officer: <strong style="color:#4D6459;">${complianceOfficer}</strong>.` : ''}
  </div>
</div>
<div style="height:40px;background:#E8EDF0;"></div>

</div><!-- /page -->
</body>
</html>`;
}
