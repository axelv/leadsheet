import { For, onSettled, Show } from 'solid-js';
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectLabel, SelectTrigger, SelectValue } from '@ui-sdk/solid/select';
import { Switch, SwitchThumb } from '@ui-sdk/solid/switch';
import { chordKey } from '../lib/chords';
import { loadMySounds, mySoundsError, mySoundsState, preload } from '../lib/sound';
import type { PianoChord } from '../lib/piano';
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

const builtAt = __VERSION__ && new Date(__VERSION__.built).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** The sections that play a chord another way than the rest of the song, those that play it alike together. */
function otherVoicings(song: Song, key: string): { titles: string; piano: PianoChord }[] {
  const same = (c: PianoChord) => `${c.bass}|${c.notes.join()}`;
  const usual = song.piano.get(key);
  const found = new Map<string, { titles: string; piano: PianoChord }>();
  for (const s of song.sectionPiano) {
    const c = s.piano.get(key);
    if (!c || (usual && same(c) === same(usual))) continue;
    const before = found.get(same(c));
    if (before) before.titles += `, ${s.title}`;
    else found.set(same(c), { titles: s.title, piano: c });
  }
  return [...found.values()];
}

/** The side panel: capo, view switches, a card per chord in the song, and the app's version. */
export function ChordPanel(props: Props) {
  // fetch the Faust instruments once the page has settled, so the first play is quick
  onSettled(() => {
    const id = setTimeout(preload, 1500);
    return () => clearTimeout(id);
  });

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

      <Show when={mySoundsState() !== 'off'}>
        <section class="ctl mysounds">
          <div class="row">
            <span class="title">My sounds</span>
            <Show when={mySoundsState() === 'error'} fallback={<span class="hint">{mySoundsState() === 'ready' ? 'On' : 'Loading…'}</span>}>
              <button type="button" class="link" onClick={() => void loadMySounds()}>
                Try again
              </button>
            </Show>
          </div>
          <Show when={mySoundsError()}>
            <p class="hint">{mySoundsError()}</p>
          </Show>
        </section>
      </Show>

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
                  standardShape={props.song.standardShapes.has(chordKey(chord))}
                  piano={props.song.piano.get(chordKey(chord)) ?? null}
                  sections={otherVoicings(props.song, chordKey(chord))}
                  active={props.activeChord === chordKey(chord)}
                  onHover={props.onChordHover}
                />
              )}
            </For>
          </Show>
        </div>
      </Show>

      <p class="version">
        {__VERSION__ ? (
          <>
            Version {builtAt} ·{' '}
            <a href={__VERSION__.url} target="_blank" rel="noreferrer">
              {__VERSION__.commit}
            </a>
          </>
        ) : (
          'Development version'
        )}
      </p>
    </aside>
  );
}
