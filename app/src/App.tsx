import '@ui-sdk/core/web.css';
import { createMemo, createSignal, createStore, onSettled, Show } from 'solid-js';
import { createResizableController, Resizable, ResizableHandle, ResizablePanel } from '@ui-sdk/solid/resizable';
import { ChordPanel } from './components/ChordPanel';
import { DriveNotice } from './components/DriveNotice';
import { FileNotice } from './components/FileNotice';
import { SongEditor } from './components/SongEditor';
import { SongBar } from './components/SongBar';
import { SongView } from './components/SongView';
import { canPick, DriveError, fetchDriveSongs, hasToken, loadGis, pickDriveFiles, readDriveText, signIn, writeDriveText } from './lib/drive';
import { isDirty, suggestName, toEditor, toFile, type Draft } from './lib/draft';
import {
  forget,
  forgetDrive,
  lastSong,
  loadRemembered,
  loadRememberedDrive,
  permission,
  remember,
  rememberDrive,
  requestRead,
  setLastSong,
} from './lib/library';
import {
  canSaveAs,
  droppedFiles,
  onLaunchFiles,
  pickFiles,
  readHandle,
  registerServiceWorker,
  requestWrite,
  saveAs,
  writeHandle,
  type LocalFile,
} from './lib/localFiles';
import { directLink, parseOpenRequest } from './lib/openRequest';
import { parseSong } from './lib/song';
import { DEFAULT_PANEL_WIDTH, forgetPanelWidth, loadPanelWidth, MAX_PANEL_WIDTH, MIN_PANEL_WIDTH, savePanelWidth } from './lib/panelWidth';
import { loadView, saveView, type ViewKey } from './lib/view';
import demo from './songs/demo.md?raw';
import './viewer.css';

type SongFile = {
  id: string;
  label: string;
  text: string;
  /**
   * ok: read; locked: the browser wants permission again; missing: the file is gone;
   * signin: a Drive song waiting for a Google sign-in; loading / error: fetching it from Drive
   */
  status: 'ok' | 'locked' | 'missing' | 'signin' | 'loading' | 'error';
  handle?: FileSystemFileHandle;
  /** Set for songs from Google Drive. */
  drive?: { fileId: string; editUrl?: string; isDoc?: boolean; writeAs?: string; note?: string; error?: string; needsAccess?: boolean };
};

