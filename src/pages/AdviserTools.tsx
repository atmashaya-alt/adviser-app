import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const CALCS = [
  { tab: 'life',   label: 'Life Cover',         icon: '🛡️', desc: 'Capital needs, bond, income replacement' },
  { tab: 'ip',     label: 'Income Protection',  icon: '💼', desc: 'Monthly benefit gap analysis'            },
  { tab: 'cd',     label: 'Capital Disability', icon: '♿',  desc: 'Lump sum + monthly IP split'            },
  { tab: 'dd',     label: 'Dread Disease',      icon: '❤️‍🩹', desc: '2× annual income + rehab allowance'   },
  { tab: 'ret',    label: 'Retirement',         icon: '🌅', desc: 'Savings gap to target nest egg'          },
  { tab: 'emerg',  label: 'Emergency Fund',     icon: '🏦', desc: '3–6 month expense reserve'               },
  { tab: 'estate', label: 'Estate Liquidity',   icon: '🏛️', desc: 'Estate duty + executor fees'            },
];

const TAX_YEAR = '2025 / 2026';

const REF_DATA = [
  {
    section: 'Tax Thresholds',
    icon: '📊',
    color: '#60A5FA',
    items: [
      { label: 'Primary rebate',           value: 'R 17 235' },
      { label: 'Tax-free threshold (< 65)',  value: 'R 95 750' },
      { label: 'Tax-free threshold (65–74)', value: 'R 148 217' },
      { label: 'Tax-free threshold (75+)',   value: 'R 165 689' },
    ],
  },
  {
    section: 'Retirement Annuity',
    icon: '🌅',
    color: '#34D399',
    items: [
      { label: 'RA deduction limit',        value: '27.5% of income' },
      { label: 'Annual cap',                value: 'R 350 000' },
      { label: 'Two-pot seeding (once-off)', value: 'R 30 000' },
      { label: 'Two-pot annual withdrawal',  value: '1/3 of contributions' },
    ],
  },
  {
    section: 'Estate Planning',
    icon: '🏛️',
    color: '#C9A96E',
    items: [
      { label: 'Estate duty threshold',     value: 'R 3 500 000' },
      { label: 'Estate duty rate (< R30m)', value: '20%' },
      { label: 'Estate duty rate (> R30m)', value: '25%' },
      { label: 'Executor fee cap',          value: '3.5% of gross estate' },
    ],
  },
  {
    section: 'Capital Gains Tax',
    icon: '📈',
    color: '#FBBF24',
    items: [
      { label: 'Annual exclusion',          value: 'R 40 000' },
      { label: 'Primary residence exclusion', value: 'R 2 000 000' },
      { label: 'Inclusion rate (individuals)', value: '40%' },
      { label: 'Max effective CGT rate',    value: '18%' },
    ],
  },
  {
    section: 'Medical Aid Credits',
    icon: '🏥',
    color: '#F87171',
    items: [
      { label: 'Main member credit',        value: 'R 364 / month' },
      { label: 'First dependant',           value: 'R 364 / month' },
      { label: 'Each additional dependant', value: 'R 246 / month' },
      { label: 'Section 6A threshold',      value: '4× credits' },
    ],
  },
  {
    section: 'Group Risk — Key Rules',
    icon: '🏢',
    color: '#A78BFA',
    items: [
      { label: 'Free cover limit (typical)', value: 'R 500 000 – R 2m' },
      { label: 'Waiting period (new member)', value: '3 months general' },
      { label: 'Life disability waiting',    value: '6 months (income prot)' },
      { label: 'Underwriting trigger',       value: 'Above free-cover limit' },
    ],
  },
];

