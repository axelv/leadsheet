import { createEffect, createStore, For, onSettled } from 'solid-js';
import { chordKey } from '../lib/chords';
import { voicingOf, type Heading, type Song } from '../lib/song';
import { playChord, playTab, stopTab } from '../lib/sound';
import { moveCursor } from '../lib/tab';
import type { View } from '../lib/view';

type Props = {
  /** Changes when another song is opened, to scroll back to the top. */
  songId: string;
  song: Song;
  view: View;
  activeChord: string | null;
  onChordHover: (key: string | null) => void;
};

/**
 * The song itself, with a section scrubber on its left edge: ticks mark each
 * section, the tinted bar is the visible part, and hovering the edge opens a
 * contents list to jump from.
 */
/** Matches the viewer.css breakpoint where the chord panel stacks under the song. */
const stacked = window.matchMedia('(max-width: 800px)');

export function SongView(props: Props) {
  let scroller!: HTMLElement;
  let content!: HTMLDivElement;
  const [toc, setToc] = createStore({ ticks: [] as number[], viewTop: 0, viewHeight: 100, current: '' });

  // headings of sections hidden by the view switches leave the contents list
  const visible = (h: Heading) =>
    !(h.section === 'guitar' && !props.view.guitar) &&
    !(h.section === 'piano' && !props.view.piano) &&
    !(h.section === 'tabs' && !props.view.tabs);

  function measure() {
    if (!scroller || !content) return;
    const total = Math.max(scroller.scrollHeight, 1);
    const heads = props.song.headings
      .filter(visible)
      .map((h) => ({ h, el: content.querySelector<HTMLElement>(`#${h.id}`) }))
      .filter((x): x is { h: Heading; el: HTMLElement } => !!x.el);
    // the section whose heading has passed the top quarter of the view is the current one
    const line = scroller.scrollTop + scroller.clientHeight * 0.25;
    let current = heads[0]?.h.id ?? '';
    for (const { h, el } of heads) if (el.offsetTop <= line) current = h.id;
    setToc((t) => {
      t.ticks = heads.filter(({ h }) => h.level === 2).map(({ el }) => (el.offsetTop / total) * 100);
      t.viewTop = (scroller.scrollTop / total) * 100;
      t.viewHeight = (scroller.clientHeight / total) * 100;
      t.current = current;
    });
  }

  onSettled(() => {
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  });

  createEffect(
    () => props.songId,
    () => {
      scroller.scrollTop = 0;
    },
  );

  // re-measure once the new song or view has been laid out
  createEffect(
    () => [props.song.html, props.view.guitar, props.view.tabs, props.view.lyricchords, props.view.piano],
    () => {
      requestAnimationFrame(measure);
    },
  );

  // hover a chord in the song to find it in the panel, and the reverse
  createEffect(
    () => [props.activeChord, props.song.html] as const,
    ([key]) => {
      content.querySelectorAll('.ch.hl').forEach((e) => e.classList.remove('hl'));
      if (!key) return;
      content.querySelectorAll<HTMLElement>('.ch[data-chord]').forEach((e) => {
        if (chordKey(e.dataset.chord!) === key) e.classList.add('hl');
      });
    },
  );

  // the tab being played leaves the page when the song is redrawn or tabs are hidden
  createEffect(
    () => [props.song.html, props.view.tabs],
    () => stopTab(),
  );
  onSettled(() => stopTab);

  // play a drawn tab, with a line moving over it; the same button stops it
  function toggleTab(button: HTMLButtonElement) {
    if (button.classList.contains('playing')) return stopTab();
    const score = props.song.tabs[Number(button.dataset.tab)];
    if (!score) return;
    const rows = [...button.parentElement!.querySelectorAll<SVGSVGElement>('.tabdia')];
    const show = (playing: boolean) => {
      button.classList.toggle('playing', playing);
      button.title = playing ? 'Stop tab' : 'Play tab';
      button.setAttribute('aria-label', button.title);
    };
    // a capo goes on the guitar; the bass plays what is written
    void playTab(
      score,
      score.instrument === 'guitar' ? props.song.capo : 0,
      (t) => {
        const bar = score.bars.find((b) => t < b.t1);
        rows.forEach((svg, i) => moveCursor(svg, bar?.row === i ? bar.c0 + ((t - bar.t0) / (bar.t1 - bar.t0)) * (bar.c1 - bar.c0) : null));
      },
      () => {
        show(false);
        rows.forEach((svg) => moveCursor(svg, null));
      },
    );
    show(true);
  }

  const jump = (id: string) => {
    const el = content.querySelector<HTMLElement>(`#${id}`);
    if (el) scroller.scrollTo({ top: el.offsetTop - 12 });
  };

  return (
    <div class="song-pane">
      <nav class="toc" aria-label="Song sections">
        <div class="rail">
          <For each={toc.ticks}>{(top) => <span class="tick" style={{ top: `${top.toFixed(2)}%` }} />}</For>
          <span class="view" style={{ top: `${toc.viewTop}%`, height: `${toc.viewHeight}%` }} />
        </div>
        <div class="list">
          <For each={props.song.headings.filter(visible)}>
            {(h) => (
              <button
                type="button"
                class={{ title: h.level === 1, current: toc.current === h.id }}
                onClick={() => jump(h.id)}
              >
                {h.text}
              </button>
            )}
          </For>
        </div>
      </nav>
      <main class="scroller" ref={scroller} onScroll={measure}>
        <div
          class="content"
          ref={content}
          // eslint-disable-next-line solid/no-innerhtml -- song HTML is sanitized in lib/song.ts
          innerHTML={props.song.html}
          onMouseOver={(e) => {
            const el = (e.target as Element).closest<HTMLElement>('.ch[data-chord]');
            if (el) {
              const key = chordKey(el.dataset.chord!);
              props.onChordHover(key);
              // follow the chord in the side panel only when it sits beside the song;
              // stacked under it (narrow screens) this would yank the page away
              if (!stacked.matches) document.querySelector(`.panel .pc[data-chord="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
          }}
          onClick={(e) => {
            const play = (e.target as Element).closest<HTMLButtonElement>('button[data-tab]');
            if (play) return toggleTab(play);
            // click a chord to hear it: as its guitar shape when guitar chords are shown, else on piano;
            // in a ```piano block (its name or its keyboard) always on piano
            const fig = (e.target as Element).closest('.pchords figure');
            const el = fig?.querySelector<HTMLElement>('.ch[data-chord]') ?? (e.target as Element).closest<HTMLElement>('.ch[data-chord]');
            if (!el || window.getSelection()?.toString()) return;
            const chord = el.dataset.chord!;
            const key = chordKey(chord);
            playChord(chord, props.song.capo, props.song.shapes.get(key), props.view.guitar && !fig, voicingOf(props.song, chord, el.dataset.voicing));
          }}
          onMouseOut={(e) => {
            if ((e.target as Element).closest('.ch[data-chord]')) props.onChordHover(null);
          }}
        />
      </main>
    </div>
  );
}
