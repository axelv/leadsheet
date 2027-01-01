// Chord-sheet rendering for ```text blocks in the song markdown.
// - Chord lines (only chords + annotations) placed above a lyric line are
//   positioned over the lyric character at the same column.
// - Lyrics render in the normal (proportional) font.
// - Chord names are typeset: ♯/♭, minor "m" inline, extensions superscript.
// - Blocks containing tablature stay monospace.
// Ported from the original viewer's chords.js.

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CHORD_RE =
  /^([A-G])([#b]?)(m(?!aj))?((?:maj|Maj|min|dim|aug|sus|add|no|M|[0-9]+|[#b](?=[0-9])|\(|\)|\+|\/(?=[0-9]))*)(?:\/([A-G][#b]?))?$/;
const ANNOT_RE = /^(?:x\d+|\d+x|\(.*\)|->|→|-|–|—-?|·|\||:)$/;
const LABEL_RE = /^(?:intro|outro|instrumental|verse|chorus|refrein|strofe|bridge)$/i;
export const TAB_RE = /^\s*[eEBGDA]\s*\||^-(\s|$)/;

const acc = (s: string) => s.replace(/#/g, '♯').replace(/b(?=[0-9])/g, '♭');
const accidental = (a: string | undefined) => (a === '#' ? '♯' : a === 'b' ? '♭' : '');

export const isChord = (tok: string) => CHORD_RE.test(tok);

/** "CMaj7" and "Cmaj7" are the same chord: one card in the panel. */
export const chordKey = (sym: string) => sym.replace(/Maj/g, 'maj');

/** A chord name split for typesetting: root with ♯/♭, minor m, superscript extension, bass. */
export function chordParts(tok: string): { root: string; minor: boolean; ext: string; bass: string } | null {
  const m = CHORD_RE.exec(tok);
  if (!m) return null;
  const [, rootNote, acc1, minor, ext, bass] = m;
  return {
    root: rootNote + accidental(acc1),
    minor: !!minor,
    ext: ext ? acc(ext) : '',
    bass: bass ? bass[0] + accidental(bass[1]) : '',
  };
}

/** Typeset name only (no wrapper), e.g. "F#m7" -> F♯m<sup>7</sup> */
export function chordInner(tok: string): string {
  const m = CHORD_RE.exec(tok);
  if (!m) return esc(tok);
  const [, rootNote, acc1, minor, ext, bass] = m;
  let h = rootNote + accidental(acc1);
  if (minor) h += 'm';
  if (ext) h += `<sup>${esc(acc(ext))}</sup>`;
  if (bass) h += `/${bass[0]}${accidental(bass[1])}`;
  return h;
}

/** A chord span; `data-chord` keeps the name as written, the text shows it moved by `shift` semitones. */
export function chordHTML(tok: string, shift = 0): string {
  if (!CHORD_RE.test(tok)) return esc(tok);
  return `<span class="ch" data-chord="${esc(tok)}">${chordInner(transpose(tok, shift))}</span>`;
}

// Move a chord symbol up (n > 0) or down by n semitones, keeping its quality and extensions.
const PCS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const pcOf = (l: string, a: string | undefined) => (PCS[l] + (a === '#' ? 1 : a === 'b' ? -1 : 0) + 12) % 12;

export function transpose(tok: string, n: number): string {
  const m = CHORD_RE.exec(tok);
  if (!m || !n) return tok;
  const [, l, a, minor, ext, bass] = m;
  const root = (pcOf(l, a) + n + 120) % 12;
  // flat spelling for F B♭ E♭ A♭ major and D G C F B♭ minor; sharps otherwise (guitar habit)
  const flat = (minor ? [2, 7, 0, 5, 10] : [5, 10, 3, 8]).includes(root);
  const names = flat ? FLATS : SHARPS;
  let out = names[root] + (minor || '') + (ext || '');
  if (bass) out += '/' + names[(pcOf(bass[0], bass[1]) + n + 120) % 12];
  return out;
}

type Token = { col: number; text: string };

// Tokens with their column; a token starting with "(" runs to the closing ")".
function tokenize(line: string): Token[] {
  const out: Token[] = [];
  const re = /\([^)]*\)|\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) out.push({ col: m.index, text: m[0] });
  return out;
}

export function isChordLine(line: string): boolean {
  const toks = tokenize(line);
  if (!toks.length) return false;
  let chords = 0;
  for (const t of toks) {
    if (isChord(t.text)) chords++;
    else if (!ANNOT_RE.test(t.text) && !LABEL_RE.test(t.text)) return false;
  }
  return chords > 0;
}

const tokenHTML = (t: Token, shift: number) =>
  isChord(t.text) ? chordHTML(t.text, shift) : `<span class="ann">${esc(t.text)}</span>`;

const chordRow = (line: string, shift: number) =>
  `<div class="row chords-only">${tokenize(line).map((t) => tokenHTML(t, shift)).join('')}</div>`;

function seg(chord: string, text: string) {
  const t = text.length ? esc(text) : '';
  return `<span class="seg"><span class="c">${chord || '&nbsp;'}</span><span class="l">${t || '&nbsp;'}</span></span>`;
}

// Each segment: chord on top, the lyric text from that column to the next chord below.
function pairRow(chordLine: string, lyric: string, shift: number) {
  const toks = tokenize(chordLine);
  const last = toks[toks.length - 1];
  if (lyric.length < last.col) lyric = lyric.padEnd(last.col, ' ');
  let html = '';
  if (toks[0].col > 0) html += seg('', lyric.slice(0, toks[0].col));
  toks.forEach((t, i) => {
    const end = i + 1 < toks.length ? toks[i + 1].col : lyric.length;
    html += seg(tokenHTML(t, shift), lyric.slice(t.col, end));
  });
  return `<div class="row">${html}</div>`;
}

/** A ```text block as a chord sheet, chords moved by `shift` semitones. */
export function renderSheet(text: string, shift = 0): string {
  const lines = text.replace(/\s+$/, '').split('\n');
  if (lines.some((l) => TAB_RE.test(l))) {
    // tabs stay monospace, columns kept; chord names over them are typeset and play like any other
    const tabLine = (l: string) =>
      isChordLine(l) && !TAB_RE.test(l) ? l.split(/(\s+)/).map((t) => (isChord(t) ? chordHTML(t, shift) : esc(t))).join('') : esc(l);
    return `<pre class="tab">${lines.map(tabLine).join('\n')}</pre>`;
  }
  let html = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) {
      html += '<div class="row blank"></div>';
      continue;
    }
    if (isChordLine(line)) {
      const next = lines[i + 1];
      // Only lines laid out by position (indented, or with wide gaps) are placed over the
      // lyric; "Bm A G6"-style lines just list the chords for the line below.
      const positioned = /^\s/.test(line) || /\S\s{5,}\S/.test(line);
      if (positioned && next !== undefined && next.trim() && !isChordLine(next) && !TAB_RE.test(next)) {
        html += pairRow(line, next, shift);
        i++;
      } else {
        html += chordRow(line, shift);
      }
      continue;
    }
    html += `<div class="row lyric">${esc(line)}</div>`;
  }
  return `<div class="sheet">${html}</div>`;
}

/** Typeset chord names found in ordinary text (headings, paragraphs). */
export function typesetInlineChords(container: Element, shift = 0) {
  const doc = container.ownerDocument;
  const walker = doc.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const n = walker.currentNode as Text;
    // skip code, rendered sheets and the explanatory note of "Guitar chords" sections
    if (n.parentElement?.closest('pre, code, .sheet, .tabs, table, .ch, p.sec-guitar')) continue;
    if (/(^|\s)[A-G]/.test(n.nodeValue ?? '')) nodes.push(n);
  }
  for (const n of nodes) {
    // split off an unmatched closing ")" so "(= D9)" yields the chord D9
    const parts = (n.nodeValue ?? '')
      .split(/(\s+)/)
      .flatMap((p) => (p.endsWith(')') && !p.includes('(') ? [p.slice(0, -1), ')'] : [p]));
    if (!parts.some(isChord)) continue;
    const span = doc.createElement('span');
    span.innerHTML = parts.map((p) => (isChord(p) ? chordHTML(p, shift) : esc(p))).join('');
    n.replaceWith(...span.childNodes);
  }
}
