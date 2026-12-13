import { Match, Switch } from 'solid-js';
import { Button } from '@ui-sdk/solid/button';

type Props = {
  name: string;
  status: 'signin' | 'loading' | 'error';
  message?: string;
  onSignIn: () => Promise<void>;
  onRemove: () => void;
};

/** Shown instead of a Google Drive song that isn't loaded (yet). */
export function DriveNotice(props: Props) {
  return (
    <div class="song-pane">
      <div class="notice">
        <h2>{props.name}</h2>
        <Switch>
          <Match when={props.status === 'loading'}>
            <p>Loading from Google Drive…</p>
          </Match>
          <Match when={props.status === 'signin'}>
            <p>This song is in Google Drive. Sign in with the Google account that can open it.</p>
            <Button onClick={props.onSignIn}>Sign in with Google</Button>{' '}
            <Button onClick={() => props.onRemove()}>Remove from list</Button>
          </Match>
          <Match when={props.status === 'error'}>
            <p>{props.message}</p>
            <Button onClick={props.onSignIn}>Try again</Button>{' '}
            <Button onClick={() => props.onRemove()}>Remove from list</Button>
          </Match>
        </Switch>
      </div>
    </div>
  );
}
