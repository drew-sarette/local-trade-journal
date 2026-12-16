import { db } from './schema';
import { getSetting, setSetting } from './settings';

/**
 * Ask the browser to keep our data even when disk space runs low. Without this,
 * browsers may silently clear IndexedDB for sites you haven't visited in a while.
 * The browser may say no (Safari and Chrome decide based on usage); the result is
 * shown in Settings. Exports are the real backup either way.
 */
export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  const already = await navigator.storage.persisted();
  const granted = already || (await navigator.storage.persist());
  if ((await getSetting(db, 'storagePersisted')) !== granted) {
    await setSetting(db, 'storagePersisted', granted);
  }
  return granted;
}
