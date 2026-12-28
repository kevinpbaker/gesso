import { nextGraphemeEnd, previousGraphemeStart } from 'gesso-core';

import { CodeDocument, type CodeChange, type CodeFold } from './document';
import { applyChanges, CodeHistory, type EditKind } from './history';
import type { CodeLanguage } from './language';
import {
  endOf,
  isCaret,
  mapOffset,
  one,
  ranges,
  startOf,
  wordAt,
  wordEnd,
  wordStart,
  type CodeSelection,
  type Range,
  type Ranges
} from './selection';

export type MoveUnit = 'character' | 'word' | 'line' | 'row' | 'page' | 'document';

export interface ModelOptions {
  /** What one step of indentation is: a tab, or some spaces. */
  indent: string;
  language: CodeLanguage | null;
  readOnly: boolean;
  /** Rows a page is, for Page Up and Page Down. */
  page: number;
  /** Where a column of a line is drawn across its row, and back: how up and down keep their place. */
  xOf(line: number, column: number, part: number): number;
  columnAt(line: number, part: number, x: number): number;
}

/** What happened, for whoever draws it. */
export interface ModelChange {
  /** The text changed. */
  readonly text: boolean;
  /** Text an input method has not committed yet: drawn, and not told to the application. */
  readonly composing: boolean;
  /** Bring the main caret into view. */
  readonly reveal: boolean;
}

const BRACKETS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };
const OPENERS = '([{';
const CLOSERS = ')]}';

/**
 * A code editor with no screen: the text, the carets, and everything a
 * key or an application can do to them. Drawing, scrolling, the pointer
 * and the platform are `CodeEditor.ts`'s.
 *
 * Every edit is a list of changes, one or more for each caret, made at
 * once and undone at once. Nothing here asks how many carets there are.
 */
export class CodeModel {
  document: CodeDocument;
  private held: Ranges = one({ anchor: 0, head: 0 });
  private history = new CodeHistory(() => this.now());
  /** The stretches an input method is composing in, one for each caret, while it is. */
  private composition: { starts: number[]; length: number; readonly base: string[]; readonly before: Ranges } | null =
    null;
  /** What a copy with nothing selected took, so pasting it puts whole lines back as lines. */
  private lineCopy: string | null = null;

  constructor(
    text: string,
    readonly options: ModelOptions,
    private readonly changed: (change: ModelChange) => void = () => {},
    private readonly now: () => number = () => Date.now()
  ) {
    this.document = new CodeDocument(text);
  }

  get selections(): Ranges {
    return this.held;
  }

  get main(): Range {
    return this.held.all[this.held.main];
  }

  /** The text being composed, for its underline. */
  get composing(): readonly CodeSelection[] {
    const open = this.composition;
    return open === null ? [] : open.starts.map(start => ({ anchor: start, head: start + open.length }));
  }

  /**
   * Another text, as opening another file is: its history starts empty.
   * The caret stays where it was, since a file read again, or put in
   * order by a formatter, is mostly the same one; what was selected is not
   * there to select.
   */
  load(text: string): void {
    const { head } = this.main;
    this.composition = null;
    this.document = new CodeDocument(text, this.document.tabSize);
    this.history = new CodeHistory(() => this.now());
    const at = Math.min(head, this.document.length);
    this.held = one({ anchor: at, head: at });
    this.changed({ text: true, composing: false, reveal: false });
  }

  // ------------------------------------------------------------------ selecting

  select(list: readonly Range[], main = list.length - 1, reveal = true): void {
    const most = this.document.length;
    const clamp = (offset: number): number => Math.max(0, Math.min(Math.trunc(offset) || 0, most));
    this.held = ranges(
      list.length === 0
        ? [{ anchor: this.main.head, head: this.main.head }]
        : list.map(range => ({ ...range, anchor: clamp(range.anchor), head: clamp(range.head) })),
      Math.max(0, main)
    );
    this.openHeld();
    this.history.breakRun();
    this.changed({ text: false, composing: false, reveal });
  }

  selectAll(): void {
    // Not `select`, which would open a fold the text ends in.
    this.held = one({ anchor: 0, head: this.document.length });
    this.history.breakRun();
    this.changed({ text: false, composing: false, reveal: false });
  }

