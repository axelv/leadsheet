// Open local markdown files: from the OS ("Open with" on an installed PWA,
// via the File Handling API), from a file picker, or by drag and drop.
// Where the browser offers one (Chrome, Edge), each file comes with a handle,
// so the app can remember the file, read it again later and save edits to it.

export type LocalFile = { name: string; text: string; handle?: FileSystemFileHandle };

const ACCEPT = { 'text/markdown': ['.md', '.markdown'] };
const IS_SONG = /\.(md|markdown)$/i;

type PermissionMode = { mode: 'read' | 'readwrite' };
declare global {
  interface FileSystemHandle {
    queryPermission?(options?: PermissionMode): Promise<PermissionState>;
    requestPermission?(options?: PermissionMode): Promise<PermissionState>;
  }
  interface DataTransferItem {
    getAsFileSystemHandle?(): Promise<FileSystemHandle | null>;
  }
  interface Window {
    launchQueue?: { setConsumer(consumer: (params: { files: readonly FileSystemFileHandle[] }) => void): void };
    showOpenFilePicker?: (options?: unknown) => Promise<FileSystemFileHandle[]>;
    showSaveFilePicker?: (options?: unknown) => Promise<FileSystemFileHandle>;
  }
}

export async function readHandle(handle: FileSystemFileHandle): Promise<LocalFile> {
  const file = await handle.getFile();
  return { name: file.name, text: await file.text(), handle };
}

const readFile = async (file: File): Promise<LocalFile> => ({ name: file.name, text: await file.text() });

/** Files the OS hands over when the installed app is used to open them. */
export function onLaunchFiles(handle: (files: LocalFile[]) => void) {
  window.launchQueue?.setConsumer(async (params) => {
    if (!params.files.length) return;
    handle(await Promise.all(params.files.map(readHandle)));
  });
}

/** Ask the user for files: the File System Access picker where supported, else an <input type=file>. */
export async function pickFiles(): Promise<LocalFile[]> {
  if (window.showOpenFilePicker) {
    try {
      const handles = await window.showOpenFilePicker({
        multiple: true,
        types: [{ description: 'Markdown songs', accept: ACCEPT }],
      });
      return Promise.all(handles.map(readHandle));
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return [];
      throw e;
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.md,.markdown,text/markdown';
    input.onchange = async () => resolve(Promise.all([...(input.files ?? [])].map(readFile)));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

/**
 * Markdown files from a drop event, with handles where the browser gives them.
 * The items are only readable while the event runs, so ask for every handle
 * before the first await.
 */
export async function droppedFiles(e: DragEvent): Promise<LocalFile[]> {
  const items = [...(e.dataTransfer?.items ?? [])].filter((i) => i.kind === 'file');
  const files = items.map((i) => i.getAsFile());
  const handles = items.map((i) => i.getAsFileSystemHandle?.() ?? Promise.resolve(null));
  const out: LocalFile[] = [];
  for (let i = 0; i < items.length; i++) {
    const handle = await handles[i].catch(() => null);
    if (handle?.kind === 'file' && IS_SONG.test(handle.name)) out.push(await readHandle(handle as FileSystemFileHandle));
    else if (files[i] && IS_SONG.test(files[i]!.name)) out.push(await readFile(files[i]!));
  }
  return out;
}

/** Ask to change the file; only works from a click or key press. */
export async function requestWrite(handle: FileSystemFileHandle): Promise<boolean> {
  return ((await handle.requestPermission?.({ mode: 'readwrite' })) ?? 'granted') === 'granted';
}

export async function writeHandle(handle: FileSystemFileHandle, text: string) {
  // the file is only replaced on close, so a failed write leaves it as it was
  const out = await handle.createWritable();
  try {
    await out.write(text);
  } catch (e) {
    await out.abort().catch(() => {});
    throw e;
  }
  await out.close();
}

export const canSaveAs = () => !!window.showSaveFilePicker;

/**
 * Save a song that has no file to write to: in a new file the user picks, or as
 * a download where the browser can't do that. null when the user cancels.
 */
export async function saveAs(name: string, text: string): Promise<LocalFile | null> {
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: 'Markdown songs', accept: ACCEPT }],
      });
      await writeHandle(handle, text);
      return { name: handle.name, text, handle };
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return null;
      throw e;
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { name, text };
}

export function registerServiceWorker() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  }
}
