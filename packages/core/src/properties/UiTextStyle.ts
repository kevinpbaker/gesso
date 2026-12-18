import type { UiColor } from './UiColor';
import { textScaleOf } from '../environment/UiTextScale';
import { rgb8 } from './UiColor';
import type { UiColorValue, UiFontWeight, UiTextAlign, UiTextDirection } from './UiPropertyValues';
import type { UiNode } from '../graph/UiNode';
import { textShadowValuesEqual, type UiTextShadow } from './UiBoxShadow';

const NO_TEXT_SHADOWS: readonly UiTextShadow[] = [];

/**
 * A coherent typography value.
 *
 * TextStyle is the unit of inheritance: a parent can provide a
 * TextStyle and descendants can override individual fields while
 * keeping the rest.
 *
 * The four fields below `textDirection` are optional because the
 * environment's typography roles were written before they existed and
 * a role that says nothing about them means "normal", which is what
 * their property defaults already say.
 */
export interface UiTextStyle {
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly fontWeight: UiFontWeight;
  readonly lineHeight: number;
  readonly letterSpacing: number;
  readonly color: UiColor;
  readonly textAlign: UiTextAlign;
  readonly textDirection: UiTextDirection;
  readonly fontStyle?: UiFontStyle;
  readonly fontStretch?: UiFontStretch;
  readonly fontVariant?: UiFontVariant;
  readonly fontVariantNumeric?: UiFontVariantNumeric;
  readonly fontKerning?: UiFontKerning;
  readonly textDecoration?: UiTextDecoration;
  /** How the decoration lines are drawn; solid when absent. */
  readonly textDecorationStyle?: UiTextDecorationStyle;
  /** The decoration lines' colour, a theme token or a colour; the text's when absent. */
  readonly textDecorationColor?: UiColorValue;
  /** The text's shadows, as CSS's `text-shadow`; none when absent. Paint only. */
  readonly textShadows?: readonly UiTextShadow[];
  /**
   * The language the text is in, as a BCP 47 tag (`ja`, `zh-Hans`,
   * `sr-Latn`). Absent means the page's own. It picks the glyph forms
   * a font has per language, which matters most for Han characters:
   * Japanese and Chinese share the code points, not the shapes.
   */
  readonly lang?: string;
}

/** Upright or sloped. `oblique` is a synthesised slant where no italic face exists. */
export type UiFontStyle = 'normal' | 'italic' | 'oblique';

/**
 * The width axis, as CSS names it.
 *
 * A variable font's `wdth` is reached through these keywords and
 * nowhere else: the Canvas2D context takes `fontStretch` as a
 * property, and a font string cannot carry an axis tuple.
 */
export type UiFontStretch =
  | 'ultra-condensed'
  | 'extra-condensed'
  | 'condensed'
  | 'semi-condensed'
  | 'normal'
  | 'semi-expanded'
  | 'expanded'
  | 'extra-expanded'
  | 'ultra-expanded';

/**
 * The one font-variant value the CSS font shorthand carries, and so
 * the one a canvas font string carries. `font-feature-settings` is not
 * part of the shorthand and the context has no property for it, which
 * is why `tnum` and `liga` are not here.
 */
export type UiFontVariant = 'normal' | 'small-caps';

/**
 * How digits are set, as CSS `font-variant-numeric` names it, less the
 * values no one has asked for yet. `tabular-nums` turns on the font's
 * own `tnum` feature, so every digit takes the same advance and a
 * number that changes (a count, a clock, a price) keeps its width.
 *
 * A canvas font string cannot ask for a feature, so a family declared
 * with `useFonts` gets a second copy of its faces with `tnum` on, made
 * the first time text asks for it (see `fontStackFor`). A family that
 * was not declared, `system-ui` among them, is drawn as `normal`, and
 * so is a font with no `tnum` feature, as it is in CSS.
 */
export type UiFontVariantNumeric = 'normal' | 'tabular-nums';

/** Whether the shaper applies the font's kerning pairs. */
export type UiFontKerning = 'auto' | 'normal' | 'none';

/** Lines drawn with the text. Both may be asked for at once. */
export type UiTextDecoration = 'none' | 'underline' | 'line-through' | 'underline line-through';

/**
 * How a decoration line is drawn, as CSS `text-decoration-style` names
 * it, less `double`. `wavy` is the spelling mark; `dotted` and `dashed`
 * suit a grammar or a review mark.
 */
