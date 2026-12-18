/**
 * Settings → Day checklist: the items ticked on each day's journal entry. Stored in the
 * `dayChecklist` setting, so it syncs like other settings.
 */
import { getSetting, setSetting } from '../../db/settings';
import { db } from '../../db/schema';
import { useSettings } from '../hooks';
import { ChecklistEditor } from './Checklist';

export function DayChecklistSection() {
  return (
    <section className="card stack-tight" id="day-checklist">
      <h2>Day checklist</h2>
      <p className="muted small">
        Ticked on each day's journal entry, e.g. your pre-market routine and end-of-day review. Removing an item keeps it on the past days where it
        was ticked.
      </p>
      <ChecklistEditor
        items={useSettings().dayChecklist}
        save={async (change) => setSetting(db, 'dayChecklist', change(await getSetting(db, 'dayChecklist')))}
        placeholder="New item, e.g. Slept 7+ hours"
      />
    </section>
  );
}