  /** Back to one caret, or from a selection to its caret. False when there was nothing to give up. */
  simplify(): boolean {
    if (this.held.all.length > 1) {
      this.select([this.main]);
      return true;
    }
    if (!isCaret(this.main)) {
      this.select([{ anchor: this.main.head, head: this.main.head }]);
      return true;
    }
    return false;
  }

  move(unit: MoveUnit, direction: -1 | 1, extend: boolean): void {
    this.select(
      this.held.all.map(range => {
        if (!extend && !isCaret(range) && unit === 'character') {
          // A plain arrow over a selection lands on the side it points to.
          const side = direction < 0 ? startOf(range) : endOf(range);
          return { anchor: side, head: side };
        }
        const from =
          !extend && !isCaret(range) && (unit === 'row' || unit === 'page')
            ? direction < 0
              ? startOf(range)
              : endOf(range)
            : range.head;
        const { offset: to, goal } = this.step(from, unit, direction, from === range.head ? range.goal : undefined);
        const offset = this.shown(to, direction);
        return { anchor: extend ? range.anchor : offset, head: offset, goal };
      }),
      this.held.main
    );
  }

  /** An offset, or the nearest one that way that is not folded away. */
  private shown(offset: number, direction: -1 | 1): number {
    const { document } = this;
    const { line } = document.position(offset);
    const holder = document.shownLine(line);
    const next = holder + document.line(holder).folded + 1;
    return holder === line
      ? offset
      : direction > 0 && next < document.lineCount
        ? document.offsetOfLine(next)
        : document.offset(holder, Infinity);
  }

  /** Where a step from an offset lands. */
  private step(
    from: number,
    unit: MoveUnit,
    direction: -1 | 1,
    goal?: number
  ): { readonly offset: number; readonly goal?: number } {
    const { document } = this;
    if (unit === 'document') {
      return { offset: direction < 0 ? 0 : document.length };
    }
    const { line, column } = document.position(from);
    const { text } = document.line(line);
    const start = from - column;
    if (unit === 'row' || unit === 'page') {
      return this.vertical(line, column, direction * (unit === 'page' ? Math.max(1, this.options.page) : 1), goal);
    }
    if (unit === 'line') {
      return { offset: start + this.lineEdge(line, column, direction) };
    }
    if (direction < 0 && column === 0) {
      return { offset: Math.max(0, from - 1) };
    }
    if (direction > 0 && column === text.length) {
      return { offset: Math.min(document.length, from + 1) };
    }
    const to =
      unit === 'word'
        ? direction < 0
          ? wordStart(text, column)
          : wordEnd(text, column)
        : direction < 0
          ? previousGraphemeStart(text, column)
          : nextGraphemeEnd(text, column);
    return { offset: start + to };
  }

  /** Up or down by drawn rows, returning to the place across the line the run of moves began at. */
  private vertical(line: number, column: number, by: number, goal?: number): { offset: number; goal: number } {
    const { document, options } = this;
    const part = this.partOf(line, column);
    const x = goal ?? options.xOf(line, column, part);
    const row = document.rowOfLine(line) + part + by;
    if (row < 0) {
      return { offset: 0, goal: x };
    }
    if (row >= document.rowCount) {
      return { offset: document.length, goal: x };
    }
    const target = document.lineAtRow(row);
    return { offset: document.offsetOfLine(target.line) + options.columnAt(target.line, target.part, x), goal: x };
  }

  /** Which of a line's rows a column is on. */
  partOf(line: number, column: number): number {
    const breaks = this.document.breaksOf(this.document.line(line));
    let part = 0;
    while (part < breaks.length && breaks[part] <= column) {
      part++;
    }
    return part;
  }

  /** Home and End: the row's ends, and at the start of a line its first letter before its first column. */
  private lineEdge(line: number, column: number, direction: -1 | 1): number {
    const held = this.document.line(line);
    const breaks = this.document.breaksOf(held);
    const part = this.partOf(line, column);
    if (direction > 0) {
      // The end of a row that wraps is the place before its last character: the next row starts at the break.
      return part < breaks.length ? previousGraphemeStart(held.text, breaks[part]) : held.text.length;
    }
    if (part > 0) {
      return breaks[part - 1];
    }
    const letter = held.text.length - held.text.trimStart().length;
    return column === letter ? 0 : letter;
  }

