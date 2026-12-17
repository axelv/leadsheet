// Guitar chord shapes written in markdown as ```guitar blocks:
//
//             E  A  D  G  B  e
//   Am9       5  3  5  0  0  0
//
// Each line: a chord name, then six frets from low E to high e (x = muted).
// Lines that don't end in six frets (like the string header) are ignored.
// Ported from the original viewer's guitar.js.

/** Frets from low E to high e; null = muted string. */
export type Frets = (number | null)[];
export type Shape = { name: string; frets: Frets };

const FRET = /^(x|X|\d{1,2})$/;

export function parseBlock(text: string): Shape[] {
  const shapes: Shape[] = [];
  for (const line of text.split('\n')) {
    const toks = line.trim().split(/\s+/);
    if (toks.length < 7) continue;
    const frets = toks.slice(-6);
    if (!frets.every((f) => FRET.test(f))) continue;
    const name = toks.slice(0, -6).join(' ').replace(/:$/, '');
    shapes.push({ name, frets: frets.map((f) => (/x/i.test(f) ? null : +f)) });
  }
  return shapes;
}

/** Frets move with the capo; null when the shape would need frets below the capo. */
export function shiftFrets(frets: Frets, n: number): Frets | null {
  const out = frets.map((f) => (f === null ? null : f + n));
  return out.some((f) => f !== null && f < 0) ? null : out;
}

/** Vertical chord box: strings left (low E) to right (high e), frets top to bottom. */
export function diagramSVG(frets: Frets): string {
  const fretted = frets.filter((f): f is number => f !== null && f > 0);
  const max = fretted.length ? Math.max(...fretted) : 0;
  const min = fretted.length ? Math.min(...fretted) : 1;
  const start = max <= 5 ? 1 : min; // first fret shown
  const rows = Math.max(4, max - start + 1); // number of fret rows shown
  const sx = 14,
    fy = 17,
    left = 22,
    top = 20;
  const w = left + sx * 5 + 14,
    h = top + fy * rows + 8;
  const label = frets.map((f) => (f === null ? 'x' : f)).join(' ');
  let s = `<svg class="gdia" viewBox="0 0 ${w} ${h}" width="${w * 1.25}" role="img" aria-label="Guitar frets, low to high: ${label}">`;
  // nut or starting-fret label
  if (start === 1) s += `<rect x="${left - 1}" y="${top - 3}" width="${sx * 5 + 2}" height="3.5" class="nut"/>`;
  else s += `<text class="fn" x="${left - 6}" y="${top + fy / 2 + 3.5}" text-anchor="end">${start}</text>`;
  for (let r = 0; r <= rows; r++)
    s += `<line class="fr" x1="${left}" x2="${left + sx * 5}" y1="${top + r * fy}" y2="${top + r * fy}"/>`;
  for (let i = 0; i < 6; i++)
    s += `<line class="st" x1="${left + i * sx}" x2="${left + i * sx}" y1="${top}" y2="${top + rows * fy}"/>`;
  frets.forEach((f, i) => {
    const x = left + i * sx;
    if (f === null) s += `<text class="mx" x="${x}" y="${top - 7}" text-anchor="middle">×</text>`;
    else if (f === 0) s += `<circle class="op" cx="${x}" cy="${top - 9}" r="3.6"/>`;
    else {
      const y = top + (f - start + 0.5) * fy;
      s += `<circle class="dt" cx="${x}" cy="${y}" r="5.6"/>`;
      if (start > 1 || f >= 10) s += `<text class="dn" x="${x}" y="${y + 2.6}" text-anchor="middle">${f}</text>`;
    }
  });
  return s + '</svg>';
}

// ------------------------------------------------------- standard shapes
//
// For chords a song gives no shape for: the usual open chord, else a barre
// chord (E shape with the root on the low E string, or A shape on the A string,
// whichever sits lower). Only plain triads, 7, maj7, m7 and sus chords; others
// get null and play on the piano.

const OPEN: Record<string, string> = {
  C: 'x32010', A: 'x02220', G: '320003', E: '022100', D: 'xx0232', F: '133211',
  Am: 'x02210', Em: '022000', Dm: 'xx0231', Bm: 'x24432',
  C7: 'x32310', A7: 'x02020', G7: '320001', E7: '020100', D7: 'xx0212', B7: 'x21202',
  Cmaj7: 'x32000', Amaj7: 'x02120', Gmaj7: '320002', Emaj7: '021100', Dmaj7: 'xx0222', Fmaj7: 'xx3210',
  Am7: 'x02010', Em7: '022030', Dm7: 'xx0211',
  Asus2: 'x02200', Dsus2: 'xx0230', Esus2: '024400',
  Asus4: 'x02230', Dsus4: 'xx0233', Esus4: '022200',
};

// fret offsets from the root fret, low E to high e (null = muted)
const E_SHAPE: Record<string, (number | null)[]> = {
  '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], '7': [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0],
  maj7: [0, null, 1, 1, 0, null], sus4: [0, 2, 2, 2, 0, 0],
};
const A_SHAPE: Record<string, (number | null)[]> = {
  '': [null, 0, 2, 2, 2, 0], m: [null, 0, 2, 2, 1, 0], '7': [null, 0, 2, 0, 2, 0], m7: [null, 0, 2, 0, 1, 0],
  maj7: [null, 0, 2, 1, 2, 0], sus2: [null, 0, 2, 2, 0, 0], sus4: [null, 0, 2, 2, 3, 0],
};
const PCS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** A usual guitar shape for a plain chord ("A", "F#m", "Bb7", "Dmaj7", "Asus4"); null for anything else. */
export function standardShape(symbol: string): Frets | null {
  const m = /^([A-G])([#b]?)(m(?!aj)|maj7|Maj7|M7|m7|7|sus2|sus4|sus)?$/.exec(symbol);
  if (!m) return null;
  const pc = (PCS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  const q = (m[3] ?? '').replace(/^(Maj7|M7)$/, 'maj7').replace(/^sus$/, 'sus4');
  const open = OPEN[SHARP_NAMES[pc] + q] ?? OPEN[m[1] + m[2] + q];
  if (open) return [...open].map((c) => (c === 'x' ? null : +c));
  const barre = (shape: (number | null)[] | undefined, root: number) =>
    shape && root > 0 ? shape.map((o) => (o === null ? null : root + o)) : null;
  const e = barre(E_SHAPE[q], (pc - 4 + 12) % 12); // root fret on the low E string
  const a = barre(A_SHAPE[q], (pc - 9 + 12) % 12); // root fret on the A string
  const low = (f: Frets | null) => (f ? Math.min(...f.filter((x): x is number => x !== null)) : 99);
  return low(a) < low(e) ? a : (e ?? a);
}
