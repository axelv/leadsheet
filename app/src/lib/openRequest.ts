// The page's launch URL: which Drive files to open.
// Drive's "Open with" calls the app's Open URL with a `state` parameter:
// https://developers.google.com/workspace/drive/api/guides/integrate-open

export type OpenRequest = { fileIds: string[]; userId?: string };

/**
 * The files to open from the page's query string: Drive's "Open with" sends
 * `state={"ids":[…]}` for .md files and `state={"exportIds":[…]}` for Google
 * Docs, with `action: "open"` and `userId`. A direct link uses `?doc=<id>`.
 */
export function parseOpenRequest(search: string): OpenRequest | null {
  const params = new URLSearchParams(search);
  const state = params.get('state');
  if (state) {
    try {
      const s = JSON.parse(state) as { ids?: unknown; exportIds?: unknown; action?: unknown; userId?: unknown };
      if (s.action !== undefined && s.action !== 'open') return null;
      const ids = [...asIds(s.exportIds), ...asIds(s.ids)];
      if (ids.length) return { fileIds: [...new Set(ids)], userId: typeof s.userId === 'string' ? s.userId : undefined };
    } catch {
      // not Drive's state: ignore it
    }
  }
  const docs = params.getAll('doc').flatMap((d) => d.split(',')).filter(isFileId);
  return docs.length ? { fileIds: [...new Set(docs)] } : null;
}

const isFileId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{10,}$/.test(v);
const asIds = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isFileId) : []);

/** The address to keep in the bar after a launch: shareable, bookmarkable, no Drive state. */
export function directLink(fileIds: string[]): string {
  return `${location.pathname}?${fileIds.map((id) => `doc=${encodeURIComponent(id)}`).join('&')}`;
}
