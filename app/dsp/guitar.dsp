// Steel-string acoustic guitar: Faust's waveguide string (pm.guitar), one
// voice per string, through a resonant body and a small room. Releasing the
// note mutes the string with the palm. Compiled to public/faust/guitar by
// `pnpm dsp`; played by src/lib/sound.ts.

declare name "guitar";
declare options "[nvoices:12]";
import("stdfaust.lib");

freq = hslider("freq", 110, 40, 1400, 0.01);
gain = hslider("gain", 0.8, 0, 1, 0.01);
gate = button("gate");
// low strings to the left, high to the right
pan = (ba.hz2midikey(freq) - 52) / 24 : max(-1) : min(1);

string = pm.guitar(pm.f2l(freq), 0.85, gain, gate) * 2.2 * en.asr(0.0005, 1, 0.12, gate);

process = string <: *(cos((pan * 0.5 + 1) * ma.PI / 4)), *(sin((pan * 0.5 + 1) * ma.PI / 4));

// the body: air and top-plate resonances, a little less fizz; then a small room
body = fi.peak_eq(6, 105, 60) : fi.peak_eq(4, 210, 90) : fi.peak_eq(2, 2800, 2000) : fi.highshelf(1, -8, 6000);
effect = body, body <: _, _, (re.zita_rev1_stereo(20, 200, 6000, 1.8, 1.4, 48000) : *(0.18), *(0.18)) :> _, _;
