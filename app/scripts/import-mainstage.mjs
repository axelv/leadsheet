#!/usr/bin/env node
// Local only: build the piano and guitar from MainStage's own sampled
// instruments, for playing on this Mac. Apple's license lets you play these
// samples, not redistribute them, so everything goes to app/local/, which git
// ignores and only the dev server serves (see vite.config.ts): no build or
// deploy ever contains it. Without app/local/ the app uses dsp/*.dsp.
//
//   pnpm import-mainstage
//
// It reads the Sampler (.exs) instruments' zone maps, cuts each zone out of
// the library's "consolidated" audio file (decoded with macOS's afconvert),
// and generates a Faust sampler (local/<instrument>/<instrument>.dsp) that
// picks the zone for each note and velocity, compiled like dsp/*.dsp.

import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(APP, 'local');
const INSTRUMENTS = '/Library/Application Support/Logic/Sampler Instruments';
// where the consolidated audio may live, besides the path the instrument names
const LIBRARIES = [
  '/Library/Application Support/Logic/EXS Factory Samples',
  join(homedir(), 'Music/Logic Pro Library.bundle/Samples'),
];

const INSTRUMENTS_TO_BUILD = [
  {
    name: 'piano',
    exs: join(INSTRUMENTS, '01 Acoustic Pianos/Steinway Piano 2.exs'),
    // the velocity layers V4 (60-89) and V5 (90-120); not the pedal-noise groups
    groups: (g) => !/pedal/i.test(g.name) && (g.vlo === 60 || g.vlo === 90),
    maxSeconds: 5,
    release: 0.25,
    voices: 16,
    reverb: 0.1,
  },
  {
    name: 'guitar',
    exs: join(INSTRUMENTS, '08 Guitars/Acoustic Guitar.exs'),
    // the six strings, plainly picked (not the muted, tapped or chord groups)
    groups: (g) => /^\d [A-G]_Main/.test(g.name.trim()),
    maxSeconds: 5,
    release: 0.12,
    voices: 12,
    reverb: 0.12,
  },
];

// ---------------------------------------------------------------- .exs files
// A sequence of chunks: a 84-byte header (signature, size, id, flags, magic,
// 64-byte name) then `size` bytes. The chunk type is in the signature's top byte.

function parseExs(path) {
  const d = readFileSync(path);
  const zones = [];
  const groups = [];
  const samples = [];
  for (let off = 0; off + 84 <= d.length; ) {
    const sig = d.readUInt32LE(off);
    const size = d.readUInt32LE(off + 4);
    const type = (sig >>> 24) & 0x0f;
    const name = d.toString('latin1', off + 20, off + 84).split('\0')[0];
    const b = off + 84;
    if (type === 1) {
      zones.push({
        name,
        root: d[b + 1],
        fine: d.readInt8(b + 2), // cents
        vol: d.readInt8(b + 4), // dB
        klo: d[b + 6],
        khi: d[b + 7],
        vlo: d[b + 9],
        vhi: d[b + 10],
        start: d.readInt32LE(b + 12), // frames into the sample file
        end: d.readInt32LE(b + 16),
        group: d.readInt32LE(off + 172),
        sample: d.readInt32LE(off + 176),
      });
    } else if (type === 2) {
      groups.push({ name, vol: d.readInt8(b), vlo: d[b + 5], vhi: d[b + 6] });
    } else if (type === 3) {
      const strings = d
        .toString('latin1', b, b + size)
        .split('\0')
        .filter((s) => s.length > 3);
      const dir = strings.find((s) => s.includes('/Library/'));
      const file = strings.find((s) => /\.(caf|aif|aiff|wav)$/i.test(s) && !s.includes('/'));
      samples.push({
        name,
        channels: d.readInt32LE(b + 16),
        dir: dir && dir.slice(dir.indexOf('/Library/')),
        file,
      });
    }
    off += 84 + size;
  }
  return { zones, groups, samples };
}

