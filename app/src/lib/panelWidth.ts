// How wide the chord panel is, remembered between visits, in pixels so it
// keeps its width when the window changes size.

import type { ResizableSize } from '@ui-sdk/solid/resizable';

const KEY = 'leadsheet-panel-width';

/** The panel's width before anyone resizes it, and what a double-click goes back to. */
export const DEFAULT_PANEL_WIDTH: ResizableSize = '20rem';
export const MIN_PANEL_WIDTH: ResizableSize = '220px';
export const MAX_PANEL_WIDTH: ResizableSize = '60%';

/** The saved width as a size the resizable panel takes, or the default. */
export function loadPanelWidth(): ResizableSize {
  const px = Number(localStorage.getItem(KEY));
  return px > 0 ? `${Math.round(px)}px` : DEFAULT_PANEL_WIDTH;
}

export function savePanelWidth(px: number) {
  if (px > 0) localStorage.setItem(KEY, String(Math.round(px)));
}

export function forgetPanelWidth() {
  localStorage.removeItem(KEY);
}
