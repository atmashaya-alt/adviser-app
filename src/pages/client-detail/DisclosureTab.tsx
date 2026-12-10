import React from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import type { FnaRecord } from './types';

function DisclosureStatusBadge({ fnaId }: { fnaId: string }) {
  const [status, setStatus] = React.useState<'loading' | 'none' | 'pending' | 'confirmed'>('loading');
  const [confirmedAt, setConfirmedAt] = React.useState<string | null>(null);

  React.useEffect(() => {
    supabase
      .from('underwriting_disclosures')
      .select('disclosure_complete, client_confirmed, client_confirmed_at')
      .eq('fna_id', fnaId)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) { setStatus('none'); return; }
        if (data.client_confirmed) {
          setStatus('confirmed');
          setConfirmedAt(data.client_confirmed_at as string | null);
        } else if (data.disclosure_complete) {
          setStatus('pending');
        } else {
          setStatus('none');
        }
      });
  }, [fnaId]);

  if (status === 'loading' || status === 'none') return null;

  if (status === 'confirmed') return (
    <div className="mt-3 px-3 py-2 rounded-xl text-xs flex items-center gap-2"
      style={{ background: 'rgba(52,211,153,0.08)', color: '#34D399', border: '1px solid rgba(52,211,153,0.2)' }}>
      <span>✓</span>
      <span>Client confirmed {confirmedAt ? new Date(confirmedAt).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</span>
    </div>
  );

  return (
    <div className="mt-3 px-3 py-2 rounded-xl text-xs flex items-center gap-2"
      style={{ background: 'rgba(245,158,11,0.08)', color: '#FCD34D', border: '1px solid rgba(245,158,11,0.2)' }}>
      <span>⏳</span>
      <span>Awaiting client confirmation in Covey</span>
    </div>
  );
}

// Gate row shown while a prerequisite is outstanding — same visual language
// as DisclosureStatusBadge above, but for a checklist rather than a single state.
function GateRow({ ok, pending, label }: { ok: boolean; pending?: boolean; label: string }) {
  const color = ok ? '#34D399' : pending ? '#FCD34D' : '#FCD34D';
  const bg = ok ? 'rgba(52,211,153,0.08)' : 'rgba(245,158,11,0.08)';
  const border = ok ? 'rgba(52,211,153,0.2)' : 'rgba(245,158,11,0.2)';
  return (
    <div className="flex items-center gap-2 text-xs rounded-xl px-3 py-2" style={{ background: bg, color, border: `1px solid ${border}` }}>
      <span>{ok ? '✓' : pending ? '⏳' : '○'}</span>
      <span>{label}</span>
    </div>
  );
}

interface DisclosureTabProps {
  saId: string;
  fnaRecord: FnaRecord | null;
}

const CONSENT_TYPE = 'DATA_SHARING';
const OBTAIN_METHODS = [
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'VERBAL_CALL', label: 'Phone call' },
  { value: 'IN_PERSON', label: 'In person' },
] as const;

