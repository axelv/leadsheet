import '@ui-sdk/core/web.css';
import { createMemo, createSignal, createStore, onSettled, Show } from 'solid-js';
import { createResizableController, Resizable, ResizableHandle, ResizablePanel } from '@ui-sdk/solid/resizable';
import { ChordPanel } from './components/ChordPanel';
import { FileNotice } from './components/FileNotice';
import { SongBar } from './components/SongBar';
import { SongView } from './components/SongView';
import { forget, lastSong, loadRemembered, permission, remember, requestRead, setLastSong } from './lib/library';
import { droppedFiles, onLaunchFiles, pickFiles, readHandle, registerServiceWorker, type LocalFile } from './lib/localFiles';
import { parseSong } from './lib/song';
import { DEFAULT_PANEL_WIDTH, forgetPanelWidth, loadPanelWidth, MAX_PANEL_WIDTH, MIN_PANEL_WIDTH, savePanelWidth } from './lib/panelWidth';
import { loadView, saveView, type ViewKey } from './lib/view';
import demo from './songs/demo.md?raw';
import './viewer.css';

type SongFile = {
  id: string;
  label: string;
  text: string;
  /** ok: read; locked: the browser wants permission again; missing: the file is gone */
  status: 'ok' | 'locked' | 'missing';
  handle?: FileSystemFileHandle;
};

const label = (name: string, text: string) =>
  /^#\s+(.+)$/m.exec(text)?.[1].trim() || name.replace(/\.(md|markdown)$/i, '').replace(/[-_]/g, ' ');

