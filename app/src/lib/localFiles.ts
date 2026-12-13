// Open local markdown files: from the OS ("Open with" on an installed PWA,
// via the File Handling API), from a file picker, or by drag and drop.

export type LocalFile = { name: string; text: string };

const ACCEPT = { 'text/markdown': ['.md', '.markdown'] };

type FileHandle = { getFile(): Promise<File> };
type LaunchParams = { files: readonly FileHandle[] };
declare global {
  interface Window {
    launchQueue?: { setConsumer(consumer: (params: LaunchParams) => void): void };
    showOpenFilePicker?: (options?: unknown) => Promise<FileHandle[]>;
  }
}

async function read(file: File): Promise<LocalFile> {
  return { name: file.name, text: await file.text() };
}

/** Files the OS hands over when the installed app is used to open them. */
export function onLaunchFiles(handle: (files: LocalFile[]) => void) {
  window.launchQueue?.setConsumer(async (params) => {
    if (!params.files.length) return;
    handle(await Promise.all(params.files.map(async (h) => read(await h.getFile()))));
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
      return Promise.all(handles.map(async (h) => read(await h.getFile())));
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
    input.onchange = async () => resolve(Promise.all([...(input.files ?? [])].map(read)));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

/** Markdown files from a drop event. */
export function droppedFiles(e: DragEvent): Promise<LocalFile[]> {
  const files = [...(e.dataTransfer?.files ?? [])].filter((f) => /\.(md|markdown)$/i.test(f.name));
  return Promise.all(files.map(read));
}

export function registerServiceWorker() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  }
}
