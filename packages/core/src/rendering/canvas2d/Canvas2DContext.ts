/**
 * The subset of the Canvas2D API the renderer uses.
 *
 * Both CanvasRenderingContext2D and OffscreenCanvasRenderingContext2D
 * satisfy this structurally; the one-time widening happens at the
 * platform boundary (see CanvasSurface). Keeping this list explicit
 * means the renderer core never names a DOM type.
 */
/**
 * The part of `CanvasGradient` the renderer uses.
 *
 * Named separately so a recording context can satisfy it without
 * fabricating a DOM object, which is the same reason `Canvas2DContext`
 * exists. A real `CanvasGradient` satisfies it structurally.
 */
export interface Canvas2DGradient {
  addColorStop(offset: number, color: string): void;
}

export interface Canvas2DContext {
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  rotate(angle: number): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  /**
   * CSS `letter-spacing`, as a length string.
   *
   * A context property rather than part of the font shorthand, and
   * sticky, so a run that wants none has to say `'0px'` rather than
   * leave it. Optional because a stub context has no reason to carry
   * it; where it is missing, measuring and drawing both do without and
   * still agree with each other.
   */
  letterSpacing?: string;
  /** CSS `word-spacing`: extra space after each space. Sticky and optional, as `letterSpacing` is. */
  wordSpacing?: string;
  /**
   * The width axis, as CSS `font-stretch` keywords. Reaches a variable
   * font's `wdth`, and is the same kind of property `letterSpacing`
   * is: not in the font shorthand, sticky, and optional.
   */
  fontStretch?: string;
  /**
   * Whether the shaper applies the font's kerning pairs. The one font
   * feature a canvas font string can be made to carry.
   */
  fontKerning?: string;
  /**
   * The language glyphs are drawn for, as a BCP 47 tag, or `inherit`
   * for the document's. Picks a font's per-language forms (`locl`):
   * Japanese and Chinese Han characters differ only by it. Sticky and
   * optional like `letterSpacing`; Chrome 136 and Firefox 151 have it,
   * Safari does not yet.
   */
  lang?: string;
  /**
   * The base direction bidi resolves against: which side a neutral
   * character at the end of an Arabic line lands on, and which way a
   * mixed line reads. Set per text draw from the paragraph's
   * `textDirection`. Optional for the same reason `letterSpacing` is.
   */
  direction?: CanvasDirection;
  clearRect(x: number, y: number, width: number, height: number): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  strokeRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void;
  closePath(): void;
  rect(x: number, y: number, width: number, height: number): void;
  clip(): void;
  fill(): void;
  stroke(): void;
  /** Dashes for the strokes after it; an empty list for a solid line. Optional, as a test double may leave it out. */
  setLineDash?(segments: number[]): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  measureText(text: string): TextMetrics;
  /**
   * A `VideoFrame` as well as an `ImageBitmap`: both are
   * `CanvasImageSource`, and the frame is what WebCodecs hands back.
   * Kept to these rather than the whole union because they are the
   * only sources anything in this renderer can produce. The third is a
   * scroll layer: a canvas of the renderer's own holding a scroll
   * container's content (see `ScrollLayers.ts`), which is drawn from
   * where it is rather than turned into a bitmap every frame it moves.
   */
  drawImage(image: ImageBitmap | VideoFrame | OffscreenCanvas, dx: number, dy: number, dw: number, dh: number): void;
  /**
   * The current transform, read to size pre-scaled image copies and to
   * place a scroll layer.
   *
   * Pre-scaled copies ask only the four scaling and skewing terms how
   * many device pixels a box covers. A scroll layer asks the
   * translation too, because it is drawn onto whole device pixels and
   * has to know where, to the fraction, its content would have landed
   * had it been drawn directly. A real context returns a `DOMMatrix`,
   * which satisfies this structurally.
   *
   * Optional, like `letterSpacing`: a recording or stub context has
   * no transform worth reporting. Pre-scaled copies then fall back to
   * the surface's device pixel ratio, which is the right answer for
   * everything but a scaled node, and scroll layers are not used.
   */
  getTransform?(): { a: number; b: number; c: number; d: number; e: number; f: number };

  /**
   * The scaling and skewing terms a shadow is carried through, from a
   * context that keeps no device pixels to report: a display list's, in
   * the list's units. Read by `shadowMatrix` where `getTransform` is
   * not answered, since the renderer places a shadow itself.
   */
  shadowTransform?(): { a: number; b: number; c: number; d: number };

  /**
   * A CSS filter list, read by a backdrop blur. Optional for the reason
   * `PaintContext2D.filter` is: a context without it draws the node with
   * no blur behind it rather than not at all.
   */
  filter?: string;

  createLinearGradient(x0: number, y0: number, x1: number, y1: number): Canvas2DGradient;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): Canvas2DGradient;

  fillStyle: string | Canvas2DGradient | CanvasPattern;
  strokeStyle: string | Canvas2DGradient | CanvasPattern;
  lineWidth: number;
  lineJoin: CanvasLineJoin;
  globalAlpha: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  /**
   * The shadow a fill casts, which is how a `boxShadows` entry is drawn.
   * Unlike everything else here, the offset and blur are in device
   * pixels: the current transform does not apply to them.
   */
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
}
