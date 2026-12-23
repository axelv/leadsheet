// Songs from Google Drive: the "Open with" launch URL, sign-in with Google
// Identity Services (token model, browser only), and fetching a file as song
// markdown. A Google Doc goes through the Docs API and docToSongs(); a .md
// file is read as is.
//
// The OAuth web client ID comes from VITE_GOOGLE_CLIENT_ID (see app/README.md).
// Scopes: drive.file (only the files the user opens with the app) and
// drive.install (the app shows up in Drive's "Open with").
//
// The Google Picker grants drive.file access to the files a user picks, so a
// shared ?doc= link works for a file never opened through "Open with". It
// needs the Cloud project number (VITE_GOOGLE_APP_ID) and a browser API key
// restricted to the Picker API (VITE_GOOGLE_API_KEY).

import { docToSongs, type GoogleDoc } from './docToMarkdown';

export const CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
const SCOPES = ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive.install'];
const GIS_SRC = 'https://accounts.google.com/gsi/client';
const GAPI_SRC = 'https://apis.google.com/js/api.js';
export const APP_ID: string = import.meta.env.VITE_GOOGLE_APP_ID ?? '';
const API_KEY: string = import.meta.env.VITE_GOOGLE_API_KEY ?? '';
/** Whether this build can show the Google Picker. */
export const canPick = !!(CLIENT_ID && APP_ID && API_KEY);
const DOC_MIME = 'application/vnd.google-apps.document';
const MD_MIMES = ['text/markdown', 'text/x-markdown'];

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
      picker?: PickerNamespace;
    };
    gapi?: { load(name: string, callback: { callback: () => void; onerror: () => void }): void };
  }
}

