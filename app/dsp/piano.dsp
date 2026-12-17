// Sampled piano, after Stéphane Letz's faust-sampler piano.dsp
// (https://github.com/sletz/faust-sampler, commit 510d934): its four piano
// samples, read with cubic interpolation through soundfiles.lib, and its
// Freeverb room. Changed from the original, which always reads the C5 sample
// as if it were A4 and only plays 440-880 Hz:
// - each note reads the nearest sample (C5 G5 C6 G6), tuned to its real pitch,
//   over the whole keyboard (chord notes sit below the samples and are slowed down);
// - releasing the key fades the note out like a damper;
// - low notes to the left, high to the right.
// The samples are bundled in public/samples/piano (converted from the
// original .ogg files to WAV, which every browser decodes); src/lib/sound.ts
// loads them from there.
// Compiled to public/faust/piano by `pnpm dsp`; played by src/lib/sound.ts.

declare name "piano";
declare options "[nvoices:16]";
import("stdfaust.lib");

piano = soundfile("files[url:{'piano-C5.wav';'piano-G5.wav';'piano-C6.wav';'piano-G6.wav'}]", 1);

// at true pitch: the samples start at C5, so chords (voiced from C3) are
// played from them slowed down, which sounds a little darker
freq = hslider("freq", 440, 20, 4200, 0.01);
gain = hslider("gain", 0.5, 0, 1, 0.01);
gate = button("gate");

// the sample nearest the note, and the pitch it was recorded at (C5 G5 C6 G6)
key = ba.hz2midikey(freq);
part = (key > 75.5) + (key > 81.5) + (key > 87.5);
root = ba.selectn(4, part, 72, 79, 84, 91) : ba.midikey2hz;

note = so.sound(piano, part).play_interp(root, freq, gain, gate, it.cubic)
    * en.asr(0, 1, 0.25, gate);

pan = (key - 60) / 40 : max(-0.5) : min(0.5);
process = note <: *(cos((pan + 1) * ma.PI / 4)), *(sin((pan + 1) * ma.PI / 4));

effect = dm.freeverb_demo;
