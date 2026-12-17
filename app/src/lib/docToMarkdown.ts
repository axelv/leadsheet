// A Google Doc (Docs API JSON) turned into the app's song markdown:
//   Title / Heading 1 → "#", Heading 2 → "##" (and so on)
//   consecutive monospace paragraphs → a ```text block, spaces kept, so
//     chords stay over the syllables they are typed above
//   a table with the header row "chord | E | A | D | G | B | e" → a ```guitar block
//   a table with the header row "chord | piano" → a ```piano block ("top E5" or "E3 G3 B3 C4")
//   bold → **…**
// Only the parts of the API's JSON the converter reads are typed here.

export type TextStyle = {
  bold?: boolean;
  weightedFontFamily?: { fontFamily?: string };
};

export type ParagraphElement = {
  textRun?: { content?: string; textStyle?: TextStyle };
  richLink?: { richLinkProperties?: { title?: string } };
};

export type Paragraph = {
  elements?: ParagraphElement[];
  paragraphStyle?: { namedStyleType?: string };
  bullet?: unknown;
};

export type TableCell = { content?: StructuralElement[] };
export type Table = { tableRows?: { tableCells?: TableCell[] }[] };

export type StructuralElement = { paragraph?: Paragraph; table?: Table };

export type Body = { content?: StructuralElement[] };

export type Tab = {
  tabProperties?: { tabId?: string; title?: string };
  documentTab?: { body?: Body };
  childTabs?: Tab[];
};

export type GoogleDoc = {
  documentId?: string;
  title?: string;
  /** Present without includeTabsContent: the first tab's body. */
  body?: Body;
  /** Present with includeTabsContent=true. */
  tabs?: Tab[];
};

/** One song from a Doc: the whole Doc, or one of its tabs. */
export type DocSong = { tabId?: string; title: string; markdown: string };

const MONOSPACE = /mono|courier|consol|code|inconsolata|cousine|menlo|monaco/i;
const STRINGS = ['E', 'A', 'D', 'G', 'B', 'e'];

/** Every tab of the Doc with content as a song; a Doc without tabs is one song. */
export function docToSongs(doc: GoogleDoc): DocSong[] {
  const title = doc.title?.trim() || 'Untitled';
  const tabs = flattenTabs(doc.tabs ?? []).filter((t) => t.documentTab?.body?.content?.length);
  if (!tabs.length) return [{ title, markdown: docToMarkdown(doc.body ?? {}, title) }];
  if (tabs.length === 1) return [{ tabId: tabs[0].tabProperties?.tabId, title, markdown: docToMarkdown(tabs[0].documentTab!.body!, title) }];
  return tabs
    .map((t) => {
      const name = t.tabProperties?.title?.trim() || title;
      return { tabId: t.tabProperties?.tabId, title: name, markdown: docToMarkdown(t.documentTab!.body!, name) };
    })
    .filter((s) => s.markdown.trim() !== `# ${s.title}`);
}

function flattenTabs(tabs: Tab[]): Tab[] {
  return tabs.flatMap((t) => [t, ...flattenTabs(t.childTabs ?? [])]);
}

/**
 * Convert one Doc body (or tab) to song markdown. `title` becomes the "#"
 * heading when the body has none of its own.
 */
export function docToMarkdown(body: Body, title?: string): string {
  const blocks: string[] = [];
  let mono: string[] = [];

  const endMono = () => {
    // blank lines at the edges of a chord block are spacing, not content
    while (mono.length && !mono[0].trim()) mono.shift();
    while (mono.length && !mono[mono.length - 1].trim()) mono.pop();
    if (mono.length) blocks.push('```text\n' + mono.join('\n') + '\n```');
    mono = [];
  };

  for (const el of body.content ?? []) {
    if (el.paragraph) {
      const p = el.paragraph;
      if (isMonospace(p)) {
        mono.push(...plainText(p).split('\n').map((l) => l.replace(/\s+$/, '')));
        continue;
      }
      endMono();
      const block = paragraphToMarkdown(p);
      if (block) blocks.push(block);
    } else if (el.table) {
      endMono();
      const block = tableToMarkdown(el.table);
      if (block) blocks.push(block);
    }
  }
  endMono();

  if (title && !blocks.some((b) => b.startsWith('# '))) blocks.unshift(`# ${escapeText(title)}`);
  return blocks.join('\n\n') + '\n';
}

// ---------------------------------------------------------------- paragraphs

/** The paragraph's text with the closing newline dropped; soft line breaks become "\n". */
function plainText(p: Paragraph): string {
  return (p.elements ?? [])
    .map(elementText)
    .join('')
    .replace(/\n$/, '');
}

/** A run's text; soft line breaks (vertical tab) become "\n", non-breaking spaces plain ones. */
function elementText(e: ParagraphElement): string {
  return (e.textRun?.content ?? e.richLink?.richLinkProperties?.title ?? '')
    .replaceAll('\v', '\n')
    .replaceAll('\r', '\n')
    .replaceAll('\u00a0', ' ');
}

