import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Benefit {
  name: string;
  sum_assured: number | null;
  monthly_benefit: number | null;
  notes: string | null;
}
interface WaitingPeriod { benefit: string; months: number; note: string | null; }
interface Loading       { benefit: string; percent: number | null; reason: string | null; }

interface ExtractedData {
  insurer: string | null;
  product_name: string | null;
  quote_reference: string | null;
  quote_date: string | null;
  effective_date: string | null;
  pillar_hint: string | null;
  benefits: Benefit[];
  monthly_premium: number | null;
  premium_pattern: string | null;
  escalation: { type: string | null; rate_percent: number | null; cap_percent: number | null; } | null;
  underwriting_basis: string | null;
  waiting_periods: WaitingPeriod[];
  exclusions: string[];
  loadings: Loading[];
  occupation_definition: string | null;
  maturity_age: number | null;
  policy_term: string | null;
  commission_disclosure: string | null;
  notes: string | null;
}

interface FnaQuote {
  id: string;
  fna_id: string;
  client_sa_id: string;
  source: 'adviser' | 'client';
  pillar: string | null;
  insurer: string | null;
  product_name: string | null;
  file_path: string;
  file_name: string;
  file_size_bytes: number | null;
  analysis_status: 'pending' | 'processing' | 'complete' | 'failed';
  extracted_data: ExtractedData | null;
  analysis_error: string | null;
  adviser_notes: string | null;
  shared_with_client: boolean;
  created_at: string;
  analysed_at: string | null;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const EDGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/analyse-quote`;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

const PATTERN_LABEL: Record<string, string> = {
  level: 'Level', age_rated: 'Age-rated', income_linked: 'Income-linked', other: 'Other',
};
const UW_LABEL: Record<string, string> = {
  full_medical: 'Full medical', simplified: 'Simplified',
  non_medical: 'Non-medical', guaranteed_acceptance: 'Guaranteed acceptance',
};
const OCC_LABEL: Record<string, string> = {
  own_occupation: 'Own occupation', any_occupation: 'Any occupation', suited_occupation: 'Suited occupation',
};

function fmtR(n: number | null | undefined) {
  if (n == null) return '—';
  return `R ${n.toLocaleString('en-ZA', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function EscalationLabel({ e }: { e: ExtractedData['escalation'] }) {
  if (!e || !e.type || e.type === 'none') return <>None</>;
  const parts = [e.type];
  if (e.rate_percent) parts.push(`${e.rate_percent}% p.a.`);
  if (e.cap_percent)  parts.push(`(cap ${e.cap_percent}%)`);
  return <>{parts.join(' ')}</>;
}

// ─── Guardrail Banner ─────────────────────────────────────────────────────────

function GuardrailBanner() {
  return (
    <div className="rounded-2xl p-4 mb-4"
      style={{ background: 'rgba(245,158,11,0.07)', border: '1.5px solid rgba(245,158,11,0.3)' }}>
      <div className="flex items-start gap-3">
        <span className="text-base flex-shrink-0 mt-0.5">⚖️</span>
        <div>
          <p className="text-[11px] font-bold mb-1" style={{ color: '#92400E' }}>Analytical assistance only</p>
          <p className="text-[11px] leading-relaxed" style={{ color: '#78350F' }}>
            This tool extracts and presents factual information from uploaded quote documents to support your
            professional analysis. It does not constitute a suitability assessment, product recommendation,
            or financial advice under the FAIS Act (No. 37 of 2002). All advice, recommendations, and
            implementation decisions remain the exclusive responsibility of the licensed financial adviser.
            Highlighted differences are visual aids only — not quality ratings.
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Disclaimer Gate ─────────────────────────────────────────────────────────

function DisclaimerGate({ fnaId, onAck }: { fnaId: string; onAck: () => void }) {
  const [busy, setBusy] = useState(false);

  async function acknowledge() {
    setBusy(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await supabase.from('fna_quote_disclaimer_log').insert({ adviser_id: user.id, fna_id: fnaId });
    }
    onAck();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' }}>
      <div className="w-full max-w-sm rounded-3xl p-6"
        style={{ background: '#fff', border: '2px solid rgba(245,158,11,0.4)' }}>
        <div className="text-2xl mb-3 text-center">⚖️</div>
        <h2 className="text-base font-bold text-center mb-1" style={{ color: '#0F1E19' }}>
          Analytical Tool — Not Advice
        </h2>
        <p className="text-xs text-center mb-4" style={{ color: '#4A6B5E' }}>
          Before proceeding, please confirm you understand the following
        </p>
        <div className="rounded-2xl p-4 mb-5 space-y-2"
          style={{ background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.25)' }}>
          {[
            'This tool extracts factual data from quote PDFs. It does not advise, rank, or recommend any product.',
            'All comparisons are presented as information only. You determine suitability for your client.',
            'Highlighted differences identify variation — they are not quality indicators.',
            'Your recommendations remain subject to FAIS Act No. 37 of 2002 and FSCA guidance.',
          ].map((t, i) => (
            <div key={i} className="flex items-start gap-2">
              <span className="text-green-600 flex-shrink-0 mt-0.5 text-xs">✓</span>
              <p className="text-[11px] leading-relaxed" style={{ color: '#374151' }}>{t}</p>
            </div>
          ))}
        </div>
        <button
          disabled={busy}
          onClick={acknowledge}
          className="w-full py-3 rounded-2xl text-sm font-semibold"
          style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff', opacity: busy ? 0.6 : 1 }}>
          {busy ? 'Recording…' : 'I understand — continue'}
        </button>
      </div>
    </div>
  );
}

// ─── Upload Zone ─────────────────────────────────────────────────────────────

function UploadZone({ onFile, uploading }: { onFile: (f: File) => void; uploading: boolean }) {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handle = useCallback((f: File | null | undefined) => {
    if (!f) return;
    if (f.type !== 'application/pdf') { alert('Please upload a PDF file.'); return; }
    if (f.size > MAX_FILE_BYTES)      { alert('File must be under 10 MB.'); return; }
    onFile(f);
  }, [onFile]);

  return (
    <div
      className="rounded-2xl p-6 text-center transition-all mb-4"
      style={{
        border: drag ? '2px dashed #059669' : '2px dashed rgba(5,150,105,0.25)',
        background: drag ? 'rgba(5,150,105,0.06)' : 'rgba(5,150,105,0.02)',
        cursor: uploading ? 'not-allowed' : 'pointer',
      }}
      onClick={() => !uploading && inputRef.current?.click()}
      onDragOver={e => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files[0]); }}
    >
      <input ref={inputRef} type="file" accept="application/pdf" className="hidden"
        onChange={e => handle(e.target.files?.[0])} />
      {uploading ? (
        <div className="flex items-center justify-center gap-2">
          <div className="w-4 h-4 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
          <span className="text-sm" style={{ color: '#059669' }}>Uploading…</span>
        </div>
      ) : (
        <>
          <div className="text-3xl mb-2">📄</div>
          <p className="text-sm font-semibold mb-1" style={{ color: '#059669' }}>Drop PDF quote here</p>
          <p className="text-xs" style={{ color: '#9CA3AF' }}>or tap to browse · PDF only · max 10 MB</p>
        </>
      )}
    </div>
  );
}

// ─── Quote Card ───────────────────────────────────────────────────────────────

function QuoteCard({
  quote, onAnalyse, onDelete, analysing,
}: {
  quote: FnaQuote;
  onAnalyse: (id: string) => void;
  onDelete: (id: string) => void;
  analysing: boolean;
}) {
  const STATUS_CFG = {
    pending:    { icon: '⏳', label: 'Awaiting analysis', color: '#9CA3AF', bg: 'rgba(156,163,175,0.1)' },
    processing: { icon: '🔄', label: 'Analysing…',        color: '#D97706', bg: 'rgba(217,119,6,0.1)'   },
    complete:   { icon: '✅', label: 'Analysis ready',    color: '#059669', bg: 'rgba(5,150,105,0.1)'   },
    failed:     { icon: '❌', label: 'Failed',            color: '#DC2626', bg: 'rgba(220,38,38,0.1)'   },
  };
  const s = STATUS_CFG[quote.analysis_status];
  const d = quote.extracted_data;

  return (
    <div className="rounded-2xl overflow-hidden mb-3"
      style={{ border: '1px solid rgba(5,150,105,0.15)', background: 'rgba(255,255,255,0.7)' }}>
      {/* Header */}
      <div className="px-4 py-3 flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            {quote.source === 'client' && (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full"
                style={{ background: 'rgba(139,92,246,0.1)', color: '#7C3AED', border: '1px solid rgba(139,92,246,0.2)' }}>
                CLIENT UPLOAD
              </span>
            )}
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
              style={{ color: s.color, background: s.bg }}>
              {s.icon} {s.label}
            </span>
          </div>
          <p className="text-sm font-bold leading-tight truncate" style={{ color: '#0F1E19' }}>
            {quote.insurer ?? quote.file_name}
          </p>
          {quote.product_name && (
            <p className="text-xs" style={{ color: '#4A6B5E' }}>{quote.product_name}</p>
          )}
        </div>
        {d?.monthly_premium != null && (
          <div className="text-right flex-shrink-0">
            <p className="text-xs" style={{ color: '#9CA3AF' }}>Monthly</p>
            <p className="text-sm font-bold" style={{ color: '#059669' }}>{fmtR(d.monthly_premium)}</p>
          </div>
        )}
      </div>

      {/* Extracted summary */}
      {d && (
        <div className="px-4 pb-3">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            {[
              ['Underwriting',   UW_LABEL[d.underwriting_basis ?? ''] ?? d.underwriting_basis],
              ['Escalation',     d.escalation?.type ? `${d.escalation.type}${d.escalation.rate_percent ? ` ${d.escalation.rate_percent}%` : ''}` : null],
              ['Waiting periods', d.waiting_periods?.length ? `${d.waiting_periods.length} benefit(s)` : 'None stated'],
              ['Exclusions',     d.exclusions?.length ? `${d.exclusions.length} listed` : 'None stated'],
              ['Loadings',       d.loadings?.length ? `${d.loadings.length} loading(s)` : 'None'],
              ['Maturity age',   d.maturity_age != null ? `Age ${d.maturity_age}` : null],
            ].filter(([, v]) => v != null).map(([label, value]) => (
              <div key={label as string}>
                <p className="text-[10px]" style={{ color: '#9CA3AF' }}>{label}</p>
                <p className="text-[11px] font-semibold" style={{ color: '#1A2E22' }}>{value}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="px-4 pb-3 flex items-center gap-2">
        {quote.analysis_status === 'pending' && (
          <button
            disabled={analysing}
            onClick={() => onAnalyse(quote.id)}
            className="flex-1 py-2 rounded-xl text-xs font-semibold transition-opacity"
            style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff', opacity: analysing ? 0.6 : 1 }}>
            {analysing ? 'Starting…' : 'Analyse with AI'}
          </button>
        )}
        {quote.analysis_status === 'failed' && (
          <button
            onClick={() => onAnalyse(quote.id)}
            className="flex-1 py-2 rounded-xl text-xs font-semibold"
            style={{ background: 'rgba(220,38,38,0.1)', color: '#DC2626', border: '1px solid rgba(220,38,38,0.2)' }}>
            Retry analysis
          </button>
        )}
        {quote.analysis_status === 'failed' && quote.analysis_error && (
          <p className="text-[10px] flex-1" style={{ color: '#DC2626' }} title={quote.analysis_error}>
            {quote.analysis_error.slice(0, 60)}…
          </p>
        )}
        <button
          onClick={() => onDelete(quote.id)}
          className="py-2 px-3 rounded-xl text-xs"
          style={{ background: 'rgba(220,38,38,0.06)', color: '#DC2626', border: '1px solid rgba(220,38,38,0.15)' }}>
          ✕
        </button>
      </div>
    </div>
  );
}

// ─── Comparison Table ─────────────────────────────────────────────────────────

function ComparisonTable({ quotes }: { quotes: FnaQuote[] }) {
  const ready = quotes.filter(q => q.analysis_status === 'complete' && q.extracted_data);
  if (ready.length < 2) return null;

  function Cell({ value, flag }: { value: React.ReactNode; flag?: boolean }) {
    return (
      <td className="px-3 py-2 text-[11px] align-top" style={{
        minWidth: 130,
        color: '#1A2E22',
        background: flag ? 'rgba(245,158,11,0.08)' : 'transparent',
        borderBottom: '1px solid rgba(5,150,105,0.08)',
      }}>
        {value ?? '—'}
      </td>
    );
  }

  function RowLabel({ label, sub }: { label: string; sub?: string }) {
    return (
      <td className="px-3 py-2 text-[11px] font-semibold align-top sticky left-0"
        style={{ minWidth: 120, background: '#F8FAF9', color: '#4A6B5E', borderBottom: '1px solid rgba(5,150,105,0.08)', borderRight: '1px solid rgba(5,150,105,0.1)' }}>
        {label}
        {sub && <div className="text-[9px] font-normal" style={{ color: '#9CA3AF' }}>{sub}</div>}
      </td>
    );
  }

  // Minimum premium for relative highlighting (factual marker only)
  const premiums = ready.map(q => q.extracted_data!.monthly_premium).filter(Boolean) as number[];
  const minPremium = premiums.length ? Math.min(...premiums) : null;

  return (
    <div className="mb-4">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-bold" style={{ color: '#0F1E19' }}>Side-by-side comparison</p>
        <span className="text-[10px]" style={{ color: '#9CA3AF' }}>{ready.length} quotes</span>
      </div>

      <div className="rounded-2xl overflow-hidden" style={{ border: '1px solid rgba(5,150,105,0.15)' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr style={{ background: 'rgba(5,150,105,0.06)' }}>
                <th className="px-3 py-2 text-[10px] font-bold text-left sticky left-0"
                  style={{ minWidth: 120, color: '#059669', background: 'rgba(5,150,105,0.06)', borderBottom: '1.5px solid rgba(5,150,105,0.15)', borderRight: '1px solid rgba(5,150,105,0.1)' }}>
                  Dimension
                </th>
                {ready.map((q, i) => (
                  <th key={q.id} className="px-3 py-2 text-left"
                    style={{ minWidth: 130, borderBottom: '1.5px solid rgba(5,150,105,0.15)' }}>
                    <div className="text-[11px] font-bold" style={{ color: '#0F1E19' }}>
                      {q.extracted_data!.insurer ?? `Quote ${i + 1}`}
                    </div>
                    {q.extracted_data!.product_name && (
                      <div className="text-[9px]" style={{ color: '#9CA3AF' }}>{q.extracted_data!.product_name}</div>
                    )}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {/* ── Premium ── */}
              <tr style={{ background: 'rgba(5,150,105,0.02)' }}>
                <td colSpan={ready.length + 1} className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider"
                  style={{ color: '#059669', borderBottom: '1px solid rgba(5,150,105,0.08)', background: 'rgba(5,150,105,0.04)' }}>
                  Premium
                </td>
              </tr>
              <tr>
                <RowLabel label="Monthly premium" />
                {ready.map(q => {
                  const p = q.extracted_data!.monthly_premium;
                  const isLowest = p != null && p === minPremium && premiums.length > 1;
                  return (
                    <Cell key={q.id}
                      value={<span style={{ fontWeight: isLowest ? 700 : 400 }}>{fmtR(p)}</span>}
                    />
                  );
                })}
              </tr>
              <tr>
                <RowLabel label="Premium pattern" />
                {ready.map(q => (
                  <Cell key={q.id} value={PATTERN_LABEL[q.extracted_data!.premium_pattern ?? ''] ?? q.extracted_data!.premium_pattern} />
                ))}
              </tr>
              <tr>
                <RowLabel label="Escalation" />
                {ready.map(q => (
                  <Cell key={q.id} value={<EscalationLabel e={q.extracted_data!.escalation} />} />
                ))}
              </tr>

              {/* ── Benefits ── */}
              <tr>
                <td colSpan={ready.length + 1} className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider"
                  style={{ color: '#059669', borderBottom: '1px solid rgba(5,150,105,0.08)', background: 'rgba(5,150,105,0.04)' }}>
                  Benefits &amp; Cover
                </td>
              </tr>
              <tr>
                <RowLabel label="Key benefits" sub="(from document)" />
                {ready.map(q => (
                  <Cell key={q.id} value={
                    q.extracted_data!.benefits?.length
                      ? q.extracted_data!.benefits.map(b => (
                          <div key={b.name} className="mb-0.5">
                            <span style={{ fontWeight: 600 }}>{b.name}</span>
                            {b.sum_assured != null && <span> · {fmtR(b.sum_assured)}</span>}
                            {b.monthly_benefit != null && <span> · {fmtR(b.monthly_benefit)}/m</span>}
                            {b.notes && <span className="block" style={{ color: '#9CA3AF' }}>{b.notes}</span>}
                          </div>
                        ))
                      : '—'
                  } />
                ))}
              </tr>
              <tr>
                <RowLabel label="Maturity age" />
                {ready.map(q => (
                  <Cell key={q.id} value={q.extracted_data!.maturity_age != null ? `Age ${q.extracted_data!.maturity_age}` : null} />
                ))}
              </tr>
              <tr>
                <RowLabel label="Policy term" />
                {ready.map(q => (
                  <Cell key={q.id} value={q.extracted_data!.policy_term} />
                ))}
              </tr>
              <tr>
                <RowLabel label="Occupation def." sub="(IP quotes)" />
                {ready.map(q => (
                  <Cell key={q.id} value={OCC_LABEL[q.extracted_data!.occupation_definition ?? ''] ?? q.extracted_data!.occupation_definition} />
                ))}
              </tr>

              {/* ── Risk & Terms ── */}
              <tr>
                <td colSpan={ready.length + 1} className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider"
                  style={{ color: '#059669', borderBottom: '1px solid rgba(5,150,105,0.08)', background: 'rgba(5,150,105,0.04)' }}>
                  Risk &amp; Terms
                </td>
              </tr>
              <tr>
                <RowLabel label="Underwriting" />
                {ready.map(q => (
                  <Cell key={q.id} value={UW_LABEL[q.extracted_data!.underwriting_basis ?? ''] ?? q.extracted_data!.underwriting_basis} />
                ))}
              </tr>
              <tr>
                <RowLabel label="Waiting periods" />
                {ready.map(q => {
                  const wps = q.extracted_data!.waiting_periods ?? [];
                  const hasAny = wps.length > 0;
                  return (
                    <Cell key={q.id} flag={hasAny} value={
                      hasAny
                        ? wps.map(w => (
                            <div key={w.benefit}>{w.benefit}: {w.months} month{w.months !== 1 ? 's' : ''}{w.note ? ` (${w.note})` : ''}</div>
                          ))
                        : 'None stated'
                    } />
                  );
                })}
              </tr>
              <tr>
                <RowLabel label="Exclusions" />
                {ready.map(q => {
                  const excl = q.extracted_data!.exclusions ?? [];
                  return (
                    <Cell key={q.id} flag={excl.length > 0} value={
                      excl.length ? excl.map((x, i) => <div key={i}>• {x}</div>) : 'None stated'
                    } />
                  );
                })}
              </tr>
              <tr>
                <RowLabel label="Loadings" />
                {ready.map(q => {
                  const lds = q.extracted_data!.loadings ?? [];
                  return (
                    <Cell key={q.id} flag={lds.length > 0} value={
                      lds.length
                        ? lds.map((l, i) => (
                            <div key={i}>
                              {l.benefit}{l.percent != null ? `: +${l.percent}%` : ''}
                              {l.reason ? <span className="block" style={{ color: '#9CA3AF' }}>{l.reason}</span> : null}
                            </div>
                          ))
                        : 'None'
                    } />
                  );
                })}
              </tr>

              {/* ── Transparency ── */}
              <tr>
                <td colSpan={ready.length + 1} className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider"
                  style={{ color: '#059669', borderBottom: '1px solid rgba(5,150,105,0.08)', background: 'rgba(5,150,105,0.04)' }}>
                  Transparency
                </td>
              </tr>
              <tr>
                <RowLabel label="Commission" sub="(as disclosed)" />
                {ready.map(q => (
                  <Cell key={q.id} value={q.extracted_data!.commission_disclosure ?? 'Not disclosed'} />
                ))}
              </tr>
              <tr>
                <RowLabel label="Quote date" />
                {ready.map(q => (
                  <Cell key={q.id} value={q.extracted_data!.quote_date} />
                ))}
              </tr>
              <tr>
                <RowLabel label="Quote reference" />
                {ready.map(q => (
                  <Cell key={q.id} value={q.extracted_data!.quote_reference} />
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        <div className="px-4 py-2" style={{ background: 'rgba(245,158,11,0.04)', borderTop: '1px solid rgba(245,158,11,0.15)' }}>
          <p className="text-[10px]" style={{ color: '#92400E' }}>
            ⚠ Amber cells indicate terms that differ from the norm in this comparison.
            This is a factual visual marker only — not a quality indicator or recommendation.
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function QuoteAnalysis() {
  const { saId, fnaId } = useParams<{ saId: string; fnaId: string }>();
  const navigate = useNavigate();

  const [quotes, setQuotes]           = useState<FnaQuote[]>([]);
  const [loading, setLoading]         = useState(true);
  const [uploading, setUploading]     = useState(false);
  const [analysing, setAnalysing]     = useState<string | null>(null);
  const [gateOpen, setGateOpen]       = useState(false);
  const [userId, setUserId]           = useState<string | null>(null);
  const pollRef                       = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Load ──
  async function loadQuotes() {
    if (!fnaId) return;
    const { data } = await supabase
      .from('fna_quotes')
      .select('*')
      .eq('fna_id', fnaId)
      .order('created_at', { ascending: true });
    if (data) setQuotes(data as FnaQuote[]);
    setLoading(false);
  }

  useEffect(() => {
    loadQuotes();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      setUserId(user.id);
      // Check disclaimer acknowledgment
      supabase.from('fna_quote_disclaimer_log')
        .select('id', { count: 'exact', head: true })
        .eq('adviser_id', user.id)
        .eq('fna_id', fnaId!)
        .then(({ count }) => { if ((count ?? 0) === 0) setGateOpen(true); });
    });
  }, [fnaId]);

  // ── Poll while any quote is processing ──
  useEffect(() => {
    const hasProcessing = quotes.some(q => q.analysis_status === 'processing');
    if (hasProcessing && !pollRef.current) {
      pollRef.current = setInterval(loadQuotes, 4000);
    } else if (!hasProcessing && pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    return () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
  }, [quotes]);

  // ── Upload ──
  async function handleFile(file: File) {
    if (!fnaId || !saId || !userId) return;
    setUploading(true);

    const quoteId  = crypto.randomUUID();
    const filePath = `${fnaId}/${quoteId}.pdf`;

    const { error: storageErr } = await supabase.storage
      .from('quote-documents')
      .upload(filePath, file, { contentType: 'application/pdf' });

    if (storageErr) { alert('Upload failed: ' + storageErr.message); setUploading(false); return; }

    await supabase.from('fna_quotes').insert({
      id: quoteId, fna_id: fnaId, client_sa_id: saId,
      file_path: filePath, file_name: file.name,
      file_size_bytes: file.size, source: 'adviser', uploaded_by: userId,
    });

    await loadQuotes();
    setUploading(false);
  }

  // ── Analyse ──
  async function triggerAnalysis(quoteId: string) {
    setAnalysing(quoteId);
    const { data: { session } } = await supabase.auth.getSession();

    const res = await fetch(EDGE_URL, {
      method: 'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${session?.access_token ?? ''}`,
      },
      body: JSON.stringify({ quote_id: quoteId }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      alert('Analysis request failed: ' + (err.error ?? res.statusText));
    }

    setAnalysing(null);
    loadQuotes();
  }

  // ── Delete ──
  async function deleteQuote(quoteId: string) {
    if (!confirm('Remove this quote?')) return;
    const q = quotes.find(x => x.id === quoteId);
    if (q) await supabase.storage.from('quote-documents').remove([q.file_path]);
    await supabase.from('fna_quotes').delete().eq('id', quoteId);
    setQuotes(prev => prev.filter(x => x.id !== quoteId));
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
      </div>
    );
  }

  const clientQuotes = quotes.filter(q => q.source === 'client');

  return (
    <div className="px-4 py-6 max-w-lg mx-auto">

      {gateOpen && fnaId && (
        <DisclaimerGate fnaId={fnaId} onAck={() => setGateOpen(false)} />
      )}

      {/* Back */}
      <button onClick={() => navigate(-1)}
        className="flex items-center gap-1.5 text-xs mb-5"
        style={{ color: 'var(--text-2,#4A6B5E)' }}>
        ← Back
      </button>

      {/* Header */}
      <div className="mb-5">
        <h1 className="text-xl font-bold" style={{ color: '#0F1E19' }}>Quote Comparison</h1>
        <p className="text-xs mt-1" style={{ color: '#4A6B5E' }}>
          Upload insurer quotes · AI extracts facts · you make the decision
        </p>
      </div>

      <GuardrailBanner />

      {/* Client-uploaded alert */}
      {clientQuotes.length > 0 && (
        <div className="rounded-2xl p-4 mb-4"
          style={{ background: 'rgba(139,92,246,0.06)', border: '1px solid rgba(139,92,246,0.2)' }}>
          <p className="text-xs font-bold mb-1" style={{ color: '#7C3AED' }}>
            📥 Client-submitted quote{clientQuotes.length > 1 ? 's' : ''} ({clientQuotes.length})
          </p>
          <p className="text-[11px]" style={{ color: '#6D28D9' }}>
            Your client has uploaded {clientQuotes.length === 1 ? 'a quote' : 'quotes'} via Covey for your review.
            {clientQuotes.length === 1 ? ' It appears' : ' They appear'} in the list below.
          </p>
        </div>
      )}

      {/* Upload */}
      <UploadZone onFile={handleFile} uploading={uploading} />

      {/* Quote list */}
      {quotes.length > 0 && (
        <div className="mb-4">
          <p className="text-xs font-semibold mb-2" style={{ color: '#4A6B5E' }}>
            Uploaded quotes ({quotes.length})
          </p>
          {quotes.map(q => (
            <QuoteCard key={q.id} quote={q}
              onAnalyse={triggerAnalysis}
              onDelete={deleteQuote}
              analysing={analysing === q.id}
            />
          ))}
        </div>
      )}

      {/* Comparison */}
      {quotes.filter(q => q.analysis_status === 'complete').length >= 2 && (
        <ComparisonTable quotes={quotes} />
      )}

      {quotes.filter(q => q.analysis_status === 'complete').length === 1 && (
        <div className="rounded-2xl p-4 text-center"
          style={{ background: 'rgba(5,150,105,0.04)', border: '1px dashed rgba(5,150,105,0.2)' }}>
          <p className="text-xs" style={{ color: '#059669' }}>
            Upload and analyse at least one more quote to enable side-by-side comparison
          </p>
        </div>
      )}

      {quotes.length === 0 && (
        <div className="text-center py-8">
          <div className="text-4xl mb-3">📋</div>
          <p className="text-sm font-semibold mb-1" style={{ color: '#0F1E19' }}>No quotes yet</p>
          <p className="text-xs" style={{ color: '#9CA3AF' }}>
            Upload insurer quotes above to begin your analysis
          </p>
        </div>
      )}
    </div>
  );
}
