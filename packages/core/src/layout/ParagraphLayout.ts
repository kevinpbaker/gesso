import type {
  FontMetrics,
  ParagraphLayout,
  SpannedRuns,
  TextLine,
  TextLineRun,
  TextMeasureRequest,
  TextRunMeasurer,
  TextRunSpan,
  TextWrap
} from './TextMeasurer';
import { spanListKey, spannedRunsFor, spannedRunsOver, spansKey, TAB } from './TextMeasurer';
import { clusterBoundaries, IDEOGRAPHIC_SPACE, segmentParagraph } from './LineBreaks';
import type { TextSegment } from './LineBreaks';
import { hyphenPointsFor } from './Hyphenation';
import type { HyphenPoints } from './Hyphenation';
import { nextGraphemeEnd } from '../editing/TextBoundaries';

export { DEFAULT_LINE_HEIGHT_FACTOR } from '../properties/UiTextFont';
import { DEFAULT_LINE_HEIGHT_FACTOR, LINE_HEIGHT_NORMAL } from '../properties/UiTextFont';
export const ELLIPSIS = '…';

/**
 * What a word broken at a hyphen point ends in. Chrome draws U+2010 where
 * the font has it and this where not; a canvas cannot be asked which, and
 * the two are one glyph in nearly every font.
 */
const HYPHEN = '-';

/**
 * The width of a stretch of the paragraph.
 *
 * `segment` is always `text.slice(start, end)`. The offsets are what a
 * paragraph with runs measures by, and a paragraph without them
 * ignores; the string is passed as well because the platform measures
 * a string and slicing it twice would be waste.
 */
type Measure = (segment: string, start: number, end: number) => number;

/**
 * How far past the available width a line may reach and still fit.
 *
 * Chrome lays text out in 1/64 px units and snaps each advance to one,
 * so five 16 px ideographs fit an 80 px line exactly. `measureText`
 * answers in floats with the shaper's fixed-point noise in them
 * (16.00003 px per ideograph in one font), and five of those would not
 * fit without this. One layout unit of slack is what Chrome itself has.
 */
const FIT_EPSILON = 1 / 64;

/**
 * Breaks a text into lines and sizes the paragraph.
 *
 * This is the one line-breaking algorithm in the runtime. Measurers
 * supply run widths and font metrics; layout, both renderers and the
 * tests all get their lines from here, so a line can never wrap in
 * one place and not another.
 *
 * Semantics follow CSS where Gesso borrows its names, with
 * `white-space: pre-wrap` as the model for wrapping text: runs of
 * spaces are preserved, `\n` always breaks, and spaces at a break hang.
 *
 *   wrap 'word'  — break after blanks and at the opportunities
 *                  `LineBreaks.ts` knows (hyphens, dashes, zero-width
 *                  spaces); a segment wider than the available width
 *                  overflows on its own line.
 *   wrap 'char'  — `word-break: break-all`: break between any two
 *                  grapheme clusters.
 *   wrap 'none'  — `white-space: nowrap`: only '\n' breaks.
 *   wrap 'break-word', 'anywhere' — 'word' with CSS `overflow-wrap`
 *                  of that name: a segment wider than the available
 *                  width on a line of its own is broken between its
 *                  grapheme clusters, as many on each line as fit, and
 *                  what is left goes on as the start of the next line.
 *                  'anywhere' also makes the min-content width the
 *                  widest cluster rather than the widest segment, so a
 *                  box that sizes to its text shrinks rather than
 *                  grows (Chrome's `word-break: break-word` is this).
 *
 * Where `hyphens` allows it, a word that does not fit what is left of
 * its line is broken at the last hyphen point that does, and a hyphen is
 * drawn there that the text does not hold (`Hyphenation.ts`).
 *
 * A tab reaches the next tab stop, counted from its line's start, so its
 * width is known only once the line is (`SpannedRuns.width`).
 *
 * Blanks at a break hang: they neither count toward the line width nor
 * start the next line. Blanks at the start of a paragraph are kept, as
 * pre-wrap keeps them, so an indented line stays indented. Widths are
 * accumulated per segment so a paragraph re-laid out at a new width
 * asks the platform only for segments it has not seen; the final width
 * of each line is measured once as a whole.
 *
 * The paragraph width is CSS fit-content: the available width when
 * wrapping occurred, the natural width when it did not, and never
 * narrower than the widest segment. When a segment is wider than the
 * available width the paragraph grows to it, and every line wraps
 * against that grown width rather than the one asked for, because that
 * is the box the lines will be painted in. When the width is the box's
 * own (`exactWidth`: a width set from outside, or the box being
 * painted), it does not grow: the lines wrap against it and the wide
 * segment overflows alone, as CSS wraps text in a box of a fixed width.
 *
 * The first baseline sits half the leading below the line top, plus the
 * ascent, with the half-leading floored to a whole pixel. That floor is
 * what Chrome does (its line layout floors the half-leading before
 * adding it to the ascent), and the text conformance fixtures showed
 * every baseline a fraction of a pixel below Chrome's without it. It is
 * also why DOM text is crisp: with whole-pixel font metrics and a
 * whole-pixel line height, the baseline lands on a pixel boundary.
 *
 * **Runs.** `request.spans` names stretches of the same text with
 * fonts of their own, and everything above changes in one way: a width
 * is asked for by offsets and answered run by run. The text is one
 * string either way, so a line's `start`, a selection, a find match
 * and a caret mean what they always meant, and the algorithm here is
 * the algorithm it was. Each line additionally carries `runs`, the
 * line cut at the run boundaries with each piece's x, measured while
 * the line's own width is measured, so that painting a paragraph with
 * runs asks the platform for nothing.
 */
