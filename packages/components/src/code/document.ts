import { widthInColumns, wrapBreaks } from './columns';

/**
 * The text a code editor holds: lines, kept in leaves of a few hundred.
 *
 * One string cannot hold a file of a hundred thousand lines and take a
 * keystroke: each would copy five megabytes. One array of lines can take
 * the keystroke, but not answer "which line is this offset in" without
 * adding up every line before it. So the lines are kept in leaves, and
 * each leaf keeps the sums an editor asks for: how many characters it
 * holds, how wide its widest line is, how many rows it wraps to. An edit
 * changes one leaf, and a question walks a few hundred leaves' sums and
 * then one leaf.
 *
 * The audit of Gesso asked for a piece table and a line-height index.
 * This is both in one structure: an edit costs a leaf whatever the size
 * of the file, as a piece table's does, and it stays lines throughout,
 * which is what drawing, colouring and wrapping want. A line's own
 * facts (its columns, its breaks, its colours) sit on the line, so an
 * edit elsewhere keeps them and an edit to it drops them, with nothing
 * to keep in step.
 *
 * Offsets count UTF-16 code units, as strings do, with one for each line
 * break however the file spells it. Lines, rows and columns count from 0
 * here; what an application is told counts from 1 (`CodeEditor.ts`).
 */

/** Lines a leaf holds before it is split, and fewer than which it joins its neighbour. */
const LEAF_MOST = 512;
const LEAF_LEAST = 64;

/** A state that has not been worked out: no language's own, so it equals none of them. */
export const UNKNOWN: unique symbol = Symbol('unknown');

/** A line, and what has been worked out about it. A changed line is a new one. */
export class CodeLine {
  /** Its width in columns; -1 until asked. */
  columns = -1;
  /** Where it wraps, for the width in `wrappedAt`. */
  breaks: readonly number[] = [];
  wrappedAt = 0;
  /** The language's state before and after it; see `highlight.ts`. */
  before: unknown = UNKNOWN;
  after: unknown = UNKNOWN;
  /** Its coloured runs, and the state they were worked out from. */
  runs: Uint32Array | null = null;
  runsFrom: unknown = UNKNOWN;
  /** Where its characters are drawn; see `geometry.ts`. */
  geometry: unknown = null;

  constructor(readonly text: string) {}
}

interface Leaf {
  lines: CodeLine[];
  /** Characters, one more for each line's break. */
  length: number;
  /** Its widest line in columns, and its rows; -1 until asked. */
  widest: number;
  rows: number;
  /** Its lines joined, for `text`. */
  joined: string | null;
}

/** A replacement: what is between two offsets becomes `insert`. */
export interface CodeChange {
  readonly from: number;
  readonly to: number;
  readonly insert: string;
}

const BREAK = /\r\n|\r|\n/;

export class CodeDocument {
  private leaves: Leaf[] = [];
  /** The first line, offset and row of each leaf; rebuilt when asked for after an edit. */
  private firstLine: number[] = [];
  private firstOffset: number[] = [];
  private firstRow: number[] = [];
  private placed = false;
  private rowsPlaced = false;
  private lines = 0;
  private characters = 0;
  private wrap = 0;
  private tabs: number;
  private joined: string | null = null;
  /** How the file breaks its lines, kept so that saving it changes only what was edited. */
  readonly eol: '\n' | '\r\n';
  /**
   * How many lines from the top have a known colouring state; an edit
   * brings it back to the line it touched. See `highlight.ts`.
   */
  coloured = 0;

  constructor(text: string, tabSize = 2) {
    this.tabs = tabSize;
    const first = text.indexOf('\n');
    this.eol = first > 0 && text.charCodeAt(first - 1) === 13 ? '\r\n' : '\n';
    this.setLeaves(leavesOf(text.split(BREAK).map(line => new CodeLine(line))));
    // The string it was made from is its text, unless it mixes line breaks or has a lone return in it.
    this.joined = text.includes('\r') ? null : text;
  }

  private setLeaves(leaves: Leaf[]): void {
    this.leaves = leaves;
    this.moved();
  }

  private moved(): void {
    this.placed = false;
    this.rowsPlaced = false;
    this.joined = null;
  }

  /** Rebuilds the leaves' places: one step a leaf, whatever they hold. */
  private place(): void {
    if (this.placed) {
      return;
    }
    let line = 0;
    let offset = 0;
    this.firstLine.length = this.leaves.length;
    this.firstOffset.length = this.leaves.length;
    for (let i = 0; i < this.leaves.length; i++) {
      this.firstLine[i] = line;
      this.firstOffset[i] = offset;
      line += this.leaves[i].lines.length;
      offset += this.leaves[i].length;
    }
    this.lines = line;
    // The last line has no break after it.
    this.characters = offset - 1;
    this.placed = true;
  }

