# Leadsheet — Vision

> A plain-text song sheet that a band can scribble on, and that plays back what you meant when you come back to it weeks later.

Leadsheet is to songs what [markwhen](https://markwhen.com) is to timelines: you write a text file that reads fine on its own, and the app turns it into something you can *use* — transposed, voiced, playable.

## The problem

Bands that don't play together every week lose their songs between rehearsals.

The songwriter writes down what they need: lyrics and the chord names they play. That is a good start, but it is *their* view of the song:

- **The chords are written for a capo.** "G D Em C, capo 2" is what the guitarist plays, not what sounds. Every other player has to transpose in their head, every time.
- **The chord name is not the voicing.** `C` doesn't say that the piano plays `C/E` in the second verse, or that the nice part was the open fifth in the left hand.
- **The best ideas aren't chords at all.** A four-note fill into the chorus, the melody of a hook someone hummed, the rhythm of the intro. They get played once, liked, and forgotten.

Three weeks later you sit at the piano with the sheet and remember that *something* was good, but not what.

## Who it's for

**A band that wants a shared surface for a growing song.** A song starts as one person's lyrics and chords, then picks up everyone's ideas over rehearsals: a voicing, a fill, a bass line, a new bridge, a groove someone recorded. Leadsheet is where all of that collects, in one place the whole band reads from.

Everyone writes into the same song, each in their own layer. The songwriter should be able to keep writing the way they already do (lyrics and chords in a Google Doc or text file) without learning anything new. The pianist, guitarist or bassist adds their part next to it, and sees the song from their own instrument.

## Two moments

Everything in Leadsheet serves one of two moments. When they conflict, recall wins over capture only if capture stays under a few seconds.

### 1. Capture — at rehearsal, mid-song, hands half on the instrument

- Writing an idea down takes **seconds**, on a phone, in the same document the songwriter uses.
- The notation is **forgiving**: what you'd type in a WhatsApp message to a bandmate (`piano: C/E here`, `fill: e f# g a`) should already mean something.
- You **annotate, you don't rewrite**. Your additions sit next to the songwriter's lines; their words and chords stay theirs.

### 2. Recall — weeks later, at the instrument, about to play

- The sheet shows **what to play on your instrument**: chords at sounding pitch (or at the capo *you* use), your voicings, your licks, where they go.
- You can **hear it**: tap a chord to hear the voicing, tap a lick to hear the notes. Hearing is how musicians remember.
- It's **readable from a music stand**: big, calm, one section at a time if you want, nothing to click while you play.

## Principles

1. **The text is the source of truth.** A song is a markdown file or a Google Doc. No database, no lock-in, no export. If Leadsheet disappeared tomorrow, every song would still be a readable lead sheet.
2. **Degrade gracefully.** Every bit of notation must read sensibly as raw text. Someone who never opened the app should still understand `C/E` and `fill: e f# g a`.
3. **Write what you play, see what you need.** Write chords as you play them (capo shapes, your own voicing). The app converts, never the musician.
4. **Layers, not edits.** The songwriter's chords are the base layer. Piano voicings, guitar shapes, licks and notes are layers on top, each attributable to an instrument, each switchable on or off.
5. **Hearing beats reading.** Anything with pitches in it can be played back. A voicing you can't hear is one you'll misread.
6. **Small notation, not engraving.** This is not a score editor. If an idea needs more than a line of text, it belongs in a recording, not in new syntax.
7. **Works where the band already is.** Google Drive, a shared link, a phone at rehearsal, an iPad on the piano. Offline once opened.
8. **Your editor first.** Songs are written wherever the band already writes them, and Leadsheet shows the result. For `.md` files there is also a small built-in editor: plain markdown next to a live preview, written back only when you save, never over someone else's change without asking. Google Docs are never written to.
9. **Composable notation.** Each piece of notation (a chord, a voicing, a lick, a link) works on its own and combines with the others, and can be anchored at whatever level fits: a word, a chord, a line, a section or the whole song.

## What exists today

- Markdown songs with chords above lyrics in ```` ```text ```` blocks, sections as headings.
- Capo-aware transposition: the song says `Capo 2`, you pick your own capo (or none) and every chord moves.
- A chord panel with piano and guitar diagrams; custom guitar shapes in ```` ```guitar ```` blocks.
- Tabs for any number of strings, drawn from plain ASCII tab in ```` ```tab ```` blocks.
- Chord playback on piano and guitar.
- Songs from Google Drive (Docs and `.md`), local files, installable PWA.

So the **songwriter's layer** and **the capo problem** are largely solved. The vision below is about the **player's layer**: voicings and ideas.

## Where it goes next

### Voicings: say which notes, not just which chord

- Slash chords and inversions rendered and played correctly (`C/E`, `Am/G`).
- A light way to pin an exact piano voicing to a chord, once, for the whole song: e.g. in a ```` ```piano ```` block, `C   E3 G3 C4 | G4` (left hand | right hand), mirroring how ```` ```guitar ```` blocks pin shapes.
- Overrides for one occurrence of a chord. (A ```` ```piano ```` block inside a section already voices that section its own way.)
- The chord panel shows *your* voicing when one exists, and the textbook one otherwise.

