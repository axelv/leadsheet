import '@ui-sdk/core/web.css';
import { createMemo, createSignal, createStore, onSettled } from 'solid-js';
import { ChordPanel } from './components/ChordPanel';
import { SongBar } from './components/SongBar';
import { SongView } from './components/SongView';
import { droppedFiles, onLaunchFiles, pickFiles, registerServiceWorker, type LocalFile } from './lib/localFiles';
import { parseSong } from './lib/song';
import { loadView, saveView, type ViewKey } from './lib/view';
import demo from './songs/demo.md?raw';
import './viewer.css';

type SongFile = { id: string; label: string; text: string };

const label = (name: string, text: string) =>
  /^#\s+(.+)$/m.exec(text)?.[1].trim() || name.replace(/\.(md|markdown)$/i, '').replace(/[-_]/g, ' ');

export default function App() {
  const [songs, setSongs] = createStore<SongFile[]>([{ id: 'demo.md', label: label('demo.md', demo), text: demo }]);
  const [currentId, setCurrentId] = createSignal('demo.md');
  // null: use the capo the song is written for
  const [capoChoice, setCapoChoice] = createSignal<number | null>(null);
  const [view, setView] = createStore(loadView());
  const [activeChord, setActiveChord] = createSignal<string | null>(null);
  const [dragging, setDragging] = createSignal(false);

  const current = createMemo(() => songs.find((s) => s.id === currentId()) ?? songs[0]);
  const written = createMemo(() => parseSong(current().text));
  const capo = () => capoChoice() ?? written().capo;
  // the song as displayed: chords renamed so it sounds the same with the chosen capo
  const shown = createMemo(() => {
    const shift = written().capo - capo();
    return shift === 0 ? written() : parseSong(current().text, shift);
  });

  const select = (id: string) => {
    setCurrentId(id);
    setCapoChoice(null);
    setActiveChord(null);
  };
  const step = (delta: number) => {
    const i = songs.findIndex((s) => s.id === currentId());
    select(songs[(i + delta + songs.length) % songs.length].id);
  };

  // opened files join the list (a file with the same name replaces the old copy); show the first
  const add = (files: LocalFile[]) => {
    if (!files.length) return;
    setSongs((list) => {
      for (const f of files) {
        const entry = { id: f.name, label: label(f.name, f.text), text: f.text };
        const i = list.findIndex((s) => s.id === f.name);
        if (i >= 0) list[i] = entry;
        else list.push(entry);
      }
    });
    select(files[0].name);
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
    onLaunchFiles(add);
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
      />
      <div class="shell">
        <SongView
          songId={current().id}
          song={shown()}
          view={view}
          activeChord={activeChord()}
          onChordHover={setActiveChord}
        />
        <ChordPanel
          song={written()}
          capo={capo()}
          onCapoChange={setCapoChoice}
          view={view}
          onViewChange={setViewPart}
          activeChord={activeChord()}
          onChordHover={setActiveChord}
        />
      </div>
    </div>
  );
}
