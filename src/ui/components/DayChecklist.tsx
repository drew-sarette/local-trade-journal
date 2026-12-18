/** The day checklist on a day's journal entry: the items from Settings → Day checklist. */
import { Link } from 'react-router';
import { setChecklistItem } from '../../db/days';
import { db } from '../../db/schema';
import type { Day } from '../../domain/types';
import { useSettings } from '../hooks';
import { Checklist } from './Checklist';

export default function DayChecklist({ date, day }: { date: string; day: Day | null }) {
  return (
    <Checklist
      title="Checklist"
      items={useSettings().dayChecklist}
      ticked={day?.checklist ?? []}
      onToggle={(item, checked) => void setChecklistItem(db, date, item, checked)}
      emptyText="No checklist items. Add some in Settings."
      action={
        <Link to="/settings/day-checklist" className="small">
          Edit checklist
        </Link>
      }
    />
  );
}
