import { Row, TimelineRow, fmt } from './shared';
import type { CaseStatus } from './types';

interface UnderwritingTabProps {
  cs: CaseStatus | null;
}

export default function UnderwritingTab({ cs }: UnderwritingTabProps) {
  return (
    <>
      <div className="card p-4 mb-3">
        <div className="label mb-3">Submission & Underwriting</div>
        <TimelineRow label="Documents Submitted"  value={fmt(cs?.documents_submitted_at)}   done={!!cs?.documents_submitted_at} />
        <TimelineRow label="Medicals Requested"   value={fmt(cs?.medicals_requested_at)}    done={!!cs?.medicals_requested_at} />
        <TimelineRow label="Medicals Complete"    value={fmt(cs?.medicals_complete_at)}     done={!!cs?.medicals_complete_at} />
        <TimelineRow label="Case Submitted"       value={fmt(cs?.case_submitted_at)}        done={!!cs?.case_submitted_at} />
        <TimelineRow label="Underwriting Started" value={fmt(cs?.underwriting_started_at)}  done={!!cs?.underwriting_started_at} />
        <TimelineRow label="UW Decision"          value={fmt(cs?.underwriting_decision_at)} done={!!cs?.underwriting_decision_at} />
        <TimelineRow label="Policy Issued"        value={fmt(cs?.policy_issued_at)}         done={!!cs?.policy_issued_at} />
        <TimelineRow label="First Premium"        value={fmt(cs?.first_premium_at)}         done={!!cs?.first_premium_at} />
        <TimelineRow label="Policy Active"        value={fmt(cs?.policy_active_at)}         done={!!cs?.policy_active_at} />
      </div>
      {cs?.underwriting_notes && (
        <div className="bg-amber-900/30 border border-amber-700/40 rounded-2xl p-3 mb-3">
          <div className="text-amber-300 text-[10px] font-bold uppercase tracking-wider mb-1">Underwriting Notes</div>
          <div className="text-amber-200 text-xs">{cs.underwriting_notes}</div>
        </div>
      )}
      {cs?.policy_number && (
        <div className="card p-4 mb-3">
          <Row label="Policy Number" value={cs.policy_number} />
        </div>
      )}
    </>
  );
}
