import { useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import P3Logo from '../components/P3Logo';

// ── Math helpers ──────────────────────────────────────────────────────────────

function pvAnnuity(pmt: number, r: number, n: number) {
  if (r <= 0 || n <= 0) return pmt * n;
  return pmt * (1 - Math.pow(1 + r, -n)) / r;
}
function fvCompound(pv: number, r: number, n: number) { return pv * Math.pow(1 + r, n); }
function fvAnnuity(pmt: number, r: number, n: number) {
  if (r <= 0 || n <= 0) return pmt * n;
  return pmt * (Math.pow(1 + r, n) - 1) / r;
}
function monthlyRate(ap: number) { return Math.pow(1 + ap / 100, 1 / 12) - 1; }
function fmt(n: number) { return `R ${Math.round(n).toLocaleString('en-ZA')}`; }
function fmtK(n: number) {
  if (Math.abs(n) >= 1_000_000) return `R ${(n / 1_000_000).toFixed(2)}m`;
  if (Math.abs(n) >= 1_000) return `R ${(n / 1_000).toFixed(0)}k`;
  return `R ${Math.round(n).toLocaleString('en-ZA')}`;
}

// ── Tabs ──────────────────────────────────────────────────────────────────────

const CALC_TABS = [
  { key: 'life',    label: 'Life Cover',    icon: '🛡️' },
  { key: 'ip',      label: 'Income Prot.',  icon: '💼' },
  { key: 'cd',      label: 'Disability',    icon: '♿'  },
  { key: 'dd',      label: 'Dread Disease', icon: '❤️‍🩹' },
  { key: 'ret',     label: 'Retirement',    icon: '🌅' },
  { key: 'emerg',   label: 'Emergency',     icon: '🏦' },
  { key: 'estate',  label: 'Estate',        icon: '⚖️'  },
] as const;
type CalcTab = typeof CALC_TABS[number]['key'];

const ALL_TABS = [
  ...CALC_TABS,
  { key: 'about', label: 'About Us', icon: '🌍' },
  { key: 'team',  label: 'Our Team', icon: '👥' },
] as const;
type AnyTab = typeof ALL_TABS[number]['key'];

// ── Team data (update with actual team members) ───────────────────────────────

const TEAM = [
  {
    name: 'Akhona Mashaya',
    title: 'Founder & Financial Planner',
    designation: 'CFP® candidate · RE5 · BCom Financial Management',
    bio: 'Passionate about making world-class financial advice accessible to every South African family. Founder of Partridg3 and architect of our community-first planning approach.',
    initials: 'AM',
    color: '#059669',
  },
  {
    name: 'Our Adviser Network',
    title: 'Independent, FSCA-Regulated Advisers',
    designation: 'Each individually RE5 · FAIS Act compliant · FSCA registered',
    bio: 'Every adviser on the Partridg3 platform is independently licensed under their own FSP, bringing deep expertise across life, disability, income protection, retirement and estate planning.',
    initials: 'P3',
    color: '#C9A96E',
  },
];

// ── Shared UI ──────────────────────────────────────────────────────────────────

function Field({ label, value, onChange, prefix = 'R', suffix = '', hint = '' }: {
  label: string; value: number; onChange: (v: number) => void;
  prefix?: string; suffix?: string; hint?: string;
}) {
  return (
    <div>
      <label className="block text-[10px] font-bold uppercase tracking-widest mb-1.5"
        style={{ color: 'rgba(255,255,255,0.3)' }}>{label}</label>
      <div className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl"
        style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.09)' }}>
        {prefix && <span className="text-xs flex-shrink-0" style={{ color: 'rgba(255,255,255,0.25)' }}>{prefix}</span>}
        <input type="number" value={value || ''}
          onChange={e => onChange(parseFloat(e.target.value) || 0)}
          placeholder="0"
          className="flex-1 bg-transparent text-sm font-semibold outline-none tabular-nums min-w-0"
          style={{ color: '#ECFDF5' }} />
        {suffix && <span className="text-xs flex-shrink-0" style={{ color: 'rgba(255,255,255,0.25)' }}>{suffix}</span>}
      </div>
      {hint && <p className="text-[9px] mt-1" style={{ color: 'rgba(255,255,255,0.18)' }}>{hint}</p>}
    </div>
  );
}