export default function AdviserTools() {
  const navigate = useNavigate();
  const [openSection, setOpenSection] = useState<string | null>(null);

  return (
    <div className="px-4 pt-4 pb-8 max-w-lg mx-auto">

      {/* Header */}
      <div className="mb-5">
        <h1 className="text-lg font-extrabold" style={{ color: '#ECFDF5' }}>Tools & Reference</h1>
        <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>
          Calculators · tax year {TAX_YEAR} · SA limits
        </p>
      </div>

      {/* Calculators */}
      <div className="mb-5">
        <div className="text-[10px] font-bold uppercase tracking-widest mb-3" style={{ color: '#4A6B5E' }}>
          Financial Calculators
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {CALCS.map(c => (
            <button key={c.tab} onClick={() => navigate(`/calc?tab=${c.tab}`)}
              className="flex flex-col items-start gap-2 p-3.5 rounded-2xl text-left active:scale-95 transition-transform"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
              <span className="text-2xl leading-none">{c.icon}</span>
              <div>
                <p className="text-[12px] font-bold" style={{ color: '#ECFDF5' }}>{c.label}</p>
                <p className="text-[9px] mt-0.5 leading-snug" style={{ color: 'rgba(255,255,255,0.3)' }}>{c.desc}</p>
              </div>
            </button>
          ))}

          {/* Compliance shortcut */}
          <button onClick={() => navigate('/advisory-compliance')}
            className="flex flex-col items-start gap-2 p-3.5 rounded-2xl text-left active:scale-95 transition-transform"
            style={{ background: 'rgba(201,169,110,0.06)', border: '1px solid rgba(201,169,110,0.15)' }}>
            <span className="text-2xl leading-none">📋</span>
            <div>
              <p className="text-[12px] font-bold" style={{ color: '#C9A96E' }}>Compliance</p>
              <p className="text-[9px] mt-0.5 leading-snug" style={{ color: 'rgba(255,255,255,0.3)' }}>Submitted business · doc checklists</p>
            </div>
          </button>

          {/* Partner referral */}
          <button onClick={() => navigate('/tools/suggest-partner')}
            className="flex flex-col items-start gap-2 p-3.5 rounded-2xl text-left active:scale-95 transition-transform"
            style={{ background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.15)' }}>
            <span className="text-2xl leading-none">🤝</span>
            <div>
              <p className="text-[12px] font-bold" style={{ color: '#34D399' }}>Refer a Partner</p>
              <p className="text-[9px] mt-0.5 leading-snug" style={{ color: 'rgba(255,255,255,0.3)' }}>Suggest a local SMME for rewards</p>
            </div>
          </button>
        </div>
      </div>

      {/* Reference data */}
      <div>
        <div className="text-[10px] font-bold uppercase tracking-widest mb-3" style={{ color: '#4A6B5E' }}>
          Quick Reference — Tax Year {TAX_YEAR}
        </div>
        <div className="space-y-2">
          {REF_DATA.map(section => {
            const isOpen = openSection === section.section;
            return (
              <div key={section.section} className="rounded-2xl overflow-hidden"
                style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
                <button
                  className="w-full flex items-center justify-between px-4 py-3"
                  onClick={() => setOpenSection(isOpen ? null : section.section)}>
                  <div className="flex items-center gap-2.5">
                    <span className="text-lg">{section.icon}</span>
                    <span className="text-[13px] font-bold" style={{ color: section.color }}>{section.section}</span>
                  </div>
                  <span className="text-[16px]" style={{ color: 'rgba(255,255,255,0.3)', transform: isOpen ? 'rotate(180deg)' : 'none', display: 'inline-block', transition: 'transform 0.2s' }}>
                    ›
                  </span>
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 space-y-2.5"
                    style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                    {section.items.map(item => (
                      <div key={item.label} className="flex items-center justify-between gap-3 pt-2">
                        <span className="text-[11px]" style={{ color: 'rgba(255,255,255,0.45)' }}>{item.label}</span>
                        <span className="text-[12px] font-bold flex-shrink-0" style={{ color: section.color }}>{item.value}</span>
                      </div>
                    ))}
                    <div className="pt-2" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                      <p className="text-[9px]" style={{ color: 'rgba(255,255,255,0.2)' }}>
                        Source: SARS · FSCA · Treasury. Verify before advising.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* WhatsApp calc share */}
      <div className="mt-5 rounded-2xl p-4"
        style={{ background: 'rgba(37,211,102,0.07)', border: '1px solid rgba(37,211,102,0.15)' }}>
        <div className="flex items-center gap-3">
          <span className="text-2xl">💬</span>
          <div className="flex-1">
            <div className="text-[13px] font-bold" style={{ color: '#25D366' }}>Share a calculator</div>
            <div className="text-[10px] mt-0.5" style={{ color: 'rgba(255,255,255,0.35)' }}>
              Send a client the gap calculator link via WhatsApp — no login required.
            </div>
          </div>
          <button onClick={() => navigate('/calc')}
            className="text-[11px] font-bold px-3 py-2 rounded-xl flex-shrink-0"
            style={{ background: 'rgba(37,211,102,0.12)', color: '#25D366', border: '1px solid rgba(37,211,102,0.25)' }}>
            Open →
          </button>
        </div>
      </div>

    </div>
  );
}
