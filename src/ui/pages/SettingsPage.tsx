import { GradeManager, NamedListManager } from '../components/ListManagers';
import TagManager from '../components/TagManager';

/** Settings. More sections (contracts, timezone, fees, backup) are added in later steps. */
export default function SettingsPage() {
  return (
    <div className="stack">
      <h1>Settings</h1>
      <div className="settings-grid">
        <NamedListManager
          table="setups"
          title="Setups"
          help="One setup per trade. Archived setups stay on old trades but are hidden from the picker."
        />
        <GradeManager />
        <NamedListManager
          table="levelNames"
          title="Level names"
          help='Reusable names for daily key levels, e.g. "PDH", "VWAP", "ONL".'
        />
        <TagManager />
      </div>
    </div>
  );
}