function Row({ label, value, accent = false, danger = false }: { label: string; value: string; accent?: boolean; danger?: boolean }) {
  return (
    <div className="flex items-center justify-between py-2.5" style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
      <span className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>{label}</span>
      <span className="text-sm font-bold tabular-nums"
        style={{ color: danger ? '#F87171' : accent ? '#34D399' : '#ECFDF5' }}>{value}</span>
    </div>
  );
}

function CoverBar({ pct }: { pct: number }) {
  const color = pct >= 100 ? '#34D399' : pct >= 60 ? '#FBBF24' : '#F87171';
  const label = pct >= 100 ? 'Fully covered' : pct >= 60 ? 'Partially covered' : 'Under-covered';
  return (
    <div className="pt-2">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.3)' }}>{label}</span>
        <span className="text-[11px] font-bold tabular-nums" style={{ color }}>{Math.min(200, Math.round(pct))}%</span>
      </div>
      <div className="h-1.5 rounded-full" style={{ background: 'rgba(255,255,255,0.07)' }}>
        <div className="h-1.5 rounded-full transition-all duration-500"
          style={{ width: `${Math.min(100, pct)}%`, background: color }} />
      </div>
    </div>
  );
}

function GapCard({ gap, label = 'GAP' }: { gap: number; label?: string }) {
  const ok = gap >= 0;
  return (
    <div className="rounded-2xl p-4 text-center" style={{
      background: ok ? 'rgba(52,211,153,0.07)' : 'rgba(248,113,113,0.07)',
      border: `1px solid ${ok ? 'rgba(52,211,153,0.2)' : 'rgba(248,113,113,0.2)'}`,
    }}>
      <div className="text-[9px] font-bold uppercase tracking-widest mb-1"
        style={{ color: ok ? 'rgba(52,211,153,0.6)' : 'rgba(248,113,113,0.6)' }}>
        {ok ? 'SURPLUS' : label}
      </div>
      <div className="text-2xl font-extrabold tabular-nums" style={{ color: ok ? '#34D399' : '#F87171' }}>
        {fmtK(Math.abs(gap))}
      </div>
      <div className="text-[10px] mt-1" style={{ color: 'rgba(255,255,255,0.25)' }}>
        {ok ? 'adequately covered' : 'additional cover required'}
      </div>
    </div>
  );
}

// ── Advice CTA (appears after every calculator) ────────────────────────────────

