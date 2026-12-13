import { Show } from 'solid-js';
import { chordParts } from '../lib/chords';

/** A typeset chord name: F♯m<sup>7</sup>/C♯. Text that isn't a chord shows as is. */
export function ChordName(props: { chord: string }) {
  const parts = () => chordParts(props.chord);
  return (
    <Show when={parts()} fallback={props.chord}>
      {(p) => (
        <>
          {p().root}
          {p().minor ? 'm' : ''}
          <Show when={p().ext}>
            <sup>{p().ext}</sup>
          </Show>
          <Show when={p().bass}>/{p().bass}</Show>
        </>
      )}
    </Show>
  );
}
