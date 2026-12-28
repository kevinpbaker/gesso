import type { UiNode } from '../graph/UiNode';
import { UiProperties } from './UiProperty';
import { resolveProperty } from './UiPropertyResolver';
import { textScaleOf } from '../environment/UiTextScale';
import { fittedFontOf } from './UiFitText';
import type { UiFontWeight } from './UiPropertyValues';
import type { TextHyphens } from '../layout/TextMeasurer';
import type { UiFontKerning, UiFontStretch, UiFontStyle, UiFontVariant, UiFontVariantNumeric } from './UiTextStyle';

/**
 * `line-height: normal`: the factor of the font size a line takes when
 * no line height is set. Shared by ParagraphLayout and PaintState.
 */
export const DEFAULT_LINE_HEIGHT_FACTOR = 1.2;

/** CSS's `tab-size` where none is set, in spaces. Shared by TextMeasurer and PaintState. */
export const DEFAULT_TAB_SIZE = 8;

/**
 * A resolved line height that says `lineHeight: 'normal'`: the line is
 * as tall as the font says, `round(ascent) + round(descent) +
 * round(lineGap)` at its size, as CSS `line-height: normal` lays it
 * out, with the baseline under the ascent and half the gap. Layout
 * reads it from the font when it lays the paragraph out
 * (`layoutParagraph`), because only the measurer knows the metrics.
 * Negative, so nothing that reads a positive line height takes it for
 * one; opt-in, so text that does not ask keeps `fontSize × 1.2`.
 */
export const LINE_HEIGHT_NORMAL = -1;

/** Whether a line height is `'normal'`, as set (`'normal'`) or resolved (`LINE_HEIGHT_NORMAL`). */
export function isNormalLineHeight(value: unknown): boolean {
  return value === 'normal' || value === LINE_HEIGHT_NORMAL;
}

/** The font a text node is measured and painted with. */
export interface UiResolvedFont {
  readonly fontSize: number;
  readonly fontFamily: string;
  readonly fontWeight: UiFontWeight;
  readonly lineHeight: number;
  readonly letterSpacing: number;
  /** Extra space after each space, as CSS `word-spacing`; the text's own, never inherited. */
  readonly wordSpacing: number;
  /** How far apart the tab stops are, in spaces; the text's own, never inherited. */
  readonly tabSize: number;
  /** Where a word may be broken with a hyphen; the text's own, never inherited. */
  readonly hyphens: TextHyphens;
  readonly fontStyle: UiFontStyle;
  readonly fontStretch: UiFontStretch;
  readonly fontVariant: UiFontVariant;
  readonly fontVariantNumeric: UiFontVariantNumeric;
  readonly fontKerning: UiFontKerning;
  /** A BCP 47 tag, or empty for the page's language; see `UiProperties.lang`. */
  readonly lang: string;
}

/**
 * Resolves a node's font the one way layout and paint both use.
 *
 * Font size, family, weight and letter spacing inherit through the
 * environment's text style. Line height is the subtle one: a text
 * style carries a line height that belongs with its font size, so a
 * node that inherits the style takes it whole. A node that sets its
 * own `fontSize` without a `lineHeight` gets a normal line height for
 * that size, `fontSize × 1.2`, rather than the inherited pixel value
 * sized for a different font — the inherited 16.8px of the default
 * style is right for 14px text and wrong for 22px. An explicit
 * `lineHeight` always wins.
 *
 * Before this, layout read the raw props (unset line height → ×1.2)
 * and paint read the inherited ones (→ 16.8px), so any text whose size
 * differed from the style's was measured in one line box and drawn in
 * another, and sat high or low inside it.
 */
export function resolveFont(node: UiNode): UiResolvedFont {
  const out: UiFontFields = {
    fontSize: 0,
    fontFamily: '',
    fontWeight: 'normal',
    lineHeight: 0,
    letterSpacing: 0,
    wordSpacing: 0,
    tabSize: DEFAULT_TAB_SIZE,
    hyphens: 'manual',
    fontStyle: 'normal',
    fontStretch: 'normal',
    fontVariant: 'normal',
    fontVariantNumeric: 'normal',
    fontKerning: 'auto',
    lang: ''
  };
  resolveFontInto(node, out);
  return out as UiResolvedFont;
}

