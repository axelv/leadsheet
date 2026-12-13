// The songs a user has opened, remembered between visits. Only the file
// handles are stored, never the text: every visit reads the files again, so
// the file on disk stays the one and only copy. Browsers without file handles
// (Safari, Firefox, phones) can't remember files.

import type { LocalFile } from './localFiles';

const DB = 'leadsheet';
const STORE = 'files';
const LAST = 'leadsheet-current';

export type Remembered = { id: string; handle: FileSystemFileHandle };

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, op: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const conn = await db();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = op(conn.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    conn.close();
  }
}

/** Every remembered file, in the order they were first opened. */
export const loadRemembered = () => run<Remembered[]>('readonly', (s) => s.getAll());

/** Remember the files that came with a handle. */
export async function remember(files: LocalFile[]) {
  for (const f of files) if (f.handle) await run('readwrite', (s) => s.put({ id: f.name, handle: f.handle }));
}

export const forget = (id: string) => run('readwrite', (s) => s.delete(id));

/** Whether the app may read the file now, may ask for it, or can't. */
export async function permission(handle: FileSystemFileHandle): Promise<PermissionState> {
  return (await handle.queryPermission?.({ mode: 'read' })) ?? 'granted';
}

/** Ask to read the file again; only works from a click or key press. */
export async function requestRead(handle: FileSystemFileHandle): Promise<boolean> {
  return ((await handle.requestPermission?.({ mode: 'read' })) ?? 'granted') === 'granted';
}

export const lastSong = () => localStorage.getItem(LAST);
export const setLastSong = (id: string) => localStorage.setItem(LAST, id);