  get lineCount(): number {
    this.place();
    return this.lines;
  }

  get length(): number {
    this.place();
    return this.characters;
  }

  get tabSize(): number {
    return this.tabs;
  }

  /** The whole text, its lines broken as the file breaks them. */
  get text(): string {
    if (this.joined === null) {
      this.joined = this.leaves
        .map(leaf => (leaf.joined ??= leaf.lines.map(line => line.text).join(this.eol)))
        .join(this.eol);
    }
    return this.joined;
  }

  line(index: number): CodeLine {
    this.place();
    const leaf = last(this.firstLine, index);
    return this.leaves[leaf].lines[index - this.firstLine[leaf]];
  }

  /** Calls `visit` with the lines from `from` up to and not including `to`, until it says false. */
  each(from: number, to: number, visit: (line: CodeLine, index: number) => boolean | void): void {
    this.place();
    let leaf = last(this.firstLine, from);
    let at = from - this.firstLine[leaf];
    for (let index = from; index < to && leaf < this.leaves.length; index++) {
      if (visit(this.leaves[leaf].lines[at], index) === false) {
        return;
      }
      if (++at === this.leaves[leaf].lines.length) {
        leaf++;
        at = 0;
      }
    }
  }

  /** The offset a line starts at. */
  offsetOfLine(index: number): number {
    this.place();
    const leaf = last(this.firstLine, index);
    let offset = this.firstOffset[leaf];
    const { lines } = this.leaves[leaf];
    for (let i = 0; i < index - this.firstLine[leaf]; i++) {
      offset += lines[i].text.length + 1;
    }
    return offset;
  }

  /** The line an offset is in, and how far into it; an offset outside the text is its nearest end. */
  position(offset: number): { readonly line: number; readonly column: number } {
    this.place();
    const at = Math.max(0, Math.min(offset, this.characters));
    const leaf = last(this.firstOffset, at);
    const { lines } = this.leaves[leaf];
    let left = at - this.firstOffset[leaf];
    let i = 0;
    while (left > lines[i].text.length) {
      left -= lines[i].text.length + 1;
      i++;
    }
    return { line: this.firstLine[leaf] + i, column: left };
  }

  /** The offset of a line and a column, each brought into the text. */
  offset(line: number, column: number): number {
    const at = Math.max(0, Math.min(line, this.lineCount - 1));
    return this.offsetOfLine(at) + Math.max(0, Math.min(column, this.line(at).text.length));
  }

  /** The text between two offsets, its lines broken by `\n`. */
  slice(from: number, to: number): string {
    if (to <= from) {
      return '';
    }
    const start = this.position(from);
    const end = this.position(to);
    if (start.line === end.line) {
      return this.line(start.line).text.slice(start.column, end.column);
    }
    const parts: string[] = [];
    this.each(start.line, end.line + 1, (line, index) => {
      parts.push(
        index === start.line
          ? line.text.slice(start.column)
          : index === end.line
            ? line.text.slice(0, end.column)
            : line.text
      );
    });
    return parts.join('\n');
  }

  /**
   * Makes a change and answers the text it took out. What the change
   * inserts may break its lines any way; they are kept as breaks.
   */
  replace(from: number, to: number, insert: string): string {
    const removed = this.slice(from, to);
    const start = this.position(from);
    const end = this.position(to);
    this.coloured = Math.min(this.coloured, start.line);
    const a = last(this.firstLine, start.line);
    const b = last(this.firstLine, end.line);
    const inA = start.line - this.firstLine[a];
    const inB = end.line - this.firstLine[b];
    const head = this.leaves[a].lines[inA].text.slice(0, start.column);
    const tail = this.leaves[b].lines[inB].text.slice(end.column);
    this.moved();
    if (start.line === end.line && !BREAK.test(insert)) {
      const leaf = this.leaves[a];
      leaf.lines[inA] = new CodeLine(head + insert + tail);
      leaf.length += insert.length - removed.length;
      forget(leaf);
      return removed;
    }
    const added = insert.split(BREAK);
    added[0] = head + added[0];
    added[added.length - 1] += tail;
    let lines = this.leaves[a].lines.slice(0, inA).concat(
      added.map(text => new CodeLine(text)),
      this.leaves[b].lines.slice(inB + 1)
    );
    // A leaf left with little joins the one after it, so that a file
    // edited all day is not left in slivers.
    let after = b + 1;
    if (lines.length < LEAF_LEAST && after < this.leaves.length) {
      lines = lines.concat(this.leaves[after].lines);
      after++;
    }
    this.leaves = this.leaves.slice(0, a).concat(leavesOf(lines), this.leaves.slice(after));
    return removed;
  }

