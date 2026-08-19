import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

interface Slot {
  id: string;
  slot_start: string;
  slot_end: string;
  available: boolean;
  booked_for: string | null;
}

function formatSASTDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-ZA', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Johannesburg',
  });
}

function formatSASTTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-ZA', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Johannesburg',
  });
}

function groupByDate(slots: Slot[]): Record<string, Slot[]> {
  const groups: Record<string, Slot[]> = {};
  for (const s of slots) {
    const dateKey = new Date(s.slot_start).toLocaleDateString('en-ZA', {
      weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Johannesburg',
    });
    if (!groups[dateKey]) groups[dateKey] = [];
    groups[dateKey].push(s);
  }
  return groups;
}

// Available hour slots in SAST (24h)
const HOUR_OPTIONS = ['07:00','08:00','09:00','10:00','11:00','13:00','14:00','15:00','16:00','17:00'];

export default function SlotManager() {
  const navigate = useNavigate();
  const [slots, setSlots]       = useState<Slot[]>([]);
  const [loading, setLoading]   = useState(true);
  const [saving,  setSaving]    = useState(false);
  const [error,   setError]     = useState<string | null>(null);
  const [success, setSuccess]   = useState<string | null>(null);

  // Form state
  const [newDate, setNewDate]   = useState('');
  const [newTime, setNewTime]   = useState('09:00');

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const now = new Date().toISOString();
    const cap = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    const { data, error: err } = await supabase
      .from('appointment_slots')
      .select('id, slot_start, slot_end, available, booked_for')
      .gte('slot_start', now)
      .lte('slot_start', cap)
      .order('slot_start', { ascending: true });

    if (err) setError(err.message);
    else setSlots(data ?? []);
    setLoading(false);
  }

  async function addSlot() {
    if (!newDate || !newTime) { setError('Choose a date and time.'); return; }
    setError(null);
    setSaving(true);

    // Build SAST datetime then convert to UTC for storage
    // newDate = 'YYYY-MM-DD', newTime = 'HH:MM'
    const [h, m]    = newTime.split(':').map(Number);
    const localStr  = `${newDate}T${newTime}:00`;

    // Treat the chosen date/time as SAST (UTC+2)
    const startUTC  = new Date(localStr);
    startUTC.setTime(startUTC.getTime() - 2 * 60 * 60 * 1000); // subtract SAST offset
    const endUTC    = new Date(startUTC.getTime() + 60 * 60 * 1000); // 1-hour slot

    // Prevent duplicate
    const dupe = slots.find(s => s.slot_start === startUTC.toISOString());
    if (dupe) { setError('A slot already exists at that time.'); setSaving(false); return; }

    const { error: err } = await supabase.from('appointment_slots').insert({
      slot_start: startUTC.toISOString(),
      slot_end:   endUTC.toISOString(),
    });

    if (err) setError(err.message);
    else { setSuccess('Slot added.'); setNewDate(''); setTimeout(() => setSuccess(null), 3000); await load(); }
    setSaving(false);
  }

  async function deleteSlot(id: string) {
    const { error: err } = await supabase.from('appointment_slots').delete().eq('id', id);
    if (err) setError(err.message);
    else setSlots(prev => prev.filter(s => s.id !== id));
  }

  const groups    = groupByDate(slots);
  const dateKeys  = Object.keys(groups);
  const todayMin  = new Date().toISOString().slice(0, 10);
  const maxDate   = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  return (
    <div className="px-4 pt-4 pb-24">
      <div className="flex items-center gap-3 mb-5">
        <button onClick={() => navigate(-1)} className="text-[#4A6B5E] text-sm">← Back</button>
        <h1 className="text-base font-bold" style={{ color: '#E8F5EE' }}>Appointment Slots</h1>
      </div>

      {/* Info banner */}
      <div className="rounded-2xl p-3 mb-4 text-xs" style={{ background: 'rgba(5,150,105,0.07)', border: '1px solid rgba(5,150,105,0.18)', color: '#6EAF92' }}>
        Add 1-hour windows you are available to meet with clients. These slots appear when you trigger a booking flow from a client's profile. Each slot can only be booked once.
      </div>

      {/* Add slot form */}
      <div className="card p-4 mb-4">
        <div className="text-xs font-bold uppercase tracking-wider mb-3" style={{ color: '#4A6B5E' }}>Add a new slot</div>
        <div className="flex gap-2 mb-3">
          <div className="flex-1">
            <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: '#4A6B5E' }}>Date</div>
            <input
              type="date"
              value={newDate}
              min={todayMin}
              max={maxDate}
              onChange={e => setNewDate(e.target.value)}
              className="w-full text-sm py-2 px-3 rounded-xl outline-none"
              style={{ background: 'rgba(255,255,255,0.05)', color: '#E8F5EE', border: '1px solid rgba(255,255,255,0.08)' }}
            />
          </div>
          <div style={{ width: 110 }}>
            <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: '#4A6B5E' }}>Start time (SAST)</div>
            <select
              value={newTime}
              onChange={e => setNewTime(e.target.value)}
              className="w-full text-sm py-2 px-3 rounded-xl outline-none"
              style={{ background: 'rgba(255,255,255,0.05)', color: '#E8F5EE', border: '1px solid rgba(255,255,255,0.08)' }}
            >
              {HOUR_OPTIONS.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>

        {error  && <div className="text-red-400 text-xs mb-2">{error}</div>}
        {success && <div className="text-green-400 text-xs mb-2">{success}</div>}

        <button
          onClick={addSlot}
          disabled={saving || !newDate}
          className="w-full py-2.5 rounded-2xl text-sm font-semibold"
          style={{ background: saving || !newDate ? 'rgba(5,150,105,0.2)' : 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}
        >
          {saving ? 'Adding…' : 'Add slot'}
        </button>
      </div>

      {/* Slots list */}
      {loading ? (
        <div className="text-center py-8">
          <div className="w-6 h-6 border-2 border-[#059669] border-t-transparent rounded-full animate-spin mx-auto" />
        </div>
      ) : dateKeys.length === 0 ? (
        <div className="text-center py-10 text-sm" style={{ color: '#4A6B5E' }}>
          No slots added yet. Add your first available time above.
        </div>
      ) : (
        dateKeys.map(dateKey => (
          <div key={dateKey} className="mb-4">
            <div className="text-[10px] font-bold uppercase tracking-wider mb-2" style={{ color: '#4A6B5E' }}>
              {dateKey}
            </div>
            <div className="space-y-2">
              {groups[dateKey].map(slot => (
                <div
                  key={slot.id}
                  className="card flex items-center justify-between px-4 py-3"
                  style={slot.available ? {} : { opacity: 0.5 }}
                >
                  <div>
                    <div className="text-sm font-semibold" style={{ color: '#E8F5EE' }}>
                      {formatSASTTime(slot.slot_start)} – {formatSASTTime(slot.slot_end)}
                    </div>
                    {slot.available ? (
                      <div className="text-[10px] mt-0.5" style={{ color: '#059669' }}>Available</div>
                    ) : (
                      <div className="text-[10px] mt-0.5" style={{ color: '#F59E0B' }}>
                        Booked {slot.booked_for ? `— ${slot.booked_for}` : ''}
                      </div>
                    )}
                  </div>
                  {slot.available && (
                    <button
                      onClick={() => deleteSlot(slot.id)}
                      className="text-xs px-3 py-1 rounded-xl"
                      style={{ background: 'rgba(220,38,38,0.08)', color: '#F87171', border: '1px solid rgba(220,38,38,0.15)' }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      {slots.length > 0 && (
        <div className="text-center text-xs mt-6" style={{ color: '#2D4A3E' }}>
          {slots.filter(s => s.available).length} available · {slots.filter(s => !s.available).length} booked
        </div>
      )}
    </div>
  );
}
