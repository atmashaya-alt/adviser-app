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

interface DisclosureTabProps {
  saId: string;
  fnaRecord: FnaRecord | null;
}

export default function DisclosureTab({ saId, fnaRecord }: DisclosureTabProps) {
  const navigate = useNavigate();
  const hasDisclosure = !!fnaRecord;

  return (
    <div className="space-y-3">
      {!hasDisclosure && (
        <div className="card p-4 text-center">
          <div className="text-2xl mb-2">📋</div>
          <div className="text-white text-sm font-bold mb-1">No FNA record yet</div>
          <div className="text-[#4A6B5E] text-xs">Complete the FNA wizard first, then capture pre-quote disclosures.</div>
        </div>
      )}
      {hasDisclosure && (
        <>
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
        </>
      )}
    </div>
  );
}
