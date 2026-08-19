import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Row } from './shared';
import {
  analyseWrapperSuitability,
  generateSuitabilityNarrative,
  RISK_LABELS,
  WRAPPER_META,
  PURPOSE_LABELS,
  SOURCE_LABELS,
  type RiskCategory,
  type WrapperType,
  type SuitabilityResult,
} from '../../lib/investmentHelpers';
import { SARS_CURRENT, type TaxParams } from '../../lib/fnaCalc';
import type { Client, InvestmentProfile, InvestmentRec, InvChangeLog, FnaRecord } from './types';

interface InvestmentTabProps {
  saId: string;
  client: Client;
  invProfile: InvestmentProfile | null;
  initialInvRec: InvestmentRec;
  initialInvLog: InvChangeLog[];
  fnaRecord: FnaRecord | null;
  invDisclosure: { inv_fatca_us_person: boolean | null; inv_crs_other_residency: boolean | null } | null;
}

export default function InvestmentTab({ saId, client, invProfile, initialInvRec, initialInvLog, fnaRecord, invDisclosure }: InvestmentTabProps) {
  const [invRec,        setInvRec]       = useState<InvestmentRec>(initialInvRec);
  const [invLog,        setInvLog]       = useState<InvChangeLog[]>(initialInvLog);
  const [invSaving,     setInvSaving]    = useState(false);
  const [invSaved,      setInvSaved]     = useState(false);
  const [invDirty,      setInvDirty]     = useState(false);
  const [invNarrativeDraft, setInvNarrativeDraft] = useState(initialInvRec.rationale || '');
  const [suitability,   setSuitability]  = useState<SuitabilityResult | null>(null);
  const [taxParams,     setTaxParams]    = useState<TaxParams>(SARS_CURRENT);

  // SARS_CURRENT is the hardwired default; a live tax_parameters row (most
  // recent by effective_date) overrides it if present — same pattern as
  // FNAWizard.tsx, so this never drifts from the same source of truth.
  useEffect(() => {
    supabase.from('tax_parameters')
      .select('*')
      .order('effective_date', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data: tp }) => {
        if (tp && !(tp as TaxParams).notes?.includes('PLACEHOLDER')) {
          setTaxParams(tp as unknown as TaxParams);
        }
      });
  }, []);

  async function saveInvestmentRec(status: 'DRAFT' | 'CONFIRMED') {
    if (!saId || !invRec.wrapper) return;
    setInvSaving(true);

    const { data: { user } } = await supabase.auth.getUser();
    const payload: Record<string, unknown> = {
      sa_id_number: saId,
      wrapper: invRec.wrapper,
      wrapper_detail: invRec.wrapper_detail || WRAPPER_META[invRec.wrapper]?.label || '',
      rationale: invNarrativeDraft,
      status,
      adviser_id: user?.id,
      updated_at: new Date().toISOString(),
      suggested_wrapper: invRec.suggested_wrapper,
      suggested_rationale: invRec.suggested_rationale,
      profile_id: invProfile?.id || null,
    };

    let savedId = invRec.id;
    if (invRec.id) {
      await supabase.from('investment_recommendations').update(payload).eq('id', invRec.id);
    } else {
      const { data } = await supabase.from('investment_recommendations').insert(payload).select().single();
      savedId = data?.id;
    }

    await supabase.from('investment_change_log').insert({
      sa_id_number: saId,
      changed_by: 'ADVISER',
      changed_by_id: user?.id,
      entity_type: 'RECOMMENDATION',
      entity_id: savedId,
      change_summary: `Adviser ${status === 'CONFIRMED' ? 'confirmed' : 'drafted'} ${WRAPPER_META[invRec.wrapper]?.label || invRec.wrapper} recommendation`,
      snapshot: payload,
    });

    const { data: freshLog } = await supabase.from('investment_change_log').select('*').eq('sa_id_number', saId).order('logged_at', { ascending: false }).limit(20);
    if (freshLog) setInvLog(freshLog as InvChangeLog[]);

    setInvRec(r => ({ ...r, id: savedId, status, rationale: invNarrativeDraft }));
    setInvDirty(false);
    setInvSaved(true);
    setInvSaving(false);
  }

  function autoSuggest() {
    if (!invProfile) return;
    const riskCategory = (invProfile.risk_category || 'MODERATE') as RiskCategory;
    const termYears = invProfile.investment_term_years || 5;
    const purpose = invProfile.investment_purpose || '';
    const taxBracket = invProfile.estimated_tax_bracket || 26;
    const amountType = invProfile.amount_type || 'LUMP_SUM';
    const amount = invProfile.investment_amount || 0;

    const result = analyseWrapperSuitability({
      riskCategory, termYears, purpose, taxBracket, amountType,
      investmentAmount: amount,
      grossMonthlyIncome: fnaRecord?.gross_monthly_income || 0,
      existingTfsaLifetimeUsed: fnaRecord?.inv_tfsa_lifetime_used || 0,
      existingRaAnnualContribution: fnaRecord?.tax_ra_annual_contribution || 0,
      emergencyFundLiquidSavings: fnaRecord?.ef_existing_liquid_savings || 0,
      emergencyFundMonthlyExpenses: fnaRecord?.ef_monthly_essential_expenses || 0,
      emergencyFundMonthsTarget: fnaRecord?.ef_months_target || 0,
      fatcaUsPerson: !!invDisclosure?.inv_fatca_us_person,
      crsOtherResidency: !!invDisclosure?.inv_crs_other_residency,
      taxParams,
    });
    setSuitability(result);

    const wrapper = result.secondary ? 'COMBINATION' : result.primary;
    const narrative = generateSuitabilityNarrative({
      clientName: client?.full_name || 'Client',
      result,
      riskLabel: RISK_LABELS[riskCategory]?.label || 'Moderate',
      taxBracket, termYears, amountType, amount,
      purposeLabel: PURPOSE_LABELS[purpose] || 'investment goal',
      targetedReturn: invProfile.targeted_return || 'CPI+4%',
    });
    setInvRec(r => ({ ...r, wrapper, wrapper_detail: WRAPPER_META[wrapper]?.label || '', suggested_wrapper: wrapper, suggested_rationale: narrative }));
    setInvNarrativeDraft(narrative);
    setInvDirty(true);
    setInvSaved(false);
  }

  return (
    <div className="space-y-3">
      {/* Client risk profile summary */}
      {invProfile ? (
        <div className="card p-4">
          <div className="label mb-3">Client Risk Profile</div>
          {invProfile.risk_category ? (
            <>
              <div className="flex items-center justify-between mb-2">
                <div>
                  <div className="text-white font-bold text-base">
                    {RISK_LABELS[invProfile.risk_category]?.label || invProfile.risk_category}
                  </div>
                  <div className="text-[#4A6B5E] text-xs mt-0.5">Score: {invProfile.risk_score}/100</div>
                </div>
                <div
                  className="w-12 h-12 rounded-full flex items-center justify-center font-bold text-white text-sm"
                  style={{ background: RISK_LABELS[invProfile.risk_category]?.color || '#059669' }}
                >
                  {invProfile.risk_score}
                </div>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#2D4A3E]">
                <div
                  className="h-1.5 rounded-full"
                  style={{
                    width: `${invProfile.risk_score}%`,
                    background: RISK_LABELS[invProfile.risk_category]?.color || '#059669',
                  }}
                />
              </div>
            </>
          ) : (
            <div className="text-[#4A6B5E] text-xs italic">Risk questionnaire not yet completed by client</div>
          )}
          <div className="mt-3 pt-3 border-t border-[#2D4A3E] space-y-0">
            <Row label="Purpose"       value={PURPOSE_LABELS[invProfile.investment_purpose || ''] || invProfile.investment_purpose} />
            <Row label="Term"          value={invProfile.investment_term_years ? `${invProfile.investment_term_years} years` : null} />
            <Row label="Target Return" value={invProfile.targeted_return} />
            <Row label="Amount"        value={invProfile.investment_amount ? `R${Number(invProfile.investment_amount).toLocaleString('en-ZA')} ${invProfile.amount_type === 'LUMP_SUM' ? '(lump sum)' : `/${(invProfile.recurring_frequency || 'month').toLowerCase()}`}` : null} />
            <Row label="Tax Bracket"   value={invProfile.estimated_tax_bracket ? `${invProfile.estimated_tax_bracket}%` : null} />
            <Row label="Source"        value={SOURCE_LABELS[invProfile.source_of_funds || ''] || invProfile.source_of_funds} />
          </div>
        </div>
      ) : (
        <div className="card p-4">
          <div className="label mb-2">Client Risk Profile</div>
          <div className="text-[#4A6B5E] text-xs italic">Client has not yet completed their investment profile on Covey.</div>
        </div>
      )}

      {/* Auto-suggest */}
      {invProfile && invProfile.risk_category && (
        <button
          onClick={autoSuggest}
          className="w-full py-3 rounded-xl text-xs font-bold border border-[#059669] text-[#34D399] hover:bg-[#05966920] transition-colors"
        >
          ⚡ Run suitability analysis
        </button>
      )}

      {/* Suitability breakdown — every wrapper considered, not just the winner */}
      {suitability && (
        <div className="card p-4">
          <div className="label mb-3">Suitability Breakdown</div>
          <div className="space-y-2">
            {suitability.verdicts.map(v => {
              const meta = WRAPPER_META[v.wrapper];
              const style = v.verdict === 'SUITABLE'
                ? { bg: 'rgba(52,211,153,0.08)', border: 'rgba(52,211,153,0.3)', color: '#34D399', label: 'Suitable' }
                : v.verdict === 'CONSIDER'
                ? { bg: 'rgba(201,169,110,0.08)', border: 'rgba(201,169,110,0.3)', color: '#C9A96E', label: 'Consider' }
                : { bg: 'rgba(239,68,68,0.06)', border: 'rgba(239,68,68,0.2)', color: '#F87171', label: 'Not suitable' };
              return (
                <div key={v.wrapper} className="rounded-xl p-3" style={{ background: style.bg, border: `1px solid ${style.border}` }}>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-white">{meta.icon} {meta.label}</span>
                    <span className="text-[10px] font-bold uppercase" style={{ color: style.color }}>{style.label}</span>
                  </div>
                  <ul className="text-[11px] text-[#8FA69B] space-y-1 leading-relaxed">
                    {v.reasons.map((r, i) => <li key={i}>• {r}</li>)}
                  </ul>
                </div>
              );
            })}
          </div>
          {suitability.flags.length > 0 && (
            <div className="mt-3 pt-3 border-t border-[#2D4A3E] space-y-2">
              {suitability.flags.map((f, i) => (
                <div key={i} className="text-[11px] text-amber-300 bg-amber-900/20 rounded-lg px-3 py-2 leading-relaxed">⚠ {f}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Wrapper selector */}
      <div className="card p-4">
        <div className="label mb-3">Select Investment Wrapper</div>
        <div className="space-y-2">
          {(Object.entries(WRAPPER_META) as [WrapperType, { label: string; icon: string; color: string }][]).map(([key, meta]) => {
            const isSelected = invRec.wrapper === key;
            const isSuggested = invRec.suggested_wrapper === key;
            return (
              <button
                key={key}
                onClick={() => {
                  setInvRec(r => ({ ...r, wrapper: key, wrapper_detail: meta.label }));
                  setInvDirty(true);
                  setInvSaved(false);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors"
                style={{
                  background: isSelected ? meta.color + '25' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${isSelected ? meta.color + '80' : '#2D4A3E'}`,
                }}
              >
                <span className="text-xl">{meta.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className={`text-xs font-semibold ${isSelected ? 'text-white' : 'text-[#4A6B5E]'}`}>{meta.label}</div>
                  {isSuggested && (
                    <div className="text-[10px] text-[#34D399] font-medium mt-0.5">⚡ System suggested</div>
                  )}
                </div>
                {isSelected && (
                  <div className="w-4 h-4 rounded-full bg-[#059669] flex items-center justify-center text-[8px] text-white font-bold">✓</div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Rationale / narrative */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="label">Adviser Rationale</div>
          <span className="text-[10px] text-[#4A6B5E]">Visible on client's Covey + FNA</span>
        </div>
        <textarea
          rows={10}
          className="w-full bg-[#1A2E26] border border-[#2D4A3E] rounded-xl px-3 py-3 text-xs text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669] resize-none leading-relaxed"
          placeholder="Select a wrapper and use ⚡ Auto-suggest to generate the narrative, or write your own…"
          value={invNarrativeDraft}
          onChange={e => {
            setInvNarrativeDraft(e.target.value);
            setInvDirty(true);
            setInvSaved(false);
          }}
        />
        <div className="flex gap-2 mt-3">
          <button
            onClick={() => saveInvestmentRec('DRAFT')}
            disabled={!invDirty || invSaving || !invRec.wrapper}
            className="flex-1 py-2.5 rounded-xl text-xs font-bold border border-[#2D4A3E] text-[#4A6B5E] hover:border-[#059669] hover:text-white transition-colors disabled:opacity-40"
          >
            {invSaving ? 'Saving…' : 'Save as Draft'}
          </button>
          <button
            onClick={() => saveInvestmentRec('CONFIRMED')}
            disabled={invSaving || !invRec.wrapper || !invNarrativeDraft.trim()}
            className="flex-1 py-2.5 rounded-xl text-xs font-bold bg-[#059669] text-white hover:bg-[#047857] transition-colors disabled:opacity-40"
          >
            {invSaving ? '…' : invSaved && invRec.status === 'CONFIRMED' ? '✓ Confirmed' : 'Confirm Recommendation'}
          </button>
        </div>
      </div>

      {/* Current recommendation status */}
      {invRec.id && (
        <div className="card p-4">
          <div className="label mb-2">Current Status</div>
          <div className="flex items-center gap-2">
            <span
              className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase"
              style={{
                background: invRec.status === 'CONFIRMED' ? 'rgba(5,150,105,0.2)' : 'rgba(201,169,110,0.15)',
                color: invRec.status === 'CONFIRMED' ? '#34D399' : '#C9A96E',
              }}
            >
              {invRec.status === 'CONFIRMED' ? '✓ Confirmed' : '📝 Draft'}
            </span>
            {invRec.wrapper && (
              <span className="text-[#4A6B5E] text-xs">
                {WRAPPER_META[invRec.wrapper]?.icon} {WRAPPER_META[invRec.wrapper]?.label}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Change log */}
      {invLog.length > 0 && (
        <div className="card p-4">
          <div className="label mb-3">Change Log</div>
          <div className="space-y-0 divide-y divide-[#2D4A3E]">
            {invLog.map(log => (
              <div key={log.id} className="py-2.5 flex items-start gap-2">
                <span
                  className="mt-0.5 px-2 py-0.5 rounded-full text-[9px] font-bold flex-shrink-0"
                  style={{
                    background: log.changed_by === 'ADVISER' ? 'rgba(124,58,237,0.2)' : 'rgba(5,150,105,0.15)',
                    color: log.changed_by === 'ADVISER' ? '#A78BFA' : '#34D399',
                  }}
                >
                  {log.changed_by === 'ADVISER' ? 'Adviser' : 'Client'}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-xs text-white">{log.change_summary}</div>
                  <div className="text-[10px] text-[#4A6B5E] mt-0.5">
                    {new Date(log.logged_at).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