  /** The word a double press selects, as offsets. */
  wordAt(offset: number): CodeSelection {
    const { line, column } = this.document.position(offset);
    const word = wordAt(this.document.line(line).text, column);
    return { anchor: offset - column + word.start, head: offset - column + word.end };
  }

  /** A whole line with its break and what is folded behind it, which a third press selects. */
  lineAt(offset: number): CodeSelection {
    const { line } = this.document.position(offset);
    const last = this.lastWith(line);
    return {
      anchor: this.document.offsetOfLine(line),
      head: last + 1 < this.document.lineCount ? this.document.offsetOfLine(last + 1) : this.document.length
    };
  }

  /** The last of the lines that go with one: what is folded behind it is moved, copied and deleted with it. */
  private lastWith(line: number): number {
    return line + this.document.line(line).folded;
  }

  /** Another caret on the row above or below each one, where there is a row. */
  addCaret(direction: -1 | 1): void {
    const { all } = this.held;
    // Grown from the caret at the edge, so that pressing again goes on rather than back.
    const edge = direction < 0 ? all[0] : all[all.length - 1];
    const { offset, goal } = this.step(edge.head, 'row', direction, edge.goal);
    const row = (at: number): number => {
      const { line, column } = this.document.position(at);
      return this.document.rowOfLine(line) + this.partOf(line, column);
    };
    if (row(offset) === row(edge.head)) {
      return;
    }
    const caret = { anchor: offset, head: offset, goal };
    this.select(direction < 0 ? [caret, ...all] : [...all, caret], direction < 0 ? 0 : all.length);
  }

  /**
   * The word at the caret, and with something selected the next place it
   * stands, added to the selections. It starts again from the top after
   * the last.
   */
  selectNext(): void {
    const { all } = this.held;
    if (all.some(isCaret)) {
      this.select(
        all.map(range => (isCaret(range) ? this.wordAt(range.head) : range)),
        this.held.main
      );
      return;
    }
    const wanted = this.document.slice(startOf(this.main), endOf(this.main));
    const text = this.document.slice(0, this.document.length);
    const taken = new Set(all.map(startOf));
    let at = text.indexOf(wanted, endOf(this.main));
    let turned = false;
    while (at < 0 || taken.has(at)) {
      if (at < 0) {
        if (turned) {
          return;
        }
        turned = true;
        at = text.indexOf(wanted);
      } else {
        at = text.indexOf(wanted, at + wanted.length);
      }
    }
    this.select([...all, { anchor: at, head: at + wanted.length }]);
  }

  // ------------------------------------------------------------------ editing

  /**
   * Makes changes as one step of undo, and puts the selections where
   * `place` says, or carries them through.
   */
  edit(given: readonly CodeChange[], kind: EditKind = 'other', place?: () => Ranges): boolean {
    if (this.options.readOnly || given.length === 0) {
      return false;
    }
    // A break is one place in the document however a file writes it, and undo and the carets count by what was put in.
    const changes = given.map(change =>
      change.insert.includes('\r') ? { ...change, insert: asLines(change.insert) } : change
    );
    this.finishComposition();
    const before = this.held;
    const inverse = applyChanges(this.document, changes);
    this.held =
      place?.() ??
      ranges(
        before.all.map(range => ({
          anchor: mapOffset(range.anchor, changes),
          head: mapOffset(range.head, changes)
        })),
        before.main
      );
    this.openHeld();
    this.history.record(changes, inverse, before, this.held, kind);
    this.changed({ text: true, composing: false, reveal: true });
    return true;
  }

  /** Puts text in place of each selection, a caret after it. `texts` has one for each. */
  private put(texts: readonly string[], kind: EditKind): boolean {
    const { all, main } = this.held;
    return this.edit(
      all.map((range, i) => ({ from: startOf(range), to: endOf(range), insert: texts[i] })),
      kind,
      () => {
        let shift = 0;
        return ranges(
          all.map((range, i) => {
            const at = startOf(range) + shift + texts[i].length;
            shift += texts[i].length - (endOf(range) - startOf(range));
            return { anchor: at, head: at };
          }),
          main
        );
      }
    );
  }

  /** Puts one text in place of every selection. */
  private putAll(text: string, kind: EditKind): boolean {
    return this.put(
      this.held.all.map(() => text),
      kind
    );
  }

