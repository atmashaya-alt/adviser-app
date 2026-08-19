import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

type Period = 'this_month' | 'last_month' | 'last_3' | 'this_year' | 'all';

type CommRow = {
  id?: string;
  sa_id_number: string;
  amount: number;
  commission_type: string;
  created_at: string;
  policy_number?: string;
  full_name?: string;
};

const PERIODS: { key: Period; label: string }[] = [
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'last_3',     label: '3 Months'   },
  { key: 'this_year',  label: 'This Year'  },
  { key: 'all',        label: 'All Time'   },
];

const CATEGORIES: { key: string; label: string; color: string; accent: string }[] = [
  { key: 'FUNERAL',         label: 'Funeral',         color: '#7C3AED', accent: '#7C3AED20' },
  { key: 'LIFE',            label: 'Life',            color: '#059669', accent: '#05966920' },
  { key: 'INVEST',          label: 'Invest',          color: '#2563EB', accent: '#2563EB20' },
  { key: 'HEALTH',          label: 'Health',          color: '#DC2626', accent: '#DC262620' },
  { key: 'SHORT_TERM',      label: 'Short-term',      color: '#D97706', accent: '#D9770620' },
  { key: 'ESTATE_PLANNING', label: 'Estate Planning', color: '#C9A96E', accent: '#C9A96E20' },
];

function periodBounds(p: Period): { from: string | null; to: string | null } {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  if (p === 'this_month')  return { from: new Date(y, m, 1).toISOString(), to: null };
  if (p === 'last_month')  return { from: new Date(y, m - 1, 1).toISOString(), to: new Date(y, m, 1).toISOString() };
  if (p === 'last_3')      return { from: new Date(y, m - 3, 1).toISOString(), to: null };
  if (p === 'this_year')   return { from: new Date(y, 0, 1).toISOString(), to: null };
  return { from: null, to: null };
}