export function layoutParagraph(request: TextMeasureRequest, runs: TextRunMeasurer): ParagraphLayout {
  const fontSize = request.fontSize;
  const requestedLineHeight =
    request.lineHeight !== undefined && request.lineHeight > 0
      ? request.lineHeight
      : request.lineHeight === LINE_HEIGHT_NORMAL && fontSize > 0
        ? normalLineHeight(runs.fontMetrics(request))
        : fontSize * DEFAULT_LINE_HEIGHT_FACTOR;
  const spanned = fontSize > 0 ? spannedRunsFor(request, runs) : undefined;
  // Runs out of order, which the request rules out, are measured where
  // they are, as they always were; see `HardLineRuns`.
  const spans = spanned === undefined ? undefined : spanned.spans;
  const memo = spans === undefined || inOrder(spans) ? hardLinesFor(runs) : undefined;
  const style = memo === undefined ? '' : styleKey(request);
  const wrap: TextWrap = request.wrap ?? 'word';
  const maxWidth = request.maxWidth !== undefined && request.maxWidth >= 0 ? request.maxWidth : Infinity;
  const text = request.text;
  const measure: Measure =
    spanned === undefined
      ? segment => (segment.length === 0 ? 0 : runs.measureRunWidth(segment, request))
      : (_segment, start, end) => spanned.width(text, start, end);

  // Split into paragraphs and segment each, so the widest segment is
  // known before any line is broken: it is the floor of the box, and
  // the width the lines wrap against.
  // A hard line's widths depend on its own text, the font, and the runs
  // over it, not on where it sits, so each one is remembered on its own:
  // a keystroke in a 5,000-line field re-segments and re-breaks the one
  // line it changed instead of all of them (19 ms a keystroke before, in
  // node with the cheapest measurer there is). A line with runs is
  // remembered with them counted from its own start, and measured by
  // them alone (`HardLineRuns`).
  const plain: HardLineRuns = { shift: 0, first: 0, last: 0, key: undefined, measure, spanned: undefined };
  const oneHardLine = spans !== undefined && !text.includes('\n');
  // Its box is kept with its one line, once that is found; see `keptLineBox`.
  const unkept =
    oneHardLine && memo !== undefined ? undefined : lineBox(request, runs, spanned, requestedLineHeight, fontSize > 0);
  let spanCursor = 0;
  const paragraphs: {
    start: number;
    text: string;
    segments: TextSegment[];
    whole: number;
    cached?: HardLine;
    own?: HardLineRuns;
  }[] = [];
  let maxContentWidth = 0;
  let minContentWidth = 0;
  let paragraphStart = 0;
  for (;;) {
    let paragraphEnd = text.indexOf('\n', paragraphStart);
    if (paragraphEnd < 0) {
      paragraphEnd = text.length;
    }
    const paragraph = text.slice(paragraphStart, paragraphEnd);
    if (memo !== undefined) {
      let own = plain;
      if (spans !== undefined) {
        if (oneHardLine) {
          own = { shift: 0, first: 0, last: spans.length, key: spansKey(spans), measure: undefined, spanned };
        } else {
          while (spanCursor < spans.length && spans[spanCursor].end <= paragraphStart) {
            spanCursor++;
          }
          let last = spanCursor;
          while (last < spans.length && spans[last].start < paragraphEnd) {
            last++;
          }
          own = {
            shift: paragraphStart,
            first: spanCursor,
            last,
            key: spanListKey(spans, spanCursor, last, paragraphStart),
            measure: undefined,
            spanned: undefined
          };
        }
      }
      const cached = hardLine(memo, style, paragraph, wrap, own, request, runs);
      paragraphs.push({
        start: paragraphStart,
        text: paragraph,
        segments: cached.segments,
        whole: cached.maxContentWidth,
        cached,
        own
      });
      maxContentWidth = Math.max(maxContentWidth, cached.maxContentWidth);
      minContentWidth = Math.max(minContentWidth, cached.minContentWidth);
    } else {
      const segments = segmentParagraph(paragraph, wrap);
      const whole = measure(paragraph, paragraphStart, paragraphEnd);
      paragraphs.push({ start: paragraphStart, text: paragraph, segments, whole });
      maxContentWidth = Math.max(maxContentWidth, whole);
      const points = hyphenPointsFor(paragraph, request);
      minContentWidth = Math.max(
        minContentWidth,
        widestUnit(paragraph, paragraphStart, segments, wrap, points, measure, spanned)
      );
    }
    if (paragraphEnd >= text.length) {
      break;
    }
    paragraphStart = paragraphEnd + 1;
  }
  const box = unkept ?? keptLineBox(paragraphs[0].cached!, request, runs, spanned!, requestedLineHeight);
  const lineHeight = box.height;
  const available = request.exactWidth === true ? maxWidth : Math.max(maxWidth, minContentWidth);
  const unwrapped = wrap === 'none' || !isFinite(available);

  const lines: TextLine[] = [];
  for (const paragraph of paragraphs) {
    // A hard line that fits whole is not broken. Its pieces' widths added
    // up are not its width: a font kerns across the joins ("grid-" and
    // "test.ts"), so the sum can be wider than the line measured whole,
    // which is what a box sized to its own text is given. Broken by the
    // sum, the line split at the hyphen and drew half a file name.
    const fits = paragraph.whole <= available + FIT_EPSILON;
    const width = fits ? Infinity : available;
    if (paragraph.cached !== undefined) {
      // Broken once per run of widths that break it alike, relative to
      // the line's own start, and moved to where the line sits in this
      // text. At the start of it the lines are handed out as they are:
      // a paragraph's lines are never written to.
      // A line with runs moves its runs too, and their `span` from the
      // line's first run to the request's.
      const cached = paragraph.cached;
      const own = paragraph.own!;
      const relative = unwrapped
        ? (cached.unwrapped ??= oneLine(cached, cached.text.length, own, request, runs))
        : fits
          ? (cached.fitting ??= fittingLine(cached, own, request, runs))
          : brokenLines(cached, available, splitsWide(wrap), own, request, runs);
      if (paragraph.start === 0 && own.first === 0) {
        for (const line of relative) {
          lines.push(line);
        }
        continue;
      }
      for (const line of relative) {
        lines.push(placed(line, paragraph.start, own.first));
      }
      continue;
    }
    const before = lines.length;
    if (unwrapped) {
      pushLine(text, paragraph.text, paragraph.start, 0, paragraph.text.length, measure, spanned, lines);
    } else {
      breakGreedy(
        text,
        paragraph.text,
        paragraph.start,
        paragraph.segments,
        advancesOf(paragraph.text, paragraph.start, paragraph.segments, measure, spanned),
        width,
        splitsWide(wrap),
        hyphenPointsFor(paragraph.text, request),
        measure,
        spanned,
        lines
      );
    }
    if (lines.length === before) {
      // A blank or all-space paragraph still occupies a line.
      lines.push({ start: paragraph.start, end: paragraph.start, text: '', width: 0 });
    }
  }

  const maxLines = request.maxLines;
  const clamped = maxLines !== undefined && maxLines >= 1 && lines.length > maxLines;
  if (clamped) {
    lines.length = maxLines;
  }
  if (request.overflow === 'ellipsis' && isFinite(maxWidth)) {
    // A line that does not fit — no wrapping, or a segment wider than
    // the box — is ellipsised in place, above a clamp as well as
    // without one: CSS's text-overflow ends every line box that
    // overflows, and paint draws no line wider than its box, so a long
    // word on the first of two clamped lines left that line blank.
    const last = clamped ? lines.length - 1 : lines.length;
    for (let i = 0; i < last; i++) {
      if (lines[i].width > maxWidth) {
        lines[i] = ellipsize(text, lines[i], maxWidth, measure, spanned);
      }
    }
    if (clamped) {
      lines[last] = ellipsize(text, lines[last], maxWidth, measure, spanned);
    }
  }

  return {
    lines,
    width: Math.max(minContentWidth, Math.min(maxContentWidth, maxWidth)),
    height: lines.length * lineHeight,
    lineHeight,
    ascent: box.ascent,
    descent: box.descent,
    firstBaseline: box.baseline,
    minContentWidth,
    maxContentWidth
  };
}

