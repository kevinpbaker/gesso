import { beforeAll, describe, expect, it } from 'vitest';

import { registerHyphenation } from './Hyphenation';
import { clusterBoundaries, segmentParagraph } from './LineBreaks';
import { forgetHardLines, hardLineMemoSize, layoutParagraph, proportionalFontMetrics } from './ParagraphLayout';
import { spannedRunsFor } from './TextMeasurer';
import type {
  FontMetrics,
  ParagraphLayout,
  TextLine,
  TextLineRun,
  TextMeasureRequest,
  TextRunMeasurer,
  TextRunSpan,
  TextWrap
} from './TextMeasurer';

/**
 * What a hard line keeps between layouts: its words' widths, and how it
 * was broken with the widths that break it so.
 *
 * Both are only ever a shortcut, so the whole of the contract is that a
 * paragraph laid out after any others is the paragraph a measurer that
 * has seen nothing gives, and that its lines are where a breaker that
 * keeps nothing puts them. `brokenPlainly` is that breaker, the
 * algorithm as it was when every word was measured at every width; a text
 * with tabs or hyphen points goes to `brokenWithRuns`, which knows them.
 */

/** A language that breaks its words after every third letter, for text that names none. */
beforeAll(async () => {
  const everyThird = (word: string): number[] =>
    Array.from({ length: Math.floor(word.length / 3) }, (_, i) => 3 * (i + 1));
  registerHyphenation('en', () => Promise.resolve(everyThird));
  layoutParagraph({ text: 'asked', fontSize: 10, hyphens: 'auto' }, new Plain());
  await Promise.resolve();
});

/** Every glyph 0.6 em, so that sums are exact more often than not and widths land on a line's own. */
class Plain implements TextRunMeasurer {
  asked: string[] = [];
  metricsAsked = 0;
  scale = 1;

  measureRunWidth(text: string, request: TextMeasureRequest): number {
    this.asked.push(text);
    return this.widthOf(text, request) * this.scale;
  }

  fontMetrics(request: TextMeasureRequest): FontMetrics {
    this.metricsAsked++;
    return proportionalFontMetrics(request.fontSize);
  }

  protected widthOf(text: string, request: TextMeasureRequest): number {
    return [...text].length * request.fontSize * 0.6;
  }
}

/**
 * A font whose glyphs differ and which kerns every pair, a letter and a
 * space among them, so a line is never the sum of its words and no two
 * stretches add up alike. Every field that changes a width does here.
 */
