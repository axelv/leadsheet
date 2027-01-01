import { onSettled, Show } from 'solid-js';
import { Button } from '@ui-sdk/solid/button';
import { Textarea } from '@ui-sdk/solid/textarea';

type Props = {
  text: string;
  onInput: (text: string) => void;
  dirty: boolean;
  saving: boolean;
  error?: string;
  /** The file changed elsewhere since it was read: ask which version to keep. */
  conflict: boolean;
  /** "Save", or "Save as…" / "Download" for a song with no file to write to. */
  saveLabel: string;
  onSave: () => Promise<void>;
  onOverwrite: () => Promise<void>;
  onTakeTheirs: () => void;
  onClose: () => void;
};

/** The song's markdown, next to its live preview. */
export function SongEditor(props: Props) {
  let field: HTMLTextAreaElement | undefined;
  onSettled(() => {
    field?.focus({ preventScroll: true });
    field?.setSelectionRange(0, 0);
  });

  return (
    <section
      class="editor"
      aria-label="Edit song"
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
          e.preventDefault();
          if (!e.repeat) void props.onSave();
        }
      }}
    >
      <div class="editor-bar">
        <span class="state" role="status">
          {props.saving ? 'Saving…' : props.dirty ? 'Unsaved changes' : 'No unsaved changes'}
        </span>
        <Button disabled={props.saving} onClick={() => props.onSave()}>
          {props.saveLabel}
        </Button>
        <Button disabled={props.saving} onClick={() => props.onClose()}>
          Close
        </Button>
      </div>
      <Show when={props.error}>
        <p class="editor-note" role="alert">
          {props.error}
        </p>
      </Show>
      <Show when={props.conflict}>
        <div class="editor-note" role="alert">
          <p>This song was changed somewhere else since you started editing. Nothing was saved.</p>
          <Button onClick={() => props.onOverwrite()}>Keep my version</Button>{' '}
          <Button onClick={() => props.onTakeTheirs()}>Use the other version</Button>
        </div>
      </Show>
      {/* wrap off: chords only line up with their words when lines don't break */}
      <Textarea
        ref={field}
        class="source"
        aria-label="Song markdown"
        wrap="off"
        spellcheck={false}
        autocapitalize="off"
        autocomplete="off"
        value={props.text}
        // not onInput: on real typing, Textarea has put the old value back before that runs
        onValueChange={(text) => props.onInput(text)}
      />
    </section>
  );
}