// ---------------------------------------------------------------------------
// Hard lines, remembered one by one
// ---------------------------------------------------------------------------

/**
 * One hard line (the text between two `\n`), as measured and broken.
 *
 * Every offset in it is from the line's own start, and every run's
 * `span` from the first run over the line (`HardLineRuns`).
 */
interface HardLine {
  /**
   * The line's text, a copy of its own rather than the slice of the
   * paragraph it was found in; see `ownCopy`.
   */
  readonly text: string;
  readonly segments: TextSegment[];
  readonly maxContentWidth: number;
  readonly minContentWidth: number;
  /** Its one line where nothing wraps, blanks at the end and all; undefined until asked for. */
  unwrapped: readonly TextLine[] | undefined;
  /** Its one line where it fits whole, and the blanks at its end hang; undefined until asked for. */
  fitting: readonly TextLine[] | undefined;
  /** Its pieces' widths (`advancesOf`), from the second way it is broken; see `brokenLines`. */
  advances: readonly number[] | undefined;
  /** How it was broken where it did not fit, the latest last, at most `BREAKINGS_PER_LINE`. */
  breakings: readonly Breaking[];
  /** The line box of a paragraph with runs that is this line alone, at the line height it was for; see `keptLineBox`. */
  box: { readonly lineHeight: number; readonly box: LineBox } | undefined;
}

/** A hard line's lines, with offsets relative to its start, and the widths that break it so; see `breaksAlike`. */
interface Breaking {
  readonly lines: readonly TextLine[];
  /** The width it was broken at. */
  readonly width: number;
  /** The widest line that was let grow, and the narrowest one that was refused. */
  readonly widestTaken: number;
  readonly narrowestRefused: number;
}

const NO_BREAKINGS: readonly Breaking[] = [];

/**
 * What one hard line of a paragraph is measured by, in this layout.
 *
 * Without runs, the paragraph's font. With them, the runs over the line
 * and no others, their offsets less the line's start: the widths a
 * paragraph's runs give a stretch of it come from the run each piece is
 * in, and every piece of a line is in the line, so the line with its
 * own runs is measured exactly as it is in the paragraph, piece by
 * piece. Those runs are what it is remembered under (`key`), and a
 * line that has to be measured gets them (`measuring`) only then.
 */
interface HardLineRuns {
  /** Where the line starts in the paragraph; its runs' offsets are less this. */
  readonly shift: number;
  /** The request's runs over the line are `spans[first]` to `spans[last - 1]`. */
  readonly first: number;
  readonly last: number;
  /** Those runs spelt out (`spanListKey`); undefined for a paragraph without runs. */
  readonly key: string | undefined;
  /** How the line measures a stretch of itself, by offsets from its start; undefined until asked for. */
  measure: Measure | undefined;
  spanned: SpannedRuns | undefined;
}

/** The measure of a hard line from `hardLine`: its runs, built when it is first measured. */
function measuring(own: HardLineRuns, text: string, request: TextMeasureRequest, runs: TextRunMeasurer): Measure {
  if (own.measure !== undefined) {
    return own.measure;
  }
  let spanned = own.spanned;
  if (spanned === undefined) {
    const spans = request.spans!;
    const shifted: TextRunSpan[] = [];
    for (let i = own.first; i < own.last; i++) {
      shifted.push({ ...spans[i], start: spans[i].start - own.shift, end: spans[i].end - own.shift });
    }
    spanned = spannedRunsOver(request, shifted, runs);
    own.spanned = spanned;
  }
  const measure: Measure = (_segment, start, end) => spanned.width(text, start, end);
  own.measure = measure;
  return measure;
}

