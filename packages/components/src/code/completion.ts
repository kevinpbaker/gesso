import type { CodeLanguage, CodeTokenKind } from './language';

/**
 * Completing a word as it is typed.
 *
 * The editor knows no language's meaning, so what can be written comes
 * from the application: a list it has, a language server's answer, or
 * `wordCompletions`, the words already in the file. It is asked once at a
 * word's start, and what it answers is filtered here as the word grows,
 * so a slow source costs one wait a word and not one a key.
 */

/** One thing that can be written. */
export interface CodeCompletion {
  /** What the list shows, and what what is typed is matched against. */
  readonly label: string;
  /** What is written in place of the word. Default the label. */
  readonly insert?: string;
  /** A quieter second part: a type, the module it comes from. */
  readonly detail?: string;
  /** What it is, for its colour in the list. */
  readonly kind?: CodeTokenKind;
}

/** What a source is asked. */
export interface CodeCompletionRequest {
  /** The word before the caret, as far as it is typed; empty after a trigger character. */
  readonly word: string;
  /** The caret's line up to the caret. */
  readonly before: string;
  /** Where the caret is, as an offset into the text and as a line and column that count from 1. */
  readonly offset: number;
  readonly line: number;
  readonly column: number;
  /** Asked for with a key rather than by typing. */
  readonly asked: boolean;
  readonly language: CodeLanguage | null;
  /** The whole text. Joining it takes a few milliseconds in a file of megabytes. */
  text(): string;
  /** The words in the lines about the caret, the nearest first, without the one being typed. */
  words(): readonly string[];
  /** Aborted when the answer is no longer wanted. */
  readonly signal: AbortSignal;
}

/** What can be written at the caret, now or once it is known. Null or nothing for no list. */
export type CodeCompletionSource = (
  request: CodeCompletionRequest
) => readonly CodeCompletion[] | null | undefined | PromiseLike<readonly CodeCompletion[] | null | undefined>;

/** The words in the file about the caret, and the language's own: a source for when there is no better one. */
export const wordCompletions: CodeCompletionSource = ({ word, asked, language, words }) => {
  if (word === '' && !asked) {
    return null;
  }
  const own = new Set(language?.words ?? []);
  return [
    ...words()
      .filter(label => !own.has(label))
      .map(label => ({ label })),
    ...[...own].map((label): CodeCompletion => ({ label, kind: 'keyword' }))
  ];
};

/** The most a list holds: past this a longer word is the way to it. */
const MOST = 100;

/** What a word leaves of a source's answer, the best first; in the source's order while nothing is typed. */
export function matching(all: readonly CodeCompletion[], word: string): readonly CodeCompletion[] {
  if (word === '') {
    return all.slice(0, MOST);
  }
  const lower = word.toLowerCase();
  const found: { readonly one: CodeCompletion; readonly score: number }[] = [];
  for (const one of all) {
    const score = scoreOf(one.label, word, lower);
    if (score > 0) {
      found.push({ one, score });
    }
  }
  // Among equals the source's order stands.
  found.sort((a, b) => b.score - a.score);
  // A list of nothing but the word itself has nothing to say.
  return found.length === 1 && (found[0].one.insert ?? found[0].one.label) === word
    ? []
    : found.slice(0, MOST).map(({ one }) => one);
}

/**
 * How well a word matches a label, 0 for not at all: best from its start,
 * and better in the same case; then from the start of a word inside it;
 * by the starts of its words (`fM` in `formatMoney`); anywhere; and last
 * as letters in order after the start of a word. The kit's `fuzzyMatch`
 * folds accents and marks what matched, which thousands of names at each
 * key have no time for.
 */
function scoreOf(label: string, word: string, lower: string): number {
  const text = label.toLowerCase();
  if (text.startsWith(lower)) {
    return label.startsWith(word) ? 6 : 5;
  }
  let score = 0;
  for (let at = text.indexOf(lower, 1); at > 0; at = text.indexOf(lower, at + 1)) {
    if (startsWord(label, at)) {
      return 4;
    }
    score = 2;
  }
  for (let from = text.indexOf(lower[0]); from >= 0; from = text.indexOf(lower[0], from + 1)) {
    if (startsWord(label, from)) {
      if (byStarts(label, text, lower, from)) {
        return 3;
      }
      let at = from;
      for (let i = 1; i < lower.length && at >= 0; i++) {
        at = text.indexOf(lower[i], at + 1);
      }
      score ||= at >= 0 ? 1 : 0;
    }
  }
  return score;
}

/** Whether each letter comes straight after the last, or starts a word. */
function byStarts(label: string, text: string, lower: string, from: number): boolean {
  let at = from;
  for (let i = 1; i < lower.length; i++) {
    if (text[at + 1] === lower[i]) {
      at++;
      continue;
    }
    do {
      at = text.indexOf(lower[i], at + 1);
    } while (at >= 0 && !startsWord(label, at));
    if (at < 0) {
      return false;
    }
  }
  return true;
}

/** Whether a word of a name starts there: `Money` in `formatMoney`, `money` in `format_money`. */
function startsWord(label: string, at: number): boolean {
  const before = label[at - 1];
  const here = label[at];
  return at === 0 || /[^\p{L}\p{N}]/u.test(before) || (here !== here.toLowerCase() && before === before.toLowerCase());
}

/** The end of a line's text that is a word being typed. */
const TAIL = /[\p{L}\p{N}\p{M}_$]+$/u;
const EVERY = /[\p{L}_$][\p{L}\p{N}\p{M}_$]+/gu;

/** The word before a caret, or none: a number is not one. */
export function wordBefore(before: string): string {
  const word = TAIL.exec(before)?.[0] ?? '';
  return /^\p{N}/u.test(word) ? '' : word;
}

/** Adds the words of some lines to a set, a word of one letter left out: there is nothing in it to save typing. */
export function wordsOf(text: string, into: Set<string>): void {
  for (const [word] of text.matchAll(EVERY)) {
    into.add(word);
  }
}