function AdviceCTA() {
  const msg = encodeURIComponent("Hi Partridg3 👋 I used your online calculator and I'd love to get personalised financial advice. Can we chat?");
  return (
    <div className="mt-5 rounded-2xl p-4 space-y-3"
      style={{ background: 'linear-gradient(135deg,rgba(5,150,105,0.15),rgba(5,150,105,0.06))', border: '1px solid rgba(52,211,153,0.2)' }}>
      <div className="text-center">
        <p className="text-sm font-bold" style={{ color: '#34D399' }}>Want personalised advice?</p>
        <p className="text-xs mt-1" style={{ color: 'rgba(255,255,255,0.45)' }}>
          These numbers are estimates. A licensed Partridg3 adviser will do a full, free needs analysis with you.
        </p>
      </div>
      <a href={`https://wa.me/27000000000?text=${msg}`} target="_blank" rel="noopener noreferrer"
        className="flex items-center justify-center gap-2 w-full py-3 rounded-xl font-bold text-sm"
        style={{ background: '#25D366', color: '#fff', boxShadow: '0 4px 16px rgba(37,211,102,0.3)' }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="white">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
        </svg>
        Chat with an Adviser on WhatsApp
      </a>
      <div className="flex justify-center gap-4 pt-1">
        {[
          { icon: '📸', label: 'Instagram', href: 'https://www.instagram.com/partridg3' },
          { icon: '💼', label: 'LinkedIn',  href: 'https://www.linkedin.com/company/partridg3' },
          { icon: '📘', label: 'Facebook',  href: 'https://www.facebook.com/partridg3' },
          { icon: '🎵', label: 'TikTok',    href: 'https://www.tiktok.com/@partridg3' },
        ].map(s => (
          <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer"
            className="flex flex-col items-center gap-1 text-[9px] font-semibold"
            style={{ color: 'rgba(255,255,255,0.35)' }}>
            <span className="text-base">{s.icon}</span>
            <span>{s.label}</span>
          </a>
        ))}
      </div>
    </div>
  );
}

// ── Calculator components ─────────────────────────────────────────────────────

function LifeCalc() {
  const [income, setIncome] = useState(0);
  const [age, setAge] = useState(0);
  const [retAge, setRetAge] = useState(65);
  const [bond, setBond] = useState(0);
  const [education, setEducation] = useState(0);
  const [liquid, setLiquid] = useState(0);
  const [existing, setExisting] = useState(0);
  const [groupLife, setGroupLife] = useState(0);

  const r = useMemo(() => {
    const n = Math.max(0, retAge - age);
    // Real (above-inflation) return, sourced 2026-08-19: FSCA fund returns
    // 10.79%/8.41% nominal 1yr/5yr avg; JSE All Share ~8.4% real over 90yrs.
    // Matches adviser-app's own fnaCalc.ts default — replaces the previous
    // unsourced realRate(10, 6) nominal-pair roundtrip.
    const rr = 0.045;
    const pvIncome = pvAnnuity(income * 12, rr, n);
    const totalNeed = Math.max(0, pvIncome + bond + education - liquid);
    const totalHave = existing + groupLife;
    const gap = totalNeed - totalHave;
    const covPct = totalNeed > 0 ? (totalHave / totalNeed) * 100 : 100;
    return { n, pvIncome, totalNeed, totalHave, gap, covPct };
  }, [income, age, retAge, bond, education, liquid, existing, groupLife]);

  return (
    <div className="space-y-4">
      <p className="text-xs" style={{ color: 'rgba(255,255,255,0.35)' }}>
        Income replacement method — calculates the present value of future earnings, adds outstanding debt, deducts liquid assets and existing cover.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Gross Monthly Income" value={income} onChange={setIncome} />
        <Field label="Current Age" value={age} onChange={setAge} prefix="" suffix="yrs" />
        <Field label="Retirement Age" value={retAge} onChange={setRetAge} prefix="" suffix="yrs" />
        <Field label="Outstanding Bond / Debt" value={bond} onChange={setBond} />
        <Field label="Education Fund Need" value={education} onChange={setEducation} />
        <Field label="Liquid Assets" value={liquid} onChange={setLiquid} hint="Savings accessible within 30 days" />
        <Field label="Existing Life Cover" value={existing} onChange={setExisting} />
        <Field label="Group Life (from employer)" value={groupLife} onChange={setGroupLife} />
      </div>
      {income > 0 && age > 0 && (
        <div className="rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <Row label="Years to retirement" value={`${r.n} yrs`} />
          <Row label="PV of future earnings" value={fmtK(r.pvIncome)} />
          <Row label="Less liquid assets" value={`− ${fmtK(liquid)}`} />
          <Row label="Total life cover need" value={fmtK(r.totalNeed)} accent />
          <Row label="Total existing cover" value={fmtK(r.totalHave)} />
          <CoverBar pct={r.covPct} />
        </div>
      )}
      {income > 0 && age > 0 && <GapCard gap={-r.gap} label="LIFE COVER GAP" />}
      <AdviceCTA />
    </div>
  );
}

function IPCalc() {
  const [income, setIncome] = useState(0);
  const [existingIP, setExistingIP] = useState(0);
  const [groupIP, setGroupIP] = useState(0);

  const r = useMemo(() => {
    const recommended = income * 0.75;
    const totalHave = existingIP + groupIP;
    const gap = Math.max(0, recommended - totalHave);
    const covPct = recommended > 0 ? (totalHave / recommended) * 100 : 100;
    return { recommended, totalHave, gap, covPct };
  }, [income, existingIP, groupIP]);

  return (
    <div className="space-y-4">
      <p className="text-xs" style={{ color: 'rgba(255,255,255,0.35)' }}>
        75% of gross income is the FSCA-recognised maximum monthly income protection benefit. If you can't work due to illness or injury, this keeps your family going.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Gross Monthly Income" value={income} onChange={setIncome} />
        <div />
        <Field label="Existing IP Policy (monthly)" value={existingIP} onChange={setExistingIP} suffix="/mo" />
        <Field label="Group IP from Employer" value={groupIP} onChange={setGroupIP} suffix="/mo" />
      </div>
      {income > 0 && (
        <div className="rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <Row label="Gross monthly income" value={fmt(income)} />
          <Row label="Target benefit (75%)" value={fmt(r.recommended)} accent />
          <Row label="Existing monthly benefit" value={fmt(r.totalHave)} />
          <CoverBar pct={r.covPct} />
        </div>
      )}
      {income > 0 && <GapCard gap={-r.gap} label="MONTHLY IP GAP" />}
      <AdviceCTA />
    </div>
  );
}

function CDCalc() {
  const [income, setIncome] = useState(0);
  const [age, setAge] = useState(0);
  const [lumpPct, setLumpPct] = useState(50);
  const [existingLump, setExistingLump] = useState(0);
  const [groupCD, setGroupCD] = useState(0);
  const [existingIP, setExistingIP] = useState(0);

  const r = useMemo(() => {
    const n = Math.max(0, 65 - age);
    // Real (above-inflation) return, sourced 2026-08-19: FSCA fund returns
    // 10.79%/8.41% nominal 1yr/5yr avg; JSE All Share ~8.4% real over 90yrs.
    // Matches adviser-app's own fnaCalc.ts default — replaces the previous
    // unsourced realRate(10, 6) nominal-pair roundtrip.
    const rr = 0.045;
    const humanCap = pvAnnuity(income * 12, rr, n);
    const adaptation = humanCap * 0.15;
    const lsFrac = lumpPct / 100;
    const lumpNeed = humanCap * lsFrac + adaptation;
    const monthlyIPNeed = income * (1 - lsFrac);
    const ipPV = pvAnnuity(existingIP * 12, rr, n);
    const totalHavePV = existingLump + groupCD + ipPV;
    const totalNeedPV = humanCap + adaptation;
    const covPct = totalNeedPV > 0 ? (totalHavePV / totalNeedPV) * 100 : 100;
    return { n, humanCap, adaptation, lumpNeed, monthlyIPNeed, totalNeedPV, totalHavePV, covPct };
  }, [income, age, lumpPct, existingLump, groupCD, existingIP]);

  return (
    <div className="space-y-4">
      <p className="text-xs" style={{ color: 'rgba(255,255,255,0.35)' }}>
        Capital disability covers your Human Capital Value — the total income you would have earned until retirement — if you become permanently disabled. Structure it as a lump sum, monthly income, or a combination.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Gross Monthly Income" value={income} onChange={setIncome} />
        <Field label="Current Age" value={age} onChange={setAge} prefix="" suffix="yrs" />
        <Field label="Existing Lump Sum Cover" value={existingLump} onChange={setExistingLump} />
        <Field label="Group Capital Disability" value={groupCD} onChange={setGroupCD} />
        <Field label="Existing Perm IP (monthly)" value={existingIP} onChange={setExistingIP} suffix="/mo" />
      </div>
      {income > 0 && age > 0 && (
        <>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: 'rgba(255,255,255,0.3)' }}>
              Lump Sum vs Monthly IP: {lumpPct}% / {100 - lumpPct}%
            </label>
            <input type="range" min={0} max={100} step={5} value={lumpPct}
              onChange={e => setLumpPct(Number(e.target.value))}
              className="w-full accent-[#34D399]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl p-3" style={{ background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.15)' }}>
              <p className="text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: 'rgba(52,211,153,0.6)' }}>Lump Sum (CD)</p>
              <p className="text-xl font-extrabold" style={{ color: '#34D399' }}>{fmtK(r.lumpNeed)}</p>
              <p className="text-[9px] mt-1" style={{ color: 'rgba(255,255,255,0.3)' }}>includes 15% adaptation</p>
            </div>
            <div className="rounded-xl p-3" style={{ background: 'rgba(201,169,110,0.06)', border: '1px solid rgba(201,169,110,0.15)' }}>
              <p className="text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: 'rgba(201,169,110,0.6)' }}>Monthly IP (to 65)</p>
              <p className="text-xl font-extrabold" style={{ color: '#C9A96E' }}>{fmt(r.monthlyIPNeed)}/mo</p>
              <p className="text-[9px] mt-1" style={{ color: 'rgba(255,255,255,0.3)' }}>permanent disability benefit</p>
            </div>
          </div>
        </>
      )}
      <AdviceCTA />
    </div>
  );
}