class Kerned extends Plain {
  protected override widthOf(text: string, request: TextMeasureRequest): number {
    const em = request.fontSize * (request.fontWeight === 'bold' ? 1.1 : 1) * (request.fontFamily === 'wide' ? 1.3 : 1);
    let width = 0;
    let previous = 0;
    for (const character of text) {
      const code = character.codePointAt(0)!;
      const kern = previous === 0 ? 0 : ((previous * 31 + code * 17) % 13) - 6;
      width += em * (0.3 + (code % 11) * 0.053 + kern * 0.0071) + (request.letterSpacing ?? 0);
      width += code === 0x20 ? (request.wordSpacing ?? 0) : 0;
      previous = code;
    }
    return width * (request.lang === 'ja' ? 1.01 : 1) * (request.fontStyle === 'italic' ? 0.97 : 1);
  }
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PIECES = [
  ...['a', 'word', 'paragraph', 'AVATAR', 'To.', 'well-known', '2024-07', 'path/to/file', 'dis­cre­tion'],
  ...['no break', 'unbreakablylongwordthatfitsnowhere', '(quoted)', '“so”', '—', 'été', 'ﬁne'],
  ...['日本語の文章', '한국어', 'まで。', '　', 'สวัสดีครับ', '😀', '👩‍👩‍👧', '🇳🇱', 'שלום עולם', 'مرحبا', 'zero​width']
];
const JOINS = [' ', ' ', ' ', ' ', ' ', '  ', '\t', '', '\n', '\n\n', ' \n ', '　'];
const WRAPS: (TextWrap | undefined)[] = [undefined, 'word', 'word', 'char', 'none', 'break-word', 'anywhere'];

const VARIED = [
  ...(['fontSize', 'fontFamily', 'fontWeight', 'fontStyle', 'letterSpacing', 'wordSpacing'] as const),
  ...(['lang', 'wrap', 'wrap', 'spans', 'hyphens', 'hyphens', 'tabSize'] as const)
];

type Random = () => number;
const pick = <T>(random: Random, from: readonly T[]): T => from[Math.floor(random() * from.length)];

function randomText(random: Random): string {
  let text = random() < 0.15 ? pick(random, [' ', '   ', '\t', '\n', '　']) : '';
  const pieces = Math.floor(random() * (random() < 0.3 ? 4 : 24));
  for (let i = 0; i < pieces; i++) {
    text += pick(random, PIECES) + pick(random, JOINS);
  }
  return text;
}

function randomSpans(random: Random, length: number): TextMeasureRequest['spans'] {
  const spans = [];
  let at = Math.floor(random() * 6);
  while (at < length && spans.length < 5) {
    const end = Math.min(length, at + 1 + Math.floor(random() * 20));
    spans.push({
      start: at,
      end,
      fontWeight: pick(random, [undefined, 'bold']),
      fontSize: pick(random, [undefined, undefined, 14]),
      letterSpacing: pick(random, [undefined, 1.5]),
      hidden: random() < 0.15 ? true : undefined
    });
    at = end + Math.floor(random() * 10);
  }
  return spans;
}

/** A request for a text in some font and wrap, without its width. */
function randomRequest(random: Random, text: string): TextMeasureRequest {
  return {
    text,
    fontSize: pick(random, [10, 10, 13]),
    fontFamily: pick(random, [undefined, 'wide']),
    fontWeight: pick(random, [undefined, 'bold']),
    fontStyle: pick(random, [undefined, undefined, 'italic']),
    letterSpacing: pick(random, [undefined, undefined, 0.7, -0.4]),
    wordSpacing: pick(random, [undefined, undefined, 3]),
    lang: pick(random, [undefined, undefined, 'ja']),
    wrap: pick(random, WRAPS),
    hyphens: pick(random, [undefined, undefined, 'manual', 'none', 'auto']),
    tabSize: pick(random, [undefined, undefined, 4, 2.5, 0]),
    maxLines: pick(random, [undefined, undefined, 1, 2, 3]),
    overflow: pick(random, [undefined, 'ellipsis']),
    spans: random() < 0.2 ? randomSpans(random, text.length) : undefined
  } as TextMeasureRequest;
}

const EPSILON = 1 / 64;

/**
 * A width to ask at: any, near the last, or where a line of the last
 * layout stops fitting, to the last bit either side, which is where a
 * breaking stops holding.
 */
function nextWidth(random: Random, last: number, laid: ParagraphLayout | undefined): number {
  const way = random();
  if (way < 0.3 || laid === undefined) {
    return Math.floor(random() * 400);
  }
  if (way < 0.6) {
    return Math.max(0, last + (random() - 0.5) * 12);
  }
  const line = pick(random, laid.lines);
  const edge = pick(random, [line.width, laid.maxContentWidth, laid.minContentWidth]) - pick(random, [0, EPSILON]);
  return Math.max(0, edge + pick(random, [0, 0, 1, -1]) * edge * Number.EPSILON);
}

/** The lines of one hard line in one font, every word measured at this width: what breaking was before it kept any. */
function brokenPlainly(text: string, available: number, request: TextMeasureRequest, runs: TextRunMeasurer): string[] {
  const wrap = request.wrap ?? 'word';
  const width = (from: number, to: number): number =>
    from === to ? 0 : runs.measureRunWidth(text.slice(from, to), request);
  const blanks = (from: number, to: number): number => {
    let sum = 0;
    for (let i = from; i < to; i++) {
      sum += runs.measureRunWidth(text[i] === '　' ? '　' : ' ', request);
    }
    return sum;
  };
  const segments = segmentParagraph(text, wrap);
  if (wrap === 'none' || available === Infinity) {
    return [text];
  }
  if (segments.length === 0) {
    return [''];
  }
  if (width(0, text.length) <= available + EPSILON) {
    return [text.slice(0, segments[segments.length - 1].end)];
  }
  const lines: string[] = [];
  let start = 0;
  let end = 0;
  let sum = 0;
  segments.forEach((segment, i) => {
    const own = width(segment.start, segment.end);
    const grown = sum + blanks(end, segment.start) + own;
    if (i > 0 && grown <= available + EPSILON) {
      end = segment.end;
      sum = grown;
      return;
    }
    if (i > 0) {
      lines.push(text.slice(start, end));
      start = segment.start;
    }
    const lead = i > 0 ? 0 : grown - own;
    sum = i > 0 ? own : grown;
    end = segment.end;
    if ((wrap !== 'break-word' && wrap !== 'anywhere') || sum <= available + EPSILON) {
      return;
    }
    const clusters = clusterBoundaries(text.slice(segment.start, segment.end)).map(at => segment.start + at);
    let from = 0;
    for (let room = available - lead; ; room = available) {
      let to = from + 1;
      while (to < clusters.length - 1 && width(clusters[from], clusters[to + 1]) <= room + EPSILON) {
        to++;
      }
      if (to === clusters.length - 1) {
        sum = (from === 0 ? lead : 0) + width(clusters[from], clusters[to]);
        return;
      }
      lines.push(text.slice(start, clusters[to]));
      start = clusters[to];
      from = to;
    }
  });
  lines.push(text.slice(start, end));
  return lines;
}

describe.each([
  ['a font of one width', Plain],
  ['a font that kerns every pair', Kerned]
])('paragraphs laid out in any order, in %s', (_name, Measurer) => {
  it('are each what a measurer that has seen nothing gives, broken where a breaker that keeps nothing breaks', () => {
    const random = seeded(0x9a7a);
    let compared = 0;
    let placed = 0;
    let hyphenated = 0;
    for (let round = 0; round < 120; round++) {
      const runs = new Measurer();
      // Two texts, each in a style and in others that differ from it by
      // one field, so that what is kept for one is there to be mistaken
      // for another's.
      const requests: TextMeasureRequest[] = [];
      for (let i = 0; i < 2; i++) {
        const base = randomRequest(random, randomText(random));
        requests.push(base);
        for (let n = 0; n < 4; n++) {
          const field = pick(random, VARIED);
          requests.push({ ...base, [field]: randomRequest(random, base.text)[field] });
        }
      }
      const last = requests.map(() => ({ width: 100, laid: undefined as ParagraphLayout | undefined }));
      for (let step = 0; step < 120; step++) {
        const which = Math.floor(random() * requests.length);
        const maxWidth = nextWidth(random, last[which].width, last[which].laid);
        // The same text clamped and not, exact and not, shares what is kept.
        const request: TextMeasureRequest = {
          ...requests[which],
          maxWidth: random() < 0.05 ? undefined : maxWidth,
          exactWidth: random() < 0.5 ? true : undefined,
          ...(random() < 0.3 ? { maxLines: 2, overflow: pick(random, ['ellipsis', undefined]) } : {})
        };
        const laid = layoutParagraph(request, runs);
        const fresh = layoutParagraph(request, new Measurer());
        expect(laid, JSON.stringify(request)).toEqual(fresh);
        last[which] = { width: maxWidth, laid };
        if (request.spans !== undefined || request.maxLines !== undefined) {
          continue;
        }
        if (request.overflow !== undefined && request.overflow !== 'clip') {
          continue;
        }
        const asked = request.maxWidth ?? Infinity;
        const available = request.exactWidth === true ? asked : Math.max(asked, laid.minContentWidth);
        if (request.hyphens === 'auto' || /[\t\u00ad]/.test(request.text)) {
          expect(laid.lines, JSON.stringify(request)).toEqual(brokenWithRuns(request, available, runs).lines);
          placed += request.text.includes('\t') ? 1 : 0;
          hyphenated += laid.lines.some(line => line.text.length > line.end - line.start) ? 1 : 0;
          continue;
        }
        const plainly = request.text.split('\n').flatMap(line => brokenPlainly(line, available, request, runs));
        expect(
          laid.lines.map(line => line.text),
          JSON.stringify(request)
        ).toEqual(plainly);
        for (const line of laid.lines) {
          expect(request.text.slice(line.start, line.end)).toBe(line.text);
          expect(line.width).toBe(line.text === '' ? 0 : runs.measureRunWidth(line.text, request));
        }
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(400);
    expect(placed).toBeGreaterThan(400);
    expect(hyphenated).toBeGreaterThan(100);
  });
});

describe('what a paragraph asks the measurer for', () => {
  const text = 'The quick brown fox jumps over the lazy dog and runs on to the next hill before noon';
  const request = (maxWidth: number, more: Partial<TextMeasureRequest> = {}): TextMeasureRequest => ({
    text,
    fontSize: 10,
    maxWidth,
    ...more
  });
  const asked = (runs: Plain, at: TextMeasureRequest): { laid: ParagraphLayout; asked: string[] } => {
    runs.asked = [];
    return { laid: layoutParagraph(at, runs), asked: runs.asked };
  };

  it('is its lines alone at a width that breaks it another way: no word is measured again', () => {
    const runs = new Plain();
    layoutParagraph(request(200), runs);
    // Text at one width holds no widths for a resize that may never come.
    expect(asked(runs, request(160)).asked).toContain('quick');
    const { laid, asked: widths } = asked(runs, request(130));
    expect(laid.lines.length).toBeGreaterThan(3);
    expect(widths).toEqual(laid.lines.map(line => line.text));
  });

  it('is nothing at a width that breaks it alike, and the lines are the ones it had', () => {
    const runs = new Plain();
    const first = layoutParagraph(request(200), runs);
    const { laid, asked: widths } = asked(runs, request(201));
    expect(widths).toEqual([]);
    expect(laid.width).toBe(201);
    laid.lines.forEach((line, i) => expect(line).toBe(first.lines[i]));
    // Nor is there anything to ask at any width it fits.
    layoutParagraph(request(2000), runs);
    expect(asked(runs, request(3000)).asked).toEqual([]);
    // Nor where nothing wraps.
    layoutParagraph(request(Infinity), runs);
    expect(asked(runs, request(Infinity)).asked).toEqual([]);
  });

  it('is nothing up to the very widths where a line stops or starts to fit', () => {
    const runs = new Plain();
    // Eleven glyphs of 6 px, then nineteen were the next word let on.
    const at = (maxWidth: number): TextMeasureRequest => ({ text: 'one two abc defghij', fontSize: 10, maxWidth });
    expect(layoutParagraph(at(80), runs).lines.map(line => line.text)).toEqual(['one two abc', 'defghij']);
    expect(asked(runs, at(66)).asked).toEqual([]);
    expect(asked(runs, at(66 - EPSILON)).asked).toEqual([]);
    expect(asked(runs, at(114 - 2 * EPSILON)).asked).toEqual([]);
    expect(asked(runs, at(66 - 2 * EPSILON)).laid.lines[0].text).toBe('one two');
    expect(asked(runs, at(114 - EPSILON)).laid.lines).toHaveLength(1);
  });

  it('is nothing while the edge goes back and forth over the last few ways it broke', () => {
    const runs = new Plain();
    const widths = [100, 130, 200, 300];
    widths.forEach(width => layoutParagraph(request(width), runs));
    for (const width of [...widths, ...widths].reverse()) {
      expect(asked(runs, request(width)).asked, `${width}`).toEqual([]);
    }
    // No more than that is kept: the oldest goes, and only the oldest.
    layoutParagraph(request(400), runs);
    expect(asked(runs, request(130)).asked).toEqual([]);
    expect(asked(runs, request(100)).asked).not.toEqual([]);
  });

  it('is nothing at the same width again for a word broken inside, which holds at that width alone', () => {
    const runs = new Plain();
    const narrow = request(50, { text: 'an unbreakablylongword here', wrap: 'break-word', exactWidth: true });
    expect(layoutParagraph(narrow, runs).lines.length).toBeGreaterThan(3);
    expect(asked(runs, narrow).asked).toEqual([]);
  });

  it('is each word once, the whole and its line, for a text that fits', () => {
    const runs = new Plain();
    expect(asked(runs, { text: 'Save all', fontSize: 10, maxWidth: 200 }).asked).toEqual([
      'Save all',
      'Save',
      'all',
      'Save all'
    ]);
  });

  it('is everything again once what it measured is forgotten, as when a web font arrives', () => {
    const runs = new Plain();
    for (const width of [100, 130, 200]) {
      layoutParagraph(request(width), runs);
    }
    runs.scale = 1.25;
    forgetHardLines(runs);
    for (const width of [100, 130, 131, 200]) {
      const arrived = new Plain();
      arrived.scale = 1.25;
      expect(layoutParagraph(request(width), runs)).toEqual(layoutParagraph(request(width), arrived));
    }
  });
});

/**
 * The same for a paragraph with runs, which keeps what a hard line
 * keeps under the runs over it, counted from its own start.
 *
 * `brokenWithRuns` is the breaker with runs as it was before anything
 * was kept: every stretch measured at every width, piece by piece in
 * the run each piece is in, by its offsets in the whole text. Its runs
 * are cut anywhere, inside words and across hard lines, so a word is
 * often measured in two pieces, and the kerning measurer makes every
 * such piece a width of its own: a line measured whole where it was
 * measured in pieces, or the other way round, is a different width.
 */
type Spans = NonNullable<TextMeasureRequest['spans']>;

function randomRuns(random: Random, length: number): Spans {
  const cuts = new Set<number>();
  const count = Math.floor(random() * 11);
  for (let i = 0; i < 2 * count; i++) {
    cuts.add(Math.floor(random() * (length + 1)));
  }
  const at = [...cuts].sort((a, b) => a - b);
  const spans = [];
  for (let i = 0; i + 1 < at.length; i += 1 + Math.floor(random() * 2)) {
    if (random() < 0.05) {
      // An empty run measures nothing, and still cuts what it sits in and counts among the runs.
      spans.push({ start: at[i], end: at[i], fontWeight: 'bold' });
    }
    spans.push({
      start: at[i],
      end: at[i + 1],
      fontFamily: pick(random, [undefined, 'wide']),
      fontWeight: pick(random, [undefined, 'bold']),
      // Runs of other sizes give the line box other heights and baselines.
      fontSize: pick(random, [undefined, undefined, 14, 7]),
      fontStyle: pick(random, [undefined, 'italic']),
      letterSpacing: pick(random, [undefined, 1.5]),
      hidden: random() < 0.1 ? true : undefined
    });
  }
  return spans;
}

/** Runs that differ from `spans` in one way: a field, an edge, one more or one less. */
function changedRuns(random: Random, spans: Spans, length: number): Spans {
  const changed = spans.map(span => ({ ...span }));
  const i = Math.floor(random() * changed.length);
  const way = random();
  if (changed.length === 0 || way < 0.2) {
    const kept: TextRunSpan[] = [];
    for (const span of [...changed, ...randomRuns(random, length)].sort((a, b) => a.start - b.start)) {
      if (kept.length === 0 || span.start >= kept[kept.length - 1].end) {
        kept.push(span);
      }
    }
    return kept;
  }
  if (way < 0.4) {
    changed.splice(i, 1);
  } else if (way < 0.7) {
    const span = changed[i];
    const low = i > 0 ? changed[i - 1].end : 0;
    const high = i + 1 < changed.length ? changed[i + 1].start : length;
    const edge = random() < 0.5 ? 'start' : 'end';
    const moved = span[edge] + pick(random, [-1, 1]);
    if (moved >= low && moved <= high && (edge === 'start' ? moved < span.end : moved > span.start)) {
      changed[i] = { ...span, [edge]: moved };
    }
  } else {
    const field = pick(random, [
      'fontFamily',
      'fontWeight',
      'fontSize',
      'fontStyle',
      'letterSpacing',
      'hidden'
    ] as const);
    const other = randomRuns(random, Math.max(length, 2))[0];
    changed[i] = { ...changed[i], [field]: other === undefined ? undefined : other[field] };
  }
  return changed;
}

/** The paragraph's lines, every stretch measured run by run at this width: what breaking with runs was before it kept any. */
function brokenWithRuns(
  request: TextMeasureRequest,
  available: number,
  runs: TextRunMeasurer
): { lines: TextLine[]; minContentWidth: number; maxContentWidth: number } {
  const text = request.text;
  const spans = request.spans ?? [];
  const wrap = request.wrap ?? 'word';
  const runAt = (offset: number): number => spans.findIndex(span => span.start <= offset && offset < span.end);
  const fontOf = (index: number): TextMeasureRequest => {
    const span: Partial<TextRunSpan> = index < 0 ? {} : spans[index];
    return {
      ...request,
      spans: undefined,
      fontFamily: span.fontFamily ?? request.fontFamily,
      fontWeight: span.fontWeight ?? request.fontWeight,
      fontSize: span.fontSize ?? request.fontSize,
      fontStyle: span.fontStyle ?? request.fontStyle,
      letterSpacing: span.letterSpacing ?? request.letterSpacing
    };
  };
  const hidden = (index: number): boolean => index >= 0 && spans[index].hidden === true;
  const space =
    runs.measureRunWidth(' ', { ...request, spans: undefined, wordSpacing: undefined }) + (request.wordSpacing ?? 0);
  const tabAt = (x: number): number => {
    const stop = (request.tabSize ?? 8) * space;
    const left = stop > 0 ? stop - (x % stop) : 0;
    return stop > 0 && left < space / 2 ? left + stop : left;
  };
  /** Whether the text is measured and cut in stretches: it has runs, or a tab, whose width is where it is. */
  const cutUp = spans.length > 0 || text.includes('\t');
  const pieces = (from: number, to: number, startX = 0): TextLineRun[] => {
    const out: TextLineRun[] = [];
    let x = startX;
    for (let at = from; at < to;) {
      // A piece ends where any run starts or ends.
      const index = runAt(at);
      let end = at + 1;
      const tab = text[at] === '\t';
      while (end < to && !tab && text[end] !== '\t' && !spans.some(span => span.start === end || span.end === end)) {
        end++;
      }
      if (!hidden(index)) {
        const width = tab ? tabAt(x) : runs.measureRunWidth(text.slice(at, end), fontOf(index));
        out.push({ span: index, start: at, end, text: tab ? ' ' : text.slice(at, end), x, width });
        x += width;
      }
      at = end;
    }
    return out;
  };
  const width = (from: number, to: number, x = 0): number =>
    pieces(from, to, x).reduce((sum, piece) => sum + piece.width, 0);
  const hyphenWidth = (end: number): number => runs.measureRunWidth('-', fontOf(runAt(end - 1)));
  const hyphened = (from: number, to: number): number =>
    cutUp ? width(from, to) + hyphenWidth(to) : runs.measureRunWidth(`${text.slice(from, to)}-`, request);
  /** Where a segment may be broken with a hyphen. */
  const pointsIn = (from: number, to: number): number[] => {
    const points: number[] = [];
    if (request.hyphens === 'none' || wrap === 'none' || wrap === 'char') {
      return points;
    }
    for (const word of text.slice(from, to).matchAll(/[\p{L}\p{M}\u00ad]+/gu)) {
      const at = from + word.index;
      const { length } = word[0];
      for (let i = 1; i <= length; i++) {
        const soft = word[0][i - 1] === '\u00ad' && at + i - 1 > from && at + i < to;
        const known = request.hyphens === 'auto' && request.lang === undefined && !word[0].includes('\u00ad');
        if (soft || (known && length >= 5 && i % 3 === 0 && i <= length - 2)) {
          points.push(at + i);
        }
      }
    }
    return points;
  };
  const blanks = (from: number, to: number, x: number): number => {
    if (text.slice(from, to).includes('\t')) {
      return width(from, to, x);
    }
    let sum = 0;
    for (let i = from; i < to; i++) {
      sum += hidden(runAt(i)) ? 0 : runs.measureRunWidth(text[i] === '　' ? '　' : ' ', fontOf(runAt(i)));
    }
    return sum;
  };
  const line = (from: number, to: number, hyphen = false): TextLine => {
    const cut = pieces(from, to);
    if (!cutUp) {
      // No runs is a paragraph without them, whose lines have none.
      return {
        start: from,
        end: to,
        text: hyphen ? `${text.slice(from, to)}-` : text.slice(from, to),
        width: hyphen ? hyphened(from, to) : cut.reduce((sum, piece) => sum + piece.width, 0)
      };
    }
    if (hyphen) {
      const whole = cut.reduce((sum, piece) => sum + piece.width, 0) + hyphenWidth(to);
      const last = cut.pop();
      const ending =
        last === undefined
          ? { span: -1, start: from, end: to, text: '-', x: 0, width: whole }
          : { ...last, text: `${last.text}-`, width: whole - last.x };
      return { start: from, end: to, text: `${text.slice(from, to)}-`, width: whole, runs: [...cut, ending] };
    }
    return {
      start: from,
      end: to,
      text: text.slice(from, to),
      width: cut.reduce((sum, piece) => sum + piece.width, 0),
      runs: cut
    };
  };

  const lines: TextLine[] = [];
  let minContentWidth = 0;
  let maxContentWidth = 0;
  const hard: [number, number][] = [];
  for (let start = 0; ;) {
    const end = text.indexOf('\n', start) < 0 ? text.length : text.indexOf('\n', start);
    hard.push([start, end]);
    maxContentWidth = Math.max(maxContentWidth, width(start, end));
    for (const segment of segmentParagraph(text.slice(start, end), wrap)) {
      const from = start + segment.start;
      const to = start + segment.end;
      if (wrap !== 'anywhere') {
        const points = pointsIn(from, to);
        points.forEach((point, i) => {
          minContentWidth = Math.max(minContentWidth, hyphened(i === 0 ? from : points[i - 1], point));
        });
        minContentWidth = Math.max(minContentWidth, width(points.at(-1) ?? from, to));
        continue;
      }
      const clusters = clusterBoundaries(text.slice(from, to));
      for (let i = 0; i + 1 < clusters.length; i++) {
        minContentWidth = Math.max(minContentWidth, width(from + clusters[i], from + clusters[i + 1]));
      }
    }
    if (end === text.length) {
      break;
    }
    start = end + 1;
  }
  for (const [start, end] of hard) {
    const segments = segmentParagraph(text.slice(start, end), wrap).map(s => ({
      start: start + s.start,
      end: start + s.end
    }));
    if (wrap === 'none' || available === Infinity) {
      lines.push(line(start, end));
      continue;
    }
    if (segments.length === 0) {
      lines.push({ start, end: start, text: '', width: 0 });
      continue;
    }
    if (width(start, end) <= available + EPSILON) {
      lines.push(line(start, segments[segments.length - 1].end));
      continue;
    }
    let lineStart = start;
    let lineEnd = start;
    let sum = 0;
    segments.forEach((segment, i) => {
      let own = width(segment.start, segment.end);
      const gap = blanks(lineEnd, segment.start, sum);
      const grown = sum + gap + own;
      if (i > 0 && grown <= available + EPSILON) {
        lineEnd = segment.end;
        sum = grown;
        return;
      }
      const points = pointsIn(segment.start, segment.end);
      let rest = segment.start;
      /** The last point a line `x` wide already can reach with a hyphen. */
      const reach = (x: number): number | undefined => {
        const after = points.filter(point => point > rest);
        const past = after.findIndex(point => x + hyphened(rest, point) > available + EPSILON);
        return past < 0 ? after.at(-1) : after[past - 1];
      };
      const breakAt = (point: number): void => {
        lines.push(line(lineStart, point, true));
        lineStart = rest = point;
        sum = own = width(rest, segment.end);
      };
      if (i > 0) {
        const point = reach(sum + gap);
        if (point === undefined) {
          lines.push(line(lineStart, lineEnd));
          lineStart = segment.start;
          sum = own;
        } else {
          breakAt(point);
        }
      } else {
        sum = grown;
      }
      const splits = wrap === 'break-word' || wrap === 'anywhere';
      while (sum > available + EPSILON) {
        const point = reach(sum - own) ?? (splits ? undefined : points.find(at => at > rest));
        if (point === undefined) {
          break;
        }
        breakAt(point);
      }
      const lead = sum - own;
      lineEnd = segment.end;
      if ((wrap !== 'break-word' && wrap !== 'anywhere') || sum <= available + EPSILON) {
        return;
      }
      const clusters = clusterBoundaries(text.slice(rest, segment.end)).map(at => rest + at);
      let from = 0;
      for (let room = available - lead; ; room = available) {
        let to = from + 1;
        while (to < clusters.length - 1 && width(clusters[from], clusters[to + 1]) <= room + EPSILON) {
          to++;
        }
        if (to === clusters.length - 1) {
          sum = (from === 0 ? lead : 0) + width(clusters[from], clusters[to]);
          return;
        }
        lines.push(line(lineStart, clusters[to]));
        lineStart = clusters[to];
        from = to;
      }
    });
    lines.push(line(lineStart, lineEnd));
  }
  return { lines, minContentWidth, maxContentWidth };
}

describe.each([
  ['a font of one width', Plain],
  ['a font that kerns every pair', Kerned]
])('paragraphs with runs laid out in any order, in %s', (_name, Measurer) => {
  it('are each what a measurer that has seen nothing gives, broken and cut where a breaker that keeps nothing does', () => {
    const random = seeded(0x5a115);
    let compared = 0;
    let several = 0;
    for (let round = 0; round < 60; round++) {
      const runs = new Measurer();
      // Two texts with runs, and each again with its runs changed in one
      // way, or its text by one character under the same runs, so that
      // what is kept for one is there to be mistaken for another's.
      const requests: TextMeasureRequest[] = [];
      for (let i = 0; i < 2; i++) {
        const text = randomText(random);
        const base = {
          ...randomRequest(random, text),
          maxLines: undefined,
          overflow: undefined,
          spans: randomRuns(random, text.length)
        };
        requests.push(base);
        for (let n = 0; n < 5; n++) {
          const way = random();
          if (way < 0.2 && text.length > 0) {
            // A character changed, put in or taken out, and the runs where they were.
            const at = Math.floor(random() * text.length);
            const cut = pick(random, [0, 1, 1, 2]);
            requests.push({
              ...base,
              text: text.slice(0, at) + (cut === 2 ? '' : pick(random, ['x', ' ', '\n', 'é'])) + text.slice(at + cut)
            });
          } else if (way < 0.45) {
            // The same runs, the very array, in another font or line height.
            const field = pick(random, [...VARIED.filter(name => name !== 'spans'), 'lineHeight' as const]);
            const other = { ...randomRequest(random, text), lineHeight: pick(random, [undefined, 20, 31, -1]) };
            requests.push({ ...base, [field]: other[field] });
          } else {
            requests.push({ ...base, spans: changedRuns(random, base.spans, text.length) });
          }
        }
      }
      const last = requests.map(() => ({ width: 100, laid: undefined as ParagraphLayout | undefined }));
      for (let step = 0; step < 120; step++) {
        const which = Math.floor(random() * requests.length);
        const maxWidth = nextWidth(random, last[which].width, last[which].laid);
        const request: TextMeasureRequest = {
          ...requests[which],
          maxWidth: random() < 0.05 ? undefined : maxWidth,
          exactWidth: random() < 0.5 ? true : undefined,
          ...(random() < 0.3 ? { maxLines: 2, overflow: pick(random, ['ellipsis', undefined]) } : {})
        };
        const laid = layoutParagraph(request, runs);
        expect(laid, JSON.stringify(request)).toStrictEqual(layoutParagraph(request, new Measurer()));
        last[which] = { width: maxWidth, laid };
        if (request.maxLines !== undefined || (request.overflow !== undefined && request.overflow !== 'clip')) {
          continue;
        }
        const asked = request.maxWidth ?? Infinity;
        const available = request.exactWidth === true ? asked : Math.max(asked, laid.minContentWidth);
        const before = brokenWithRuns(request, available, runs);
        expect(laid.lines, JSON.stringify(request)).toStrictEqual(before.lines);
        expect([laid.minContentWidth, laid.maxContentWidth]).toEqual([before.minContentWidth, before.maxContentWidth]);
        compared++;
        several += laid.lines.length > 1 ? 1 : 0;
      }
    }
    expect(compared).toBeGreaterThan(3000);
    expect(several).toBeGreaterThan(1000);
  });
});

describe('what a paragraph with runs asks the measurer for', () => {
  const text = 'The quick brown fox jumps over the lazy dog and runs on to the next hill before noon';
  // Bold from inside "quick" to inside "brown", italic over "lazy dog".
  const spans: Spans = [
    { start: 6, end: 13, fontWeight: 'bold' },
    { start: 35, end: 43, fontStyle: 'italic' }
  ];
  const request = (maxWidth: number, more: Partial<TextMeasureRequest> = {}): TextMeasureRequest => ({
    text,
    fontSize: 10,
    spans,
    maxWidth,
    ...more
  });
  const asked = (runs: Plain, at: TextMeasureRequest): { laid: ParagraphLayout; asked: string[] } => {
    runs.asked = [];
    return { laid: layoutParagraph(at, runs), asked: runs.asked };
  };

  it('is nothing at a width that breaks it alike, and the lines and their runs are the ones it had', () => {
    const runs = new Kerned();
    const first = layoutParagraph(request(200), runs);
    runs.metricsAsked = 0;
    const { laid, asked: widths } = asked(runs, request(201));
    expect(widths).toEqual([]);
    // Nor its fonts' metrics, for the line box.
    expect(runs.metricsAsked).toBe(0);
    laid.lines.forEach((line, i) => expect(line).toBe(first.lines[i]));
    expect(laid.lines.flatMap(line => line.runs!.map(run => run.span))).toContain(1);
  });

  it('is its lines alone at a width that breaks it another way: no word is measured again', () => {
    const runs = new Plain();
    layoutParagraph(request(200), runs);
    layoutParagraph(request(160), runs);
    const { laid, asked: widths } = asked(runs, request(130));
    expect(laid.lines.length).toBeGreaterThan(3);
    expect(widths).toEqual(laid.lines.flatMap(line => line.runs!.map(run => run.text)));
  });

  it('is nothing for a hard line after the first, its runs moved to where it sits', () => {
    const runs = new Kerned();
    const lines = {
      ...request(150),
      text: `${text}\n${text}`,
      spans: [
        ...spans,
        ...spans.map(span => ({ ...span, start: span.start + text.length + 1, end: span.end + text.length + 1 }))
      ]
    };
    const first = layoutParagraph(lines, runs);
    const { laid, asked: widths } = asked(runs, { ...lines, maxWidth: 151 });
    expect(widths).toEqual([]);
    expect(laid.lines).toStrictEqual(first.lines);
    // The second hard line's runs are the request's third and fourth, at its offsets.
    const second = laid.lines.filter(line => line.start > text.length).flatMap(line => line.runs!);
    expect(new Set(second.filter(run => run.span >= 0).map(run => run.span))).toEqual(new Set([2, 3]));
    for (const run of second) {
      expect(lines.text.slice(run.start, run.end)).toBe(run.text);
    }
    expect(laid).toStrictEqual(layoutParagraph({ ...lines, maxWidth: 151 }, new Kerned()));
  });

  it('is the line again when a run over it changes, and only that line', () => {
    const runs = new Kerned();
    const two = { ...request(150), text: `${text}\n${text}`, spans };
    layoutParagraph(two, runs);
    const changed = { ...two, spans: [spans[0], { ...spans[1], fontWeight: 'bold' }] };
    const { laid, asked: widths } = asked(runs, changed);
    expect(widths).toContain('lazy dog');
    expect(widths).not.toContain(text);
    expect(laid).toStrictEqual(layoutParagraph(changed, new Kerned()));
    for (const moved of [
      [{ ...spans[0], end: 12 }, spans[1]],
      [spans[0]],
      [...spans, { start: 50, end: 52, fontSize: 14 }]
    ]) {
      const again = { ...two, spans: moved };
      expect(asked(runs, again).asked).not.toEqual([]);
      expect(layoutParagraph(again, runs)).toStrictEqual(layoutParagraph(again, new Kerned()));
    }
  });

  it('is not the line again for a run that ends where it starts or starts where it ends', () => {
    const other = 'Sphinx of black quartz judge my vow';
    const both = `${text}\n${other}`;
    const newline = text.length;
    // A run over the end of the first line and its newline, or over the newline and the start of the second.
    for (const [edge, unchanged] of [
      [{ start: newline - 4, end: newline + 1 }, 'quartz'],
      [{ start: newline, end: newline + 5 }, 'lazy']
    ] as const) {
      const runs = new Kerned();
      layoutParagraph({ ...request(150), text: both, spans: [edge] }, runs);
      const bolder = { ...request(150), text: both, spans: [{ ...edge, fontWeight: 'bold' }] };
      const { laid, asked: widths } = asked(runs, bolder);
      expect(widths.length).toBeGreaterThan(0);
      expect(widths.filter(width => width.includes(unchanged))).toEqual([]);
      expect(laid).toStrictEqual(layoutParagraph(bolder, new Kerned()));
    }
  });

  it('is everything again once what it measured is forgotten, as when a web font arrives', () => {
    const runs = new Kerned();
    for (const width of [100, 130, 200]) {
      layoutParagraph(request(width), runs);
    }
    runs.scale = 1.25;
    forgetHardLines(runs);
    for (const width of [100, 130, 131, 200]) {
      const arrived = new Kerned();
      arrived.scale = 1.25;
      expect(layoutParagraph(request(width), runs)).toStrictEqual(layoutParagraph(request(width), arrived));
    }
  });
});

describe('runs out of order, which a request may not give', () => {
  it('are measured where they are, as they always were, and nothing is kept for them', () => {
    const runs = new Kerned();
    const text = 'abc defg hij klm\nnop qrs tuv wxyz';
    const spans: Spans = [
      { start: 20, end: 26, fontWeight: 'bold' },
      { start: 2, end: 6, fontFamily: 'wide' },
      { start: 4, end: 9, fontStyle: 'italic' }
    ];
    // Reversed: a run that ends before it starts hides the run after it up to where it starts.
    const reversed: Spans = [
      { start: 22, end: 10, fontWeight: 'bold' },
      { start: 10, end: 26, fontStyle: 'italic' }
    ];
    for (const [maxWidth, order] of [40, 60, 61, 200, 60].flatMap(width => [
      [width, spans] as const,
      [width, reversed] as const
    ])) {
      const request: TextMeasureRequest = { text, fontSize: 10, spans: order, maxWidth };
      const laid = layoutParagraph(request, runs);
      const spanned = spannedRunsFor(request, runs)!;
      expect(laid.lines.length).toBeGreaterThan(1);
      for (const line of laid.lines) {
        expect(line.runs).toStrictEqual(spanned.cut(text, line.start, line.end, 0));
        expect(line.width).toBe(spanned.width(text, line.start, line.end));
      }
    }
    expect(hardLineMemoSize(runs).lines).toBe(0);
  });
});