export type UiTextDecorationStyle = 'solid' | 'wavy' | 'dotted' | 'dashed';

/**
 * The fields of a style that change how wide its text measures.
 *
 * The split matters: only these reach the measure request, so a run
 * that changes colour, background or underline is repainted from the
 * paragraph the cache already holds, and only a run that changes font
 * makes the paragraph new. See `TextMeasurer.ts`.
 */
export interface UiTextMetrics {
  readonly fontFamily?: string;
  readonly fontSize?: number;
  readonly fontWeight?: UiFontWeight;
  readonly fontStyle?: UiFontStyle;
  readonly fontStretch?: UiFontStretch;
  readonly fontVariant?: UiFontVariant;
  readonly fontVariantNumeric?: UiFontVariantNumeric;
  readonly fontKerning?: UiFontKerning;
  readonly letterSpacing?: number;
  /**
   * Kept in the text but not drawn: the run takes no room, paints
   * nothing, and a caret steps over it as one unit.
   *
   * It is a metric field because it changes a width, to nothing. Its
   * characters stay where they were, so every offset still means what
   * it meant, a copy of the text still copies them, and the semantics
   * mirror still reads them. It is how an editor that styles markup
   * as it is typed (`**bold**` drawn as a bold word) puts the markers
   * out of sight without taking them out of the string.
   */
  readonly hidden?: boolean;
}

/**
 * A run that is activated rather than only read.
 *
 * `onClick` runs on a press that neither moved nor selected, and on
 * Enter or Space while the run is focused. `label` names the run in
 * the semantics mirror when the text itself would not ("here" is a
 * link a screen reader cannot use); `href` is carried for the
 * application's own use and the runtime never navigates to it.
 */
export interface UiTextLink {
  readonly onClick?: () => void;
  readonly label?: string;
  readonly href?: string;
}

/**
 * One run of a paragraph, with the style fields it overrides.
 *
 * A `Text` node takes either a `text` string or a `spans` array, and
 * the array is the whole of the paragraph: its texts concatenated in
 * order are the text, so every offset the rest of the runtime
 * works in — a line's `start`, a selection range, a find match, a
 * caret — means the same thing whether the paragraph has runs or not.
 * That is the property the whole feature rests on, and it is why runs
 * are a shape of one paragraph rather than a tree of nodes.
 *
 * Anything a span does not set it inherits from the node, and the
 * node from its environment, exactly as a node inherits today.
 */
export interface UiTextSpan extends UiTextMetrics {
  readonly text: string;
  readonly color?: UiColorValue;
  readonly backgroundColor?: UiColorValue;
  /** Rounds the background's corners, in pixels. Paint only. */
  readonly backgroundRadius?: number;
  /**
   * Grows the background past the run, in pixels: one number for every
   * side, or `x` and `y` apart; negative shrinks it. Paint only, so it
   * moves no glyph and no caret position: horizontal padding overlaps
   * the text either side unless that text leaves room for it.
   */
  readonly backgroundPadding?: UiTextBackgroundPadding;
  readonly textDecoration?: UiTextDecoration;
  /** How this run's decoration is drawn; the node's `textDecorationStyle` when absent. Paint only. */
  readonly textDecorationStyle?: UiTextDecorationStyle;
  /** This run's decoration colour; the node's `textDecorationColor`, then the run's text colour, when absent. Paint only. */
  readonly textDecorationColor?: UiColorValue;
  readonly link?: UiTextLink;
  /**
   * In a field, the run is one unit to the caret: drawn, but never
   * typed into. Arrows cross it whole, Backspace and Delete remove it
   * whole, a press lands at its nearer end, and a selection that starts
   * or ends inside it takes all of it. Runs that touch are separate
   * units. It is how a translation tool's tag chip, a mention or a
   * reference is kept from being broken. On a `Text` it does nothing.
   */
  readonly atomic?: boolean;
}

/** How far a run's background reaches past its text: every side, or across and down apart. */
export type UiTextBackgroundPadding = number | { readonly x?: number; readonly y?: number };