  /** Text typed at every caret. */
  insert(text: string): boolean {
    const plain = asLines(text);
    if (plain.length === 0) {
      return false;
    }
    if (plain.length === 1 && CLOSERS.includes(plain) && this.closeBlock(plain)) {
      return true;
    }
    return this.putAll(plain, plain.includes('\n') ? 'other' : 'typing');
  }

  /** A closing bracket typed on a blank line goes back to where the line with its opening one starts. */
  private closeBlock(bracket: string): boolean {
    if (this.held.all.length > 1 || !isCaret(this.main)) {
      return false;
    }
    const { head } = this.main;
    const { line, column } = this.document.position(head);
    const before = this.document.line(line).text.slice(0, column);
    if (before.length === 0 || before.trim().length > 0) {
      return false;
    }
    const open = this.matchBefore(head, bracket);
    if (open === null) {
      return false;
    }
    const indent = indentOf(this.document.line(this.document.position(open).line).text);
    if (indent === before) {
      return false;
    }
    return this.edit([{ from: head - column, to: head, insert: indent + bracket }], 'other', () => {
      const at = head - column + indent.length + 1;
      return one({ anchor: at, head: at });
    });
  }

  /** Text from the clipboard: a line for each caret when there are as many of each. */
  paste(text: string): boolean {
    const plain = asLines(text);
    if (plain.length === 0) {
      return false;
    }
    const { all } = this.held;
    if (plain === this.lineCopy && all.every(isCaret)) {
      // Whole lines, copied with nothing selected, go in above the caret's own.
      const starts = [...new Set(all.map(range => range.head - this.document.position(range.head).column))];
      return this.edit(starts.map(start => ({ from: start, to: start, insert: plain })));
    }
    const lines = plain.split('\n');
    if (all.length > 1 && lines.length === all.length) {
      return this.put(lines, 'other');
    }
    return this.putAll(plain, 'other');
  }

  /** What a copy takes: each selection, or with nothing selected the caret's whole line. */
  copyText(): string {
    const { all } = this.held;
    if (all.every(isCaret)) {
      const lines = new Set(all.map(range => this.document.position(range.head).line));
      return [...lines]
        .map(line => this.document.slice(this.document.offsetOfLine(line), this.endOfLine(this.lastWith(line))) + '\n')
        .join('');
    }
    return all
      .filter(range => !isCaret(range))
      .map(range => this.document.slice(startOf(range), endOf(range)))
      .join('\n');
  }

  private endOfLine(line: number): number {
    return this.document.offset(line, Infinity);
  }

  /** Told that a copy or a cut is being made, so a paste knows whole lines when it gets them back. */
  noteCopy(): void {
    this.lineCopy = this.held.all.every(isCaret) ? this.copyText() : null;
  }

  /** Takes out what `copyText` gave. */
  cut(): boolean {
    this.noteCopy();
    const { all } = this.held;
    if (!all.every(isCaret)) {
      return this.putAll('', 'other');
    }
    return this.deleteLines();
  }

  /** Takes out every line a selection touches. */
  deleteLines(): boolean {
    return this.edit(
      this.lineBlocks().map(({ first, last }) => {
        const from = this.document.offsetOfLine(first);
        const to = this.document.offset(last + 1, 0);
        return last + 1 < this.document.lineCount
          ? { from, to, insert: '' }
          : // The last line has no break after it, so the one before it goes.
            { from: Math.max(0, from - 1), to: this.document.length, insert: '' };
      })
    );
  }

