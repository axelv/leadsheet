// Play chords on the Faust instruments in dsp/: piano.dsp (a sampled piano) and
// guitar.dsp (a waveguide steel-string guitar), and tabs on the guitar or
// bass.dsp (a plucked bass string). `pnpm dsp` compiles them to
// WebAssembly in public/faust/; here they run as polyphonic AudioWorklet nodes.
// The samples a .dsp reads with `soundfile` are bundled in
// public/samples/<instrument>/. In the dev server, instruments built from
// MainStage's samples by `pnpm import-mainstage` (served from app/local/, never
// built or deployed) take their place when present; elsewhere, "my sounds"
// from the sounds bucket do (see mysounds.ts). The built-in instrument plays
// until the preferred one has loaded. A new chord releases the notes of the
// one still ringing.

import type { FaustDspMeta, FaustPolyAudioWorkletNode, FaustPolyScriptProcessorNode } from '@grame/faustwasm';
import { createSignal } from 'solid-js';
import { transpose } from './chords';
import type { Frets } from './guitar';
import { fetchSound, mySoundsWanted } from './mysounds';
import { chordNotes, type PianoChord } from './piano';
import type { TabScore } from './tabPlay';

/** Open strings, low E to high e, as MIDI notes. */
export const TUNING = [40, 45, 50, 55, 59, 64];

type Instrument = 'piano' | 'guitar' | 'bass';
type PolyNode = FaustPolyAudioWorkletNode | FaustPolyScriptProcessorNode;

const BASE = import.meta.env.BASE_URL;

async function ok(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res;
}

/** Where an instrument's compiled DSP and its samples come from. */
type Source = { id: 'local' | 'mine' | 'builtin'; dsp(file: string): Promise<Response>; sample(file: string): Promise<Response> };

const builtin = (inst: Instrument): Source => ({
  id: 'builtin',
  dsp: (f) => ok(`${BASE}faust/${inst}/${f}`),
  sample: (f) => ok(`${BASE}samples/${inst}/${f}`),
});
const local = (inst: Instrument): Source => ({
  id: 'local',
  dsp: (f) => ok(`${BASE}local/${inst}/${f}`),
  sample: (f) => ok(`${BASE}local/${inst}/${f}`),
});
const mine = (inst: Instrument): Source => ({
  id: 'mine',
  dsp: (f) => fetchSound(`${inst}/${f}`),
  sample: (f) => fetchSound(`${inst}/${f}`),
});

/** Whether the dev server has a MainStage build of this instrument in app/local/. */
const localChecks = new Map<Instrument, Promise<boolean>>();
function hasLocal(inst: Instrument): Promise<boolean> {
  if (!import.meta.env.DEV) return Promise.resolve(false);
  let p = localChecks.get(inst);
  if (!p) {
    p = fetch(`${BASE}local/${inst}/dsp-meta.json`, { method: 'HEAD' })
      .then((res) => res.ok && !!res.headers.get('content-type')?.includes('json'))
      .catch(() => false);
    localChecks.set(inst, p);
  }
  return p;
}

/** The source to prefer over the built-in instrument, if any. */
async function preferred(inst: Instrument): Promise<Source | null> {
  if (inst === 'bass') return null; // only built in
  if (await hasLocal(inst)) return local(inst);
  if (wantsMine) return mine(inst);
  return null;
}

/** The compiled instrument and its samples, fetched once (needs no AudioContext, so it can happen early). */
async function fetchModules(src: Source) {
  const faust = import('@grame/faustwasm');
  const wasm = async (f: string) => WebAssembly.compile(await (await src.dsp(f)).arrayBuffer());
  const json = async (f: string): Promise<FaustDspMeta> => (await src.dsp(f)).json();
  const dspMeta = json('dsp-meta.json');
  // the files the DSP's `soundfile`s name, by name
  const samples = Promise.all([faust, dspMeta]).then(([{ SoundfileReader }, meta]) =>
    Promise.all(Object.keys(SoundfileReader.findSoundfilesFromMeta(meta)).map(async (name) => [name, await (await src.sample(name)).arrayBuffer()] as const)),
  );
  return Promise.all([
    faust,
    wasm('dsp-module.wasm'),
    dspMeta,
    wasm('mixer-module.wasm'),
    wasm('effect-module.wasm'),
    json('effect-meta.json'),
    samples,
  ]);
}

/** Decode the samples for the DSP (a copy each: decoding takes over the buffer). */
async function decodeSamples(ac: AudioContext, samples: (readonly [string, ArrayBuffer])[]) {
  const decoded = await Promise.all(
    samples.map(async ([name, data]) => {
      const buf = await ac.decodeAudioData(data.slice(0));
      const audio = { sampleRate: buf.sampleRate, audioBuffer: Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c)) };
      return [name, audio] as const;
    }),
  );
  return Object.fromEntries(decoded);
}

