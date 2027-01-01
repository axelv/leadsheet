import { For, Show } from 'solid-js';
import { chordKey, transpose } from '../lib/chords';
import { diagramSVG, shiftFrets, type Frets } from '../lib/guitar';
import { keyboardSVG, type PianoChord } from '../lib/piano';
import { playGuitar, playPiano } from '../lib/sound';
import { ChordName } from './ChordName';
import { Markup } from './Markup';

type Props = {
  /** The chord as written in the song. */
  chord: string;
  /** Song capo minus chosen capo: how far to move the shape you play. */
  shift: number;
  /** The capo the song is written for: the piano plays the sounding chord. */
  songCapo: number;
  /** Whether a capo other than "none" is chosen. */
  capoOn: boolean;
  shape: Frets | undefined;
  /** The shape is the usual one for the chord, not one from the song. */
  standardShape?: boolean;
  /** How the piano plays it, at sounding pitch; null when it can't be worked out. */
  piano: PianoChord | null;
  /** Sections that play it another way, with what they play. */
  sections: { titles: string; piano: PianoChord }[];
  active: boolean;
  onHover: (key: string | null) => void;
};

/** One chord in the side panel: its name, piano keys and guitar box. */
export function ChordCard(props: Props) {
  const concert = () => transpose(props.chord, props.songCapo); // what it sounds like
  const piano = () => props.piano;
  const frets = () => (props.shape ? shiftFrets(props.shape, props.shift) : undefined);

  return (
    <div
      class={['pc', { 'has-guitar': !!props.shape, active: props.active }]}
      data-chord={chordKey(props.chord)}
      onMouseEnter={() => props.onHover(chordKey(props.chord))}
      onMouseLeave={() => props.onHover(null)}
    >
      <div class="top">
        <span class="ch">
          <ChordName chord={transpose(props.chord, props.shift)} />
        </span>
        <span class="notes">
          <Show when={piano()}>{(c) => <Notes chord={c()} />}</Show>
        </span>
      </div>
      <Show when={props.capoOn && piano()}>
        <div class="sounds">
          Sounds as <ChordName chord={concert()} /> (piano)
        </div>
      </Show>
      <Show when={piano()} fallback={<div class="unknown">Can’t work out this chord.</div>}>
        {(c) => (
          <div class="instr">
            <Markup class="kbdwrap" html={keyboardSVG(c())} />
            <PlayButton label="Play on piano" onPlay={() => playPiano(c().notes, c().bass)} />
          </div>
        )}
      </Show>
      <For each={props.sections}>
        {(s) => (
          <div class="secv">
            <div class="sectop">
              <span>{s.titles}</span>
              <span class="notes">
                <Notes chord={s.piano} />
              </span>
            </div>
            <div class="instr">
              <Markup class="kbdwrap" html={keyboardSVG(s.piano)} />
              <PlayButton label={`Play on piano, as in ${s.titles}`} onPlay={() => playPiano(s.piano.notes, s.piano.bass)} />
            </div>
          </div>
        )}
      </For>
      <Show when={frets() !== undefined}>
        <Show when={frets()} fallback={<div class="gwrap unplayable">This shape doesn’t fit below the capo.</div>}>
          {(f) => (
            <div class="gwrap">
              <Markup html={diagramSVG(f())} />
              <Show when={props.standardShape}>
                <span class="std" title="The song gives no shape for this chord">usual shape</span>
              </Show>
              <PlayButton label="Play on guitar" onPlay={() => playGuitar(props.shape!, props.songCapo)} />
            </div>
          )}
        </Show>
      </Show>
    </div>
  );
}

/** The notes of a voicing, low to high, the bass and the top note marked. */
function Notes(props: { chord: PianoChord }) {
  return (
    <>
      <Show when={props.chord.bass !== null}>
        <span class="bassnote">{props.chord.names[0]}</span> /{' '}
      </Show>
      {props.chord.names
        .slice(props.chord.bass !== null ? 1 : 0, -1)
        .map((n) => `${n} `)
        .join('')}
      <span class="topnote" title="Top note">
        {props.chord.names[props.chord.names.length - 1]}
      </span>
    </>
  );
}

function PlayButton(props: { label: string; onPlay: () => void }) {
  return (
    <button type="button" class="play" aria-label={props.label} title={props.label} onClick={() => props.onPlay()}>
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        <path d="M3 1.5v9l7.5-4.5z" fill="currentColor" />
      </svg>
    </button>
  );
}