function DDCalc() {
  const [income, setIncome] = useState(0);
  const [medical, setMedical] = useState(0);
  const [existing, setExisting] = useState(0);

  const r = useMemo(() => {
    const incomeComp = income * 12 * 2;
    const rehab = incomeComp * 0.10;
    const totalNeed = incomeComp + medical + rehab;
    const gap = Math.max(0, totalNeed - existing);
    const covPct = totalNeed > 0 ? (existing / totalNeed) * 100 : 100;
    return { incomeComp, rehab, totalNeed, gap, covPct };
  }, [income, medical, existing]);

  return (
    <div className="space-y-4">
      <p className="text-xs" style={{ color: 'rgba(255,255,255,0.35)' }}>
        Dread disease (severe illness) pays a lump sum on diagnosis of cancer, heart attack, or stroke. Industry standard: 2× annual income + medical costs + 10% rehabilitation allowance.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Gross Monthly Income" value={income} onChange={setIncome} />
        <div />
        <Field label="Medical Cost Provision" value={medical} onChange={setMedical} hint="Out-of-pocket above medical aid" />
        <Field label="Existing DD Cover" value={existing} onChange={setExisting} />
      </div>
      {income > 0 && (
        <div className="rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <Row label="Annual income (2×)" value={fmtK(r.incomeComp)} />
          <Row label="Medical cost provision" value={fmtK(medical)} />
          <Row label="Rehabilitation (10%)" value={fmtK(r.rehab)} />
          <Row label="Total DD need" value={fmtK(r.totalNeed)} accent />
          <Row label="Existing cover" value={fmtK(existing)} />
          <CoverBar pct={r.covPct} />
        </div>
      )}
      {income > 0 && <GapCard gap={-r.gap} label="DREAD DISEASE GAP" />}
      <AdviceCTA />
    </div>
  );
}

