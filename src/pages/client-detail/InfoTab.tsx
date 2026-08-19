import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { Row } from './shared';
import type { FnaRecord } from './types';

const DOC_LABEL: Record<string, string> = {
  ID_COPY: 'ID Copy', PROOF_OF_ADDRESS: 'Proof of Address', BANK_STATEMENT: 'Bank Statement',
  DISCLOSURE: 'FAIS Disclosure', FNA: 'FNA', ROA: 'Record of Advice',
  DEBICHECK_MANDATE: 'DebiCheck Mandate', COMPLIANCE_PACK: 'Compliance Pack',
};

interface InfoTabProps {
  saId: string;
  fnaRecord: FnaRecord | null;
  clientDocs: { document_type: string; status: string }[];
  benefitsFiles: { name: string }[];
}

export default function InfoTab({ saId, fnaRecord, clientDocs, benefitsFiles }: InfoTabProps) {
  const navigate = useNavigate();

  async function openBenefitsFile(fileName: string) {
    const { data } = await supabase.storage
      .from('benefits-statements')
      .createSignedUrl(`${saId}/${fileName}`, 3600);
    if (data?.signedUrl) window.open(data.signedUrl, '_blank');
  }

  return (
    <>
      {/* Stage prompt */}
      <div className="card p-4 mb-3">
        <div className="label mb-1">Information Gathering</div>
        <div className="text-[#4A6B5E] text-xs mb-4">Capture all client data to prepare for the FNA.</div>
        <button
          onClick={() => navigate(`/clients/${saId}/fna`)}
          className="w-full py-3 rounded-xl text-sm font-bold"
          style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
          {fnaRecord ? 'Edit FNA Data Capture' : '+ Start FNA Data Capture'}
        </button>
        {fnaRecord && (
          <div className="mt-3 flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-[#34D399]" />
            <span className="text-[#34D399] text-xs font-semibold">Data captured</span>
            <span className="text-[#4A6B5E] text-xs ml-auto">
              Updated {fnaRecord.updated_at ? new Date(fnaRecord.updated_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
            </span>
          </div>
        )}
      </div>

      {/* What's captured so far */}
      {fnaRecord && (
        <div className="card p-4 mb-3">
          <div className="label mb-3">Data Captured</div>
          <Row label="Gross Monthly Income"  value={null} />
          <Row label="Employer Group Life"   value={fnaRecord.employer_group_life ? `R ${Number(fnaRecord.employer_group_life).toLocaleString('en-ZA')}` : null} />
          <Row label="Existing Life Cover"   value={fnaRecord.lc_existing_cover ? `R ${Number(fnaRecord.lc_existing_cover).toLocaleString('en-ZA')}` : null} />
          <Row label="Existing Disability"   value={fnaRecord.dd_existing_cover ? `R ${Number(fnaRecord.dd_existing_cover).toLocaleString('en-ZA')}` : null} />
          <Row label="Liquid Savings"        value={fnaRecord.ef_existing_liquid_savings ? `R ${Number(fnaRecord.ef_existing_liquid_savings).toLocaleString('en-ZA')}` : null} />
          <Row label="Monthly Expenses"      value={fnaRecord.ef_monthly_essential_expenses ? `R ${Number(fnaRecord.ef_monthly_essential_expenses).toLocaleString('en-ZA')}` : null} />
        </div>
      )}

      {/* Client documents */}
      {(clientDocs.length > 0 || benefitsFiles.length > 0) && (
        <div className="card p-4 mb-3">
          <div className="label mb-3">Client Documents</div>
          {clientDocs.length > 0 && (
            <div className="space-y-0 divide-y divide-[#2D4A3E]">
              {clientDocs.map(d => {
                const done = ['SIGNED','RECEIVED'].includes(d.status);
                const col = done ? '#059669' : d.status === 'OUTSTANDING' ? '#EF4444' : '#F59E0B';
                return (
                  <div key={d.document_type} className="flex items-center justify-between py-2">
                    <span className="text-xs text-[#4A6B5E]">{DOC_LABEL[d.document_type] || d.document_type}</span>
                    <span className="text-[10px] font-semibold" style={{color: col}}>{done ? '✓ ' : ''}{d.status}</span>
                  </div>
                );
              })}
            </div>
          )}
          {benefitsFiles.length > 0 && (
            <div className={`${clientDocs.length > 0 ? 'mt-3 pt-3 border-t border-[#2D4A3E]' : ''}`}>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-2">Benefits Statements</div>
              {benefitsFiles.map(f => (
                <button key={f.name} onClick={() => openBenefitsFile(f.name)}
                  className="w-full flex justify-between items-center py-2 text-left hover:opacity-70 transition-opacity">
                  <span className="text-xs text-white truncate pr-3">{f.name}</span>
                  <span className="text-[10px] text-[#34D399] flex-shrink-0">View ↗</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
