/**
 * The account switch in the top bar: pick one or more accounts, and every page (Dashboard,
 * trades, days, stats, quick actions) shows only their trades. "All" when none are picked.
 * Saved on this device only (each device can watch its own accounts).
 */
import { useAccountFilter, useJournalData } from '../hooks';
import MultiSelect from './MultiSelect';

export default function AccountSwitch() {
  const data = useJournalData();
  const [, setChosen] = useAccountFilter();
  // Always shown, even with one account or none yet (the list then says "None yet").
  const accounts = data?.accounts ?? [];
  const chosen = data?.accountFilter ?? [];
  const filtered = chosen.length > 0;
  return (
    <MultiSelect
      label="Account"
      className={`account-switch ${filtered ? 'is-filtered' : ''}`}
      title={filtered ? 'Every page shows only these accounts' : 'Show only some accounts, on every page'}
      options={accounts.map((a) => ({ value: a, label: a || '(no account)' }))}
      selected={chosen}
      onChange={setChosen}
    />
  );
}
