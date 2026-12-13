// Turn a chord symbol into piano notes and draw them on an SVG keyboard.
// Ported from the original viewer's piano.js.

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
// scale degree -> semitones above the root
const DEG: Record<number, number> = { 2: 2, 4: 5, 5: 7, 6: 9, 9: 14, 11: 17, 13: 21 };

const SYMBOL_RE = /^([A-G])([#b]?)(m(?!aj))?([^/]*(?:\/[0-9]+)*)(?:\/([A-G])([#b]?))?$/;

export type PianoChord = { notes: number[]; bass: number | null; names: string[] };

const pitchClass = (letter: string, acc: string) => (PC[letter] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + 12) % 12;

/** MIDI notes (ascending), an optional bass note and note names; null when the symbol isn't understood. */
export function chordNotes(symbol: string): PianoChord | null {
  const m = SYMBOL_RE.exec(symbol);
  if (!m) return null;
  const [, letter, acc, minor, extRaw, bassLetter, bassAcc] = m;
  const ext = extRaw.replace(/[()]/g, '');
  const toks: string[] = ext.match(/maj|Maj|M|min|dim|aug|\+|sus[24]?|add[0-9]+|no[0-9]+|[#b][0-9]+|\/[0-9]+|[0-9]+/g) ?? [];
  if (toks.join('') !== ext.replace(/\s/g, '')) return null; // something we don't understand

  let third: number | null = minor ? 3 : 4;
  let fifth: number | null = 7;
  let seventh: number | null = null;
  const maj = toks.some((t) => /^(maj|Maj|M)$/.test(t));
  const dim = toks.includes('dim');
  const adds = new Set<number>();
  const setSeventh = () => {
    seventh = maj ? 11 : dim ? 9 : 10;
  };

  for (const t of toks) {
    let n: number;
    if (t === 'min') third = 3;
    else if (t === 'dim') {
      third = 3;
      fifth = 6;
      if (toks.some((x) => x === '7')) seventh = 9;
    } else if (t === 'aug' || t === '+') fifth = 8;
    else if (t === 'sus2') third = 2;
    else if (t === 'sus' || t === 'sus4') third = 5;
    else if (t.startsWith('add')) {
      n = +t.slice(3);
      adds.add(n === 2 ? 2 : n === 4 ? 5 : DEG[n]);
    } else if (t.startsWith('no')) {
      n = +t.slice(2);
      if (n === 3) third = null;
      if (n === 5) fifth = null;
    } else if (/^[#b]/.test(t)) {
      n = +t.slice(1);
      const v = DEG[n] + (t[0] === '#' ? 1 : -1);
      if (n === 5) fifth = v;
      else adds.add(v);
    } else if (t.startsWith('/')) adds.add(DEG[+t.slice(1)]);
    else if (/^[0-9]+$/.test(t)) {
      n = +t;
      if (n === 5) third = null;
      else if (n === 6) adds.add(9);
      else if (n === 2) adds.add(2);
      else if (n === 7) {
        if (seventh === null) setSeventh();
      } else if (n === 9) {
        setSeventh();
        adds.add(14);
      } else if (n === 11) {
        setSeventh();
        adds.add(14);
        adds.add(17);
      } else if (n === 13) {
        setSeventh();
        adds.add(14);
        adds.add(21);
      }
    }
  }

  const rootPc = pitchClass(letter, acc);
  const rootMidi = 48 + rootPc; // root in the octave starting at C3
  const intervals = [0, third, fifth, seventh, ...adds].filter((v): v is number => v !== null && v !== undefined);
  const notes = [...new Set(intervals)].sort((a, b) => a - b).map((i) => rootMidi + i);
  let bass: number | null = null;
  if (bassLetter) {
    const bpc = pitchClass(bassLetter, bassAcc);
    bass = rootMidi - ((rootPc - bpc + 12) % 12 || 12);
  }
  // flat keys: F B♭ E♭ A♭ D♭ G♭ major, D G C F B♭ E♭ minor
  const flatKey = acc === 'b' || (acc !== '#' && (minor ? [2, 7, 0, 5] : [5]).includes(rootPc));
  const names = flatKey ? FLAT : SHARP;
  return {
    notes,
    bass,
    names: [...(bass !== null ? [bass] : []), ...notes].map((n) => names[n % 12]),
  };
}

const isBlack = (n: number) => [1, 3, 6, 8, 10].includes(n % 12);

export function keyboardSVG(chord: PianoChord, opts: { whiteWidth?: number } = {}): string {
  const all = [...(chord.bass !== null ? [chord.bass] : []), ...chord.notes];
  const lo = Math.floor(Math.min(...all) / 12) * 12;
  const hi = Math.max(Math.ceil((Math.max(...all) + 1) / 12) * 12, lo + 24) - 1;
  const ww = opts.whiteWidth || 12,
    wh = 56,
    bw = ww * 0.62,
    bh = 34;
  const whites: number[] = [];
  for (let n = lo; n <= hi; n++) if (!isBlack(n)) whites.push(n);
  const x: Record<number, number> = {};
  whites.forEach((n, i) => {
    x[n] = i * ww;
  });
  for (let n = lo; n <= hi; n++) if (isBlack(n)) x[n] = x[n - 1] + ww - bw / 2;
  const on = new Set(chord.notes);
  const isBass = (n: number) => n === chord.bass;
  let s = `<svg class="kbd" viewBox="0 0 ${whites.length * ww + 1} ${wh + 1}" width="100%" role="img" aria-label="Piano keys: ${chord.names.join(' ')}">`;
  for (const n of whites) {
    const cls = isBass(n) ? 'k w bass' : on.has(n) ? 'k w on' : 'k w';
    s += `<rect class="${cls}" x="${x[n] + 0.5}" y=".5" width="${ww}" height="${wh}" rx="1.5"/>`;
    if (n % 12 === 0) s += `<text class="cl" x="${x[n] + ww / 2 + 0.5}" y="${wh - 4}">C${n / 12 - 1}</text>`;
  }
  for (let n = lo; n <= hi; n++) {
    if (!isBlack(n)) continue;
    const cls = isBass(n) ? 'k b bass' : on.has(n) ? 'k b on' : 'k b';
    s += `<rect class="${cls}" x="${x[n] + 0.5}" y=".5" width="${bw}" height="${bh}" rx="1"/>`;
  }
  return s + '</svg>';
}
