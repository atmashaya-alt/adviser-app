// Partridg3 Advice Engagement Record — a platform-side record that captures the
// context of an advice engagement and squarely allocates responsibility to the
// adviser and their FSP. It is NOT the FSP's statutory Record of Advice, which
// the adviser completes separately on the FSP's own templates.
//
// The system assembles every fact. The adviser confirms the engagement by
// SELECTING from pre-written statements (minimal typing) — the system never
// writes advice or reasoning.

import { supabase } from './supabase';

// ── need definitions ───────────────────────────────────────────────────────
type NeedDef = {
  key: string; label: string; monthly?: boolean;
  has: string; sysRec: string; advRec?: string; advMot?: string; sysMot?: string;
};
const NEEDS: NeedDef[] = [
  { key: 'life',    label: 'Life cover',         has: 'lc_existing_cover',           sysRec: 'lc_system_recommendation',  advRec: 'lc_adviser_recommendation',  advMot: 'lc_adviser_motivation',  sysMot: 'lc_system_motivation' },
  { key: 'dd',      label: 'Dread disease',      has: 'dd_existing_cover',           sysRec: 'dd_system_recommendation',  advRec: 'dd_adviser_recommendation',  advMot: 'dd_adviser_motivation',  sysMot: 'dd_system_motivation' },
  { key: 'cd',      label: 'Capital disability', has: 'cd_existing_cover',           sysRec: 'cd_system_recommendation',  advRec: 'cd_adviser_recommendation',  advMot: 'cd_adviser_motivation',  sysMot: 'cd_system_motivation' },
  { key: 'tip',     label: 'Temporary income protection', monthly: true, has: 'tip_existing_monthly_benefit', sysRec: 'tip_system_recommendation', advRec: 'tip_adviser_recommendation', advMot: 'tip_adviser_motivation', sysMot: 'tip_system_motivation' },
  { key: 'pip',     label: 'Permanent income protection', monthly: true, has: 'pip_existing_monthly_benefit', sysRec: 'pip_system_recommendation', advRec: 'pip_adviser_recommendation', advMot: 'pip_adviser_motivation', sysMot: 'pip_system_motivation' },
  { key: 'ret',     label: 'Retirement',         has: 'ret_fv_savings',              sysRec: 'ret_target_capital',        sysMot: 'ret_system_motivation' },
  { key: 'est',     label: 'Estate liquidity',   has: 'est_liquid_assets',           sysRec: 'est_total_settlement',      sysMot: 'est_system_motivation' },
  { key: 'ef',      label: 'Emergency fund',     has: 'ef_existing_liquid_savings',  sysRec: 'ef_system_recommendation',  advRec: 'ef_adviser_recommendation',  advMot: 'ef_adviser_motivation',  sysMot: 'ef_system_motivation' },
];
const PILLAR_LABEL: Record<string, string> = Object.fromEntries(NEEDS.map(n => [n.key, n.label]));
PILLAR_LABEL.ip = 'Income protection'; PILLAR_LABEL.funeral = 'Funeral cover';
PILLAR_LABEL.will = 'Will & Testament'; PILLAR_LABEL.sti = 'Short-term insurance'; PILLAR_LABEL.health = 'Health cover';

// ── assembled shape ────────────────────────────────────────────────────────
export type RoaNeed = {
  key: string; label: string; monthly: boolean;
  has: number; sysNeed: number; sysGap: number;
  advNeed: number | null; advGap: number | null; diff: boolean;
  sysMotivation: string;
};
export type RoaProduct = {
  pillar: string; label: string; provider: string; product: string;
  cover: string; premium: string; locked: boolean;
};
export type RoaQuote = {
  pillar: string; label: string; insurer: string; product: string;
  premium: number | null; cover: number | null;
  outcome: string; setAsideReason: string; notes: string; fileName: string;
};
export type RoaAssembled = {
  fnaId: string; saId: string;
  clientName: string; clientIdNumber: string;
  adviserId: string | null;
  fnaDate: string | null; disclosureDate: string | null;
  grossMonthlyIncome: number;
  execSummary: string;
  needs: RoaNeed[];
  priorities: { top: string[]; bottom: string[]; setBy: string | null; setAt: string | null };
  products: RoaProduct[];
  quotes: RoaQuote[];
  deferred: { key: string; label: string; reason: string }[];
  replacement: { detected: boolean; existing: string[] };
  affordability: { income: number; totalPremium: number; pct: number | null };
  assumptions: { label: string; value: string }[];
};