  /** Takes out each selection, or what a step from each caret passes. */
  delete(unit: 'character' | 'word' | 'line', direction: -1 | 1): boolean {
    const { all } = this.held;
    if (all.some(range => !isCaret(range))) {
      return this.putAll('', 'other');
    }
    const spans = all.map(range => {
      const { line, column } = this.document.position(range.head);
      const { text } = this.document.line(line);
      let to: number;
      if (unit === 'character' && direction < 0 && column > 0 && text.slice(0, column).trim().length === 0) {
        // In a line's indentation, back to the step before.
        const step = this.options.indent;
        const back = step === '\t' || text[column - 1] === '\t' ? 1 : ((column - 1) % step.length) + 1;
        to = range.head - back;
      } else if (unit === 'line') {
        const edge = direction < 0 ? range.head - column : range.head - column + text.length;
        // At the line's own end the break goes, as the platform has it.
        to = edge === range.head ? this.step(range.head, 'character', direction).offset : edge;
      } else {
        to = this.step(range.head, unit, direction).offset;
      }
      return { from: Math.min(range.head, to), to: Math.max(range.head, to), insert: '' };
    });
    // Two carets deleting by word can reach into each other.
    const changes: CodeChange[] = [];
    for (const span of spans) {
      const last = changes[changes.length - 1];
      if (last !== undefined && span.from < last.to) {
        changes[changes.length - 1] = { ...last, to: Math.max(last.to, span.to) };
      } else if (span.to > span.from) {
        changes.push(span);
      }
    }
    return this.edit(changes, 'deleting');
  }

  /** Enter: a new line indented as this one, a step more after an opening bracket. */
  newline(): boolean {
    const { language, indent } = this.options;
    const deeper = language?.indentAfter ?? '{[(';
    const parts = this.held.all.map(range => {
      const { line, column } = this.document.position(startOf(range));
      const before = this.document.line(line).text.slice(0, column);
      const end = this.document.position(endOf(range));
      const after = this.document.line(end.line).text.slice(end.column);
      const own = indentOf(before);
      const last = before.trimEnd().slice(-1);
      const opens = last !== '' && deeper.includes(last);
      const closes = opens && BRACKETS[last] !== undefined && after.trimStart().startsWith(BRACKETS[last]);
      return {
        insert: `\n${own}${opens ? indent : ''}`,
        // Between two brackets the closing one gets a line of its own.
        after: closes ? `\n${own}` : ''
      };
    });
    const { all, main } = this.held;
    return this.edit(
      all.map((range, i) => ({
        from: startOf(range),
        to: endOf(range),
        insert: parts[i].insert + parts[i].after
      })),
      'other',
      () => {
        let shift = 0;
        return ranges(
          all.map((range, i) => {
            const at = startOf(range) + shift + parts[i].insert.length;
            shift += parts[i].insert.length + parts[i].after.length - (endOf(range) - startOf(range));
            return { anchor: at, head: at };
          }),
          main
        );
      }
    );
  }

  /** The runs of whole lines the selections touch, apart and in order. */
  private lineBlocks(): { first: number; last: number }[] {
    const blocks: { first: number; last: number }[] = [];
    for (const range of this.held.all) {
      const first = this.document.position(startOf(range)).line;
      const end = this.document.position(endOf(range));
      // A selection that ends at the very start of a line does not have that line in it.
      const last = this.lastWith(end.column === 0 && end.line > first ? end.line - 1 : end.line);
      const before = blocks[blocks.length - 1];
      if (before !== undefined && first <= before.last + 1) {
        before.last = Math.max(before.last, last);
      } else {
        blocks.push({ first, last });
      }
    }
    return blocks;
  }

  private eachBlockLine(visit: (text: string, offset: number) => void): void {
    for (const { first, last } of this.lineBlocks()) {
      let offset = this.document.offsetOfLine(first);
      this.document.each(first, last + 1, line => {
        visit(line.text, offset);
        offset += line.text.length + 1;
      });
    }
  }

  /** Tab: a step in for the selected lines, or to the next step at each caret. */
  indent(): boolean {
    const step = this.options.indent;
    const across = this.held.all.some(
      range => this.document.position(startOf(range)).line !== this.document.position(endOf(range)).line
    );
    if (!across) {
      if (step === '\t') {
        return this.putAll(step, 'other');
      }
      let last = -1;
      /** How much further along its line a caret is for what goes in at the ones before it there. */
      let shift = 0;
      const texts = this.held.all.map(range => {
        const { line, column } = this.document.position(startOf(range));
        shift = line === last ? shift : 0;
        last = line;
        const text = ' '.repeat(step.length - ((column + shift) % step.length));
        shift += text.length - (endOf(range) - startOf(range));
        return text;
      });
      return this.put(texts, 'other');
    }
    const changes: CodeChange[] = [];
    this.eachBlockLine((text, offset) => {
      if (text.length > 0) {
        changes.push({ from: offset, to: offset, insert: step });
      }
    });
    return this.editLines(changes);
  }