/** A line of a hard line where it sits in the paragraph: offsets from the paragraph's start, `span` the request's. */
function placed(line: TextLine, shift: number, first: number): TextLine {
  if (line.runs === undefined) {
    return { start: line.start + shift, end: line.end + shift, text: line.text, width: line.width };
  }
  const runs: TextLineRun[] = [];
  for (const run of line.runs) {
    runs.push({
      span: run.span < 0 ? run.span : run.span + first,
      start: run.start + shift,
      end: run.end + shift,
      text: run.text,
      x: run.x,
      width: run.width
    });
  }
  return { start: line.start + shift, end: line.end + shift, text: line.text, width: line.width, runs };
}

/** Whether runs are in order and do not overlap, as a request's must; out of order, each is measured where it is. */
function inOrder(spans: readonly TextRunSpan[]): boolean {
  for (let i = 0; i < spans.length; i++) {
    if (!(spans[i].start <= spans[i].end) || (i + 1 < spans.length && !(spans[i].end <= spans[i + 1].start))) {
      return false;
    }
  }
  return true;
}

/**
 * How much a measurer's hard-line memo holds before the least recently
 * used line is forgotten: a number of lines, and their text counted in
 * UTF-16 code units, whichever runs out first; the same two bounds as
 * the paragraph cache (`PARAGRAPH_CACHE_ENTRIES`), for the same reason.
 *
 * A count alone let one long hard line, edited over and over, keep a
 * copy of every version of itself (twice: in its key and in `ownCopy`)
 * up to the count, 20,000 copies of a line however long. The text
 * budget is a million code units, so every line of a document that
 * long is still here for the next edit to find; a longer one is broken
 * again whole. A line held costs far more than its text, since its
 * breaking at each width is kept with it: 300 edits of one 100 KB line
 * held 32 MB at twice this budget and hold 15 MB at it.
 */
const HARD_LINE_ENTRIES = 20_000;
const HARD_LINE_TEXT = 1 << 20;
/** Breakings a hard line keeps: a resize goes through many, an edit asks for one. */
const BREAKINGS_PER_LINE = 4;

/**
 * Per measurer, because a measurer is what a width is a width under:
 * two runtimes with different fonts must not share answers. A WeakMap,
 * so a measurer that is dropped takes its lines with it.
 */
const hardLineMemos = new WeakMap<TextRunMeasurer, HardLineMemo>();

/** A least-recently-used map of hard lines, bounded by count and by text; see `HARD_LINE_ENTRIES`. */
class HardLineMemo {
  private readonly entries = new Map<string, HardLine>();
  private text = 0;

  get size(): number {
    return this.entries.size;
  }

  /** The code units of text remembered, for specs. */
  get textLength(): number {
    return this.text;
  }

  get(key: string): HardLine | undefined {
    const entry = this.entries.get(key);
    if (entry === undefined) {
      return undefined;
    }
    // Re-inserted so the map's order is recency, which eviction reads.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry;
  }

  set(key: string, line: HardLine): void {
    const previous = this.entries.get(key);
    if (previous !== undefined) {
      this.entries.delete(key);
      this.text -= previous.text.length;
    }
    // The newest line is kept even when it alone is over the budget: the
    // paragraph being laid out is about to break it.
    while (
      this.entries.size > 0 &&
      (this.entries.size >= HARD_LINE_ENTRIES || this.text + line.text.length > HARD_LINE_TEXT)
    ) {
      const [oldest, entry] = this.entries.entries().next().value!;
      this.entries.delete(oldest);
      this.text -= entry.text.length;
    }
    this.entries.set(key, line);
    this.text += line.text.length;
  }
}

/** Forgets a measurer's hard lines: what its widths mean has changed, as when a font face arrives. */
export function forgetHardLines(runs: TextRunMeasurer): void {
  hardLineMemos.delete(runs);
}

/** How many hard lines a measurer remembers and their text in code units; for specs. */
export function hardLineMemoSize(runs: TextRunMeasurer): { lines: number; text: number } {
  const memo = hardLineMemos.get(runs);
  return { lines: memo?.size ?? 0, text: memo?.textLength ?? 0 };
}

function hardLinesFor(runs: TextRunMeasurer): HardLineMemo {
  let memo = hardLineMemos.get(runs);
  if (memo === undefined) {
    memo = new HardLineMemo();
    hardLineMemos.set(runs, memo);
  }
  return memo;
}

/** The request's fields that change a run's width; text, width and line limits are not among them. */
function styleKey(request: TextMeasureRequest): string {
  return `${request.fontSize}\0${request.fontFamily ?? ''}\0${request.fontWeight ?? ''}\0${request.letterSpacing ?? ''}\0${request.wordSpacing ?? ''}\0${
    request.fontStyle ?? ''
  }\0${request.fontStretch ?? ''}\0${request.fontVariant ?? ''}\0${request.fontVariantNumeric ?? ''}\0${request.fontKerning ?? ''}\0${request.lang ?? ''}\0${request.hyphens ?? ''}\0${request.tabSize ?? ''}`;
}

