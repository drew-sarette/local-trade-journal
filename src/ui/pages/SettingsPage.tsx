import { DangerZoneSection } from '../components/DangerZone';
import { DriveSyncSection } from '../components/DriveSync';
import { GradeManager, NamedListManager } from '../components/ListManagers';
import { BackupSection, ContractSpecsManager, GeneralSettings, StorageStatus } from '../components/SettingsSections';
import { StatsDisplaySection } from '../components/StatsDisplaySettings';
import TagManager from '../components/TagManager';

/** Settings. */
export default function SettingsPage() {
  return (
    <div className="stack">
      <h1>Settings</h1>
      <div className="settings-grid">
        <GeneralSettings />
        <StorageStatus />
        <BackupSection />
        <DriveSyncSection />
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
        <StatsDisplaySection />
        <DangerZoneSection />
      </div>
    </div>
  );
}