const keyOf = (inst: Instrument, src: Source) => `${src.id}/${inst}`;
const modules = new Map<string, ReturnType<typeof fetchModules>>();
/** Instruments whose files have all arrived. */
const fetched = new Set<string>();
function getModules(inst: Instrument, src: Source) {
  const key = keyOf(inst, src);
  let p = modules.get(key);
  if (!p) {
    p = fetchModules(src);
    p.then(
      () => fetched.add(key),
      () => modules.delete(key), // try again next time
    );
    modules.set(key, p);
  }
  return p;
}

// ------------------------------------------------------------------ my sounds

const wantsMine = mySoundsWanted();
export type MySoundsState = 'off' | 'loading' | 'ready' | 'error';
const [mySoundsState, setMySoundsState] = createSignal<MySoundsState>(wantsMine ? 'loading' : 'off');
const [mySoundsError, setMySoundsError] = createSignal('');
/** Whether "my sounds" are on in this browser, and how far they've loaded. */
export { mySoundsError, mySoundsState };

/** Fetch "my sounds" (again, after an error). */
export async function loadMySounds() {
  if (!wantsMine) return;
  setMySoundsError('');
  setMySoundsState('loading');
  try {
    await Promise.all([getModules('piano', mine('piano')), getModules('guitar', mine('guitar'))]);
    setMySoundsState('ready');
  } catch (e) {
    setMySoundsError(e instanceof Error ? e.message : String(e));
    setMySoundsState('error');
  }
}

/** Fetch and compile the instruments ahead of the first click. */
export function preload() {
  for (const inst of ['piano', 'guitar'] as const) {
    getModules(inst, builtin(inst)).catch(() => {});
    void hasLocal(inst).then((yes) => {
      if (yes) getModules(inst, local(inst)).catch(() => {});
    });
  }
  getModules('bass', builtin('bass')).catch(() => {});
  void loadMySounds();
}

// ---------------------------------------------------------------- the nodes

let ctx: AudioContext | null = null;
let out: AudioNode;