function hardLine(
  memo: HardLineMemo,
  style: string,
  text: string,
  wrap: TextWrap,
  runsOver: HardLineRuns,
  request: TextMeasureRequest,
  runs: TextRunMeasurer
): HardLine {
  // The runs' part follows the wrap after a ':', which no wrap has, so a
  // line with runs is never found under a key without them.
  const key = runsOver.key === undefined ? `${style}\0${wrap}\0${text}` : `${style}\0${wrap}:${runsOver.key}\0${text}`;
  const cached = memo.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const own = ownCopy(text);
  const segments = segmentParagraph(own, wrap);
  const measure = measuring(runsOver, own, request, runs);
  const entry: HardLine = {
    text: own,
    segments,
    maxContentWidth: measure(own, 0, own.length),
    minContentWidth: widestUnit(own, 0, segments, wrap, hyphenPointsFor(own, request), measure, runsOver.spanned),
    unwrapped: undefined,
    fitting: undefined,
    advances: undefined,
    breakings: NO_BREAKINGS,
    box: undefined
  };
  memo.set(key, entry);
  return entry;
}

/**
 * `text` in a string of its own.
 *
 * A hard line arrives as a slice of the whole paragraph, and a slice
 * in V8 is a view that keeps the string it was cut from alive. The
 * memo outlives the paragraph — it is what a later edit finds the
 * unchanged lines in — so each line it remembered, and every line
 * broken from it, held on to the whole text it came from. Typing into
 * a 115 KB field kept every version of it: 100 MB over 4,096 edits.
 * Prefixing a character makes a new string that has to be flattened
 * before it can be sliced, and the slice is then of that copy. A short
 * line is copied by `slice` anyway, and an engine that copies every
 * slice loses nothing.
 */
function ownCopy(text: string): string {
  return text.length < 16 ? text : (' ' + text).slice(1);
}

/** Whether a wrap mode breaks a segment too wide for a line alone (CSS `overflow-wrap`). */
function splitsWide(wrap: TextWrap): boolean {
  return wrap === 'break-word' || wrap === 'anywhere';
}

/** The width of `[start, end)` of a paragraph with a hyphen after it, in the font it ends in. */
function hyphenatedWidth(
  paragraph: string,
  offset: number,
  start: number,
  end: number,
  measure: Measure,
  spanned: SpannedRuns | undefined
): number {
  const text = paragraph.slice(start, end);
  return spanned === undefined
    ? measure(text + HYPHEN, offset + start, offset + end)
    : measure(text, offset + start, offset + end) + spanned.widthOf(HYPHEN, offset + end - 1);
}

/**
 * The min-content width of a hard line: its widest segment, or the widest
 * piece of one that may be broken with hyphens, or under 'anywhere' its
 * widest grapheme cluster, as `overflow-wrap: anywhere` counts the breaks
 * it may make inside a word.
 */
function widestUnit(
  paragraph: string,
  offset: number,
  segments: readonly TextSegment[],
  wrap: TextWrap,
  points: HyphenPoints | undefined,
  measure: Measure,
  spanned: SpannedRuns | undefined
): number {
  let widest = 0;
  for (const segment of segments) {
    if (wrap !== 'anywhere') {
      let { start } = segment;
      let width = measure(paragraph.slice(start, segment.end), offset + start, offset + segment.end);
      if (points !== undefined && width > widest) {
        for (const point of points(segment)) {
          widest = Math.max(widest, hyphenatedWidth(paragraph, offset, start, point, measure, spanned));
          start = point;
          width = -1;
        }
        if (width < 0) {
          width = measure(paragraph.slice(start, segment.end), offset + start, offset + segment.end);
        }
      }
      widest = Math.max(widest, width);
      continue;
    }
    const clusters = clusterBoundaries(paragraph.slice(segment.start, segment.end));
    for (let i = 0; i < clusters.length - 1; i++) {
      const from = segment.start + clusters[i];
      const to = segment.start + clusters[i + 1];
      widest = Math.max(widest, measure(paragraph.slice(from, to), offset + from, offset + to));
    }
  }
  return widest;
}

/** A hard line drawn as one line, up to `end`. */
function oneLine(
  line: HardLine,
  end: number,
  own: HardLineRuns,
  request: TextMeasureRequest,
  runs: TextRunMeasurer
): TextLine[] {
  const measure = measuring(own, line.text, request, runs);
  const lines: TextLine[] = [];
  pushLine(line.text, line.text, 0, 0, end, measure, own.spanned, lines);
  return lines;
}

/** A hard line that fits whole: one line up to its last segment, or for all blanks the one a blank line takes. */
function fittingLine(
  line: HardLine,
  own: HardLineRuns,
  request: TextMeasureRequest,
  runs: TextRunMeasurer
): readonly TextLine[] {
  const segments = line.segments;
  return segments.length === 0
    ? [{ start: 0, end: 0, text: '', width: 0 }]
    : oneLine(line, segments[segments.length - 1].end, own, request, runs);
}

/**
 * The lines of a hard line that does not fit, broken on its own as if
 * it were the whole text, or remembered from a width that breaks it
 * alike.
 *
 * Its pieces' widths are kept with it. They depend on its text, font
 * and runs alone, as its own width does, and asking the measurer for each
 * at every step of a dragged window edge, under a key made of the font
 * and the piece, was a quarter of what the step spent on long text. They
 * are kept from the second way it is broken: text that is laid out at
 * one width, which is most of it, does not hold 16 bytes a word for a
 * resize that never comes.
 */
function brokenLines(
  line: HardLine,
  available: number,
  splitWide: boolean,
  own: HardLineRuns,
  request: TextMeasureRequest,
  runs: TextRunMeasurer
): readonly TextLine[] {
  for (const breaking of line.breakings) {
    if (breaksAlike(breaking, available)) {
      return breaking.lines;
    }
  }
  const { text, segments } = line;
  const measure = measuring(own, text, request, runs);
  const advances = line.advances ?? advancesOf(text, 0, segments, measure, own.spanned);
  if (line.breakings.length > 0) {
    line.advances = advances;
  }
  const lines: TextLine[] = [];
  const points = hyphenPointsFor(text, request);
  const taken = breakGreedy(
    text,
    text,
    0,
    segments,
    advances,
    available,
    splitWide,
    points,
    measure,
    own.spanned,
    lines
  );
  if (lines.length === 0) {
    // An all-space line wider than the box still occupies a line.
    lines.push({ start: 0, end: 0, text: '', width: 0 });
  }
  // A new array each time, no longer than it has to be: most hard lines only ever have the one.
  line.breakings = [
    ...line.breakings.slice(1 - BREAKINGS_PER_LINE),
    { lines, width: available, widestTaken: taken.widest, narrowestRefused: taken.refused }
  ];
  return lines;
}

