/**
 * Google sign-in, using Google Identity Services (GIS) "token model": a popup asks for
 * permission and returns an access token valid for about an hour. There is no backend,
 * so there's no long-lived refresh token; when the token runs out the app asks GIS for
 * a new one, which normally happens without a prompt once permission was given.
 *
 * Permissions (scopes):
 * - drive.appdata: the app's hidden folder in your Drive (holds the journal sync file).
 * - drive.file: only files this app creates (the screenshots folder and its images).
 * The app cannot see any other file in your Drive.
 */

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.appdata', 'https://www.googleapis.com/auth/drive.file'].join(' ');

const TOKEN_KEY = 'tj.google.token';
const CLIENT_ID_KEY = 'tj.google.clientId';
/** Treat tokens as expired this long before they really are. */
const EXPIRY_MARGIN_MS = 2 * 60_000;

// ---------- OAuth client ID (from Google Cloud; see README) ----------

/** The client ID built into the app from .env (VITE_GOOGLE_CLIENT_ID), if any. */
export const BUILT_IN_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';

/** The built-in client ID; otherwise one typed in Settings (only offered when none is built in). */
export function getClientId(): string {
  return BUILT_IN_CLIENT_ID || localStorage.getItem(CLIENT_ID_KEY) || '';
}

export function setClientId(id: string): void {
  if (id.trim()) localStorage.setItem(CLIENT_ID_KEY, id.trim());
  else localStorage.removeItem(CLIENT_ID_KEY);
}

// ---------- Token storage (localStorage, so a reload doesn't need a new sign-in) ----------

interface StoredToken {
  accessToken: string;
  expiresAt: number; // ms since epoch
}

/** A token that is still valid, or null. */
export function getValidToken(): string | null {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as StoredToken | null;
    return t && t.expiresAt - EXPIRY_MARGIN_MS > Date.now() ? t.accessToken : null;
  } catch {
    return null;
  }
}

export function hasStoredToken(): boolean {
  return localStorage.getItem(TOKEN_KEY) !== null;
}

export function forgetToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

// ---------- Google Identity Services ----------

// The small part of the GIS library this app uses.
interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}
interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}
interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (r: TokenResponse) => void;
    error_callback?: (e: { type: string; message?: string }) => void;
  }): TokenClient;
  hasGrantedAllScopes(r: TokenResponse, ...scopes: string[]): boolean;
  revoke(token: string, done?: () => void): void;
}
declare global {
  interface Window {
    google?: { accounts: { oauth2: GoogleOAuth2 } };
  }
}

let gisLoading: Promise<GoogleOAuth2> | null = null;

/** Load Google's sign-in script once. Call early, so a later click can open the popup immediately. */
export function loadGoogleIdentity(): Promise<GoogleOAuth2> {
  gisLoading ??= new Promise<GoogleOAuth2>((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve(window.google.accounts.oauth2);
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google.accounts.oauth2) : reject(new Error('Google sign-in failed to load.')));
    script.onerror = () => {
      gisLoading = null;
      reject(new Error('Could not load Google sign-in. Are you online?'));
    };
    document.head.appendChild(script);
  });
  return gisLoading;
}

/**
 * Get a new access token. `firstTime` shows Google's account chooser and permission
 * screen; otherwise Google reuses the earlier permission (a popup may flash briefly).
 * Must be called from a click, or the browser may block the popup.
 */
export async function requestToken(firstTime: boolean): Promise<string> {
  const clientId = getClientId();
  if (!clientId) throw new Error('Enter your Google OAuth client ID first (see README).');
  const oauth2 = await loadGoogleIdentity();
  return new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPES,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error_description || r.error || 'Google sign-in failed.'));
        if (!oauth2.hasGrantedAllScopes(r, ...DRIVE_SCOPES.split(' '))) {
          return reject(new Error('Google Drive access was not granted. Sign in again and tick both Drive permissions.'));
        }
        const stored: StoredToken = { accessToken: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 };
        localStorage.setItem(TOKEN_KEY, JSON.stringify(stored));
        resolve(r.access_token);
      },
      error_callback: (e) =>
        reject(new Error(e.type === 'popup_closed' ? 'The Google sign-in window was closed.' : e.type === 'popup_failed_to_open' ? 'The browser blocked the Google sign-in popup. Allow popups for this site and try again.' : e.message || 'Google sign-in failed.')),
    });
    client.requestAccessToken({ prompt: firstTime ? 'consent' : '' });
  });
}

/** Sign out: tell Google to revoke the app's access and forget the token. */
export async function revokeToken(): Promise<void> {
  const token = getValidToken();
  forgetToken();
  if (!token) return;
  try {
    const oauth2 = await loadGoogleIdentity();
    await new Promise<void>((resolve) => oauth2.revoke(token, resolve));
  } catch {
    // Offline etc.: the token expires by itself within the hour.
  }
}
