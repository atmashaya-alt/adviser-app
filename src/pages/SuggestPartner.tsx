import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export default function SuggestPartner() {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    business_name: '', category: '', contact_name: '', contact_phone: '',
    contact_email: '', postal_code: '', suburb: '', discount_description: '',
  });

  async function submit() {
    if (!form.business_name.trim()) return;
    setSaving(true);
    setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    const { error: insertError } = await supabase.from('smme_partners').insert({
      ...form,
      source: 'ADVISER',
      submitted_by_adviser_id: user?.id,
    });
    setSaving(false);
    if (insertError) { setError('Could not submit — please try again.'); return; }
    setDone(true);
  }

  if (done) {
    return (
      <div className="px-4 pt-10 pb-6 max-w-lg mx-auto text-center">
        <div className="text-4xl mb-3">🤝</div>
        <h1 className="text-white font-bold text-lg mb-2">Thanks — sent for review</h1>
        <p className="text-[#4A6B5E] text-sm mb-6">
          {form.business_name} has been submitted to the practice principal for approval. You'll see it move once it's reviewed.
        </p>
        <button onClick={() => navigate('/tools')} className="text-[#059669] text-sm font-semibold">
          ← Back to Tools
        </button>
      </div>
    );
  }

  return (
    <div className="px-4 pt-6 pb-10 max-w-lg mx-auto">
      <button onClick={() => navigate('/tools')} className="text-[#4A6B5E] text-sm mb-5 hover:text-white transition-colors">
        ← Back
      </button>

      <div className="mb-6">
        <h1 className="text-white text-xl font-bold">Suggest a Rewards Partner</h1>
        <p className="text-[#4A6B5E] text-xs mt-1 leading-relaxed">
          Know a local business that would offer our clients a discount? Submit it here — it goes to the principal for approval before going live.
        </p>
      </div>

      <div className="space-y-3">
        <Field label="Business name" value={form.business_name} onChange={v => setForm(f => ({ ...f, business_name: v }))} />
        <Field label="Category (e.g. GP Practice, Hair Salon)" value={form.category} onChange={v => setForm(f => ({ ...f, category: v }))} />
        <Field label="Contact name" value={form.contact_name} onChange={v => setForm(f => ({ ...f, contact_name: v }))} />
        <Field label="Contact phone" value={form.contact_phone} onChange={v => setForm(f => ({ ...f, contact_phone: v }))} />
        <Field label="Contact email" value={form.contact_email} onChange={v => setForm(f => ({ ...f, contact_email: v }))} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Postal code" value={form.postal_code} onChange={v => setForm(f => ({ ...f, postal_code: v }))} />
          <Field label="Suburb" value={form.suburb} onChange={v => setForm(f => ({ ...f, suburb: v }))} />
        </div>
        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5E] block mb-1.5">Discount they'd offer</label>
          <textarea
            value={form.discount_description}
            onChange={e => setForm(f => ({ ...f, discount_description: e.target.value }))}
            placeholder="e.g. 10% off consultation fee for Partridg3 clients"
            rows={3}
            className="w-full bg-white/[0.04] border border-white/10 text-white text-sm px-3 py-2.5 rounded-xl focus:outline-none focus:border-[#059669]"
          />
        </div>

        {error && <p className="text-red-400 text-xs">{error}</p>}

        <button
          disabled={saving || !form.business_name.trim()}
          onClick={submit}
          className="w-full py-3 rounded-xl text-white text-sm font-bold disabled:opacity-40 mt-2"
          style={{ background: 'linear-gradient(135deg,#059669,#047857)' }}>
          {saving ? 'Submitting…' : 'Submit for Review'}
        </button>
      </div>
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5E] block mb-1.5">{label}</label>
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full bg-white/[0.04] border border-white/10 text-white text-sm px-3 py-2.5 rounded-xl focus:outline-none focus:border-[#059669]"
      />
    </div>
  );
}
