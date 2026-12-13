import { Show } from 'solid-js';
import { Button } from '@ui-sdk/solid/button';

type Props = {
  name: string;
  status: 'locked' | 'missing';
  onUnlock: () => Promise<void>;
  onRemove: () => void;
};

/** Shown instead of a remembered song the app can't read right now. */
export function FileNotice(props: Props) {
  return (
    <div class="song-pane">
      <div class="notice">
        <Show
          when={props.status === 'locked'}
          fallback={
            <>
              <h2>Can’t find {props.name}</h2>
              <p>It may have been moved, renamed or deleted. Open it again from its new place, or remove it from the list.</p>
            </>
          }
        >
          <h2>{props.name}</h2>
          <p>Your browser asks again before Leadsheet may read this file.</p>
          <Button onClick={props.onUnlock}>Allow access</Button>{' '}
        </Show>
        <Button onClick={() => props.onRemove()}>Remove from list</Button>
      </div>
    </div>
  );
}
