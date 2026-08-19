import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type DocRow = {
  sa_id_number: string;
  document_type: string;
  status: string;
};

type ClientRow = { sa_id_number: string; full_name?: string; adviser_name?: string };

const KYC_TYPES = ['ID_COPY', 'PROOF_OF_ADDRESS', 'BANK_STATEMENT'];
const COMPLIANCE_TYPES = ['DISCLOSURE', 'FNA', 'ROA', 'DEBICHECK_MANDATE', 'COMPLIANCE_PACK'];

const DOC_LABELS: Record<string, string> = {
  ID_COPY: 'ID Copy', PROOF_OF_ADDRESS: 'Proof of Address', BANK_STATEMENT: 'Bank Statement',
  DISCLOSURE: 'FAIS Disclosure', FNA: 'FNA', ROA: 'Record of Advice',
  DEBICHECK_MANDATE: 'DebiCheck Mandate', COMPLIANCE_PACK: 'Compliance Pack',
};

function statusColor(status: string): string {
  if (['SIGNED', 'RECEIVED'].includes(status)) return '#059669';
  if (status === 'OUTSTANDING') return '#DC2626';
  if (status === 'PENDING') return '#D97706';
  return '#4A6B5E';
}

export default function Compliance() {
  const [docs, setDocs]           = useState<DocRow[]>([]);
  const [clients, setClients]     = useState<ClientRow[]>([]);
  const [loading, setLoading]     = useState(true);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<Set<string>>(new Set());
  const navigate = useNavigate();

  useEffect(() => {
    async function load() {
      const { data: docData } = await supabase
        .from('client_documents')
        .select('sa_id_number,document_type,status')
        .in('document_type', [...KYC_TYPES, ...COMPLIANCE_TYPES]);

      const { data: clientData } = await supabase
        .from('clients')
        .select('sa_id_number,full_name,adviser_name');

      setDocs((docData as DocRow[]) || []);
      setClients((clientData as ClientRow[]) || []);
      setLoading(false);
    }
    load();
  }, []);

  // Group docs by client, assess completeness
  const clientMap = Object.fromEntries(clients.map(c => [c.sa_id_number, c]));
  const docMap: Record<string, Record<string, string>> = {};
  docs.forEach(d => {
    if (!docMap[d.sa_id_number]) docMap[d.sa_id_number] = {};
    docMap[d.sa_id_number][d.document_type] = d.status;
  });

  const allIds = [...new Set(docs.map(d => d.sa_id_number))];

  function kycComplete(id: string) {
    return KYC_TYPES.every(t => ['SIGNED', 'RECEIVED'].includes(docMap[id]?.[t] || ''));
  }
  function complianceComplete(id: string) {
    return COMPLIANCE_TYPES.every(t => ['SIGNED', 'RECEIVED'].includes(docMap[id]?.[t] || ''));
  }

  const outstanding = allIds.filter(id => !kycComplete(id) || !complianceComplete(id));
  const complete    = allIds.filter(id => kycComplete(id) && complianceComplete(id));

  async function submitForReview(saId: string) {
    setSubmitting(saId);
    await supabase.from('activity_log').insert({
      sa_id_number: saId,
      action_type: 'STATUS_UPDATE',
      action_detail: 'Compliance pack submitted for review',
      channel: 'INPUT_APP',
    });
    setSubmitted(prev => new Set([...prev, saId]));
    setSubmitting(null);
  }

  function ClientCard({ id }: { id: string }) {
    const client = clientMap[id];
    const kyc    = kycComplete(id);
    const comp   = complianceComplete(id);
    const isSubmitted = submitted.has(id);

    return (
      <div className="card p-4 mb-3">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div>
            <div className="text-white font-semibold text-sm">{client?.full_name || id}</div>
            <div className="text-[#4A6B5E] text-xs font-mono">{id}</div>
          </div>
          <button onClick={() => navigate(`/clients/${id}`)}
            className="text-[10px] text-[#4A6B5E] border border-[#2D4A3E] px-2 py-1 rounded-lg hover:text-white hover:border-[#059669] transition-colors flex-shrink-0">
            View →
          </button>
        </div>

        <div className="space-y-1.5 mb-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-1">KYC</div>
          {KYC_TYPES.map(t => {
            const status = docMap[id]?.[t] || 'OUTSTANDING';
            const done = ['SIGNED', 'RECEIVED'].includes(status);
            return (
              <div key={t} className="flex items-center justify-between">
                <span className="text-xs text-[#4A6B5E]">{DOC_LABELS[t]}</span>
                <span className="text-[10px] font-semibold" style={{ color: statusColor(status) }}>
                  {done ? '✓ ' : ''}{status}
                </span>
              </div>
            );
          })}
        </div>

        <div className="space-y-1.5 mb-4 pt-3 border-t border-[#2D4A3E]">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-1">Compliance Docs</div>
          {COMPLIANCE_TYPES.map(t => {
            const status = docMap[id]?.[t] || 'OUTSTANDING';
            const done = ['SIGNED', 'RECEIVED'].includes(status);
            return (
              <div key={t} className="flex items-center justify-between">
                <span className="text-xs text-[#4A6B5E]">{DOC_LABELS[t]}</span>
                <span className="text-[10px] font-semibold" style={{ color: statusColor(status) }}>
                  {done ? '✓ ' : ''}{status}
                </span>
              </div>
            );
          })}
        </div>

        {isSubmitted ? (
          <div className="text-center text-[#059669] text-xs font-semibold py-2">
            ✓ Submitted for review
          </div>
        ) : (
          <button
            onClick={() => submitForReview(id)}
            disabled={submitting === id}
            className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-colors ${
              kyc && comp
                ? 'bg-[#059669] text-white hover:bg-[#047857]'
                : 'bg-amber-700/30 text-amber-300 border border-amber-700/40'
            }`}
          >
            {submitting === id ? 'Submitting…' : kyc && comp ? 'Submit for Review' : 'Submit Anyway (Incomplete)'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="px-4 pt-6 pb-4 max-w-lg mx-auto">
      <div className="mb-5">
        <h1 className="text-white text-xl font-bold">Compliance</h1>
        <p className="text-[#4A6B5E] text-xs mt-0.5">
          {outstanding.length} outstanding · {complete.length} complete
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-48 card animate-pulse" />)}
        </div>
      ) : allIds.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-4xl mb-3">📁</div>
          <div className="text-white font-semibold text-sm mb-1">No documents on file</div>
          <div className="text-[#4A6B5E] text-xs">Client documents will appear here once added.</div>
        </div>
      ) : (
        <>
          {outstanding.length > 0 && (
            <div className="mb-2">
              <div className="label mb-3">Outstanding</div>
              {outstanding.map(id => <ClientCard key={id} id={id} />)}
            </div>
          )}
          {complete.length > 0 && (
            <div>
              <div className="label mb-3">Complete</div>
              {complete.map(id => <ClientCard key={id} id={id} />)}
            </div>
          )}
        </>
      )}
    </div>
  );
}