function RetirementCalc() {
  const [age, setAge] = useState(0);
  const [income, setIncome] = useState(0);
  const [savings, setSavings] = useState(0);
  const [contrib, setContrib] = useState(0);

  const r = useMemo(() => {
    const n = Math.max(0, 65 - age);
    const months = n * 12;
    const mr = monthlyRate(10);
    const fvSav = fvCompound(savings, mr, months);
    const fvCon = fvAnnuity(contrib, mr, months);
    const total = fvSav + fvCon;
    const salAtRet = income * 12 * Math.pow(1.06, n);
    const target = salAtRet * 0.75 / 0.04;
    const surplus = total - target;
    const ratio = target > 0 ? (total / target) * 100 : 100;
    return { n, total, target, surplus, ratio };
  }, [age, income, savings, contrib]);

  return (
    <div className="space-y-4">
      <p className="text-xs" style={{ color: 'rgba(255,255,255,0.35)' }}>
        Projects your retirement savings at age 65 and compares it to a target capital based on 75% income replacement at a 4% safe withdrawal rate.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Current Age" value={age} onChange={setAge} prefix="" suffix="yrs" />
        <Field label="Gross Monthly Income" value={income} onChange={setIncome} />
        <Field label="Current Retirement Savings" value={savings} onChange={setSavings} />
        <Field label="Monthly Contribution" value={contrib} onChange={setContrib} />
      </div>
      {income > 0 && age > 0 && (
        <div className="rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <Row label="Years to retirement (65)" value={`${r.n} yrs`} />
          <Row label="Projected retirement fund" value={fmtK(r.total)} accent />
          <Row label="Target capital" value={fmtK(r.target)} />
          <CoverBar pct={r.ratio} />
        </div>
      )}
      {income > 0 && age > 0 && <GapCard gap={r.surplus} label="RETIREMENT GAP" />}
      <AdviceCTA />
    </div>
  );
}

function EmergencyCalc() {
  const [expenses, setExpenses] = useState(0);
  const [months] = useState(6);
  const [existing, setExisting] = useState(0);

  const r = useMemo(() => {
    const target = expenses * months;
    const gap = Math.max(0, target - existing);
    const covPct = target > 0 ? (existing / target) * 100 : 100;
    return { target, gap, covPct };
  }, [expenses, months, existing]);

  return (
    <div className="space-y-4">
      <p className="text-xs" style={{ color: 'rgba(255,255,255,0.35)' }}>
        A 6-month emergency fund is the global standard safety net. It covers job loss, medical emergencies or unexpected expenses without touching your long-term savings.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Monthly Expenses" value={expenses} onChange={setExpenses} />
        <Field label="Current Emergency Savings" value={existing} onChange={setExisting} />
      </div>
      {expenses > 0 && (
        <div className="rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <Row label="6-month target" value={fmtK(r.target)} accent />
          <Row label="Current savings" value={fmtK(existing)} />
          <CoverBar pct={r.covPct} />
        </div>
      )}
      {expenses > 0 && <GapCard gap={-r.gap} label="EMERGENCY FUND GAP" />}
      <AdviceCTA />
    </div>
  );
}

