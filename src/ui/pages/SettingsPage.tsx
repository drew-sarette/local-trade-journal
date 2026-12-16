import { GradeManager, NamedListManager } from '../components/ListManagers';

/** Settings. More sections (contracts, timezone, fees, tags, backup) are added in later steps. */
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
      </div>
    </div>
  );
}