### Ideas: licks, fills and melody fragments

- A one-line notation for short phrases, placed at a spot in the song: note names with optional octave and rough rhythm (`e f# g a-`, or a small ABC-like subset). Good enough to remember, not to publish.
- Playable inline: tap and hear it at the song's tempo, in the song's (transposed) key.
- Shown as a small marker on the lyric line where it happens, expanded on tap, so the sheet stays clean.

### Recall mode

- A performance view: large type, current section in focus, your layers on, everyone else's off.
- "Show me only what's new since last rehearsal."

### Band, lightly

- Each player's additions sit inline, tagged by instrument (`piano:`, `gtr:`, `bass:`), so one shared Doc carries everyone's layer and each person filters to their own.
- Where an idea is bigger than a line of text, link to a supporting file (`[intro riff](intro.mid)`, `[bridge groove](bridge.m4a)`) at the spot it belongs. Leadsheet plays it in place.
- No accounts beyond what Google Drive already gives; sharing is sharing the Doc.

## What it is not

- **Not a notation/engraving tool** (MuseScore, Sibelius). No staves to edit, no bar-perfect rhythm.
- **Not a DAW or recorder.** Leadsheet doesn't record. It can link to supporting files (a MIDI file, an audio clip) from inside a song, and play them, but capturing them happens elsewhere.
- **Not a song library or chord-search site.** It's for your band's own songs.
- **Not a collaborative editor.** Google Docs already does real-time editing and comments; Leadsheet reads them. The built-in editor is for quick changes to `.md` songs.

## How we'll know it works

- Coming back to a song after a month, you can play your part along with the singer **on the first run-through**.
- Adding an idea during rehearsal takes **under ten seconds** and doesn't interrupt the song.
- The songwriter never has to change how they write.

## Decisions

- **Annotations live inline**, in the same text as the songwriter's chords and lyrics, tagged by instrument and filtered in the view. Supporting material (MIDI, audio) lives in separate files, linked from the spot in the song where it belongs.
- **Ideas can be anchored at any level**: a word, a chord, a line, a section or the whole song. The notation is composable, not tied to one anchor type.
- **No voice-memo capture.** Leadsheet doesn't record. Linking to an existing audio file is fine; recording one isn't Leadsheet's job.
- **Writing is limited to `.md` files**, local or in Drive, on an explicit save. Google Docs stay read-only in Leadsheet. (This replaces the earlier decision to have no write mode.)

## Open questions

- **How much rhythm in lick notation?** Note names alone are fast but ambiguous; any rhythm syntax slows capture. A starting point: tempo from the song, even notes by default, a hold mark (`-`) as the only extra, and a link to a MIDI file when the rhythm really matters. Worth testing on real licks before deciding.
- **Capture on a phone in Google Docs** is clumsy for monospace chord lines, and Leadsheet doesn't write to Docs, so it can't help there directly. The notation has to be easy to type on a phone keyboard, and to read outside a monospace block.
