/**
 * Where a word may be broken with a hyphen: the offsets a piece may end
 * at, in order. Given a word of letters and combining marks alone.
 */
export type Hyphenator = (word: string) => readonly number[];

/**
 * How a language's hyphenator is got, the first time text is hyphenated
 * in it: `() => import('gesso-core/hyphenation/en-us')`.
 */
export type HyphenationSource = () => Promise<Hyphenator | { readonly default: Hyphenator }>;

/** What a language's hyphenator is made of. */
export interface HyphenationPatterns {
  /**
   * TeX hyphenation patterns, separated by white space: the letters of a
   * word's part, `.` for the word's edge, and between them a digit that
   * asks for a break where it is odd and against one where it is even.
   * Where several patterns meet, the highest digit wins.
   */
  readonly patterns: string;
  /** Words broken otherwise than the patterns say, with a hyphen at each break: `ta-ble`. */
  readonly exceptions?: string;
  /** The fewest letters before a break. Default 2. */
  readonly left?: number;
  /** The fewest letters after a break. Default 2. */
  readonly right?: number;
  /**
   * Leaves a word that begins with a capital whole, as browsers do in
   * English, where it is likely a name. Default false.
   */
  readonly skipCapitalized?: boolean;
}

/** Words remembered; past it, all are forgotten and found again. */
const REMEMBERED = 4096;

/**
 * A hyphenator from TeX patterns, by Liang's algorithm: every pattern
 * found in the word votes on the places between its letters. The patterns
 * are read the first time a word is asked for.
 */
export function hyphenator(language: HyphenationPatterns): Hyphenator {
  const { left = 2, right = 2, skipCapitalized = false } = language;
  const known = new Map<string, readonly number[]>();
  let votes: Map<string, readonly number[]> | undefined;
  let longest = 0;

  const read = (): Map<string, readonly number[]> => {
    const read = new Map<string, readonly number[]>();
    for (const pattern of words(language.patterns)) {
      const letters = pattern.replace(/\d/g, '');
      const digits: number[] = [];
      let at = 0;
      for (const character of pattern) {
        if (character >= '0' && character <= '9') {
          digits[at] = Number(character);
        } else {
          at += character.length;
        }
      }
      longest = Math.max(longest, letters.length);
      read.set(letters, digits);
    }
    for (const exception of words(language.exceptions ?? '')) {
      const points: number[] = [];
      for (let i = exception.indexOf('-'); i >= 0; i = exception.indexOf('-', i + 1)) {
        points.push(i - points.length);
      }
      known.set(exception.replace(/-/g, ''), points);
    }
    return read;
  };

  return word => {
    const lower = word.toLowerCase();
    if (lower.length !== word.length || (skipCapitalized && word[0] !== lower[0])) {
      return [];
    }
    votes ??= read();
    let points = known.get(lower);
    if (points === undefined) {
      const edged = `.${lower}.`;
      const highest = new Uint8Array(edged.length + 1);
      for (let from = 0; from < edged.length; from++) {
        for (let to = from + 1; to <= edged.length && to - from <= longest; to++) {
          votes.get(edged.slice(from, to))?.forEach((digit, i) => {
            highest[from + i] = Math.max(highest[from + i], digit);
          });
        }
      }
      const found: number[] = [];
      for (let at = left; at <= lower.length - right; at++) {
        if (highest[at + 1] % 2 === 1) {
          found.push(at);
        }
      }
      points = found;
      if (known.size >= REMEMBERED) {
        known.clear();
        votes = undefined;
      }
      known.set(lower, points);
    }
    return points;
  };
}

function words(list: string): string[] {
  return list.split(/\s+/).filter(word => word !== '');
}