function EstateCalc() {
  const [estate, setEstate] = useState(0);
  const [spouse, setSpouse] = useState(false);
  const [liquid, setLiquid] = useState(0);
  const [lifeCover, setLifeCover] = useState(0);

  const r = useMemo(() => {
    const abatement = spouse ? 7_000_000 : 3_500_000;
    const dutiable = Math.max(0, estate - abatement);
    const duty = dutiable <= 30_000_000 ? dutiable * 0.20 : 30_000_000 * 0.20 + (dutiable - 30_000_000) * 0.25;
    const executorFee = estate * 0.035 * 1.15;
    const cgtExclusion = 300_000;
    const gain = Math.max(0, estate * 0.3 - cgtExclusion);
    const cgt = gain * 0.40 * 0.45;
    const total = duty + executorFee + cgt;
    const haveLiquid = liquid + lifeCover;
    const gap = Math.max(0, total - haveLiquid);
    return { duty, executorFee, cgt, total, gap, haveLiquid };
  }, [estate, spouse, liquid, lifeCover]);

  return (
    <div className="space-y-4">
      <p className="text-xs" style={{ color: 'rgba(255,255,255,0.35)' }}>
        Estimates estate duty, executor fees and CGT on death. Without liquid assets to cover these costs, your estate may be forced to sell assets at a bad time.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Total Estate Value" value={estate} onChange={setEstate} />
        <Field label="Liquid Assets" value={liquid} onChange={setLiquid} />
        <Field label="Life Cover Available" value={lifeCover} onChange={setLifeCover} />
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: 'rgba(255,255,255,0.3)' }}>Surviving Spouse?</label>
          <div className="flex gap-3">
            {[true, false].map(b => (
              <button key={String(b)} onClick={() => setSpouse(b)}
                className="px-4 py-2 rounded-xl text-xs font-semibold"
                style={spouse === b
                  ? { background: 'rgba(52,211,153,0.15)', border: '1px solid #34D399', color: '#34D399' }
                  : { background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)' }}>
                {b ? 'Yes' : 'No'}
              </button>
            ))}
          </div>
        </div>
      </div>
      {estate > 0 && (
        <div className="rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
          <Row label="Estate duty" value={fmtK(r.duty)} />
          <Row label="Executor fees (3.5% + VAT)" value={fmtK(r.executorFee)} />
          <Row label="CGT on death" value={fmtK(r.cgt)} />
          <Row label="Total estate costs" value={fmtK(r.total)} danger />
          <Row label="Available (liquid + life cover)" value={fmtK(r.haveLiquid)} />
        </div>
      )}
      {estate > 0 && <GapCard gap={-r.gap} label="LIQUIDITY GAP" />}
      <AdviceCTA />
    </div>
  );
}

// ── About Us ──────────────────────────────────────────────────────────────────

