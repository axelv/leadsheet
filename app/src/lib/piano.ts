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

/** A chord symbol read: its root, the intervals above it, an optional slash bass and how to spell notes. */
type Parsed = { rootPc: number; intervals: number[]; bassPc: number | null; spelling: string[] };

function parse(symbol: string): Parsed | null {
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
  const intervals = [0, third, fifth, seventh, ...adds].filter((v): v is number => v !== null && v !== undefined);
  // flat keys: F B♭ E♭ A♭ D♭ G♭ major, D G C F B♭ E♭ minor
  const flatKey = acc === 'b' || (acc !== '#' && (minor ? [2, 7, 0, 5] : [5]).includes(rootPc));
  return {
    rootPc,
    intervals: [...new Set(intervals)].sort((a, b) => a - b),
    bassPc: bassLetter ? pitchClass(bassLetter, bassAcc) : null,
    spelling: flatKey ? FLAT : SHARP,
  };
}

const named = (notes: number[], bass: number | null, spelling: string[]): PianoChord => ({
  notes,
  bass,
  names: [...(bass !== null ? [bass] : []), ...notes].map((n) => spelling[n % 12]),
});

/** Root position from C3: MIDI notes (ascending), an optional bass note and note names; null when the symbol isn't understood. */
export function chordNotes(symbol: string): PianoChord | null {
  const p = parse(symbol);
  if (!p) return null;
  const rootMidi = 48 + p.rootPc; // root in the octave starting at C3
  const bass = p.bassPc === null ? null : rootMidi - ((p.rootPc - p.bassPc + 12) % 12 || 12);
  return named(
    p.intervals.map((i) => rootMidi + i),
    bass,
    p.spelling,
  );
}

// ------------------------------------------------------------------ voicing
//
// How a pianist plays a chord: the left hand plays the bass (the root, or the
// note after the slash) low, the right hand plays the chord tones in close
// position under a top note, the lead tone. The top note is written in a
// ```piano block, or else chosen as close as it can be to the previous chord's.

const BASS_LOW = 40; // E2: the left hand plays the bass in E2..D♯3
const TOP_LOW = 62; // D4 .. D5: where a chosen top note may go
const TOP_HIGH = 74;
const TOP_FIRST = 67; // G4: the first chord's top note goes as near here as it can