/**
 * Whether a hard line broken before is broken the same at `width`.
 *
 * Breaking asks one thing of the width: whether a line that could grow
 * by a piece still fits. The answers are the same at any width that
 * the widest line let grow still fits and the narrowest one refused
 * still does not, and the same answers are the same lines. They are
 * asked again here exactly as `breakGreedy` asked them, so there is no
 * rounding between the two at either end.
 */
function breaksAlike(breaking: Breaking, width: number): boolean {
  return (
    breaking.width === width ||
    (breaking.widestTaken <= width + FIT_EPSILON && !(breaking.narrowestRefused <= width + FIT_EPSILON))
  );
}

/** Metrics for measurers that cannot ask the platform for them. */
export function proportionalFontMetrics(fontSize: number, ascentFactor = 0.8, descentFactor = 0.2): FontMetrics {
  return { ascent: fontSize * ascentFactor, descent: fontSize * descentFactor };
}

// ---------------------------------------------------------------------------
// The line box
// ---------------------------------------------------------------------------

interface LineBox {
  ascent: number;
  descent: number;
  baseline: number;
  height: number;
}

/**
 * Where the baseline sits in a line and how tall the line is.
 *
 * One font is the case CSS makes simple and the one this has always
 * answered: the baseline is the ascent plus the floored half-leading,
 * and the line is exactly the requested line height.
 *
 * Several fonts is the case CSS answers by stacking inline boxes. A
 * run inherits the paragraph's line height as a length, so its own box
 * is that tall whatever its font size, and it is placed with its
 * baseline `ascent + halfLeading` below its top. The line's baseline is
 * therefore the largest of those distances, and the line's height is
 * that plus the largest distance below. With one font the two rules
 * are the same arithmetic, which is why this is not two code paths;
 * with one font it is also not run at all past the first entry.
 *
 * What it does not do is size each line separately. Every line of a
 * paragraph gets the tallest line's box, because `height` is
 * `lines × lineHeight` here and both renderers step by that. A run
 * much larger than the paragraph therefore makes every line as tall as
 * the one it is on, which Chrome does not; the fixture that pins it
 * says so.
 */
function lineBox(
  request: TextMeasureRequest,
  runs: TextRunMeasurer,
  spanned: SpannedRuns | undefined,
  lineHeight: number,
  hasFont: boolean
): LineBox {
  const metrics = hasFont ? runs.fontMetrics(request) : { ascent: 0, descent: 0 };
  if (spanned === undefined) {
    return {
      ascent: metrics.ascent,
      descent: metrics.descent,
      baseline: metrics.ascent + halfLeading(lineHeight, metrics),
      height: lineHeight
    };
  }
  let ascent = metrics.ascent;
  let descent = metrics.descent;
  let above = metrics.ascent + halfLeading(lineHeight, metrics);
  let below = lineHeight - above;
  for (const span of spanned.spans) {
    if (span.hidden === true) {
      // A run that is not drawn has no glyphs to make room for.
      continue;
    }
    const runMetrics = runs.fontMetrics(spanned.requestAt(span.start));
    const top = halfLeading(lineHeight, runMetrics);
    ascent = Math.max(ascent, runMetrics.ascent);
    descent = Math.max(descent, runMetrics.descent);
    above = Math.max(above, runMetrics.ascent + top);
    below = Math.max(below, lineHeight - runMetrics.ascent - top);
  }
  return { ascent, descent, baseline: above, height: above + below };
}

/**
 * `lineBox` for a paragraph with runs that is one hard line, kept with
 * the line.
 *
 * The box asks every run's font for its metrics, and a resize asks for
 * the box at every step: a fifth of a step of 500 paragraphs with ten
 * runs each, once the lines were kept. It depends on the paragraph's
 * font and line height and on its runs, their fonts and where they are,
 * and not on the width; the line is remembered under all of them but
 * the line height, which is kept with the box. A paragraph of several
 * hard lines, rarer with runs, asks for its box every time.
 */
function keptLineBox(
  line: HardLine,
  request: TextMeasureRequest,
  runs: TextRunMeasurer,
  spanned: SpannedRuns,
  lineHeight: number
): LineBox {
  if (line.box !== undefined && line.box.lineHeight === lineHeight) {
    return line.box.box;
  }
  const box = lineBox(request, runs, spanned, lineHeight, true);
  line.box = { lineHeight, box };
  return box;
}

/**
 * `line-height: normal`: the font's ascent, descent and line gap, each
 * rounded as Chrome and WebKit round them (measured in WebKit: Adobe's
 * Poppins at 16px is 17 + 9 = 26; Google's 17 + 6 + a 2px gap = 25).
 * The baseline then sits under the ascent and half the gap, floored,
 * as `halfLeading` gives it.
 */
export function normalLineHeight(metrics: FontMetrics): number {
  return Math.round(metrics.ascent) + Math.round(metrics.descent) + Math.round(metrics.lineGap ?? 0);
}

/** The space above the ascent, floored as Chrome's line layout floors it. */
function halfLeading(lineHeight: number, metrics: FontMetrics): number {
  return Math.floor((lineHeight - (metrics.ascent + metrics.descent)) / 2);
}

// ---------------------------------------------------------------------------
// Breaking
// ---------------------------------------------------------------------------

