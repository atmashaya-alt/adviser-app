import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

// Pillar keys match client-portal/src/lib/wellnessScore.ts
const PILLAR_LABEL: Record<string, string> = {
  life: 'Life Cover', ip: 'Income Protection', ret: 'Retirement', cd: 'Capital Disability',
  dd: 'Dread Disease', ef: 'Emergency Fund', est: 'Estate Liquidity', funeral: 'Funeral Cover',
  will: 'Will & Testament', sti: 'Short-term Insurance', health: 'Health Cover',
};
const lbl = (k: string) => PILLAR_LABEL[k] ?? k;

type Priorities = { fna_id?: string | null; top?: string[]; bottom?: string[] } | null;

/**
 * Read-only view of the client's priorities gate + a combined readiness signal.
 * Both gates passed (priorities ranked + explicit go-ahead) = an engaged client.
 */
export default function PrioritiesReadout({ saId }: { saId: string | undefined }) {
  const [row, setRow] = useState<{
    priorities_set_at: string | null;
    priorities_set_by: string | null;
    client_priorities: Priorities;
    proceed_to_quotes_at: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!saId) return;
    supabase.from('client_case_status')
      .select('priorities_set_at, priorities_set_by, client_priorities, proceed_to_quotes_at')
      .eq('sa_id_number', saId).maybeSingle()
      .then(({ data }) => { setRow(data as never); setLoading(false); });
  }, [saId]);

  if (loading || !row) return null;

  const p = row.client_priorities ?? {};
  const top = Array.isArray(p.top) ? p.top : [];
  const bottom = Array.isArray(p.bottom) ? p.bottom : [];
  const hasPriorities = !!row.priorities_set_at && top.length > 0;
  const cleared = !!row.proceed_to_quotes_at;

  const chip = cleared && hasPriorities
    ? { c: '#34D399', bg: 'rgba(52,211,153,0.12)', t: '🟢 Priorities set · cleared to quote' }
    : cleared
    ? { c: '#FBBF24', bg: 'rgba(251,191,36,0.12)', t: '🟡 Cleared to quote · priorities not ranked' }
    : hasPriorities
    ? { c: '#FBBF24', bg: 'rgba(251,191,36,0.12)', t: '🟡 Priorities set · awaiting go-ahead' }
    : { c: 'rgba(255,255,255,0.55)', bg: 'rgba(255,255,255,0.05)', t: '⚪ Awaiting client priorities' };

  return (
    <div className="mt-4 pt-4" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="text-xs font-semibold text-white">Client priorities</div>
        <span className="text-[11px] font-semibold px-2 py-1 rounded-full"
          style={{ color: chip.c, background: chip.bg }}>{chip.t}</span>
      </div>

      {!hasPriorities ? (
        <div className="text-[11px]" style={{ color: 'rgba(255,255,255,0.4)' }}>
          Not yet ranked. The client picks their top and bottom needs on Covey before quotes are requested —
          or you can capture it with them in the appointment.
        </div>
      ) : (
        <div className="space-y-2">
          <div className="text-[11px]" style={{ color: 'rgba(255,255,255,0.4)' }}>
            Set by {row.priorities_set_by === 'ADVISER' ? 'adviser' : 'client'}
            {row.priorities_set_at && ` · ${new Date(row.priorities_set_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}`}
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: 'rgba(52,211,153,0.7)' }}>Close first</div>
            <ol className="space-y-0.5">
              {top.map((k, i) => (
                <li key={k} className="text-xs text-white flex gap-2">
                  <span style={{ color: '#34D399' }}>{i + 1}.</span> {lbl(k)}
                </li>
              ))}
            </ol>
          </div>
          {bottom.length > 0 && (
            <div>
              <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: 'rgba(255,255,255,0.35)' }}>Can wait</div>
              <div className="text-xs" style={{ color: 'rgba(255,255,255,0.55)' }}>{bottom.map(lbl).join(' · ')}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
