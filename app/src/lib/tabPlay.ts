// A drawn tab as notes in time, for playback (sound.ts plays them).
//
// Pitch: the labels give each string's note but not its octave. Note names over
// the tab ("A2" above the 2nd fret of the G string) settle it; else the strings
// are taken for a bass or a guitar by their number and names.
// Time: a tab has no exact rhythm. Each bar lasts four beats, and notes fall in
// it where they are typed. "96 bpm" or "tempo 96" in the tab or song sets the speed.

import { barColumns, pitchClass, type TabRow, type TabString } from './tab.ts';
import { parseNote } from './piano.ts';

export type TabScore = {
  instrument: 'guitar' | 'bass';
  /** In order of time; `at` and `hold` in seconds, `vel` 0..1. Guitar notes are without capo. */
  notes: { pitch: number; at: number; hold: number; vel: number }[];
  /** The bars: columns c0 to c1 of a row, played from t0 to t1. */
  bars: { row: number; c0: number; c1: number; t0: number; t1: number }[];
  length: number;
};

export const DEFAULT_TEMPO = 90;

/** "96 bpm", "tempo: 96", "♩ = 96" -> 96. */
export function tempoIn(text: string): number | null {
  const m = /(?:♩|\btempo\b|\bbpm\b)\s*[=:]?\s*(\d{2,3})\b|\b(\d{2,3})\s*bpm\b/i.exec(text);
  const bpm = m ? +(m[1] ?? m[2]) : 0;
  return bpm >= 30 && bpm <= 300 ? bpm : null;
}

const isFret = (s: string) => /^\d+$/.test(s);
const nearest = (pc: number, to: number) => to + ((((pc - to) % 12) + 18) % 12) - 6;

/** MIDI notes of the open strings, top line first; null when the labels don't tell. */
export function openStrings(row: TabRow): number[] | null {
  const { strings } = row;
  let labels = strings.map((s) => s.label);
  // no labels at all: the usual instrument with that many strings
  if (labels.every((l) => !l)) labels = ({ 4: 'GDAE', 5: 'GDAEB', 6: 'EBGDAE' }[labels.length] ?? '').split('');
  if (!labels.length || labels.some((l) => !l)) return null;
  const pcs = labels.map(pitchClass);
  const key = labels.join('').toUpperCase();
  let open: number[];
  if (key === 'EADGBE') open = [40, 45, 50, 55, 59, 64]; // written upside down
  else if (key === 'AECG') open = [69, 64, 60, 67]; // ukulele: the G string is high
  else {
    const bass = /^C?GDA/.test(key) && labels.length >= 4;
    let top: number;
    if (bass) top = key[0] === 'C' ? 48 : 43;
    else if (key === 'EADG') top = 76; // mandolin
    else if (labels.length >= 6) top = nearest(pcs[0], 64);
    else if (labels[0] === 'E' && labels.length === 1) top = 40;
    else {
      const near = [64, 59, 55, 50, 45].map((g) => nearest(pcs[0], g) - g);
      const best = near.reduce((b, d, i) => (Math.abs(d) < Math.abs(near[b]) ? i : b), 0);
      top = [64, 59, 55, 50, 45][best] + near[best];
    }
    // each next string is the nearest lower one with that name
    open = [top];
    for (const pc of pcs.slice(1)) {
      const prev = open[open.length - 1];
      open.push(prev - (((prev - pc + 11) % 12) + 1));
    }
  }
  // names with an octave, over a fret of that note, say which octave it really is
  const votes = new Map<number, number>();
  for (const line of [...row.above, ...row.below]) {
    if (line.kind !== 'notes') continue;
    for (const name of line.marks) {
      const pitch = parseNote(name.text);
      if (pitch === null) continue;
      strings.forEach((s, i) => {
        for (const f of s.marks) {
          const off = pitch - open[i] - +f.text;
          if (isFret(f.text) && Math.abs(f.col - name.col) <= 1 && off % 12 === 0) votes.set(off, (votes.get(off) ?? 0) + 1);
        }
      });
    }
  }
  const shift = [...votes].sort((x, y) => y[1] - x[1])[0]?.[0] ?? 0;
  return open.map((p) => p + shift);
}

