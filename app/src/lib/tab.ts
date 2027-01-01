// Tablature written in markdown as ```tab blocks:
//
//       A2  A1  C1
//   G|--2-----------|
//   D|--------------|
//   A|------0-------|
//   E|--------------|
//
// The labels name the strings, top line first, so any instrument works. Lines
// above or below the strings hold note names, chords or remarks, and stay over
// the column they are typed in. A blank line starts the next row of strings.
// Tabs are drawn as written: they don't move with the capo.

import { chordHTML, chordParts, esc, isChord } from './chords.ts';

/** Something written at a column: a fret, a technique or a word. */
export type TabMark = { col: number; text: string };
export type TabString = {
  /** As written, "" when the line has no label. */
  label: string;
  /** Columns of the first character after the label, and past the last one. */
  start: number;
  end: number;
  bars: number[];
  marks: TabMark[];
};
export type TabNote = { kind: 'notes' | 'text'; marks: TabMark[] };
/** One row of strings, with the lines written above and below it. */
export type TabRow = { above: TabNote[]; strings: TabString[]; below: TabNote[] };

// "G|--2--", "Bb |--2--", "|--2--", "G--2--"
const STRING_RE = /^(\s*(?:([A-Ga-g][#b]?)\s*)?)(?=\||--)(.*)$/;
const NOTE_RE = /^([A-G])([#b]?)(\d)$/;

const PCS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "Bb" -> 10 */
export const pitchClass = (name: string) => (PCS[name[0].toUpperCase()] + (name[1] === '#' ? 1 : name[1] === 'b' ? 11 : 0)) % 12;

function parseString(line: string): TabString | null {
  const m = STRING_RE.exec(line);
  if (!m) return null;
  const start = m[1].length;
  const bars: number[] = [];
  const marks: TabMark[] = [];
  // frets on their own, so each one in "5h7" can be placed; dashes and spaces are empty string
  for (const t of m[3].matchAll(/\||\d+|[^\s\d|–—-]+/g)) {
    if (t[0] === '|') bars.push(start + t.index);
    else marks.push({ col: start + t.index, text: t[0] });
  }
  return { label: m[2] ?? '', start, end: line.trimEnd().length, bars, marks };
}

// "A2" can be a note or a chord (A with a 2nd). A line is read as notes when every
// name on it is a letter and a digit, and each one is the fret played below it, or
// some digit never follows a chord name (A1, C3).
function isNoteLine(marks: TabMark[], strings: TabString[]): boolean {
  const notes = marks.map((t) => NOTE_RE.exec(t.text));
  if (!notes.length || notes.some((n) => !n)) return false;
  if (notes.some((n) => /[01348]/.test(n![3]))) return true;
  return marks.every((t, i) => {
    const pc = pitchClass(notes[i]![1] + notes[i]![2]);
    return strings.some(
      (s) =>
        s.label &&
        s.marks.some((f) => /^\d+$/.test(f.text) && Math.abs(f.col - t.col) <= 1 && (pitchClass(s.label) + +f.text) % 12 === pc),
    );
  });
}

function parseNote(line: string, strings: TabString[]): TabNote {
  const marks = [...line.matchAll(/\S+/g)].map((t) => ({ col: t.index, text: t[0] }));
  if (isNoteLine(marks, strings)) return { kind: 'notes', marks };
  if (marks.some((t) => isChord(t.text))) return { kind: 'text', marks };
  // a remark ("let ring"): words a single space apart stay together
  return { kind: 'text', marks: [...line.matchAll(/\S+(?: \S+)*/g)].map((t) => ({ col: t.index, text: t[0] })) };
}

/** The rows of a ```tab block; null when it has no strings to draw. */
export function parseTab(text: string): TabRow[] | null {
  const groups: { above: string[]; strings: TabString[]; below: string[] }[] = [];
  let pending: string[] = []; // lines since the last string, not yet above or below one
  let open = false; // no blank line since the last string
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\t/g, '    ');
    const string = parseString(line);
    if (string) {
      if (!open || pending.length) groups.push({ above: pending, strings: [], below: [] });
      groups[groups.length - 1].strings.push(string);
      pending = [];
      open = true;
    } else if (line.trim()) {
      pending.push(line);
    } else if (open) {
      groups[groups.length - 1].below.push(...pending);
      pending = [];
      open = false;
    }
  }
  if (!groups.length) return null;
  groups[groups.length - 1].below.push(...pending);
  return groups.map((g) => ({
    above: g.above.map((l) => parseNote(l, g.strings)),
    strings: g.strings,
    below: g.below.map((l) => parseNote(l, g.strings)),
  }));
}

/** Columns with a bar line on most of the strings, left to right. */
export function barColumns(strings: TabString[]): number[] {
  const counts = new Map<number, number>();
  for (const s of strings) for (const b of s.bars) counts.set(b, (counts.get(b) ?? 0) + 1);
  return [...counts].filter(([, n]) => n * 2 > strings.length).map(([col]) => col).sort((a, b) => a - b);
}

/** Put a row's playback line at a column (fractions too), or take it away. */
export function moveCursor(svg: SVGSVGElement, col: number | null) {
  const line = svg.querySelector('.cursor');
  if (!line) return;
  line.classList.toggle('on', col !== null);
  if (col === null) return;
  const x = Number(svg.dataset.x0) + (col + 0.5) * CW;
  line.setAttribute('x1', String(x));
  line.setAttribute('x2', String(x));
  // a long row scrolls along
  const box = svg.parentElement!;
  if (x < box.scrollLeft || x > box.scrollLeft + box.clientWidth - 2 * CW) box.scrollLeft = x - 4 * CW;
}

const CW = 8.5; // width of a column
const SY = 15; // between strings
const NY = 18; // height of a line of names
const PAD = 8;

/** A name over the tab; a chord is typeset and plays like any other. */
function nameSVG(t: TabMark, kind: TabNote['kind'], x: number, y: number): string {
  const at = `x="${x}" y="${y}"`;
  if (kind === 'notes') return `<text class="tn" ${at}>${esc(t.text.replace('#', '♯').replace(/b(?=\d)/, '♭'))}</text>`;
  const c = chordParts(t.text);
  if (!c) return `<text class="tx" ${at}>${esc(t.text)}</text>`;
  const ext = c.ext ? `<tspan class="sup" dy="-4">${esc(c.ext)}</tspan>` : '';
  const bass = c.bass ? `<tspan${ext ? ' dy="4"' : ''}>/${c.bass}</tspan>` : '';
  return `<text class="ch" data-chord="${esc(t.text)}" ${at}>${c.root}${c.minor ? 'm' : ''}${ext}${bass}</text>`;
}

function rowSVG(row: TabRow): string {
  const { above, strings, below } = row;
  const notes = [...above, ...below].flatMap((n) => n.marks);
  const left = Math.min(...strings.map((s) => s.start), ...notes.map((t) => t.col));
  const first = Math.min(...strings.map((s) => s.start));
  const end = Math.max(...strings.map((s) => s.end));
  const cols = Math.max(end, ...notes.map((t) => t.col + t.text.length + 1));
  const gutter = PAD + 2 * CW; // room for the string names
  const x = (col: number) => +(gutter + (col - left) * CW).toFixed(2);
  const mid = (col: number, len = 1) => x(col + len / 2);
  const top = PAD + above.length * NY + SY / 2;
  const y = (i: number) => top + i * SY;
  const bottom = y(strings.length - 1);
  const w = Math.ceil(x(cols) + PAD);
  const h = Math.ceil(bottom + SY / 2 + below.length * NY + PAD);

  const names = strings.map((s) => s.label || '?').join(' ');
  let s = `<svg class="tabdia" data-x0="${x(0)}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Tab, strings from the top: ${esc(names)}">`;
  above.forEach((n, i) => n.marks.forEach((t) => (s += nameSVG(t, n.kind, x(t.col), PAD + (i + 1) * NY - 6))));

  strings.forEach((str, i) => {
    s += `<text class="sn" x="${x(first) - 5}" y="${y(i) + 4}" text-anchor="end">${esc(str.label.replace('#', '♯').replace(/(?<=.)b/, '♭'))}</text>`;
    s += `<line class="st" x1="${mid(str.start)}" x2="${mid(end - 1)}" y1="${y(i)}" y2="${y(i)}"/>`;
  });

  // a bar written on most strings crosses them all
  const full = barColumns(strings);
  for (const col of new Set(strings.flatMap((str) => str.bars))) {
    if (!full.includes(col)) {
      strings.forEach((str, i) => {
        if (str.bars.includes(col)) s += `<line class="bar" x1="${mid(col)}" x2="${mid(col)}" y1="${y(i) - 5}" y2="${y(i) + 5}"/>`;
      });
      continue;
    }
    const over = strings.length === 1 ? 5 : 0;
    s += `<line class="bar" x1="${mid(col)}" x2="${mid(col)}" y1="${top - over}" y2="${bottom + over}"/>`;
  }

  strings.forEach((str, i) => {
    for (const t of str.marks) {
      const cx = mid(t.col, t.text.length);
      const width = t.text.length * CW;
      // the string is broken behind what is written on it
      s += `<rect class="gap" x="${+(cx - width / 2).toFixed(2)}" y="${y(i) - 6}" width="${width}" height="12"/>`;
      s += `<text class="${/^\d+$/.test(t.text) ? 'fret' : 'tech'}" x="${cx}" y="${y(i) + 4.5}" text-anchor="middle">${esc(t.text)}</text>`;
    }
  });

  below.forEach((n, i) => n.marks.forEach((t) => (s += nameSVG(t, n.kind, x(t.col), bottom + SY / 2 + (i + 1) * NY - 4))));
  s += `<line class="cursor" y1="${top - 8}" y2="${bottom + 8}"/>`;
  return s + '</svg>';
}

/**
 * A ```tab block drawn; as plain text when there is nothing to draw. `moved`
 * says the song's chords are shown for another capo than the tab is written for.
 * `playable` is the tab's place in the song's list of scores, for its play button.
 */
export function renderTab(text: string, moved = false, playable?: number): string {
  const rows = parseTab(text);
  if (!rows) {
    const line = (l: string) => l.split(/(\s+)/).map((t) => (isChord(t) ? chordHTML(t) : esc(t))).join('');
    return `<pre class="tab">${text.trimEnd().split('\n').map(line).join('\n')}</pre>`;
  }
  const note = moved ? '<p class="tabnote">As written, for the song’s own capo.</p>' : '';
  const button =
    playable === undefined
      ? ''
      : `<button type="button" class="play" data-tab="${playable}" aria-label="Play tab" title="Play tab"><svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path class="go" d="M3 1.5v9l7.5-4.5z" fill="currentColor"/><path class="halt" d="M2 2h8v8h-8z" fill="currentColor"/></svg></button>`;
  return `<div class="tabs">${button}<div class="tabrows">${note}${rows.map((r) => `<div class="tabrow">${rowSVG(r)}</div>`).join('')}</div></div>`;
}
