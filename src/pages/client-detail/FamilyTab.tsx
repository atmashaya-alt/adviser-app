import type { FamilyMember } from './types';

function age(dob: string | null): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  const today = new Date();
  let a = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) a--;
  return a;
}

export default function FamilyTab({ family }: { family: FamilyMember[] }) {
  const beneficiaries = family.filter(f => f.is_beneficiary);

  if (family.length === 0) {
    return (
      <div className="card p-8 text-center">
        <div className="text-3xl mb-2">👨‍👩‍👧</div>
        <div className="text-white font-semibold text-sm">No family members on record</div>
        <div className="text-[#4A6B5E] text-xs mt-1">The client can add dependants and beneficiaries from Covey's "My Family &amp; Beneficiaries" page.</div>
      </div>
    );
  }

  return (
    <>
      <div className="card p-4 mb-3">
        <div className="label mb-3">Family Members · {family.length}</div>
        <div className="space-y-0">
          {family.map(f => (
            <div key={f.id} className="py-2.5 border-b border-[#2D4A3E] last:border-0">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-white text-sm font-semibold truncate">{f.full_name}</div>
                  <div className="text-[#4A6B5E] text-xs mt-0.5">
                    {f.relationship}
                    {age(f.date_of_birth) !== null && ` · Age ${age(f.date_of_birth)}`}
                    {f.date_of_birth && ` · ${new Date(f.date_of_birth).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}`}
                  </div>
                </div>
                {f.is_beneficiary && (
                  <span className="flex-shrink-0 text-[9px] font-bold px-2 py-0.5 rounded-full"
                    style={{ background: 'rgba(52,211,153,0.12)', color: '#34D399', border: '1px solid rgba(52,211,153,0.25)' }}>
                    Beneficiary
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card p-4">
        <div className="label mb-3">Nominated Beneficiaries · {beneficiaries.length}</div>
        {beneficiaries.length === 0 ? (
          <p className="text-[#4A6B5E] text-xs">No beneficiaries nominated yet.</p>
        ) : (
          <div className="space-y-0">
            {beneficiaries.map(b => (
              <div key={b.id} className="flex items-center justify-between py-2 border-b border-[#2D4A3E] last:border-0">
                <span className="text-white text-sm">{b.full_name}</span>
                <span className="text-[#4A6B5E] text-xs">{b.relationship}</span>
              </div>
            ))}
          </div>
        )}
        <p className="text-[#4A6B5E] text-[10px] mt-3 leading-relaxed">
          Client-entered on Covey — informational for planning purposes, not a binding legal beneficiary
          nomination on any policy. Formal nominations are made through each product provider directly.
        </p>
      </div>
    </>
  );
}