// a Drive file is one song, or one song per tab of a Doc
const driveId = (fileId: string, tabId?: string) => (tabId ? `drive:${fileId}#${tabId}` : `drive:${fileId}`);
const fileName = (name: string) => name.replace(/\.(md|markdown)$/i, '');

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
  // the song being edited, if any; the song view previews it
  const [draft, setDraft] = createSignal<Draft | null>(null);
  // the chord panel's width: dragged or stepped with the keys, saved in pixels
  const panes = createResizableController();
  const panelWidth = loadPanelWidth();
  let shell: HTMLDivElement | undefined;
  let chordPane: HTMLDivElement | undefined;
  // the Google account Drive opened the app for (Open with's userId), to suggest at sign-in
  let accountHint: string | undefined;

  const current = createMemo(() => songs.find((s) => s.id === currentId()) ?? songs[0]);
  const editing = createMemo(() => draft()?.id === current().id);
  const canEdit = () => current().status === 'ok' && (!current().drive || !!current().drive!.writeAs);
  // a file that can't be read right now shows no chords, not the last ones read
  const text = () => (editing() ? draft()!.text : current().status === 'ok' ? current().text : '');
  const written = createMemo(() => parseSong(text()));
  const capo = () => capoChoice() ?? written().capo;
  // the song as displayed: chords renamed so it sounds the same with the chosen capo
  const shown = createMemo(() => {
    // while editing, the preview shows the chords as typed
    const shift = editing() ? 0 : written().capo - capo();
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
    // the open draft keeps its song as it is; saving checks for changes made elsewhere
    if (draft()?.id === id) return;
    const song = songs.find((s) => s.id === id);
    if (song?.drive) {
      if (song.status === 'ok' && hasToken()) await loadDrive(song.drive.fileId, true);
      return;
    }
    if (!song?.handle || (await permission(song.handle)) !== 'granted') return;
    try {
      const f = await readHandle(song.handle);
      if (f.text !== song.text || song.status !== 'ok') put(entry(f));
    } catch {
      put({ ...song, status: 'missing' });
    }
  };

  /** Close the editor, asking first when that loses changes. False when the user keeps editing. */
  const leaveDraft = () => {
    const d = draft();
    if (d && isDirty(d) && !confirm('Discard your unsaved changes to this song?')) return false;
    setDraft(null);
    return true;
  };

  const select = (id: string) => {
    if (id !== currentId() && leaveDraft()) show(id);
  };
  const show = (id: string) => {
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
    if (!files.length || !leaveDraft()) return;
    for (const f of files) put(entry(f));
    void remember(files);
    show(files[0].name);
  };

  // after a browser restart, Chrome asks again before the app may read a remembered file
  const unlock = async (song: SongFile) => {
    if (song.handle && (await requestRead(song.handle))) await refresh(song.id);
  };

  const remove = (id: string) => {
    if (id === 'demo.md' || !leaveDraft()) return;
    const i = songs.findIndex((s) => s.id === id);
    const fileId = songs[i]?.drive?.fileId;
    if (fileId) {
      // a Doc is remembered as a whole: removing one tab's song removes them all
      forgetDrive(fileId);
      if (new URLSearchParams(location.search).getAll('doc').includes(fileId)) history.replaceState(null, '', location.pathname);
    } else void forget(id);
    setSongs((list) => {
      for (let j = list.length - 1; j >= 0; j--) if (j === i || (fileId && list[j].drive?.fileId === fileId)) list.splice(j, 1);
    });
    // (the store still shows the old list until the next microtask)
    const left = songs.filter((s, j) => j !== i && !(fileId && s.drive?.fileId === fileId));
    show(left[Math.max(0, Math.min(i, left.length) - 1)]?.id ?? 'demo.md');
  };

  // ------------------------------------------------------------ Google Drive

  const setDriveStatus = (fileId: string, status: SongFile['status'], error?: string, needsAccess = false) =>
    setSongs((list) => {
      for (const s of list) {
        if (s.drive?.fileId !== fileId) continue;
        s.status = status;
        s.drive.error = error;
        s.drive.needsAccess = needsAccess;
      }
    });

  /** Put a Drive file in the list, as a placeholder until it is read. */
  const addDrive = (fileId: string, name: string) => {
    if (songs.some((s) => s.drive?.fileId === fileId)) return;
    put({ id: driveId(fileId), label: name, text: '', status: 'signin', drive: { fileId } });
  };

  /** Swap a Drive file's entries for the songs just read, where the first of them stood. */
  const replaceDrive = (fileId: string, entries: SongFile[]) => {
    const cur = currentId();
    setSongs((list) => {
      const at = list.findIndex((s) => s.drive?.fileId === fileId);
      const kept = list.filter((s) => s.drive?.fileId !== fileId);
      kept.splice(at < 0 ? kept.length : at, 0, ...entries);
      list.splice(0, list.length, ...kept);
    });
    // a placeholder that became tabs: show the tab last shown, else the first
    if ((cur === driveId(fileId) || cur.startsWith(`${driveId(fileId)}#`)) && !entries.some((e) => e.id === cur)) {
      const next = entries.find((e) => e.id === lastSong())?.id ?? entries[0].id;
      setCurrentId(next);
      setLastSong(next);
    }
  };

  /** Read a Drive file (needs a token). Quiet: a refresh of a song already shown, which keeps it on failure. */
  const loadDrive = async (fileId: string, quiet = false) => {
    if (!quiet) setDriveStatus(fileId, 'loading');
    try {
      const { file, songs: found } = await fetchDriveSongs(fileId);
      if (!found.length) throw new DriveError('This Doc has no songs in it.');
      const entries = found.map(
        (s): SongFile => ({
          id: driveId(fileId, found.length > 1 ? s.tabId : undefined),
          label: label(s.title, s.markdown),
          text: s.markdown,
          status: 'ok',
          drive: { fileId, editUrl: s.editUrl, isDoc: s.isDoc, writeAs: s.writeAs, note: s.note },
        }),
      );
      rememberDrive(fileId, fileName(file.name));
      const old = songs.filter((s) => s.drive?.fileId === fileId);
      const same = old.length === entries.length && old.every((o, i) => o.id === entries[i].id && o.text === entries[i].text && o.status === 'ok');
      if (!same) replaceDrive(fileId, entries);
    } catch (e) {
      if (quiet) return;
      const err = e instanceof DriveError ? e : new DriveError('Couldn’t reach Google Drive. Check the connection and try again.');
      setDriveStatus(fileId, err.needsSignIn ? 'signin' : 'error', err.message, err.needsAccess);
    }
  };

  // a click: sign in to Google, then read every Drive song that waits for it
  const connect = async () => {
    const waiting = [
      ...new Set(songs.filter((s) => s.drive && (s.status === 'signin' || s.status === 'error')).map((s) => s.drive!.fileId)),
    ];
    try {
      await signIn(accountHint);
    } catch (e) {
      const message = e instanceof DriveError ? e.message : 'Google sign-in didn’t work. Try again.';
      for (const id of waiting) setDriveStatus(id, 'error', message);
      return;
    }
    await Promise.all(waiting.map((id) => loadDrive(id)));
  };

  /**
   * A click: open the Google Picker, which grants Leadsheet access to the files
   * picked. `fileId`: the song waiting for access, shown alone in the Picker.
   * Picked files are read and join the list; the first one picked is shown.
   */
  const pickDrive = async (fileId?: string) => {
    let picked;
    try {
      picked = await pickDriveFiles(fileId, accountHint);
    } catch (e) {
      const message = e instanceof DriveError ? e.message : 'The Google file picker didn’t work. Try again.';
      if (fileId) setDriveStatus(fileId, 'error', message, true);
      else alert(message);
      return;
    }
    if (!picked.length) return;
    for (const f of picked) {
      addDrive(f.id, fileName(f.name));
      rememberDrive(f.id, fileName(f.name));
    }
    // the requested file stays shown when it was picked; else the first picked
    if (!picked.some((f) => f.id === fileId)) select(driveId(picked[0].id));
    await Promise.all(picked.map((f) => loadDrive(f.id)));
  };

  // ---------------------------------------------------------------- editing

  const startEdit = () => setDraft({ id: current().id, base: current().text, text: toEditor(current().text) });
  // changes the draft that is open, unless it was closed or swapped in the meantime
  const patchDraft = (id: string, change: Partial<Draft>) => setDraft((d) => (d?.id === id ? { ...d, ...change } : d));
  const setSongText = (id: string, saved: string) =>
    setSongs((list) => {
      const s = list.find((x) => x.id === id);
      if (!s) return;
      s.text = saved;
      s.label = label(s.drive ? s.label : id, saved);
    });

  /**
   * Save the draft to its file, unless the file no longer reads as `base`: then
   * someone else changed it, and the user picks a version. Called from a click
   * or key press, since it may ask for permission or a Google sign-in.
   */
  const save = async (base = draft()?.base ?? '') => {
    const d = draft();
    const song = songs.find((s) => s.id === d?.id);
    if (!d || !song || d.saving) return;
    const out = toFile(d.text, base);
    const { handle, drive } = song;
    patchDraft(d.id, { saving: true, error: undefined, conflict: undefined });
    try {
      if (!handle && !drive) {
        const f = await saveAs(d.id === 'demo.md' ? suggestName(d.text) : d.id, out);
        if (!f) return;
        put(entry(f));
        // the draft moves along to the new file
        patchDraft(d.id, { id: f.name, base: out, saving: false });
        setCurrentId(f.name);
        setLastSong(f.name);
        await remember([f]).catch(() => {});
        return;
      }
      if (drive) await signIn(accountHint);
      else if (!(await requestWrite(handle!))) {
        patchDraft(d.id, { error: 'Your browser needs your permission before Leadsheet may change this file. Save again to allow it.' });
        return;
      }
      const now = drive ? await readDriveText(drive.fileId) : (await readHandle(handle!)).text;
      if (now !== base && now !== out) {
        patchDraft(d.id, { conflict: now });
        return;
      }
      if (now !== out) await (drive ? writeDriveText(drive.fileId, out, drive.writeAs!) : writeHandle(handle!, out));
      setSongText(d.id, out);
      patchDraft(d.id, { base: out });
    } catch (e) {
      console.warn('Saving the song failed', e);
      const why =
        e instanceof DriveError
          ? e.message
          : drive
            ? 'Couldn’t reach Google Drive.'
            : (e as DOMException).name === 'NotFoundError'
              ? 'The file was moved, renamed or deleted.'
              : 'The browser couldn’t write the file.';
      patchDraft(d.id, { error: `Not saved. ${why} Your changes are still here.` });
    } finally {
      patchDraft(d.id, { saving: false });
    }
  };

  const takeTheirs = () => {
    const d = draft();
    if (d?.conflict === undefined) return;
    setSongText(d.id, d.conflict);
    setDraft({ id: d.id, base: d.conflict, text: toEditor(d.conflict) });
  };

  // Drive's "Open with" (or a ?doc= link) names the files to show
  const openFromUrl = () => {
    const request = parseOpenRequest(location.search);
    if (!request) return;
    accountHint = request.userId;
    // keep a plain link in the address bar: it can be bookmarked and shared with the band
    history.replaceState(null, '', directLink(request.fileIds));
    const known = loadRememberedDrive();
    for (const id of request.fileIds) {
      const name = known.find((d) => d.fileId === id)?.name ?? 'Song from Google Drive';
      addDrive(id, name);
      rememberDrive(id, name);
    }
    show(driveId(request.fileIds[0]));
  };

  // remembered files come back, read again from disk; the last song shown opens
  const restore = async () => {
    for (const d of loadRememberedDrive()) addDrive(d.fileId, d.name);
    const remembered = await loadRemembered();
    for (const { id, handle } of remembered) {
      const base: SongFile = { id, label: label(id, ''), text: '', status: 'locked', handle };
      if ((await permission(handle)) !== 'granted') put(base);
      else await readHandle(handle).then((f) => put(entry(f)), () => put({ ...base, status: 'missing' }));
    }
    const last = lastSong();
    // (the store may not show the songs just added yet, so check the loaded list)
    if (last && remembered.some((r) => r.id === last)) show(last);
    // a Drive song shows its placeholder until it is read; then the tab last shown
    const lastDrive = last?.startsWith('drive:') && /^drive:([^#]+)/.exec(last)![1];
    if (lastDrive && loadRememberedDrive().some((d) => d.fileId === lastDrive)) show(driveId(lastDrive));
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
    void restore().then(() => {
      openFromUrl();
      onLaunchFiles(add);
      // load Google sign-in now, so the sign-in click opens its popup at once
      if (songs.some((s) => s.drive) || loadRememberedDrive().length || location.search) void loadGis().catch(() => {});
    });
    // coming back to the app picks up edits made to the open song in the meantime
    const onFocus = () => void refresh(currentId());
    window.addEventListener('focus', onFocus);
    const onUnload = (e: BeforeUnloadEvent) => {
      const d = draft();
      if (d && isDirty(d)) e.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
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
      window.removeEventListener('beforeunload', onUnload);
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
          editing: editing(),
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
        onOpenDrive={canPick ? () => pickDrive() : undefined}
        onRemove={current().id === 'demo.md' ? undefined : () => remove(current().id)}
        onEdit={canEdit() && !editing() ? startEdit : undefined}
        edit={
          current().drive?.editUrl
            ? { url: current().drive!.editUrl!, label: current().drive!.isDoc ? 'Edit in Docs' : 'Open in Drive' }
            : undefined
        }
      />
      <Show when={current().status === 'ok' && current().drive?.note}>
        <p class="drive-note">{current().drive?.note}</p>
      </Show>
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
              current().drive ? (
                <DriveNotice
                  name={current().label}
                  status={current().status === 'loading' ? 'loading' : current().status === 'error' ? 'error' : 'signin'}
                  message={current().drive?.error}
                  onSignIn={connect}
                  onGrant={canPick && current().drive?.needsAccess ? () => pickDrive(current().drive!.fileId) : undefined}
                  onRemove={() => remove(current().id)}
                />
              ) : (
                <FileNotice
                  name={current().id}
                  status={current().status === 'missing' ? 'missing' : 'locked'}
                  onUnlock={() => unlock(current())}
                  onRemove={() => remove(current().id)}
                />
              )
            }
          >
            <div class="work">
              <Show when={editing()}>
                <SongEditor
                  text={draft()?.text ?? ''}
                  onInput={(t) => patchDraft(current().id, { text: t })}
                  dirty={!!draft() && isDirty(draft()!)}
                  saving={!!draft()?.saving}
                  error={draft()?.error}
                  conflict={draft()?.conflict !== undefined}
                  saveLabel={current().handle || current().drive ? 'Save' : canSaveAs() ? 'Save as…' : 'Download'}
                  onSave={() => save()}
                  onOverwrite={() => save(draft()?.conflict)}
                  onTakeTheirs={takeTheirs}
                  onClose={leaveDraft}
                />
              </Show>
              <SongView
                songId={current().id}
                song={shown()}
                view={view}
                activeChord={activeChord()}
                onChordHover={setActiveChord}
              />
            </div>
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