// the parts of google.picker that Leadsheet uses
type DocsView = {
  setFileIds(ids: string): DocsView;
  setMimeTypes(types: string): DocsView;
  setMode(mode: string): DocsView;
  setIncludeFolders(on: boolean): DocsView;
};
type PickerBuilder = {
  setAppId(id: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  addView(view: DocsView): PickerBuilder;
  enableFeature(feature: string): PickerBuilder;
  setTitle(title: string): PickerBuilder;
  setCallback(cb: (data: Record<string, unknown>) => void): PickerBuilder;
  build(): { setVisible(on: boolean): void };
};
type PickerNamespace = {
  DocsView: new (viewId?: string) => DocsView;
  PickerBuilder: new () => PickerBuilder;
  ViewId: { DOCS: string };
  DocsViewMode: { LIST: string };
  Feature: { MULTISELECT_ENABLED: string };
  Action: { PICKED: string; CANCEL: string };
  Response: { ACTION: string; DOCUMENTS: string };
  Document: { ID: string; NAME: string; MIME_TYPE: string };
};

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

// ------------------------------------------------------------------- picker

let gapiLoad: Promise<PickerNamespace> | undefined;

/** Load the Picker (api.js, then gapi.load('picker')). */
function loadPicker(): Promise<PickerNamespace> {
  gapiLoad ??= new Promise<PickerNamespace>((resolve, reject) => {
    const fail = () => {
      gapiLoad = undefined;
      reject(new DriveError('Couldn’t load the Google file picker. Check the connection and try again.'));
    };
    const ready = () => window.gapi!.load('picker', { callback: () => resolve(window.google!.picker!), onerror: fail });
    if (window.gapi) return ready();
    const script = document.createElement('script');
    script.src = GAPI_SRC;
    script.async = true;
    script.onload = ready;
    script.onerror = fail;
    document.head.append(script);
  });
  return gapiLoad;
}

/**
 * Let the user pick Drive files in the Google Picker, which grants Leadsheet
 * (drive.file) access to them. `fileId`: show only that file, the one a link
 * asked for. Resolves with the picked files, or [] when the user cancels.
 * Signs in first if needed (`hint`: the Google account to suggest), so call it from a click.
 */
export async function pickDriveFiles(fileId?: string, hint?: string): Promise<DriveFile[]> {
  if (!canPick) throw new DriveError('This copy of Leadsheet has no Google Picker set up (VITE_GOOGLE_APP_ID, VITE_GOOGLE_API_KEY).');
  // start loading the Picker while the sign-in popup is open
  const loading = loadPicker();
  await signIn(hint);
  const picker = await loading;
  const view = new picker.DocsView(picker.ViewId.DOCS).setMode(picker.DocsViewMode.LIST);
  if (fileId) view.setFileIds(fileId);
  else view.setMimeTypes([DOC_MIME, ...MD_MIMES].join(',')).setIncludeFolders(true);
  return new Promise<DriveFile[]>((resolve) => {
    new picker.PickerBuilder()
      .setAppId(APP_ID)
      .setDeveloperKey(API_KEY)
      .setOAuthToken(token!.value)
      .addView(view)
      .enableFeature(picker.Feature.MULTISELECT_ENABLED)
      .setTitle(fileId ? 'Give Leadsheet access to this song' : 'Open songs from Google Drive')
      .setCallback((data) => {
        const action = data[picker.Response.ACTION];
        if (action === picker.Action.CANCEL) resolve([]);
        if (action !== picker.Action.PICKED) return;
        const docs = (data[picker.Response.DOCUMENTS] ?? []) as Record<string, string>[];
        resolve(docs.map((d) => ({ id: d[picker.Document.ID], name: d[picker.Document.NAME], mimeType: d[picker.Document.MIME_TYPE] })));
      })
      .build()
      .setVisible(true);
  });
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
  /** Drive won't show the file to Leadsheet: the Picker can grant access. */
  get needsAccess() {
    return this.status === 403 || this.status === 404;
  }
}

async function api(url: string, init: { method?: string; body?: string; type?: string } = {}): Promise<Response> {
  if (!hasToken()) throw new DriveError('Sign in to Google to use this song.', 401);
  const res = await fetch(url, {
    method: init.method,
    body: init.body,
    headers: { Authorization: `Bearer ${token!.value}`, ...(init.type ? { 'Content-Type': init.type } : {}) },
  });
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
  /** Set for a .md file this account may change: its type in Drive, to save it back under. */
  writeAs?: string;
  /** Set when the Doc was read through Drive's export instead of the Docs API. */
  note?: string;
};

const drive = (id: string, query = '') =>
  `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?supportsAllDrives=true${query}`;

/** The text of a .md file in Drive. */
export const readDriveText = async (fileId: string) => (await api(drive(fileId, '&alt=media'))).text();

/** Replace the text of a .md file in Drive (never a Doc: that would flatten it). Drive keeps the old version. */
export async function writeDriveText(fileId: string, text: string, type: string) {
  await api(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&supportsAllDrives=true`, {
    method: 'PATCH',
    body: text,
    type,
  });
}

/** Read one Drive file as songs: a Doc gives one song per tab, a .md file one song. */
export async function fetchDriveSongs(fileId: string): Promise<{ file: DriveFile; songs: DriveSong[] }> {
  let file: DriveFile & { capabilities?: { canEdit?: boolean } };
  try {
    file = (await (await api(drive(fileId, '&fields=id,name,mimeType,capabilities/canEdit'))).json()) as typeof file;
  } catch (e) {
    throw explain(e);
  }

  if (file.mimeType !== DOC_MIME) {
    const text = await readDriveText(fileId);
    const title = file.name.replace(/\.(md|markdown)$/i, '');
    return {
      file,
      songs: [
        {
          fileId,
          title,
          markdown: text,
          editUrl: `https://drive.google.com/file/d/${fileId}/view`,
          isDoc: false,
          writeAs: file.capabilities?.canEdit ? file.mimeType || MD_MIMES[0] : undefined,
        },
      ],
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
      canPick
        ? 'Leadsheet can’t see this file yet. Click “Give Leadsheet access” and pick it in the Google window. If it isn’t there, ask its owner to share it with you.'
        : 'Leadsheet can’t see this file yet. Open it once from Google Drive (right-click → Open with → Leadsheet), or ask its owner to share it with you.',
      e.status,
    );
  }
  return e;
}
