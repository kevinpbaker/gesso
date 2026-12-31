import type { ParagraphLayout, TextMeasureRequest, TextMeasurer, TextRunStyle } from '../layout/TextMeasurer';
import { visualRuns, type LineShaping } from '../layout/VisualRuns';
import type { LayoutBox } from '../layout/LayoutTypes';
import type { UiColor } from '../properties/UiColor';
import type { Canvas2DContext } from './canvas2d/Canvas2DContext';
import type { PaintState, PaintTextSpan } from './PaintState';
import type { UiTextBackgroundPadding, UiTextDecorationStyle } from '../properties/UiTextStyle';
import { SPILL } from './FrameDamage';
import { colorToCss } from './PaintState';
import { fontStackFor } from './FontStacks';
import { LINE_HEIGHT_NORMAL } from '../properties/UiTextFont';
import { advancesRounded, fillTextLinear } from './LinearAdvances';

/**
 * A positioned line ready to draw.
 */
export interface TextLinePlacement {
  text: string;
  /** Offsets into the source text the line covers; see TextLine. */
  start: number;
  end: number;
  /** Left edge of the line box after horizontal alignment. */
  x: number;
  /** Top edge of the line box. */
  y: number;
  /** Alphabetic baseline: where the glyphs are actually drawn. */
  baselineY: number;
  /** Measured width of the line. */
  width: number;
  /** Height of one line box. */
  height: number;
  /**
   * The line cut into the pieces it is drawn in, from left to right:
   * at its runs, for a paragraph with spans, and where its bidi level
   * changes, for a line that mixes directions. Absent for a line drawn
   * whole in the paragraph's direction. `x` is already in the line's
   * space, so a renderer draws a piece without knowing where the line
   * starts.
   */
  runs?: readonly PlacedTextRun[];
}

/** One piece of a placed line. */
export interface PlacedTextRun {
  /** Index into the paint state's spans, or -1 for text outside every run. */
  span: number;
  /** Offsets into the source text; equal for an ellipsis, which is not in it. */
  start: number;
  end: number;
  text: string;
  x: number;
  width: number;
  /** Drawn right to left: the piece's characters are at an odd bidi level. */
  rtl: boolean;
}

/**
 * A rectangle drawn with the text: a run's background, an underline, a
 * strikethrough, or one dot, dash or stroke of a styled one.
 *
 * Both renderers fill these and neither computes them, which is what
 * keeps the two in step: a decoration that moved would move in both
 * pictures or in neither, and the parity gate would see nothing.
 */
export interface TextRunRect {
  x: number;
  y: number;
  width: number;
  height: number;
  color: UiColor;
  /** Corner radius, at most half the shorter side; square corners when absent. */
  radius?: number;
  /**
   * A turn about the rectangle's centre, in radians, clockwise on
   * screen: one stroke of a wavy line. Absent is level.
   */
  rotation?: number;
}

/** How much of the hovered link's own colour washes behind it. */
const LINK_HOVER_ALPHA = 0.12;

/** One style object for every draw; see `runCanvasStyleInto`. */
const drawStyle: CanvasTextStyle = createCanvasTextStyle();

/**
 * Pure text layout, separated from Canvas2D drawing.
 *
 * Asks the shared TextMeasurer for the paragraph — the same lines the
 * layout engine sized the node with — and resolves x/y per line for
 * the requested alignment. Nothing here touches a canvas, so the same
 * geometry drives Canvas2D, WebGPU and the tests.
 *
 * Glyphs sit on the alphabetic baseline, `firstBaseline` below each
 * line top (half-leading plus ascent), which is how CSS positions a
 * line box and what the layout engine uses for baseline alignment.
 */
export function layoutTextLines(box: LayoutBox, state: PaintState, measurer: TextMeasurer): TextLinePlacement[] {
  const text = state.text;
  if (text === undefined || text.length === 0 || state.fontSize <= 0) {
    return [];
  }
  // An ellipsis is CSS's for a box whose overflow is hidden: what does not
  // fit in it, the ellipsis itself included, is not seen. A text squeezed
  // to nothing beside others (a folder's name after a long file name) drew
  // whole, since a zero width is measured as no limit. A box with some
  // width shows what fits of the first character and the ellipsis, and
  // `ellipsisClip` cuts the rest.
  if (state.textOverflow === 'ellipsis' && box.width <= 0) {
    return [];
  }
  const request = textMeasureRequest(text, state, box);
  return placeLines(box, state, measurer.layout(request), { request, measurer });
}

/** How far past its box a line may measure and still be drawn whole: rounding, not overflow. */
const FIT_TOLERANCE = 0.5;

/**
 * Where an ellipsised text is cut, or undefined when all of its lines
 * fit, which is nearly always. A line keeps its first character in a box
 * with no room for that and the ellipsis, and the box's hidden overflow
 * cuts it, as in a browser: "S." with the rest of the dots past the edge.
 *
 * Cut at the sides only. A glyph may reach past its line box above and
 * below, and the text was never cut there. `box` is the content box, so
 * nothing shows in the text's own padding, where a browser still draws.
 */
export function ellipsisClip(
  lines: readonly TextLinePlacement[],
  box: LayoutBox,
  state: Pick<PaintState, 'textOverflow' | 'fontSize'>
): LayoutBox | undefined {
  if (state.textOverflow !== 'ellipsis' || !lines.some(line => line.width > box.width + FIT_TOLERANCE)) {
    return undefined;
  }
  const last = lines[lines.length - 1];
  const top = lines[0].y - state.fontSize;
  return { x: box.x, y: top, width: box.width, height: last.y + last.height + state.fontSize - top };
}

/** The strip of the lines' own space that shows: `top` and `height`, or null when it is not known. */
export interface TextBand {
  top: number;
  height: number;
}

/** A paragraph up to this long has each line asked whether it reaches the band; a longer one works it out from the first line's place and height. */
const ASKED_BY_LINE = 16;

