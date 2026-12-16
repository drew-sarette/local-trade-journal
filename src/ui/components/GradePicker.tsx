/** One button per grade. Click to choose; click the chosen one again to clear. */
import type { Grade } from '../../domain/types';

interface Props {
  grades: Grade[];
  value: string | null;
  onChange: (gradeId: string | null) => void;
}

export default function GradePicker({ grades, value, onChange }: Props) {
  return (
    <div className="segmented">
      {grades.map((g) => (
        <button
          key={g.id}
          type="button"
          className={g.id === value ? 'selected' : ''}
          onClick={() => onChange(g.id === value ? null : g.id)}
        >
          {g.label}
        </button>
      ))}
    </div>
  );
}
