/**
 * One button per grade. Click to choose; click the chosen one again to clear. `grades` may
 * include deleted ones: only the chosen one is shown, marked (deleted).
 */
import type { Grade } from '../../domain/types';
import Segmented from './Segmented';

interface Props {
  grades: Grade[];
  value: string | null;
  onChange: (gradeId: string | null) => void;
}

export default function GradePicker({ grades, value, onChange }: Props) {
  const options = grades.filter((g) => !g.deleted || g.id === value).map((g) => ({ value: g.id, label: g.deleted ? `${g.label} (deleted)` : g.label }));
  return <Segmented options={options} value={value} onChange={(id) => onChange(id === value ? null : id)} />;
}