/**
 * What breaking a hard line adds up: for each segment, the width of the
 * blanks before it (from the segment before, or from the start) and
 * then its own, in one flat array. Blanks with a tab among them are NaN:
 * how wide they are depends on where in its line they come.
 */
function advancesOf(
  paragraph: string,
  offset: number,
  segments: readonly TextSegment[],
  measure: Measure,
  spanned: SpannedRuns | undefined
): number[] {
  // One space is one measurement for a paragraph in one font, and one
  // per blank for a paragraph whose runs may space differently.
  const spaceWidth = spanned === undefined ? measure(' ', offset, offset) : 0;
  const blanks = (from: number, to: number): number => {
    let width = 0;
    for (let i = from; i < to; i++) {
      if (paragraph.charCodeAt(i) === TAB) {
        return NaN;
      }
      const blank = paragraph.charCodeAt(i) === IDEOGRAPHIC_SPACE ? '　' : ' ';
      if (spanned !== undefined) {
        width += spanned.hiddenAt(offset + i) ? 0 : spanned.widthOf(blank, offset + i);
      } else if (blank === ' ') {
        width += spaceWidth;
      } else {
        width += measure(blank, offset + i, offset + i);
      }
    }
    return width;
  };
  const advances = new Array<number>(segments.length * 2);
  let end = 0;
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    advances[2 * i] = blanks(end, segment.start);
    advances[2 * i + 1] = measure(
      paragraph.slice(segment.start, segment.end),
      offset + segment.start,
      offset + segment.end
    );
    end = segment.end;
  }
  return advances;
}

/** The widest line `breakGreedy` let grow by a segment, and the narrowest it refused; see `breaksAlike`. */
interface Taken {
  readonly widest: number;
  readonly refused: number;
}

/**
 * Greedy first-fit: append segments while they fit, otherwise start a
 * new line with the segment. The first segment on a line always goes
 * on it, so an oversized segment overflows rather than vanishing.
 *
 * Blanks between two segments on one line are counted at their own
 * widths: a tab as far as the next stop, an ideographic space as itself.
 * With `points`, a segment that does not fit gives the line as much of
 * itself as does, up to a hyphen point, and the rest starts the next; one
 * that starts a line and has no piece that fits it is broken at its first
 * point, unless `splitWide` can do better. Blanks before the first segment of the
 * paragraph are part of its first line; blanks before the first segment
 * of any later line hang off the line before, as pre-wrap hangs them.
 *
 * With `splitWide` (CSS `overflow-wrap: break-word` or `anywhere`), a
 * segment that starts a line and is wider than the line is broken
 * there: each line takes as many of its grapheme clusters as fit, at
 * least one, and the rest is the start of the next line, where the
 * segments after it may join it as usual. Chrome breaks so (the
 * `overflow-wrap/` text fixtures: "<1 mg/ml / 25 mg/ml" in a box 42 px
 * wide is "<1", "mg/", "ml /", "25", "mg/", "ml").
 */
function breakGreedy(
  source: string,
  paragraph: string,
  offset: number,
  segments: readonly TextSegment[],
  advances: readonly number[],
  available: number,
  splitWide: boolean,
  points: HyphenPoints | undefined,
  measure: Measure,
  spanned: SpannedRuns | undefined,
  out: TextLine[]
): Taken {
  let lineStart = -1;
  let lineEnd = -1;
  let lineWidth = 0;
  let widest = 0;
  let refused = Infinity;

  /** The last of `ends` a line can reach from `from` and end in a hyphen, `lead` wide before it; -1 where it reaches none. */
  const reach = (ends: readonly number[], from: number, lead: number): number => {
    let reached = -1;
    for (const end of ends) {
      if (end <= from) {
        continue;
      }
      const candidate = lead + hyphenatedWidth(paragraph, offset, from, end, measure, spanned);
      if (candidate > available + FIT_EPSILON) {
        refused = Math.min(refused, candidate);
        break;
      }
      widest = Math.max(widest, candidate);
      reached = end;
    }
    return reached;
  };

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    let segmentWidth = advances[2 * i + 1];
    let blanks = advances[2 * i];
    if (Number.isNaN(blanks)) {
      blanks = spanned!.width(source, offset + Math.max(0, lineEnd), offset + segment.start, lineWidth);
    }
    /** Where what is left of the segment starts, once some of it is on a line. */
    let rest = segment.start;
    let ends: readonly number[] = [];
    if (lineStart < 0) {
      lineStart = 0;
      lineEnd = segment.end;
      lineWidth = blanks + segmentWidth;
    } else {
      const candidate = lineWidth + blanks + segmentWidth;
      if (candidate <= available + FIT_EPSILON) {
        widest = Math.max(widest, candidate);
        lineEnd = segment.end;
        lineWidth = candidate;
        continue;
      }
      refused = Math.min(refused, candidate);
      if (points !== undefined) {
        ends = points(segment);
        const end = reach(ends, rest, lineWidth + blanks);
        if (end >= 0) {
          pushLine(source, paragraph, offset, lineStart, end, measure, spanned, out, HYPHEN);
          rest = end;
          segmentWidth = measure(paragraph.slice(rest, segment.end), offset + rest, offset + segment.end);
        }
      }
      if (rest === segment.start) {
        pushLine(source, paragraph, offset, lineStart, lineEnd, measure, spanned, out);
      }
      lineStart = rest;
      lineEnd = segment.end;
      lineWidth = segmentWidth;
    }
    // What starts a line and is too wide for it, broken with hyphens for as long as it is.
    while (points !== undefined && lineWidth > available + FIT_EPSILON) {
      refused = Math.min(refused, lineWidth);
      if (ends.length === 0) {
        ends = points(segment);
      }
      let end = reach(ends, rest, lineWidth - segmentWidth);
      if (end < 0 && !splitWide) {
        end = ends.find(point => point > rest) ?? -1;
      }
      if (end < 0) {
        break;
      }
      pushLine(source, paragraph, offset, lineStart, end, measure, spanned, out, HYPHEN);
      lineStart = rest = end;
      lineWidth = segmentWidth = measure(paragraph.slice(rest, segment.end), offset + rest, offset + segment.end);
    }
    if (!splitWide) {
      if (points !== undefined && lineWidth <= available + FIT_EPSILON) {
        widest = Math.max(widest, lineWidth);
      }
      continue;
    }
    if (lineWidth <= available + FIT_EPSILON) {
      widest = Math.max(widest, lineWidth);
      continue;
    }
    // The segment starts this line and does not fit it: break it
    // between its clusters. How many fit is asked of other sums than
    // the ones kept track of here, so these lines are for this width.
    widest = Infinity;
    const lead = lineWidth - segmentWidth;
    const clusters = clusterBoundaries(paragraph.slice(rest, segment.end)).map(at => rest + at);
    let from = 0;
    let room = available - lead;
    while (from < clusters.length - 1) {
      let to = from + 1;
      let width = measure(
        paragraph.slice(clusters[from], clusters[to]),
        offset + clusters[from],
        offset + clusters[to]
      );
      while (to < clusters.length - 1) {
        const wider = measure(
          paragraph.slice(clusters[from], clusters[to + 1]),
          offset + clusters[from],
          offset + clusters[to + 1]
        );
        if (wider > room + FIT_EPSILON) {
          break;
        }
        to++;
        width = wider;
      }
      if (to === clusters.length - 1) {
        // The rest of the segment: the line goes on with it. Only the first piece has the blanks before it.
        lineWidth = (from === 0 ? lead : 0) + width;
        break;
      }
      pushLine(source, paragraph, offset, lineStart, clusters[to], measure, spanned, out);
      lineStart = clusters[to];
      from = to;
      room = available;
    }
  }

  if (lineStart >= 0) {
    pushLine(source, paragraph, offset, lineStart, lineEnd, measure, spanned, out);
  }
  return { widest, refused };
}

