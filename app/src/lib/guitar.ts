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
