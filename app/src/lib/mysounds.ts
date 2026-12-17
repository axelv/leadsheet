// "My sounds": the instruments `pnpm import-mainstage` builds from MainStage's
// samples, uploaded by `pnpm upload-mainstage` to a private Cloud Storage
// bucket (VITE_SAMPLES_BUCKET) that only its owner can read. Apple's license
// lets you play those samples, not redistribute them: the bucket is never
// public, and only someone who opens Leadsheet with ?mysounds=on and signs in
// with a Google account allowed on the bucket ever fetches from it.
//
// Files are read through the Cloud Storage JSON API with the user's token
// (it allows CORS from any origin, no bucket CORS setup needed) and kept in
// this browser's Cache Storage: later visits play them without signing in.

import { CLIENT_ID, loadGis } from './drive';

export const BUCKET: string = import.meta.env.VITE_SAMPLES_BUCKET ?? '';
const SCOPE = 'https://www.googleapis.com/auth/devstorage.read_only';
const WANTED = 'leadsheet.mysounds';
const CACHE = 'leadsheet-mysounds-v1';

/**
 * Whether this browser uses "my sounds": switched on by opening Leadsheet
 * with ?mysounds=on, off (and the cached files dropped) with ?mysounds=off.
 */
export function mySoundsWanted(): boolean {
  if (!BUCKET || typeof window === 'undefined') return false;
  const asked = new URLSearchParams(location.search).get('mysounds');
  if (asked === 'on') localStorage.setItem(WANTED, '1');
  if (asked === 'off') {
    localStorage.removeItem(WANTED);
    void caches.delete(CACHE);
  }
  return localStorage.getItem(WANTED) === '1';
}

// kept in memory only, like the Drive token: the files are cached, so a later visit rarely needs it
let token: { value: string; expires: number } | null = null;
export const hasSoundsToken = () => !!token && token.expires > Date.now() + 60_000;

/** Ask Google for read access to Cloud Storage. Opens a popup: call it from a click. */
export async function signInForSounds(): Promise<void> {
  if (hasSoundsToken()) return;
  if (!CLIENT_ID) throw new Error('This copy of Leadsheet has no Google client ID (VITE_GOOGLE_CLIENT_ID).');
  await loadGis();
  const oauth2 = window.google!.accounts.oauth2;
  const response = await new Promise<{ access_token?: string; expires_in?: number | string; error?: string }>((resolve, reject) => {
    oauth2
      .initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPE,
        include_granted_scopes: true,
        callback: resolve,
        error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'Sign-in was closed before it finished.' : 'Google sign-in didn’t work.')),
      })
      .requestAccessToken({ prompt: '' });
  });
  if (response.error || !response.access_token || !oauth2.hasGrantedAllScopes(response, SCOPE)) {
    throw new Error('Leadsheet needs to read your sounds bucket. Sign in again and allow it.');
  }
  token = { value: response.access_token, expires: Date.now() + Number(response.expires_in ?? 3600) * 1000 };
}

const objectUrl = (path: string) => `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(BUCKET)}/o/${encodeURIComponent(path)}?alt=media`;

/** Whether a file is in this browser's cache, so it loads without signing in. */
export async function isCached(path: string): Promise<boolean> {
  return !!(await (await caches.open(CACHE)).match(objectUrl(path)));
}

/** A file from the bucket (`piano/dsp-meta.json`): from the cache, else with the token, then cached. */
export async function fetchSound(path: string): Promise<Response> {
  const cache = await caches.open(CACHE);
  const url = objectUrl(path);
  const hit = await cache.match(url);
  if (hit) return hit;
  if (!hasSoundsToken()) throw new Error('Sign in to load your sounds.');
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token!.value}` } });
  if (res.status === 401 || res.status === 403) throw new Error('This Google account can’t read the sounds bucket.');
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  await cache.put(url, res.clone());
  return res;
}