  /** The widest line, in columns. */
  get columns(): number {
    let widest = 0;
    for (const leaf of this.leaves) {
      if (leaf.widest < 0) {
        leaf.widest = 0;
        for (const line of leaf.lines) {
          leaf.widest = Math.max(leaf.widest, this.columnsOf(line));
        }
      }
      widest = Math.max(widest, leaf.widest);
    }
    return widest;
  }

  private columnsOf(line: CodeLine): number {
    if (line.columns < 0) {
      line.columns = widthInColumns(line.text, this.tabs);
    }
    return line.columns;
  }

  // ------------------------------------------------------------------ rows

  /**
   * Wraps lines at `columns`, or not at all at 0; and how wide a tab is.
   * True when either changed.
   */
  setLayout(columns: number, tabSize: number): boolean {
    const wrap = columns > 0 ? Math.max(1, Math.floor(columns)) : 0;
    if (wrap === this.wrap && tabSize === this.tabs) {
      return false;
    }
    const retab = tabSize !== this.tabs;
    this.wrap = wrap;
    this.tabs = tabSize;
    for (const leaf of this.leaves) {
      leaf.rows = -1;
      if (retab) {
        leaf.widest = -1;
        for (const line of leaf.lines) {
          line.columns = -1;
          line.wrappedAt = 0;
          line.geometry = null;
        }
      }
    }
    this.rowsPlaced = false;
    return true;
  }

  /** The offsets in a line its second and later rows start at. */
  breaksOf(line: CodeLine): readonly number[] {
    if (this.wrap === 0) {
      return NO_BREAKS;
    }
    if (line.wrappedAt !== this.wrap) {
      line.breaks = wrapBreaks(line.text, this.wrap, this.tabs, this.columnsOf(line));
      line.wrappedAt = this.wrap;
    }
    return line.breaks;
  }

  private placeRows(): void {
    this.place();
    if (this.rowsPlaced) {
      return;
    }
    let row = 0;
    this.firstRow.length = this.leaves.length + 1;
    for (let i = 0; i < this.leaves.length; i++) {
      const leaf = this.leaves[i];
      if (leaf.rows < 0) {
        leaf.rows = leaf.lines.length;
        if (this.wrap > 0) {
          for (const line of leaf.lines) {
            leaf.rows += this.breaksOf(line).length;
          }
        }
      }
      this.firstRow[i] = row;
      row += leaf.rows;
    }
    this.firstRow[this.leaves.length] = row;
    this.rowsPlaced = true;
  }

  /** How many rows the text is drawn in: its lines, and what they wrap to. */
  get rowCount(): number {
    if (this.wrap === 0) {
      return this.lineCount;
    }
    this.placeRows();
    return this.firstRow[this.leaves.length];
  }

  /** The first row of a line. */
  rowOfLine(index: number): number {
    if (this.wrap === 0) {
      return index;
    }
    this.placeRows();
    const leaf = last(this.firstLine, index);
    const { lines } = this.leaves[leaf];
    let row = this.firstRow[leaf];
    for (let i = 0; i < index - this.firstLine[leaf]; i++) {
      row += 1 + this.breaksOf(lines[i]).length;
    }
    return row;
  }

  /** The line a row is in, and which of the line's rows it is. */
  lineAtRow(row: number): { readonly line: number; readonly part: number } {
    const at = Math.max(0, Math.min(row, this.rowCount - 1));
    if (this.wrap === 0) {
      return { line: at, part: 0 };
    }
    this.placeRows();
    const leaf = Math.min(last(this.firstRow, at), this.leaves.length - 1);
    const { lines } = this.leaves[leaf];
    let left = at - this.firstRow[leaf];
    let i = 0;
    for (;;) {
      const rows = 1 + this.breaksOf(lines[i]).length;
      if (left < rows) {
        return { line: this.firstLine[leaf] + i, part: left };
      }
      left -= rows;
      i++;
    }
  }
}

const NO_BREAKS: readonly number[] = Object.freeze([]);

/** The last index whose value is at most `value`: which leaf a line, an offset or a row is in. */
function last(starts: readonly number[], value: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (starts[middle] <= value) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return low;
}

function forget(leaf: Leaf): void {
  leaf.widest = -1;
  leaf.rows = -1;
  leaf.joined = null;
}

function leavesOf(lines: readonly CodeLine[]): Leaf[] {
  const leaves: Leaf[] = [];
  // Even shares, so that no split leaves a sliver behind.
  const count = Math.max(1, Math.ceil(lines.length / LEAF_MOST));
  const share = Math.ceil(lines.length / count);
  for (let from = 0; from < lines.length; from += share) {
    const part = lines.slice(from, from + share);
    let length = 0;
    for (const line of part) {
      length += line.text.length + 1;
    }
    leaves.push({ lines: part, length, widest: -1, rows: -1, joined: null });
  }
  return leaves;
}