/**
 * The lines whose glyphs can reach a band, of a paragraph `placeLines`
 * placed. A renderer draws these and leaves the rest: a field holding a
 * long document is one node, so nothing else culls it, and each
 * keystroke drew all of its lines to show thirty.
 *
 * A line reaches past its box by its glyphs' overhang, so the band is
 * widened by the largest font in the paragraph and by `SPILL`. A
 * paragraph with shadows is drawn whole: they reach as far as their
 * offsets say.
 *
 * A short paragraph was once drawn whole too, as cheaper than finding
 * what shows. On a frame it is; in a view kept as tiles, a paragraph of
 * ten lines lies across eight of them, and each tile, or the strip of
 * one a caret's blink paints again, drew all ten to keep three or one.
 */
export function linesInBand(
  lines: readonly TextLinePlacement[],
  band: TextBand | null,
  state: Pick<PaintState, 'fontSize' | 'spans' | 'textShadows'>
): readonly TextLinePlacement[] {
  if (band === null || lines.length <= 1 || !(lines[0].height > 0) || state.textShadows.length > 0) {
    return lines;
  }
  let reach = state.fontSize;
  for (const span of state.spans ?? []) {
    reach = Math.max(reach, span.fontSize ?? 0);
  }
  reach += SPILL;
  const top = band.top - reach;
  const bottom = band.top + band.height + reach;
  if (lines.length <= ASKED_BY_LINE) {
    // Each by its own box, so nothing is taken for granted of their heights: the first that reaches and the last.
    let first = 0;
    while (first < lines.length && lines[first].y + lines[first].height <= top) {
      first++;
    }
    let end = lines.length;
    while (end > first && lines[end - 1].y >= bottom) {
      end--;
    }
    return first === 0 && end === lines.length ? lines : lines.slice(first, end);
  }
  const { y, height } = lines[0];
  const first = Math.max(0, Math.floor((top - y) / height));
  const end = Math.min(lines.length, Math.ceil((bottom - y) / height));
  return first === 0 && end === lines.length ? lines : lines.slice(first, Math.max(first, end));
}

/** Clips `ctx` to a box. The caller saves before and restores after. */
export function clipToBox(ctx: Canvas2DContext, box: LayoutBox): void {
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.width, box.height);
  ctx.clip();
}

/** The measure request paint makes for a node's text: the one layout made too. */
export function textMeasureRequest(
  text: string,
  state: Pick<
    PaintState,
    | 'fontSize'
    | 'fontFamily'
    | 'fontWeight'
    | 'lineHeight'
    | 'letterSpacing'
    | 'wordSpacing'
    | 'tabSize'
    | 'hyphens'
    | 'fontStyle'
    | 'fontStretch'
    | 'fontVariant'
    | 'fontVariantNumeric'
    | 'fontKerning'
    | 'lang'
    | 'textWrap'
    | 'maxLines'
    | 'textOverflow'
    | 'spans'
  >,
  box: LayoutBox
): TextMeasureRequest {
  return {
    text,
    fontSize: state.fontSize,
    fontFamily: state.fontFamily,
    fontWeight: state.fontWeight,
    lineHeight: state.lineHeight > 0 || state.lineHeight === LINE_HEIGHT_NORMAL ? state.lineHeight : undefined,
    // Tracking belongs in the request because it changes every width
    // in the paragraph. Paint left it out until spans arrived, so a
    // tracked label wrapped one way in layout and was re-laid-out
    // another way to be drawn, and cost two cache entries doing it.
    letterSpacing: state.letterSpacing,
    wordSpacing: state.wordSpacing,
    tabSize: state.tabSize,
    hyphens: state.hyphens,
    fontStyle: state.fontStyle,
    fontStretch: state.fontStretch,
    fontVariant: state.fontVariant,
    fontVariantNumeric: state.fontVariantNumeric,
    fontKerning: state.fontKerning,
    lang: state.lang,
    maxWidth: box.width > 0 ? box.width : undefined,
    // The box layout settled on, grown to a wide word already if it was fit-content: the lines are drawn in it.
    exactWidth: box.width > 0,
    wrap: state.textWrap,
    maxLines: state.maxLines,
    overflow: state.textOverflow,
    spans: state.spans
  };
}

/**
 * Positions a measured paragraph's lines in a box: x per line from the
 * horizontal alignment, y from the vertical alignment and line index.
 *
 * A line's pieces are placed with it, in visual order: with `shaping`,
 * a line that mixes directions is cut where its bidi level changes and
 * its pieces are reordered by the Unicode Bidirectional Algorithm (see
 * `VisualRuns.ts`), so a Latin name split across two runs inside a
 * Hebrew sentence still reads left to right, and each piece is drawn in
 * its own direction. The caret, hit testing and selection walk the same
 * pieces (`TextGeometry.ts`), so they follow what is drawn.
 *
 * Without `shaping` a line's runs are only mirrored in a right-to-left
 * paragraph, which is right for a line of one direction; only the text
 * conformance comparison, which looks at lines and not at pieces, places
 * lines that way.
 */
