/** Day checklist, tags and notes of one day: used on the Day page and in the Dashboard's "Today's journal". */
import { updateDay } from '../../db/days';
import { db } from '../../db/schema';
import type { Day } from '../../domain/types';
import DayChecklist from './DayChecklist';
import { AutoSaveTextarea } from './fields';
import TagInput from './TagInput';

/** Headings the "Insert template" button adds to the notes. */
export const DAY_NOTES_TEMPLATE = 'Plan:\n- \n\nExecution:\n- \n\nLessons:\n- ';

interface Props {
  date: string;
  /** The day's record, or null if it has none yet. */
  day: Day | null;
  rows?: number;
}

export default function DayJournalFields({ date, day, rows = 8 }: Props) {
  return (
    <>
      <DayChecklist date={date} day={day} />
      <label className="stack-tight">
        Day tags
        <TagInput kind="day" value={day?.tagIds ?? []} onChange={(tagIds) => updateDay(db, date, { tagIds })} />
      </label>
      <label className="stack-tight">
        Notes
        {/* key={date}: start a fresh editor when moving to another day. */}
        <AutoSaveTextarea
          key={date}
          value={day?.notes ?? ''}
          onSave={(notes) => updateDay(db, date, { notes })}
          placeholder="Plan, market context, how it went…"
          rows={rows}
          template={DAY_NOTES_TEMPLATE}
        />
      </label>
    </>
  );
}