/** "C4" -> 60, "Bb3" -> 58, "F#5" -> 78; null when it isn't a note with an octave. */
export function parseNote(s: string): number | null {
  const m = /^([A-G])([#b♯♭]?)(-?\d)$/.exec(s);
  if (!m) return null;
  const off = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  return (+m[3] + 1) * 12 + PC[m[1]] + off;
}

/** A ```piano line: the top note to voice the chord under, or every note to play. */
export type PianoSpec = { name: string; top: number } | { name: string; notes: number[] };

/** A lead note; without an octave ("F#") it is the one in D4..D5, for D the one nearest `near`. */
function parseTop(s: string, near: number): number | null {
  const exact = parseNote(s);
  if (exact !== null) return exact;
  const pitch = parseNote(`${s}4`);
  if (pitch === null) return null;
  const inRange = [pitch - 12, pitch, pitch + 12].filter((n) => n >= TOP_LOW && n <= TOP_HIGH);
  return inRange.reduce((a, b) => (Math.abs(b - near) < Math.abs(a - near) ? b : a));
}

/**
 * ```piano blocks, one chord a line:
 *
 *   Am7      top E5           the chord voiced under E5
 *   D7       top F#           the same, the octave chosen near the line before (D4 to D5)
 *   Cmaj7    E3 G3 B3 C4      exactly these notes
 *
 * Lines that are neither (a comment, a header) are ignored.
 */
export function parsePianoBlock(text: string): PianoSpec[] {
  const specs: PianoSpec[] = [];
  let prevTop = TOP_FIRST;
  for (const line of text.split('\n')) {
    const toks = line.trim().split(/\s+/);
    if (toks.length >= 3 && /^top:?$/i.test(toks[toks.length - 2])) {
      const top = parseTop(toks[toks.length - 1], prevTop);
      const name = toks.slice(0, -2).join(' ').replace(/:$/, '');
      if (top !== null && name) {
        specs.push({ name, top });
        prevTop = top;
      }
      continue;
    }
    let i = toks.length;
    while (i > 1 && parseNote(toks[i - 1]) !== null) i--;
    if (toks.length - i >= 2) {
      const notes = toks.slice(i).map((t) => parseNote(t)!).sort((a, b) => a - b);
      specs.push({ name: toks.slice(0, i).join(' ').replace(/:$/, ''), notes });
    }
  }
  return specs;
}

const RIGHT_HAND = 4; // notes at most, the top note included
// chord tones the right hand leaves out first when it has too many: fifth, root, 11, 9
const DROP = [7, 0, 17, 14];

/**
 * The right hand's pitch classes: the chord tones without the bass note, at
 * most four with the top note (`topPc`, kept even when it isn't a chord tone).
 */
function rightHand(p: Parsed, topPc: number | null = null): number[] {
  const bassPc = p.bassPc ?? p.rootPc;
  const pc = (i: number) => (p.rootPc + i) % 12;
  let iv = p.intervals.filter((i) => pc(i) !== bassPc && pc(i) !== topPc);
  const room = topPc === null ? RIGHT_HAND : RIGHT_HAND - 1;
  for (const d of DROP) if (iv.length > room) iv = iv.filter((i) => i !== d);
  iv = iv.slice(0, room); // still too many: keep the 3rd and 7th, which sort first, over the extensions
  const pcs = [...new Set(iv.map(pc))];
  if (topPc !== null) pcs.push(topPc);
  // a chord that is only its bass note (or root and fifth) keeps something for the right hand
  return pcs.length ? pcs : [...new Set(p.intervals.map(pc))];
}

/**
 * A chord voiced by hand: bass low, the other chord tones in close position under `top`.
 * Without `top`, the top note is the chord tone in D4..D5 nearest `prevTop`
 * (the previous chord's top note), so the lead line moves as little as it can.
 */
export function voiceChord(symbol: string, top: number | null, prevTop: number | null = null): PianoChord | null {
  const p = parse(symbol);
  if (!p) return null;
  const bass = BASS_LOW + (((p.bassPc ?? p.rootPc) - BASS_LOW + 120) % 12);
  const pcs = rightHand(p, top === null ? null : top % 12);
  if (top === null) {
    const aim = prevTop ?? TOP_FIRST;
    let best: number | null = null;
    for (let n = TOP_LOW; n <= TOP_HIGH; n++) {
      if (!pcs.includes(n % 12)) continue;
      // nearest the previous top; between two as near, the one nearer the middle of the range
      if (best === null || Math.abs(n - aim) < Math.abs(best - aim) || (Math.abs(n - aim) === Math.abs(best - aim) && Math.abs(n - TOP_FIRST) < Math.abs(best - TOP_FIRST))) best = n;
    }
    if (best === null) return null;
    top = best;
  }
  const t = top;
  const under = pcs.filter((pc) => pc !== t % 12).map((pc) => t - ((t - pc + 120) % 12 || 12));
  return named([...under.sort((a, b) => a - b), t], bass, p.spelling);
}

/** Exactly the notes given, spelled for the chord when it can be read. */
export function fixedVoicing(symbol: string, notes: number[]): PianoChord {
  return named([...notes].sort((a, b) => a - b), null, parse(symbol)?.spelling ?? SHARP);
}

/** A chord voiced as a ```piano line says; `concert` and `capo` as in voiceSong. */
export function voiceSpec(concert: string, spec: PianoSpec, capo = 0): PianoChord | null {
  return 'notes' in spec ? fixedVoicing(concert, spec.notes.map((n) => n + capo)) : voiceChord(concert, spec.top + capo);
}

/**
 * Voicings for a song's chords, in the order they first appear, by key.
 * `concert` is the chord as it sounds; a spec is written for the chord as
 * written, so its notes move up `capo` semitones with it.
 */
export function voiceSong(chords: { key: string; concert: string; spec?: PianoSpec }[], capo = 0): Map<string, PianoChord | null> {
  const out = new Map<string, PianoChord | null>();
  let prevTop: number | null = null;
  for (const c of chords) {
    const v: PianoChord | null = c.spec ? voiceSpec(c.concert, c.spec, capo) : voiceChord(c.concert, null, prevTop);
    if (v) prevTop = v.notes[v.notes.length - 1];
    out.set(c.key, v);
  }
  return out;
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
  const top = chord.notes[chord.notes.length - 1];
  const isBass = (n: number) => n === chord.bass;
  const onCls = (n: number) => (n === top ? 'on top' : 'on');
  let s = `<svg class="kbd" viewBox="0 0 ${whites.length * ww + 1} ${wh + 1}" width="100%" role="img" aria-label="Piano keys: ${chord.names.join(' ')}">`;
  for (const n of whites) {
    const cls = isBass(n) ? 'k w bass' : on.has(n) ? `k w ${onCls(n)}` : 'k w';
    s += `<rect class="${cls}" x="${x[n] + 0.5}" y=".5" width="${ww}" height="${wh}" rx="1.5"/>`;
    if (n % 12 === 0) s += `<text class="cl" x="${x[n] + ww / 2 + 0.5}" y="${wh - 4}">C${n / 12 - 1}</text>`;
  }
  for (let n = lo; n <= hi; n++) {
    if (!isBlack(n)) continue;
    const cls = isBass(n) ? 'k b bass' : on.has(n) ? `k b ${onCls(n)}` : 'k b';
    s += `<rect class="${cls}" x="${x[n] + 0.5}" y=".5" width="${bw}" height="${bh}" rx="1"/>`;
  }
  return s + '</svg>';
}
