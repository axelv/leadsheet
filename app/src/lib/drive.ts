// Songs from Google Drive: the "Open with" launch URL, sign-in with Google
// Identity Services (token model, browser only), and fetching a file as song
// markdown. A Google Doc goes through the Docs API and docToSongs(); a .md
// file is read as is.
//
// The OAuth web client ID comes from VITE_GOOGLE_CLIENT_ID (see app/README.md).
// Scopes: drive.file (only the files the user opens with the app) and
// drive.install (the app shows up in Drive's "Open with").

import { docToSongs, type GoogleDoc } from './docToMarkdown';

export const CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
const SCOPES = ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive.install'];
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const DOC_MIME = 'application/vnd.google-apps.document';

// ------------------------------------------------------------------ sign-in

type TokenResponse = { access_token?: string; expires_in?: number | string; error?: string; error_description?: string };
type TokenClient = { requestAccessToken(overrides?: { prompt?: string; login_hint?: string }): void };
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string;
            scope: string;
            login_hint?: string;
            include_granted_scopes?: boolean;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
          }): TokenClient;
          hasGrantedAllScopes(r: TokenResponse, ...scopes: string[]): boolean;
        };
      };
    };
  }
}

let gis: Promise<void> | undefined;

/** Load the Google Identity Services script; call early, so a click can open the popup at once. */
export function loadGis(): Promise<void> {
  gis ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gis = undefined;
      reject(new DriveError('Couldn’t load Google sign-in. Check the connection and try again.'));
    };
    document.head.append(script);
  });
  return gis;
}

// kept in memory only: a reload asks again (a click, usually no prompt)
let token: { value: string; expires: number } | null = null;

export const hasToken = () => !!token && token.expires > Date.now() + 60_000;
const dropToken = () => {
  token = null;
};

/**
 * An access token, from memory or from Google. Asking Google opens a popup,
 * so call this from a click. `hint` is the Google account to suggest (Drive's userId).
 */
export async function signIn(hint?: string): Promise<void> {
  if (hasToken()) return;
  if (!CLIENT_ID) throw new DriveError('This copy of Leadsheet has no Google client ID (VITE_GOOGLE_CLIENT_ID), so it can’t open Drive files.');
  await loadGis();
  const oauth2 = window.google!.accounts.oauth2;
  const response = await new Promise<TokenResponse>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES.join(' '),
      login_hint: hint,
      include_granted_scopes: true,
      callback: resolve,
      error_callback: (e) =>
        reject(new DriveError(e.type === 'popup_closed' ? 'Sign-in was closed before it finished.' : 'Google sign-in didn’t work. Try again.')),
    });
    // an empty prompt skips the consent screen when it was given before
    client.requestAccessToken({ prompt: '' });
  });
  if (response.error || !response.access_token) throw new DriveError(response.error_description || 'Google sign-in was refused.');
  if (!oauth2.hasGrantedAllScopes(response, SCOPES[0])) {
    throw new DriveError('Leadsheet needs access to the files you open with it. Sign in again and allow it.');
  }
  token = { value: response.access_token, expires: Date.now() + Number(response.expires_in ?? 3600) * 1000 };
}

// ----------------------------------------------------------------- fetching

export class DriveError extends Error {
  /** HTTP status, when the error came from a Google API. */
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
  /** The token expired or was revoked: signing in again fixes it. */
  get needsSignIn() {
    return this.status === 401;
  }
}

async function api(url: string): Promise<Response> {
  if (!hasToken()) throw new DriveError('Sign in to Google to open this song.', 401);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token!.value}` } });
  if (res.ok) return res;
  if (res.status === 401) dropToken();
  let reason = '';
  try {
    reason = ((await res.json()) as { error?: { message?: string } }).error?.message ?? '';
  } catch {
    // no JSON body
  }
  throw new DriveError(reason || `Google answered ${res.status}.`, res.status);
}

export type DriveFile = { id: string; name: string; mimeType: string };

/** One song from Drive: a .md file, a Doc, or one tab of a Doc. */
export type DriveSong = {
  fileId: string;
  tabId?: string;
  title: string;
  markdown: string;
  /** Where to edit it: the Doc (at the tab) or the file in Drive. */
  editUrl: string;
  isDoc: boolean;
  /** Set when the Doc was read through Drive's export instead of the Docs API. */
  note?: string;
};

const drive = (id: string, query = '') =>
  `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?supportsAllDrives=true${query}`;

/** Read one Drive file as songs: a Doc gives one song per tab, a .md file one song. */
export async function fetchDriveSongs(fileId: string): Promise<{ file: DriveFile; songs: DriveSong[] }> {
  let file: DriveFile;
  try {
    file = (await (await api(drive(fileId, '&fields=id,name,mimeType'))).json()) as DriveFile;
  } catch (e) {
    throw explain(e);
  }

  if (file.mimeType !== DOC_MIME) {
    const text = await (await api(drive(fileId, '&alt=media'))).text();
    const title = file.name.replace(/\.(md|markdown)$/i, '');
    return {
      file,
      songs: [{ fileId, title, markdown: text, editUrl: `https://drive.google.com/file/d/${fileId}/view`, isDoc: false }],
    };
  }

  const docUrl = (tabId?: string) => `https://docs.google.com/document/d/${fileId}/edit${tabId ? `?tab=${tabId}` : ''}`;
  try {
    const doc = (await (
      await api(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(fileId)}?includeTabsContent=true`)
    ).json()) as GoogleDoc;
    return {
      file,
      songs: docToSongs(doc).map((s) => ({ fileId, tabId: s.tabId, title: s.title, markdown: s.markdown, editUrl: docUrl(s.tabId), isDoc: true })),
    };
  } catch (e) {
    // The Docs API should accept a drive.file token; if it doesn't, Drive's
    // own Markdown export still gives the text (first tab only, and chord
    // blocks may lose their alignment).
    if (!(e instanceof DriveError) || (e.status !== 403 && e.status !== 404)) throw e;
    console.warn('Docs API refused the document; falling back to Drive export', e);
    const markdown = await (await api(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=text/markdown`)).text();
    return {
      file,
      songs: [
        {
          fileId,
          title: file.name,
          markdown,
          editUrl: docUrl(),
          isDoc: true,
          note: 'Read through Drive’s export: only the first tab, and chord columns may be off.',
        },
      ],
    };
  }
}

// With drive.file, Leadsheet may only read files opened with it from Drive.
// A direct link to a Doc never opened that way gets a 404 (or 403).
function explain(e: unknown): unknown {
  if (e instanceof DriveError && (e.status === 403 || e.status === 404)) {
    return new DriveError(
      'Leadsheet can’t see this file yet. Open it once from Google Drive (right-click → Open with → Leadsheet), or ask its owner to share it with you.',
      e.status,
    );
  }
  return e;
}
