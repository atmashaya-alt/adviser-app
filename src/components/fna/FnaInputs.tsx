import React from 'react';
import { fmt } from '../../lib/fnaCalc';

// ─── Sub-components ───────────────────────────────────────────────────────────

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl p-5 ${className}`}
      style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
      {children}
    </div>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  return <label className="block text-xs mb-1" style={{ color: 'rgba(255,255,255,0.4)' }}>{children}</label>;
}

export function MoneyInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <span className="text-xs flex-shrink-0" style={{ color: 'rgba(255,255,255,0.3)' }}>R</span>
        <input type="number" min={0} step={1000} value={value || ''}
          onChange={e => onChange(parseFloat(e.target.value) || 0)}
          className="w-full px-3 py-2 rounded-lg text-sm font-mono"
          style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
      </div>
    </div>
  );
}

export function NumInput({ label, value, onChange, min = 0, step = 1, suffix = '' }: {
  label: string; value: number; onChange: (v: number) => void; min?: number; step?: number; suffix?: string;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex items-center gap-1.5">
        <input type="number" min={min} step={step} value={value || ''}
          onChange={e => onChange(parseFloat(e.target.value) || 0)}
          className="w-full px-3 py-2 rounded-lg text-sm"
          style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }} />
        {suffix && <span className="text-xs flex-shrink-0" style={{ color: 'rgba(255,255,255,0.3)' }}>{suffix}</span>}
      </div>
    </div>
  );
}

export function Textarea({ label, value, onChange, required = false, placeholder = '' }: {
  label: string; value: string; onChange: (v: string) => void; required?: boolean; placeholder?: string;
}) {
  return (
    <div>
      <Label>{label}{required && <span className="ml-1 text-red-400">*</span>}</Label>
      <textarea rows={3} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        className="w-full px-3 py-2 rounded-lg text-sm resize-none"
        style={{
          background: 'rgba(255,255,255,0.05)', border: `1px solid ${required && !value ? 'rgba(239,68,68,0.4)' : 'rgba(255,255,255,0.1)'}`,
          color: '#fff', outline: 'none',
        }} />
      {required && !value && <p className="text-xs mt-1" style={{ color: '#F87171' }}>Required before export</p>}
    </div>
  );
}

export function GapTable({ clientHas, systemRec, systemMotivation, adviserRec, onAdviserRec, adviserMotivation, onAdviserMotivation, unit = 'lump', quoteRef, onQuoteRef }: {
  clientHas: number;
  systemRec: number | null;
  systemMotivation: string;
  adviserRec: number | null;
  onAdviserRec: (v: number) => void;
  adviserMotivation: string;
  onAdviserMotivation: (v: string) => void;
  unit?: 'lump' | 'monthly';
  quoteRef?: string;
  onQuoteRef?: (v: string) => void;
}) {
  const gapSystem = systemRec != null ? Math.max(0, systemRec - clientHas) : null;
  const gapAdviser = adviserRec != null ? Math.max(0, adviserRec - clientHas) : null;
  const deviationFlag = systemRec && adviserRec && adviserRec < systemRec * 0.8;
  const suffix = unit === 'monthly' ? '/month' : '';

  const Row = ({ label, value, editable, onEdit }: { label: string; value: number | null; editable?: boolean; onEdit?: (v: number) => void }) => (
    <div className="grid grid-cols-3 items-center py-2.5" style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
      <span className="text-xs" style={{ color: 'rgba(255,255,255,0.5)' }}>{label}</span>
      {editable && onEdit ? (
        <div className="flex items-center gap-1">
          <span className="text-xs" style={{ color: 'rgba(255,255,255,0.3)' }}>R</span>
          <input type="number" min={0} step={1000} value={value ?? ''}
            onChange={e => onEdit(parseFloat(e.target.value) || 0)}
            className="w-full px-2 py-1 rounded-lg text-sm font-mono"
            style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(52,211,153,0.3)', color: '#34D399', outline: 'none' }} />
          {suffix && <span className="text-xs flex-shrink-0" style={{ color: 'rgba(255,255,255,0.3)' }}>{suffix}</span>}
        </div>
      ) : (
        <span className="text-sm font-mono font-semibold" style={{ color: value ? '#fff' : 'rgba(255,255,255,0.3)' }}>
          {value != null ? fmt(value) + suffix : '—'}
        </span>
      )}
      <span className="text-xs text-right" style={{ color: 'rgba(255,255,255,0.3)' }}>
        {label === 'Client Has' ? '(existing)' :
          label.includes('System') ? '(calculated)' :
          label.includes('Gap — System') ? (gapSystem ? '⚠ shortfall' : '✓ met') :
          label.includes('Gap — Adviser') ? (gapAdviser ? '⚠ shortfall' : '✓ met') : ''}
      </span>
    </div>
  );

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-xl overflow-hidden" style={{ border: '1px solid rgba(255,255,255,0.08)' }}>
        <div className="grid grid-cols-3 px-4 py-2" style={{ background: 'rgba(255,255,255,0.04)' }}>
          <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'rgba(255,255,255,0.3)' }}>Item</span>
          <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'rgba(255,255,255,0.3)' }}>Amount</span>
          <span className="text-xs font-bold uppercase tracking-wider text-right" style={{ color: 'rgba(255,255,255,0.3)' }}>Status</span>
        </div>
        <div className="px-4">
          <Row label="Client Has" value={clientHas} />
          <Row label="System Recommendation" value={systemRec} />
          <Row label="Adviser Recommendation" value={adviserRec} editable onEdit={onAdviserRec} />
          <Row label="Gap — System" value={gapSystem} />
          <Row label="Gap — Adviser" value={gapAdviser} />
        </div>
      </div>

      {deviationFlag && (
        <div className="px-4 py-3 rounded-xl text-xs" style={{ background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.25)', color: '#FCD34D' }}>
          ⚠ Adviser recommendation is more than 20% below the system calculation. Ensure the motivation below addresses this.
        </div>
      )}

      <div className="p-4 rounded-xl" style={{ background: 'rgba(52,211,153,0.04)', border: '1px solid rgba(52,211,153,0.1)' }}>
        <p className="text-xs font-semibold mb-1" style={{ color: '#34D399' }}>System Motivation (internal)</p>
        <p className="text-xs leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>{systemMotivation || '—'}</p>
      </div>

      {onQuoteRef !== undefined && (
        <div>
          <Label>Insurer & Quote Reference</Label>
          <input
            value={quoteRef ?? ''}
            onChange={e => onQuoteRef(e.target.value)}
            placeholder="e.g. Discovery Life — Quote #Q2025-00123"
            className="w-full px-3 py-2 rounded-lg text-sm"
            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', outline: 'none' }}
          />
        </div>
      )}

      <Textarea
        label="Adviser Motivation (printed on client document)"
        value={adviserMotivation}
        onChange={onAdviserMotivation}
        required
        placeholder="Explain your recommendation to the client. Include any factors specific to their situation that influenced your recommendation…"
      />
    </div>
  );
}