/** A span placed in the flattened text: the same fields, plus where it is. */
export interface UiResolvedTextSpan extends UiTextMetrics {
  readonly start: number;
  readonly end: number;
  readonly color?: UiColorValue;
  readonly backgroundColor?: UiColorValue;
  readonly backgroundRadius?: number;
  readonly backgroundPadding?: UiTextBackgroundPadding;
  readonly textDecoration?: UiTextDecoration;
  readonly textDecorationStyle?: UiTextDecorationStyle;
  readonly textDecorationColor?: UiColorValue;
  readonly link?: UiTextLink;
  readonly atomic?: boolean;
}

/** A paragraph's text and the runs inside it. */
export interface UiSpannedText {
  readonly text: string;
  readonly spans: readonly UiResolvedTextSpan[];
}

/**
 * What text is set in when nothing says otherwise.
 *
 * `system-ui` is the platform's own interface face (San Francisco,
 * Segoe UI, Roboto), which is what an application on that platform is
 * expected to look like; `sans-serif` is there for an engine that does
 * not know the generic. The line is 20 on 14, about 1.43, because the
 * 1.2 that a browser's `normal` comes to sets lines too tight to read
 * in a paragraph. The ink is the stock palette's `text`, not black.
 */
export const defaultTextStyle: UiTextStyle = {
  fontFamily: 'system-ui, sans-serif',
  fontSize: 14,
  fontWeight: 'normal',
  lineHeight: 20,
  letterSpacing: 0,
  color: rgb8(17, 24, 39),
  textAlign: 'start',
  textDirection: 'ltr'
} as const;

const EMPTY_SPANS: readonly UiResolvedTextSpan[] = [];

/**
 * Flattened spans, remembered by the identity of the array they came
 * from.
 *
 * The flattening is a concatenation and an offset per run, which is
 * cheap; doing it on every layout, paint, hit test and semantics pass
 * of every paragraph on screen is not. An application that rebuilds
 * its span array every frame gets the work every frame and is no
 * worse off than it would be without the memo, and one that holds the
 * array still — which is what a bound cell does — pays once.
 */
const flattened = new WeakMap<readonly UiTextSpan[], UiSpannedText>();

/** The text of a span array, with each run's offsets into it. */
export function flattenTextSpans(spans: readonly UiTextSpan[]): UiSpannedText {
  const cached = flattened.get(spans);
  if (cached !== undefined) {
    return cached;
  }
  let text = '';
  const resolved: UiResolvedTextSpan[] = [];
  for (const span of spans) {
    const start = text.length;
    text += span.text;
    if (text.length === start) {
      // An empty run has no offsets to cover and nothing to draw.
      continue;
    }
    resolved.push({
      start,
      end: text.length,
      fontFamily: span.fontFamily,
      fontSize: span.fontSize,
      fontWeight: span.fontWeight,
      fontStyle: span.fontStyle,
      fontStretch: span.fontStretch,
      fontVariant: span.fontVariant,
      fontVariantNumeric: span.fontVariantNumeric,
      fontKerning: span.fontKerning,
      letterSpacing: span.letterSpacing,
      hidden: span.hidden,
      color: span.color,
      backgroundColor: span.backgroundColor,
      backgroundRadius: span.backgroundRadius,
      backgroundPadding: span.backgroundPadding,
      textDecoration: span.textDecoration,
      textDecorationStyle: span.textDecorationStyle,
      textDecorationColor: span.textDecorationColor,
      link: span.link,
      atomic: span.atomic
    });
  }
  const result: UiSpannedText = { text, spans: resolved };
  flattened.set(spans, result);
  return result;
}

/**
 * A node's paragraph as text and runs, or undefined when it has no
 * runs.
 *
 * `spans` wins over `text` when both are set, because a node that was
 * given runs meant them; the `text` prop is then ignored rather than
 * appended, so there is exactly one source of offsets.
 */
export function spannedTextOf(node: UiNode): UiSpannedText | undefined {
  const spans = node.properties.get('spans') as readonly UiTextSpan[] | undefined;
  if (spans === undefined || spans.length === 0) {
    return undefined;
  }
  const flat = flattenTextSpans(spans);
  return flat.text.length === 0 ? undefined : flat;
}

/**
 * The text a node draws: its runs' text if it has runs, its `text`
 * property otherwise.
 *
 * Every reader of a node's paragraph goes through this — layout,
 * paint, selection, find and the semantics mirror — so a spanned
 * paragraph is selectable, findable and readable without any of them
 * knowing what a span is.
 */