export function placeLines(
  box: LayoutBox,
  state: Pick<PaintState, 'textAlign' | 'verticalAlign' | 'rtl'>,
  paragraph: ParagraphLayout,
  shaping?: LineShaping
): TextLinePlacement[] {
  const offsetY = verticalOffset(state.verticalAlign, box.height, paragraph.height);
  const placements: TextLinePlacement[] = [];
  for (let i = 0; i < paragraph.lines.length; i++) {
    const line = paragraph.lines[i];
    const x = horizontalOffset(state.textAlign, state.rtl, box.x, box.width, line.width);
    const y = box.y + offsetY + i * paragraph.lineHeight;
    let runs: PlacedTextRun[] | undefined;
    const pieces = shaping === undefined ? line.runs : visualRuns(paragraph, i, state.rtl, shaping);
    if (pieces !== undefined) {
      runs = [];
      if (shaping === undefined) {
        for (const run of pieces) {
          runs.push({
            span: run.span,
            start: run.start,
            end: run.end,
            text: run.text,
            x: state.rtl ? x + line.width - run.x - run.width : x + run.x,
            width: run.width,
            rtl: state.rtl
          });
        }
      } else {
        // Pieces are measured one by one, and their sum can differ from
        // the line's width by a kerning pair at a cut. They are laid from
        // the edge the line starts at, so that edge stays where alignment
        // put it.
        const last = pieces[pieces.length - 1];
        const total = last === undefined ? 0 : last.x + last.width;
        const left = state.rtl ? x + line.width - total : x;
        for (const run of pieces) {
          runs.push({
            span: run.span,
            start: run.start,
            end: run.end,
            text: run.text,
            x: left + run.x,
            width: run.width,
            rtl: run.rtl ?? state.rtl
          });
        }
      }
    }
    // Justified: the line's spaces stretched to fill the box, as CSS's text-align: justify (justifyLine).
    const stretched =
      state.textAlign === 'justify' && shaping !== undefined && justifies(paragraph, i, shaping.request.text, box.width)
        ? justifyLine(line, runs, x, box, shaping, state.rtl)
        : null;
    placements.push({
      text: line.text,
      start: line.start,
      end: line.end,
      x: stretched === null ? x : box.x,
      y,
      baselineY: y + paragraph.firstBaseline,
      width: stretched === null ? line.width : box.width,
      height: paragraph.lineHeight,
      runs: stretched ?? runs
    });
  }
  return placements;
}

/**
 * Whether a line is justified, as CSS's `text-align: justify` does: a
 * wrapped line with a space between two words, narrower than its box.
 * A paragraph's last line, a line ending in a forced break and a line
 * of one word start-align, and so does one with a tab, whose stops the
 * wider spaces would leave.
 */
export function justifies(paragraph: ParagraphLayout, index: number, text: string, width: number): boolean {
  const line = paragraph.lines[index];
  if (line === undefined || index >= paragraph.lines.length - 1 || !(line.width < width)) {
    return false;
  }
  let after = line.end;
  while (after < text.length && (text[after] === ' ' || text[after] === '\t')) {
    after++;
  }
  const next = text[after];
  if (next === '\n' || next === '\r' || next === '\u2028' || next === '\u2029' || text[line.end - 1] === '\n') {
    return false;
  }
  return !line.text.includes('\t') && /\S {1,}\S/.test(line.text);
}

/**
 * A justified line's pieces: each piece cut after each run of spaces,
 * so a piece is a word and the spaces after it, and every space in the
 * line widened by an equal share of the room left, as Chrome does. The
 * pieces lie from the box's left edge, in visual order; a right-to-left
 * piece's words go right to left, its spaces on their left. A piece's
 * words keep their measured widths, so the caret, selection and hit
 * tests find them where they are drawn (TextGeometry walks the pieces).
 */
function justifyLine(
  line: ParagraphLayout['lines'][number],
  runs: PlacedTextRun[] | undefined,
  x: number,
  box: LayoutBox,
  shaping: LineShaping,
  rtl: boolean
): PlacedTextRun[] {
  // A line drawn whole: one piece in the paragraph's direction.
  const whole: PlacedTextRun[] = runs ?? [
    { span: -1, start: line.start, end: line.end, text: line.text, x, width: line.width, rtl }
  ];
  // Spaces at the line's end hang: they take no share.
  const ink = line.start + line.text.trimEnd().length;
  const spaces = (line.text.trimEnd().match(/ /g) ?? []).length;
  const extra = spaces > 0 ? (box.width - line.width) / spaces : 0;
  const measure = (part: string) => (part.length === 0 ? 0 : shaping.measurer.measureRunWidth(part, shaping.request));
  const out: PlacedTextRun[] = [];
  let at = box.x;
  // The pieces in visual order, left to right, as they are given.
  for (const piece of whole) {
    const words: { start: number; text: string }[] = [];
    const cut = /[^ ]* *|[ ]+/g;
    let match: RegExpExecArray | null;
    while ((match = cut.exec(piece.text)) !== null && match[0].length > 0) {
      words.push({ start: match.index, text: match[0] });
    }
    // Each word's share of the piece's measured width, so a piece in a font of its own keeps its width.
    const natural = measure(piece.text);
    const scale = natural > 0 ? piece.width / natural : 1;
    const placed = words.map(word => {
      const own = measure(word.text) * scale;
      let count = 0;
      for (let k = 0; k < word.text.length; k++) {
        if (word.text[k] === ' ' && piece.start + word.start + k < ink) {
          count++;
        }
      }
      return { word, width: own + count * extra };
    });
    for (const each of piece.rtl ? placed.reverse() : placed) {
      out.push({
        span: piece.span,
        start: piece.start + each.word.start,
        // A hyphen or an ellipsis at the end is not in the text.
        end: Math.min(line.end, piece.start + each.word.start + each.word.text.length),
        text: each.word.text,
        x: at,
        width: each.width,
        rtl: piece.rtl
      });
      at += each.width;
    }
  }
  return out;
}

/**
 * Builds a Canvas2D font shorthand from a resolved text style.
 *
 * The family goes through `fontStackFor`, so a declared family carries
 * its fallback stack here and nowhere else: the measurer and both
 * renderers build their font strings with this function.
 *
 * The order is the CSS `font` shorthand's, style then variant then
 * weight then size then family, and it is the whole of what a canvas
 * font string can say. A variable font's `wght` is reached through a
 * numeric weight, `wdth` through `fontStretch` — a context property,
 * not part of this string — and `liga` is not reachable at all.
 *
 * `tnum` is reached through the family: `fontVariantNumeric:
 * 'tabular-nums'` puts a declared family's tabular twin, the same faces
 * with the feature on, at the front of its stack (see `fontStackFor`).
 * The string differs from the proportional one, so every cache keyed by
 * it, the measurer's widths and the WebGPU atlas among them, keeps the
 * two apart.
 */
