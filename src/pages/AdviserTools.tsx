import { useNavigate } from 'react-router-dom';

const CALCS = [
  { tab: 'life',   label: 'Life Cover',        icon: '🛡️', desc: 'Capital needs, bond, income replacement' },
  { tab: 'ip',     label: 'Income Protection', icon: '💼', desc: 'Monthly benefit gap analysis' },
  { tab: 'cd',     label: 'Capital Disability',icon: '♿',  desc: 'Lump sum + monthly IP split' },
  { tab: 'dd',     label: 'Dread Disease',     icon: '❤️‍🩹', desc: '2× annual income + rehab allowance' },
  { tab: 'ret',    label: 'Retirement',        icon: '🌅', desc: 'Savings gap to target nest egg' },
  { tab: 'emerg',  label: 'Emergency Fund',    icon: '🏦', desc: '3–6 month expense reserve' },
  { tab: 'estate', label: 'Estate Liquidity',  icon: '🏛️', desc: 'Estate duty + executor fees' },
];

export default function AdviserTools() {
  const navigate = useNavigate();

  return (
    <div className="px-4 pt-4 pb-6 max-w-lg mx-auto">
      <div className="mb-5">
        <h1 className="text-lg font-extrabold" style={{ color: '#ECFDF5' }}>Tools</h1>
        <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>
          Financial calculators · shareable with clients via WhatsApp
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {CALCS.map(c => (
          <button
            key={c.tab}
            onClick={() => navigate(`/calc?tab=${c.tab}`)}
            className="flex flex-col items-start gap-2 p-4 rounded-2xl text-left active:scale-95 transition-transform"
            style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
          >
            <span className="text-2xl leading-none">{c.icon}</span>
            <div>
              <p className="text-sm font-bold" style={{ color: '#ECFDF5' }}>{c.label}</p>
              <p className="text-[10px] mt-0.5 leading-snug" style={{ color: 'rgba(255,255,255,0.35)' }}>{c.desc}</p>
            </div>
          </button>
        ))}

        {/* Compliance tile */}
        <button
          onClick={() => navigate('/advisory-compliance')}
          className="flex flex-col items-start gap-2 p-4 rounded-2xl text-left active:scale-95 transition-transform"
          style={{ background: 'rgba(201,169,110,0.06)', border: '1px solid rgba(201,169,110,0.15)' }}
        >
          <span className="text-2xl leading-none">📋</span>
          <div>
            <p className="text-sm font-bold" style={{ color: '#C9A96E' }}>Compliance</p>
            <p className="text-[10px] mt-0.5 leading-snug" style={{ color: 'rgba(255,255,255,0.35)' }}>Submitted business · doc checklists</p>
          </div>
        </button>

        {/* Rewards partner referral tile */}
        <button
          onClick={() => navigate('/tools/suggest-partner')}
          className="flex flex-col items-start gap-2 p-4 rounded-2xl text-left active:scale-95 transition-transform"
          style={{ background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.15)' }}
        >
          <span className="text-2xl leading-none">🤝</span>
          <div>
            <p className="text-sm font-bold" style={{ color: '#34D399' }}>Suggest a Partner</p>
            <p className="text-[10px] mt-0.5 leading-snug" style={{ color: 'rgba(255,255,255,0.35)' }}>Refer a local business for Rewards</p>
          </div>
        </button>
      </div>

      <div className="mt-5 rounded-xl px-4 py-3"
        style={{ background: 'rgba(52,211,153,0.05)', border: '1px solid rgba(52,211,153,0.12)' }}>
        <p className="text-[11px]" style={{ color: 'rgba(255,255,255,0.35)' }}>
          All calculators open as a public, shareable page — tap the WhatsApp button inside any calculator to send it directly to a client.
        </p>
      </div>
    </div>
  );
}
