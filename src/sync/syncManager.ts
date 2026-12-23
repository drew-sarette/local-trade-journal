/**
 * Google Drive sync, only when the user asks for it ("Sync now" in the top bar, Settings or
 * the quick actions, and connecting Drive). Each round moves the whole journal, so it never
 * runs on its own. Instead:
 * - edits mark "changes not synced yet", and closing the tab with such changes asks first;
 * - on startup and when you come back to the tab, a tiny check (the sync file's version
 *   number, no data) tells whether another device has synced changes since.
 * - only one round at a time (also across browser tabs, using a Web Lock).
 *
 * Also uploads screenshot images and loads previews of private Drive images.
 * UI components read the status with useSyncStatus() (sync/useSyncStatus.ts).
 */
import { clearAllData, type JournalDB } from '../db/schema';
import { isSyncedRow, syncWithDrive, wipedSyncFile, type SyncMemory } from '../db/sync';
import { DriveApi, DriveAuthError } from './driveApi';
import { forgetToken, getClientId, getValidToken, loadGoogleIdentity, requestToken, revokeToken } from './googleAuth';

const STATE_KEY = 'tj.sync';

/** Kept in localStorage (shared by tabs, survives reloads). */
interface StoredState extends SyncMemory {
  connected: boolean;
  email: string | null;
  lastSyncAt: string | null;
  /** This device has changes Drive doesn't have yet. */
  localChanges: boolean;
  screenshotsFolderId: string | null;
}

const EMPTY: StoredState = { connected: false, email: null, lastSyncAt: null, localChanges: false, fileId: null, version: null, wipeId: null, screenshotsFolderId: null };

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
  /** Something the user should know that isn't an error (e.g. "wiped from another device"). */
  notice: string | null;
  /** Another device synced since this one last did: Drive has changes this device doesn't. */
  remoteChanges: boolean;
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
let notice: string | null = null;
let remoteChanges = false;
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
    notice,
    remoteChanges,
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

// ---------- syncing (when asked) ----------

let theDb: JournalDB | null = null;
let running: Promise<void> | null = null;
let again = false;

/** Call once at startup. Doesn't sync: see the top of this file. */
export function startSync(db: JournalDB): void {
  theDb = db;
  trackLocalChanges(db);
  window.addEventListener('storage', (e) => {
    if (e.key !== STATE_KEY) return;
    emit(); // another tab synced, or changed something
    if (remoteChanges) void checkDrive(); // maybe that tab just pulled them
  });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void checkDrive());
  // Closing or reloading the tab with changes Drive doesn't have: the browser asks "Leave site?".
  // (Browsers show their own wording, and don't let a page sync while it closes.)
  window.addEventListener('beforeunload', (e) => {
    const state = load();
    if (state.connected && state.localChanges) {
      e.preventDefault();
      e.returnValue = ''; // older browsers need this to ask
    }
  });
  setInterval(emit, 60_000); // notice when the sign-in expires
  if (getClientId()) void loadGoogleIdentity().catch(() => undefined); // so "Connect" and "Sync now" can open a popup at once
  void checkDrive();
}

/**
 * Whether another device synced since this one last did: compares the sync file's version
 * number in Drive with the one this device last saw. Downloads no data. Quietly does
 * nothing when it can't check (offline, signed out, never synced).
 */
async function checkDrive(): Promise<void> {
  const state = load();
  const token = getValidToken();
  if (!state.connected || !token || !state.fileId || !navigator.onLine || syncing) return;
  try {
    const version = await new DriveApi(token).getVersion(state.fileId);
    remoteChanges = version !== state.version;
  } catch {
    // Not worth an error: "Sync now" reports problems.
  }
  emit();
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
}

/**
 * Sync because the user clicked: first signs in again if the sign-in expired (the click
 * allows Google's popup), then runs a round. Throws if signing in fails.
 */
export async function syncFromClick(): Promise<void> {
  if (load().connected && getValidToken() === null) {
    await requestToken(false);
    lastError = null;
  }
  await syncNow();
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
    await withSyncLock(syncRound);
  } while (again);
}

/** Run `fn` while no sync round runs, in this tab or any other. */
async function withSyncLock<T>(fn: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request('trade-journal-sync', fn) : fn();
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
    const memory = { fileId: state.fileId, version: state.version, wipeId: state.wipeId };
    const result = await syncWithDrive(theDb, new DriveApi(token), memory, hadChanges);
    if (result.wiped) notice = 'All data was deleted from another device ("Delete all data" in Settings), so it was deleted here too.';
    save({ ...result.memory, lastSyncAt: new Date().toISOString() });
    lastError = null;
    remoteChanges = false;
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
    ...(sameAccount ? {} : { fileId: null, version: null, wipeId: null, screenshotsFolderId: null }),
  });
  lastError = null;
  await syncNow();
}

/** After the sign-in expired. Usually no prompt. Doesn't sync (that's "Sync now"), only checks Drive for changes. */
export async function reconnectDrive(): Promise<void> {
  await requestToken(false);
  lastError = null;
  emit();
  await checkDrive();
}

/** Stop syncing and revoke the app's access. Local data and Drive files are kept. */
export async function disconnectDrive(): Promise<void> {
  await revokeToken();
  localStorage.removeItem(STATE_KEY);
  lastError = null;
  notice = null;
  remoteChanges = false;
  previews.forEach((url) => URL.revokeObjectURL(url));
  previews.clear();
  emit();
}

/**
 * Local data was replaced wholesale (backup restored, or everything deleted). Forget the
 * remembered Drive version so the next round does a full merge instead of "no changes".
 * Doesn't sync: the data waits for "Sync now" like any other change.
 */
export function localDataReplaced(): void {
  save({ version: null, localChanges: true });
}

/**
 * Delete all data in this browser AND in Google Drive. Drive's sync file is replaced by an
 * empty one with a wipe marker, so other synced devices delete their data on their next
 * sync too (see db/sync.ts). Optionally moves the screenshots folder to the Drive trash.
 * Stays connected. Throws if Drive can't be reached; then nothing was deleted.
 */
export async function wipeEverywhere(options: { trashScreenshots: boolean }): Promise<void> {
  const db = theDb;
  if (!db) throw new Error('Sync is not running.');
  const drive = new DriveApi(tokenOrThrow());
  try {
    await withSyncLock(async () => {
      const state = load();
      let fileId = state.fileId && (await drive.getVersion(state.fileId)) !== null ? state.fileId : null;
      fileId ??= (await drive.findSyncFile())?.id ?? null;
      const { content, wipeId } = await wipedSyncFile();
      const saved = fileId ? await drive.update(fileId, content) : await drive.create(content);
      save({ fileId: saved.id, version: saved.version, wipeId, localChanges: false, lastSyncAt: new Date().toISOString() });
      await clearAllData(db, true);
      previews.forEach((url) => URL.revokeObjectURL(url));
      previews.clear();
      if (options.trashScreenshots) {
        for (const id of await drive.findScreenshotsFolders(state.screenshotsFolderId)) await drive.trash(id);
        save({ screenshotsFolderId: null });
      }
    });
    lastError = null;
    notice = null;
    remoteChanges = false;
  } catch (e) {
    if (e instanceof DriveAuthError) forgetToken();
    throw e;
  } finally {
    emit();
  }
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
