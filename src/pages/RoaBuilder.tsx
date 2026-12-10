import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  assembleRoa, adviserSelections, selValues, validateRoa, generateRoaHtml,
  type RoaAssembled, type AdviserFields, type AdviserSelection,
} from '../lib/roa';

const R = (n: number, m = false) => n > 0 ? 'R ' + Math.round(n).toLocaleString('en-ZA') + (m ? '/mo' : '') : '—';

export default function RoaBuilder() {
  const { fnaId } = useParams<{ fnaId: string }>();
  const navigate = useNavigate();

  const [a, setA] = useState<RoaAssembled | null>(null);
  const [fields, setFields] = useState<AdviserFields>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [signed, setSigned] = useState(false);
  const [roaId, setRoaId] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!fnaId) return;
    (async () => {
      try {
        const asm = await assembleRoa(fnaId);
        setA(asm);
        const { data: existing } = await supabase.from('roa_records')
          .select('id, fields, status, finalised_at').eq('fna_id', fnaId)
          .order('created_at', { ascending: false }).limit(1).maybeSingle();
        if (existing) {
          setRoaId(existing.id as string);
          setFields((existing.fields as AdviserFields) || {});
          if (existing.finalised_at) setDone(existing.finalised_at as string);
        }
      } catch (e) {
        setErr((e as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, [fnaId]);

  const sels: AdviserSelection[] = useMemo(() => a ? adviserSelections(a) : [], [a]);
  const blockers = useMemo(() => a ? validateRoa(a, fields) : [], [a, fields]);
  const doneCount = sels.filter(s => selValues(fields, s.key).length >= (s.kind === 'single' ? 1 : (s.min ?? 1))).length;

  function setSingle(key: string, value: string) { setFields(f => ({ ...f, [key]: value })); }
  function toggleMulti(key: string, value: string) {
    setFields(f => {
      const cur = new Set(selValues(f, key));
      cur.has(value) ? cur.delete(value) : cur.add(value);
      return { ...f, [key]: [...cur].join('|') };
    });
  }
  function setNote(key: string, value: string) { setFields(f => ({ ...f, [`${key}__note`]: value })); }

  async function persist(status: string, extra: Record<string, unknown> = {}) {
    if (!a || !fnaId) return null;
    const payload = {
      fna_id: fnaId, sa_id_number: a.saId, adviser_id: a.adviserId,
      is_replacement: a.replacement.detected, fields, status,
      updated_at: new Date().toISOString(), ...extra,
    };
    if (roaId) { await supabase.from('roa_records').update(payload).eq('id', roaId); return roaId; }
    const { data } = await supabase.from('roa_records').insert(payload).select('id').single();
    const id = (data?.id as string) ?? null;
    if (id) setRoaId(id);
    return id;
  }

  async function generate() {
    if (!a || !fnaId || blockers.length || !signed) return;
    setBusy(true); setErr('');
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const adviserName = (user?.user_metadata?.full_name as string) || user?.email || '';
      const practiceId = (user?.user_metadata?.practice_id as string) || user?.id;
      const [{ data: branding }, { data: prof }] = await Promise.all([
        supabase.from('fsp_branding').select('practice_name, fsp_number').eq('practice_id', practiceId).maybeSingle(),
        supabase.from('adviser_profiles').select('fsca_rep_number, display_name').eq('user_id', user?.id).maybeSingle(),
      ]);
      const ctx = {
        fspName: (branding?.practice_name as string) || '',
        fspNumber: (branding?.fsp_number as string) || '',
        adviserName: (prof?.display_name as string) || adviserName,
        repNumber: (prof?.fsca_rep_number as string) || '',
      };
      const html = generateRoaHtml(a, fields, ctx);
      const now = new Date().toISOString();
      await persist('FINALISED', { html, finalised_at: now, adviser_signed_at: now });
      await supabase.from('client_case_status').update({ roa_generated_at: now }).eq('sa_id_number', a.saId);
      setDone(now);
      const w = window.open('', '_blank');
      if (w) { w.document.write(html); w.document.close(); setTimeout(() => w.print(), 500); }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="p-8 text-white/50">Loading…</div>;
  if (err && !a) return <div className="p-8 text-[#F87171]">{err}</div>;
  if (!a) return null;

  return (
    <div className="max-w-3xl mx-auto px-6 py-8 text-white">
      <button onClick={() => navigate(-1)} className="text-white/40 hover:text-white text-sm mb-4">← Back</button>
      <h1 className="text-xl font-bold">Advice Engagement Record — {a.clientName}</h1>
      <p className="text-white/40 text-sm mt-1">
        A platform record that allocates responsibility to you and your FSP. <strong className="text-white/70">Not the statutory
        Record of Advice</strong> — you still complete that on your FSP's templates. Confirm the engagement by selecting below.
        {a.replacement.detected && <span className="text-[#FBBF24]"> Replacement detected — Part B applies.</span>}
      </p>

      {done && (
        <div className="mt-4 rounded-xl p-3 text-sm" style={{ background: 'rgba(52,211,153,0.08)', color: '#34D399', border: '1px solid rgba(52,211,153,0.25)' }}>
          ✓ Finalised {new Date(done).toLocaleString('en-ZA')}. The client can now sign it on Covey.
        </div>
      )}

      {/* Assembled facts */}
      <div className="mt-5 rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid #2D4A3E' }}>
        <div className="text-xs uppercase tracking-wider text-white/40 mb-2">Assembled by the system</div>
        <table className="w-full text-xs">
          <thead><tr className="text-white/40 text-left">
            <th className="pb-1">Need</th><th className="pb-1 text-right">Has</th><th className="pb-1 text-right">Sys need</th><th className="pb-1 text-right">Sys gap</th><th className="pb-1 text-right">Adviser</th>
          </tr></thead>
          <tbody>
            {a.needs.map(n => (
              <tr key={n.key} className="border-t border-white/5">
                <td className="py-1">{n.label}{n.diff && <span className="text-[#FBBF24]"> ●</span>}</td>
                <td className="py-1 text-right font-mono">{R(n.has, n.monthly)}</td>
                <td className="py-1 text-right font-mono">{R(n.sysNeed, n.monthly)}</td>
                <td className="py-1 text-right font-mono">{R(n.sysGap, n.monthly)}</td>
                <td className="py-1 text-right font-mono text-[#34D399]">{n.advNeed != null ? R(n.advNeed, n.monthly) : '= sys'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="text-[11px] text-white/40 mt-3 space-y-0.5">
          <div>Priorities — close first: {a.priorities.top.join(', ') || '—'} · can wait: {a.priorities.bottom.join(', ') || '—'}</div>
          <div>Chosen solution: {a.products.map(p => `${p.label} (${p.provider || p.product})`).join(' · ') || 'none'}</div>
          <div className={a.products.length > 0 && a.quotes.length === 0 ? 'text-[#FBBF24]' : ''}>
            Quotes considered: {a.quotes.length}{a.quotes.filter(q => q.outcome === 'SET_ASIDE').length ? ` · ${a.quotes.filter(q => q.outcome === 'SET_ASIDE').length} set aside` : ''}
            {a.products.length > 0 && a.quotes.length === 0 && ' — upload them on Financial Profile'}
          </div>
          <div>Total new premium: {R(a.affordability.totalPremium, true)}{a.affordability.pct != null ? ` · ${a.affordability.pct}% of income` : ''}</div>
          {a.deferred.length > 0 && <div className="text-[#FBBF24]">Deferred: {a.deferred.map(d => d.label).join(', ')}</div>}
        </div>
      </div>

      {/* Adviser selections */}
      <div className="mt-5 space-y-4">
        {sels.map(s => {
          const chosen = new Set(selValues(fields, s.key));
          const enough = chosen.size >= (s.kind === 'single' ? 1 : (s.min ?? 1));
          return (
            <div key={s.key} className="rounded-xl p-3" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div className="flex items-center gap-2 text-sm font-semibold mb-1">
                <span className={enough ? 'text-[#34D399]' : 'text-white/50'}>{enough ? '✓' : '○'}</span>
                {s.label}{s.kind === 'multi' && <span className="text-white/30 font-normal text-xs">(select {s.min ?? 1}+)</span>}
              </div>
              <div className="space-y-1.5">
                {s.options.map(o => {
                  const on = chosen.has(o.value);
                  return (
                    <button key={o.value} type="button"
                      onClick={() => s.kind === 'single' ? setSingle(s.key, o.value) : toggleMulti(s.key, o.value)}
                      className="w-full text-left text-xs px-2.5 py-2 rounded-lg flex items-start gap-2 transition-colors"
                      style={{
                        background: on ? 'rgba(52,211,153,0.12)' : 'rgba(255,255,255,0.03)',
                        border: `1px solid ${on ? 'rgba(52,211,153,0.4)' : 'rgba(255,255,255,0.1)'}`,
                        color: on ? '#fff' : 'rgba(255,255,255,0.7)',
                      }}>
                      <span className="flex-shrink-0">{s.kind === 'single' ? (on ? '●' : '○') : (on ? '☑' : '☐')}</span>
                      <span>{o.label}</span>
                    </button>
                  );
                })}
              </div>
              {s.note && (
                <input
                  value={fields[`${s.key}__note`] || ''}
                  onChange={e => setNote(s.key, e.target.value)}
                  placeholder="Optional short note (specific to this client)"
                  className="mt-2 w-full rounded-lg px-2.5 py-1.5 text-xs text-white"
                  style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.12)', outline: 'none' }}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Sign-off */}
      <div className="mt-6 rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid #2D4A3E' }}>
        <div className="text-sm mb-2">{doneCount} / {sels.length} sections confirmed</div>
        {blockers.length > 0 && (
          <ul className="text-[11px] text-[#FBBF24] mb-3 space-y-0.5">
            {blockers.slice(0, 10).map((b, i) => <li key={i}>• {b}</li>)}
          </ul>
        )}
        <label className="flex items-start gap-2 text-xs text-white/70 mb-3">
          <input type="checkbox" checked={signed} onChange={e => setSigned(e.target.checked)} className="mt-0.5" />
          I conducted this needs analysis and product analysis personally and exercised my own professional judgement.
          I used the Partridg3 platform as an analysis aid only. I have completed, or will complete, the FSP's formal
          Record of Advice and statutory disclosures on the FSP's own templates. I and my FSP retain sole responsibility
          for the advice and the financial planning; Partridg3 bears none.
        </label>
        <button
          onClick={generate}
          disabled={busy || blockers.length > 0 || !signed}
          className="w-full py-3 rounded-xl text-sm font-semibold disabled:opacity-40"
          style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
          {busy ? 'Generating…' : done ? '↻ Regenerate Engagement Record' : 'Generate Engagement Record'}
        </button>
        {err && <div className="text-[#F87171] text-xs mt-2">{err}</div>}
      </div>
    </div>
  );
}
