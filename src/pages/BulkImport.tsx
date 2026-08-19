import { useState, useRef } from 'react';
import { supabase } from '../lib/supabase';

function parseCSV(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') { inQ = !inQ; continue; }
    if (ch === '\n' && !inQ) { lines.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) lines.push(cur.trim());

  const nonEmpty = lines.filter(Boolean);
  if (nonEmpty.length < 2) return { headers: [], rows: [] };

  const headers = nonEmpty[0].split(',').map(h => h.trim().replace(/\r/, ''));
  const rows = nonEmpty.slice(1).map(line => {
    const vals: string[] = [];
    let cell = '';
    let iq = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') { iq = !iq; continue; }
      if (c === ',' && !iq) { vals.push(cell.trim()); cell = ''; continue; }
      cell += c;
    }
    vals.push(cell.trim().replace(/\r/, ''));
    return Object.fromEntries(headers.map((h, i) => [h, vals[i] ?? '']));
  });
  return { headers, rows };
}

const FSP_FIELDS = [
  { key: 'full_name',       label: 'Full Name',        required: true },
  { key: 'sa_id_number',    label: 'SA ID Number',     required: true },
  { key: 'phone_number',    label: 'Phone Number',     required: false },
  { key: 'email',           label: 'Email Address',    required: false },
  { key: 'insurer',         label: 'Insurer',          required: false },
  { key: 'policy_number',   label: 'Policy Number',    required: false },
  { key: 'policy_type',     label: 'Policy Type',      required: false },
  { key: 'monthly_premium', label: 'Monthly Premium',  required: false },
  { key: 'inception_date',  label: 'Inception Date',   required: false },
  { key: 'status',          label: 'Client Status',    required: false },
  { key: '__skip',          label: '— Skip column —',  required: false },
];

const GROUP_FIELDS = [
  { key: 'full_name',       label: 'Full Name',        required: true },
  { key: 'sa_id_number',    label: 'SA ID Number',     required: true },
  { key: 'phone_number',    label: 'Phone Number',     required: false },
  { key: 'email',           label: 'Email Address',    required: false },
  { key: 'policy_type',     label: 'Benefit Type',     required: false },
  { key: 'monthly_premium', label: 'Contribution (R)', required: false },
  { key: '__skip',          label: '— Skip column —',  required: false },
];

function validateSaId(id: string): boolean {
  return /^\d{13}$/.test(id.replace(/\s/g, ''));
}

type RowError = { row: number; field: string; message: string };

function validateRows(
  rows: Record<string, string>[],
  mapping: Record<string, string>,
  fields: typeof FSP_FIELDS,
): RowError[] {
  const errors: RowError[] = [];
  rows.forEach((row, i) => {
    const mapped: Record<string, string> = {};
    Object.entries(mapping).forEach(([csvCol, fieldKey]) => {
      if (fieldKey !== '__skip') mapped[fieldKey] = row[csvCol] || '';
    });
    fields.forEach(f => {
      if (f.required && !mapped[f.key]?.trim()) {
        errors.push({ row: i + 1, field: f.label, message: 'Required' });
      }
    });
    if (mapped.sa_id_number && !validateSaId(mapped.sa_id_number)) {
      errors.push({ row: i + 1, field: 'SA ID Number', message: 'Must be 13 digits' });
    }
  });
  return errors;
}

type Module = 'fsp' | 'group';
type Step = 'upload' | 'map' | 'validate' | 'import';

