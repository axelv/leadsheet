// A song's markdown turned into the viewer's HTML, plus what the panel and
// contents list need: its chords, guitar shapes, piano voicings, capo and section headings.

import { Marked, type Tokens } from 'marked';
import { chordHTML, chordKey, esc, renderSheet, transpose, typesetInlineChords } from './chords';
import { diagramSVG, parseBlock, shiftFrets, standardShape, type Frets } from './guitar';
import { keyboardSVG, parsePianoBlock, voiceSong, type PianoChord, type PianoSpec } from './piano';
import { parseTab, renderTab } from './tab';
import { scoreTab, tempoIn, type TabScore } from './tabPlay';

export type Heading = { id: string; text: string; level: 1 | 2; section: 'guitar' | 'piano' | 'tabs' | null };

export type Song = {
  html: string;
  title: string;
  /** The capo the song is written for ("Capo 3" before the first section), 0 if none. */
  capo: number;
  /** Distinct chords (by chordKey) in order of first appearance, as written. */
  chords: string[];
  /**
   * Guitar shapes by chordKey, as written: from ```guitar blocks, else the
   * usual shape for plain chords (those keys are in `standardShapes`).
   */
  shapes: Map<string, Frets>;
  standardShapes: Set<string>;
  /**
   * How the piano plays each chord, by chordKey, at sounding pitch: under the
   * top note a ```piano block gives, else with the lead line kept smooth.
   * null when the chord can't be worked out.
   */
  piano: Map<string, PianoChord | null>;
  /** What the play button of each drawn tab plays, by its data-tab number. */
  tabs: TabScore[];
  headings: Heading[];
};

/** Parse a song, with every chord moved by `shift` semitones (song capo minus the chosen capo). */
export function parseSong(markdown: string, shift = 0): Song {
  const shapes = new Map<string, Frets>();
  const specs = new Map<string, PianoSpec>();
  const pianoBlocks: PianoSpec[][] = [];
  const tabs: TabScore[] = [];
  const tempo = tempoIn(markdown);
  const marked = new Marked({
    renderer: {
      // ```text blocks become chord sheets, ```guitar blocks chord boxes, ```piano blocks
      // keyboards (drawn once the whole song is voiced), ```tab blocks drawn tabs; other code
      // renders as usual
      code(token: Tokens.Code) {
        if (token.lang === 'text') return renderSheet(token.text, shift);
        if (token.lang === 'tab') {
          const rows = parseTab(token.text);
          const score = rows && scoreTab(rows, tempoIn(token.text) ?? tempo ?? undefined);
          return renderTab(token.text, shift !== 0, score ? tabs.push(score) - 1 : undefined);
        }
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
        if (token.lang === 'piano') {
          const found = parsePianoBlock(token.text);
          for (const v of found) specs.set(chordKey(v.name), v);
          pianoBlocks.push(found);
          return `<div class="pchords" data-block="${pianoBlocks.length - 1}"></div>`;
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
  const addChord = (sym: string) => {
    if (!seen.has(chordKey(sym))) {
      seen.add(chordKey(sym));
      chords.push(sym);
    }
  };
  root.querySelectorAll<HTMLElement>('.ch[data-chord]').forEach((el) => addChord(el.dataset.chord!));
  for (const block of pianoBlocks) for (const v of block) addChord(v.name);

  // chords the song gives no shape for get the usual one, when it's a plain chord
  const standardShapes = new Set<string>();
  for (const c of chords) {
    const s = shapes.has(chordKey(c)) ? null : standardShape(c);
    if (s) {
      shapes.set(chordKey(c), s);
      standardShapes.add(chordKey(c));
    }
  }

  // voiced in the order the chords first appear, so each top note follows the one before
  const capo = detectCapo(root);
  const piano = voiceSong(
    chords.map((c) => ({ key: chordKey(c), concert: transpose(c, capo), spec: specs.get(chordKey(c)) })),
    capo,
  );
  root.querySelectorAll<HTMLElement>('.pchords[data-block]').forEach((el) => {
    el.innerHTML = pianoFigures(pianoBlocks[+el.dataset.block!], piano, capo);
  });

  const headings: Heading[] = [...root.querySelectorAll('h1, h2')].map((h, i) => {
    h.id = `sec-${i}`;
    return {
      id: h.id,
      text: h.textContent ?? '',
      level: h.tagName === 'H1' ? 1 : 2,
      section: h.classList.contains('sec-guitar')
        ? 'guitar'
        : h.classList.contains('sec-piano')
          ? 'piano'
          : h.classList.contains('sec-tabs')
            ? 'tabs'
            : null,
    };
  });

  return {
    html: root.innerHTML,
    title: root.querySelector('h1')?.textContent ?? '',
    capo,
    chords,
    shapes,
    standardShapes,
    piano,
    tabs,
    headings,
  };
}

// A ```piano block drawn: each chord's keyboard at sounding pitch, named as it sounds.
function pianoFigures(block: PianoSpec[], piano: Map<string, PianoChord | null>, capo: number): string {
  const figures = block.map((v) => {
    const c = piano.get(chordKey(v.name));
    const kbd = c ? keyboardSVG(c) : '<div class="unplayable">Can’t work out this chord</div>';
    const notes = c ? `<div class="pnotes">${esc(c.names.join(' '))}</div>` : '';
    return `<figure><figcaption>${chordHTML(v.name, capo)}</figcaption>${kbd}${notes}</figure>`;
  });
  const note = capo ? `<p class="pnote">As it sounds: capo ${capo} moves these chords up ${capo}.</p>` : '';
  return note + figures.join('');
}

// "Capo 3" between the title and the first section sets the song's default.
function detectCapo(root: Element): number {
  for (const el of root.children) {
    if (el.tagName === 'H1') continue;
    if (el.tagName === 'H2' || el.matches('.sheet, .tabs, pre')) break;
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
      else if (blocks.every((e) => e.matches('.pchords'))) group.forEach((e) => e.classList.add('sec-piano'));
      else if (blocks.every((e) => e.matches('pre.tab, .tabs'))) group.forEach((e) => e.classList.add('sec-tabs'));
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