export function textContentOf(node: UiNode): string {
  const spanned = spannedTextOf(node);
  if (spanned !== undefined) {
    return spanned.text;
  }
  const text = node.properties.get('text');
  return typeof text === 'string' ? text : '';
}

/** The runs of a node's paragraph; empty when it has none. */
export function resolvedSpansOf(node: UiNode): readonly UiResolvedTextSpan[] {
  const spans = spannedTextOf(node)?.spans;
  return spans === undefined ? EMPTY_SPANS : scaledSpans(spans, textScaleOf(node));
}

const scaledRuns = new WeakMap<
  readonly UiResolvedTextSpan[],
  { scale: number; spans: readonly UiResolvedTextSpan[] }
>();

/**
 * A paragraph's runs at its text scale: a run's own font size and
 * letter spacing are written sizes, like a node's, and are drawn as
 * many times larger (see `UiEnvironmentKeys.textScale`). Remembered per
 * runs and scale, so a frame allocates nothing; the same runs at 1 are
 * returned as they are.
 */
function scaledSpans(spans: readonly UiResolvedTextSpan[], scale: number): readonly UiResolvedTextSpan[] {
  if (scale === 1 || !spans.some(span => span.fontSize !== undefined || span.letterSpacing !== undefined)) {
    return spans;
  }
  const kept = scaledRuns.get(spans);
  if (kept !== undefined && kept.scale === scale) {
    return kept.spans;
  }
  const scaled = spans.map(span =>
    span.fontSize === undefined && span.letterSpacing === undefined
      ? span
      : {
          ...span,
          fontSize: span.fontSize === undefined ? undefined : span.fontSize * scale,
          letterSpacing: span.letterSpacing === undefined ? undefined : span.letterSpacing * scale
        }
  );
  scaledRuns.set(spans, { scale, spans: scaled });
  return scaled;
}

/**
 * The runs an *editable* node styles its own text with.
 *
 * An editable's paragraph is the user's, held by its model rather
 * than by a property — so unlike a `Text`, its runs do not supply the
 * text, they only describe it. `spans` on an editable is presentation
 * over a string somebody is typing.
 *
 * Which is why this checks. Every offset the editor works in — the
 * caret, the selection, the hit test that turns a click into a text
 * position — is an offset into the model's string. Runs describing a
 * *different* string would put the glyphs somewhere the caret does
 * not agree with, and the field would look subtly, unfixably wrong.
 * When they disagree the text is drawn unstyled, which is a frame of
 * plain colour rather than a frame of nonsense, and corrects itself
 * as soon as the application catches up.
 */
export function editableSpansOf(
  node: UiNode,
  text: string,
  composition?: UiTextRange | null
): readonly UiResolvedTextSpan[] {
  // A secret field draws a mask, which no runs describe: runs styled
  // over it would show where the words are, and hidden runs would hide
  // characters of a value the person cannot see to check.
  if (node.properties.get('secret') === true) {
    return EMPTY_SPANS;
  }
  const spanned = spannedTextOf(node);
  if (spanned === undefined) {
    return EMPTY_SPANS;
  }
  if (spanned.text === text) {
    return scaledSpans(spanned.spans, textScaleOf(node));
  }
  if (composition !== undefined && composition !== null) {
    const composed = composedSpans(spanned, text, composition);
    return composed === undefined ? EMPTY_SPANS : scaledSpans(composed, textScaleOf(node));
  }
  return EMPTY_SPANS;
}

/**
 * The runs of a field an IME is composing in.
 *
 * The application hears nothing until the composition commits, so its
 * runs describe the text without the composing characters. That is a
 * difference with one known shape, so rather than drawing the field
 * unstyled for the whole composition, which would show every hidden
 * marker in it until the commit, the runs are moved to make room: the
 * composing text joins the visible run it is typed at the end of or
 * inside, and is plain where that run is hidden or atomic, or there is
 * none. Hidden text and atomic runs are never extended over it.
 */
const composed = new WeakMap<UiSpannedText, { key: string; spans: readonly UiResolvedTextSpan[] }>();