export default function DisclosureTab({ saId, fnaRecord }: DisclosureTabProps) {
  const navigate = useNavigate();
  const hasFna = !!fnaRecord;
  const gapAnalysisSent = !!fnaRecord?.gap_analysis_sent_at;

  // Underwriting questions cover sensitive medical/financial detail, so they
  // only unlock once the client has actually seen their gap analysis and
  // separately consented to that information being shared with insurers for
  // quoting — an adviser can't jump straight to underwriting before either
  // of those has happened.
  //
  // This originally tried to reuse the "Auth Requests" consent_requests flow
  // (AuthRequests.tsx / client-portal Consent.tsx), but that flow is broken:
  // the live consent_requests table's columns (client_sa_id, request_type,
  // insurer, monthly_premium — an insurer/product-authorization shape) don't
  // match what that code reads/writes (sa_id_number, permissions[],
  // adviser_name — a generic POPIA-style permission shape). Fixing that
  // mismatch is its own, separate piece of work. Pending that, this gate logs
  // consent directly against the `consents` table (sa_id_number, fna_id,
  // consent_type, obtained, obtained_method, obtained_by) — a real table
  // already in the schema, keyed by fna_id exactly like the disclosure record
  // itself, just not wired into any UI yet.
  const [consentStatus, setConsentStatus] = React.useState<'loading' | 'none' | 'obtained'>('loading');
  const [obtainedMeta, setObtainedMeta] = React.useState<{ method: string; at: string } | null>(null);
  const [logging, setLogging] = React.useState(false);
  const [pickMethod, setPickMethod] = React.useState(false);

  const loadConsent = React.useCallback(() => {
    if (!saId) return;
    supabase
      .from('consents')
      .select('obtained, obtained_method, obtained_at')
      .eq('sa_id_number', saId)
      .eq('consent_type', CONSENT_TYPE)
      .eq('obtained', true)
      .order('obtained_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setConsentStatus('obtained');
          setObtainedMeta({ method: data.obtained_method as string, at: data.obtained_at as string });
        } else {
          setConsentStatus('none');
        }
      });
  }, [saId]);

  React.useEffect(() => { loadConsent(); }, [loadConsent]);

  async function logConsent(method: string) {
    if (!saId || !fnaRecord) return;
    setLogging(true);
    const { data: { user } } = await supabase.auth.getUser();
    const adviserName = (user?.user_metadata?.full_name as string) || user?.email || 'Adviser';
    await supabase.from('consents').insert({
      sa_id_number: saId,
      fna_id: fnaRecord.id,
      consent_type: CONSENT_TYPE,
      obtained: true,
      obtained_at: new Date().toISOString(),
      obtained_method: method,
      obtained_by: adviserName,
    });
    setPickMethod(false);
    setLogging(false);
    loadConsent();
  }

  if (!hasFna) {
    return (
      <div className="card p-4 text-center">
        <div className="text-2xl mb-2">📋</div>
        <div className="text-white text-sm font-bold mb-1">No FNA record yet</div>
        <div className="text-[#4A6B5E] text-xs">Complete the FNA wizard first, then capture pre-quote disclosures.</div>
      </div>
    );
  }

  if (consentStatus === 'loading') {
    return <div className="card p-4 h-32 animate-pulse" />;
  }

  const gateReady = gapAnalysisSent && consentStatus === 'obtained';

  if (!gateReady) {
    return (
      <div className="card p-4">
        <div className="label mb-2">Pre-Quote Client Disclosures</div>
        <p className="text-[11px] mb-4 leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>
          Underwriting disclosures unlock once the client has seen their gap analysis and consented to their information being shared with insurers for quoting. This sequencing is deliberate and isn't skippable.
        </p>
        <div className="space-y-2 mb-1">
          <GateRow ok={gapAnalysisSent} label={gapAnalysisSent ? 'Gap analysis presented to client' : 'Gap analysis not yet opened for client'} />
          <GateRow
            ok={consentStatus === 'obtained'}
            label={
              consentStatus === 'obtained' && obtainedMeta
                ? `Data-sharing consent logged (${OBTAIN_METHODS.find(m => m.value === obtainedMeta.method)?.label ?? obtainedMeta.method}, ${new Date(obtainedMeta.at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })})`
                : 'Data-sharing consent not yet logged'
            }
          />
        </div>
        {!gapAnalysisSent && (
          <p className="text-[10px] mt-3" style={{ color: '#4A6B5E' }}>Open the gap analysis for this client from the FNA tab first.</p>
        )}
        {gapAnalysisSent && consentStatus !== 'obtained' && !pickMethod && (
          <button
            onClick={() => setPickMethod(true)}
            className="btn-primary w-full mt-3"
          >
            Log data-sharing consent
          </button>
        )}
        {gapAnalysisSent && consentStatus !== 'obtained' && pickMethod && (
          <div className="mt-3">
            <p className="text-[10px] mb-2" style={{ color: '#4A6B5E' }}>How did the client consent to sharing their information with insurers for quoting?</p>
            <div className="flex flex-wrap gap-2">
              {OBTAIN_METHODS.map(m => (
                <button
                  key={m.value}
                  disabled={logging}
                  onClick={() => logConsent(m.value)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold transition-all disabled:opacity-40"
                  style={{ background: 'rgba(52,211,153,0.1)', color: '#34D399', border: '1px solid rgba(52,211,153,0.25)' }}
                >
                  {logging ? '…' : m.label}
                </button>
              ))}
              <button onClick={() => setPickMethod(false)} className="px-3 py-1.5 rounded-lg text-xs" style={{ color: '#4A6B5E' }}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="card p-4">
        <div className="label mb-3">Pre-Quote Client Disclosures</div>
        <p className="text-[11px] mb-4 leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>
          Capture the client's answers to underwriting questions before requesting quotes. Covers life & disability, short-term, medical aid, and investments. Non-disclosure may result in claims repudiation.
        </p>
        <div className="grid grid-cols-2 gap-2 mb-4">
          {[
            { icon: '📋', label: 'General', desc: 'Health declaration + prior declines' },
            { icon: '❤️',  label: 'Life & Disability', desc: 'Medical history, lifestyle, family' },
            { icon: '🏠', label: 'Short-term', desc: 'Vehicle, home, all-risk items' },
            { icon: '🏥', label: 'Medical Aid', desc: 'Pre-existing, CDR, claims' },
            { icon: '📈', label: 'Investments', desc: 'FATCA, CRS, source of funds' },
          ].map(s => (
            <div key={s.label} className="rounded-xl p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
              <div className="text-base mb-1">{s.icon}</div>
              <div className="text-[11px] font-bold text-white">{s.label}</div>
              <div className="text-[10px] mt-0.5" style={{ color: '#4A6B5E' }}>{s.desc}</div>
            </div>
          ))}
        </div>
        <button
          onClick={() => navigate(`/clients/${saId}/disclosure/${fnaRecord!.id}`)}
          className="btn-primary w-full"
        >
          Capture / Edit Disclosures
        </button>
        {/* Disclosure status from Supabase — loaded inline */}
        <DisclosureStatusBadge fnaId={fnaRecord!.id} />
      </div>
    </div>
  );
}
