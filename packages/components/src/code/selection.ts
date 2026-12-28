import { nextWordEnd, previousWordStart, wordRangeAt } from 'gesso-core';

import type { CodeChange } from './document';
import { isWide } from './columns';

/**
 * One caret, or one stretch of selected text with the caret at an end of
 * it: `head` is where the caret is, `anchor` where the selection began.
 * Offsets into the document.
 */
export interface CodeSelection {
  readonly anchor: number;
  readonly head: number;
}

/** A selection as the editor keeps it: with the place across the line that up and down return to. */
export interface Range extends CodeSelection {
  readonly goal?: number;
}

export const startOf = (one: CodeSelection): number => Math.min(one.anchor, one.head);
export const endOf = (one: CodeSelection): number => Math.max(one.anchor, one.head);
export const isCaret = (one: CodeSelection): boolean => one.anchor === one.head;

/**
 * Several selections, in the order they stand in the text, and which one
 * is the main: the last made, which scrolling follows and Escape keeps.
 */
export interface Ranges {
  readonly all: readonly Range[];
  readonly main: number;
}

export function one(range: Range): Ranges {
  return { all: [range], main: 0 };
}

/** Puts selections in order and joins the ones that meet, keeping the main one the main one. */
export function ranges(list: readonly Range[], main: number): Ranges {
  if (list.length === 1) {
    return { all: list, main: 0 };
  }
  const chosen = list[main];
  const sorted = [...list].sort((a, b) => startOf(a) - startOf(b) || endOf(a) - endOf(b));
  const all: Range[] = [];
  let at = 0;
  for (const range of sorted) {
    const last = all[all.length - 1];
    // Two that only touch stay two, unless one of them is a caret.
    if (
      last !== undefined &&
      (startOf(range) < endOf(last) || (startOf(range) === endOf(last) && (isCaret(range) || isCaret(last))))
    ) {
      const start = Math.min(startOf(last), startOf(range));
      const end = Math.max(endOf(last), endOf(range));
      const backward = range === chosen ? range.head < range.anchor : last.head < last.anchor;
      all[all.length - 1] = backward ? { anchor: end, head: start } : { anchor: start, head: end };
      if (start === end) {
        all[all.length - 1] = range === chosen ? range : last;
      }
    } else {
      all.push(range);
    }
    if (range === chosen) {
      at = all.length - 1;
    }
  }
  return { all, main: at };
}

/**
 * Where an offset is after changes, which are in order and apart. One
 * inside what was replaced goes to the end of what replaced it; one at
 * the place text was put in goes after it, or stays before it with
 * `stay`.
 */
export function mapOffset(offset: number, changes: readonly CodeChange[], stay = false): number {
  let shift = 0;
  for (const change of changes) {
    if (change.from > offset || (stay && change.from === offset)) {
      break;
    }
    if (change.to >= offset && change.to > change.from) {
      // On the near edge of a replacement it is before it, unless the whole of it is being typed over.
      return change.from === offset ? offset + shift : change.from + shift + change.insert.length;
    }
    shift += change.insert.length - (change.to - change.from);
  }
  return offset + shift;
}

// ------------------------------------------------------------------ words

const enum Class {
  Space,
  Word,
  Mark
}

const WORDS = /[\p{L}\p{N}\p{M}_$]/u;

function classOf(text: string, at: number): Class {
  const code = text.codePointAt(at)!;
  return code === 32 || code === 9 ? Class.Space : WORDS.test(String.fromCodePoint(code)) ? Class.Word : Class.Mark;
}

function hasWide(text: string, start: number, end: number): boolean {
  for (let i = start; i < end; i++) {
    if (isWide(text.charCodeAt(i))) {
      return true;
    }
  }
  return false;
}

/** Where the character before `at` starts, a pair of units counted as one. */
function before(text: string, at: number): number {
  const unit = text.charCodeAt(at - 1);
  return at > 1 && unit >= 0xdc00 && unit <= 0xdfff ? at - 2 : at - 1;
}

const after = (text: string, at: number): number => at + (text.codePointAt(at)! > 0xffff ? 2 : 1);

/**
 * Where a step by word lands, inside one line. An editor's words, which
 * are not prose's: `foo.bar` is two with a mark between them and
 * `some_name` is one. A step passes the blanks and then the run after
 * them, so it always lands at a word's edge. Japanese and Chinese put no
 * blanks between words, so there the language's own words are asked for.
 */
export function wordEnd(text: string, from: number): number {
  let at = from;
  while (at < text.length && classOf(text, at) === Class.Space) {
    at = after(text, at);
  }
  if (at < text.length) {
    const kind = classOf(text, at);
    const start = at;
    while (at < text.length && classOf(text, at) === kind) {
      at = after(text, at);
    }
    if (kind === Class.Word && hasWide(text, start, at)) {
      return Math.max(after(text, start), Math.min(at, nextWordEnd(text, start)));
    }
  }
  return at;
}

export function wordStart(text: string, from: number): number {
  let at = from;
  while (at > 0 && classOf(text, before(text, at)) === Class.Space) {
    at = before(text, at);
  }
  if (at > 0) {
    const kind = classOf(text, before(text, at));
    const end = at;
    while (at > 0 && classOf(text, before(text, at)) === kind) {
      at = before(text, at);
    }
    if (kind === Class.Word && hasWide(text, at, end)) {
      return Math.min(before(text, end), Math.max(at, previousWordStart(text, end)));
    }
  }
  return at;
}

/** The run a double press selects: the word there, or the blanks or marks when there is none. */
export function wordAt(text: string, column: number): { readonly start: number; readonly end: number } {
  if (text.length === 0) {
    return { start: 0, end: 0 };
  }
  // At a word's end the word is what is meant, not the mark after it.
  const ends = column > 0 && classOf(text, before(text, column)) === Class.Word;
  const inside = column < text.length && !(ends && classOf(text, column) !== Class.Word);
  const at = inside ? column : before(text, column);
  const kind = classOf(text, at);
  let start = at;
  let end = after(text, at);
  while (start > 0 && classOf(text, before(text, start)) === kind) {
    start = before(text, start);
  }
  while (end < text.length && classOf(text, end) === kind) {
    end = after(text, end);
  }
  if (kind === Class.Word && hasWide(text, start, end)) {
    const word = wordRangeAt(text, at);
    return { start: Math.max(start, word.start), end: Math.min(end, word.end) };
  }
  return { start, end };
}
