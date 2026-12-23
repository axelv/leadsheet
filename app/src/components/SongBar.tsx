import { For, Show } from 'solid-js';
import { Button } from '@ui-sdk/solid/button';
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from '@ui-sdk/solid/select';

export type SongEntry = { id: string; label: string };

type Props = {
  songs: SongEntry[];
  current: string;
  onSelect: (id: string) => void;
  onStep: (delta: number) => void;
  onOpen: () => Promise<void>;
  /** Pick songs in the Google Picker; absent when this build has no Picker set up. */
  onOpenDrive?: () => Promise<void>;
  /** Forget the current song; absent for the built-in demo. */
  onRemove?: () => void;
  /** Edit the current song in the app; absent when it can't be, or is being edited. */
  onEdit?: () => void;
  /** Where to edit the current song (a Google Doc or Drive file), opened in a new tab. */
  edit?: { url: string; label: string };
};

const Chevron = (props: { dir: 'left' | 'right' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={props.dir === 'left' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
  </svg>
);

/** Top bar: song picker with previous/next, and opening local files or Drive files. */
export function SongBar(props: Props) {
  const items = () => props.songs.map((s) => ({ value: s.id, label: s.label }));

  return (
    <header class="bar">
      <span class="brand">Leadsheet</span>
      <Button aria-label="Previous song" title="Previous song" onClick={() => props.onStep(-1)}>
        <Chevron dir="left" />
      </Button>
      <Select
        items={items()}
        value={props.current}
        onValueChange={(v) => {
          if (v !== null) props.onSelect(v);
        }}
      >
        <SelectTrigger class="song-trigger" aria-label="Song">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <For each={items()}>
            {(item) => (
              <SelectItem value={item.value}>
                {item.label}
                <SelectItemIndicator />
              </SelectItem>
            )}
          </For>
        </SelectContent>
      </Select>
      <Button aria-label="Next song" title="Next song" onClick={() => props.onStep(1)}>
        <Chevron dir="right" />
      </Button>
      <Show when={props.onRemove}>
        {(onRemove) => (
          <Button aria-label="Remove song from list" title="Remove song from list" onClick={() => onRemove()()}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </Button>
        )}
      </Show>
      <span class="gap" />
      <Show when={props.onEdit}>{(onEdit) => <Button onClick={() => onEdit()()}>Edit</Button>}</Show>
      <Show when={props.edit}>
        {(edit) => (
          <Button class="edit" render={(p) => <a {...p} href={edit().url} target="_blank" rel="noopener noreferrer" />}>
            {edit().label}
          </Button>
        )}
      </Show>
      <Button class="open" aria-label="Open songs" onClick={props.onOpen}>
        <span class="long">Open songs…</span>
        <span class="short">Open…</span>
      </Button>
      <Show when={props.onOpenDrive}>
        {(onOpenDrive) => (
          <Button aria-label="Open songs from Google Drive" onClick={() => onOpenDrive()()}>
            <span class="long">From Google Drive…</span>
            <span class="short">Drive…</span>
          </Button>
        )}
      </Show>
    </header>
  );
}
