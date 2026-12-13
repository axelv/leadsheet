import { For, Show } from 'solid-js';
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectLabel, SelectTrigger, SelectValue } from '@ui-sdk/solid/select';
import { Switch, SwitchThumb } from '@ui-sdk/solid/switch';
import { chordKey } from '../lib/chords';
import type { Song } from '../lib/song';
import type { View, ViewKey } from '../lib/view';
import { ChordCard } from './ChordCard';

type Props = {
  song: Song;
  capo: number;
  onCapoChange: (capo: number) => void;
  view: View;
  onViewChange: (key: ViewKey, on: boolean) => void;
  activeChord: string | null;
  onChordHover: (key: string | null) => void;
};

const TOGGLES: [ViewKey, string][] = [
  ['lyricchords', 'Chords in lyrics'],
  ['tabs', 'Tabs'],
  ['guitar', 'Guitar chords'],
  ['piano', 'Piano'],
];

/** The side panel: capo, view switches, and a card per chord in the song. */
export function ChordPanel(props: Props) {
  const capoItems = () =>
    Array.from({ length: 10 }, (_, i) => ({
      value: String(i),
      label: (i === 0 ? 'none' : String(i)) + (i === props.song.capo ? ' (song)' : ''),
    }));

  return (
    <aside class="panel" aria-label="Chords and view settings">
      <section class="ctl">
        <Select
          items={capoItems()}
          value={String(props.capo)}
          onValueChange={(v) => {
            if (v !== null) props.onCapoChange(Number(v));
          }}
        >
          <div class="row">
            <SelectLabel class="title">Capo</SelectLabel>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
          </div>
          <SelectContent>
            <For each={capoItems()}>
              {(item) => (
                <SelectItem value={item.value}>
                  {item.label}
                  <SelectItemIndicator />
                </SelectItem>
              )}
            </For>
          </SelectContent>
        </Select>
        <p class="hint">Changes how chords are shown, not the song file.</p>
      </section>

      <section class="ctl">
        <h3>Show</h3>
        <div class="toggles" role="group" aria-label="Show">
          <For each={TOGGLES}>
            {([key, label]) => (
              <label data-slot="label">
                {label}
                <Switch checked={props.view[key]} onCheckedChange={(on) => props.onViewChange(key, on)}>
                  <SwitchThumb />
                </Switch>
              </label>
            )}
          </For>
        </div>
      </section>

      <Show when={props.view.piano || props.view.guitar}>
        <div class="cards">
          <h3>Chords</h3>
          <Show when={props.song.chords.length} fallback={<p class="unknown">No chords in this song.</p>}>
            <For each={props.song.chords}>
              {(chord) => (
                <ChordCard
                  chord={chord}
                  shift={props.song.capo - props.capo}
                  songCapo={props.song.capo}
                  capoOn={props.capo !== 0}
                  shape={props.song.shapes.get(chordKey(chord))}
                  active={props.activeChord === chordKey(chord)}
                  onHover={props.onChordHover}
                />
              )}
            </For>
          </Show>
        </div>
      </Show>
    </aside>
  );
}
