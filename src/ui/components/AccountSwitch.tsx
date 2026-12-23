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
  if (!data || data.accounts.length === 0) return null; // no trades yet
  const filtered = data.accountFilter.length > 0;
  return (
    <MultiSelect
      label="Account"
      className={`account-switch ${filtered ? 'is-filtered' : ''}`}
      title={filtered ? 'Every page shows only these accounts' : 'Show only some accounts, on every page'}
      options={data.accounts.map((a) => ({ value: a, label: a || '(no account)' }))}
      selected={data.accountFilter}
      onChange={setChosen}
    />
  );
}
