/**
 * The Google Drive REST API (v3) calls the app uses, with plain fetch.
 * https://developers.google.com/drive/api/reference/rest/v3
 */
import { SYNC_FILE_NAME, type SyncDrive, type SyncFileRef } from '../db/sync';
import { SYNC_FILE_TYPE } from '../db/syncFileCodec';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
export const SCREENSHOTS_FOLDER_NAME = 'Trade Journal Screenshots';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

/** The access token was rejected (expired or revoked): sign in again. */
export class DriveAuthError extends Error {
  constructor() {
    super('Google Drive sign-in has expired.');
  }
}

export class DriveApi implements SyncDrive {
  constructor(private readonly token: string) {}

  /** fetch with the token; retries briefly when Google says "too many requests" or has a hiccup. */
  private async request(url: string, init: RequestInit = {}): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${this.token}` } });
      if (res.ok) return res;
      if (res.status === 401) throw new DriveAuthError();
      if ((res.status === 429 || res.status >= 500) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 1000 * 3 ** attempt)); // 1 s, then 3 s
        continue;
      }
      let message = `${res.status} ${res.statusText}`;
      try {
        message = ((await res.json()) as { error?: { message?: string } }).error?.message ?? message;
      } catch {
        // not JSON
      }
      const error = new Error(`Google Drive: ${message}`) as Error & { status?: number };
      error.status = res.status;
      throw error;
    }
  }

  private async json<T>(url: string, init?: RequestInit): Promise<T> {
    return (await (await this.request(url, init)).json()) as T;
  }

  /** Name and email of the signed-in Google account. */
  async about(): Promise<{ displayName: string; emailAddress: string }> {
    const r = await this.json<{ user: { displayName: string; emailAddress: string } }>(`${API}/about?fields=user(displayName,emailAddress)`);
    return r.user;
  }

  // ---------- the sync file, in the hidden app folder ----------

  async findSyncFile(): Promise<SyncFileRef | null> {
    const q = encodeURIComponent(`name = '${SYNC_FILE_NAME}'`);
    const r = await this.json<{ files: SyncFileRef[] }>(`${API}/files?spaces=appDataFolder&q=${q}&fields=files(id,version)&orderBy=createdTime`);
    return r.files[0] ?? null;
  }

  async getVersion(fileId: string): Promise<string | null> {
    try {
      return (await this.json<{ version: string }>(`${API}/files/${fileId}?fields=version`)).version;
    } catch (e) {
      if ((e as { status?: number }).status === 404) return null;
      throw e;
    }
  }

  async download(fileId: string): Promise<Blob> {
    return (await this.request(`${API}/files/${fileId}?alt=media`)).blob();
  }

  async create(content: Blob): Promise<SyncFileRef> {
    const body = multipart({ name: SYNC_FILE_NAME, parents: ['appDataFolder'], mimeType: SYNC_FILE_TYPE }, content);
    return this.json<SyncFileRef>(`${UPLOAD}/files?uploadType=multipart&fields=id,version`, { method: 'POST', ...body });
  }

  /** Replaces the file's bytes and its type (a file from before compression was JSON). */
  async update(fileId: string, content: Blob): Promise<SyncFileRef> {
    const body = multipart({ mimeType: SYNC_FILE_TYPE }, content);
    return this.json<SyncFileRef>(`${UPLOAD}/files/${fileId}?uploadType=multipart&fields=id,version`, { method: 'PATCH', ...body });
  }

  // ---------- screenshots, in a visible folder in My Drive ----------

  /** The screenshots folder's id: `knownId` if it still exists, else found by name, else created. */
  async screenshotsFolder(knownId: string | null): Promise<string> {
    const existing = await this.findScreenshotsFolders(knownId);
    if (existing[0]) return existing[0];
    const created = await this.json<{ id: string }>(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: SCREENSHOTS_FOLDER_NAME, mimeType: FOLDER_MIME }),
    });
    return created.id;
  }

  /** Ids of the (not trashed) screenshots folders: `knownId` first if it still exists, then any found by name. */
  async findScreenshotsFolders(knownId: string | null): Promise<string[]> {
    const ids: string[] = [];
    if (knownId) {
      try {
        const f = await this.json<{ id: string; trashed: boolean }>(`${API}/files/${knownId}?fields=id,trashed`);
        if (!f.trashed) ids.push(f.id);
      } catch (e) {
        if ((e as { status?: number }).status !== 404) throw e;
      }
    }
    // With the drive.file permission, this only finds folders this app created.
    const q = encodeURIComponent(`name = '${SCREENSHOTS_FOLDER_NAME}' and mimeType = '${FOLDER_MIME}' and trashed = false`);
    const found = await this.json<{ files: { id: string }[] }>(`${API}/files?q=${q}&fields=files(id)&orderBy=createdTime`);
    for (const f of found.files) if (!ids.includes(f.id)) ids.push(f.id);
    return ids;
  }

  /** Move a file or folder (with its contents) to the Drive trash; it can be restored from there for 30 days. */
  async trash(fileId: string): Promise<void> {
    await this.request(`${API}/files/${fileId}?fields=id`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
  }

  /** Upload an image into a folder. The file stays private to its owner. */
  async uploadImage(folderId: string, image: Blob, name: string): Promise<{ id: string; webViewLink: string }> {
    const body = multipart({ name, parents: [folderId], mimeType: image.type || 'image/png' }, image);
    return this.json(`${UPLOAD}/files?uploadType=multipart&fields=id,webViewLink`, { method: 'POST', ...body });
  }

  /** Download a file's bytes (for previews of private images). */
  async downloadBlob(fileId: string): Promise<Blob> {
    return (await this.request(`${API}/files/${fileId}?alt=media`)).blob();
  }
}

/** A "multipart/related" upload body: JSON metadata, then the file. */
function multipart(metadata: object, file: Blob): { headers: Record<string, string>; body: Blob } {
  const boundary = `tj-${crypto.randomUUID()}`;
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
    `--${boundary}\r\nContent-Type: ${file.type || 'application/octet-stream'}\r\n\r\n`,
    file,
    `\r\n--${boundary}--`,
  ]);
  return { headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body };
}
