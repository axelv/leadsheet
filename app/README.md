## Tabs

A ```` ```tab ```` block holds plain ASCII tab and is drawn with strings, bars and fret numbers (`src/lib/tab.ts`):

````markdown
```tab
    A2  A1  C1  A1
G|--2--------------|
D|-----------------|
A|------0-------0--|
E|-----------------|
B|----------1------|
```
````

- The labels name the strings, top line first, so any number of strings works. A blank line starts the next row.
- Names above the strings are notes when each is a letter and a digit, and they match the frets below (or can't be chords, like `A1`). Other chord names are clickable chords.
- Tabs don't move with the capo.
- The play button plays the tab (`src/lib/tabPlay.ts`), a guitar tab with the song's capo on, a bass tab as written. Every bar lasts four beats and notes fall where they are typed in it, at 90 bpm or what the tab or song says (`96 bpm`, `tempo 96`). Repeat signs aren't followed.
- The octave of the strings comes from note names over the tab when there are any, else from the number and names of the strings. A tab whose strings can't be told has no play button.
- A block without string lines shows as plain text. Tabs in ```` ```text ```` blocks (and so in Google Docs) also stay plain text.

## Google Drive ("Open with")

Leadsheet opens songs stored in Google Drive: Google Docs (one song per Doc, or one per tab) and `.md` files.

- **Launch.** Drive's "Open with → Leadsheet" calls `https://axelv.github.io/leadsheet/?state={…}` ([integrate-open](https://developers.google.com/workspace/drive/api/guides/integrate-open)). The app reads `exportIds` (Docs) or `ids` (`.md`) and `userId`, then rewrites the address to `?doc=<id>`, a plain link you can bookmark or share. `?doc=<id>` works as a direct link too, but only for files the account has opened with Leadsheet before (see "Limits").
- **Sign-in.** Google Identity Services token model, browser only. Scopes: `drive.file` and `drive.install`, both non-sensitive. The token lives in memory, so each visit needs one click on "Sign in with Google". After the first consent, that click usually shows no prompt.
- **Fetching.** `.md` files are read with Drive `files.get?alt=media`. Docs are read with Docs API `documents.get?includeTabsContent=true` and converted by `src/lib/docToMarkdown.ts`:
  - Title / Heading 1 → `#`, Heading 2 → `##`;
  - consecutive monospace paragraphs (Courier New, Roboto Mono, …) → a ```` ```text ```` block, with spaces kept;
  - a table whose header row is `chord | E | A | D | G | B | e` → a ```` ```guitar ```` block;
  - a table whose header row is `chord | piano` → a ```` ```piano ```` block (see "Piano voicings");
  - bold → `**…**`.
  If the Docs API refuses the token (403/404), the app falls back to Drive `files.export` as `text/markdown` and says so above the song.
- **Google Picker.** When Drive answers 403/404 for a song (a `?doc=` link to a file this account never opened with Leadsheet), the song shows "Give Leadsheet access". It opens the Google Picker showing only that file (`DocsView.setFileIds`); picking it grants `drive.file` access to it, and the song loads. "From Google Drive…" in the top bar opens the Picker on Docs and `.md` files, so members can add songs without a link; picked files join the song list. The Picker is loaded from `https://apis.google.com/js/api.js` (`gapi.load('picker')`) and uses the same GIS token.
- **Remembered.** Drive songs are remembered by file ID only (localStorage `leadsheet-drive`), the same way local files are remembered by handle. Their text is fetched again on every visit, and again when you return to the tab.

### Client ID

The OAuth web client ID comes from the Vite env var `VITE_GOOGLE_CLIENT_ID`. It is not a secret.

- Local: copy `.env.example` to `.env.local` (gitignored) and fill it in.
- GitHub Pages: set the repository variable `VITE_GOOGLE_CLIENT_ID` (Settings → Secrets and variables → Actions → Variables). `.github/workflows/deploy.yml` passes it to the build.

Without it the app works as before; Drive songs show "no Google client ID".

### Picker settings

The Picker needs two more Vite env vars, set the same way as the client ID (`.env.local`, and repository variables for GitHub Pages; `deploy.yml` passes them to the build). Neither is a secret: both end up in the page.

- `VITE_GOOGLE_APP_ID`: the Cloud project number of `leadsheet-app-o310` (digits, not the project ID). The Picker's `setAppId` needs it for `drive.file` grants.
- `VITE_GOOGLE_API_KEY`: a browser API key, passed to `setDeveloperKey`. Restrict it to the Google Picker API, and to the websites `https://axelv.github.io/*`, `http://localhost:3000/*` and `https://docs.google.com/*` (Google says the Picker reports "API developer key is invalid" without the last one).

Enable the Google Picker API in the project. Without both vars, the Picker buttons don't show and a 403/404 says to use "Open with" instead.

### Limits

- `drive.file` only covers files the user opened with Leadsheet, created with it, or picked in the Google Picker. A `?doc=` link to a Doc that account never opened that way gets a 404; with the Picker set up, one click on "Give Leadsheet access" and one pick fix it, once per file and account. Without the Picker settings, the app says to open the file once from Drive.
- The Picker only shows files the account can already open: someone must share the Doc with each band member first.
- "Open with" only exists in Drive on the web, not in the Drive mobile apps. On a phone, use a `?doc=` link or the remembered song list.

### Tests

`pnpm test` runs Node's test runner on `src/**/*.test.ts`. One test converts `src/lib/__fixtures__/demo-doc.json`, a `documents.get` response for the demo song as a Doc, and compares the result with `src/songs/demo.md`.

## Editing songs

