/**
 * Runs Google Drive sync in the background, like StackEdit does:
 * - on startup (if connected), 5 seconds after you change something, every 5 minutes,
 *   and when you come back to the tab; plus "Sync now" in Settings.
 * - only one round at a time (also across browser tabs, using a Web Lock).
 *
 * Also uploads screenshot images and loads previews of private Drive images.
 * UI components read the status with useSyncStatus() (sync/useSyncStatus.ts).
 */
import type { JournalDB } from '../db/schema';
import { isSyncedRow, syncWithDrive, type SyncMemory } from '../db/sync';
import { DriveApi, DriveAuthError } from './driveApi';
import { forgetToken, getClientId, getValidToken, loadGoogleIdentity, requestToken, revokeToken } from './googleAuth';

const STATE_KEY = 'tj.sync';
const AFTER_EDIT_MS = 5_000;
const EVERY_MS = 5 * 60_000;

/** Kept in localStorage (shared by tabs, survives reloads). */
interface StoredState extends SyncMemory {
  connected: boolean;
  email: string | null;
  lastSyncAt: string | null;
  /** This device has changes Drive doesn't have yet. */
  localChanges: boolean;
  screenshotsFolderId: string | null;
}

const EMPTY: StoredState = { connected: false, email: null, lastSyncAt: null, localChanges: false, fileId: null, version: null, screenshotsFolderId: null };

export interface SyncStatus {
  clientId: string;
  connected: boolean;
  email: string | null;
  /** Connected, but the sign-in expired: needs a click on "Reconnect". */
  needsSignIn: boolean;
  syncing: boolean;
  lastSyncAt: string | null;
  localChanges: boolean;
  error: string | null;
}

function load(): StoredState {
  try {
    return { ...EMPTY, ...(JSON.parse(localStorage.getItem(STATE_KEY) ?? '{}') as Partial<StoredState>) };
  } catch {
    return { ...EMPTY };
  }
}

function save(patch: Partial<StoredState>): void {
  localStorage.setItem(STATE_KEY, JSON.stringify({ ...load(), ...patch }));
  emit();
}

// ---------- status for the UI (useSyncExternalStore) ----------

let syncing = false;
let lastError: string | null = null;
const listeners = new Set<() => void>();
let snapshot = buildStatus();

function buildStatus(): SyncStatus {
  const s = load();
  return {
    clientId: getClientId(),
    connected: s.connected,
    email: s.email,
    needsSignIn: s.connected && getValidToken() === null,
    syncing,
    lastSyncAt: s.lastSyncAt,
    localChanges: s.localChanges,
    error: lastError,
  };
}

function emit(): void {
  snapshot = buildStatus();
  for (const l of listeners) l();
}

export function subscribeSync(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const getSyncStatus = (): SyncStatus => snapshot;

// ---------- background sync ----------

let theDb: JournalDB | null = null;
let editTimer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;
let again = false;

/** Call once at startup. */
export function startSync(db: JournalDB): void {
  theDb = db;
  trackLocalChanges(db);
  window.addEventListener('storage', (e) => e.key === STATE_KEY && emit()); // another tab synced
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void syncNow());
  setInterval(() => void syncNow(), EVERY_MS);
  setInterval(emit, 60_000); // notice when the sign-in expires
  if (getClientId()) void loadGoogleIdentity().catch(() => undefined); // so "Connect" can open its popup at once
  void syncNow();
}

/** Mark "this device changed" on every write to synced data, except writes made by sync itself. */
function trackLocalChanges(db: JournalDB): void {
  const fromSync = (tx: unknown) => (tx as { fromSync?: boolean } | undefined)?.fromSync === true;
  for (const table of db.tables) {
    const name = table.name;
    table.hook('creating', (_key, obj, tx) => {
      if (!fromSync(tx) && isSyncedRow(name, obj)) noteLocalChange();
    });
    table.hook('updating', (_mods, _key, obj, tx) => {
      if (!fromSync(tx) && isSyncedRow(name, obj)) noteLocalChange();
    });
    table.hook('deleting', (_key, obj, tx) => {
      if (!fromSync(tx) && isSyncedRow(name, obj)) noteLocalChange();
    });
  }
}

function noteLocalChange(): void {
  if (!load().localChanges) save({ localChanges: true });
  clearTimeout(editTimer);
  editTimer = setTimeout(() => void syncNow(), AFTER_EDIT_MS);
}

