import { useSyncExternalStore } from 'react';
import { getSyncStatus, subscribeSync, type SyncStatus } from './syncManager';

/** Google Drive sync status; the component re-renders when it changes. */
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribeSync, getSyncStatus);
}