export type AdviserFields = Record<string, string>;

const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);

export async function assembleRoa(fnaId: string): Promise<RoaAssembled> {
  const { data: fna } = await supabase.from('fna_records').select('*').eq('id', fnaId).single();
  if (!fna) throw new Error('FNA record not found');
  const saId = fna.client_sa_id as string;

  const [{ data: cs }, { data: cmp }, { data: disc }, { data: pols }, { data: client }, { data: qs }] = await Promise.all([
    supabase.from('client_case_status').select('client_priorities, priorities_set_at, priorities_set_by').eq('sa_id_number', saId).maybeSingle(),
    supabase.from('fna_policy_comparisons').select('pillar, options, chosen_option_label, locked').eq('fna_id', fnaId).not('chosen_option_label', 'is', null).neq('chosen_option_label', ''),
    supabase.from('underwriting_disclosures').select('*').eq('fna_id', fnaId).maybeSingle(),
    supabase.from('policies').select('insurer, policy_type, policy_number, sum_assured, monthly_premium, status').eq('client_sa_id', saId),
    supabase.from('clients').select('full_name, sa_id_number, adviser_id, gross_monthly_income').eq('sa_id_number', saId).maybeSingle(),
    supabase.from('fna_quotes').select('pillar, insurer, product_name, monthly_premium, cover_amount, outcome, set_aside_reason, adviser_notes, file_name').eq('fna_id', fnaId).order('created_at', { ascending: true }),
  ]);

  const needs: RoaNeed[] = NEEDS.map(d => {
    const has = num(fna[d.has]);
    const sysNeed = num(fna[d.sysRec] ?? (d.key === 'ret' ? fna.ret_target_capital : 0));
    const advNeed = d.advRec != null && fna[d.advRec] != null ? num(fna[d.advRec]) : null;
    const sysGap = Math.max(0, sysNeed - has);
    const advGap = advNeed != null ? Math.max(0, advNeed - has) : null;
    return {
      key: d.key, label: d.label, monthly: !!d.monthly,
      has, sysNeed, sysGap, advNeed, advGap,
      diff: advNeed != null && Math.abs(advNeed - sysNeed) > 1,
      sysMotivation: (d.sysMot && fna[d.sysMot]) ? String(fna[d.sysMot]) : '',
    };
  }).filter(n => n.sysNeed > 0 || n.has > 0);

  const products: RoaProduct[] = (cmp ?? []).map((row: Record<string, unknown>) => {
    const opts = Array.isArray(row.options) ? row.options as Array<Record<string, unknown>> : [];
    const picked = opts.find(o => o.label === row.chosen_option_label) ?? {};
    return {
      pillar: String(row.pillar),
      label: PILLAR_LABEL[String(row.pillar)] ?? String(row.pillar),
      provider: String(picked.provider ?? ''),
      product: String(picked.product ?? row.chosen_option_label ?? ''),
      cover: String(picked.cover ?? ''),
      premium: String(picked.premium ?? ''),
      locked: !!row.locked,
    };
  });
  const productPillars = new Set(products.map(p => p.pillar));

  const quotes: RoaQuote[] = (qs ?? []).map((q: Record<string, unknown>) => ({
    pillar: String(q.pillar ?? ''),
    label: PILLAR_LABEL[String(q.pillar ?? '')] ?? String(q.pillar ?? '—'),
    insurer: String(q.insurer ?? ''),
    product: String(q.product_name ?? ''),
    premium: q.monthly_premium != null ? num(q.monthly_premium) : null,
    cover: q.cover_amount != null ? num(q.cover_amount) : null,
    outcome: String(q.outcome ?? 'CONSIDERED'),
    setAsideReason: String(q.set_aside_reason ?? ''),
    notes: String(q.adviser_notes ?? ''),
    fileName: String(q.file_name ?? ''),
  }));

  const cp = (cs?.client_priorities as { top?: string[]; bottom?: string[] } | null) ?? {};
  const priorities = {
    top: Array.isArray(cp.top) ? cp.top : [],
    bottom: Array.isArray(cp.bottom) ? cp.bottom : [],
    setBy: (cs?.priorities_set_by as string) ?? null,
    setAt: (cs?.priorities_set_at as string) ?? null,
  };

  const deferred: { key: string; label: string; reason: string }[] = [];
  for (const n of needs) {
    const gap = (n.advGap ?? n.sysGap);
    if (gap > 0 && !productPillars.has(n.key)) {
      deferred.push({ key: n.key, label: n.label, reason: priorities.bottom.includes(n.key) ? 'Client ranked "can wait"' : 'No product selected in this engagement' });
    }
  }

  const existing: string[] = [];
  (pols ?? []).forEach((p: Record<string, unknown>) => {
    if (String(p.status ?? '').toUpperCase() === 'ACTIVE') {
      existing.push([p.insurer, p.policy_type, p.policy_number].filter(Boolean).join(' · '));
    }
  });
  const discReplace = disc ? Object.entries(disc).some(([k, v]) =>
    /replac|cancel|surrender/i.test(k) && (v === true || (typeof v === 'string' && v.trim() !== ''))) : false;
  const replacement = { detected: existing.length > 0 || discReplace, existing };

  const income = num(fna.gross_monthly_income) || num(client?.gross_monthly_income);
  const totalPremium = products.reduce((s, p) => s + parseRand(p.premium), 0);
  const affordability = { income, totalPremium, pct: income > 0 ? Math.round((totalPremium / income) * 1000) / 10 : null };

  const assumptions = [
    { label: 'Expense / CPI inflation', value: '6.0% p.a. (calc-core default)' },
    { label: 'Education cost inflation', value: '9.0% p.a. (calc-core default)' },
    { label: 'Pre-retirement investment return', value: 'per FNA retirement inputs' },
    { label: 'Post-retirement drawdown rate', value: fna.ret_drawdown_rate != null ? `${(num(fna.ret_drawdown_rate) * (num(fna.ret_drawdown_rate) < 1 ? 100 : 1)).toFixed(1)}%` : '—' },
    { label: 'Income-replacement basis', value: 'finite-term annuity to selected age (not perpetuity)' },
  ];

  return {
    fnaId, saId,
    clientName: (fna.client_name as string) || (client?.full_name as string) || '',
    clientIdNumber: (client?.sa_id_number as string) || saId,
    adviserId: (client?.adviser_id as string) ?? null,
    fnaDate: fna.created_at as string ?? null,
    disclosureDate: (disc?.created_at as string) ?? null,
    grossMonthlyIncome: income,
    execSummary: (fna.adviser_executive_summary as string) || '',
    needs, priorities, products, quotes, deferred, replacement, affordability, assumptions,
  };
}

