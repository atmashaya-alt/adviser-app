import { Row, TimelineRow, fmt } from './shared';
import type { Client, CaseStatus } from './types';

interface QuotesTabProps {
  cs: CaseStatus | null;
  client: Client;
}

export default function QuotesTab({ cs, client }: QuotesTabProps) {
  return (
    <div className="card p-4 mb-3">
      <div className="label mb-3">Quotes & Recommendation</div>
      <TimelineRow label="Quotes Requested"        value={fmt(cs?.quotes_requested_at)}          done={!!cs?.quotes_requested_at} />
      <TimelineRow label="Quotes Received"         value={fmt(cs?.quotes_received_at)}           done={!!cs?.quotes_received_at} />
      <TimelineRow label="Recommendation Presented" value={fmt(cs?.recommendation_presented_at)} done={!!cs?.recommendation_presented_at} />
      <TimelineRow label="Solution Selected"       value={fmt(cs?.solution_selected_at)}         done={!!cs?.solution_selected_at} />
      {client.insurer && (
        <div className="mt-4 pt-3 border-t border-[#2D4A3E]">
          <Row label="Insurer Selected" value={client.insurer} />
          {client.product && <Row label="Product" value={client.product} />}
          {client.monthly_premium && <Row label="Premium" value={`R ${Number(client.monthly_premium).toLocaleString('en-ZA')} / month`} />}
        </div>
      )}
    </div>
  );
}
