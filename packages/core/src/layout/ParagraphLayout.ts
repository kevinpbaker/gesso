import type {
  FontMetrics,
  ParagraphLayout,
  SpannedRuns,
  TextLine,
  TextLineRun,
  TextMeasureRequest,
  TextRunMeasurer,
  TextWrap
} from './TextMeasurer';
import { spannedRunsFor } from './TextMeasurer';
import { clusterBoundaries, IDEOGRAPHIC_SPACE, segmentParagraph } from './LineBreaks';
import type { TextSegment } from './LineBreaks';
import { nextGraphemeEnd } from '../editing/TextBoundaries';

export { DEFAULT_LINE_HEIGHT_FACTOR } from '../properties/UiTextFont';
import { DEFAULT_LINE_HEIGHT_FACTOR, LINE_HEIGHT_NORMAL } from '../properties/UiTextFont';
export const ELLIPSIS = '…';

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
  const box = lineBox(request, runs, spanned, requestedLineHeight, fontSize > 0);
  const lineHeight = box.height;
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
  // Without runs a hard line's widths depend on its own text and the
  // font alone, not on where it sits, so each one is remembered on its
  // own: a keystroke in a 5,000-line field re-segments and re-breaks the
  // one line it changed instead of all of them (19 ms a keystroke before,
  // in node with the cheapest measurer there is). With runs, widths are
  // asked for by offsets into the whole text, so those take the path
  // they always took.
  const memo = spanned === undefined ? hardLinesFor(runs) : undefined;
  const style = memo === undefined ? '' : styleKey(request);
  const paragraphs: { start: number; text: string; segments: TextSegment[]; whole: number; cached?: HardLine }[] = [];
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
      const cached = hardLine(memo, style, paragraph, wrap, measure);
      paragraphs.push({
        start: paragraphStart,
        text: paragraph,
        segments: cached.segments,
        whole: cached.maxContentWidth,
        cached
      });
      maxContentWidth = Math.max(maxContentWidth, cached.maxContentWidth);
      minContentWidth = Math.max(minContentWidth, cached.minContentWidth);
    } else {
      const segments = segmentParagraph(paragraph, wrap);
      const whole = measure(paragraph, paragraphStart, paragraphEnd);
      paragraphs.push({ start: paragraphStart, text: paragraph, segments, whole });
      maxContentWidth = Math.max(maxContentWidth, whole);
      minContentWidth = Math.max(minContentWidth, widestUnit(paragraph, paragraphStart, segments, wrap, measure));
    }
    if (paragraphEnd >= text.length) {
      break;
    }
    paragraphStart = paragraphEnd + 1;
  }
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
      // Broken once per width, relative to the line's own start, and
      // moved to where the line sits in this text.
      const key = unwrapped ? -1 : available;
      let relative = paragraph.cached.lines.get(key);
      if (relative === undefined) {
        relative = breakHardLine(
          paragraph.cached.text,
          paragraph.segments,
          width,
          unwrapped,
          splitsWide(wrap),
          measure
        );
        if (paragraph.cached.lines.size >= WIDTHS_PER_LINE) {
          paragraph.cached.lines.clear();
        }
        paragraph.cached.lines.set(key, relative);
      }
      for (const line of relative) {
        lines.push({
          start: line.start + paragraph.start,
          end: line.end + paragraph.start,
          text: line.text,
          width: line.width
        });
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
        width,
        splitsWide(wrap),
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

/** One hard line (the text between two `\n`) of a paragraph without runs, as measured and broken. */
interface HardLine {
  /**
   * The line's text, a copy of its own rather than the slice of the
   * paragraph it was found in; see `ownCopy`.
   */
  readonly text: string;
  readonly segments: TextSegment[];
  readonly maxContentWidth: number;
  readonly minContentWidth: number;
  /** Lines with offsets relative to the hard line's start, by the width they were broken at (-1 when unwrapped). */
  readonly lines: Map<number, readonly TextLine[]>;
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
/** Widths a hard line keeps its breaking for: a resize sweeps through many, an edit asks for one. */
const WIDTHS_PER_LINE = 4;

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
  }\0${request.fontStretch ?? ''}\0${request.fontVariant ?? ''}\0${request.fontVariantNumeric ?? ''}\0${request.fontKerning ?? ''}\0${request.lang ?? ''}`;
}

function hardLine(memo: HardLineMemo, style: string, text: string, wrap: TextWrap, measure: Measure): HardLine {
  const key = `${style}\0${wrap}\0${text}`;
  const cached = memo.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const own = ownCopy(text);
  const segments = segmentParagraph(own, wrap);
  const entry: HardLine = {
    text: own,
    segments,
    maxContentWidth: measure(own, 0, own.length),
    minContentWidth: widestUnit(own, 0, segments, wrap, measure),
    lines: new Map()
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

/**
 * The min-content width of a hard line: its widest segment, or under
 * 'anywhere' its widest grapheme cluster, as `overflow-wrap: anywhere`
 * counts the breaks it may make inside a word.
 */
function widestUnit(
  paragraph: string,
  offset: number,
  segments: readonly TextSegment[],
  wrap: TextWrap,
  measure: Measure
): number {
  let widest = 0;
  for (const segment of segments) {
    if (wrap !== 'anywhere') {
      widest = Math.max(
        widest,
        measure(paragraph.slice(segment.start, segment.end), offset + segment.start, offset + segment.end)
      );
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

/** Breaks one hard line on its own, as if it were the whole text. */
function breakHardLine(
  text: string,
  segments: readonly TextSegment[],
  available: number,
  unwrapped: boolean,
  splitWide: boolean,
  measure: Measure
): TextLine[] {
  const lines: TextLine[] = [];
  if (unwrapped) {
    pushLine(text, text, 0, 0, text.length, measure, undefined, lines);
  } else {
    breakGreedy(text, text, 0, segments, available, splitWide, measure, undefined, lines);
  }
  if (lines.length === 0) {
    // A blank or all-space paragraph still occupies a line.
    lines.push({ start: 0, end: 0, text: '', width: 0 });
  }
  return lines;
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
 * Greedy first-fit: append segments while they fit, otherwise start a
 * new line with the segment. The first segment on a line always goes
 * on it, so an oversized segment overflows rather than vanishing.
 *
 * Blanks between two segments on one line are counted at their own
 * widths: a space or a tab as one space (a tab stop is a position the
 * renderer does not know; the fixture that pins it says so), an
 * ideographic space as itself. Blanks before the first segment of the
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
  available: number,
  splitWide: boolean,
  measure: Measure,
  spanned: SpannedRuns | undefined,
  out: TextLine[]
): void {
  // One space is one measurement for a paragraph in one font, and one
  // per blank for a paragraph whose runs may space differently.
  const spaceWidth = spanned === undefined ? measure(' ', offset, offset) : 0;
  const blanks = (from: number, to: number): number => {
    let width = 0;
    for (let i = from; i < to; i++) {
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
  let lineStart = -1;
  let lineEnd = -1;
  let lineWidth = 0;
  let firstLine = true;

  for (const segment of segments) {
    const segmentWidth = measure(
      paragraph.slice(segment.start, segment.end),
      offset + segment.start,
      offset + segment.end
    );
    if (lineStart < 0) {
      lineStart = firstLine ? 0 : segment.start;
      lineEnd = segment.end;
      lineWidth = blanks(lineStart, segment.start) + segmentWidth;
    } else {
      const candidate = lineWidth + blanks(lineEnd, segment.start) + segmentWidth;
      if (candidate <= available + FIT_EPSILON) {
        lineEnd = segment.end;
        lineWidth = candidate;
        continue;
      }
      pushLine(source, paragraph, offset, lineStart, lineEnd, measure, spanned, out);
      firstLine = false;
      lineStart = segment.start;
      lineEnd = segment.end;
      lineWidth = segmentWidth;
    }
    if (!splitWide || lineWidth <= available + FIT_EPSILON) {
      continue;
    }
    // The segment starts this line and does not fit it: break it between its clusters.
    const lead = lineWidth - segmentWidth;
    const clusters = clusterBoundaries(paragraph.slice(segment.start, segment.end)).map(at => segment.start + at);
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
      firstLine = false;
      lineStart = clusters[to];
      from = to;
      room = available;
    }
  }

  if (lineStart >= 0) {
    pushLine(source, paragraph, offset, lineStart, lineEnd, measure, spanned, out);
  }
}

function pushLine(
  source: string,
  paragraph: string,
  offset: number,
  start: number,
  end: number,
  measure: Measure,
  spanned: SpannedRuns | undefined,
  out: TextLine[]
): void {
  const text = paragraph.slice(start, end);
  const from = offset + start;
  const to = offset + end;
  if (spanned === undefined) {
    out.push({ start: from, end: to, text, width: measure(text, from, to) });
    return;
  }
  // Cutting the line measures each piece, and their widths sum to the
  // line's, so the line is not measured a second time as a whole.
  const runs = spanned.cut(source, from, to, 0);
  let width = 0;
  for (const run of runs) {
    width += run.width;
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
  let text = line.text;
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
      first = nextGraphemeEnd(line.text, 0);
    }
    if (width <= maxWidth || trimmed.length <= first) {
      return {
        start: line.start,
        end,
        text: candidate,
        width,
        runs: spanned === undefined ? undefined : ellipsisRuns(source, spanned, line.start, end, width)
      };
    }
    text = trimmed.slice(0, previousCharacterStart(trimmed, trimmed.length));
  }
}

/** The clamped line's runs, with the ellipsis on the end of the last. */
function ellipsisRuns(
  source: string,
  spanned: SpannedRuns,
  start: number,
  end: number,
  width: number
): readonly TextLineRun[] {
  const runs = spanned.cut(source, start, end, 0);
  if (runs.length === 0) {
    return [{ span: -1, start, end, text: ELLIPSIS, x: 0, width }];
  }
  const last = runs[runs.length - 1];
  runs[runs.length - 1] = {
    span: last.span,
    start: last.start,
    end: last.end,
    text: last.text + ELLIPSIS,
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
