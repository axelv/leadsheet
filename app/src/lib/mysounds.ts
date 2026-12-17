// "My sounds": the instruments `pnpm import-mainstage` builds from MainStage's
// samples, uploaded by `pnpm upload-mainstage` to a public Cloud Storage bucket
// (VITE_SAMPLES_BUCKET). Leadsheet has a single user for now; if that changes,
// make the bucket private again (Apple's license allows playing the samples,
// not redistributing them).
//
// They are on by default whenever a bucket is configured: ?mysounds=off
// switches them off in this browser (and drops the cached files), ?mysounds=on
// back on. Files are read through the Cloud Storage JSON API (it allows CORS
// from any origin, no bucket CORS setup needed) and kept in this browser's
// Cache Storage.

export const BUCKET: string = import.meta.env.VITE_SAMPLES_BUCKET ?? '';
const OFF = 'leadsheet.mysounds.off';
const CACHE = 'leadsheet-mysounds-v1';

/** Whether this browser uses "my sounds": yes unless switched off with ?mysounds=off. */
export function mySoundsWanted(): boolean {
  if (!BUCKET || typeof window === 'undefined') return false;
  const asked = new URLSearchParams(location.search).get('mysounds');
  if (asked === 'on') localStorage.removeItem(OFF);
  if (asked === 'off') {
    localStorage.setItem(OFF, '1');
    void caches.delete(CACHE);
  }
  return localStorage.getItem(OFF) !== '1';
}

const objectUrl = (path: string) => `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(BUCKET)}/o/${encodeURIComponent(path)}?alt=media`;

/** A file from the bucket (`piano/dsp-meta.json`): from the cache, else fetched, then cached. */
export async function fetchSound(path: string): Promise<Response> {
  const cache = await caches.open(CACHE);
  const url = objectUrl(path);
  const hit = await cache.match(url);
  if (hit) return hit;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  await cache.put(url, res.clone());
  return res;
}
