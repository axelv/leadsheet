// A song's markdown turned into the viewer's HTML, plus what the panel and
// contents list need: its chords, guitar shapes, capo and section headings.

import { Marked, type Tokens } from 'marked';
import { chordHTML, chordKey, renderSheet, typesetInlineChords } from './chords';
import { diagramSVG, parseBlock, shiftFrets, type Frets } from './guitar';

export type Heading = { id: string; text: string; level: 1 | 2; section: 'guitar' | 'tabs' | null };

export type Song = {
  html: string;
  title: string;
  /** The capo the song is written for ("Capo 3" before the first section), 0 if none. */
  capo: number;
  /** Distinct chords (by chordKey) in order of first appearance, as written. */
  chords: string[];
  /** Guitar shapes from ```guitar blocks, by chordKey, as written. */
  shapes: Map<string, Frets>;
  headings: Heading[];
};

/** Parse a song, with every chord moved by `shift` semitones (song capo minus the chosen capo). */
export function parseSong(markdown: string, shift = 0): Song {
  const shapes = new Map<string, Frets>();
  const marked = new Marked({
    renderer: {
      // ```text blocks become chord sheets, ```guitar blocks chord boxes; other code renders as usual
      code(token: Tokens.Code) {
        if (token.lang === 'text') return renderSheet(token.text, shift);
        if (token.lang === 'guitar') {
          const found = parseBlock(token.text);
          for (const g of found) shapes.set(chordKey(g.name), g.frets);
          const figures = found.map((g) => {
            const frets = shiftFrets(g.frets, shift);
            const box = frets ? diagramSVG(frets) : '<div class="unplayable">Doesn’t fit below this capo</div>';
            return `<figure><figcaption>${chordHTML(g.name, shift)}</figcaption>${box}</figure>`;
          });
          return `<div class="gchords">${figures.join('')}</div>`;
        }
        return false;
      },
    },
  });

  const doc = new DOMParser().parseFromString(`<div>${marked.parse(markdown, { async: false })}</div>`, 'text/html');
  const root = doc.body.firstElementChild!;
  sanitize(root);
  markSections(root);
  typesetInlineChords(root, shift);

  const chords: string[] = [];
  const seen = new Set<string>();
  root.querySelectorAll<HTMLElement>('.ch[data-chord]').forEach((el) => {
    const sym = el.dataset.chord!;
    if (!seen.has(chordKey(sym))) {
      seen.add(chordKey(sym));
      chords.push(sym);
    }
  });

  const headings: Heading[] = [...root.querySelectorAll('h1, h2')].map((h, i) => {
    h.id = `sec-${i}`;
    return {
      id: h.id,
      text: h.textContent ?? '',
      level: h.tagName === 'H1' ? 1 : 2,
      section: h.classList.contains('sec-guitar') ? 'guitar' : h.classList.contains('sec-tabs') ? 'tabs' : null,
    };
  });

  return {
    html: root.innerHTML,
    title: root.querySelector('h1')?.textContent ?? '',
    capo: detectCapo(root),
    chords,
    shapes,
    headings,
  };
}

// "Capo 3" between the title and the first section sets the song's default.
function detectCapo(root: Element): number {
  for (const el of root.children) {
    if (el.tagName === 'H1') continue;
    if (el.tagName === 'H2' || el.matches('.sheet, pre')) break;
    const m = /\bcapo\s*(\d+)/i.exec(el.textContent ?? '');
    if (m) return +m[1];
  }
  return 0;
}

// Tag whole "## ..." sections that hold only guitar boxes or only tabs, so the
// view toggles hide their heading and notes too.
function markSections(root: Element) {
  let group: Element[] = [];
  const flush = () => {
    const blocks = group.slice(1).filter((e) => e.tagName !== 'P');
    if (group[0]?.tagName === 'H2' && blocks.length) {
      if (blocks.every((e) => e.matches('.gchords'))) group.forEach((e) => e.classList.add('sec-guitar'));
      else if (blocks.every((e) => e.matches('pre.tab'))) group.forEach((e) => e.classList.add('sec-tabs'));
    }
    group = [];
  };
  for (const el of root.children) {
    if (el.tagName === 'H2' || el.tagName === 'H1') flush();
    group.push(el);
  }
  flush();
}

// Songs may come from other people's files: drop anything that could run code.
function sanitize(root: Element) {
  root.querySelectorAll('script, iframe, object, embed, style, link, meta, form').forEach((el) => el.remove());
  for (const el of root.querySelectorAll('*')) {
    // copy first: removing from the live list while looping over it would skip some
    for (const attr of Array.from(el.attributes)) {
      const v = attr.value.trim().toLowerCase();
      if (attr.name.startsWith('on') || ((attr.name === 'href' || attr.name === 'src') && v.startsWith('javascript:'))) {
        el.removeAttribute(attr.name);
      }
    }
  }
}