/**
 * The fields a resolved font is, seen as somewhere to put them.
 *
 * `PaintState` has all of them under the same names, which is what
 * lets paint resolve a node's font straight into the scratch it
 * already owns rather than into a record it allocates and copies out
 * of. The weight is widened to `string | number`, and the four
 * keyword fields to `string`, because the paint state carries them
 * that way.
 */
export interface UiFontFields {
  fontSize: number;
  fontFamily: string;
  fontWeight: string | number;
  lineHeight: number;
  letterSpacing: number;
  wordSpacing: number;
  tabSize: number;
  hyphens: TextHyphens;
  fontStyle: string;
  fontStretch: string;
  fontVariant: string;
  fontVariantNumeric: string;
  fontKerning: string;
  lang: string;
}

/**
 * `resolveFont`, writing into a target the caller owns: the size and
 * line height layout fitted the text to (`fitText`), when it did.
 */
export function resolveFontInto(node: UiNode, out: UiFontFields): void {
  resolveOwnFontInto(node, out);
  const fitted = fittedFontOf(node);
  if (fitted !== undefined) {
    out.fontSize = fitted.fontSize;
    out.lineHeight = fitted.lineHeight;
  }
}

/** A node's font from its own properties and environment, before any fitting: what layout fits from. */
export function resolveOwnFontInto(node: UiNode, out: UiFontFields): void {
  const scale = textScaleOf(node);
  const fontSize =
    (positive(resolveProperty(node, UiProperties.fontSize)) ?? UiProperties.fontSize.defaultValue) * scale;
  const ownFontSize = node.properties.get('fontSize');
  const ownRaw = node.properties.get('lineHeight');
  const ownLineHeight = positive(ownRaw);
  if (isNormalLineHeight(ownRaw)) {
    out.lineHeight = LINE_HEIGHT_NORMAL;
  } else if (ownLineHeight !== undefined) {
    out.lineHeight = ownLineHeight * scale;
  } else {
    // A size of its own takes a line for that size, not the pixel height inherited with another; a `normal`
    // line is the font's at whatever size, so it is inherited as it is, as CSS inherits the keyword.
    const inheritedRaw = resolveProperty(node, UiProperties.lineHeight);
    const inherited = ownFontSize !== undefined ? undefined : positive(inheritedRaw);
    out.lineHeight = isNormalLineHeight(inheritedRaw)
      ? LINE_HEIGHT_NORMAL
      : inherited !== undefined
        ? inherited * scale
        : fontSize * DEFAULT_LINE_HEIGHT_FACTOR;
  }
  out.fontSize = fontSize;
  out.fontFamily = nonEmpty(resolveProperty(node, UiProperties.fontFamily)) ?? UiProperties.fontFamily.defaultValue;
  out.fontWeight = weight(resolveProperty(node, UiProperties.fontWeight)) ?? UiProperties.fontWeight.defaultValue;
  out.letterSpacing = (finite(resolveProperty(node, UiProperties.letterSpacing)) ?? 0) * scale;
  out.wordSpacing = (finite(node.properties.get('wordSpacing')) ?? 0) * scale;
  out.tabSize = Math.max(0, finite(node.properties.get('tabSize')) ?? DEFAULT_TAB_SIZE);
  const hyphens = node.properties.get('hyphens');
  out.hyphens = hyphens === 'auto' || hyphens === 'none' ? hyphens : 'manual';
  out.fontStyle = nonEmpty(resolveProperty(node, UiProperties.fontStyle)) ?? 'normal';
  out.fontStretch = nonEmpty(resolveProperty(node, UiProperties.fontStretch)) ?? 'normal';
  out.fontVariant = nonEmpty(resolveProperty(node, UiProperties.fontVariant)) ?? 'normal';
  out.fontVariantNumeric = nonEmpty(resolveProperty(node, UiProperties.fontVariantNumeric)) ?? 'normal';
  out.fontKerning = nonEmpty(node.properties.get('fontKerning')) ?? 'auto';
  out.lang = nonEmpty(resolveProperty(node, UiProperties.lang)) ?? '';
}

function positive(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function weight(value: unknown): UiFontWeight | undefined {
  return typeof value === 'number' ? finite(value) : (nonEmpty(value) as UiFontWeight | undefined);
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
