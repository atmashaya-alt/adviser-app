import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { useSearchParams } from 'react-router-dom';

const fmt = (n: number) => 'R ' + Math.round(n).toLocaleString('en-ZA');

function calcMastersFee(estate: number): number {
  if (estate <= 250_000) return 600;
  if (estate <= 500_000) return 1_000;
  if (estate <= 750_000) return 1_500;
  if (estate <= 1_000_000) return 2_000;
  const chunks = Math.ceil((estate - 1_000_000) / 100_000);
  return Math.min(7_000, 2_000 + chunks * 600);
}

function calcConveyancing(propValue: number): number {
  if (propValue <= 100_000) return 4_000;
  if (propValue <= 250_000) return 6_000;
  if (propValue <= 500_000) return 9_000;
  if (propValue <= 1_000_000) return 14_000;
  if (propValue <= 2_000_000) return 22_000;
  if (propValue <= 5_000_000) return 35_000;
  return 55_000;
}

interface Results {
  executorFee: number;
  estateDuty: number;
  mastersFee: number;
  advertising: number;
  conveyancing: number;
  total: number;
  net: number;
  pct: number;
  liquidityRisk: boolean;
}

export default function EstateCosts() {
  const [searchParams] = useSearchParams();
  const prefilledSaId = searchParams.get('saId') || '';

  const [estate, setEstate] = useState('');
  const [spouse, setSpouse] = useState(false);
  const [hasProperty, setHasProperty] = useState(false);
  const [property, setProperty] = useState('');
  const [clientSaId, setClientSaId] = useState(prefilledSaId);
  const [results, setResults] = useState<Results | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  function calculate() {
    const e = parseFloat(estate) || 0;
    if (!e) return;
    const p = hasProperty ? (parseFloat(property) || 0) : 0;

    const executorFee = e * 0.035 * 1.15;
    const abatement = spouse ? 7_000_000 : 3_500_000;
    const dutiable = Math.max(0, e - abatement);
    let estateDuty = 0;
    if (dutiable > 0) {
      const at20 = Math.min(dutiable, 30_000_000 - abatement);
      estateDuty = at20 * 0.20 + Math.max(0, dutiable - at20) * 0.25;
    }
    const mastersFee = calcMastersFee(e);
    const advertising = 1_500;
    const conveyancing = p > 0 ? calcConveyancing(p) : 0;
    const total = executorFee + estateDuty + mastersFee + advertising + conveyancing;
    const net = Math.max(0, e - total);

    setResults({
      executorFee, estateDuty, mastersFee, advertising,
      conveyancing, total, net,
      pct: total / e * 100,
      liquidityRisk: total > e * 0.15,
    });
  }

  async function saveToSupabase() {
    if (!results) return;
    setSaving(true);
    await supabase.from('estate_calculator_submissions').insert({
      gross_estate: parseFloat(estate) || 0,
      has_surviving_spouse: spouse,
      property_value: hasProperty ? (parseFloat(property) || 0) : 0,
      executor_fee: results.executorFee,
      estate_duty: results.estateDuty,
      masters_fee: results.mastersFee,
      advertising_cost: results.advertising,
      conveyancing_cost: results.conveyancing,
      total_cost: results.total,
      net_to_beneficiaries: results.net,
      sa_id_number: clientSaId || null,
      source: 'adviser_app',
    });
    setSaved(true);
    setSaving(false);
  }

  const card = 'rounded-2xl p-4 mb-3';
  const darkCard = { background: 'rgba(255,255,255,0.04)', border: '1.5px solid rgba(255,255,255,0.08)' };
  const input = 'w-full px-3 py-2.5 text-sm rounded-xl text-white';
  const inputStyle = { background: 'rgba(255,255,255,0.06)', border: '1.5px solid rgba(255,255,255,0.12)', outline: 'none' };

  return (
    <div className="px-4 py-6 max-w-xl mx-auto">
      <div className="mb-5">
        <h1 className="text-xl font-bold tracking-tight mb-1 text-white">Estate Costs Calculator</h1>
        <p className="text-sm" style={{ color: 'rgba(255,255,255,0.5)' }}>
          Run an estate wind-up estimate for a client. Save it to their profile.
        </p>
      </div>

      {/* Input card */}
      <div className={`${card} space-y-4`} style={darkCard}>

        <div>
          <label className="block text-xs font-semibold mb-1.5 text-white">Gross estate value (ZAR)</label>
          <input
            type="number" className={input} style={inputStyle}
            placeholder="e.g. 5000000"
            value={estate}
            onChange={e => { setEstate(e.target.value); setResults(null); setSaved(false); }}
          />
          <p className="mt-1 text-[10px]" style={{ color: 'rgba(255,255,255,0.35)' }}>
            Property, investments, RAs, bank accounts, vehicles
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5 text-white">Client SA ID (optional)</label>
          <input
            type="text" className={input} style={inputStyle}
            placeholder="Links estimate to client profile"
            value={clientSaId}
            onChange={e => setClientSaId(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => { setSpouse(!spouse); setResults(null); setSaved(false); }}
            className={`w-10 h-5 rounded-full transition-all relative ${spouse ? 'bg-emerald-500' : 'bg-gray-700'}`}
          >
            <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${spouse ? 'left-5' : 'left-0.5'}`} />
          </button>
          <span className="text-sm text-white">Surviving spouse inherits (doubles abatement to R7m)</span>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => { setHasProperty(!hasProperty); setProperty(''); setResults(null); setSaved(false); }}
            className={`w-10 h-5 rounded-full transition-all relative ${hasProperty ? 'bg-emerald-500' : 'bg-gray-700'}`}
          >
            <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${hasProperty ? 'left-5' : 'left-0.5'}`} />
          </button>
          <span className="text-sm text-white">Estate includes property</span>
        </div>

        {hasProperty && (
          <div>
            <label className="block text-xs font-semibold mb-1.5 text-white">Property value (ZAR)</label>
            <input
              type="number" className={input} style={inputStyle}
              placeholder="e.g. 2500000"
              value={property}
              onChange={e => { setProperty(e.target.value); setResults(null); setSaved(false); }}
            />
          </div>
        )}

        <button
          onClick={calculate}
          className="w-full py-3 rounded-xl text-sm font-semibold text-white"
          style={{ background: 'linear-gradient(135deg,#059669,#047857)', boxShadow: '0 2px 8px rgba(5,150,105,0.3)' }}
        >
          Calculate estate costs
        </button>
      </div>

      {/* Results */}
      {results && (
        <div className={card} style={{ background: 'rgba(5,150,105,0.06)', border: '1.5px solid rgba(5,150,105,0.2)' }}>
          <div className="mb-3">
            <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: 'rgba(52,211,153,0.6)' }}>
              Total estate costs
            </p>
            <p className="text-3xl font-bold text-red-400">{fmt(results.total)}</p>
            <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.4)' }}>
              {results.pct.toFixed(1)}% of gross estate
            </p>
          </div>

          <div className="space-y-2 pb-3 border-b" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
            {[
              ["Executor's fees (3.5% + VAT)", results.executorFee],
              ['Estate duty', results.estateDuty],
              ["Master's fees", results.mastersFee],
              ['Advertising', results.advertising],
              ...(results.conveyancing > 0 ? [['Conveyancing', results.conveyancing]] : []),
            ].map(([label, value]) => (
              <div key={label as string} className="flex items-center justify-between text-sm">
                <span style={{ color: 'rgba(255,255,255,0.5)' }}>{label as string}</span>
                <span className="font-semibold tabular-nums text-white">{fmt(value as number)}</span>
              </div>
            ))}
          </div>

          <div className="mt-3 px-3 py-2.5 rounded-xl" style={{ background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.15)' }}>
            <p className="text-xs font-semibold mb-0.5" style={{ color: '#34D399' }}>Net to beneficiaries</p>
            <p className="text-2xl font-bold" style={{ color: '#34D399' }}>{fmt(results.net)}</p>
          </div>

          {results.liquidityRisk && (
            <div className="mt-3 px-3 py-2.5 rounded-xl" style={{ background: 'rgba(217,119,6,0.1)', border: '1px solid rgba(217,119,6,0.25)' }}>
              <p className="text-xs font-semibold mb-0.5" style={{ color: '#F59E0B' }}>⚠ Liquidity risk — discuss estate cover</p>
              <p className="text-[11px]" style={{ color: 'rgba(255,255,255,0.45)' }}>
                Costs exceed 15% of estate. Funds must be available in cash before transfer. Life cover via an estate plan can fund these costs tax-efficiently.
              </p>
            </div>
          )}

          <div className="mt-3 space-y-2">
            {!saved ? (
              <button
                onClick={saveToSupabase}
                disabled={saving}
                className="w-full py-3 rounded-xl text-sm font-semibold text-white"
                style={{ background: saving ? 'rgba(5,150,105,0.3)' : 'linear-gradient(135deg,#059669,#047857)' }}
              >
                {saving ? 'Saving…' : 'Save estimate' + (clientSaId ? ' to client profile' : '')}
              </button>
            ) : (
              <div className="py-3 text-center text-sm font-semibold" style={{ color: '#34D399' }}>
                ✓ Saved
              </div>
            )}
          </div>

          <p className="mt-3 text-[10px] text-center" style={{ color: 'rgba(255,255,255,0.25)' }}>
            Estimates only. Executor fees 3.5% + 15% VAT. Estate duty abatement R3.5m / R7m. Master's fees per official tariff.
          </p>
        </div>
      )}
    </div>
  );
}