export function buildFontString(
  state: Pick<PaintState, 'fontWeight' | 'fontSize' | 'fontFamily'> & {
    fontStyle?: string;
    fontVariant?: string;
    fontVariantNumeric?: string;
  }
): string {
  const style = state.fontStyle !== undefined && state.fontStyle !== 'normal' ? `${state.fontStyle} ` : '';
  const variant = state.fontVariant !== undefined && state.fontVariant !== 'normal' ? `${state.fontVariant} ` : '';
  const family = fontStackFor(state.fontFamily, state.fontVariantNumeric === 'tabular-nums');
  return `${style}${variant}${String(state.fontWeight)} ${state.fontSize}px ${family}`;
}

/**
 * The font shorthand for one run of a measure request: the run's own
 * fields where it sets them, the paragraph's where it does not.
 */
export function runFontString(request: TextRunStyle, style: TextRunStyle | undefined): string {
  return buildFontString({
    fontWeight: style?.fontWeight ?? request.fontWeight ?? 'normal',
    fontSize: style?.fontSize ?? request.fontSize ?? 0,
    fontFamily: style?.fontFamily ?? request.fontFamily ?? 'sans-serif',
    fontStyle: style?.fontStyle ?? request.fontStyle,
    fontVariant: style?.fontVariant ?? request.fontVariant,
    fontVariantNumeric: style?.fontVariantNumeric ?? request.fontVariantNumeric
  });
}

/**
 * Everything about how a run is drawn that a canvas can be told.
 *
 * The font shorthand carries style, variant, weight, size and family.
 * The other four are context properties, and all four are *sticky*:
 * set once and every run drawn after inherits them, so each is written
 * on every apply, including back to its default.
 */
export interface CanvasTextStyle {
  font: string;
  letterSpacing: number;
  /** CSS `word-spacing`, the paragraph's: a run has none of its own. */
  wordSpacing: number;
  fontStretch: string;
  fontKerning: string;
  /** A BCP 47 tag, or empty for the page's language. */
  lang: string;
}

/** A style object to fill, so the hot path allocates none. */
export function createCanvasTextStyle(): CanvasTextStyle {
  return { font: '', letterSpacing: 0, wordSpacing: 0, fontStretch: 'normal', fontKerning: 'auto', lang: '' };
}

/**
 * Fills a caller-owned style with one run's font, and returns the key
 * that identifies it.
 *
 * The key is what the width cache is keyed by, and it has to carry the
 * sticky properties as well as the font string, since two runs of the
 * same text in the same font are different widths at different
 * tracking, in a different width axis, with kerning off, or in another
 * language's glyph forms. The language is the request's: a run never
 * has its own. Measuring
 * and drawing both come through here, which is the only reason a width
 * can be trusted to describe the glyphs that get drawn.
 */
export function runCanvasStyleInto(
  request: TextRunStyle & { lang?: string; wordSpacing?: number },
  style: TextRunStyle | undefined,
  out: CanvasTextStyle
): string {
  out.font = runFontString(request, style);
  out.letterSpacing = style?.letterSpacing ?? request.letterSpacing ?? 0;
  out.fontStretch = style?.fontStretch ?? request.fontStretch ?? 'normal';
  out.fontKerning = style?.fontKerning ?? request.fontKerning ?? 'auto';
  out.lang = request.lang ?? '';
  out.wordSpacing = request.wordSpacing ?? 0;
  return `${out.font}\0${out.letterSpacing}\0${out.wordSpacing}\0${out.fontStretch}\0${out.fontKerning}\0${out.lang}`;
}

/**
 * Sets a run's font on a context.
 *
 * An engine too old for one of the context properties ignores the
 * assignment, measuring and drawing both quietly do without, and the
 * two still agree, which is the only property that matters here.
 *
 * `lang` is the one an engine may well lack: Chrome and Edge have it
 * from 136, Firefox from 151, and Safari (so WKWebView, so Electrobun on
 * a Mac) not yet, as of 2026-11. Where it is missing, Han text takes the
 * forms of the page's language whatever the node says;
 * `apps/docs/guide/text.md` says what a page can do about it. An empty
 * tag is written as `inherit`, the property's own default, which is the
 * document's language (a worker's context takes it once, when made).
 */
export function applyCanvasTextStyle(context: Canvas2DContext, style: CanvasTextStyle): void {
  context.font = style.font;
  const mutable = context as {
    letterSpacing?: string;
    wordSpacing?: string;
    fontStretch?: string;
    fontKerning?: string;
    lang?: string;
  };
  mutable.letterSpacing = `${style.letterSpacing}px`;
  mutable.wordSpacing = `${style.wordSpacing}px`;
  mutable.fontStretch = style.fontStretch;
  mutable.fontKerning = style.fontKerning;
  mutable.lang = style.lang === '' ? 'inherit' : style.lang;
}

/**
 * Draws a node's text into a 2D context.
 *
 * All style fields used are assigned before the first fillText, so
 * no state leaks between nodes and no save/restore is needed, except
 * around an ellipsised line its box cuts (`ellipsisClip`). Lines
 * are drawn at their measured width — never squeezed with fillText's
 * maxWidth — because the paragraph layout already decided how the
 * text fits: it wrapped, was ellipsised, or overflows exactly as CSS
 * would. With a `band`, only the lines that reach it are drawn.
 */