  /** Shift+Tab: a step out for every line a selection touches. */
  outdent(): boolean {
    const width = this.options.indent === '\t' ? this.document.tabSize : this.options.indent.length;
    const changes: CodeChange[] = [];
    this.eachBlockLine((text, offset) => {
      let size = 0;
      while (size < width && text[size] === ' ') {
        size++;
      }
      if (size < width && text[size] === '\t') {
        size++;
      }
      if (size > 0) {
        changes.push({ from: offset, to: offset + size, insert: '' });
      }
    });
    return this.editLines(changes);
  }

  /** An edit to the starts of lines: a selection grows with what is put in at its start. */
  private editLines(changes: readonly CodeChange[]): boolean {
    const { all, main } = this.held;
    return this.edit(changes, 'other', () =>
      ranges(
        all.map(range => {
          const backward = range.head < range.anchor;
          const start = mapOffset(startOf(range), changes, !isCaret(range));
          const end = mapOffset(endOf(range), changes);
          return backward ? { anchor: end, head: start } : { anchor: start, head: end };
        }),
        main
      )
    );
  }

  /** Comments the lines out, or back in when every one of them is. */
  toggleComment(): boolean {
    const mark = this.options.language?.lineComment;
    if (mark === undefined) {
      return false;
    }
    const lines: { text: string; offset: number; indent: number }[] = [];
    this.eachBlockLine((text, offset) => {
      if (text.trim().length > 0) {
        lines.push({ text, offset, indent: indentOf(text).length });
      }
    });
    if (lines.length === 0) {
      return false;
    }
    if (lines.every(line => line.text.startsWith(mark, line.indent))) {
      return this.editLines(
        lines.map(({ text, offset, indent }) => {
          const start = offset + indent;
          const blank = text[indent + mark.length] === ' ' ? 1 : 0;
          return { from: start, to: start + mark.length + blank, insert: '' };
        })
      );
    }
    // One column for all of them, so the block still reads as one.
    const column = Math.min(...lines.map(line => line.indent));
    return this.editLines(
      lines.map(({ offset }) => ({ from: offset + column, to: offset + column, insert: `${mark} ` }))
    );
  }

  /** Moves the selected lines past the one above or below, with what is folded behind any of them. */
  moveLines(direction: -1 | 1): boolean {
    const { document } = this;
    const blocks = this.lineBlocks();
    if (blocks[0].first + direction < 0 || blocks[blocks.length - 1].last + direction >= document.lineCount) {
      return false;
    }
    const textOf = (first: number, last: number): string =>
      document.slice(document.offsetOfLine(first), this.endOfLine(last));
    const shifts: { readonly from: number; readonly to: number; readonly by: number }[] = [];
    const folds: CodeFold[] = [];
    const changes = blocks.map(({ first, last }) => {
      // The lines passed go to the block's other side: one change over all of them.
      const passedFirst = direction < 0 ? document.shownLine(first - 1) : last + 1;
      const passedLast = direction < 0 ? first - 1 : this.lastWith(last + 1);
      const passed = textOf(passedFirst, passedLast);
      const block = textOf(first, last);
      const start = document.offsetOfLine(first);
      shifts.push({ from: start, to: start + block.length, by: direction * (passed.length + 1) });
      const moved = (from: number, to: number, by: number): number =>
        folds.push(...document.folds(from, to).map(({ line, count }) => ({ line: line + by, count })));
      moved(first, last, direction * (passedLast - passedFirst + 1));
      moved(passedFirst, passedLast, -direction * (last - first + 1));
      return {
        from: document.offsetOfLine(Math.min(first, passedFirst)),
        to: this.endOfLine(Math.max(last, passedLast)),
        insert: direction < 0 ? `${block}\n${passed}` : `${passed}\n${block}`
      };
    });
    const { all, main } = this.held;
    return this.edit(changes, 'other', () => {
      folds.forEach(fold => document.setFold(fold));
      const move = (offset: number): number => {
        const shift = shifts.find(one => offset >= one.from && offset <= one.to + 1);
        return Math.min(document.length, offset + (shift?.by ?? 0));
      };
      return ranges(
        all.map(range => ({ anchor: move(range.anchor), head: move(range.head) })),
        main
      );
    });
  }