function audio(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.connect(ctx.destination);
    out = comp;
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

async function createNode(ac: AudioContext, inst: Instrument, src: Source): Promise<PolyNode> {
  const [{ FaustPolyDspGenerator }, dspModule, dspMeta, mixerModule, effectModule, effectMeta, samples] = await getModules(inst, src);
  const soundfiles = await decodeSamples(ac, samples);
  const options = dspMeta.meta?.find((m) => 'options' in m)?.options ?? '';
  const voices = Number(/\[nvoices:(\d+)\]/.exec(options)?.[1] ?? 12);
  const create = (sp: boolean) =>
    new FaustPolyDspGenerator().createNode(
      ac,
      voices,
      inst,
      { module: dspModule, json: JSON.stringify(dspMeta), soundfiles },
      mixerModule,
      { module: effectModule, json: JSON.stringify(effectMeta), soundfiles: {} },
      sp,
    );
  // AudioWorklet first; the older ScriptProcessor where worklets fail
  let node: PolyNode | null;
  try {
    node = await create(false);
  } catch {
    node = await create(true);
  }
  if (!node) throw new Error(`Couldn't start the ${inst}`);
  node.connect(out);
  return node;
}

const nodes = new Map<string, Promise<PolyNode>>();
function nodeFor(ac: AudioContext, inst: Instrument, src: Source): Promise<PolyNode> {
  const key = keyOf(inst, src);
  let p = nodes.get(key);
  if (!p) {
    p = createNode(ac, inst, src);
    p.catch(() => nodes.delete(key)); // try again on the next click
    nodes.set(key, p);
  }
  return p;
}

/**
 * The instrument to play now: the preferred one (local, then "my sounds") once
 * its files have arrived, else the built-in one while those keep loading.
 */
async function instrument(inst: Instrument): Promise<PolyNode> {
  const ac = audio();
  const better = await preferred(inst);
  if (better) {
    if (fetched.has(keyOf(inst, better))) {
      try {
        return await nodeFor(ac, inst, better);
      } catch (e) {
        console.warn(`Couldn't start the ${better.id} ${inst}, using the built-in one:`, e);
      }
    } else {
      getModules(inst, better).catch(() => {});
    }
  }
  return nodeFor(ac, inst, builtin(inst));
}

/** Notes still sounding, to release when the next chord starts. */
let held: { node: PolyNode; pitch: number }[] = [];
let releaseTimer: ReturnType<typeof setTimeout> | undefined;
/** Bumped on every play, so a chord still loading doesn't sound after a newer one. */
let playId = 0;

function releaseAll() {
  clearTimeout(releaseTimer);
  for (const { node, pitch } of held) node.keyOff(0, pitch, 0);
  held = [];
}

/** Notes as [MIDI pitch, delay in s, velocity 0..1], let go after `hold` seconds. */
type Note = [number, number, number];

async function play(inst: Instrument, notes: Note[], hold: number) {
  stopTab();
  const id = ++playId;
  let node: PolyNode;
  try {
    node = await instrument(inst);
  } catch (e) {
    console.warn(`Couldn't play the ${inst}:`, e);
    return;
  }
  if (id !== playId) return;
  releaseAll();
  const t0 = node.context.currentTime + 0.03;
  for (const [pitch, delay, vel] of notes) {
    node.keyOn(0, pitch, Math.round(Math.max(1, Math.min(127, vel * 127))), t0 + delay);
    held.push({ node, pitch });
  }
  releaseTimer = setTimeout(releaseAll, (hold + 0.03) * 1000);
}

let endTab: (() => void) | null = null;
/** Stop the tab that is playing, if any. */
export function stopTab() {
  endTab?.();
}

/**
 * Play a tab, `capo` frets up. `onTime` gets the time in the tab, in seconds, on
 * every frame; `onEnd` is called once, when it ends or something else plays.
 */
export async function playTab(score: TabScore, capo: number, onTime: (t: number) => void, onEnd: () => void) {
  stopTab();
  const id = ++playId;
  let timer: ReturnType<typeof setInterval> | undefined;
  let frame = 0;
  const end = () => {
    if (endTab !== end) return;
    endTab = null;
    clearInterval(timer);
    cancelAnimationFrame(frame);
    if (id === playId) {
      playId++; // in case the instrument is still loading
      releaseAll();
    }
    onEnd();
  };
  endTab = end;
  let node: PolyNode;
  try {
    node = await instrument(score.instrument);
  } catch (e) {
    console.warn(`Couldn't play the ${score.instrument}:`, e);
    end();
    return;
  }
  if (id !== playId) return;
  releaseAll();
  const t0 = node.context.currentTime + 0.1;
  const offs: { pitch: number; at: number }[] = [];
  let next = 0;
  // notes are handed over just before they sound, so that stopping is immediate
  const tick = () => {
    const now = node.context.currentTime - t0;
    const until = now + 0.2;
    for (;;) {
      offs.sort((a, b) => a.at - b.at);
      const note = score.notes[next];
      const off = offs[0];
      if (off && off.at < until && (!note || off.at <= note.at)) {
        node.keyOff(0, off.pitch, 0, t0 + off.at);
        offs.shift();
        held.splice(held.findIndex((h) => h.pitch === off.pitch), 1);
      } else if (note && note.at < until) {
        const pitch = note.pitch + capo;
        node.keyOn(0, pitch, Math.round(note.vel * 127), t0 + note.at);
        held.push({ node, pitch });
        // let go a hair early, so a repeated note is struck again
        offs.push({ pitch, at: note.at + Math.max(0.03, note.hold - 0.01) });
        next++;
      } else break;
    }
    if (now > score.length) end();
  };
  const draw = () => {
    onTime(Math.max(0, node.context.currentTime - t0));
    frame = requestAnimationFrame(draw);
  };
  timer = setInterval(tick, 50);
  tick();
  draw();
}

/** Piano notes (MIDI) struck together; the bass note, if any, a hair earlier. */
export function playPiano(notes: number[], bass: number | null = null) {
  const all = [...(bass !== null ? [bass] : []), ...notes];
  // a human hand: notes land within a few ms, not all at the same loudness
  const struck = all.map((n, i): Note => [n, (bass !== null && i > 0 ? 0.018 : 0) + Math.random() * 0.008, 0.7 + Math.random() * 0.12]);
  void play('piano', struck, 4);
}

/** A guitar shape (frets low E to high e, null = muted) strummed down, `capo` frets up. */
export function playGuitar(frets: Frets, capo = 0) {
  const strings = frets.flatMap((f, i) => (f === null ? [] : [TUNING[i] + capo + f]));
  // a downstroke: speeds up a little across the strings, the first strings hit a bit harder
  const strum = strings.map((n, k): Note => [n, k * 0.026 - k * k * 0.0012 + Math.random() * 0.006, 0.85 - k * 0.035 + Math.random() * 0.06]);
  void play('guitar', strum, 6);
}

/**
 * Play a chord as written in the song: on guitar when there is a shape for it
 * and `guitar` is preferred, else on piano, as `piano` voices it when given.
 * `songCapo` makes it sound at concert pitch.
 * Returns false when the chord can't be played.
 */
export function playChord(
  chord: string,
  songCapo: number,
  shape: Frets | undefined,
  guitar: boolean,
  piano?: PianoChord | null,
): boolean {
  if (guitar && shape) {
    playGuitar(shape, songCapo);
    return true;
  }
  const c = piano !== undefined ? piano : chordNotes(transpose(chord, songCapo));
  if (!c) return false;
  playPiano(c.notes, c.bass);
  return true;
}
