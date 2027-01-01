// Electric bass: a plucked string as a feedback delay line, one voice per
// string, down to the low B of a five-string (31 Hz), which is below what
// guitar.dsp can play. Releasing the note damps the string. Compiled to
// public/faust/bass by `pnpm dsp`; played by src/lib/sound.ts.

declare name "bass";
declare options "[nvoices:8]";
import("stdfaust.lib");

freq = hslider("freq", 55, 25, 500, 0.01);
gain = hslider("gain", 0.8, 0, 1, 0.01);
gate = button("gate");

period = ma.SR / freq;
// a short, soft pluck, a fifth of the way along the string
pulse = en.ar(0.0008, 0.0014, gate) * gain;
pluck = pulse - (pulse : de.fdelay(2048, period * 0.2));

// each trip along the string loses some treble (a one-pole filter) and a little level
a = 0.7;
keep = pow(0.001, 1 / (freq * 5)) * (0.9 + 0.1 * gate);
damp = *(1 - a) : fi.pole(a) : *(keep);
// the filter and the feedback loop delay the string too: leave that out to stay in tune
string = pluck : (+ : de.fdelay4(8192, period - 1 - a / (1 - a))) ~ damp;

process = string * en.asr(0.0005, 1, 0.07, gate) * 0.5 <: _, _;

// pickup and amp: fuller lows, no fizz
amp = fi.peak_eq(3, 90, 80) : fi.peak_eq(2, 700, 500) : fi.lowpass(2, 3500);
effect = amp, amp;
