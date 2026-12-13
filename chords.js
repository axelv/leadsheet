// Chord-sheet rendering for ```text blocks in the song markdown files.
// - Chord lines (only chords + annotations) placed above a lyric line are
//   positioned over the lyric character at the same column.
// - Lyrics render in the normal (proportional) font.
// - Chord names are typeset: ♯/♭, minor "m" inline, extensions superscript.
// - Blocks containing tablature stay monospace.
(function (root) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const CHORD_RE = /^([A-G])([#b]?)(m(?!aj))?((?:maj|Maj|min|dim|aug|sus|add|no|M|[0-9]+|[#b](?=[0-9])|\(|\)|\+|\/(?=[0-9]))*)(?:\/([A-G][#b]?))?$/;
  const ANNOT_RE = /^(?:x\d+|\d+x|\(.*\)|->|→|-|–|—-?|·|\||:)$/;
  const LABEL_RE = /^(?:intro|outro|instrumental|verse|chorus|refrein|strofe|bridge)$/i;
  const TAB_RE = /^\s*[eEBGDA]\s*\||^-(\s|$)/;

  const acc = s => s.replace(/#/g, '♯').replace(/b(?=[0-9])/g, '♭');

  function isChord(tok) {
    return CHORD_RE.test(tok);
  }

  // Typeset name only (no wrapper), e.g. "F#m7" -> F♯m<sup>7</sup>
  function chordInner(tok) {
    const m = CHORD_RE.exec(tok);
    if (!m) return esc(tok);
    const [, rootNote, accidental, minor, ext, bass] = m;
    let h = rootNote + (accidental === '#' ? '♯' : accidental === 'b' ? '♭' : '');
    if (minor) h += 'm';
    if (ext) h += `<sup>${esc(acc(ext))}</sup>`;
    if (bass) h += `/${bass[0]}${bass[1] === '#' ? '♯' : bass[1] === 'b' ? '♭' : ''}`;
    return h;
  }

  function chordHTML(tok) {
    if (!CHORD_RE.test(tok)) return esc(tok);
    return `<span class="ch" data-chord="${esc(tok)}">${chordInner(tok)}</span>`;
  }

  // Move a chord symbol up (n > 0) or down by n semitones, keeping its quality and extensions.
  const PCS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const pcOf = (l, a) => (PCS[l] + (a === '#' ? 1 : a === 'b' ? -1 : 0) + 12) % 12;
  function transpose(tok, n) {
    const m = CHORD_RE.exec(tok);
    if (!m || !n) return tok;
    const [, l, a, minor, ext, bass] = m;
    const root = (pcOf(l, a) + n + 120) % 12;
    // flat spelling for F B♭ E♭ A♭ major and D G C F B♭ minor; sharps otherwise (guitar habit)
    const flat = (minor ? [2, 7, 0, 5, 10] : [5, 10, 3, 8]).includes(root);
    const names = flat ? FLATS : SHARPS;
    let out = names[root] + (minor || '') + (ext || '');
    if (bass) out += '/' + names[(pcOf(bass[0], bass[1]) + n + 120) % 12];
    return out;
  }

  // Tokens with their column; a token starting with "(" runs to the closing ")".
  function tokenize(line) {
    const out = [];
    const re = /\([^)]*\)|\S+/g;
    let m;
    while ((m = re.exec(line))) out.push({ col: m.index, text: m[0] });
    return out;
  }

  function isChordLine(line) {
    const toks = tokenize(line);
    if (!toks.length) return false;
    let chords = 0;
    for (const t of toks) {
      if (isChord(t.text)) chords++;
      else if (!ANNOT_RE.test(t.text) && !LABEL_RE.test(t.text)) return false;
    }
    return chords > 0;
  }

  function tokenHTML(t) {
    return isChord(t.text) ? chordHTML(t.text) : `<span class="ann">${esc(t.text)}</span>`;
  }

  function chordRow(line) {
    return `<div class="row chords-only">${tokenize(line).map(tokenHTML).join('')}</div>`;
  }

  // Each segment: chord on top, the lyric text from that column to the next chord below.
  function pairRow(chordLine, lyric) {
    const toks = tokenize(chordLine);
    const last = toks[toks.length - 1];
    if (lyric.length < last.col) lyric = lyric.padEnd(last.col, ' ');
    let html = '';
    if (toks[0].col > 0) html += seg('', lyric.slice(0, toks[0].col));
    toks.forEach((t, i) => {
      const end = i + 1 < toks.length ? toks[i + 1].col : lyric.length;
      html += seg(tokenHTML(t), lyric.slice(t.col, end));
    });
    return `<div class="row">${html}</div>`;
  }

  function seg(chord, text) {
    const t = text.length ? esc(text) : '';
    return `<span class="seg"><span class="c">${chord || '&nbsp;'}</span><span class="l">${t || '&nbsp;'}</span></span>`;
  }

  function renderSheet(text) {
    const lines = text.replace(/\s+$/, '').split('\n');
    if (lines.some(l => TAB_RE.test(l))) {
      return `<pre class="tab">${esc(text.replace(/\s+$/, ''))}</pre>`;
    }
    let html = '';
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) { html += '<div class="row blank"></div>'; continue; }
      if (isChordLine(line)) {
        const next = lines[i + 1];
        // Only lines laid out by position (indented, or with wide gaps) are placed over the
        // lyric; "Bm A G6"-style lines just list the chords for the line below.
        const positioned = /^\s/.test(line) || /\S\s{5,}\S/.test(line);
        if (positioned && next !== undefined && next.trim() && !isChordLine(next) && !TAB_RE.test(next)) {
          html += pairRow(line, next);
          i++;
        } else {
          html += chordRow(line);
        }
        continue;
      }
      html += `<div class="row lyric">${esc(line)}</div>`;
    }
    return `<div class="sheet">${html}</div>`;
  }

  // Typeset chord names found in ordinary text (headings, paragraphs).
  function typesetInlineChords(container, doc) {
    const walker = doc.createTreeWalker(container, 4 /* SHOW_TEXT */);
    const nodes = [];
    while (walker.nextNode()) {
      const n = walker.currentNode;
      // skip code, rendered sheets and the explanatory note of "Guitar chords" sections
      if (n.parentElement.closest('pre, code, .sheet, table, .ch, p.sec-guitar')) continue;
      if (/(^|\s)[A-G]/.test(n.nodeValue)) nodes.push(n);
    }
    for (const n of nodes) {
      // split off an unmatched closing ")" so "(= D9)" yields the chord D9
      const parts = n.nodeValue.split(/(\s+)/).flatMap(p =>
        p.endsWith(')') && !p.includes('(') ? [p.slice(0, -1), ')'] : [p]);
      if (!parts.some(p => isChord(p))) continue;
      const span = doc.createElement('span');
      span.innerHTML = parts.map(p => (isChord(p) ? chordHTML(p) : esc(p))).join('');
      n.replaceWith(...span.childNodes);
    }
  }

  const api = { renderSheet, chordHTML, chordInner, transpose, isChord, isChordLine, typesetInlineChords };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Chords = api;
})(this);