function fmtAmt(n: number) {
  return 'R ' + n.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function surname(fullName?: string) {
  if (!fullName) return '—';
  const parts = fullName.trim().split(' ');
  return parts[parts.length - 1];
}

export default function Commission() {
  const [period, setPeriod] = useState<Period>('this_month');
  const [rows, setRows]     = useState<CommRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const [commRes, caseRes, clientRes] = await Promise.all([
        supabase.from('commissions')
          .select('sa_id_number,amount,commission_type,created_at')
          .order('created_at', { ascending: false }),
        supabase.from('client_case_status')
          .select('sa_id_number,policy_number'),
        supabase.from('clients')
          .select('sa_id_number,full_name'),
      ]);

      const policyMap: Record<string, string> = {};
      ((caseRes.data || []) as { sa_id_number: string; policy_number?: string }[])
        .forEach(r => { if (r.policy_number) policyMap[r.sa_id_number] = r.policy_number; });

      const nameMap: Record<string, string> = {};
      ((clientRes.data || []) as { sa_id_number: string; full_name?: string }[])
        .forEach(r => { nameMap[r.sa_id_number] = r.full_name || r.sa_id_number; });

      const merged: CommRow[] = ((commRes.data || []) as CommRow[]).map(c => ({
        ...c,
        policy_number: policyMap[c.sa_id_number],
        full_name:     nameMap[c.sa_id_number],
      }));

      setRows(merged);
      setLoading(false);
    }
    load();
  }, []);

  const { from, to } = useMemo(() => periodBounds(period), [period]);

  const filtered = useMemo(() => rows.filter(r => {
    const d = r.created_at;
    if (from && d < from) return false;
    if (to   && d >= to)  return false;
    return true;
  }), [rows, from, to]);

  const grandTotal = useMemo(() => filtered.reduce((s, r) => s + (r.amount || 0), 0), [filtered]);

  const byCategory = useMemo(() => CATEGORIES.map(cat => ({
    ...cat,
    items: filtered.filter(r =>
      (r.commission_type || '').toUpperCase().replace(/[- ]/g, '_') === cat.key
    ),
  })).filter(cat => cat.items.length > 0), [filtered]);

  const uncategorised = useMemo(() => filtered.filter(r => {
    const k = (r.commission_type || '').toUpperCase().replace(/[- ]/g, '_');
    return !CATEGORIES.some(c => c.key === k);
  }), [filtered]);

  const periodLabel = useMemo(() => PERIODS.find(p => p.key === period)?.label || '', [period]);

  return (
    <div className="px-4 pt-6 pb-36 max-w-lg mx-auto">
      {/* Header */}
      <div className="mb-5">
        <h1 className="text-white text-xl font-bold">Commission</h1>
        <p className="text-[#4A6B5E] text-xs mt-0.5">
          {loading ? '…' : `${filtered.length} record${filtered.length !== 1 ? 's' : ''} · ${periodLabel}`}
        </p>
      </div>

      {/* Period filter */}
      <div className="flex gap-2 overflow-x-auto pb-1 mb-5 scrollbar-hide">
        {PERIODS.map(p => (
          <button
            key={p.key}
            onClick={() => setPeriod(p.key)}
            className={`flex-shrink-0 text-[10px] font-semibold px-3 py-1.5 rounded-full transition-colors ${
              period === p.key
                ? 'bg-[#059669] text-white'
                : 'bg-[#1A2E26] text-[#4A6B5E] hover:text-white'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-28 card animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-12 text-center">
          <div className="text-4xl mb-3">💰</div>
          <div className="text-white font-semibold text-sm mb-1">No commission records</div>
          <div className="text-[#4A6B5E] text-xs">No entries found for {periodLabel.toLowerCase()}.</div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Per-category sections */}
          {byCategory.map(cat => {
            const catTotal = cat.items.reduce((s, r) => s + (r.amount || 0), 0);
            return (
              <div key={cat.key} className="card overflow-hidden">
                {/* Category header */}
                <div className="flex items-center justify-between px-4 py-3"
                  style={{ background: cat.accent, borderBottom: `1px solid ${cat.color}30` }}>
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: cat.color }} />
                    <span className="text-xs font-bold tracking-wide" style={{ color: cat.color }}>{cat.label}</span>
                    <span className="text-[9px] text-[#4A6B5E] font-medium">{cat.items.length} record{cat.items.length !== 1 ? 's' : ''}</span>
                  </div>
                  <span className="text-xs font-bold" style={{ color: cat.color }}>{fmtAmt(catTotal)}</span>
                </div>

                {/* Column headers */}
                <div className="grid grid-cols-[1fr_1fr_auto] gap-3 px-4 py-2 border-b border-[#2D4A3E]">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-[#2D4A3E]">Policy No.</span>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-[#2D4A3E]">Surname</span>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-[#2D4A3E] text-right">Amount</span>
                </div>

                {/* Rows */}
                {cat.items.map((r, i) => (
                  <div
                    key={i}
                    className={`grid grid-cols-[1fr_1fr_auto] gap-3 px-4 py-3 ${
                      i < cat.items.length - 1 ? 'border-b border-[#2D4A3E]' : ''
                    }`}
                  >
                    <span className="text-white text-xs font-mono truncate">
                      {r.policy_number || <span className="text-[#2D4A3E]">—</span>}
                    </span>
                    <span className="text-white text-xs truncate">{surname(r.full_name)}</span>
                    <span className="text-xs font-bold tabular-nums" style={{ color: cat.color }}>
                      {fmtAmt(r.amount || 0)}
                    </span>
                  </div>
                ))}
              </div>
            );
          })}

          {/* Uncategorised catch-all */}
          {uncategorised.length > 0 && (
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 bg-[#1A2E26] border-b border-[#2D4A3E]">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-[#4A6B5E]" />
                  <span className="text-xs font-bold text-[#4A6B5E]">Other</span>
                  <span className="text-[9px] text-[#4A6B5E]">{uncategorised.length} record{uncategorised.length !== 1 ? 's' : ''}</span>
                </div>
                <span className="text-xs font-bold text-[#4A6B5E]">
                  {fmtAmt(uncategorised.reduce((s, r) => s + (r.amount || 0), 0))}
                </span>
              </div>
              <div className="grid grid-cols-[1fr_1fr_auto] gap-3 px-4 py-2 border-b border-[#2D4A3E]">
                <span className="text-[9px] font-bold uppercase tracking-wider text-[#2D4A3E]">Policy No.</span>
                <span className="text-[9px] font-bold uppercase tracking-wider text-[#2D4A3E]">Surname</span>
                <span className="text-[9px] font-bold uppercase tracking-wider text-[#2D4A3E] text-right">Amount</span>
              </div>
              {uncategorised.map((r, i) => (
                <div key={i}
                  className={`grid grid-cols-[1fr_1fr_auto] gap-3 px-4 py-3 ${
                    i < uncategorised.length - 1 ? 'border-b border-[#2D4A3E]' : ''
                  }`}>
                  <span className="text-white text-xs font-mono truncate">
                    {r.policy_number || <span className="text-[#2D4A3E]">—</span>}
                  </span>
                  <span className="text-white text-xs truncate">{surname(r.full_name)}</span>
                  <span className="text-xs font-bold tabular-nums text-[#4A6B5E]">{fmtAmt(r.amount || 0)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sticky grand total */}
      {!loading && filtered.length > 0 && (
        <div className="fixed bottom-[60px] left-0 right-0 z-10 px-4 pb-2">
          <div className="max-w-lg mx-auto">
            <div className="card px-5 py-4 flex items-center justify-between shadow-xl"
              style={{ borderColor: '#C9A96E40', background: '#1A2E26' }}>
              <div>
                <div className="text-[9px] font-bold uppercase tracking-widest text-[#4A6B5E]">
                  Total · {periodLabel}
                </div>
                <div className="text-[10px] text-[#4A6B5E] mt-0.5">{filtered.length} entries across {byCategory.length} categories</div>
              </div>
              <div className="text-xl font-bold text-[#C9A96E] tabular-nums">{fmtAmt(grandTotal)}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