/** Every run, blank ones included, is set in a monospace font. */
function isMonospace(p: Paragraph): boolean {
  const runs = (p.elements ?? []).filter((e) => e.textRun);
  return runs.length > 0 && runs.every((e) => MONOSPACE.test(e.textRun!.textStyle?.weightedFontFamily?.fontFamily ?? ''));
}

function paragraphToMarkdown(p: Paragraph): string {
  const style = p.paragraphStyle?.namedStyleType ?? 'NORMAL_TEXT';
  const level = style === 'TITLE' ? 1 : /^HEADING_([1-6])$/.exec(style)?.[1];

  if (level) {
    // headings are already bold in most styles: drop the markers
    const text = plainText(p).replace(/\s+/g, ' ').trim();
    return text ? `${'#'.repeat(+level)} ${escapeText(text)}` : '';
  }

  const text = inlineMarkdown(p.elements ?? []);
  if (!text.trim()) return '';
  // keep the Doc's line breaks inside a paragraph (backslash = hard break)
  const lines = text.split('\n').map((l) => l.trimEnd());
  const out = lines.join('\\\n');
  return p.bullet ? `- ${out}` : out;
}

/** Runs as markdown: text escaped, bold runs wrapped in ** with their edge spaces outside. */
function inlineMarkdown(elements: ParagraphElement[]): string {
  // join neighbouring runs of the same weight first, so "**a****b**" can't happen
  const runs: { text: string; bold: boolean }[] = [];
  for (const e of elements) {
    const text = elementText(e);
    if (!text) continue;
    const bold = !!e.textRun?.textStyle?.bold && !!text.trim();
    const last = runs[runs.length - 1];
    if (last && last.bold === bold) last.text += text;
    else runs.push({ text, bold });
  }
  const md = runs
    .map(({ text, bold }) => {
      if (!bold) return escapeText(text);
      // a bold run may span a line break: wrap each line on its own
      return text
        .split('\n')
        .map((line) => {
          const m = /^(\s*)(.*?)(\s*)$/.exec(line)!;
          return m[2] ? `${m[1]}**${escapeText(m[2])}**${m[3]}` : line;
        })
        .join('\n');
    })
    .join('');
  return md.replace(/\n$/, '');
}

/** Escape what marked would read as markup; chord names never need it. */
function escapeText(text: string): string {
  return text
    .replace(/[\\`*_[\]<>]/g, (c) => `\\${c}`)
    .replace(/^(\s*)([#+-]|\d+\.)(?=\s)/gm, '$1\\$2');
}

// -------------------------------------------------------------------- tables

function cellText(cell: TableCell): string {
  return (cell.content ?? [])
    .map((el) => (el.paragraph ? plainText(el.paragraph) : ''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tableToMarkdown(table: Table): string {
  const rows = (table.tableRows ?? []).map((r) => (r.tableCells ?? []).map(cellText));
  if (!rows.length) return '';
  if (isGuitarHeader(rows[0])) return guitarBlock(rows.slice(1));
  if (isPianoHeader(rows[0])) return pianoBlock(rows.slice(1));
  // any other table: a plain markdown table
  const width = Math.max(...rows.map((r) => r.length));
  const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => escapeText(r[i] ?? '').replace(/\|/g, '\\|')).join(' | ')} |`;
  return [line(rows[0]), `|${' --- |'.repeat(width)}`, ...rows.slice(1).map(line)].join('\n');
}

function isGuitarHeader(row: string[]): boolean {
  return row.length === 7 && /^(chord|chords)?$/i.test(row[0]) && row.slice(1).every((c, i) => c === STRINGS[i]);
}

/** The ```guitar block: names in one column, then one fret column per string. */
function guitarBlock(rows: string[][]): string {
  const shapes = rows
    .filter((r) => r[0])
    .map((r) => ({
      name: r[0].replace(/\s+/g, ''),
      // a blank cell is a string not played
      frets: r.slice(1, 7).map((f) => (/^\d+$/.test(f) ? f : 'x')),
    }));
  if (!shapes.length) return '';
  const nameWidth = Math.max(9, ...shapes.map((s) => s.name.length + 2));
  const cols = (cells: string[]) => cells.map((c) => c.padEnd(2)).join(' ').trimEnd();
  const lines = [' '.repeat(nameWidth) + cols(STRINGS), ...shapes.map((s) => s.name.padEnd(nameWidth) + cols(s.frets))];
  return '```guitar\n' + lines.join('\n') + '\n```';
}

function isPianoHeader(row: string[]): boolean {
  return row.length === 2 && /^(chord|chords)?$/i.test(row[0]) && /^piano$/i.test(row[1]);
}

/** The ```piano block: names in one column, then the top note or the notes. */
function pianoBlock(rows: string[][]): string {
  const voicings = rows.filter((r) => r[0] && r[1]).map((r) => ({ name: r[0].replace(/\s+/g, ''), notes: r[1] }));
  if (!voicings.length) return '';
  const nameWidth = Math.max(9, ...voicings.map((v) => v.name.length + 2));
  return '```piano\n' + voicings.map((v) => v.name.padEnd(nameWidth) + v.notes).join('\n') + '\n```';
}
