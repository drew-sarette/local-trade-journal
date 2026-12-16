import { useNavigate } from 'react-router';

/** Placeholder: the full trade detail view is the next step. */
export default function TradeDetailPage() {
  const navigate = useNavigate();
  return (
    <div className="stack">
      <button type="button" className="link" onClick={() => navigate(-1)}>
        ← Back to trades
      </button>
      <p className="muted">Trade detail view — coming in the next step.</p>
    </div>
  );
}
