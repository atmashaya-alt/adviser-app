import { Row, fmt } from './shared';
import type { IntakeProfile } from './types';

const TIER_META: Record<string, { label: string; color: string; bg: string; desc: string }> = {
  A: { label: 'Tier A', color: '#A78BFA', bg: 'rgba(167,139,250,0.12)', desc: 'Seasoned adviser — complex or HNW matter' },
  B: { label: 'Tier B', color: '#F59E0B', bg: 'rgba(245,158,11,0.10)',  desc: 'Mid-experience — middle market, multiple pillars' },
  C: { label: 'Tier C', color: '#34D399', bg: 'rgba(52,211,153,0.10)',  desc: 'Associate — greenfield, single/dual product' },
};

const Q1_DISPLAY: Record<string, string> = {
  STARTING_FRESH:     'Starting fresh — new to financial planning',
  LIFE_SHIFTED:       'Life has shifted (job, family, divorce, emigration)',
  REVIEW:             'Looking for a review — products already in place',
  SOMETHING_SPECIFIC: 'Something specific (business, estate, inheritance, windfall)',
};
const Q2_DISPLAY: Record<string, string> = {
  JUST_ME:   'Just me',
  MY_FAMILY: 'My family',
  BOTH:      'Both of us',
};
const Q3_DISPLAY: Record<string, string> = {
  NOTHING:  'Starting from scratch — nothing in place',
  BASICS:   'A few basics (one or two products)',
  DECENT:   'A decent portfolio, looking for a review',
  COMPLEX:  'Complex — multiple advisers or products',
  SPECIFIC: 'Something specific (business, estate or tax)',
};

interface IntakeTabProps {
  intakeProfile: IntakeProfile | null;
}

export default function IntakeTab({ intakeProfile }: IntakeTabProps) {
  if (!intakeProfile) {
    return (
      <div className="card p-8 text-center">
        <div className="text-3xl mb-3">📋</div>
        <div className="text-white font-semibold text-sm mb-1">No intake profile yet</div>
        <div className="text-[#4A6B5E] text-xs leading-relaxed max-w-xs mx-auto">
          This client has not completed the WhatsApp intake. They will be profiled during the first appointment conversation, or allocated to Tier B by default.
        </div>
      </div>
    );
  }

  const tier = intakeProfile.assigned_tier as 'A' | 'B' | 'C';
  const tierMeta = TIER_META[tier];

  return (
    <div className="space-y-3">
      {/* Tier banner */}
      <div className="card p-4" style={{ borderColor: tierMeta.color + '40', background: tierMeta.bg }}>
        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold px-2.5 py-1 rounded-full"
              style={{ background: tierMeta.bg, color: tierMeta.color, border: `1px solid ${tierMeta.color}40` }}>
              {tierMeta.label}
            </span>
            {intakeProfile.override_triggered && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                style={{ background: 'rgba(251,113,133,0.12)', color: '#FB7185', border: '1px solid rgba(251,113,133,0.25)' }}>
                Override
              </span>
            )}
          </div>
          <span className="text-xl font-bold font-mono" style={{ color: tierMeta.color }}>
            {intakeProfile.complexity_score}<span className="text-xs font-normal text-[#4A6B5E]">/14</span>
          </span>
        </div>
        <div className="text-xs" style={{ color: tierMeta.color + 'BB' }}>{tierMeta.desc}</div>
        {intakeProfile.override_triggered && intakeProfile.override_reason && (
          <div className="text-[10px] text-[#FB7185] mt-1.5">Override reason: {intakeProfile.override_reason}</div>
        )}
        {/* Score bar */}
        <div className="mt-3 h-1.5 bg-[#1A2E26] rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all"
            style={{ width: `${(intakeProfile.complexity_score / 14) * 100}%`, background: tierMeta.color }} />
        </div>
      </div>

      {/* Intake answers */}
      <div className="card p-4">
        <div className="label mb-3">Intake Answers</div>
        <div className="space-y-0 divide-y divide-[#2D4A3E]">
          {[
            { q: 'What brings them to Partridg3?', a: intakeProfile.q1_answer ? Q1_DISPLAY[intakeProfile.q1_answer] : null },
            { q: 'Who are they planning for?',     a: intakeProfile.q2_answer ? Q2_DISPLAY[intakeProfile.q2_answer] : null },
            { q: 'Existing portfolio?',            a: intakeProfile.q3_answer ? Q3_DISPLAY[intakeProfile.q3_answer] : null },
          ].map(({ q, a }) => (
            <div key={q} className="py-3">
              <div className="text-[10px] text-[#4A6B5E] uppercase tracking-wide mb-1">{q}</div>
              <div className={`text-sm ${a ? 'text-white' : 'text-[#2D4A3E] italic'}`}>{a ?? 'Not answered'}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Preparation flags */}
      {(intakeProfile.estate_planning_flag || intakeProfile.tax_specialist_flag || intakeProfile.prior_adviser_flag) && (
        <div className="card p-4">
          <div className="label mb-3">Preparation Flags</div>
          <div className="space-y-2">
            {intakeProfile.estate_planning_flag && (
              <div className="flex items-center gap-2 text-xs" style={{ color: '#A78BFA' }}>
                <span className="w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold flex-shrink-0"
                  style={{ background: 'rgba(167,139,250,0.15)', border: '1px solid rgba(167,139,250,0.3)' }}>!</span>
                Estate planning matter — involve estate specialist
              </div>
            )}
            {intakeProfile.tax_specialist_flag && (
              <div className="flex items-center gap-2 text-xs" style={{ color: '#F59E0B' }}>
                <span className="w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold flex-shrink-0"
                  style={{ background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.25)' }}>!</span>
                Tax planning matter — consider tax specialist referral
              </div>
            )}
            {intakeProfile.prior_adviser_flag && (
              <div className="flex items-center gap-2 text-xs" style={{ color: '#60A5FA' }}>
                <span className="w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold flex-shrink-0"
                  style={{ background: 'rgba(96,165,250,0.10)', border: '1px solid rgba(96,165,250,0.20)' }}>!</span>
                Prior adviser relationship — handle transfer conversation with care
              </div>
            )}
          </div>
        </div>
      )}

      {/* Meta */}
      <div className="card p-4">
        <div className="label mb-2">Intake Meta</div>
        <Row label="Completed"   value={intakeProfile.intake_completed_at ? fmt(intakeProfile.intake_completed_at) : null} />
        <Row label="Status"      value={intakeProfile.intake_incomplete ? 'Incomplete — default Tier B applied' : 'Complete'} />
        <Row label="Recommended" value={`Tier ${intakeProfile.recommended_tier}`} />
        <Row label="Assigned"    value={`Tier ${intakeProfile.assigned_tier}`} />
      </div>
    </div>
  );
}