function AboutUs() {
  const pillars = [
    { icon: '🛡️', title: 'Life Cover',          desc: 'Protect your family\'s financial future if you\'re no longer there.' },
    { icon: '💼', title: 'Income Protection',    desc: 'Keep your income flowing when illness or injury stops you from working.' },
    { icon: '♿', title: 'Capital Disability',   desc: 'Replace your earning capacity if you\'re permanently disabled.' },
    { icon: '❤️‍🩹', title: 'Dread Disease',       desc: 'A lump sum at diagnosis of cancer, heart attack or stroke.' },
    { icon: '🌅', title: 'Retirement Planning',  desc: 'Build the capital to retire with dignity and financial independence.' },
    { icon: '⚖️', title: 'Estate Planning',      desc: 'Ensure your assets transfer to your loved ones efficiently and fairly.' },
  ];
  return (
    <div className="space-y-6">
      <div className="text-center space-y-3">
        <div className="w-16 h-16 rounded-full mx-auto flex items-center justify-center"
          style={{ background: 'rgba(52,211,153,0.12)', border: '1px solid rgba(52,211,153,0.2)' }}>
          <P3Logo size={40} />
        </div>
        <h2 className="text-xl font-extrabold" style={{ color: '#ECFDF5' }}>About Partridg<span style={{ color: '#34D399' }}>3</span></h2>
        <p className="text-sm leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>
          We're an independent technology platform built on one belief: every South African family deserves world-class financial advice, regardless of income level or background.
        </p>
        <p className="text-sm leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>
          Partridg3 is community-first. We connect you with independent, FSCA-licensed advisers who aren't captured by any single insurer or product house — free to recommend the right product from any provider, because their only loyalty is to you. Partridg3 itself is not a Financial Services Provider and does not give financial advice.
        </p>
      </div>

      <div>
        <p className="text-[10px] font-bold uppercase tracking-widest mb-3 text-center" style={{ color: 'rgba(52,211,153,0.5)' }}>
          The 6 Pillars of Financial Wellness
        </p>
        <div className="space-y-2">
          {pillars.map(p => (
            <div key={p.title} className="flex items-start gap-3 p-3 rounded-xl"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
              <span className="text-xl leading-none flex-shrink-0 mt-0.5">{p.icon}</span>
              <div>
                <p className="text-xs font-bold" style={{ color: '#ECFDF5' }}>{p.title}</p>
                <p className="text-[11px] leading-relaxed mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>{p.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl p-4 text-center"
        style={{ background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.15)' }}>
        <p className="text-xs font-semibold" style={{ color: '#34D399' }}>Join the Partridg3 Community</p>
        <p className="text-[11px] mt-1 mb-3" style={{ color: 'rgba(255,255,255,0.4)' }}>
          Follow us for free financial education, tools and community discussions.
        </p>
        <div className="flex justify-center gap-6">
          {[
            { icon: '📸', label: 'Instagram', href: 'https://www.instagram.com/partridg3' },
            { icon: '💼', label: 'LinkedIn',  href: 'https://www.linkedin.com/company/partridg3' },
            { icon: '📘', label: 'Facebook',  href: 'https://www.facebook.com/partridg3' },
            { icon: '🎵', label: 'TikTok',    href: 'https://www.tiktok.com/@partridg3' },
            { icon: '🔍', label: 'Google',    href: 'https://g.page/partridg3' },
          ].map(s => (
            <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer"
              className="flex flex-col items-center gap-1.5 text-[10px] font-medium"
              style={{ color: 'rgba(255,255,255,0.5)' }}>
              <span className="text-xl">{s.icon}</span>
              <span>{s.label}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Our Team ──────────────────────────────────────────────────────────────────

function OurTeam() {
  return (
    <div className="space-y-4">
      <div className="text-center">
        <h2 className="text-lg font-extrabold" style={{ color: '#ECFDF5' }}>Our Team</h2>
        <p className="text-xs mt-1" style={{ color: 'rgba(255,255,255,0.4)' }}>
          Independent, licensed financial planners — each operating under their own FSP licence.
        </p>
      </div>

      {TEAM.map(member => (
        <div key={member.name} className="rounded-2xl p-4"
          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <div className="flex items-center gap-3 mb-3">
            <div className="w-12 h-12 rounded-full flex-shrink-0 flex items-center justify-center font-black text-sm"
              style={{ background: `${member.color}20`, color: member.color, border: `1px solid ${member.color}40` }}>
              {member.initials}
            </div>
            <div>
              <p className="font-bold text-sm" style={{ color: '#ECFDF5' }}>{member.name}</p>
              <p className="text-[11px]" style={{ color: 'rgba(255,255,255,0.5)' }}>{member.title}</p>
            </div>
          </div>
          <div className="rounded-xl px-3 py-2 mb-2"
            style={{ background: 'rgba(52,211,153,0.05)', border: '1px solid rgba(52,211,153,0.12)' }}>
            <p className="text-[10px] font-semibold" style={{ color: 'rgba(52,211,153,0.7)' }}>{member.designation}</p>
          </div>
          <p className="text-[11px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.4)' }}>{member.bio}</p>
        </div>
      ))}

      <div className="rounded-xl p-3 text-center"
        style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}>
        <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.3)' }}>
          All Partridg3 advisers are independently licensed under the FAIS Act (No. 37 of 2002) and regulated by the FSCA of South Africa.
        </p>
      </div>

      <AdviceCTA />
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function PublicCalc() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab') as AnyTab | null;
  const [active, setActive] = useState<AnyTab>(
    ALL_TABS.some(t => t.key === tabParam) ? (tabParam as AnyTab) : 'life'
  );

  function switchTab(key: AnyTab) {
    setActive(key);
    setSearchParams({ tab: key }, { replace: true });
  }

  function shareOnWhatsApp() {
    const url = window.location.href;
    const msg = encodeURIComponent(`Check out this free financial calculator from Partridg3 💚\n\n${url}\n\nNo sign-up required — just enter your numbers and see your gap instantly.`);
    window.open(`https://wa.me/?text=${msg}`, '_blank');
  }

  const calcTab = CALC_TABS.find(t => t.key === active);
  const tab = ALL_TABS.find(t => t.key === active)!;

  return (
    <div className="min-h-screen" style={{ background: '#080E0B' }}>
      {/* Header */}
      <header className="sticky top-0 z-10 px-4 py-3 flex items-center justify-between"
        style={{ background: 'rgba(8,14,11,0.95)', backdropFilter: 'blur(20px)', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
        <div className="flex items-center gap-2.5">
          <P3Logo size={30} />
          <div>
            <div className="font-black text-sm tracking-tight leading-none text-white">
              PARTRIDG<span style={{ color: '#34D399' }}>3</span>
            </div>
            <div className="text-[9px] leading-none mt-0.5" style={{ color: 'rgba(255,255,255,0.28)' }}>Free Calculators</div>
          </div>
        </div>
        <button onClick={shareOnWhatsApp}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold"
          style={{ background: '#25D366', color: '#fff', boxShadow: '0 2px 12px rgba(37,211,102,0.25)' }}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="white">
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
          </svg>
          Share
        </button>
      </header>

      {/* Hero text */}
      {active !== 'about' && active !== 'team' && (
        <div className="px-4 pt-4 pb-2 text-center">
          <p className="text-xs" style={{ color: 'rgba(255,255,255,0.3)' }}>
            Free · Anonymous · No sign-up required
          </p>
        </div>
      )}

      {/* Tab bar */}
      <div className="px-4 pb-2 overflow-x-auto">
        <div className="flex gap-1.5 min-w-max py-1">
          {ALL_TABS.map(t => (
            <button key={t.key} onClick={() => switchTab(t.key)}
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold whitespace-nowrap transition-all"
              style={active === t.key ? {
                background: 'rgba(52,211,153,0.12)',
                color: '#34D399',
                border: '1px solid rgba(52,211,153,0.25)',
              } : {
                background: 'rgba(255,255,255,0.04)',
                color: 'rgba(255,255,255,0.35)',
                border: '1px solid rgba(255,255,255,0.07)',
              }}>
              <span className="text-xs leading-none">{t.icon}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="px-4 pb-8">
        {calcTab && (
          <div className="rounded-2xl p-4 mb-4"
            style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
            <div className="flex items-center gap-2 mb-4">
              <span className="text-lg leading-none">{tab.icon}</span>
              <h2 className="font-bold text-sm" style={{ color: '#ECFDF5' }}>{tab.label} Calculator</h2>
              <span className="text-[9px] px-2 py-0.5 rounded-full ml-auto font-bold"
                style={{ background: 'rgba(52,211,153,0.08)', color: '#34D399', border: '1px solid rgba(52,211,153,0.15)' }}>
                LIVE
              </span>
            </div>
            {active === 'life'   && <LifeCalc />}
            {active === 'ip'     && <IPCalc />}
            {active === 'cd'     && <CDCalc />}
            {active === 'dd'     && <DDCalc />}
            {active === 'ret'    && <RetirementCalc />}
            {active === 'emerg'  && <EmergencyCalc />}
            {active === 'estate' && <EstateCalc />}
          </div>
        )}
        {active === 'about' && <AboutUs />}
        {active === 'team'  && <OurTeam />}
      </div>

      {/* FAIS Disclaimer */}
      <div className="px-4 pb-8">
        <div className="rounded-xl p-4 space-y-2"
          style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}>
          <p className="text-[9px] font-bold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.2)' }}>
            Important Disclaimer
          </p>
          <p className="text-[9px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.25)' }}>
            These calculators are for illustrative purposes only and do not constitute financial advice as defined in the Financial Advisory and Intermediary Services (FAIS) Act No. 37 of 2002. All results are estimates based on the inputs you provide and standard industry assumptions (4.5% real, above-inflation investment return; 4% sustainable retirement drawdown rate). Actual cover requirements may differ based on your full financial profile, goals, health, and existing policies.
          </p>
          <p className="text-[9px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.2)' }}>
            To receive personalised financial advice, you must engage with a licensed Financial Services Provider (FSP) registered with the Financial Sector Conduct Authority (FSCA) of South Africa. Partridg3 (Pty) Ltd is a technology platform. All advice is given by independently licensed advisers operating in their personal professional capacity under the FAIS Act. Your personal information is processed in accordance with the Protection of Personal Information Act (POPIA) No. 4 of 2013.
          </p>
          <p className="text-[9px]" style={{ color: 'rgba(255,255,255,0.12)' }}>
            FAIS Act 37 of 2002 · POPIA Act 4 of 2013 · FSCA · TCF Framework · © {new Date().getFullYear()} Partridg3 (Pty) Ltd
          </p>
        </div>
      </div>
    </div>
  );
}
