import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Section } from './shared';

const PILLARS: [string, string][] = [
  ['life', 'Life Cover'], ['dd', 'Dread Disease'], ['cd', 'Capital Disability'],
  ['ip', 'Income Protection'], ['ret', 'Retirement'], ['est', 'Estate Liquidity'],
  ['ef', 'Emergency Fund'], ['funeral', 'Funeral'], ['will', 'Will & Estate'],
  ['sti', 'Short-term'], ['health', 'Health'], ['other', 'Other'],
];
const OUTCOMES: [string, string][] = [
  ['CONSIDERED', 'Considered'], ['RECOMMENDED', 'Recommended'], ['SET_ASIDE', 'Set aside'],
];

type Quote = {
  id: string; pillar: string | null; insurer: string | null; product_name: string | null;
  monthly_premium: number | null; cover_amount: number | null;
  outcome: string | null; set_aside_reason: string | null; adviser_notes: string | null;
  file_path: string; file_name: string; created_at: string;
};

// Where the adviser uploads the quotes they obtained and weighed during quoting.
// This is the evidence trail behind the Record of Advice (A5/A6) — kept per FNA.
export default function QuotesConsideredCard({ fnaId, saId }: { fnaId: string | undefined; saId: string | undefined }) {
  const [rows, setRows] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  async function load() {
    if (!fnaId) return;
    const { data } = await supabase.from('fna_quotes')
      .select('id, pillar, insurer, product_name, monthly_premium, cover_amount, outcome, set_aside_reason, adviser_notes, file_path, file_name, created_at')
      .eq('fna_id', fnaId).order('created_at', { ascending: true });
    setRows((data as Quote[]) || []);
    setLoading(false);
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [fnaId]);

  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (!files.length || !fnaId || !saId) return;
    setUploading(true); setErr('');
    try {
      const { data: { user } } = await supabase.auth.getUser();
      for (const file of files) {
        const id = crypto.randomUUID();
        const ext = (file.name.split('.').pop() || 'pdf').toLowerCase();
        const path = `${fnaId}/${id}.${ext}`;
        const { error: sErr } = await supabase.storage.from('quote-documents')
          .upload(path, file, { contentType: file.type || 'application/pdf' });
        if (sErr) throw sErr;
        const { error: iErr } = await supabase.from('fna_quotes').insert({
          id, fna_id: fnaId, client_sa_id: saId, uploaded_by: user?.id ?? null,
          source: 'adviser', file_path: path, file_name: file.name,
          file_size_bytes: file.size, outcome: 'CONSIDERED',
        });
        if (iErr) throw iErr;
      }
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function patch(id: string, field: keyof Quote, value: string | number | null) {
    setRows(r => r.map(q => q.id === id ? { ...q, [field]: value } as Quote : q));
    await supabase.from('fna_quotes').update({ [field]: value }).eq('id', id);
  }

  async function download(q: Quote) {
    const { data } = await supabase.storage.from('quote-documents').createSignedUrl(q.file_path, 3600);
    if (data?.signedUrl) window.open(data.signedUrl, '_blank');
  }

  async function remove(q: Quote) {
    if (!confirm(`Remove "${q.file_name}"?`)) return;
    await supabase.storage.from('quote-documents').remove([q.file_path]);
    await supabase.from('fna_quotes').delete().eq('id', q.id);
    setRows(r => r.filter(x => x.id !== q.id));
  }

  if (!fnaId) return null;

  const inp = 'rounded-md px-2 py-1 text-xs text-white w-full';
  const inpStyle = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.12)', outline: 'none' } as React.CSSProperties;

  return (
    <Section title="Quotes considered">
      <div className="text-white/40 text-xs mb-3">
        Upload the quotations you obtained and weighed during quoting. These feed the Record of Advice — what was
        considered, what was recommended, and why the others were set aside.
      </div>

      <div onClick={() => fileRef.current?.click()}
        className="border-2 border-dashed rounded-xl p-4 text-center cursor-pointer mb-3"
        style={{ borderColor: '#2D4A3E' }}>
        <div className="text-white/70 text-sm">{uploading ? 'Uploading…' : 'Drop or choose quotation PDFs'}</div>
        <div className="text-white/25 text-[11px] mt-1">stored securely · not shown to the client unless you share it</div>
        <input ref={fileRef} type="file" accept=".pdf,.png,.jpg,.jpeg" multiple className="hidden" onChange={onFiles} />
      </div>
      {err && <div className="text-[#F87171] text-xs mb-2">{err}</div>}

      {loading ? <div className="text-white/30 text-xs">Loading…</div>
        : rows.length === 0 ? <div className="text-white/30 text-xs">No quotes uploaded yet.</div>
        : (
          <div className="space-y-2">
            {rows.map(q => (
              <div key={q.id} className="rounded-xl p-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid #2D4A3E' }}>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <button onClick={() => download(q)} className="text-[#34D399] text-xs font-semibold truncate hover:underline">
                    ↓ {q.file_name}
                  </button>
                  <button onClick={() => remove(q)} className="text-white/30 hover:text-[#F87171] text-xs flex-shrink-0">Remove</button>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  <select value={q.pillar ?? ''} onChange={e => patch(q.id, 'pillar', e.target.value || null)} className={inp} style={inpStyle}>
                    <option value="">Need…</option>
                    {PILLARS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  <input placeholder="Insurer" value={q.insurer ?? ''} onChange={e => patch(q.id, 'insurer', e.target.value || null)} className={inp} style={inpStyle} />
                  <input placeholder="Product" value={q.product_name ?? ''} onChange={e => patch(q.id, 'product_name', e.target.value || null)} className={inp} style={inpStyle} />
                  <input placeholder="Premium R/mo" inputMode="numeric" value={q.monthly_premium ?? ''} onChange={e => patch(q.id, 'monthly_premium', e.target.value ? Number(e.target.value) : null)} className={inp} style={inpStyle} />
                  <input placeholder="Cover R" inputMode="numeric" value={q.cover_amount ?? ''} onChange={e => patch(q.id, 'cover_amount', e.target.value ? Number(e.target.value) : null)} className={inp} style={inpStyle} />
                  <select value={q.outcome ?? 'CONSIDERED'} onChange={e => patch(q.id, 'outcome', e.target.value)} className={inp} style={inpStyle}>
                    {OUTCOMES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </div>
                {q.outcome === 'SET_ASIDE' && (
                  <input placeholder="Why this quote was set aside (for the RoA)" value={q.set_aside_reason ?? ''}
                    onChange={e => patch(q.id, 'set_aside_reason', e.target.value || null)}
                    className={inp + ' mt-2'} style={inpStyle} />
                )}
                <input placeholder="Adviser notes" value={q.adviser_notes ?? ''} onChange={e => patch(q.id, 'adviser_notes', e.target.value || null)}
                  className={inp + ' mt-2'} style={inpStyle} />
              </div>
            ))}
          </div>
        )}
    </Section>
  );
}