export function drawText(
  ctx: Canvas2DContext,
  box: LayoutBox,
  state: PaintState,
  measurer: TextMeasurer,
  band: TextBand | null = null
): void {
  const all = layoutTextLines(box, state, measurer);
  const cut = ellipsisClip(all, box, state);
  const placements = linesInBand(all, band, state);
  if (cut !== undefined) {
    ctx.save();
    clipToBox(ctx, cut);
  }
  fillTextRects(ctx, textRunBackgrounds(placements, state));
  drawTextShadows(ctx, placements, state);
  drawTextLines(
    ctx,
    placements,
    buildFontString(state),
    colorToCss(state.textColor),
    state.letterSpacing,
    state.rtl,
    state
  );
  fillTextRects(
    ctx,
    textRunDecorations(placements, state, () => canvasDecorationDevice(ctx, state, buildFontString(state)))
  );
  if (cut !== undefined) {
    ctx.restore();
  }
}

/**
 * What carries a shadow's throw and blur into device pixels, which a
 * canvas takes them in: the context's own transform; in a display list,
 * the list's at `dpr`; else `dpr` alone.
 */
export function shadowMatrix(ctx: Canvas2DContext, dpr: number): { a: number; b: number; c: number; d: number } {
  const own = ctx.getTransform?.();
  if (own !== undefined) {
    return own;
  }
  const m = ctx.shadowTransform?.() ?? { a: 1, b: 0, c: 0, d: 1 };
  return { a: m.a * dpr, b: m.b * dpr, c: m.c * dpr, d: m.d * dpr };
}

/** How far, in device pixels, a text shadow's glyphs are drawn from where the shadow lands: off any surface. */
const SHADOW_THROW = 65536;
const SOLID = { r: 0, g: 0, b: 0, a: 1 };

/**
 * A paragraph's shadows (`textShadows`), as CSS's `text-shadow` draws
 * them: under the text, over its runs' backgrounds, the last first so
 * the first is on top. Each is the glyphs and their decorations filled
 * solid far off the surface, so only the canvas's shadow of them lands,
 * moved back by as much: the shadow's alpha is its colour's alone, as
 * CSS's is whatever the text's colour. The offset is in the node's
 * space, so it turns and scales with it; the blur scales with it.
 */
export function drawTextShadows(
  ctx: Canvas2DContext,
  placements: readonly TextLinePlacement[],
  state: PaintState,
  dpr = 1
): void {
  const shadows = state.textShadows;
  if (shadows.length === 0 || placements.length === 0) {
    return;
  }
  const m = shadowMatrix(ctx, dpr);
  const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
  if (!(scale > 0)) {
    return;
  }
  // Thrown along the node's x by a whole number of device pixels where x is a device row, so every glyph keeps its
  // fraction of a pixel.
  const along = Math.hypot(m.a, m.b);
  const away = SHADOW_THROW / along;
  const font = buildFontString(state);
  const decorations = textRunDecorations(placements, state, () => canvasDecorationDevice(ctx, state, font)).map(
    rect => ({ ...rect, color: SOLID })
  );
  for (let i = shadows.length - 1; i >= 0; i--) {
    const shadow = shadows[i]!;
    if (shadow.color.a <= 0) {
      continue;
    }
    ctx.save();
    ctx.shadowColor = colorToCss(shadow.color);
    ctx.shadowBlur = Math.max(0, shadow.blurRadius) * scale;
    ctx.shadowOffsetX = -m.a * away;
    ctx.shadowOffsetY = -m.b * away;
    ctx.translate(away + shadow.offsetX, shadow.offsetY);
    drawTextLines(ctx, placements, font, '#000', state.letterSpacing, state.rtl, state, '#000');
    fillTextRects(ctx, decorations);
    ctx.restore();
  }
}

/**
 * Draws already-placed lines in one font and colour.
 *
 * `letterSpacing` is passed separately because it is not part of the
 * font shorthand, and it is set on every call rather than only when
 * non-zero because the context keeps it: a label with tracking would
 * otherwise leave every run drawn after it spaced out too. `rtl` is
 * the paragraph's base direction, set the same way and for the same
 * reason: the canvas keeps it, and it decides which side a neutral
 * character at the end of a line lands on. Lines are placed by
 * `placeLines` already, so the canvas's own alignment stays `left`.
 *
 * A line with runs is drawn run by run instead, each in its own font
 * and colour, at the x the paragraph measured for it. Everything about
 * where a run sits was decided in layout, so this is the same walk in
 * a different order and asks the platform to measure nothing.
 */
export function drawTextLines(
  ctx: Canvas2DContext,
  placements: readonly TextLinePlacement[],
  font: string,
  color: string,
  letterSpacing = 0,
  rtl = false,
  state?: SpanPaint,
  /** One fill for every run, whatever its own colour: a shadow's. */
  solid?: string
): void {
  if (placements.length === 0) {
    return;
  }
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  drawStyle.font = font;
  drawStyle.letterSpacing = letterSpacing;
  drawStyle.wordSpacing = state?.wordSpacing ?? 0;
  drawStyle.fontStretch = state?.fontStretch ?? 'normal';
  drawStyle.fontKerning = state?.fontKerning ?? 'auto';
  drawStyle.lang = state?.lang ?? '';
  applyCanvasTextStyle(ctx, drawStyle);
  ctx.fillStyle = color;
  for (const placement of placements) {
    if (placement.runs !== undefined) {
      for (const run of placement.runs) {
        if (run.text.length === 0) {
          continue;
        }
        // A paragraph without spans is cut only by direction, and every
        // piece is in the font and colour already set.
        if (state !== undefined && state.spans !== undefined) {
          const span = spanOf(state, run.span);
          runCanvasStyleInto(state, span, drawStyle);
          applyCanvasTextStyle(ctx, drawStyle);
          ctx.fillStyle = solid ?? colorToCss(span?.color ?? state.textColor);
        }
        // A piece is at one bidi level, so drawn in its own direction
        // the canvas orders its characters, and mirrors its brackets,
        // as the algorithm does.
        ctx.direction = run.rtl ? 'rtl' : 'ltr';
        fillRun(ctx, run.text, run.x, placement.baselineY, run.rtl, drawStyle);
      }
      ctx.direction = rtl ? 'rtl' : 'ltr';
      continue;
    }
    if (placement.text.length > 0) {
      fillRun(ctx, placement.text, placement.x, placement.baselineY, rtl, drawStyle);
    }
  }
}

