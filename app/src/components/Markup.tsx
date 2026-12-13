/**
 * Markup the app generates itself: chord-box and keyboard SVGs built from
 * numbers. Song HTML (sanitized in lib/song.ts) is the only other innerHTML,
 * in SongView.
 */
export function Markup(props: { html: string; class?: string }) {
  // eslint-disable-next-line solid/no-innerhtml -- generated markup only (see above)
  return <div class={props.class} innerHTML={props.html} />;
}