function parseRand(s: string): number {
  const m = String(s).replace(/[, ]/g, '').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

const fmtR = (n: number, monthly = false) =>
  n > 0 ? 'R ' + Math.round(n).toLocaleString('en-ZA') + (monthly ? '/mo' : '') : '—';

// ── adviser selections (canned; minimal typing) ───────────────────────────
export type AdviserSelection = {
  key: string;
  label: string;
  kind: 'single' | 'multi';
  options: { value: string; label: string }[];
  min?: number;
  note?: boolean;
};
const O = (...pairs: [string, string][]) => pairs.map(([value, label]) => ({ value, label }));

export function adviserSelections(a: RoaAssembled): AdviserSelection[] {
  const s: AdviserSelection[] = [
    { key: 'scope', label: 'Scope of this engagement', kind: 'single', note: true, options: O(
      ['full', 'Full financial needs analysis across the client’s risk and investment needs'],
      ['risk_only', 'Risk protection needs only (life, disability, dread disease, income protection)'],
      ['specific', 'Specific need(s) only, as requested by the client'],
      ['review', 'Review of existing cover and gaps only'],
    ) },
    { key: 'basis', label: 'Basis of the advice', kind: 'single', options: O(
      ['full_info', 'A completed FNA and the client’s disclosed information'],
      ['partial_info', 'A completed FNA; some information was outstanding and noted with the client'],
      ['restricted', 'Limited information at the client’s election (restricted advice)'],
    ) },
    { key: 'circumstances', label: 'Client circumstances assessed', kind: 'multi', min: 2, options: O(
      ['income', 'Income and expenses'],
      ['existing', 'Existing cover'],
      ['dependants', 'Dependants / family responsibilities'],
      ['debt_estate', 'Debt and estate position'],
      ['retirement', 'Retirement provision'],
      ['risk_tol', 'Risk tolerance discussed'],
      ['group', 'Employer / group benefits'],
    ) },
    { key: 'priorityUse', label: 'How the client’s priority ranking was used', kind: 'single', note: true, options: O(
      ['followed', 'Recommendations focus on the client’s top-ranked needs; lower-ranked needs deferred at the client’s election'],
      ['all', 'All identified needs addressed regardless of ranking'],
      ['adviser_differs', 'Client’s ranking noted; the adviser recommended a different order and explained why'],
    ) },
    { key: 'affordability', label: 'Affordability of the recommended premiums', kind: 'single', options: O(
      ['ok', 'Confirmed affordable and sustainable within the client’s budget'],
      ['upper', 'At the upper end of affordability; client accepts and will review'],
      ['below', 'Client elected cover below the recommended level for affordability'],
    ) },
    { key: 'remuneration', label: 'Adviser remuneration on this engagement', kind: 'single', options: O(
      ['commission', 'Commission as regulated, disclosed to the client'],
      ['fee', 'Advice fee, disclosed and agreed with the client'],
      ['both', 'Combination of commission and fee, disclosed to the client'],
      ['none', 'No remuneration on this engagement'],
    ) },
  ];

  for (const n of a.needs.filter(x => x.diff)) {
    s.push({ key: `diff.${n.key}`, label: `${n.label} — the adviser’s figure differs from the system because`, kind: 'single', note: true, options: O(
      ['circumstance', 'A client circumstance the system does not model'],
      ['conservative', 'A more conservative assessment for this client'],
      ['instruction', 'The client instructed a specific amount'],
      ['existing_treated', 'Existing cover was treated differently'],
    ) });
  }

  for (const p of a.products) {
    s.push({ key: `reason.${p.pillar}`, label: `Why ${p.provider || p.product} was recommended (${p.label})`, kind: 'multi', min: 1, note: true, options: O(
      ['premium', 'Most competitive premium for the required cover'],
      ['features', 'Product features / definitions best fit the client’s occupation and circumstances'],
      ['claims', 'Claims criteria most favourable to the client'],
      ['portability', 'Portability / continuation benefits'],
      ['only_provider', 'Only provider offering the required benefit structure'],
      ['client_pref', 'Client’s preference after the options were presented'],
      ['consolidation', 'Consolidation with the client’s existing provider'],
    ) });
  }

  for (const d of a.deferred) {
    s.push({ key: `defer.${d.key}`, label: `${d.label} — deferred because`, kind: 'single', options: O(
      ['cashflow', 'Client instructed to defer — cash flow'],
      ['not_priority', 'Client instructed to defer — not a current priority'],
      ['met_elsewhere', 'Need met by another recommendation in this plan'],
      ['out_of_scope', 'Outside the agreed scope — client referred / to be addressed separately'],
      ['declined', 'Client declined the advice after the risk was explained'],
    ) });
  }

  if (a.replacement.detected) {
    s.push({ key: 'replacement', label: 'Replacement — the adviser confirms', kind: 'multi', min: 5, note: true, options: O(
      ['compared', 'The existing product was compared feature-by-feature with the replacement'],
      ['waiting', 'The client was advised of new waiting periods and fresh underwriting'],
      ['giving_up', 'The client was advised of the benefits / values being given up'],
      ['could_retain', 'The client was advised they could retain the existing product'],
      ['not_remuneration', 'The replacement is not driven by the adviser’s remuneration'],
    ) });
  }

  s.push({ key: 'statutory', label: 'Statutory documents the adviser will complete on the FSP’s own templates', kind: 'multi', min: 2, options: O(
    ['roa', 'The FSP’s formal Record of Advice'],
    ['disclosures', 'The FSP’s statutory disclosure documents'],
    ['rroa', 'The FSP’s replacement Record of Advice where applicable'],
  ) });

  return s;
}

export function selValues(fields: AdviserFields, key: string): string[] {
  const v = (fields[key] || '').trim();
  return v ? v.split('|').filter(Boolean) : [];
}
export function selLabels(a: RoaAssembled, fields: AdviserFields, key: string): string[] {
  const spec = adviserSelections(a).find(x => x.key === key);
  if (!spec) return [];
  const chosen = new Set(selValues(fields, key));
  return spec.options.filter(o => chosen.has(o.value)).map(o => o.label);
}

// ── validation ─────────────────────────────────────────────────────────────
export function validateRoa(a: RoaAssembled, fields: AdviserFields): string[] {
  const blockers: string[] = [];
  if (a.products.length > 0 && a.quotes.length === 0) {
    blockers.push('No quotations uploaded — section A5 has no evidence. Upload them on the client’s Financial Profile.');
  }
  for (const spec of adviserSelections(a)) {
    const n = selValues(fields, spec.key).length;
    const need = spec.kind === 'single' ? 1 : (spec.min ?? 1);
    if (n < need) {
      blockers.push(spec.kind === 'single'
        ? `Choose an option: ${spec.label}`
        : `Select at least ${need}: ${spec.label} (${n} chosen)`);
    }
  }
  return blockers;
}

// ── document renderer ─────────────────────────────────────────────────────
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const para = (s: string) => esc(s).replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br>');
const dt = (v: string | null) => v ? new Date(v).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';

export function generateRoaHtml(
  a: RoaAssembled, fields: AdviserFields,
  ctx: { fspName: string; fspNumber: string; adviserName: string; repNumber: string },
): string {
  const today = new Date().toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' });
  const L = (key: string) => selLabels(a, fields, key);
  const one = (key: string) => L(key)[0] || '—';
  const list = (key: string) => {
    const xs = L(key);
    return xs.length ? `<ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">—</p>';
  };
  const noteOf = (key: string) => {
    const n = (fields[`${key}__note`] || '').trim();
    return n ? `<p class="note">Adviser note: ${para(n)}</p>` : '';
  };

  const needRows = a.needs.map(n => `<tr>
    <td>${esc(n.label)}</td>
    <td class="r">${fmtR(n.has, n.monthly)}</td>
    <td class="r">${fmtR(n.sysNeed, n.monthly)}</td>
    <td class="r">${fmtR(n.sysGap, n.monthly)}</td>
    <td class="r sage">${n.advNeed != null ? fmtR(n.advNeed, n.monthly) : '<em>= system</em>'}</td>
    <td class="r sage">${n.advGap != null ? fmtR(n.advGap, n.monthly) : fmtR(n.sysGap, n.monthly)}</td>
  </tr>`).join('');

  const diffRows = a.needs.filter(n => n.diff).map(n =>
    `<p><strong>${esc(n.label)}.</strong> ${esc(one(`diff.${n.key}`))}. ${noteOf(`diff.${n.key}`)}</p>`).join('')
    || '<p class="muted">No material differences from the system-assessed needs.</p>';

  const priosTop = a.priorities.top.map(k => PILLAR_LABEL[k] ?? k);
  const priosBot = a.priorities.bottom.map(k => PILLAR_LABEL[k] ?? k);

  const productBlocks = a.products.map(p => `
    <table class="grid mt">
      <tr><th colspan="2">${esc(p.label)} — recommended product</th></tr>
      <tr><td class="k">Provider &amp; product</td><td>${esc([p.provider, p.product].filter(Boolean).join(' · ')) || '—'}</td></tr>
      <tr><td class="k">Cover / benefit</td><td>${esc(p.cover) || '—'}</td></tr>
      <tr><td class="k">Premium</td><td>${esc(p.premium) || '—'}</td></tr>
    </table>
    <div class="adviser"><div class="tag">Adviser — reasons selected</div>${list(`reason.${p.pillar}`)}${noteOf(`reason.${p.pillar}`)}
      <p class="muted">The adviser’s full reasoning for this recommendation is recorded in the FSP’s formal Record of Advice.</p></div>
  `).join('') || '<p class="muted">No product recommendations were captured for this engagement.</p>';

  const deferredRows = a.deferred.map(d =>
    `<tr><td>${esc(d.label)}</td><td>${esc(d.reason)}</td><td>${esc(one(`defer.${d.key}`))}</td></tr>`).join('')
    || '<tr><td colspan="3" class="muted">No deferred needs recorded.</td></tr>';

  const assumptionRows = a.assumptions.map(x => `<tr><td class="k">${esc(x.label)}</td><td>${esc(x.value)}</td></tr>`).join('');

  const partB = a.replacement.detected ? `
    <div class="part"><span class="pk">Part B</span><h2>Replacement</h2></div>
    <div class="caution"><strong>Replacement identified.</strong> This engagement involves an existing product being replaced, reduced or surrendered. A replacement is not automatically in the client’s interest. The FSP’s formal replacement Record of Advice, with the full old-vs-new comparison, must be completed separately.</div>
    <h3>B1 &middot; Existing product(s)</h3>
    <ul>${a.replacement.existing.map(e => `<li>${esc(e)}</li>`).join('') || '<li>See the attached existing policy schedule(s) and the underwriting disclosure.</li>'}</ul>
    <h3>B2 &middot; Adviser confirmations</h3>
    ${list('replacement')}${noteOf('replacement')}
    <div class="decl">
      <p><strong>Client replacement acknowledgement.</strong> I confirm my adviser explained the replacement; that I am giving up benefits I cannot get back; that new waiting periods and underwriting apply; that the application could be declined or accepted on worse terms; that I was advised I could keep my existing product; and I instruct the replacement notwithstanding. I understand the formal replacement Record of Advice from my adviser is the binding document.</p>
      <div class="sig"><div><div class="ln"></div><span>Client signature</span></div><div><div class="ln"></div><span>Date</span></div></div>
    </div>
  ` : '';

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Advice Engagement Record — ${esc(a.clientName)}</title>
<style>
  @page{margin:18mm}
  body{font:13px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;color:#1A2E26;max-width:820px;margin:24px auto;padding:0 20px}
  h1{font-size:23px;margin:0 0 3px;color:#0D3326}
  h2{font-size:18px;color:#0D3326;margin:0}
  h3{font-size:15px;color:#0D3326;margin:26px 0 6px;border-bottom:1px solid #DCE2DE;padding-bottom:4px}
  .sub{color:#5B6B63;margin:0 0 16px}
  .part{margin:40px 0 14px;padding-top:16px;border-top:2px solid #0D3326;display:flex;gap:14px;align-items:baseline}
  .pk{font:12px/1 ui-monospace,monospace;letter-spacing:.2em;color:#0F6E4E;text-transform:uppercase}
  table.grid{width:100%;border-collapse:collapse;margin:12px 0;font-size:12.5px}
  table.grid th{background:#EEF4F0;text-align:left;padding:7px 9px;border:1px solid #DCE7E0;color:#0D3326;font-size:11.5px}
  table.grid td{padding:7px 9px;border:1px solid #DCE2DE;vertical-align:top}
  table.grid td.r{text-align:right;font-variant-numeric:tabular-nums}
  table.grid td.sage{background:#EEF4F0}
  table.grid td.k{color:#5B6B63;width:38%}
  .mt{margin-top:14px}
  .adviser{border:1px solid #DCE7E0;border-left:4px solid #0F6E4E;background:#EEF4F0;border-radius:6px;padding:12px 14px;margin:12px 0}
  .adviser .tag{font-weight:700;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:#0F6E4E;margin-bottom:4px}
  .adviser ul{margin:4px 0;padding-left:18px}
  .caution{border:1px solid #EAD3B4;border-left:4px solid #9A4B0B;background:#FBF1E4;border-radius:6px;padding:12px 14px;margin:12px 0;font-size:12.5px;color:#5A4326}
  .decl{border:1px solid #C4CEC8;border-radius:8px;padding:14px 16px;margin:14px 0}
  .decl ol{padding-left:18px}
  .sig{display:flex;gap:36px;margin-top:14px}
  .sig>div{flex:1}
  .sig .ln{border-bottom:1.5px solid #1A2E26;height:30px;margin-bottom:4px}
  .sig span{font-size:11px;color:#5B6B63}
  .muted{color:#5B6B63}
  .note{color:#5B6B63;font-size:12px;margin-top:4px}
  .kv{display:grid;grid-template-columns:230px 1fr;gap:6px 14px;margin:10px 0}
  .kv .l{color:#5B6B63}
  p{margin:8px 0}
  .foot{margin-top:44px;padding-top:14px;border-top:1px solid #DCE2DE;color:#5B6B63;font-size:11px}
</style></head><body>

<h1>Advice Engagement Record</h1>
<p class="sub">${esc(a.clientName)} &nbsp;&middot;&nbsp; ${esc(a.clientIdNumber)} &nbsp;&middot;&nbsp; ${today}</p>

<div class="caution">
  <p><strong>This is a Partridg3 platform record. It is not financial advice and it is not a Record of Advice.</strong> The advice, the recommendations and the financial planning are provided by ${esc(ctx.adviserName) || 'the adviser'} of ${esc(ctx.fspName) || 'the FSP'}${ctx.fspNumber ? ` (FSP ${esc(ctx.fspNumber)})` : ''}, an authorised Financial Services Provider regulated by the FSCA.</p>
  <p>The binding advice document is the FSP’s own formal Record of Advice, which the adviser completes separately on the FSP’s templates. This record supplements it; it does not replace it.</p>
  <p><strong>Partridg3 (Pty) Ltd is a technology platform only.</strong> Partridg3 is not a Financial Services Provider, is not the client’s adviser, gives no advice, recommends no product, and is absolved from all responsibility for the advice and the financial planning. Responsibility rests solely with the adviser and the FSP.</p>
</div>

<h3>A0 &middot; Identification</h3>
<div class="kv">
  <div class="l">Client</div><div>${esc(a.clientName)} (${esc(a.clientIdNumber)})</div>
  <div class="l">FSP (provides the advice)</div><div>${esc(ctx.fspName) || '—'}${ctx.fspNumber ? ` &middot; FSP ${esc(ctx.fspNumber)}` : ''}</div>
  <div class="l">Adviser</div><div>${esc(ctx.adviserName) || '—'}${ctx.repNumber ? ` &middot; Rep ${esc(ctx.repNumber)}` : ''}</div>
  <div class="l">Date</div><div>${today}</div>
</div>

<h3>A1 &middot; Engagement</h3>
<div class="kv">
  <div class="l">Scope</div><div>${esc(one('scope'))}</div>
  <div class="l">Basis of advice</div><div>${esc(one('basis'))}</div>
  <div class="l">FNA intake</div><div>${dt(a.fnaDate)}</div>
  <div class="l">Disclosure form</div><div>${dt(a.disclosureDate)}</div>
</div>
${noteOf('scope')}
<div class="adviser"><div class="tag">Adviser — client circumstances assessed</div>${list('circumstances')}</div>

<h3>A2 &middot; Role of the Partridg3 system</h3>
<div class="caution">The platform provided calculation tools and comparison layouts used in preparing the advice. These are aids to the adviser’s own analysis — they are not advice, and they are not an automated advice process. Every figure the system generated is an estimate from standard assumptions and the client’s disclosed information; the adviser has independently reviewed each figure. The needs identified, products considered, products recommended and the reasons for them are the adviser’s own and are recorded in full in the FSP’s Record of Advice.</div>
<table class="grid"><tr><th>Assumption</th><th>Value</th></tr>${assumptionRows}</table>

<h3>A3 &middot; Financial needs analysis summary</h3>
<table class="grid">
  <tr><th>Need</th><th class="r">In place</th><th class="r">System need</th><th class="r">System gap</th><th class="r">Adviser need</th><th class="r">Adviser gap</th></tr>
  ${needRows}
</table>
<div class="adviser"><div class="tag">Adviser — material differences</div>${diffRows}</div>

<h3>A4 &middot; The client’s own prioritisation</h3>
<div class="kv">
  <div class="l">Close first (client)</div><div>${priosTop.map(esc).join(', ') || '—'}</div>
  <div class="l">Can wait (client)</div><div>${priosBot.map(esc).join(', ') || '—'}</div>
  <div class="l">Ranking captured</div><div>${dt(a.priorities.setAt)}${a.priorities.setBy ? ` &middot; by ${esc(a.priorities.setBy.toLowerCase())}` : ''}</div>
  <div class="l">How the ranking was used</div><div>${esc(one('priorityUse'))}</div>
</div>
${noteOf('priorityUse')}

<h3>A5 &middot; Products &amp; options considered</h3>
${a.quotes.length ? `<table class="grid">
  <tr><th>Need</th><th>Insurer &amp; product</th><th class="r">Premium</th><th class="r">Cover</th><th>Outcome</th><th>If set aside — reason</th></tr>
  ${a.quotes.map(q => `<tr>
    <td>${esc(q.label)}</td>
    <td>${esc([q.insurer, q.product].filter(Boolean).join(' · ')) || '—'}</td>
    <td class="r">${q.premium ? fmtR(q.premium, true) : '—'}</td>
    <td class="r">${q.cover ? fmtR(q.cover) : '—'}</td>
    <td>${esc(({ CONSIDERED: 'Considered', RECOMMENDED: 'Recommended', SET_ASIDE: 'Set aside' } as Record<string, string>)[q.outcome] || q.outcome)}</td>
    <td>${esc(q.setAsideReason)}</td>
  </tr>`).join('')}
</table>
<p class="muted">${a.quotes.length} quotation${a.quotes.length !== 1 ? 's' : ''} on file for this engagement.</p>`
: '<p class="muted">No quotations uploaded for this engagement — attach the quotation comparison(s).</p>'}

<h3>A6 &middot; Recommendation &amp; reasons selected</h3>
${productBlocks}
<div class="adviser"><div class="tag">Adviser — overall effect</div><p>Total new premium recommended: <strong>${fmtR(a.affordability.totalPremium, true)}</strong>${a.affordability.pct != null ? ` (approx. ${a.affordability.pct}% of gross monthly income)` : ''}.</p></div>

<h3>A7 &middot; Affordability</h3>
<div class="kv">
  <div class="l">Gross monthly income</div><div>${fmtR(a.grossMonthlyIncome, true)}</div>
  <div class="l">New premium recommended</div><div>${fmtR(a.affordability.totalPremium, true)}</div>
  <div class="l">As % of gross income</div><div>${a.affordability.pct != null ? a.affordability.pct + '%' : '—'}</div>
  <div class="l">Adviser confirms</div><div>${esc(one('affordability'))}</div>
</div>

<h3>A8 &middot; Needs deferred</h3>
<table class="grid"><tr><th>Need</th><th>Context</th><th>Deferred because</th></tr>${deferredRows}</table>

<h3>A9 &middot; Remuneration</h3>
<div class="kv"><div class="l">Adviser remuneration</div><div>${esc(one('remuneration'))}</div></div>
<p class="muted">Product charges are set out in the provider quotation(s). The client pays no fee to Partridg3; any platform licence fee is paid by the FSP and does not vary with the product, provider or premium recommended. The FSP’s Record of Advice contains the full remuneration and conflict-of-interest disclosure.</p>

<h3>A10 &middot; Documents the adviser will complete on the FSP’s templates</h3>
${list('statutory')}

<h3>A11 &middot; Client acknowledgement</h3>
<div class="decl"><ol>
  <li>I understand Partridg3 is a technology platform and is <strong>not my adviser</strong> and gives no financial advice.</li>
  <li>The advice and the financial planning are given by my adviser, as a representative of the FSP named above.</li>
  <li>My adviser — not the platform — explained the advice and the reasons for it, and I had the opportunity to ask questions.</li>
  <li>I understand the <strong>binding advice document is the FSP’s formal Record of Advice</strong>; this platform record supplements it.</li>
  <li>The information I gave my adviser is accurate and complete; incomplete or inaccurate information can make the advice unsuitable.</li>
  <li>I understand the consequences of any need I have chosen to defer, as recorded in A8.</li>
</ol>
<div class="sig"><div><div class="ln"></div><span>Client signature</span></div><div><div class="ln"></div><span>Date &amp; place</span></div></div></div>

<h3>A12 &middot; Adviser declaration</h3>
<div class="decl"><ol>
  <li>I am authorised for the relevant product categories and gave this advice within my mandate.</li>
  <li>I personally conducted the needs analysis and the product analysis and exercised my own professional judgement on every need, figure and recommendation.</li>
  <li>I used the Partridg3 platform as an analysis aid only — not as an automated advice process, and not to avoid work the client’s circumstances required.</li>
  <li>I have completed, or will complete, the FSP’s formal Record of Advice and statutory disclosures on the FSP’s own templates; that is the binding advice document.</li>
  <li>I do not rely on Partridg3 for the advice, and I do not pass responsibility for the advice or the financial planning to Partridg3.</li>
  <li>I and my FSP retain sole responsibility for the advice and the planning. This record is complete and accurate and will be retained as required by law.</li>
</ol>
<div class="sig"><div><div class="ln"></div><span>${esc(ctx.adviserName)}${ctx.repNumber ? ' &middot; Rep ' + esc(ctx.repNumber) : ''}</span></div><div><div class="ln"></div><span>Date</span></div></div></div>

${partB}

<div class="foot">Generated ${today} &middot; Partridg3 Advice Engagement Record &middot; supplements, and does not replace, the FSP’s statutory Record of Advice. Retain with the FNA, disclosure form, priority ranking, quotations and the FSP’s Record of Advice for this engagement.</div>
</body></html>`;
}