function findAudio(sample) {
  const candidates = [sample.dir && join(sample.dir, sample.file)];
  for (const lib of LIBRARIES) {
    try {
      candidates.push(execFileSync('find', [lib, '-name', sample.file, '-print', '-quit'], { encoding: 'utf8' }).trim());
    } catch {
      // library not installed
    }
  }
  const found = candidates.find((p) => p && existsSync(p));
  if (!found) throw new Error(`Can't find ${sample.file}: is MainStage's sound library installed?`);
  return found;
}

// ---------------------------------------------------------------- WAV files

/** The data chunk of a WAV file: where it starts, frame size and count. */
function wavData(path) {
  const fd = openSync(path, 'r');
  const head = Buffer.alloc(12);
  readSync(fd, head, 0, 12, 0);
  if (head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WAVE') throw new Error(`${path}: not a WAV file`);
  let pos = 12;
  let channels = 0;
  let bits = 0;
  let rate = 0;
  const h = Buffer.alloc(8);
  for (;;) {
    if (readSync(fd, h, 0, 8, pos) < 8) throw new Error(`${path}: no data chunk`);
    const id = h.toString('ascii', 0, 4);
    const size = h.readUInt32LE(4);
    if (id === 'fmt ') {
      const f = Buffer.alloc(16);
      readSync(fd, f, 0, 16, pos + 8);
      channels = f.readUInt16LE(2);
      rate = f.readUInt32LE(4);
      bits = f.readUInt16LE(14);
    } else if (id === 'data') {
      return { fd, offset: pos + 8, channels, rate, bytesPerFrame: (channels * bits) / 8 };
    }
    pos += 8 + size + (size & 1);
  }
}

function writeWav(path, pcm, channels, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'ascii');
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVEfmt ', 8, 'ascii');
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * channels * 2, 28);
  h.writeUInt16LE(channels * 2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36, 'ascii');
  h.writeUInt32LE(pcm.length, 40);
  writeFileSync(path, Buffer.concat([h, pcm]));
}

/** Frames start..end of the decoded file as 16-bit PCM, faded out over the last 60 ms. */
function slice(src, start, end) {
  const frames = end - start;
  const pcm = Buffer.alloc(frames * src.bytesPerFrame);
  readSync(src.fd, pcm, 0, pcm.length, src.offset + start * src.bytesPerFrame);
  const fade = Math.min(frames, Math.round(src.rate * 0.06));
  for (let i = 0; i < fade; i++) {
    const g = i / fade; // 0 at the very end
    const f = frames - 1 - i;
    for (let c = 0; c < src.channels; c++) {
      const at = (f * src.channels + c) * 2;
      pcm.writeInt16LE(Math.round(pcm.readInt16LE(at) * g), at);
    }
  }
  return pcm;
}

// ---------------------------------------------------------------- the Faust sampler

/**
 * part[layer * 128 + key]: the zone for every key of every velocity layer;
 * keys no zone covers take the zone of the nearest root in that layer.
 */
function keyTable(parts, layers) {
  const table = [];
  layers.forEach((layer, li) => {
    const inLayer = parts.filter((p) => p.layer === li);
    for (let key = 0; key < 128; key++) {
      const covering = inLayer.filter((p) => p.klo <= key && key <= p.khi);
      // several zones (the same note on another string): the one played lowest on the neck
      const pick = covering.sort((a, b) => b.open - a.open || a.root - b.root)[0] ?? [...inLayer].sort((a, b) => Math.abs(a.root - key) - Math.abs(b.root - key))[0];
      table.push(pick.index);
    }
  });
  return table;
}