// The row cut at its bar lines; a stretch outside them counts when something is played there.
function rowBars(strings: TabString[]): { c0: number; c1: number }[] {
  const start = Math.min(...strings.map((s) => s.start));
  const end = Math.max(...strings.map((s) => s.end));
  const cuts = [start - 1, ...barColumns(strings), end];
  const out: { c0: number; c1: number }[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const c0 = cuts[i] + 1;
    const c1 = cuts[i + 1];
    const played = strings.some((s) => s.marks.some((m) => m.col >= c0 && m.col < c1 && /^(\d+|x)$/i.test(m.text)));
    const inner = i > 0 && i + 2 < cuts.length;
    if (played || (inner && c1 - c0 >= 4)) out.push({ c0, c1 });
  }
  return out;
}

/** Seconds a stretch of `cols` columns lasts, a bar lasting `bar` seconds. */
function duration(cols: number, bar: number): number {
  if (cols > 32) return (cols / 16) * bar; // no bar lines: a column is a sixteenth
  return (Math.min(cols, 8) / 8) * bar; // a few columns are only part of a bar
}

/** The tab's notes in time; null when it has none, or its strings can't be told. */
export function scoreTab(rows: TabRow[], tempo = DEFAULT_TEMPO): TabScore | null {
  const bar = (4 * 60) / tempo;
  const tunings = rows.map(openStrings);
  // a row without note names is tuned like one with the same strings that has them
  const keyOf = (r: TabRow) => r.strings.map((s) => s.label).join(' ');
  const named = new Map<string, number[] | null>();
  rows.forEach((r, i) => {
    if ([...r.above, ...r.below].some((l) => l.kind === 'notes') && !named.has(keyOf(r))) named.set(keyOf(r), tunings[i]);
  });
  const bars: TabScore['bars'] = [];
  const notes: (TabScore['notes'][number] & { string: number; muted: boolean })[] = [];
  let t = 0;
  let bass = true;
  for (const [r, row] of rows.entries()) {
    const own = [...row.above, ...row.below].some((l) => l.kind === 'notes');
    const open = own ? tunings[r] : (named.get(keyOf(row)) ?? tunings[r]);
    if (!open) return null;
    bass &&= Math.max(...open) <= 48 && Math.min(...open) < 40;
    for (const { c0, c1 } of rowBars(row.strings)) {
      const length = duration(c1 - c0, bar);
      bars.push({ row: r, c0, c1, t0: t, t1: t + length });
      row.strings.forEach((s, i) => {
        s.marks.forEach((m, k) => {
          const muted = /^x$/i.test(m.text);
          if (m.col < c0 || m.col >= c1 || !(muted || isFret(m.text))) return;
          // "-12-" and "--9-" end in the same column: struck together
          const wide = m.text.length === 1 && row.strings.some((o) => o !== s && o.marks.some((n) => n.col === m.col - 1 && n.text.length === 2 && isFret(n.text)));
          const col = m.col - (wide ? 1 : 0);
          const before = s.marks[k - 1];
          const soft = before && before.col + before.text.length === m.col && /[hp/\\(]$/i.test(before.text);
          notes.push({
            pitch: open[i] + (muted ? 0 : +m.text),
            at: t + ((col - c0) / (c1 - c0)) * length,
            hold: 0,
            vel: muted ? 0.35 : soft ? 0.55 : 0.8,
            string: i,
            muted,
          });
        });
      });
      t += length;
    }
  }
  if (!notes.length) return null;
  notes.sort((x, y) => x.at - y.at || y.string - x.string);
  return {
    instrument: bass ? 'bass' : 'guitar',
    notes: notes.map(({ string, muted, ...n }, i) => {
      // a guitar string rings until it is played again, a bass note until the next one
      const next = notes.slice(i + 1).find((o) => o.at > n.at && (bass || o.string === string));
      return { ...n, hold: muted ? 0.06 : Math.min((next?.at ?? t) - n.at, 4) };
    }),
    bars,
    length: t,
  };
}
