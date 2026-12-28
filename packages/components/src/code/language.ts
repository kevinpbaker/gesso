/**
 * What a language tells the editor: how to colour a line, and the few
 * marks its commands need.
 *
 * A line at a time, with a state carried from each line to the next, so
 * that an edit colours again from the line it changed and stops at the
 * first line that starts as it did before. A comment or a template
 * string open at the end of a line is what the state is for. States are
 * compared with `===`: use a string or a number, or keep the objects.
 *
 * Small on purpose. A tokenizer from elsewhere (a TextMate grammar, a
 * parser that keeps up with edits) fits behind `tokenize`, and an
 * application that wants one brings it; the editor brings two languages
 * and no library.
 */
export interface CodeLanguage<State = unknown> {
  readonly name: string;
  /** The state the first line starts in. */
  readonly start: State;
  /**
   * Colours one line, given without its break: calls `token` for each run
   * that has a kind, from left to right and not overlapping, and answers
   * the state the next line starts in. Characters in no run are drawn as
   * plain text.
   */
  tokenize(line: string, state: State, token: (from: number, to: number, kind: CodeTokenKind) => void): State;
  /** What starts a comment that runs to the end of the line: Mod+/ needs it. */
  readonly lineComment?: string;
  /** Its own words, which `wordCompletions` offers with the file's. */
  readonly words?: readonly string[];
  /** A line that ends with one of these characters indents the next one step more. Default `{[(`. */
  readonly indentAfter?: string;
}

/** The kinds of run a theme has a colour for; see `codeTokens`. */
export const CODE_TOKEN_KINDS = [
  'keyword',
  'string',
  'number',
  'comment',
  'type',
  'function',
  'property',
  'constant',
  'tag',
  'punctuation',
  'invalid'
] as const;

export type CodeTokenKind = (typeof CODE_TOKEN_KINDS)[number];

const KEYWORDS = new Set(
  (
    'abstract as asserts async await break case catch class const continue debugger declare default delete do else enum ' +
    'export extends finally for from function get if implements import in infer instanceof interface is keyof let ' +
    'namespace new of out override private protected public readonly return satisfies set static super switch this ' +
    'throw try type typeof using var void while with yield'
  ).split(' ')
);
/** Words that are keywords only where the grammar has them there: names everywhere else. */
const SOMETIMES = new Set(
  (
    'abstract as asserts async declare from get infer is namespace of out override readonly satisfies set static type ' +
    'using private protected public'
  ).split(' ')
);
const CONSTANTS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);
const PRIMITIVES = new Set('any bigint boolean never number object string symbol unknown'.split(' '));

const WORD = /[\p{L}\p{Nl}$_][\p{L}\p{Nl}\p{Mn}\p{Mc}\p{Nd}\p{Pc}$\u200c\u200d]*/uy;
const NUMBER =
  /0[xX][\da-fA-F_]+n?|0[bB][01_]+n?|0[oO][0-7_]+n?|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?n?/y;
