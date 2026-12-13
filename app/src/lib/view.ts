// Which parts of the song are shown, remembered between visits.

export type ViewKey = 'lyricchords' | 'tabs' | 'guitar' | 'piano';
export type View = Record<ViewKey, boolean>;

// Same key and format as the original viewer: a list of the hidden parts.
const KEY = 'leadsheet-view';
const ALL: ViewKey[] = ['lyricchords', 'tabs', 'guitar', 'piano'];

export function loadView(): View {
  let hidden: string[] = [];
  try {
    hidden = JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    // a broken value just means everything shows
  }
  return Object.fromEntries(ALL.map((k) => [k, !hidden.includes(k)])) as View;
}

export function saveView(view: View) {
  localStorage.setItem(KEY, JSON.stringify(ALL.filter((k) => !view[k])));
}
