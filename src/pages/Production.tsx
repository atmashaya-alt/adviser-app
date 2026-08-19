import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';

type PolicyRow = { sa_id_number: string; current_stage: string; policy_active_at?: string; first_premium_at?: string; policy_issued_at?: string; updated_at?: string };
type ClientRow = { sa_id_number: string; full_name?: string; insurer?: string; monthly_premium?: number; product?: string };
type CommRow   = { amount: number; commission_type?: string; created_at: string };

const STAGE_META: Record<string, { label: string; color: string }> = {
  POLICY_ACTIVE:   { label: 'Active',        color: '#059669' },
  FIRST_PREMIUM:   { label: 'First Premium', color: '#D97706' },
  POLICY_ISSUED:   { label: 'Issued',        color: '#2563EB' },
};

function monthStart() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
}

function fmt(iso?: string) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function Production() {
  const [policies, setPolicies]   = useState<PolicyRow[]>([]);
  const [clients, setClients]     = useState<Record<string, ClientRow>>({});
  const [comms, setComms]         = useState<CommRow[]>([]);
  const [loading, setLoading]     = useState(true);
  const [tab, setTab]             = useState<'active' | 'commission'>('active');

  useEffect(() => {
    async function load() {
      const [polRes, commRes] = await Promise.all([
        supabase
          .from('client_case_status')
          .select('sa_id_number,current_stage,policy_active_at,first_premium_at,policy_issued_at,updated_at')
          .in('current_stage', ['POLICY_ISSUED', 'FIRST_PREMIUM', 'POLICY_ACTIVE'])
          .order('updated_at', { ascending: false }),
        supabase
          .from('commissions')
          .select('amount,commission_type,created_at')
          .order('created_at', { ascending: false })
          .limit(50),
      ]);

      const pols = (polRes.data as PolicyRow[]) || [];
      setPolicies(pols);
      setComms((commRes.data as CommRow[]) || []);

      if (pols.length > 0) {
        const ids = pols.map(p => p.sa_id_number);
        const { data: clientData } = await supabase
          .from('clients')
          .select('sa_id_number,full_name,insurer,monthly_premium,product')
          .in('sa_id_number', ids);
        const map: Record<string, ClientRow> = {};
        ((clientData as ClientRow[]) || []).forEach(c => { map[c.sa_id_number] = c; });
        setClients(map);
      }
      setLoading(false);
    }
    load();
  }, []);

  const thisMonth      = useMemo(() => policies.filter(p => p.updated_at && p.updated_at >= monthStart()), [policies]);
  const active         = useMemo(() => policies.filter(p => p.current_stage === 'POLICY_ACTIVE'), [policies]);
  const firstPremium   = useMemo(() => policies.filter(p => p.current_stage === 'FIRST_PREMIUM'), [policies]);
  const issued         = useMemo(() => policies.filter(p => p.current_stage === 'POLICY_ISSUED'), [policies]);
  const premiumInForce = useMemo(
    () => active.reduce((s, p) => s + (clients[p.sa_id_number]?.monthly_premium || 0), 0),
    [active, clients]
  );
  const commThisMonth  = useMemo(
    () => comms.filter(c => c.created_at >= monthStart()).reduce((s, c) => s + c.amount, 0),
    [comms]
  );
  const commTotal      = useMemo(() => comms.reduce((s, c) => s + c.amount, 0), [comms]);

  return (
    <div className="px-4 pt-6 pb-4 max-w-lg mx-auto">
      <div className="mb-5">
        <h1 className="text-white text-xl font-bold">Production</h1>
        <p className="text-[#4A6B5E] text-xs mt-0.5">{policies.length} policies in force</p>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-3 mb-5">
        <div className="card p-4">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-1">Active Policies</div>
          <div className="text-2xl font-bold text-[#059669]">{active.length}</div>
          <div className="text-[10px] text-[#4A6B5E] mt-0.5">+{firstPremium.length} at first premium</div>
        </div>
        <div className="card p-4">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-1">This Month</div>
          <div className="text-2xl font-bold text-[#D97706]">{thisMonth.length}</div>
          <div className="text-[10px] text-[#4A6B5E] mt-0.5">new policies accepted</div>
        </div>
        <div className="card p-4">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-1">Premium in Force</div>
          <div className="text-lg font-bold text-[#C9A96E]">
            {premiumInForce > 0 ? `R ${premiumInForce.toLocaleString('en-ZA')}` : '—'}
          </div>
          <div className="text-[10px] text-[#4A6B5E] mt-0.5">per month</div>
        </div>
        <div className="card p-4">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-1">Commission MTD</div>
          <div className="text-lg font-bold text-[#059669]">
            {commThisMonth > 0 ? `R ${commThisMonth.toLocaleString('en-ZA')}` : '—'}
          </div>
          <div className="text-[10px] text-[#4A6B5E] mt-0.5">this month</div>
        </div>
      </div>

      {/* Tab strip */}
      <div className="flex gap-1 mb-4 bg-[#1A2E26] rounded-xl p-1">
        {(['active', 'commission'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
              tab === t ? 'bg-[#059669] text-white' : 'text-[#4A6B5E] hover:text-white'
            }`}>
            {t === 'active' ? 'Policies' : 'Commission'}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 card animate-pulse" />)}
        </div>
      ) : tab === 'active' ? (
        policies.length === 0 ? (
          <div className="card p-10 text-center">
            <div className="text-4xl mb-3">📈</div>
            <div className="text-white font-semibold text-sm mb-1">No policies in production yet</div>
            <div className="text-[#4A6B5E] text-xs">Clients reaching Policy Issued and beyond will appear here.</div>
          </div>
        ) : (
          <div className="space-y-3">
            {policies.map(p => {
              const client = clients[p.sa_id_number];
              const sm = STAGE_META[p.current_stage] || { label: p.current_stage, color: '#4A6B5E' };
              return (
                <div key={p.sa_id_number} className="card p-4">
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div>
                      <div className="text-white font-semibold text-sm">{client?.full_name || p.sa_id_number}</div>
                      <div className="text-[#4A6B5E] text-xs">{client?.insurer}{client?.product ? ` · ${client.product}` : ''}</div>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                      style={{ color: sm.color, background: sm.color + '20' }}>
                      {sm.label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-[#2D4A3E]">
                    {client?.monthly_premium ? (
                      <span className="text-[#C9A96E] text-xs font-semibold">R {Number(client.monthly_premium).toLocaleString('en-ZA')}/mo</span>
                    ) : <span />}
                    <span className="text-[#4A6B5E] text-[10px]">
                      {p.current_stage === 'POLICY_ACTIVE' ? `Active ${fmt(p.policy_active_at)}` :
                       p.current_stage === 'FIRST_PREMIUM' ? `1st prem ${fmt(p.first_premium_at)}` :
                       `Issued ${fmt(p.policy_issued_at)}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        comms.length === 0 ? (
          <div className="card p-10 text-center">
            <div className="text-4xl mb-3">💰</div>
            <div className="text-white font-semibold text-sm mb-1">No commission records yet</div>
            <div className="text-[#4A6B5E] text-xs">Commission entries will appear here once captured.</div>
          </div>
        ) : (
          <>
            <div className="card p-4 mb-3">
              <div className="flex justify-between items-center">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-1">Total Commission</div>
                  <div className="text-xl font-bold text-[#C9A96E]">R {commTotal.toLocaleString('en-ZA')}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-1">This Month</div>
                  <div className="text-xl font-bold text-[#059669]">R {commThisMonth.toLocaleString('en-ZA')}</div>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              {comms.map((c, i) => (
                <div key={i} className="card p-3 flex items-center justify-between">
                  <div>
                    <div className="text-white text-sm font-semibold">R {c.amount.toLocaleString('en-ZA')}</div>
                    <div className="text-[#4A6B5E] text-xs">{c.commission_type || 'Commission'}</div>
                  </div>
                  <div className="text-[#4A6B5E] text-[10px]">{fmt(c.created_at)}</div>
                </div>
              ))}
            </div>
          </>
        )
      )}
    </div>
  );
}