/** A regular expression, its classes and escapes included, closed on this line. */
const REGEXP = /\/(?![*/])(?:[^\\/[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/y;
const SPACE = /\s+/y;

/**
 * Where a line of TypeScript starts, as text: a letter for each thing
 * still open, innermost last. `/` a comment, `` ` `` a template's text,
 * `{` a brace inside a template's `${}`.
 */
type Open = string;

/**
 * TypeScript and JavaScript.
 *
 * By rules of thumb, as every tokenizer that does not parse goes: a
 * slash starts a regular expression where a value cannot have just ended,
 * a capital starts a type, a word before `(` is a function. JSX is
 * coloured as far as a line of it can tell: a tag after `<` where a type
 * argument would not stand.
 */
export const typescriptLanguage: CodeLanguage<Open> = {
  name: 'TypeScript',
  start: '',
  lineComment: '//',
  words: [...KEYWORDS, ...CONSTANTS, ...PRIMITIVES],
  tokenize(line, state, token) {
    let open = state;
    let i = 0;
    /** Whether a value has just ended, so that `/` divides and `<` compares. */
    let value = false;
    /** The last word, when it was one that names what comes next. */
    let before = '';
    /** Inside a tag's angle brackets, where names are properties. */
    let tag = false;
    /** How many `?` of `x ? a : b` wait for their `:`. */
    let choices = 0;
    const run = (pattern: RegExp): number => {
      pattern.lastIndex = i;
      return pattern.test(line) ? pattern.lastIndex : i;
    };
    while (i < line.length) {
      const inside = open[open.length - 1];
      if (inside === '/') {
        const end = line.indexOf('*/', i);
        const to = end < 0 ? line.length : end + 2;
        token(i, to, 'comment');
        i = to;
        if (end >= 0) {
          open = open.slice(0, -1);
        }
        continue;
      }
      if (inside === '`') {
        const from = i;
        while (i < line.length && line[i] !== '`' && !(line[i] === '$' && line[i + 1] === '{')) {
          i += line[i] === '\\' ? 2 : 1;
        }
        i = Math.min(i, line.length);
        const closes = line[i] === '`';
        if (closes) {
          i++;
          open = open.slice(0, -1);
          value = true;
        }
        if (i > from) {
          token(from, i, 'string');
        }
        if (!closes && i < line.length) {
          token(i, i + 2, 'punctuation');
          i += 2;
          open += '{';
          value = false;
        }
        continue;
      }
      const c = line[i];
      const spaces = run(SPACE);
      if (spaces > i) {
        i = spaces;
        continue;
      }
      if (c === '/' && line[i + 1] === '/') {
        token(i, line.length, 'comment');
        return open;
      }
      if (c === '/' && line[i + 1] === '*') {
        // From the opening on, so that the `/` of `/*/` does not close it.
        const end = line.indexOf('*/', i + 2);
        const to = end < 0 ? line.length : end + 2;
        token(i, to, 'comment');
        i = to;
        if (end < 0) {
          open += '/';
        }
        continue;
      }
      if (c === '`') {
        token(i, ++i, 'string');
        open += '`';
        continue;
      }
      if (c === '"' || c === "'") {
        const from = i++;
        while (i < line.length && line[i] !== c) {
          i += line[i] === '\\' ? 2 : 1;
        }
        i = Math.min(i + 1, line.length);
        token(from, i, 'string');
        value = true;
        before = '';
        continue;
      }
      if (/\d/.test(c) || (c === '.' && /\d/.test(line[i + 1] ?? ''))) {
        const end = run(NUMBER);
        token(i, end, 'number');
        i = end;
        value = true;
        continue;
      }
      if (c === '/' && !value) {
        const end = run(REGEXP);
        if (end > i) {
          token(i, end, 'string');
          i = end;
          value = true;
          continue;
        }
      }
      const end = run(WORD);
      if (end > i) {
        const word = line.slice(i, end);
        const rest = line.slice(end).trimStart();
        const member = line[i - 1] === '.' && line[i - 2] !== '.';
        const kind = wordKind(word, rest, member, before, tag, choices > 0);
        if (kind !== null) {
          token(i, end, kind);
        }
        value = kind !== 'keyword' || word === 'this' || word === 'super';
        before = kind === 'keyword' ? word : '';
        i = end;
        continue;
      }
      // `</a>` after an expression in braces is still a tag: nothing divides by `<`.
      if (c === '<' && (!value || /[\w>]/.test(line[i + 1] === '/' ? (line[i + 2] ?? '') : ''))) {
        const name = /^<\/?([\w.$:-]*)/.exec(line.slice(i))!;
        token(i, i + name[0].length - name[1].length, 'punctuation');
        i += name[0].length;
        if (name[1].length > 0) {
          token(i - name[1].length, i, 'tag');
        }
        tag = true;
        continue;
      }
      if (c === '>' && tag && line[i - 1] !== '=') {
        tag = false;
        value = false;
      } else {
        value = c === ')' || c === ']' || c === '}';
      }
      if (c === '{' && open.length > 0) {
        open += '{';
      } else if (c === '}' && open.length > 0) {
        open = open.slice(0, -1);
        if (open.endsWith('`')) {
          token(i, i + 1, 'punctuation');
          i++;
          continue;
        }
      }
      if (c === '?' && !/[.?:]/.test(line[i + 1] ?? '') && line[i - 1] !== '?') {
        choices++;
      } else if (c === ':' && choices > 0) {
        choices--;
      }
      const size = line.codePointAt(i)! > 0xffff ? 2 : 1;
      token(i, i + size, 'punctuation');
      before = '';
      i += size;
    }
    return open;
  }
};

function wordKind(
  word: string,
  rest: string,
  member: boolean,
  before: string,
  tag: boolean,
  choosing: boolean
): CodeTokenKind | null {
  const calls = rest.startsWith('(') || rest.startsWith('?.(');
  /** A property's name or an annotated one: `a: 1`, `a?: string`, and not the middle of `x ? a : b`. */
  const named = !choosing && /^\??:/.test(rest);
  if (member) {
    return calls ? 'function' : 'property';
  }
  if (before === 'function') {
    return 'function';
  }
  if (before === 'class' || before === 'interface' || before === 'type' || before === 'enum') {
    return 'type';
  }
  // `{ type: 'x' }`, `of = 3`: a name that is a keyword elsewhere.
  const names = /^(?:\?:|[:,;)=.}\]]|$)/.test(rest);
  if (tag && (rest.startsWith('=') || !KEYWORDS.has(word))) {
    return 'property';
  }
  if (KEYWORDS.has(word) && !(SOMETIMES.has(word) && (names || (calls && word !== 'async')))) {
    return named && word !== 'default' && word !== 'this' ? 'property' : 'keyword';
  }
  if (CONSTANTS.has(word)) {
    return 'constant';
  }
  if (calls) {
    return 'function';
  }
  if (named) {
    return 'property';
  }
  if (PRIMITIVES.has(word) || /^\p{Lu}(?=.*\p{Ll})/u.test(word)) {
    return 'type';
  }
  return /^\p{Lu}[\p{Lu}\d_]+$/u.test(word) ? 'constant' : null;
}

