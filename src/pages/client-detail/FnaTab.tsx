import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import ClientReadinessBrief from '../../components/ClientReadinessBrief';
import EmployerCard from './EmployerCard';
import QuotesConsideredCard from './QuotesConsideredCard';
import { fmt, TimelineRow } from './shared';
import type { Client, CaseStatus, FnaRecord } from './types';

interface FnaTabProps {
  saId: string;
  client: Client;
  cs: CaseStatus | null;
  fnaRecord: FnaRecord | null;
}

export default function FnaTab({ saId, client, cs, fnaRecord }: FnaTabProps) {
  const navigate = useNavigate();

  // WhatsApp flow triggers
  const [waFlowLoading, setWaFlowLoading] = useState(false);
  const [waFlowMsg,     setWaFlowMsg]     = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [docModal,      setDocModal]      = useState(false);
  const [docName,       setDocName]       = useState('');

  async function triggerWaFlow(flow: 'initial_booking' | 'document_request', documentName?: string) {
    if (!fnaRecord || !saId) return;
    setWaFlowLoading(true);
    setWaFlowMsg(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/wa-flow-trigger`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session?.access_token}` },
          body: JSON.stringify({ flow, client_sa_id: saId, fna_id: fnaRecord.id, document_name: documentName }),
        },
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Failed to send');
      const slots = (json as { slots_sent?: number }).slots_sent;
      setWaFlowMsg({
        type: 'ok',
        text: flow === 'document_request'
          ? 'Document request sent to client via WhatsApp.'
          : `Wellness report & ${slots ?? 0} slot${slots === 1 ? '' : 's'} sent to client.`,
      });
    } catch (e) {
      setWaFlowMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setWaFlowLoading(false);
    }
  }

  const TOTAL_STEPS = 14;
  const ADVISER_FIELDS = ['est_adviser_notes','lc_adviser_motivation','dd_adviser_motivation','cd_adviser_motivation','tip_adviser_motivation','pip_adviser_motivation','inv_adviser_motivation','ret_adviser_notes'] as const;
  const filled = fnaRecord ? ADVISER_FIELDS.filter(f => !!(fnaRecord as unknown as Record<string, unknown>)[f]).length : 0;
  const progressPct = fnaRecord ? Math.round((filled / ADVISER_FIELDS.length) * 100) : 0;
  const stepPct = fnaRecord ? Math.round(((fnaRecord.current_step + 1) / TOTAL_STEPS) * 100) : 0;
  const lcGap = fnaRecord && fnaRecord.lc_adviser_recommendation
    ? Math.max(0, fnaRecord.lc_adviser_recommendation - (fnaRecord.lc_existing_cover + fnaRecord.employer_group_life))
    : null;
  const retGap = fnaRecord?.ret_system_gap ?? null;
  const efTarget = fnaRecord ? fnaRecord.ef_monthly_essential_expenses * fnaRecord.ef_months_target : 0;
  const efGap = fnaRecord ? Math.max(0, efTarget - fnaRecord.ef_existing_liquid_savings) : 0;
  const fmtR = (n: number | null) => n != null ? 'R ' + Math.round(n).toLocaleString('en-ZA') : '—';

  return (
    <>
      {/* FNA Status */}
      <div className="card p-4 mb-3">
        <div className="flex items-center justify-between mb-3">
          <div className="label">Financial Needs Analysis</div>
          {fnaRecord ? (
            <span className="text-[10px] font-bold px-2 py-1 rounded-full" style={fnaRecord.status === 'FINALISED'
              ? { background: 'rgba(52,211,153,0.15)', color: '#34D399' }
              : { background: 'rgba(251,191,36,0.1)', color: '#FBBF24' }}>
              {fnaRecord.status}
            </span>
          ) : null}
        </div>
        <TimelineRow label="Intake Pack Sent"  value={fmt(cs?.intake_pack_sent_at)}         done={!!cs?.intake_pack_sent_at} />
        <TimelineRow label="Profile Created"   value={fmt(cs?.profile_created_at)}         done={!!cs?.profile_created_at} />
        <TimelineRow label="Info Gathering"    value={fmt(cs?.info_gathering_complete_at)}  done={!!cs?.info_gathering_complete_at} />
        <TimelineRow label="FNA Started"       value={fmt(cs?.fna_started_at)}              done={!!cs?.fna_started_at} />
        <TimelineRow label="FNA Complete"      value={fmt(cs?.fna_complete_at)}             done={!!cs?.fna_complete_at} />
      </div>

      {/* FNA Progress */}
      {fnaRecord && (
        <>
          <div className="card p-4 mb-3">
            <div className="label mb-3">Progress</div>
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1" style={{ color: '#4A6B5E' }}>
                  <span>Step completion</span>
                  <span className="font-semibold" style={{ color: '#0D2C1A' }}>Step {fnaRecord.current_step + 1} / {TOTAL_STEPS}</span>
                </div>
                <div className="h-2 rounded-full overflow-hidden" style={{ background: '#E8F0EC' }}>
                  <div className="h-full rounded-full transition-all" style={{ width: `${stepPct}%`, background: 'linear-gradient(90deg,#34D399,#059669)' }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1" style={{ color: '#4A6B5E' }}>
                  <span>Adviser notes completed</span>
                  <span className="font-semibold" style={{ color: '#0D2C1A' }}>{filled} / {ADVISER_FIELDS.length}</span>
                </div>
                <div className="h-2 rounded-full overflow-hidden" style={{ background: '#E8F0EC' }}>
                  <div className="h-full rounded-full transition-all" style={{ width: `${progressPct}%`, background: progressPct === 100 ? 'linear-gradient(90deg,#34D399,#059669)' : 'linear-gradient(90deg,#C9A96E,#b8943d)' }} />
                </div>
              </div>
            </div>
            <div className="mt-3 text-xs" style={{ color: '#4A6B5E' }}>
              Last updated: {fnaRecord.updated_at ? new Date(fnaRecord.updated_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
            </div>
          </div>

          {/* Key Gaps */}
          <div className="card p-4 mb-3">
            <div className="label mb-3">Key Gaps Identified</div>
            <div className="space-y-2">
              {[
                { label: 'Life Cover Gap', value: lcGap, note: lcGap === 0 ? 'Covered' : lcGap === null ? 'Not calculated' : null },
                { label: 'Retirement Shortfall', value: retGap && retGap > 0 ? retGap : null, note: retGap === null ? 'Not calculated' : retGap === 0 ? 'On track' : null },
                { label: 'Emergency Fund Gap', value: efGap > 0 ? efGap : null, note: efGap === 0 && efTarget > 0 ? 'Funded' : efTarget === 0 ? 'Not assessed' : null },
              ].map(({ label, value, note }) => (
                <div key={label} className="flex items-center justify-between py-2" style={{ borderBottom: '1px solid #E8F0EC' }}>
                  <span className="text-xs" style={{ color: '#4A6B5E' }}>{label}</span>
                  <span className="text-xs font-mono font-semibold" style={{ color: value ? '#DC2626' : '#059669' }}>
                    {value ? fmtR(value) : (note || '—')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* STI & Health flags */}
          {(fnaRecord.sti_uninsured_flag || fnaRecord.sti_underinsured_flag || fnaRecord.sti_referral_required || fnaRecord.health_gap_flag || fnaRecord.health_uninsured_flag) && (
            <div className="card p-4 mb-3">
              <div className="label mb-3">STI & Health Flags</div>
              <div className="space-y-2">
                {fnaRecord.sti_uninsured_flag && (
                  <div className="flex items-center gap-2 text-xs py-1.5" style={{ borderBottom: '1px solid #E8F0EC' }}>
                    <span>⚠️</span>
                    <span style={{ color: '#DC2626', fontWeight: 600 }}>Uninsured assets — STI gap</span>
                  </div>
                )}
                {fnaRecord.sti_underinsured_flag && (
                  <div className="flex items-center gap-2 text-xs py-1.5" style={{ borderBottom: '1px solid #E8F0EC' }}>
                    <span>⚠️</span>
                    <span style={{ color: '#D97706', fontWeight: 600 }}>Underinsured assets identified</span>
                  </div>
                )}
                {fnaRecord.sti_referral_required && (
                  <div className="flex items-center gap-2 text-xs py-1.5" style={{ borderBottom: '1px solid #E8F0EC' }}>
                    <span>👤</span>
                    <span style={{ color: '#0891B2', fontWeight: 600 }}>STI specialist referral required</span>
                  </div>
                )}
                {fnaRecord.health_uninsured_flag && (
                  <div className="flex items-center gap-2 text-xs py-1.5" style={{ borderBottom: '1px solid #E8F0EC' }}>
                    <span>🚨</span>
                    <span style={{ color: '#DC2626', fontWeight: 600 }}>No medical aid — health uninsured</span>
                  </div>
                )}
                {fnaRecord.health_gap_flag && (
                  <div className="flex items-center gap-2 text-xs py-1.5">
                    <span>⚠️</span>
                    <span style={{ color: '#D97706', fontWeight: 600 }}>Medical aid without gap cover</span>
                  </div>
                )}
              </div>
              {fnaRecord.sti_total_monthly > 0 && (
                <div className="mt-3 flex justify-between text-xs" style={{ color: '#4A6B5E' }}>
                  <span>STI monthly premium</span>
                  <span className="font-mono font-semibold" style={{ color: '#0D2C1A' }}>R {Math.round(fnaRecord.sti_total_monthly).toLocaleString('en-ZA')}</span>
                </div>
              )}
            </div>
          )}

          <ClientReadinessBrief clientSaId={saId!} />

          <QuotesConsideredCard fnaId={(fnaRecord as unknown as { id?: string }).id} saId={saId} />

          <EmployerCard saId={saId} navigate={navigate} />

          <button
            onClick={() => navigate(`/fna/${fnaRecord.id}`)}
            className="block w-full text-center py-3 rounded-2xl text-sm font-semibold mb-3"
            style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
            Continue FNA →
          </button>
          <button
            onClick={() => navigate(`/clients/${saId}/post-quote/${fnaRecord.id}`)}
            className="block w-full text-center py-3 rounded-2xl text-sm font-semibold mb-3"
            style={{ background: 'rgba(5,150,105,0.08)', color: '#059669', border: '1px solid rgba(5,150,105,0.2)' }}>
            Post-Quote Comparison →
          </button>
          <button
            onClick={() => navigate(`/clients/${saId}/quotes/${fnaRecord.id}`)}
            className="block w-full text-center py-3 rounded-2xl text-sm font-semibold mb-3"
            style={{ background: 'rgba(5,150,105,0.05)', color: '#059669', border: '1px solid rgba(5,150,105,0.15)' }}>
            Quote Analysis →
          </button>

          {/* ── WhatsApp Flows ── */}
          <div className="mt-1 mb-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: '#2D4A3E' }}>
            WhatsApp Flows
          </div>
          <button
            onClick={() => { setWaFlowMsg(null); void triggerWaFlow('initial_booking'); }}
            disabled={waFlowLoading || !client.phone_number}
            className="block w-full text-center py-3 rounded-2xl text-sm font-semibold mb-3"
            style={{
              background: !client.phone_number ? 'rgba(245,158,11,0.04)' : 'rgba(245,158,11,0.08)',
              color: '#F59E0B',
              border: '1px solid rgba(245,158,11,0.2)',
              opacity: !client.phone_number ? 0.5 : 1,
            }}
          >
            {waFlowLoading ? 'Sending…' : 'Send Wellness + Book Appointment →'}
          </button>
          <button
            onClick={() => { setDocModal(true); setWaFlowMsg(null); }}
            disabled={waFlowLoading || !client.phone_number}
            className="block w-full text-center py-3 rounded-2xl text-sm font-semibold mb-3"
            style={{
              background: !client.phone_number ? 'rgba(99,102,241,0.03)' : 'rgba(99,102,241,0.07)',
              color: '#A5B4FC',
              border: '1px solid rgba(99,102,241,0.15)',
              opacity: !client.phone_number ? 0.5 : 1,
            }}
          >
            Request Document via WhatsApp →
          </button>

          {!client.phone_number && (
            <div className="text-[10px] text-amber-500 mb-3 text-center">
              Add a phone number in the client profile to enable WhatsApp flows.
            </div>
          )}

          {waFlowMsg && (
            <div className={`rounded-xl px-3 py-2 text-xs mb-3 ${waFlowMsg.type === 'ok' ? 'bg-green-900/30 text-green-300 border border-green-800/40' : 'bg-red-900/30 text-red-300 border border-red-800/40'}`}>
              {waFlowMsg.text}
              {waFlowMsg.type === 'err' && waFlowMsg.text.toLowerCase().includes('slot') && (
                <button onClick={() => navigate('/slots')} className="block mt-1 text-[10px] underline text-amber-400">
                  Add slots in the Slot Manager →
                </button>
              )}
            </div>
          )}
        </>
      )}

      {!fnaRecord && cs?.fna_started_at && (
        <button
          onClick={() => navigate(`/fna/new?saId=${saId}`)}
          className="w-full text-center py-3 rounded-2xl text-sm font-semibold mb-3"
          style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
          Start FNA →
        </button>
      )}

      {/* ── Document Request Modal ── */}
      {docModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          style={{ background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)' }}
          onClick={() => setDocModal(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl px-5 pt-6 pb-10"
            style={{ background: '#0F1E19', border: '1px solid rgba(255,255,255,0.06)' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="text-sm font-bold mb-1" style={{ color: '#E8F5EE' }}>Request Document via WhatsApp</div>
            <div className="text-xs mb-4" style={{ color: '#4A6B5E' }}>
              The client will receive a message asking them to send this document.
            </div>

            <div className="text-[10px] uppercase tracking-wider mb-2" style={{ color: '#4A6B5E' }}>Common documents</div>
            {[
              'SA ID / Passport',
              'Latest payslip (last 3 months)',
              'Latest bank statement (last 3 months)',
              'Medical aid certificate',
              'Latest policy schedule',
              'Latest investment statement',
              'Trust deed / company registration',
              'Will or testament',
            ].map(d => (
              <button
                key={d}
                onClick={() => setDocName(d)}
                className="w-full text-left px-3 py-2 rounded-xl mb-1.5 text-xs"
                style={{
                  background: docName === d ? 'rgba(99,102,241,0.15)' : 'rgba(255,255,255,0.03)',
                  color: docName === d ? '#A5B4FC' : '#8BA89A',
                  border: `1px solid ${docName === d ? 'rgba(99,102,241,0.3)' : 'rgba(255,255,255,0.06)'}`,
                }}
              >
                {d}
              </button>
            ))}

            <div className="text-[10px] uppercase tracking-wider mb-1 mt-4" style={{ color: '#4A6B5E' }}>Or type a custom request</div>
            <input
              value={docName}
              onChange={e => setDocName(e.target.value)}
              placeholder="e.g. Group benefits schedule"
              className="w-full text-sm py-2.5 px-3 rounded-xl outline-none mb-4"
              style={{ background: 'rgba(255,255,255,0.05)', color: '#E8F5EE', border: '1px solid rgba(255,255,255,0.08)' }}
            />

            <button
              onClick={async () => {
                if (!docName.trim()) return;
                setDocModal(false);
                await triggerWaFlow('document_request', docName.trim());
              }}
              disabled={!docName.trim() || waFlowLoading}
              className="w-full py-3 rounded-2xl text-sm font-semibold"
              style={{ background: docName.trim() ? 'rgba(99,102,241,0.85)' : 'rgba(99,102,241,0.2)', color: '#fff' }}
            >
              Send Request
            </button>
          </div>
        </div>
      )}
    </>
  );
}
