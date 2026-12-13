// Open local markdown files: from the OS ("Open with" on an installed PWA,
// via the File Handling API), from a file picker, or by drag and drop.
// Where the browser offers one (Chrome, Edge), each file comes with a handle,
// so the app can remember the file and read it again later.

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

export function registerServiceWorker() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  }
}