/** JSON, with comments allowed as configuration files have them. */
export const jsonLanguage: CodeLanguage<'' | '/'> = {
  name: 'JSON',
  start: '',
  lineComment: '//',
  words: ['true', 'false', 'null'],
  tokenize(line, state, token) {
    let i = 0;
    if (state === '/') {
      const end = line.indexOf('*/');
      if (end < 0) {
        token(0, line.length, 'comment');
        return '/';
      }
      token(0, end + 2, 'comment');
      i = end + 2;
    }
    const pattern =
      /("(?:[^"\\]|\\.)*")(\s*:)?|("(?:[^"\\]|\\.)*$)|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b|(\/\/.*$|\/\*.*?\*\/)|(\/\*.*$)|([{}[\],:])|([^\s"{}[\],:]+)/g;
    pattern.lastIndex = i;
    for (let match = pattern.exec(line); match !== null; match = pattern.exec(line)) {
      const from = match.index;
      const [all, string, colon, unclosed, number, constant, comment, opened, mark] = match;
      if (string !== undefined) {
        token(from, from + string.length, colon === undefined ? 'string' : 'property');
        if (colon !== undefined) {
          token(from + all.length - 1, from + all.length, 'punctuation');
        }
      } else if (opened !== undefined) {
        token(from, line.length, 'comment');
        return '/';
      } else {
        token(
          from,
          from + all.length,
          unclosed !== undefined
            ? 'invalid'
            : number !== undefined
              ? 'number'
              : constant !== undefined
                ? 'constant'
                : comment !== undefined
                  ? 'comment'
                  : mark !== undefined
                    ? 'punctuation'
                    : 'invalid'
        );
      }
    }
    return '';
  }
};