/**
 * One run's `fillText`; on an engine that rounds each glyph's advance to
 * a whole pixel, a left-to-right run is drawn at the widths layout
 * measured it at instead, so no rounding moves the glyphs after it
 * (`LinearAdvances.ts`). `style` is what the context was set from.
 */
function fillRun(
  ctx: Canvas2DContext,
  text: string,
  x: number,
  given: number,
  rtl: boolean,
  style: CanvasTextStyle
): void {
  const y = onDeviceRow(ctx, given);
  if (!rtl && advancesRounded()) {
    fillTextLinear(ctx, text, x, y, style);
  } else {
    ctx.fillText(text, x, y);
  }
}

/**
 * A baseline moved to the device pixel row nearest it, as Chrome draws a
 * line's glyphs (`TextBaseline.conformance.spec.ts`): laid out at a
 * fraction of a pixel, they are drawn on a whole row, and filled at the
 * fraction they blended across two. Only along y, and only under a
 * transform that keeps rows rows (no turn, no skew); a context that
 * reports no transform (a display list, replayed under a camera of its
 * own) is left as layout put it. The WebGPU renderer rounds its glyphs'
 * rows the same way (`WebGPURenderData`).
 */
function onDeviceRow(ctx: Canvas2DContext, y: number): number {
  const m = ctx.getTransform?.();
  if (m === undefined || m.b !== 0 || m.c !== 0 || m.d === 0) {
    return y;
  }
  return (Math.round(m.d * y + m.f) - m.f) / m.d;
}

/** Fills rectangles that came from `textRunBackgrounds` or `textRunDecorations`. */
export function fillTextRects(ctx: Canvas2DContext, rects: readonly TextRunRect[]): void {
  for (const rect of rects) {
    ctx.fillStyle = colorToCss(rect.color);
    const radius = rect.radius ?? 0;
    if (rect.rotation === undefined) {
      if (radius <= 0) {
        ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
      } else {
        ctx.beginPath();
        traceTextRect(ctx, rect.x, rect.y, rect.width, rect.height, radius);
        ctx.fill();
      }
      continue;
    }
    // A stroke of a wavy line: turned about its centre, the way the
    // WebGPU renderer turns the instance.
    ctx.save();
    ctx.translate(rect.x + rect.width / 2, rect.y + rect.height / 2);
    ctx.rotate(rect.rotation);
    if (radius <= 0) {
      ctx.fillRect(-rect.width / 2, -rect.height / 2, rect.width, rect.height);
    } else {
      ctx.beginPath();
      traceTextRect(ctx, -rect.width / 2, -rect.height / 2, rect.width, rect.height, radius);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * A rounded rectangle as a path, by `arcTo` so it needs nothing newer
 * than the renderer already uses. The radius is at most half the
 * shorter side, as a box's is.
 */
function traceTextRect(
  ctx: Canvas2DContext,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2);
  const right = x + width;
  const bottom = y + height;
  ctx.moveTo(x + r, y);
  ctx.arcTo(right, y, right, bottom, r);
  ctx.arcTo(right, bottom, x, bottom, r);
  ctx.arcTo(x, bottom, x, y, r);
  ctx.arcTo(x, y, right, y, r);
  ctx.closePath();
}

/**
 * The paint half of a paragraph's runs: what a renderer needs that the
 * measure request does not carry.
 */
export type SpanPaint = Pick<
  PaintState,
  | 'spans'
  | 'textColor'
  | 'fontSize'
  | 'fontFamily'
  | 'fontWeight'
  | 'letterSpacing'
  | 'wordSpacing'
  | 'fontStyle'
  | 'fontStretch'
  | 'fontVariant'
  | 'fontVariantNumeric'
  | 'fontKerning'
  | 'lang'
  | 'textDecoration'
  | 'textDecorationStyle'
  | 'textDecorationColor'
  | 'linkHover'
>;

/**
 * The rectangles painted behind a paragraph's glyphs: a run's own
 * background, and the wash under the link the pointer is on.
 *
 * A background fills the line box rather than the glyph box, as a CSS
 * inline background does, so two adjacent runs of the same colour read
 * as one band. A run's `backgroundPadding` grows it past that box (or,
 * negative, shrinks it toward the glyphs) and `backgroundRadius` rounds
 * it, which is a tag chip; the hover wash takes the same shape, so a
 * chip that is a link lights up as a chip. Padding is paint only: no
 * glyph or caret position moves for it, and it reaches at most `SPILL`
 * past the run, the furthest a node's paint is redrawn past its box.
 * Each piece of a run is its own shape: a run broken across two lines
 * is two rounded rectangles, as CSS's `box-decoration-break: clone`.
 */
export function textRunBackgrounds(placements: readonly TextLinePlacement[], state: SpanPaint): readonly TextRunRect[] {
  if (state.spans === undefined) {
    return EMPTY_RECTS;
  }
  const rects: TextRunRect[] = [];
  for (const placement of placements) {
    if (placement.runs === undefined) {
      continue;
    }
    const runs = placement.runs;
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i];
      const span = spanOf(state, run.span);
      if (span === undefined) {
        continue;
      }
      // Pieces of one run that touch on a line are one shape: a run a
      // line cuts in two by direction is still one chip.
      let right = run.x + run.width;
      while (i + 1 < runs.length && runs[i + 1].span === run.span && Math.abs(runs[i + 1].x - right) < 0.5) {
        i++;
        right = runs[i].x + runs[i].width;
      }
      const hovered = run.span === state.linkHover && span.link !== undefined;
      if (span.backgroundColor === undefined && !hovered) {
        continue;
      }
      const runWidth = right - run.x;
      const [padX, padY] = backgroundPaddingOf(span.backgroundPadding);
      const width = Math.max(0, runWidth + 2 * padX);
      const height = Math.max(0, placement.height + 2 * padY);
      const radius =
        span.backgroundRadius !== undefined && span.backgroundRadius > 0 ? span.backgroundRadius : undefined;
      const x = run.x + (runWidth - width) / 2;
      const y = placement.y + (placement.height - height) / 2;
      if (span.backgroundColor !== undefined) {
        rects.push({ x, y, width, height, color: span.backgroundColor, radius });
      }
      if (hovered) {
        const color = span.color ?? state.textColor;
        rects.push({
          x,
          y,
          width,
          height,
          color: { r: color.r, g: color.g, b: color.b, a: color.a * LINK_HOVER_ALPHA },
          radius
        });
      }
    }
  }
  return rects;
}

