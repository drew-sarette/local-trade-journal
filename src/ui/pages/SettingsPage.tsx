import { GradeManager, NamedListManager } from '../components/ListManagers';
import { ContractSpecsManager, GeneralSettings, StorageStatus } from '../components/SettingsSections';
import TagManager from '../components/TagManager';

/** Settings. A backup (export/import) section is added in a later step. */
export default function SettingsPage() {
  return (
    <div className="stack">
      <h1>Settings</h1>
      <div className="settings-grid">
        <GeneralSettings />
        <StorageStatus />
        <ContractSpecsManager />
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
