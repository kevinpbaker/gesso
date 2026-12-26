import type { TextMeasureRequest } from './TextMeasurer';
import type { TextSegment } from './LineBreaks';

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

interface Language {
  /** Until it is asked for. */
  source: HyphenationSource | undefined;
  hyphenate: Hyphenator | undefined;
}

/** This thread's languages, by BCP 47 tag in lower case. */
const languages = new Map<string, Language>();
const listeners = new Set<() => void>();

/**
 * Gives `hyphens: 'auto'` the hyphenator of a language. It is loaded
 * when text first asks for it, so patterns nobody uses cost nothing; the
 * text is drawn without until they arrive and laid out again then.
 *
 * A tag stands for the ones under it: `en` answers for `en-GB` where
 * that has none of its own. The first one registered also answers for
 * text whose language is not said (`lang` unset).
 */
export function registerHyphenation(lang: string, source: HyphenationSource): void {
  languages.set(lang.toLowerCase(), { source, hyphenate: undefined });
}

/** Calls `listener` whenever a hyphenator arrives, which changes how text breaks. Returns what stops it. */
export function onHyphenation(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A language's hyphenator, or undefined where it has none or has it only later. */
function hyphenatorFor(lang: string): Hyphenator | undefined {
  let tag = lang.toLowerCase();
  let language: Language | undefined;
  if (tag === '') {
    [language] = languages.values();
  }
  while (language === undefined && tag !== '') {
    language = languages.get(tag);
    tag = tag.slice(0, Math.max(0, tag.lastIndexOf('-')));
  }
  if (language === undefined) {
    return undefined;
  }
  const { source } = language;
  if (source !== undefined) {
    language.source = undefined;
    const asked = language;
    source().then(
      loaded => {
        asked.hyphenate = typeof loaded === 'function' ? loaded : loaded.default;
        for (const listener of listeners) {
          listener();
        }
      },
      (error: unknown) => console.error(`The hyphenation for "${lang}" did not load.`, error)
    );
  }
  return language.hyphenate;
}

const SOFT_HYPHEN = '\u00ad';

/** The shortest word broken without being told where, and the fewest letters left on either side: CSS's own defaults. */
const SHORTEST_WORD = 5;
const SHORTEST_PIECE = 2;

const WORDS = /[\p{L}\p{M}\u00ad]+/gu;

/** Where a segment may be broken with a hyphen: offsets into its paragraph, in order. */
export type HyphenPoints = (segment: TextSegment) => readonly number[];

/** The hyphen points of a paragraph's segments, or undefined where nothing in it can have one. */
export function hyphenPointsFor(
  paragraph: string,
  request: Pick<TextMeasureRequest, 'hyphens' | 'lang' | 'wrap'>
): HyphenPoints | undefined {
  const { hyphens, wrap } = request;
  if (hyphens === 'none' || wrap === 'none' || wrap === 'char') {
    return undefined;
  }
  const hyphenate = hyphens === 'auto' ? hyphenatorFor(request.lang ?? '') : undefined;
  if (hyphenate === undefined && !paragraph.includes(SOFT_HYPHEN)) {
    return undefined;
  }
  return ({ start, end }) => {
    const points: number[] = [];
    for (const match of paragraph.slice(start, end).matchAll(WORDS)) {
      const [word] = match;
      const at = start + match.index;
      if (word.includes(SOFT_HYPHEN)) {
        // A word that says where it breaks breaks nowhere else.
        for (let i = 0; i < word.length; i++) {
          if (word[i] === SOFT_HYPHEN && at + i > start && at + i + 1 < end) {
            points.push(at + i + 1);
          }
        }
      } else if (hyphenate !== undefined && word.length >= SHORTEST_WORD) {
        for (const point of hyphenate(word)) {
          if (point >= SHORTEST_PIECE && point <= word.length - SHORTEST_PIECE) {
            points.push(at + point);
          }
        }
      }
    }
    return points;
  };
}
