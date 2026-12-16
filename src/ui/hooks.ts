/**
 * React hooks for reading the database.
 * useLiveQuery re-runs the query and re-renders whenever the underlying tables change,
 * so pages stay up to date after imports and edits without manual refreshing.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/schema';
import { getAllSettings, SETTING_DEFAULTS, type Settings } from '../db/settings';

export function useSettings(): Settings {
  return useLiveQuery(() => getAllSettings(db), [], SETTING_DEFAULTS);
}
