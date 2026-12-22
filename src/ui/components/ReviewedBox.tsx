/** The "Reviewed" checkbox of a trade or day journal entry. */
export default function ReviewedBox({ reviewed, onChange }: { reviewed: boolean; onChange: (reviewed: boolean) => void }) {
  return (
    <label className={`row reviewed-box ${reviewed ? 'is-reviewed' : ''}`}>
      <input type="checkbox" checked={reviewed} onChange={(e) => onChange(e.target.checked)} />
      Reviewed
    </label>
  );
}