export default function App() {
  const [songs, setSongs] = createStore<SongFile[]>([
    { id: 'demo.md', label: label('demo.md', demo), text: demo, status: 'ok' },
  ]);
  const [currentId, setCurrentId] = createSignal('demo.md');
  // null: use the capo the song is written for
  const [capoChoice, setCapoChoice] = createSignal<number | null>(null);
  const [view, setView] = createStore(loadView());
  const [activeChord, setActiveChord] = createSignal<string | null>(null);
  const [dragging, setDragging] = createSignal(false);
  // the chord panel's width: dragged or stepped with the keys, saved in pixels
  const panes = createResizableController();
  const panelWidth = loadPanelWidth();
  let shell: HTMLDivElement | undefined;
  let chordPane: HTMLDivElement | undefined;

  const current = createMemo(() => songs.find((s) => s.id === currentId()) ?? songs[0]);
  // a file that can't be read right now shows no chords, not the last ones read
  const text = () => (current().status === 'ok' ? current().text : '');
  const written = createMemo(() => parseSong(text()));
  const capo = () => capoChoice() ?? written().capo;
  // the song as displayed: chords renamed so it sounds the same with the chosen capo
  const shown = createMemo(() => {
    const shift = written().capo - capo();
    return shift === 0 ? written() : parseSong(text(), shift);
  });

  const put = (entry: SongFile) =>
    setSongs((list) => {
      const i = list.findIndex((s) => s.id === entry.id);
      if (i >= 0) list[i] = entry;
      else list.push(entry);
    });
  const entry = (f: LocalFile): SongFile => ({ id: f.name, label: label(f.name, f.text), text: f.text, status: 'ok', handle: f.handle });

  // read a remembered file again, so edits made elsewhere show up
  const refresh = async (id: string) => {
    const song = songs.find((s) => s.id === id);
    if (!song?.handle || (await permission(song.handle)) !== 'granted') return;
    try {
      const f = await readHandle(song.handle);
      if (f.text !== song.text || song.status !== 'ok') put(entry(f));
    } catch {
      put({ ...song, status: 'missing' });
    }
  };

  const select = (id: string) => {
    setCurrentId(id);
    setCapoChoice(null);
    setActiveChord(null);
    setLastSong(id);
    void refresh(id);
  };
  const step = (delta: number) => {
    const i = songs.findIndex((s) => s.id === currentId());
    select(songs[(i + delta + songs.length) % songs.length].id);
  };

  // opened files join the list (a file with the same name replaces the old one); show the first
  const add = (files: LocalFile[]) => {
    if (!files.length) return;
    for (const f of files) put(entry(f));
    void remember(files);
    select(files[0].name);
  };

  // after a browser restart, Chrome asks again before the app may read a remembered file
  const unlock = async (song: SongFile) => {
    if (song.handle && (await requestRead(song.handle))) await refresh(song.id);
  };

  const remove = (id: string) => {
    if (id === 'demo.md') return;
    const i = songs.findIndex((s) => s.id === id);
    void forget(id);
    setSongs((list) => {
      list.splice(i, 1);
    });
    select(songs[Math.max(0, i - 1)].id);
  };

  // remembered files come back, read again from disk; the last song shown opens
  const restore = async () => {
    const remembered = await loadRemembered();
    for (const { id, handle } of remembered) {
      const base: SongFile = { id, label: label(id, ''), text: '', status: 'locked', handle };
      if ((await permission(handle)) !== 'granted') put(base);
      else await readHandle(handle).then((f) => put(entry(f)), () => put({ ...base, status: 'missing' }));
    }
    const last = lastSong();
    // (the store may not show the songs just added yet, so check the loaded list)
    if (last && remembered.some((r) => r.id === last)) select(last);
  };

  const setViewPart = (key: ViewKey, on: boolean) => {
    setView((v) => {
      v[key] = on;
    });
    saveView({ ...view, [key]: on });
  };

  // returning the promise keeps the button pending while the picker is open
  const open = async () => add(await pickFiles());

  onSettled(() => {
    registerServiceWorker();
    void restore().then(() => onLaunchFiles(add));
    // coming back to the app picks up edits made to the open song in the meantime
    const onFocus = () => void refresh(currentId());
    window.addEventListener('focus', onFocus);
    // the group keeps its panels' shares when it changes size; keep the chord
    // panel at its width in pixels instead, as it was before it was resizable
    // (a frame later, once the group has rescaled its panels)
    let frame = 0;
    const keepWidth = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => panes.resize('pane-chords', loadPanelWidth()));
    });
    if (shell) keepWidth.observe(shell);
    return () => {
      window.removeEventListener('focus', onFocus);
      keepWidth.disconnect();
      cancelAnimationFrame(frame);
    };
  });

  return (
    <div
      class={[
        'viewer',
        {
          dragging: dragging(),
          'hide-lyricchords': !view.lyricchords,
          'hide-tabs': !view.tabs,
          'hide-guitar': !view.guitar,
          'hide-piano': !view.piano,
        },
      ]}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null) setDragging(false);
      }}
      onDrop={async (e) => {
        e.preventDefault();
        setDragging(false);
        add(await droppedFiles(e));
      }}
    >
      <SongBar
        songs={songs.map((s) => ({ id: s.id, label: s.label }))}
        current={current().id}
        onSelect={select}
        onStep={step}
        onOpen={open}
        onRemove={current().id === 'demo.md' ? undefined : () => remove(current().id)}
      />
      <Resizable
        class="shell"
        ref={shell}
        controller={panes}
        onLayoutCommit={(_, details) => {
          // a double-click resets the width below, so it isn't saved here
          if (details.reason !== 'handle-reset' && details.reason !== 'imperative' && chordPane) {
            savePanelWidth(chordPane.getBoundingClientRect().width);
          }
        }}
      >
        <ResizablePanel id="pane-song" class="pane">
          <Show
            when={current().status === 'ok'}
            fallback={
              <FileNotice
                name={current().id}
                status={current().status === 'missing' ? 'missing' : 'locked'}
                onUnlock={() => unlock(current())}
                onRemove={() => remove(current().id)}
              />
            }
          >
            <SongView
              songId={current().id}
              song={shown()}
              view={view}
              activeChord={activeChord()}
              onChordHover={setActiveChord}
            />
          </Show>
        </ResizablePanel>
        <ResizableHandle
          class="pane-handle"
          aria-label="Resize chord panel"
          onDblClick={() => {
            // ui-sdk's own double-click puts the handle back where the page
            // opened (the saved width); after it, go to the default width
            setTimeout(() => panes.resize('pane-chords', DEFAULT_PANEL_WIDTH));
            forgetPanelWidth();
          }}
        />
        <ResizablePanel
          id="pane-chords"
          class="pane"
          ref={chordPane}
          defaultSize={panelWidth}
          minSize={MIN_PANEL_WIDTH}
          maxSize={MAX_PANEL_WIDTH}
        >
          <ChordPanel
            song={written()}
            capo={capo()}
            onCapoChange={setCapoChoice}
            view={view}
            onViewChange={setViewPart}
            activeChord={activeChord()}
            onChordHover={setActiveChord}
          />
        </ResizablePanel>
      </Resizable>
    </div>
  );
}