function composedSpans(
  spanned: UiSpannedText,
  text: string,
  composition: UiTextRange
): readonly UiResolvedTextSpan[] | undefined {
  const at = composition.start;
  const length = composition.end - composition.start;
  if (
    text.length !== spanned.text.length + length ||
    text.slice(0, at) + text.slice(composition.end) !== spanned.text
  ) {
    return undefined;
  }
  const key = `${at}:${length}`;
  const cached = composed.get(spanned);
  if (cached !== undefined && cached.key === key) {
    return cached.spans;
  }
  const spans: UiResolvedTextSpan[] = [];
  for (const span of spanned.spans) {
    // Composing text never joins hidden text, nor an atomic run, which it would become part of.
    const apart = span.hidden === true || span.atomic === true;
    if (span.end < at || (span.end === at && apart)) {
      spans.push(span);
    } else if (span.start >= at) {
      spans.push({ ...span, start: span.start + length, end: span.end + length });
    } else if (apart) {
      // Typed inside hidden text: the hidden text is cut round it.
      spans.push({ ...span, end: at }, { ...span, start: at + length, end: span.end + length });
    } else {
      spans.push({ ...span, end: span.end + length });
    }
  }
  composed.set(spanned, { key, spans });
  return spans;
}

/** A stretch of a paragraph, as offsets into its text. */
export interface UiTextRange {
  readonly start: number;
  readonly end: number;
}

const NO_RANGES: readonly UiTextRange[] = [];
const hiddenRanges = new WeakMap<readonly HiddenSpan[], readonly UiTextRange[]>();

/** The part of a run `hiddenRangesOf` reads; a paint span has it as well as a resolved one. */
type HiddenSpan = Pick<UiResolvedTextSpan, 'start' | 'end' | 'hidden'>;

/**
 * The stretches of a paragraph its runs hide, in order, with runs that
 * touch merged into one: `**` hidden next to a hidden `_` is one
 * stretch of three characters, which a caret steps over at once.
 * Remembered by the identity of the array, as the flattening is.
 */
export function hiddenRangesOf(spans: readonly HiddenSpan[]): readonly UiTextRange[] {
  if (spans.length === 0) {
    return NO_RANGES;
  }
  const cached = hiddenRanges.get(spans);
  if (cached !== undefined) {
    return cached;
  }
  const ranges: { start: number; end: number }[] = [];
  for (const span of spans) {
    if (span.hidden !== true) {
      continue;
    }
    const last = ranges[ranges.length - 1];
    if (last !== undefined && last.end === span.start) {
      last.end = span.end;
    } else {
      ranges.push({ start: span.start, end: span.end });
    }
  }
  const result = ranges.length === 0 ? NO_RANGES : ranges;
  hiddenRanges.set(spans, result);
  return result;
}

const atomicRanges = new WeakMap<readonly AtomicSpan[], readonly UiTextRange[]>();

type AtomicSpan = Pick<UiResolvedTextSpan, 'start' | 'end' | 'atomic'>;

/**
 * The atomic runs of a paragraph, in order. Unlike hidden runs, runs
 * that touch stay apart: two chips side by side are two units, with a
 * caret position between them. Remembered by the identity of the array.
 */
export function atomicRangesOf(spans: readonly AtomicSpan[]): readonly UiTextRange[] {
  if (spans.length === 0) {
    return NO_RANGES;
  }
  const cached = atomicRanges.get(spans);
  if (cached !== undefined) {
    return cached;
  }
  const ranges: UiTextRange[] = [];
  for (const span of spans) {
    if (span.atomic === true && span.end > span.start) {
      ranges.push({ start: span.start, end: span.end });
    }
  }
  const result = ranges.length === 0 ? NO_RANGES : ranges;
  atomicRanges.set(spans, result);
  return result;
}

/** The span covering an offset, or undefined where no run does. */
export function spanAtOffset(spans: readonly UiResolvedTextSpan[], offset: number): UiResolvedTextSpan | undefined {
  for (const span of spans) {
    if (offset >= span.start && offset < span.end) {
      return span;
    }
  }
  return undefined;
}

/**
 * Compares two span arrays for equality.
 *
 * A link is compared by identity, as every function-valued prop in
 * the registry is: an application that rebuilds its handler each
 * render says the run changed, which costs a paint and no layout,
 * since a handler is not a metric field.
 */
export function textSpansEqual(a: readonly UiTextSpan[] | undefined, b: readonly UiTextSpan[] | undefined): boolean {
  if (a === b) {
    return true;
  }
  if (a === undefined || b === undefined || a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (!spansEqual(a[i], b[i])) {
      return false;
    }
  }
  return true;
}