  /** Copies the selected lines under or over themselves, and goes to the copy. */
  copyLines(direction: -1 | 1): boolean {
    const changes = this.lineBlocks().map(({ first, last }) => {
      const start = this.document.offsetOfLine(first);
      const end = this.document.offsetOfLine(last) + this.document.line(last).text.length;
      const text = this.document.slice(start, end);
      return direction > 0
        ? { from: start, to: start, insert: `${text}\n` }
        : { from: end, to: end, insert: `\n${text}` };
    });
    const { all, main } = this.held;
    return this.edit(changes, 'other', () =>
      ranges(
        all.map(range => ({
          anchor: mapOffset(range.anchor, changes, direction < 0),
          head: mapOffset(range.head, changes, direction < 0)
        })),
        main
      )
    );
  }

  undo(): boolean {
    return this.travel(() => this.history.undo(this.document));
  }

  redo(): boolean {
    return this.travel(() => this.history.redo(this.document));
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  private travel(go: () => Ranges | null): boolean {
    if (this.options.readOnly) {
      return false;
    }
    this.finishComposition();
    const held = go();
    if (held === null) {
      return false;
    }
    this.held = held;
    this.openHeld();
    this.changed({ text: true, composing: false, reveal: true });
    return true;
  }

  // ------------------------------------------------------------------ folding

  /**
   * Folds, or opens again, the block each caret is in: the one its line
   * holds, or the nearest about it when that is folded or there is none.
   */
  fold(): boolean {
    const { document } = this;
    const lines = new Set(
      this.held.all.map(range => {
        const { line } = document.position(range.head);
        return document.line(line).folded === 0 && document.foldable(line) ? line : document.foldAround(line);
      })
    );
    return this.refold(() => [...lines].filter(line => line >= 0 && document.fold(line)).length > 0);
  }

  unfold(): boolean {
    const lines = this.held.all.map(range => this.document.position(range.head).line);
    return this.refold(() => lines.filter(line => this.document.unfold(line)).length > 0);
  }

  foldAll(): boolean {
    return this.refold(() => this.document.foldAll());
  }

  unfoldAll(): boolean {
    return this.refold(() => this.document.unfoldAll());
  }

  /** Folds what a line holds, or opens it, wherever the carets are. */
  setFolded(line: number, folded: boolean): boolean {
    return this.refold(() => (folded ? this.document.fold(line) : this.document.unfold(line)));
  }

  private refold(change: () => boolean): boolean {
    if (!change()) {
      return false;
    }
    // A caret folded away goes to the end of the line it is behind, and so does the end of a selection.
    this.held = ranges(
      this.held.all.map(range => {
        const [anchor, head] = [this.shown(range.anchor, -1), this.shown(range.head, -1)];
        return anchor === range.anchor && head === range.head ? range : { anchor, head };
      }),
      this.held.main
    );
    this.history.breakRun();
    this.changed({ text: false, composing: false, reveal: false });
    return true;
  }

  /** Opens the folds a selection has an end in, however it came there: a caret is always in view. */
  private openHeld(): void {
    const { document } = this;
    for (const range of this.held.all) {
      for (const offset of [range.anchor, range.head]) {
        this.openTo(document.position(offset).line);
      }
    }
  }

  /** Opens every fold a line is behind. */
  private openTo(line: number): boolean {
    let opened = false;
    while (this.document.line(line).hidden) {
      opened = this.document.unfold(this.document.shownLine(line));
    }
    return opened;
  }

  /** Opens what a line is folded behind, for an application that goes to it. */
  reveal(line: number): void {
    if (this.openTo(line)) {
      this.changed({ text: false, composing: false, reveal: false });
    }
  }

  // ------------------------------------------------------------------ composing

  /**
   * The text an input method has so far, at every caret, in place of what
   * it had before. It is in the document, so that it is measured, coloured
   * and wrapped as it will be; it is not a step of undo, and the
   * application does not hear of it, until it is committed.
   */
  compose(text: string, caret: number = text.length): void {
    if (this.options.readOnly) {
      return;
    }
    const plain = text.replace(/[\r\n]+/g, ' ');
    if (this.composition === null) {
      const { all } = this.held;
      this.composition = {
        starts: all.map(startOf),
        length: 0,
        base: all.map(range => this.document.slice(startOf(range), endOf(range))),
        before: this.held
      };
      applyChanges(
        this.document,
        all.map(range => ({ from: startOf(range), to: endOf(range), insert: '' }))
      );
      let gone = 0;
      this.composition.starts = all.map((range, i) => {
        const start = startOf(range) - gone;
        gone += this.composition!.base[i].length;
        return start;
      });
    }
    this.swapComposed(plain);
    const at = Math.max(0, Math.min(caret, plain.length));
    this.held = {
      all: this.composition.starts.map(start => ({ anchor: start + at, head: start + at })),
      main: this.composition.before.main
    };
    this.changed({ text: true, composing: true, reveal: true });
  }

  private swapComposed(text: string): void {
    const open = this.composition!;
    applyChanges(
      this.document,
      open.starts.map(start => ({ from: start, to: start + open.length, insert: text }))
    );
    const grown = text.length - open.length;
    open.starts = open.starts.map((start, i) => start + grown * i);
    open.length = text.length;
  }

  /** The input method is done: `text` is typed, as one step, or with none the text is as it was. */
  commit(text: string): void {
    const open = this.composition;
    if (open === null) {
      if (text.length > 0) {
        this.insert(text);
      }
      return;
    }
    // Put back what was there, so that what is recorded is one edit from there.
    this.swapComposed('');
    this.composition = null;
    applyChanges(
      this.document,
      open.starts.map((start, i) => ({ from: start, to: start, insert: open.base[i] }))
    );
    this.held = open.before;
    if (text.length > 0) {
      this.putAll(text.replace(/[\r\n]+/g, ' '), 'other');
    } else {
      this.changed({ text: true, composing: false, reveal: true });
    }
  }

  private finishComposition(): void {
    const open = this.composition;
    if (open !== null) {
      this.commit(this.document.slice(open.starts[0], open.starts[0] + open.length));
    }
  }

  // ------------------------------------------------------------------ brackets

  /** The bracket beside the main caret and the one it pairs with, or null. */
  bracketPair(): readonly [number, number] | null {
    if (!isCaret(this.main)) {
      return null;
    }
    const { head } = this.main;
    const { line, column } = this.document.position(head);
    const { text } = this.document.line(line);
    for (const at of [column, column - 1]) {
      const mark = text[at] ?? '';
      const offset = head - column + at;
      if (mark !== '' && OPENERS.includes(mark)) {
        const other = this.matchAfter(offset + 1, mark);
        if (other !== null) return [offset, other];
      } else if (mark !== '' && CLOSERS.includes(mark)) {
        const other = this.matchBefore(offset, mark);
        if (other !== null) return [other, offset];
      }
    }
    return null;
  }

  /** Where the closing bracket for an opening one is, within a few hundred lines. */
  private matchAfter(from: number, open: string): number | null {
    const close = BRACKETS[open];
    const { line, column } = this.document.position(from);
    let depth = 1;
    let offset = from - column;
    let found: number | null = null;
    this.document.each(line, Math.min(this.document.lineCount, line + BRACKET_LINES), ({ text }, index) => {
      for (let i = index === line ? column : 0; i < text.length; i++) {
        if (text[i] === open) depth++;
        else if (text[i] === close && --depth === 0) {
          found = offset + i;
          return false;
        }
      }
      offset += text.length + 1;
      return true;
    });
    return found;
  }

  /** Where the opening bracket for a closing one put at `at` is, within a few hundred lines. */
  private matchBefore(at: number, close: string): number | null {
    const open = OPENERS[CLOSERS.indexOf(close)];
    const position = this.document.position(at);
    let depth = 1;
    let start = at - position.column;
    for (let line = position.line; line >= Math.max(0, position.line - BRACKET_LINES); line--) {
      const { text } = this.document.line(line);
      for (let i = (line === position.line ? position.column : text.length) - 1; i >= 0; i--) {
        if (text[i] === close) depth++;
        else if (text[i] === open && --depth === 0) return start + i;
      }
      if (line > 0) start -= this.document.line(line - 1).text.length + 1;
    }
    return null;
  }
}

/** How far a bracket's pair is looked for: every move of the caret looks. */
const BRACKET_LINES = 500;

/** Text with its lines broken as the document has them, by `\n` alone. */
function asLines(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

function indentOf(text: string): string {
  return text.slice(0, text.length - text.trimStart().length);
}