"Edit" in the top bar opens the song's markdown next to a live preview (below 800px, above it). The preview shows chords as typed, whatever capo was chosen. Nothing is written until you save (the button, or Cmd/Ctrl+S).

- **Local `.md` files** are written in place through their file handle; the browser asks for permission once. Files without a handle (Safari, Firefox, phones) and the demo song are saved as a new file or a download.
- **`.md` files in Google Drive** are written with Drive `files.update`, which keeps the old version in the file's version history. Files the account can only view have no "Edit" button. `drive.file` already covers writing, so no extra scope is needed.
- **Google Docs** are never written: "Edit in Docs" opens the Doc.
- **Changes made elsewhere.** A save first reads the file again. If it no longer matches what the draft started from, nothing is written and you choose which version to keep.

Drafts live in memory only; leaving a song or the page with unsaved changes asks first.

## Piano voicings

The piano plays a chord the way a pianist would: the bass (the root, or the note
after the slash) low with the left hand, the other chord tones close together
under a top note with the right hand. That top note is the lead tone.

Set the lead tone for a chord in a ```` ```piano ```` block, for the whole song:

````
```piano
Am7      top E5
Dsus4    top D5
Cmaj7    E3 G3 B3 C4
```
````

- `top E5` voices the chord under E5. Notes are named with their octave: C4 is middle C.
  Without one (`top F#`), the lead note is put between D4 and D5.
- A list of notes (`E3 G3 B3 C4`) is played exactly as written, with no extra bass.
- Write the chords and notes as they appear in the song. With a capo, they move up with the chords, so the piano still plays at sounding pitch.

A block inside a `##` section that also has chords, lyrics or tabs is for that
section only, and only for the chords it lists:

````
## Chorus

```piano
Am7      top C5
```

```text
Am7            D
Here it goes up
```
````

The chord panel shows such a voicing on the chord's card, under the section's name.
A section with the same name further on doesn't take it over: repeat the block there.
A block anywhere else (above the first section, or in a section of its own) is for the
whole song.

Chords not in a block get a top note as close as possible to the previous chord's
(in D4–D5), going through the song in the order the chords first appear. That keeps
the lead line smooth. In a Google Doc, use a two-column table whose header row is
`chord | piano`.

## My sounds (your own MainStage samples, private)

Chord playback uses the Faust instruments in `dsp/`. On your own Mac you can
swap in MainStage's Steinway Piano and Acoustic Guitar. Apple's license allows
playing those samples but not redistributing them, so they are never
committed, built or deployed:

- `pnpm import-mainstage` builds them into `local/` (git-ignored). The dev
  server plays them from there.
- The deployed site plays them from a Cloud Storage bucket, defined with
  Terraform in `infra/` (`cp terraform.tfvars.example terraform.tfvars`, fill
  it in, `terraform apply`). Set `VITE_SAMPLES_BUCKET` (`.env.local` and the
  repository variable), then `pnpm upload-mainstage`.
- The bucket is **public** and the app loads it by default, with no sign-in,
  because Leadsheet has a single user for now. Make it private again before
  anyone else uses it. `?mysounds=off` switches them off in a browser (and
  drops the cache); `?mysounds=on` turns them back on.

## Solid `bare` template

The smallest useful Solid 2.0 app: `solid-js` + `@solidjs/web`, no router, no server dependencies.

**Deployment contract:** `vite build` emits a purely static site — deploy `dist/client` to any static host. No server, no `start` script: Node hosts that run `npm start` after building (Firebase App Hosting, most buildpacks) need either the platform's static product or the SSR flip — see `basic`'s README. The client ships only Solid and your component.

## How it works

There is no `index.html` and no mount file. `@solidjs/vite-plugin`'s turnkey mode (`start: true` in `vite.config.ts`) generates the entries around two conventions:

- **`src/App.tsx`** — the app. A plain default-exported component; everything you build lives under it.
- **`src/Document.tsx`** — the document shell, the new `index.html`. It renders the full `<html>` and is where head tags go (title, meta, favicon). It is compiled only into the prerendered static shell and adds **zero client-side JS**. Delete it to fall back to the plugin's built-in shell.

`vite build` prerenders the shell into `dist/client/index.html` and emits the client assets alongside it.

## Usage

Those templates dependencies are maintained via [pnpm](https://pnpm.io) via `pnpm up -Lri`.

This is the reason you see a `pnpm-lock.yaml`. That being said, any package manager will work. This file can be safely be removed once you clone a template.

```bash
$ npm install # or pnpm install or yarn install
```

### Learn more on the [Solid Website](https://solidjs.com) and come chat with us on our [Discord](https://discord.com/invite/solidjs)

## Available Scripts

In the project directory, you can run:

### `npm run dev`

Runs the app in the development mode.<br>
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

The page will reload if you make edits.<br>

### `npm run build`

Builds the static production site to `dist/client`.

### `npm run serve`

Serves the production build locally.

## The `ssr` flip

Streaming SSR is one boolean: add `ssr: true` next to `start: true` in `vite.config.ts`. `src/App.tsx` and `src/Document.tsx` carry over unchanged: `<HydrationScript />` is already in place in the Document (in client mode it is stripped from the static shell). The build then emits a request handler to `dist/server` instead of a purely static site; to run it on Node, use `start: { nodeServer: true }` so the build also emits a ready-to-run `dist/server/node.js` (`fullstack`'s README covers deployment).

## Growing out of `bare`

- **A router, file-system routes, per-page titles, and testing** come with the `basic` template — same structure, more floors.
- **A server** (data loading, mutations, sessions, API routes) is the `fullstack` template.

## This project was created with the [Solid CLI](https://github.com/solidjs-community/solid-cli)