function pushLine(
  source: string,
  paragraph: string,
  offset: number,
  start: number,
  end: number,
  measure: Measure,
  spanned: SpannedRuns | undefined,
  out: TextLine[],
  hyphen = ''
): void {
  const text = paragraph.slice(start, end) + hyphen;
  const from = offset + start;
  const to = offset + end;
  if (spanned === undefined) {
    out.push({ start: from, end: to, text, width: measure(text, from, to) });
    return;
  }
  // Cutting the line measures each piece, and their widths sum to the
  // line's, so the line is not measured a second time as a whole.
  let runs: readonly TextLineRun[] = spanned.cut(source, from, to, 0);
  let width = 0;
  for (const run of runs) {
    width += run.width;
  }
  if (hyphen !== '') {
    width += spanned.widthOf(hyphen, to - 1);
    runs = runsWithTail(source, spanned, from, to, hyphen, width);
  }
  out.push({ start: from, end: to, text, width, runs });
}

/**
 * Shortens a line until it and an ellipsis fit the available width.
 * Trailing spaces are dropped before the ellipsis is appended.
 *
 * The line's first character stays however narrow the box is, as in a
 * browser: "S…" there, cut at the box's edge, and never "…" alone. So a
 * line may come out wider than `maxWidth`, and paint cuts it
 * (`ellipsisClip`).
 *
 * The ellipsis belongs to the run the text it follows ends in, so a
 * clamped line of bold text ends in a bold ellipsis.
 */
function ellipsize(
  source: string,
  line: TextLine,
  maxWidth: number,
  measure: Measure,
  spanned: SpannedRuns | undefined
): TextLine {
  if (!isFinite(maxWidth)) {
    return line;
  }
  // Without the hyphen it may end in: the ellipsis takes its place.
  const own = line.text.slice(0, line.end - line.start);
  let text = own;
  let first = -1;
  for (;;) {
    const trimmed = text.replace(/\s+$/, '');
    const candidate = trimmed + ELLIPSIS;
    const end = line.start + trimmed.length;
    const width =
      spanned === undefined
        ? measure(candidate, line.start, end)
        : measure(trimmed, line.start, end) + spanned.widthOf(ELLIPSIS, Math.max(line.start, end - 1));
    if (width > maxWidth && first < 0) {
      first = nextGraphemeEnd(own, 0);
    }
    if (width <= maxWidth || trimmed.length <= first) {
      return {
        start: line.start,
        end,
        text: candidate,
        width,
        runs: spanned === undefined ? undefined : runsWithTail(source, spanned, line.start, end, ELLIPSIS, width)
      };
    }
    text = trimmed.slice(0, previousCharacterStart(trimmed, trimmed.length));
  }
}

/** A line's runs, with the ellipsis or the hyphen it ends in on the end of the last. */
function runsWithTail(
  source: string,
  spanned: SpannedRuns,
  start: number,
  end: number,
  tail: string,
  width: number
): readonly TextLineRun[] {
  const runs = spanned.cut(source, start, end, 0);
  if (runs.length === 0) {
    return [{ span: -1, start, end, text: tail, x: 0, width }];
  }
  const last = runs[runs.length - 1];
  runs[runs.length - 1] = {
    span: last.span,
    start: last.start,
    end: last.end,
    text: last.text + tail,
    x: last.x,
    width: width - last.x
  };
  return runs;
}

function previousCharacterStart(text: string, index: number): number {
  const code = text.charCodeAt(index - 1);
  if (code >= 0xdc00 && code <= 0xdfff && index - 2 >= 0) {
    return index - 2;
  }
  return index - 1;
}
