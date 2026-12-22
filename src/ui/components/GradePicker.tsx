/** One button per grade. Click to choose; click the chosen one again to clear. */
import type { Grade } from '../../domain/types';
import Segmented from './Segmented';

interface Props {
  grades: Grade[];
  value: string | null;
  onChange: (gradeId: string | null) => void;
}

export default function GradePicker({ grades, value, onChange }: Props) {
  return <Segmented options={grades.map((g) => ({ value: g.id, label: g.label }))} value={value} onChange={(id) => onChange(id === value ? null : id)} />;
}