/** Run a sync round now (or right after the one in progress). Never throws: errors go to the status. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = runRounds().finally(() => (running = null));
  return running;
}

async function runRounds(): Promise<void> {
  do {
    again = false;
    if (navigator.locks) await navigator.locks.request('trade-journal-sync', syncRound);
    else await syncRound();
  } while (again);
}

async function syncRound(): Promise<void> {
  const state = load();
  const token = getValidToken();
  if (!theDb || !state.connected || !navigator.onLine) return emit();
  if (!token) return emit(); // needsSignIn shows in the status

  syncing = true;
  emit();
  const hadChanges = state.localChanges;
  save({ localChanges: false }); // edits made while this round runs set it again
  try {
    const result = await syncWithDrive(theDb, new DriveApi(token), { fileId: state.fileId, version: state.version }, hadChanges);
    save({ ...result.memory, lastSyncAt: new Date().toISOString() });
    lastError = null;
  } catch (e) {
    if (hadChanges) save({ localChanges: true });
    if (e instanceof DriveAuthError) forgetToken();
    lastError = e instanceof Error ? e.message : String(e);
  } finally {
    syncing = false;
    emit();
  }
}

// ---------- connect / disconnect (call these from a click) ----------

/** First connection: Google asks which account and for permission. Then syncs. */
export async function connectDrive(): Promise<void> {
  const token = await requestToken(true);
  const user = await new DriveApi(token).about();
  // A different Google account than before: forget where the old one's files were.
  const previous = load();
  const sameAccount = previous.email === user.emailAddress;
  save({
    connected: true,
    email: user.emailAddress,
    localChanges: true, // upload what's here
    ...(sameAccount ? {} : { fileId: null, version: null, screenshotsFolderId: null }),
  });
  lastError = null;
  await syncNow();
}

/** After the sign-in expired. Usually no prompt. */
export async function reconnectDrive(): Promise<void> {
  await requestToken(false);
  lastError = null;
  await syncNow();
}

/** Stop syncing and revoke the app's access. Local data and Drive files are kept. */
export async function disconnectDrive(): Promise<void> {
  await revokeToken();
  localStorage.removeItem(STATE_KEY);
  lastError = null;
  previews.forEach((url) => URL.revokeObjectURL(url));
  previews.clear();
  emit();
}

/**
 * Local data was replaced wholesale (backup restored, or everything deleted). Forget the
 * remembered Drive version so the next round does a full merge instead of "no changes".
 */
export function localDataReplaced(): void {
  save({ version: null, localChanges: true });
  void syncNow();
}

/** The client ID was changed in Settings. */
export function clientIdChanged(): void {
  if (getClientId()) void loadGoogleIdentity().catch(() => undefined);
  emit();
}

// ---------- screenshots ----------

function tokenOrThrow(): string {
  const token = getValidToken();
  if (!token) throw new Error('Connect or reconnect Google Drive (Settings) first.');
  return token;
}

/** Upload an image to the "Trade Journal Screenshots" folder; returns its Drive link. */
export async function uploadScreenshot(image: Blob, name: string): Promise<string> {
  const drive = new DriveApi(tokenOrThrow());
  try {
    const folderId = await drive.screenshotsFolder(load().screenshotsFolderId);
    save({ screenshotsFolderId: folderId });
    const file = await drive.uploadImage(folderId, image, name);
    previews.set(file.id, URL.createObjectURL(image)); // no need to download what we just uploaded
    return file.webViewLink;
  } catch (e) {
    if (e instanceof DriveAuthError) {
      forgetToken();
      emit();
    }
    throw e;
  }
}

const previews = new Map<string, string>(); // Drive file id → object URL

/** A displayable URL for a private Drive image, loaded with the sign-in; null if not possible. */
export async function drivePreview(fileId: string): Promise<string | null> {
  const cached = previews.get(fileId);
  if (cached) return cached;
  const token = getValidToken();
  if (!token) return null;
  try {
    const blob = await new DriveApi(token).downloadBlob(fileId);
    if (!blob.type.startsWith('image/')) return null;
    const url = URL.createObjectURL(blob);
    previews.set(fileId, url);
    return url;
  } catch {
    return null; // e.g. a file this app didn't create (no permission)
  }
}