/**
 * Whether two lists of runs are the same text, set the same way, and
 * differ at most in colour, background (its padding and radius too) and
 * decoration (its lines, their style and colour), which are drawn
 * rather than measured.
 */
export function spansDifferOnlyInPaint(
  a: readonly UiTextSpan[] | undefined,
  b: readonly UiTextSpan[] | undefined
): boolean {
  if (a === undefined || b === undefined || a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.text !== y.text ||
      x.fontFamily !== y.fontFamily ||
      x.fontSize !== y.fontSize ||
      x.fontWeight !== y.fontWeight ||
      x.fontStyle !== y.fontStyle ||
      x.fontStretch !== y.fontStretch ||
      x.fontVariant !== y.fontVariant ||
      x.fontVariantNumeric !== y.fontVariantNumeric ||
      x.fontKerning !== y.fontKerning ||
      x.letterSpacing !== y.letterSpacing ||
      x.hidden !== y.hidden ||
      x.link !== y.link
    ) {
      return false;
    }
  }
  return true;
}

function spansEqual(a: UiTextSpan, b: UiTextSpan): boolean {
  return (
    a.text === b.text &&
    a.fontFamily === b.fontFamily &&
    a.fontSize === b.fontSize &&
    a.fontWeight === b.fontWeight &&
    a.fontStyle === b.fontStyle &&
    a.fontStretch === b.fontStretch &&
    a.fontVariant === b.fontVariant &&
    a.fontVariantNumeric === b.fontVariantNumeric &&
    a.fontKerning === b.fontKerning &&
    a.letterSpacing === b.letterSpacing &&
    a.hidden === b.hidden &&
    colorValueEqual(a.color, b.color) &&
    colorValueEqual(a.backgroundColor, b.backgroundColor) &&
    a.backgroundRadius === b.backgroundRadius &&
    paddingEqual(a.backgroundPadding, b.backgroundPadding) &&
    a.textDecoration === b.textDecoration &&
    a.textDecorationStyle === b.textDecorationStyle &&
    colorValueEqual(a.textDecorationColor, b.textDecorationColor) &&
    a.link === b.link &&
    a.atomic === b.atomic
  );
}

function paddingEqual(a: UiTextBackgroundPadding | undefined, b: UiTextBackgroundPadding | undefined): boolean {
  if (a === b) {
    return true;
  }
  if (typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  return a.x === b.x && a.y === b.y;
}

function colorValueEqual(a: UiColorValue | undefined, b: UiColorValue | undefined): boolean {
  if (a === b) {
    return true;
  }
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false;
  }
  return a.r === b.r && a.g === b.g && a.b === b.b && a.a === b.a;
}

/**
 * Compares two text styles for equality.
 */
export function textStylesEqual(a: UiTextStyle, b: UiTextStyle): boolean {
  const epsilon = 0.0001;
  return (
    a.fontFamily === b.fontFamily &&
    Math.abs(a.fontSize - b.fontSize) < epsilon &&
    a.fontWeight === b.fontWeight &&
    Math.abs(a.lineHeight - b.lineHeight) < epsilon &&
    Math.abs(a.letterSpacing - b.letterSpacing) < epsilon &&
    Math.abs(a.color.r - b.color.r) < epsilon &&
    Math.abs(a.color.g - b.color.g) < epsilon &&
    Math.abs(a.color.b - b.color.b) < epsilon &&
    Math.abs(a.color.a - b.color.a) < epsilon &&
    a.textAlign === b.textAlign &&
    a.textDirection === b.textDirection &&
    a.fontStyle === b.fontStyle &&
    a.fontStretch === b.fontStretch &&
    a.fontVariant === b.fontVariant &&
    a.fontVariantNumeric === b.fontVariantNumeric &&
    a.fontKerning === b.fontKerning &&
    a.textDecoration === b.textDecoration &&
    a.textDecorationStyle === b.textDecorationStyle &&
    colorValueEqual(a.textDecorationColor, b.textDecorationColor) &&
    textShadowValuesEqual(a.textShadows ?? NO_TEXT_SHADOWS, b.textShadows ?? NO_TEXT_SHADOWS) &&
    a.lang === b.lang
  );
}
