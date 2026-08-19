import React from 'react';

export function fmt(iso?: string) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function Row({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <div className="flex items-start justify-between py-2.5 border-b border-[#2D4A3E] last:border-0">
      <span className="text-[#4A6B5E] text-xs w-36 flex-shrink-0">{label}</span>
      <span className={`text-sm text-right ${value ? 'text-white' : 'text-[#2D4A3E] italic'}`}>
        {value ?? 'Not captured'}
      </span>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card p-4 mb-3">
      <div className="label mb-3">{title}</div>
      {children}
    </div>
  );
}

export function TimelineRow({ label, value, done }: { label: string; value?: string | null; done: boolean }) {
  return (
    <div className="flex items-center justify-between py-2.5 border-b border-[#2D4A3E] last:border-0 gap-2">
      <div className="flex items-center gap-2">
        <div className={`w-4 h-4 rounded-full flex-shrink-0 flex items-center justify-center text-[8px] font-bold ${done ? 'bg-[#059669] text-white' : 'border border-[#2D4A3E]'}`}>
          {done ? '✓' : ''}
        </div>
        <span className={`text-xs ${done ? 'text-white' : 'text-[#4A6B5E]'}`}>{label}</span>
      </div>
      <span className="text-[10px] text-[#4A6B5E] flex-shrink-0">{value || '—'}</span>
    </div>
  );
}