/**
 * The lines drawn with a paragraph: underline and strikethrough, per
 * run where a run asks for them and across the whole paragraph where
 * the node does, each solid, wavy, dotted or dashed, in its own colour.
 *
 * The offsets are a fraction of the font size rather than the font's
 * own underline position, because a canvas font string cannot be asked
 * for that metric and `TextMetrics` does not carry it. They are
 * rounded to whole pixels so a hairline stays a hairline, and computed
 * here rather than in either renderer so the two cannot drift. A styled
 * line is cut into its dots, dashes or strokes here too, as rectangles
 * both renderers already fill.
 *
 * A run's style and colour are its own, else the node's; a colour that
 * neither sets is the run's text colour, else the node's.
 *
 * A link the pointer is on is underlined whether or not it asked to
 * be, which is the hover state a link owes the person using it.
 */
export function textRunDecorations(
  placements: readonly TextLinePlacement[],
  state: SpanPaint,
  device: DecorationDevice | (() => DecorationDevice) = CSS_PIXELS
): readonly TextRunRect[] {
  const paragraphDecoration = state.textDecoration ?? 'none';
  if (paragraphDecoration === 'none' && state.spans === undefined) {
    return EMPTY_RECTS;
  }
  const rects: TextRunRect[] = [];
  // Asked for only when a line is drawn: reading a canvas's font metrics is a call of its own.
  let resolved: DecorationDevice | undefined;
  const onDevice = () => (resolved ??= typeof device === 'function' ? device() : device);
  for (const placement of placements) {
    if (placement.runs === undefined) {
      if (paragraphDecoration !== 'none' && placement.text.length > 0) {
        push(
          rects,
          paragraphDecoration,
          state.textDecorationStyle ?? 'solid',
          placement.x,
          placement.width,
          placement.baselineY,
          state.fontSize,
          state.textDecorationColor ?? state.textColor,
          onDevice()
        );
      }
      continue;
    }
    for (const run of placement.runs) {
      if (run.text.length === 0) {
        continue;
      }
      const span = spanOf(state, run.span);
      const hovered = run.span === state.linkHover && span?.link !== undefined;
      let decoration = span?.textDecoration ?? paragraphDecoration;
      if (hovered && decoration !== 'underline line-through') {
        decoration = decoration === 'line-through' ? 'underline line-through' : 'underline';
      }
      if (decoration === 'none') {
        continue;
      }
      push(
        rects,
        decoration,
        span?.textDecorationStyle ?? state.textDecorationStyle ?? 'solid',
        run.x,
        run.width,
        placement.baselineY,
        span?.fontSize ?? state.fontSize,
        span?.textDecorationColor ?? state.textDecorationColor ?? span?.color ?? state.textColor,
        onDevice()
      );
    }
  }
  return rects;
}

const EMPTY_RECTS: readonly TextRunRect[] = [];

/** A run's background padding across and down, each held to `SPILL` either way. */
function backgroundPaddingOf(padding: UiTextBackgroundPadding | undefined): [number, number] {
  if (padding === undefined) {
    return NO_PADDING;
  }
  const x = typeof padding === 'number' ? padding : (padding.x ?? 0);
  const y = typeof padding === 'number' ? padding : (padding.y ?? 0);
  return [heldPadding(x), heldPadding(y)];
}

const NO_PADDING: [number, number] = [0, 0];

function heldPadding(value: number): number {
  return Number.isFinite(value) ? Math.max(-SPILL, Math.min(SPILL, value)) : 0;
}

function push(
  rects: TextRunRect[],
  decoration: string,
  style: UiTextDecorationStyle,
  x: number,
  width: number,
  baselineY: number,
  fontSize: number,
  color: UiColor,
  device: DecorationDevice
): void {
  // On device pixels, as Chrome draws them (conformance/textExpected.json): from the row the glyphs stand on
  // (the baseline's nearest), a thickness of a tenth of the font's device size, whole pixels; the underline
  // half that below the row, rounded up; the line-through centred a third of the font's ascent above it.
  const size = fontSize * device.scale;
  const row = Math.round(baselineY * device.scale + device.offset);
  const local = (deviceRow: number) => (deviceRow - device.offset) / device.scale;
  const thickness = Math.max(1, Math.floor(size / 10)) / device.scale;
  if (decoration.includes('underline')) {
    pushLine(rects, style, x, width, local(row + Math.ceil(size / 20)), true, thickness, fontSize, color);
  }
  if (decoration.includes('line-through')) {
    const ascent = Math.round(device.ascent * size);
    pushLine(
      rects,
      style,
      x,
      width,
      local(Math.round(row - ascent / 3 - size / 20)),
      false,
      thickness,
      fontSize,
      color
    );
  }
}

/**
 * Where a decoration lands in device pixels: a local y times `scale`
 * plus `offset` is a device row, and `ascent` is the font's ascent per
 * em, which places a line-through. Without a device, CSS pixels.
 */