function dspSource(inst, parts, layers, channels) {
  const fmt = (x) => (Number.isInteger(x) ? `${x}` : x.toFixed(4));
  const files = parts.map((p) => `'${p.file}'`).join(';');
  const thresholds = layers.slice(1).map((l) => `(vel >= ${l.vlo})`);
  const out =
    channels === 2
      ? 'note : *(env), *(env)'
      : 'note * env <: *(cos((pan + 1) * ma.PI / 4)), *(sin((pan + 1) * ma.PI / 4))';
  return `// Generated by scripts/import-mainstage.mjs from MainStage's
// "${basename(inst.exs)}": for playing on this Mac only, never to commit or deploy.

declare name "${inst.name}";
declare options "[nvoices:${inst.voices}]";
import("stdfaust.lib");

samples = soundfile("zones[url:{${files}}]", ${channels});

freq = hslider("freq", 440, 20, 5000, 0.01);
gain = hslider("gain", 0.5, 0, 1, 0.01);
gate = button("gate");

key = int(ba.hz2midikey(freq) + 0.5) : max(0) : min(127);
vel = gain * 127;
layer = ${thresholds.join(' + ') || '0'};
part = rdtable(waveform{${keyTable(parts, layers).join(',')}}, layer * 128 + key);
root = rdtable(waveform{${parts.map((p) => fmt(p.root + p.fine / 100)).join(',')}}, part) : ba.midikey2hz;
level = rdtable(waveform{${parts.map((p) => fmt(10 ** (p.db / 20))).join(',')}}, part) * (0.3 + 0.2 * gain); // the samples are loud: about 6 dB below full scale

note = so.sound(samples, part).play_interp(root, freq, level, gate, it.cubic);
env = en.asr(0, 1, ${inst.release}, gate);
pan = (key - 52) / 48 : max(-0.5) : min(0.5);
process = ${out};

effect = _, _ <: _, _, (re.zita_rev1_stereo(20, 200, 6000, 1.8, 1.4, 48000) : *(${inst.reverb}), *(${inst.reverb})) :> _, _;
`;
}

// ---------------------------------------------------------------- build

const faust2wasm = join(APP, 'node_modules/.bin/faust2wasm-ts');
const tmp = mkdtempSync(join(tmpdir(), 'mainstage-'));

try {
  for (const inst of INSTRUMENTS_TO_BUILD) {
    if (!existsSync(inst.exs)) {
      console.warn(`skipping the ${inst.name}: ${inst.exs} is not installed`);
      continue;
    }
    const { zones, groups, samples } = parseExs(inst.exs);
    const audio = findAudio(samples[0]);
    console.log(`${inst.name}: ${basename(inst.exs)} -> ${basename(audio)}`);

    const keep = groups.map((g, i) => ({ ...g, i, open: 0 })).filter(inst.groups);
    // the lowest key a group covers stands for its string's open note
    for (const g of keep) g.open = Math.min(...zones.filter((z) => z.group === g.i).map((z) => z.klo));
    const chosen = zones
      .filter((z) => z.sample === 0 && keep.some((g) => g.i === z.group))
      .map((z) => {
        const g = keep.find((k) => k.i === z.group);
        return { ...z, open: g.open, db: z.vol + g.vol, vlo: Math.max(z.vlo, g.vlo), vhi: Math.min(z.vhi, g.vhi) };
      });
    // velocity layers: the distinct velocity ranges, low to high
    const layers = [...new Map(chosen.map((z) => [`${z.vlo}-${z.vhi}`, { vlo: z.vlo, vhi: z.vhi }])).values()].sort((a, b) => a.vlo - b.vlo);
    if (chosen.length > 256) throw new Error(`${inst.name}: ${chosen.length} zones, Faust takes 256`);

    const wav = join(tmp, `${inst.name}.wav`);
    execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16', audio, wav]);
    const src = wavData(wav);

    const dir = join(OUT, inst.name);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    let bytes = 0;
    const parts = chosen.map((z, index) => {
      const file = `z${String(index).padStart(3, '0')}.wav`;
      const end = Math.min(z.end, z.start + Math.round(inst.maxSeconds * src.rate));
      const pcm = slice(src, z.start, end);
      writeWav(join(dir, file), pcm, src.channels, src.rate);
      bytes += pcm.length;
      return { ...z, index, file, layer: layers.findIndex((l) => l.vlo === z.vlo) };
    });
    closeSync(src.fd);
    rmSync(wav);

    const dsp = join(dir, `${inst.name}.dsp`);
    writeFileSync(dsp, dspSource(inst, parts, layers, src.channels));
    execFileSync(faust2wasm, [dsp, dir, '-poly', '-no-template'], { stdio: 'inherit' });
    console.log(`  ${parts.length} zones in ${layers.length} velocity layers, ${(bytes / 1e6).toFixed(1)} MB of audio\n`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