export default function BulkImport() {
  const [module, setModule] = useState<Module>('fsp');
  const [step, setStep]     = useState<Step>('upload');
  const [headers, setHeaders]   = useState<string[]>([]);
  const [rows, setRows]         = useState<Record<string, string>[]>([]);
  const [mapping, setMapping]   = useState<Record<string, string>>({});
  const [errors, setErrors]     = useState<RowError[]>([]);
  const [importing, setImporting] = useState(false);
  const [importDone, setImportDone] = useState<{ success: number; skipped: number } | null>(null);
  const [groupDetails, setGroupDetails] = useState({ employer_name: '', scheme_number: '' });
  const fileRef = useRef<HTMLInputElement>(null);

  const fields = module === 'fsp' ? FSP_FIELDS : GROUP_FIELDS;

  function reset() {
    setStep('upload');
    setHeaders([]); setRows([]); setMapping({}); setErrors([]);
    setImportDone(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const text = ev.target?.result as string;
      const { headers: h, rows: r } = parseCSV(text);
      if (!h.length) return;
      setHeaders(h);
      setRows(r);
      const auto: Record<string, string> = {};
      h.forEach(col => {
        const lower = col.toLowerCase().replace(/[\s_-]/g, '');
        const match = fields.find(f =>
          lower.includes(f.key.replace(/_/g, '')) ||
          f.key.replace(/_/g, '').includes(lower)
        );
        auto[col] = match?.key || '__skip';
      });
      setMapping(auto);
      setStep('map');
    };
    reader.readAsText(file);
  }

  function toValidate() {
    const errs = validateRows(rows, mapping, fields);
    setErrors(errs);
    setStep('validate');
  }

  async function runImport() {
    setImporting(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setImporting(false); return; }

    type Prepared = { clientPayload: Record<string, unknown>; policyPayload: Record<string, unknown> | null };
    const prepared: Prepared[] = [];
    let skipped = 0;

    // Map + validate every row up front — no network calls yet.
    for (const row of rows) {
      const mapped: Record<string, string> = {};
      Object.entries(mapping).forEach(([col, key]) => {
        if (key !== '__skip') mapped[key] = row[col] || '';
      });

      const saId = mapped.sa_id_number?.replace(/\s/g, '');
      if (!saId || !validateSaId(saId)) { skipped++; continue; }

      if (module === 'fsp') {
        prepared.push({
          clientPayload: {
            sa_id_number: saId,
            full_name:    mapped.full_name || '',
            phone_number: mapped.phone_number || null,
            email:        mapped.email || null,
            status:       mapped.status?.toUpperCase() || 'ACTIVE',
            adviser_id:   user.id,
          },
          policyPayload: (mapped.insurer || mapped.policy_number || mapped.monthly_premium) ? {
            client_sa_id:    saId,
            adviser_id:      user.id,
            insurer:         mapped.insurer || null,
            policy_number:   mapped.policy_number || null,
            policy_type:     mapped.policy_type?.toUpperCase() || null,
            monthly_premium: mapped.monthly_premium ? Number(mapped.monthly_premium) : null,
            inception_date:  mapped.inception_date || null,
          } : null,
        });
      } else {
        prepared.push({
          clientPayload: {
            sa_id_number: saId,
            full_name:    mapped.full_name || '',
            phone_number: mapped.phone_number || null,
            email:        mapped.email || null,
            status:       'ACTIVE',
            adviser_id:   user.id,
            lead_source:  `Group Scheme: ${groupDetails.employer_name}`,
          },
          policyPayload: (mapped.policy_type || mapped.monthly_premium) ? {
            client_sa_id:    saId,
            adviser_id:      user.id,
            policy_type:     mapped.policy_type?.toUpperCase() || 'OTHER',
            monthly_premium: mapped.monthly_premium ? Number(mapped.monthly_premium) : null,
            notes:           `Group: ${groupDetails.employer_name} · ${groupDetails.scheme_number}`,
          } : null,
        });
      }
    }

    // Import in chunks — one round trip per 50 rows instead of one (or two)
    // per row. If a whole chunk's upsert fails (e.g. one bad value in a
    // batch), fall back to per-row for just that chunk so 49 good rows
    // aren't skipped along with the 1 bad one.
    const CHUNK_SIZE = 50;
    let success = 0;

    for (let i = 0; i < prepared.length; i += CHUNK_SIZE) {
      const chunk = prepared.slice(i, i + CHUNK_SIZE);
      const { error: chunkErr } = await supabase.from('clients').upsert(
        chunk.map(c => c.clientPayload),
        { onConflict: 'sa_id_number', ignoreDuplicates: false },
      );

      if (!chunkErr) {
        const policyRows = chunk.map(c => c.policyPayload).filter((p): p is Record<string, unknown> => p !== null);
        if (policyRows.length) await supabase.from('policies').insert(policyRows);
        success += chunk.length;
        continue;
      }

      // Chunk-level failure — retry this chunk one row at a time.
      for (const c of chunk) {
        const { error: rowErr } = await supabase.from('clients').upsert(
          c.clientPayload, { onConflict: 'sa_id_number', ignoreDuplicates: false },
        );
        if (rowErr) { skipped++; continue; }
        if (c.policyPayload) await supabase.from('policies').insert(c.policyPayload);
        success++;
      }
    }

    setImportDone({ success, skipped });
    setImporting(false);
    setStep('import');
  }

  const validRows = rows.length - errors.map(e => e.row).filter((v, i, a) => a.indexOf(v) === i).length;

  return (
    <div className="p-5 max-w-2xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-white">Bulk Import</h1>
        <p className="text-white/40 text-sm mt-0.5">Import your FSP book or group scheme members from CSV</p>
      </div>

      {/* Module tabs */}
      <div className="flex gap-1 mb-6 border-b border-[#2D4A3E]">
        {([['fsp','FSP Book Drop'],['group','Group Schemes']] as [Module, string][]).map(([id, label]) => (
          <button key={id} onClick={() => { setModule(id as Module); reset(); }}
            className={`px-4 py-2.5 text-sm font-medium rounded-t-lg transition-colors border-b-2 ${
              module === id ? 'text-[#34D399] border-[#34D399] bg-[#34D399]/5' : 'text-white/40 border-transparent hover:text-white/70'
            }`}>
            {label}
          </button>
        ))}
      </div>

      {/* Progress */}
      <div className="flex items-center gap-2 mb-8 text-xs overflow-x-auto pb-1">
        {(['upload','map','validate','import'] as Step[]).map((s, i, arr) => (
          <div key={s} className="flex items-center gap-2 flex-shrink-0">
            <div className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-[10px] ${
              step === s ? 'bg-[#059669] text-white' :
              arr.indexOf(step) > i ? 'bg-[#064E3B] text-[#34D399]' : 'bg-[#2D4A3E] text-white/30'
            }`}>{i + 1}</div>
            <span className={step === s ? 'text-white/70' : 'text-white/25'}>
              {s === 'upload' ? 'Upload' : s === 'map' ? 'Map' : s === 'validate' ? 'Validate' : 'Done'}
            </span>
            {i < arr.length - 1 && <span className="text-white/15 mx-1">›</span>}
          </div>
        ))}
      </div>

      {/* Step 1: Upload */}
      {step === 'upload' && (
        <div className="space-y-4">
          {module === 'group' && (
            <div className="bg-[#1A2E26] border border-[#2D4A3E] rounded-2xl p-4">
              <div className="text-[10px] font-bold uppercase tracking-widest text-white/30 mb-3">Scheme Details</div>
              <div className="space-y-3">
                <div>
                  <label className="block text-white/40 text-[10px] font-semibold uppercase tracking-wider mb-1.5">Employer Name *</label>
                  <input value={groupDetails.employer_name} onChange={e => setGroupDetails(d => ({ ...d, employer_name: e.target.value }))}
                    placeholder="e.g. City of Cape Town"
                    className="w-full bg-[#0F1E19] border border-[#2D4A3E] rounded-xl px-4 py-2.5 text-white text-sm placeholder-white/20 focus:outline-none focus:border-[#059669]" />
                </div>
                <div>
                  <label className="block text-white/40 text-[10px] font-semibold uppercase tracking-wider mb-1.5">Scheme Number</label>
                  <input value={groupDetails.scheme_number} onChange={e => setGroupDetails(d => ({ ...d, scheme_number: e.target.value }))}
                    placeholder="e.g. GRP-20145"
                    className="w-full bg-[#0F1E19] border border-[#2D4A3E] rounded-xl px-4 py-2.5 text-white text-sm placeholder-white/20 focus:outline-none focus:border-[#059669]" />
                </div>
              </div>
            </div>
          )}
          <div className="border-2 border-dashed border-[#2D4A3E] rounded-2xl p-10 text-center hover:border-[#059669]/50 transition-colors cursor-pointer"
            onClick={() => fileRef.current?.click()}>
            <div className="text-4xl mb-3">📂</div>
            <div className="text-white font-semibold mb-1">Tap to select CSV file</div>
            <div className="text-white/30 text-sm mb-3">For Excel files, save as CSV first</div>
            <input ref={fileRef} type="file" accept=".csv,.txt" className="hidden" onChange={handleFile} />
          </div>
          <div className="bg-[#1A2E26] border border-[#2D4A3E] rounded-xl p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/30 mb-2">Required columns</div>
            <div className="flex flex-wrap gap-1.5">
              {fields.filter(f => f.required).map(f => (
                <span key={f.key} className="text-[10px] px-2 py-0.5 rounded-full font-mono bg-[#064E3B] text-[#34D399] border border-[#34D399]/20">
                  {f.label} *
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Map */}
      {step === 'map' && (
        <div className="space-y-4">
          <div className="bg-[#1A2E26] border border-[#2D4A3E] rounded-2xl p-4">
            <div className="text-[10px] font-bold uppercase tracking-widest text-white/30 mb-1">{rows.length} rows · Map each column</div>
            <div className="text-white/20 text-xs mb-4">Auto-mapped where possible — adjust as needed.</div>
            <div className="space-y-2">
              {headers.map(col => (
                <div key={col} className="flex items-center gap-3">
                  <div className="flex-1 font-mono text-xs text-white/60 bg-[#0F1E19] px-3 py-2 rounded-lg truncate border border-[#2D4A3E]">{col}</div>
                  <span className="text-white/20">→</span>
                  <select value={mapping[col] || '__skip'} onChange={e => setMapping(m => ({ ...m, [col]: e.target.value }))}
                    className="flex-1 bg-[#0F1E19] border border-[#2D4A3E] text-white text-xs rounded-lg px-2 py-2 focus:outline-none focus:border-[#059669]">
                    {fields.map(f => <option key={f.key} value={f.key}>{f.label}{f.required ? ' *' : ''}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>
          <div className="flex gap-3">
            <button onClick={toValidate} className="flex-1 py-3 text-sm font-semibold rounded-xl text-white transition-colors"
              style={{ background: 'linear-gradient(135deg,#059669,#047857)' }}>
              Validate {rows.length} rows →
            </button>
            <button onClick={reset} className="px-4 py-3 text-sm rounded-xl text-white/40 hover:text-white/70 transition-colors"
              style={{ border: '1px solid rgba(255,255,255,.07)' }}>
              Reset
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Validate */}
      {step === 'validate' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-[#1A2E26] border border-[#2D4A3E] rounded-xl p-4 text-center">
              <div className="text-xl font-bold text-white tabular-nums">{rows.length}</div>
              <div className="text-white/30 text-xs mt-1">Total</div>
            </div>
            <div className="bg-[#1A2E26] rounded-xl p-4 text-center" style={{ border: '1px solid rgba(52,211,153,.2)' }}>
              <div className="text-xl font-bold text-[#34D399] tabular-nums">{validRows}</div>
              <div className="text-white/30 text-xs mt-1">Ready</div>
            </div>
            <div className="bg-[#1A2E26] rounded-xl p-4 text-center" style={{ border: errors.length ? '1px solid rgba(248,113,113,.2)' : '1px solid #2D4A3E' }}>
              <div className={`text-xl font-bold tabular-nums ${errors.length ? 'text-[#F87171]' : 'text-white/30'}`}>{rows.length - validRows}</div>
              <div className="text-white/30 text-xs mt-1">Skipped</div>
            </div>
          </div>
          {errors.length > 0 && (
            <div className="bg-[#1A2E26] border border-[#F87171]/20 rounded-2xl overflow-hidden max-h-48 overflow-y-auto">
              {errors.map((e, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-2.5 border-b border-[#2D4A3E]/40 text-xs">
                  <span className="text-white/30 font-mono w-12 flex-shrink-0">Row {e.row}</span>
                  <span className="text-white/50 flex-1">{e.field}</span>
                  <span className="text-[#F87171]">{e.message}</span>
                </div>
              ))}
            </div>
          )}
          {errors.length === 0 && (
            <div className="bg-[#064E3B] border border-[#34D399]/20 rounded-xl px-4 py-3 text-[#34D399] text-sm">✓ All rows valid — ready to import</div>
          )}
          <div className="flex gap-3">
            <button onClick={runImport} disabled={importing || validRows === 0}
              className="flex-1 py-3 text-sm font-semibold rounded-xl text-white disabled:opacity-40 transition-colors"
              style={{ background: 'linear-gradient(135deg,#059669,#047857)' }}>
              {importing ? 'Importing…' : `Import ${validRows} records →`}
            </button>
            <button onClick={() => setStep('map')} className="px-4 py-3 text-sm rounded-xl text-white/40 hover:text-white/70 transition-colors"
              style={{ border: '1px solid rgba(255,255,255,.07)' }}>
              ← Back
            </button>
          </div>
        </div>
      )}

      {/* Step 4: Done */}
      {step === 'import' && importDone && (
        <div className="text-center py-16">
          <div className="text-5xl mb-4">🎉</div>
          <div className="text-2xl font-bold text-white mb-2">{importDone.success} records imported</div>
          {importDone.skipped > 0 && (
            <div className="text-white/30 text-sm mb-6">{importDone.skipped} rows skipped</div>
          )}
          <p className="text-white/30 text-sm mb-6">All imported clients are now visible in Scrap3.</p>
          <button onClick={reset} className="px-8 py-3 text-sm font-semibold rounded-xl text-white transition-colors"
            style={{ background: 'linear-gradient(135deg,#059669,#047857)' }}>
            Import another file
          </button>
        </div>
      )}
    </div>
  );
}