export interface DecorationDevice {
  readonly scale: number;
  readonly offset: number;
  readonly ascent: number;
}

/** CSS pixels, and an ascent of 0.8 em, the proportional measurer's. */
export const CSS_PIXELS: DecorationDevice = { scale: 1, offset: 0, ascent: 0.8 };

/**
 * The device a canvas draws a paragraph's decorations on: its transform's
 * rows, when it keeps rows rows (scale and translate, as `onDeviceRow`),
 * and the ascent of the paragraph's font as the canvas measures it.
 */
export function canvasDecorationDevice(
  ctx: Canvas2DContext,
  state: Pick<SpanPaint, 'fontSize'>,
  font: string
): DecorationDevice {
  const m = ctx.getTransform?.();
  const rows = m !== undefined && m.b === 0 && m.c === 0 && m.d !== 0;
  ctx.font = font;
  const measured = ctx.measureText('H').fontBoundingBoxAscent;
  const ascent =
    Number.isFinite(measured) && measured > 0 && state.fontSize > 0 ? measured / state.fontSize : CSS_PIXELS.ascent;
  return rows ? { scale: m.d, offset: m.f, ascent } : { scale: 1, offset: 0, ascent };
}

/**
 * One decoration line from `x` to `x + width`, with its top at `top`.
 *
 * The pattern of a dotted, dashed or wavy line is laid from the line's
 * own origin, not from the run's start, so two runs side by side that
 * are both marked continue one pattern rather than each starting its
 * own. A wavy underline hangs from `top`, the solid line's place, so it
 * reaches no higher; a wavy line-through is centred on it.
 */
function pushLine(
  rects: TextRunRect[],
  style: UiTextDecorationStyle,
  x: number,
  width: number,
  top: number,
  under: boolean,
  thickness: number,
  fontSize: number,
  color: UiColor
): void {
  const end = x + width;
  if (width <= 0) {
    return;
  }
  switch (style) {
    case 'dotted': {
      // Round dots one thickness across, a thickness apart, as a
      // browser draws them. Only whole dots: a half dot reads as noise.
      const period = 2 * thickness;
      const radius = thickness >= 2 ? thickness / 2 : undefined;
      for (let at = Math.ceil(x / period) * period; at + thickness <= end + 0.001; at += period) {
        rects.push({ x: at, y: top, width: thickness, height: thickness, color, radius });
      }
      return;
    }
    case 'dashed': {
      const dash = 3 * thickness;
      const period = dash + 2 * thickness;
      for (let at = Math.floor(x / period) * period; at < end; at += period) {
        const from = Math.max(at, x);
        const to = Math.min(at + dash, end);
        if (to > from) {
          rects.push({ x: from, y: top, width: to - from, height: thickness, color });
        }
      }
      return;
    }
    case 'wavy': {
      // A zigzag of strokes between a crest and a trough, each stroke
      // a turned rectangle reaching half a thickness past its ends so
      // the joints close. Each stroke runs at 45 degrees, half a wave
      // wide, and the wave's whole height (strokes included) is about
      // a fifth of the font size, as a browser's spelling mark is.
      const height = Math.max(2 * thickness + 1, Math.round(fontSize * 0.2));
      const half = height - thickness;
      const crest = (under ? top + height / 2 : top + thickness / 2) - half / 2;
      const levelAt = (n: number): number => (n % 2 === 0 ? crest : crest + half);
      for (let n = Math.floor(x / half); n * half < end; n++) {
        const a = n * half;
        const b = a + half;
        const from = Math.max(a, x);
        const to = Math.min(b, end);
        if (to <= from) {
          continue;
        }
        const ya = levelAt(n);
        const yb = levelAt(n + 1);
        const y0 = ya + ((yb - ya) * (from - a)) / half;
        const y1 = ya + ((yb - ya) * (to - a)) / half;
        const run = to - from;
        const length = Math.hypot(run, y1 - y0);
        // Past a joint by half a thickness, so the stroke after it
        // overlaps this one; not past the line's own ends.
        const before = from === a ? thickness / 2 : 0;
        const after = to === b ? thickness / 2 : 0;
        const along = (after - before) / 2;
        const cx = (from + to) / 2 + (along * run) / length;
        const cy = (y0 + y1) / 2 + (along * (y1 - y0)) / length;
        const long = length + before + after;
        rects.push({
          x: cx - long / 2,
          y: cy - thickness / 2,
          width: long,
          height: thickness,
          color,
          rotation: Math.atan2(y1 - y0, run)
        });
      }
      return;
    }
    default:
      rects.push({ x, y: top, width, height: thickness, color });
  }
}

/** The span a run came from, or undefined for text outside every run. */
export function spanOf(state: Pick<PaintState, 'spans'>, index: number): PaintTextSpan | undefined {
  return index < 0 || state.spans === undefined ? undefined : state.spans[index];
}

/** `start` and `end` follow the paragraph's direction; `left` and `right` do not. */
function horizontalOffset(align: string, rtl: boolean, x: number, width: number, lineWidth: number): number {
  if (lineWidth > width) {
    // CSS Text: a line too long for its box is start-aligned whatever
    // `text-align` asks, and overflows at its end edge. A long brand in a
    // narrow centered box that clips shows its first letters, as in a
    // browser, not its middle.
    return rtl ? x + width - lineWidth : x;
  }
  switch (align) {
    case 'center':
      return x + (width - lineWidth) / 2;
    case 'right':
      return x + width - lineWidth;
    case 'left':
      return x;
    case 'end':
      return rtl ? x : x + width - lineWidth;
    default:
      return rtl ? x + width - lineWidth : x;
  }
}

function verticalOffset(align: string, boxHeight: number, contentHeight: number): number {
  switch (align) {
    case 'middle':
      return (boxHeight - contentHeight) / 2;
    case 'bottom':
      return boxHeight - contentHeight;
    default:
      return 0;
  }
}
