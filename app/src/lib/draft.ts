// A song being edited in the app, kept apart from the file until it is saved.

export type Draft = {
  /** The song in the list this draft belongs to. */
  id: string;
  /** The file as last read or saved: what a save expects to find, and what it replaces. */
  base: string;
  /** What the editor holds, always with \n line ends. */
  text: string;
  saving?: boolean;
  error?: string;
  /** The file's text when it turned out to have changed since `base`. */
  conflict?: string;
};

/** Text as a <textarea> holds it: \n line ends only. */
export const toEditor = (text: string) => text.replace(/\r\n?/g, '\n');

/** Editor text as it goes to the file, with the line ends the file already used. */
export const toFile = (text: string, base: string) => (base.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text);

export const isDirty = (d: Draft) => d.text !== toEditor(d.base);

/** A file name for a song saved for the first time, from its title. */
export function suggestName(text: string): string {
  const title = /^#\s+(.+)$/m.exec(text)?.[1] ?? '';
  const slug = title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'song'}.md`;
}
