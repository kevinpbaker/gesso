import type { UiNode } from '../../graph/UiNode';
import { clipBorder, overflowClip } from '../OverflowClip';
import { snapBorderWidth, snapBox, snapsUnder, type SnapBox } from '../PixelSnap';
import { snapScroll } from '../ScrollSnap';
import { SPILL, type DamageRect } from '../FrameDamage';
import { UiNodeType } from '../../graph/UiNodeType';
import { SCROLLBAR_FADE_MS } from '../../layout/LayoutEngine';
import { SCROLLBAR_THICKNESS, scrollbarThumbs } from '../../layout/Scrollbars';
import type { LayoutRecord } from '../../layout/LayoutRecord';
import type { LayoutBox } from '../../layout/LayoutTypes';
import type { TextMeasurer } from '../../layout/TextMeasurer';
import { paintStateOf, createPaintState, computeObjectFitRect, isPaintVisible } from '../PaintState';
import { videoFrameSize } from '../../properties/UiVideo';
import type { TextureSource } from './WebGPUTextureCache';
import { colorToCss } from '../PaintState';
import {
  layoutTextLines,
  linesInBand,
  buildFontString,
  ellipsisClip,
  runFontString,
  spanOf,
  textMeasureRequest,
  textRunBackgrounds,
  textRunDecorations,
  CSS_PIXELS,
  type DecorationDevice
} from '../TextRenderer';
import type { SpanPaint, TextBand, TextLinePlacement, TextRunRect } from '../TextRenderer';
import { spannedRunsFor } from '../../layout/TextMeasurer';
import type { TextMeasureRequest } from '../../layout/TextMeasurer';
import { WebGPUGlyphAtlas, phaseFor } from './WebGPUGlyphAtlas';
import type { GlyphStyle } from './WebGPUGlyphAtlas';
import { GlyphShaper } from './WebGPUGlyphShaper';
import type { MeasureRun } from './WebGPUGlyphShaper';
import { parseColor } from './WebGPUColor';
import type { RgbaColor } from './WebGPUColor';
import {
  borderRadiusIsZero,
  fitBorderRadius,
  offsetBorderRadius,
  uniformBorderRadius,
  type UiBorderRadius
} from '../../properties/UiBorderRadius';
import { gradientPaint, MAX_GRADIENT_STOPS, type ResolvedGradient } from '../../properties/UiGradient';
import { BOX_SHADOW_BLUR_REACH } from '../../properties/UiBoxShadow';
import type { PaintState } from '../PaintState';
import { normalizeColor } from '../../properties/UiColor';
import { borderDashes, squareBorderDashes } from '../../properties/UiBorderStyle';
import {
  flatTurn,
  turnStrips,
  turnsWithPerspective,
  type TurnStrip,
  type UiTransform,
  pivotX,
  pivotY
} from '../../properties/UiTransform';
import { LABEL_PADDING_X, labelOrigin, type OverlayShape } from '../OverlayShapes';
import {
  decorationColor,
  decorationPieces,
  decorationRect,
  hasDecorationPhase,
  type DecorationShape
} from '../Decorations';
import { paintPictures } from '../PaintPicture';
import { layerRegion, opacityNeedsLayer } from '../GroupOpacity';
import { toPhysicalPixels } from './WebGPUSurface';
import { EditableLayout } from '../../editing/EditableLayout';
import { lineIndexForOffset } from '../../editing/TextGeometry';
import { CARET_WIDTH, caretVisibleAt } from '../../editing/UiEditable';
import { paragraphGeometryFrom, selectionRectsIn } from '../../selection/TextSelectionGeometry';
import { indexRange, type ChildIndex } from '../ChildIndex';

/**
 * Primitive instance layout, in floats:
 *
 *   0  pos.xy            absolute layout coordinates of the rectangle
 *   2  size.xy
 *   4  color.rgba
 *   8  radius, opacity, borderWidth   radius: the largest corner, for reading a dump
 *   11 kind               (PrimitiveKind, as a float)
 *   12 transform          3x2 affine, absolute layout → logical screen
 *   18 clipIndex          index into the clip chain, -1 for none
 *   19 gradientIndex      index into the frame's gradients, -1 for none
 *   20 shadow             offsetX, offsetY, spread, the other shape's largest corner
 *   24 radii              top left, top right, bottom right, bottom left
 *   28 other radii        the other shape's corners, in the same order
 *   32 (end)
 *
 * A shadow is two rounded rectangles, the blurred one and the box it
 * is cut by, and an instance describes the first. For an outer shadow
 * the rectangle is the blurred shape grown by the blur's reach
 * (`BOX_SHADOW_BLUR_REACH` × blur), `radius` its corners, `borderWidth`
 * the blur, and the box it must not show under is recovered from the
 * offset and spread, with the box's own radius last. An inset shadow's
 * rectangle is the box, and the hole it is cast from is the box moved
 * by the offset and shrunk by the spread, with the hole's radius last.
 * A dashed border writes its dash, its gap, its dash path's inset and its
 * corners' measured-to-true arc ratio in the four (`borderDashes`), the
 * ratio repeated in the last four, which a border does not read; every
 * other instance writes zeros there.
 */
export const INSTANCE_STRIDE_FLOATS = 32;
export const INSTANCE_STRIDE_BYTES = INSTANCE_STRIDE_FLOATS * 4;

/**
 * Textured instance layout (glyphs and images), in floats:
 *
 *   0  pos.xy
 *   2  size.xy
 *   4  opacity
 *   5  clipIndex
 *   6  transform          3x2
 *   12 uvOrigin.xy        top-left of the sampled region, 0..1
 *   14 uvSize.xy          its extent; (0,0)-(1,1) is the whole texture
 *   16 (end)
 *
 * An image samples its whole texture; a glyph samples its cell in an
 * atlas page, which is what the UV rectangle is here for.
 */
export const TEXTURED_STRIDE_FLOATS = 16;
export const TEXTURED_STRIDE_BYTES = TEXTURED_STRIDE_FLOATS * 4;

/**
 * Clip chain node layout, in floats (five vec4s):
 *
 *   0  rect.xywh          the clipping box in its own layout space
 *   4  radius, parentIndex (-1 at the root), pad, pad   radius: the largest corner
 *   8  inverse a, b, c, d 3x2 affine, logical screen → clip space
 *   12 inverse tx, ty, pad, pad
 *   16 radii              top left, top right, bottom right, bottom left, fitted to rect
 *   20 (end)
 *
 * An instance names its innermost rounded clip; the fragment shader
 * walks parent links to the root, so every rounded ancestor applies.
 */
export const CLIP_STRIDE_FLOATS = 20;
export const CLIP_STRIDE_BYTES = CLIP_STRIDE_FLOATS * 4;
export const NO_CLIP_INDEX = -1;

/**
 * Gradient record layout, in floats (twelve vec4s):
 *
 *   0  kind (0 linear, 1 radial), stopCount, pad, pad
 *   4  linear: the gradient line x0, y0, x1, y1
 *      radial: centre x, centre y, radius, pad
 *   8  up to MAX_GRADIENT_STOPS colours, rgba each
 *   40 their offsets along the gradient, four to a vec4
 *   48 (end)
 *
 * Geometry is in the instance's own coordinates, with the origin at
 * the rectangle's top-left, which is exactly the `localPos` the
 * fragment shader already has. A fill instance names the gradient it
 * is painted with; the record is fixed-size so one buffer holds them
 * all and a stop is a lookup rather than a second indirection. That is
 * what the stop cap buys, and why exceeding it is an error rather than
 * a truncation: see `MAX_GRADIENT_STOPS`.
 */
export const GRADIENT_STRIDE_FLOATS = 48;
export const GRADIENT_STRIDE_BYTES = GRADIENT_STRIDE_FLOATS * 4;
/** Float offset of the first stop colour within a record. */
export const GRADIENT_COLORS_OFFSET = 8;
/** Float offset of the first stop position within a record. */
export const GRADIENT_OFFSETS_OFFSET = 40;
export const NO_GRADIENT_INDEX = -1;

export const enum PrimitiveKind {
  Fill = 0,
  Border = 1,
  /** A `boxShadows` entry outside the box; see the instance layout. */
  Shadow = 2,
  /** A `boxShadows` entry marked `inset`. */
  InsetShadow = 3
}

export const enum CommandKind {
  /** A contiguous range of primitive instances under one scissor. */
  Primitives = 0,
  /** A contiguous range of glyph instances sharing one atlas page. */
  Glyphs = 1,
  /** One textured instance drawn with an image. */
  Image = 2,
  /**
   * Everything until the matching `EndLayer` is drawn into a cleared
   * layer of its own, the start of an opacity group (`GroupOpacity.ts`).
   */
  BeginLayer = 3,
  /** The layer is done, and is blended onto what holds it at the group's opacity. */
  EndLayer = 4,
  /** What is drawn so far under a box, copied out, blurred and drawn back inside it: `backdropBlur`. */
  Backdrop = 5
}

export type Affine = [number, number, number, number, number, number];

export interface ScissorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PrimitiveCommand {
  kind: CommandKind.Primitives;
  /** Inclusive start index in the primitive instance buffer. */
  start: number;
  /** Exclusive end index in the primitive instance buffer. */
  end: number;
  /** Scissor rectangle in physical pixels, or null for the full viewport. */
  scissor: ScissorRect | null;
}

export interface GlyphCommand {
  kind: CommandKind.Glyphs;
  /** Inclusive start index in the textured instance buffer. */
  start: number;
  /** Exclusive end index. */
  end: number;
  /** Atlas page every instance in the range samples. */
  page: number;
  scissor: ScissorRect | null;
  /**
   * Sampled with filtering rather than nearest: the run is drawn under a
   * scale or a turn, so its cells cannot land one to one on the screen's
   * pixels, and nearest sampling made zoomed text blocky.
   */
  smooth: boolean;
}

export interface ImageCommand {
  kind: CommandKind.Image;
  instance: number;
  scissor: ScissorRect | null;
  /** A still, or a video's surface; the texture cache tells them apart. */
  source: TextureSource;
  /**
   * How many device pixels the quad covers, so a still can be uploaded
   * at the size it is drawn rather than the size it was decoded.
   *
   * Under the node's whole transform, not the device pixel ratio alone:
   * a node a morph is scaling covers a different number of pixels every
   * frame, which is the same reason `Canvas2DRenderer.scaledFor` reads
   * the current transform.
   */
  drawWidth: number;
  drawHeight: number;
}

export interface BeginLayerCommand {
  kind: CommandKind.BeginLayer;
  /** Always null: opening a layer draws nothing. */
  scissor: null;
}

export interface EndLayerCommand {
  kind: CommandKind.EndLayer;
  /**
   * The textured instance that blends the layer: a quad over the
   * group's region (`layerRegion`), one texel to a device pixel,
   * carrying the group's opacity and the rounded clip its ancestors
   * set. Null when the region is off the surface and there is nothing
   * to blend.
   */
  instance: number | null;
  /** The ancestors' clip, in physical pixels; null for none. */
  scissor: ScissorRect | null;
  /** A subtree blurred (`blur`): the layer is blurred by this deviation, in device pixels, before it is blended. 0 for none. */
  blur: number;
  /** A subtree turned grey (`grayscale`), from 0 to 1, as it is blended. */
  grayscale: number;
  /** The group's region, in device pixels: what the blur reads and writes. */
  region: ScissorRect;
}

export interface BackdropCommand {
  kind: CommandKind.Backdrop;
  /**
   * The textured instance that draws the blurred copy back: a quad over `region`, one texel to a device pixel, at the
   * node's opacity, clipped to the node's rounded box.
   */
  instance: number;
  /** The ancestors' clip, in physical pixels; null for none. */
  scissor: ScissorRect | null;
  /** The deviation, in device pixels. */
  blur: number;
  /** The box on device pixels, and as far past it as the blur reads: what is copied and blurred. */
  region: ScissorRect;
}

export type RenderCommand =
  | PrimitiveCommand
  | GlyphCommand
  | ImageCommand
  | BeginLayerCommand
  | EndLayerCommand
  | BackdropCommand;

/**
 * One line of text the frame drew, as a whole.
 *
 * The GPU draws glyphs, not runs, so nothing in the pipeline reads
 * this — it is the record of *what text went where*, kept because the
 * question "did this frame draw the right words in the right boxes" is
 * the one parity tests and the profiler ask, and per-glyph instances
 * are a bad place to ask it. Building it is cheaper than the
 * per-run `TextRenderItem` it replaces, which mapped every line.
 */
export interface TextRunDraw {
  text: string;
  /** Canvas font shorthand. */
  font: string;
  /** CSS color string. */
  color: string;
  /** Line start and alphabetic baseline in logical screen pixels. */
  x: number;
  y: number;
  /** Measured line width and line-box height, logical pixels. */
  width: number;
  height: number;
  opacity: number;
  /** Index of the run's first glyph instance. */
  instance: number;
  /** Glyph instances emitted for it; zero when every cluster is blank. */
  glyphs: number;
}

export interface RenderList {
  instanceData: Float32Array;
  instanceCount: number;
  texturedData: Float32Array;
  texturedCount: number;
  /** The frame's rounded clips, CLIP_STRIDE_FLOATS each; see the layout above. */
  clipData: Float32Array;
  clipCount: number;
  /** The frame's gradients, GRADIENT_STRIDE_FLOATS each. */
  gradientData: Float32Array;
  gradientCount: number;
  commands: RenderCommand[];
  /** The lines of text the frame drew, in paint order. */
  textRuns: TextRunDraw[];
  /**
   * Where the frame drew something that follows the clock rather than a
   * property (a video, a caret's field, a scrollbar's thumb), in device
   * pixels: what the next frame draws again. See `FrameDamage.ts`.
   */
  volatile: DamageRect[];
  /**
   * The lifted nodes the walk met and drew over the frame, in the order
   * it met them: what a build culled to part of the surface is given,
   * since its walk may not meet them. Nested ones are not here; they are
   * met again under these.
   */
  lifted: UiNode[];
  /** Every lifted node drawn over the frame, nested ones too. */
  liftedNodes: UiNode[];
  /** Whether a lifted node was drawn at a lift boundary rather than over the frame. */
  boundaryLifted: boolean;
  /**
   * How many blurs the frame draws (`blur` on a subtree, `backdropBlur`): each reads pixels around what it blurs, which
   * a frame drawn in part may not have drawn again, so a frame after one with blurs is drawn whole.
   */
  blurs: number;
}

/** A lifted node held for the top layer, with the opacity and transform it keeps of its ancestors. */
interface LiftedEntry {
  node: UiNode;
  opacity: number;
  ctm: Affine;
}

/**
 * A build of part of the surface, for a frame that draws only its
 * damage (`FrameDamage.ts`): the walk is culled to `cull` rather than to
 * the surface, and `lifted` is drawn over it instead of the lifted nodes
 * it meets, which a culled walk may not reach.
 */
export interface PartialBuild {
  /** What the walk visits, in logical pixels: the damage a `SPILL` wider. */
  cull: CullRect;
  /** The lifted nodes the last whole build drew over the frame (`RenderList.lifted`). */
  lifted: readonly UiNode[];
}

interface CullRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface RenderState {
  opacity: number;
  /**
   * Current transform from absolute layout coordinates to logical
   * screen pixels: ancestors' own transforms, sticky shifts and scroll
   * translations. Children inherit it.
   */
  ctm: Affine;
  /** Current rectangular clip as a physical-pixel scissor. */
  clip: ScissorRect | null;
  /** Innermost rounded clip in the chain, or NO_CLIP_INDEX. */
  rounded: number;
  /**
   * Visible region in the coordinate space children's records use,
   * or null while culling is suspended under a transform or a sticky
   * shift, which move what is drawn away from where records say it is.
   */
  cull: CullRect | null;
}

const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];

const contentBox: LayoutBox = { x: 0, y: 0, width: 0, height: 0 };

/**
 * A growable float buffer for instance data.
 *
 * The builder used to collect instances in a plain `number[]` and
 * convert at the end. That is fine at a few hundred instances and it
 * is not fine at a few thousand: the atlas emits one instance per
 * letter on screen, and both the boxed pushes and the element-by-
 * element conversion showed up as the largest cost in the frame. This
 * writes floats where they are going to live, and the buffer is
 * module-level scratch, like `contentBox` above, because a build
 * is not re-entrant and a per-frame allocation is the thing being
 * avoided.
 */
class FloatBuffer {
  data: Float32Array;
  length = 0;

  constructor(capacity: number) {
    this.data = new Float32Array(capacity);
  }

  reset(): void {
    this.length = 0;
  }

  /** Room for `count` more floats, doubling until there is. */
  ensure(count: number): void {
    const needed = this.length + count;
    if (needed <= this.data.length) {
      return;
    }
    let capacity = this.data.length * 2;
    while (capacity < needed) {
      capacity *= 2;
    }
    const grown = new Float32Array(capacity);
    grown.set(this.data.subarray(0, this.length));
    this.data = grown;
  }

  /** Appends four floats; the clip chain is written a vec4 at a time. */
  push4(a: number, b: number, c: number, d: number): void {
    this.ensure(4);
    const at = this.length;
    this.data[at] = a;
    this.data[at + 1] = b;
    this.data[at + 2] = c;
    this.data[at + 3] = d;
    this.length = at + 4;
  }

  /** A copy of what was written, for the frame to own. */
  take(): Float32Array {
    return this.data.slice(0, this.length);
  }
}

const instanceScratch = new FloatBuffer(INSTANCE_STRIDE_FLOATS * 512);
const texturedScratch = new FloatBuffer(TEXTURED_STRIDE_FLOATS * 2048);
const clipScratch = new FloatBuffer(CLIP_STRIDE_FLOATS * 64);
const gradientScratch = new FloatBuffer(GRADIENT_STRIDE_FLOATS * 16);

/**
 * Everything the builder keeps between frames: the glyph atlas it
 * allocates cells in and the shaper that positions clusters within a
 * line. Both are caches, and both are the renderer's to own — a
 * builder that made its own each frame would rasterise every glyph
 * again on every frame.
 */
export interface RenderTextCache {
  atlas: WebGPUGlyphAtlas;
  shaper: GlyphShaper;
}

/** A cache for one-shot builds — tests, and the first frame. */
export function createTextCache(): RenderTextCache {
  return { atlas: new WebGPUGlyphAtlas(), shaper: new GlyphShaper() };
}

/**
 * Builds a CPU-side render list from the retained UI tree.
 *
 * One ordered command list holds fills, borders, glyphs and images in
 * paint order — background, image, picture, border, decorations, children,
 * text, the decorations marked `after: 'children'`, then the node's
 * scrollbars — exactly as the Canvas2D renderer paints them.
 * Primitive instances are batched into one command until the scissor
 * changes, and glyph instances likewise until the scissor or the atlas
 * page changes; an image is one command, because it binds its own
 * texture.
 *
 * Given a `childIndex` that has observed this frame's changes, a culled
 * build visits only the children of a long list that can reach the cull
 * rectangle (`ChildIndex`); without one every child is tested.
 */
export function buildRenderList(
  root: UiNode,
  layout: { recordFor(node: UiNode): LayoutRecord | undefined; readonly flowVersion?: number },
  measurer: TextMeasurer,
  logicalWidth: number,
  logicalHeight: number,
  dpr: number,
  now: number = typeof performance !== 'undefined' ? performance.now() : Date.now(),
  overlay: readonly OverlayShape[] = [],
  textCache: RenderTextCache = createTextCache(),
  partial: PartialBuild | null = null,
  childIndex: ChildIndex | null = null
): RenderList {
  const indexed = childIndex !== null && childIndex.beginBuild(layout) ? childIndex : null;
  const instanceData = instanceScratch;
  const texturedData = texturedScratch;
  const clipData = clipScratch;
  const gradientData = gradientScratch;
  instanceData.reset();
  texturedData.reset();
  clipData.reset();
  gradientData.reset();
  const commands: RenderCommand[] = [];
  const textRuns: TextRunDraw[] = [];
  const { atlas, shaper } = textCache;

  /** Primitive instances emitted since the last primitive command was closed. */
  let openStart = 0;
  let openScissor: ScissorRect | null = null;

  const state: RenderState = {
    opacity: 1,
    ctm: [...IDENTITY] as Affine,
    clip: null,
    rounded: NO_CLIP_INDEX,
    cull: partial === null ? { x: 0, y: 0, width: logicalWidth, height: logicalHeight } : { ...partial.cull }
  };

  /**
   * The nodes asking for `lift`, met on the walk and drawn after it,
   * with their opacity as a product of everything above them: inside a
   * layer `state.opacity` counts from the layer, and a lifted node is
   * drawn outside the layers it was met in.
   */
  const liftedPass: LiftedEntry[] = [];
  const liftedNodes: UiNode[] = [];
  let boundaryLifted = false;
  let blurs = 0;
  const volatile: DamageRect[] = [];

  /**
   * The opacity each open layer will be blended at, multiplied out from
   * the frame: the last entry is what `state.opacity` is relative to.
   * One entry, 1, while no layer is open.
   */
  const layerOpacities: number[] = [1];
  const physicalWidth = toPhysicalPixels(logicalWidth, dpr);
  const physicalHeight = toPhysicalPixels(logicalHeight, dpr);

  /**
   * Something drawn now that follows the clock: noted where it lands on
   * the surface, a `SPILL` wider, so the next frame draws it again.
   * Always placed, since every instance here carries its transform to
   * the surface, an opacity group's layer included: the layer is the
   * surface's size and drawn at the surface's coordinates.
   */
  function noteVolatile(box: LayoutBox, ctm: Affine): void {
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const px of [box.x - SPILL, box.x + box.width + SPILL]) {
      for (const py of [box.y - SPILL, box.y + box.height + SPILL]) {
        const x = (px * ctm[0] + py * ctm[2] + ctm[4]) * dpr;
        const y = (px * ctm[1] + py * ctm[3] + ctm[5]) * dpr;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    const x = Math.max(0, Math.floor(left));
    const y = Math.max(0, Math.floor(top));
    const width = Math.min(physicalWidth, Math.ceil(right)) - x;
    const height = Math.min(physicalHeight, Math.ceil(bottom)) - y;
    if (width > 0 && height > 0) {
      volatile.push({ x, y, width, height });
    }
  }

  function closePrimitives(): void {
    const end = instanceData.length / INSTANCE_STRIDE_FLOATS;
    if (end > openStart) {
      commands.push({ kind: CommandKind.Primitives, start: openStart, end, scissor: openScissor });
    }
    openStart = end;
  }

  /**
   * A backdrop blur: the box on device pixels, and as far past it as a Gaussian of the radius reads (three deviations),
   * copied, blurred and drawn back as a quad over that region, clipped to the node's rounded box. Off the surface, or
   * under a transform that cannot be undone, nothing.
   */
  function pushBackdrop(
    rec: LayoutRecord,
    box: SnapBox,
    paint: PaintState,
    ctm: Affine,
    opacity: number,
    scissor: ScissorRect | null,
    rounded: number
  ): void {
    const inverse = invertTransform(ctm);
    if (inverse === null) {
      return;
    }
    const blur = paint.backdropBlur * Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2])) * dpr;
    const reach = Math.ceil(blur * 3);
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const px of [rec.x, rec.x + rec.width]) {
      for (const py of [rec.y, rec.y + rec.height]) {
        const x = (px * ctm[0] + py * ctm[2] + ctm[4]) * dpr;
        const y = (px * ctm[1] + py * ctm[3] + ctm[5]) * dpr;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    const x0 = Math.max(0, Math.floor(left) - reach);
    const y0 = Math.max(0, Math.floor(top) - reach);
    const x1 = Math.min(physicalWidth, Math.ceil(right) + reach);
    const y1 = Math.min(physicalHeight, Math.ceil(bottom) + reach);
    if (x1 <= x0 || y1 <= y0) {
      return;
    }
    const clip = clipData.length / CLIP_STRIDE_FLOATS;
    pushClip(clipData, box, paint.borderRadius, rounded, inverse);
    closePrimitives();
    const instance = pushTextured(
      texturedData,
      x0 / dpr,
      y0 / dpr,
      (x1 - x0) / dpr,
      (y1 - y0) / dpr,
      opacity,
      IDENTITY,
      clip,
      {
        u: x0 / physicalWidth,
        v: y0 / physicalHeight,
        uw: (x1 - x0) / physicalWidth,
        vh: (y1 - y0) / physicalHeight
      }
    );
    blurs++;
    commands.push({
      kind: CommandKind.Backdrop,
      instance,
      scissor,
      blur,
      region: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
    });
  }

  function beginPrimitives(scissor: ScissorRect | null): void {
    if (openStart === instanceData.length / INSTANCE_STRIDE_FLOATS) {
      openScissor = scissor;
      return;
    }
    if (!scissorsEqual(openScissor, scissor)) {
      closePrimitives();
      openScissor = scissor;
    }
  }

  /**
   * Emits one glyph instance per inked cluster of every line.
   *
   * The lines are the ones Canvas2D draws, in the coordinate space
   * `originX`/`originY` translates into absolute layout coordinates.
   * Each glyph is snapped so its cell lands on whole physical pixels —
   * the horizontal remainder becomes the atlas's subpixel phase rather
   * than being thrown away — and instances that share an atlas page
   * and a scissor are merged into one command, so a screen of text in
   * one font is one draw call.
   */
  function pushGlyphs(options: {
    lines: readonly TextLinePlacement[];
    font: string;
    color: string;
    fontSize: number;
    measureRun: MeasureRun;
    /** The paragraph's base direction; see `GlyphShaper.shape`. */
    rtl: boolean;
    originX: number;
    originY: number;
    ctm: Affine;
    opacity: number;
    rounded: number;
    scissor: ScissorRect | null;
    /** The paragraph's runs and their colours; absent for text in one style. */
    paint?: SpanPaint;
    /** The request the lines were measured with, for a run's own font. */
    request?: TextMeasureRequest;
    /** One colour for every run, whatever its own: a shadow's. */
    solid?: string;
  }): void {
    const { lines, font, color, fontSize, originX, originY, ctm, scissor, rtl } = options;
    const opacity = options.opacity;
    const rounded = options.rounded;
    // Under a scale or a turn the cells are rasterised at the scale they
    // land at, in steps, and sampled smoothly; at 1:1 they stay at the
    // device ratio and are sampled one texel to one pixel, which is what
    // keeps ordinary text crisp.
    const smooth = !(ctm[0] === 1 && ctm[1] === 0 && ctm[2] === 0 && ctm[3] === 1);
    const ratio = smooth ? dpr * glyphScaleStep(Math.sqrt(Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]))) : dpr;
    // The language is the paragraph's, and every run's: a run has none of its own.
    const lang = options.request?.lang ?? '';
    const style = atlas.styleFor(font, color, fontSize, ratio, rtl, lang);
    // A paragraph with runs draws one piece per run, each in its own
    // font, colour and size, at the x the paragraph measured for it.
    // The atlas is keyed by font and colour already, so a run is a new
    // style and nothing else; the rest of this walk is the one it was.
    const paint = options.paint;
    const spanned = options.request === undefined ? undefined : spannedRunsFor(options.request, measurer);
    let runRequest = options.request;
    const spanMeasure: MeasureRun = run =>
      run.length === 0 || runRequest === undefined ? 0 : measurer.measureRunWidth(run, runRequest);
    for (const line of lines) {
      if (line.text.length === 0) {
        continue;
      }
      const baseline = originY + line.baselineY;
      if (line.runs !== undefined) {
        for (const piece of line.runs) {
          if (piece.text.length === 0) {
            continue;
          }
          if (paint !== undefined && spanned !== undefined) {
            const span = spanOf(paint, piece.span);
            const pieceFont = runFontString(options.request!, span);
            const pieceColor = options.solid ?? colorToCss(span?.color ?? paint.textColor);
            runRequest = spanned.requestAt(piece.start);
            pushPiece(
              piece.text,
              originX + piece.x,
              baseline,
              piece.width,
              line.height,
              pieceFont,
              pieceColor,
              atlas.styleFor(pieceFont, pieceColor, span?.fontSize ?? fontSize, ratio, piece.rtl, lang),
              spanMeasure,
              piece.rtl
            );
          } else {
            // A line of one style cut only where its direction changes.
            pushPiece(
              piece.text,
              originX + piece.x,
              baseline,
              piece.width,
              line.height,
              font,
              color,
              piece.rtl === rtl ? style : atlas.styleFor(font, color, fontSize, ratio, piece.rtl, lang),
              options.measureRun,
              piece.rtl
            );
          }
        }
        continue;
      }
      pushPiece(
        line.text,
        originX + line.x,
        baseline,
        line.width,
        line.height,
        font,
        color,
        style,
        options.measureRun,
        rtl
      );
    }

    /** One stretch of glyphs in one font and colour: a whole line, or a run of one. */
    function pushPiece(
      pieceText: string,
      lineX: number,
      baseline: number,
      width: number,
      height: number,
      pieceFont: string,
      pieceColor: string,
      pieceStyle: GlyphStyle,
      measure: MeasureRun,
      pieceRtl: boolean
    ): void {
      const [runScreenX, runScreenY] = applyTransform(ctm, lineX, baseline);
      const run: TextRunDraw = {
        text: pieceText,
        font: pieceFont,
        color: pieceColor,
        x: runScreenX,
        y: runScreenY,
        width,
        height,
        opacity: options.opacity,
        instance: texturedData.length / TEXTURED_STRIDE_FLOATS,
        glyphs: 0
      };
      textRuns.push(run);

      for (const cluster of shaper.shape(pieceText, pieceFont, width, measure, pieceRtl)) {
        if (cluster.blank) {
          continue;
        }
        const penX = lineX + cluster.x;
        // Inlined rather than via applyTransform: this loop runs once
        // per letter on screen, and a returned pair would be an
        // allocation per letter per frame.
        const screenX = penX * ctm[0] + baseline * ctm[2] + ctm[4];
        const screenY = penX * ctm[1] + baseline * ctm[3] + ctm[5];
        const physicalX = screenX * dpr;
        const wholeX = Math.floor(physicalX);
        const slot = atlas.slotFor(pieceStyle, cluster.text, cluster.advance, phaseFor(physicalX - wholeX));
        if (slot === null) {
          continue;
        }
        closePrimitives();
        // Shifting the translation rather than the rectangle keeps the
        // instance in layout coordinates, as every other instance is,
        // and lands the cell on whole physical pixels.
        const instance = pushTextured(
          texturedData,
          penX + slot.offsetX,
          baseline + slot.offsetY,
          slot.width,
          slot.height,
          opacity,
          ctm,
          rounded,
          slot,
          wholeX / dpr - screenX,
          Math.round(screenY * dpr) / dpr - screenY
        );
        const last = commands[commands.length - 1];
        if (
          last !== undefined &&
          last.kind === CommandKind.Glyphs &&
          last.page === slot.page &&
          last.smooth === smooth &&
          last.end === instance &&
          scissorsEqual(last.scissor, scissor)
        ) {
          last.end = instance + 1;
        } else {
          commands.push({
            kind: CommandKind.Glyphs,
            start: instance,
            end: instance + 1,
            page: slot.page,
            scissor,
            smooth
          });
        }
        run.glyphs++;
      }
    }
  }

  function intersectsCull(cull: CullRect, x: number, y: number, width: number, height: number): boolean {
    if (cull.width <= 0 || cull.height <= 0) {
      return false;
    }
    return x < cull.x + cull.width && cull.x < x + width && y < cull.y + cull.height && cull.y < y + height;
  }

  function visitChildren(node: UiNode, order: readonly UiNode[] | null): void {
    const cull = state.cull;
    if (indexed !== null && cull !== null) {
      const index = indexed.indexFor(node, order, layout);
      if (index !== null) {
        // Only the children that can reach the cull; the rest `visit` would cull unseen.
        const children = index.children;
        const [first, end] = cull.width <= 0 || cull.height <= 0 ? [0, 0] : indexRange(index, cull.y, cull.height);
        indexed.skipped += children.length - (end - first);
        for (let i = first; i < end; i++) {
          visit(children[i]!);
        }
        return;
      }
    }
    if (order !== null) {
      // zIndex reordered these children; fragments are already expanded.
      for (const child of order) {
        visit(child);
      }
      return;
    }
    let child = node.firstChild;
    while (child !== null) {
      if (child.type === UiNodeType.Fragment) {
        // Fragments are transparent anchors with no record of their own.
        visitChildren(child, null);
      } else {
        visit(child);
      }
      child = child.nextSibling;
    }
  }

  /** The node drawn a strip at a time now, and its strip (`visitTurned`); null while none is. */
  let turning: { readonly node: UiNode; readonly strip: TurnStrip } | null = null;

  /**
   * A node turned in depth with a perspective, drawn as its strips, as
   * Canvas2D draws it: the whole node once per strip, each cut to its
   * columns by a clip in the chain, and placed where the turn draws them.
   * An instance's transform is affine and a perspective is not; within a
   * strip it nearly is.
   */
  function visitTurned(
    node: UiNode,
    rec: LayoutRecord,
    transform: UiTransform,
    sticky: boolean,
    lifted: boolean
  ): void {
    const baseCtm = sticky ? translateTransform(state.ctm, rec.stickyOffsetX, rec.stickyOffsetY) : state.ctm;
    // The node's transform with no turn: the space its strips are cut in, about the pivot.
    const flat = multiplyTransform(baseCtm, buildOwnTransform(rec, { ...transform, rotateY: 0 }));
    const inverse = invertTransform(flat);
    if (inverse === null) {
      return;
    }
    const originX = rec.x + pivotX(transform, rec.width);
    const originY = rec.y + pivotY(transform, rec.height);
    const pixelsPerUnit = Math.hypot(flat[0], flat[1]) * dpr;
    const outer = turning;
    const outerRounded = state.rounded;
    try {
      for (const strip of turnStrips(transform, rec.extentMinX - originX, rec.extentMaxX - originX, pixelsPerUnit)) {
        state.rounded = clipData.length / CLIP_STRIDE_FLOATS;
        const band = {
          x: originX + strip.x0,
          y: originY - TURN_REACH,
          width: strip.x1 - strip.x0,
          height: 2 * TURN_REACH
        };
        pushClip(clipData, band, SQUARE, outerRounded, inverse);
        turning = { node, strip };
        visit(node, lifted);
      }
    } finally {
      turning = outer;
      state.rounded = outerRounded;
    }
  }

  function visit(node: UiNode, lifted = false): void {
    const rec = layout.recordFor(node);
    if (rec === undefined) {
      return;
    }

    // Visibility from its own two properties rather than from the paint
    // state, and the cull test from the record alone, so that a node
    // this walk is about to discard never pays for the twenty-five or so
    // property resolutions the full state costs. A long list culls most
    // of what it walks, which is where that adds up.
    if (!isPaintVisible(node)) {
      return;
    }

    if (rec.lifted && !lifted) {
      // Held for the top layer, with the two things a lifted node keeps
      // of its ancestors: their accumulated transform, so it is drawn
      // where it belongs and scrolls with what it belongs to, and their
      // opacity. Their clips are exactly what it is escaping. Captured
      // before the cull test, because a lifted node is nearly always
      // somewhere its record box is not.
      liftedPass.push({ node, opacity: state.opacity * layerOpacities[layerOpacities.length - 1], ctm: state.ctm });
      return;
    }

    const sticky = rec.stickyOffsetX !== 0 || rec.stickyOffsetY !== 0;
    // By where its subtree may paint, not its own box: a node that
    // doesn't clip lets an absolute child stand anywhere.
    if (
      state.cull !== null &&
      !intersectsCull(
        state.cull,
        rec.extentMinX + rec.stickyOffsetX,
        rec.extentMinY + rec.stickyOffsetY,
        rec.extentMaxX - rec.extentMinX,
        rec.extentMaxY - rec.extentMinY
      )
    ) {
      return;
    }

    const paint = paintStateOf(node);
    if (paint.hasTransform && turning?.node !== node && turnsWithPerspective(paint.transform)) {
      visitTurned(node, rec, { ...paint.transform }, sticky, lifted);
      return;
    }
    // An opacity group that paints more than once is drawn into a layer
    // of its own and blended once (`GroupOpacity.ts`). Inside it the
    // subtree draws at full strength and under none of its ancestors'
    // clips, as Canvas2D draws it into an offscreen canvas: those clips,
    // and the opacity, apply when the layer is blended.
    // A subtree blurred is drawn into a layer too, blurred as it is blended.
    // And one turned grey, as it is blended.
    const layered =
      (paint.opacity < 1 && opacityNeedsLayer(node, rec, paint, layout)) ||
      paint.subtreeBlur > 0 ||
      paint.grayscale > 0;
    const opacity = paint.opacity;
    const outerOpacity = state.opacity;
    const outerClip = state.clip;
    const outerRounded = state.rounded;
    const effectiveOpacity = layered ? 1 : state.opacity * paint.opacity;
    // A sticky node (and its children) is shifted to its scroll
    // container's edge; the record keeps the flow position.
    const baseCtm = sticky ? translateTransform(state.ctm, rec.stickyOffsetX, rec.stickyOffsetY) : state.ctm;
    const nodeCtm = paint.hasTransform
      ? multiplyTransform(
          baseCtm,
          turning?.node === node
            ? stripTransform(rec, paint.transform, turning.strip)
            : buildOwnTransform(rec, paint.transform)
        )
      : baseCtm;
    // The node's box on device pixels, as Canvas2D snaps it; see
    // `PixelSnap.ts`. Read by the clip, background and border below,
    // all before the walk reaches the children that reuse the scratch.
    const snapped = snapsUnder(nodeCtm[0] * dpr, nodeCtm[1], nodeCtm[2], nodeCtm[3] * dpr, dpr);
    const box: SnapBox = snapped ? snapBox(rec, dpr, nodeCtm[4] * dpr, nodeCtm[5] * dpr, snapScratch) : rec;
    // The region is the one Canvas2D sizes its layer to. The texture
    // here is the surface's size, which costs a GPU nothing to clear,
    // so only the blend is cut to it.
    const region = layered
      ? layerRegion(
          node,
          rec,
          {
            a: nodeCtm[0] * dpr,
            b: nodeCtm[1] * dpr,
            c: nodeCtm[2] * dpr,
            d: nodeCtm[3] * dpr,
            e: nodeCtm[4] * dpr,
            f: nodeCtm[5] * dpr
          },
          layout,
          physicalWidth,
          physicalHeight,
          dpr
        )
      : null;
    if (paint.backdropBlur > 0) {
      // Before a layer opens, as Canvas2D draws it: what lies behind is what holds the layer.
      pushBackdrop(rec, box, paint, nodeCtm, outerOpacity * opacity, outerClip, outerRounded);
    }
    if (layered) {
      closePrimitives();
      commands.push({ kind: CommandKind.BeginLayer, scissor: null });
      layerOpacities.push(layerOpacities[layerOpacities.length - 1] * outerOpacity * opacity);
      state.opacity = 1;
      state.clip = null;
      state.rounded = NO_CLIP_INDEX;
    }
    // The node's own background, image, border and scrollbars are
    // clipped by its ancestors, as Canvas2D paints them outside the
    // node's own clip; children and the node's own text go under it.
    const ownScissor = state.clip;
    const ownRounded = state.rounded;

    // Clipping (overflow hidden/scroll/auto, ScrollView). The rectangle
    // becomes a scissor; a corner radius becomes the rounded clip the
    // shader evaluates for every descendant instance.
    let nextClip = state.clip;
    let nextRounded = state.rounded;
    if (rec.clips) {
      // The clip lives in the container's own (pre-scroll) space, so it
      // is transformed by the container's CTM, not the scrolled one its
      // children inherit.
      // Inside the border, as CSS clips to the padding box, so the
      // border painted under the children shows (`overflowClip`).
      const clip = overflowClip(
        box,
        paint.borderRadius,
        clipBorder(node, paint, snapped ? snapBorderWidth(paint.borderWidth, dpr) : paint.borderWidth)
      );
      const viewportScissor = logicalClipToScissor(clip, nodeCtm, logicalWidth, logicalHeight, dpr);
      nextClip =
        viewportScissor === null
          ? emptyScissor()
          : state.clip === null
            ? viewportScissor
            : intersectScissors(state.clip, viewportScissor);
      if (!borderRadiusIsZero(clip.radius)) {
        const inverse = invertTransform(nodeCtm);
        if (inverse !== null) {
          // A new node in the chain whose parent is the enclosing rounded
          // clip, so descendants are tested against both.
          nextRounded = clipData.length / CLIP_STRIDE_FLOATS;
          pushClip(clipData, clip, clip.radius, state.rounded, inverse);
        }
      }
    }

    const contentScissor = nextClip;
    const contentRounded = nextRounded;

    // Outer shadows, under everything the node paints, and inset ones
    // over its background; both as Canvas2D paints them.
    if (paint.boxShadows.length > 0) {
      beginPrimitives(ownScissor);
      pushShadows(instanceData, rec, paint, effectiveOpacity, nodeCtm, ownRounded, false);
    }

    // Background fill.
    if (paint.backgroundColor !== undefined) {
      const color = parseColor(paint.backgroundColor);
      if (color !== undefined) {
        beginPrimitives(ownScissor);
        pushInstance(
          instanceData,
          box.x,
          box.y,
          box.width,
          box.height,
          color,
          fitBorderRadius(paint.borderRadius, box.width, box.height),
          effectiveOpacity,
          0,
          PrimitiveKind.Fill,
          nodeCtm,
          ownRounded
        );
      }
    }

    // Background gradient, over the colour and under the image, where
    // CSS paints a `background-image`. It is an ordinary fill instance
    // naming a record in the frame's gradient buffer; the fragment
    // shader evaluates the ramp at each pixel's place in the box, so
    // the same instance carries the same rounded corners and the same
    // clip chain as a flat one.
    if (paint.backgroundGradient !== undefined) {
      const index = pushGradient(gradientData, paint.backgroundGradient, rec.width, rec.height);
      if (index !== NO_GRADIENT_INDEX) {
        beginPrimitives(ownScissor);
        // The instance's colour is unread when it names a gradient; the
        // first stop makes a dumped instance buffer legible.
        const first = paint.backgroundGradient.stops[0].color;
        pushInstance(
          instanceData,
          box.x,
          box.y,
          box.width,
          box.height,
          first,
          fitBorderRadius(paint.borderRadius, box.width, box.height),
          effectiveOpacity,
          0,
          PrimitiveKind.Fill,
          nodeCtm,
          ownRounded,
          index
        );
      }
    }

    if (paint.boxShadows.length > 0) {
      beginPrimitives(ownScissor);
      pushShadows(instanceData, rec, paint, effectiveOpacity, nodeCtm, ownRounded, true);
    }

    // Background image, fitted into the box and clipped to it as CSS
    // clips `object-fit`: `cover` and `none` overflow the box, and only
    // the box shows. The box is a scissor, plus a clip-chain node when
    // it has a radius.
    // A video draws through the same path as a still — same fit, same
    // clip, same textured quad — and wins on a node that has both.
    const textureSource: TextureSource | undefined =
      paint.video !== undefined && paint.video.frame !== null ? paint.video : paint.image;
    if (paint.video !== undefined) {
      // A new frame arrives on the same surface object, so nothing
      // about it is dirtied; see `UiVideo.ts`.
      noteVolatile(rec, nodeCtm);
    }
    if (textureSource !== undefined) {
      const sourceSize =
        paint.video !== undefined && paint.video.frame !== null
          ? videoFrameSize(paint.video)
          : { width: paint.image!.width, height: paint.image!.height };
      const fitted = computeObjectFitRect(
        paint.objectFit,
        sourceSize.width,
        sourceSize.height,
        rec,
        paint.objectPosition
      );
      if (fitted.width > 0 && fitted.height > 0) {
        // Asked of layout, before the edges move, as Canvas2D asks it.
        const overflows =
          fitted.x < rec.x ||
          fitted.y < rec.y ||
          fitted.x + fitted.width > rec.x + rec.width ||
          fitted.y + fitted.height > rec.y + rec.height;
        // On whole device pixels, as the box is; see `PixelSnap.ts`.
        const rect = snapped
          ? snapBox(fitted, dpr, nodeCtm[4] * dpr, nodeCtm[5] * dpr, { x: 0, y: 0, width: 0, height: 0 })
          : fitted;
        const rounded = !borderRadiusIsZero(paint.borderRadius);
        let imageScissor = ownScissor;
        let imageRounded = ownRounded;
        if (overflows || rounded) {
          const boxScissor = logicalClipToScissor(rec, nodeCtm, logicalWidth, logicalHeight, dpr);
          imageScissor =
            boxScissor === null
              ? emptyScissor()
              : ownScissor === null
                ? boxScissor
                : intersectScissors(ownScissor, boxScissor);
        }
        if (rounded) {
          const inverse = invertTransform(nodeCtm);
          if (inverse !== null) {
            imageRounded = clipData.length / CLIP_STRIDE_FLOATS;
            pushClip(clipData, box, paint.borderRadius, ownRounded, inverse);
          }
        }
        closePrimitives();
        const instance = pushTextured(
          texturedData,
          rect.x,
          rect.y,
          rect.width,
          rect.height,
          effectiveOpacity,
          nodeCtm,
          imageRounded,
          FULL_TEXTURE
        );
        // The quad's size in device pixels, from the node's transform.
        // `nodeCtm` is a 2x3 in column-major order, so the two column
        // lengths are the axis scales.
        const scaleX = Math.hypot(nodeCtm[0], nodeCtm[1]) * dpr;
        const scaleY = Math.hypot(nodeCtm[2], nodeCtm[3]) * dpr;
        commands.push({
          kind: CommandKind.Image,
          instance,
          scissor: imageScissor,
          source: textureSource,
          drawWidth: rect.width * scaleX,
          drawHeight: rect.height * scaleY
        });
      }
    }

    /**
     * A painted node's picture: one textured quad the size of the box,
     * where the Canvas2D backend puts its one `drawImage`.
     *
     * The bitmap is the same object that backend draws, from the same
     * cache, so the two cannot disagree about what a painter drew.
     * What remains for the parity gate to check is what a backend
     * could still get wrong on its own: the box, the place in paint
     * order, the clip and the opacity. See `PaintPicture.ts`.
     */
    if (node.type === UiNodeType.Paint) {
      const picture = paintPictures.pictureFor(node, rec, dpr);
      if (picture !== undefined) {
        closePrimitives();
        // On whole device pixels, as the box and an image are, and as
        // Canvas2D draws the same picture (`PaintPicture.ts` place).
        const instance = pushTextured(
          texturedData,
          box.x,
          box.y,
          box.width,
          box.height,
          effectiveOpacity,
          nodeCtm,
          ownRounded,
          FULL_TEXTURE
        );
        commands.push({
          kind: CommandKind.Image,
          instance,
          scissor: ownScissor,
          source: picture,
          // The picture was rasterised at about this size, so the
          // texture cache has nothing to gain by copying it smaller.
          drawWidth: box.width * dpr,
          drawHeight: box.height * dpr
        });
      }
    }

    // Border stroke.
    if (paint.borderWidth > 0 && paint.borderColor !== undefined) {
      const color = parseColor(paint.borderColor);
      const borderWidth = snapped ? snapBorderWidth(paint.borderWidth, dpr) : paint.borderWidth;
      const corners = fitBorderRadius(paint.borderRadius, box.width, box.height);
      const dashed = paint.borderStyle === 'dashed';
      // Device pixels to a unit here, which Chrome fits a dashed border's dashes in.
      const deviceScale = dpr * Math.hypot(nodeCtm[0], nodeCtm[1]);
      const square = borderRadiusIsZero(corners);
      const dashes = dashed && !square ? borderDashes(box.width, box.height, corners, borderWidth, deviceScale) : null;
      if (color !== undefined && dashed && square) {
        // Each side on its own, as Chrome dashes a square box (`squareBorderDashes`): its dashes as fills.
        beginPrimitives(ownScissor);
        for (const piece of squareBorderDashes(box.width, box.height, borderWidth, deviceScale)) {
          pushInstance(
            instanceData,
            box.x + piece.x,
            box.y + piece.y,
            piece.width,
            piece.height,
            color,
            0,
            effectiveOpacity,
            0,
            PrimitiveKind.Fill,
            nodeCtm,
            ownRounded
          );
        }
      } else if (color !== undefined) {
        beginPrimitives(ownScissor);
        pushInstance(
          instanceData,
          box.x,
          box.y,
          box.width,
          box.height,
          color,
          corners,
          effectiveOpacity,
          borderWidth,
          PrimitiveKind.Border,
          nodeCtm,
          ownRounded,
          NO_GRADIENT_INDEX,
          // A dashed border's dash, gap, the dash path's inset and its corners' measure, in the shadow's slots a
          // border leaves empty (`borderDashes`).
          dashes?.dash ?? 0,
          dashes?.gap ?? 0,
          dashes?.inset ?? 0,
          dashes?.arcRatio ?? 0
        );
      }
    }

    /**
     * The node's modifier decorations, as fill and border instances at
     * the node's own place in paint order.
     *
     * Under `ownScissor` / `ownRounded` — its ancestors' clips — and
     * not under its own, exactly where the background and border go,
     * because a ring with an outset lies entirely outside the box that
     * would clip it. The rectangle and the colour come from
     * `Decorations.ts`, which is the same arithmetic Canvas2D uses.
     */
    const pushDecorations = (shapes: readonly DecorationShape[], after: boolean): void => {
      const nodeRadius = paint.borderRadius;
      for (const shape of shapes) {
        if ((shape.after === 'children') !== after) {
          continue;
        }
        const resolved = decorationColor(node, shape);
        const color = resolved === undefined ? undefined : parseColor(resolved);
        if (color === undefined) {
          continue;
        }
        const laid = decorationRect(shape, rec, nodeRadius);
        // On whole device pixels, as the box and its border are, and its
        // band a whole number of them; the same rule Canvas2D follows.
        const rect = snapped ? snapBox(laid, dpr, nodeCtm[4] * dpr, nodeCtm[5] * dpr, { ...laid }) : laid;
        if (rect.width <= 0 || rect.height <= 0) {
          continue;
        }
        if (shape.kind === 'stroke' && shape.lineWidth <= 0) {
          continue;
        }
        const lineWidth =
          shape.kind !== 'stroke' ? 0 : snapped ? snapBorderWidth(shape.lineWidth, dpr) : shape.lineWidth;
        // Cut to the node's own box and corners when it asks: its box as a
        // scissor, and its corners as a rounded clip, as an image is cut.
        let scissor = ownScissor;
        let rounded = ownRounded;
        if (shape.clip === 'node') {
          const boxScissor = logicalClipToScissor(rec, nodeCtm, logicalWidth, logicalHeight, dpr);
          scissor =
            boxScissor === null
              ? emptyScissor()
              : ownScissor === null
                ? boxScissor
                : intersectScissors(ownScissor, boxScissor);
          const inverse = borderRadiusIsZero(paint.borderRadius) ? null : invertTransform(nodeCtm);
          if (inverse !== null) {
            const own = snapped
              ? snapBox(rec, dpr, nodeCtm[4] * dpr, nodeCtm[5] * dpr, { x: 0, y: 0, width: 0, height: 0 })
              : rec;
            rounded = clipData.length / CLIP_STRIDE_FLOATS;
            pushClip(clipData, own, paint.borderRadius, ownRounded, inverse);
          }
        }
        beginPrimitives(scissor);
        for (const piece of decorationPieces(shape, rect)) {
          pushInstance(
            instanceData,
            piece.x,
            piece.y,
            piece.width,
            piece.height,
            color,
            fitBorderRadius(piece.corners, piece.width, piece.height),
            effectiveOpacity,
            lineWidth,
            shape.kind === 'stroke' ? PrimitiveKind.Border : PrimitiveKind.Fill,
            nodeCtm,
            rounded
          );
        }
      }
    };

    const decorations = node.decorations;
    if (decorations !== null && hasDecorationPhase(decorations, false)) {
      pushDecorations(decorations, false);
    }

    // Captured before children reuse the shared scratch below. An
    // editable always has foreground work: its caret and placeholder.
    const hasText = paint.editor !== undefined || (paint.text !== undefined && paint.text.length > 0);

    // Children. A boundary drains whatever they lifted once they are
    // done, so `lift` reaches the top of this subtree and no further.
    let liftedFrom = liftedPass.length;
    if (node.hasChildren()) {
      const saved: RenderState = {
        opacity: state.opacity,
        ctm: state.ctm,
        clip: state.clip,
        rounded: state.rounded,
        cull: state.cull
      };
      state.opacity = effectiveOpacity;
      state.ctm = nodeCtm;
      state.clip = nextClip;
      state.rounded = nextRounded;
      if (rec.clips && state.cull !== null) {
        state.cull = pushCull(state.cull, rec);
      }
      if (paint.hasTransform || sticky) {
        // Culling works in record coordinates; a transform or a sticky
        // shift moves what is drawn away from them.
        state.cull = null;
      }
      // Scroll containers translate their content by the scroll offset.
      if (rec.scrollable) {
        state.ctm = translateTransform(state.ctm, -snapScroll(rec.scrollX, dpr), -snapScroll(rec.scrollY, dpr));
      }

      liftedFrom = liftedPass.length;
      visitChildren(node, rec.paintOrder);

      state.opacity = saved.opacity;
      state.ctm = saved.ctm;
      state.clip = saved.clip;
      state.rounded = saved.rounded;
      state.cull = saved.cull;
    }

    // Foreground text, after children as Canvas2D paints it, from the
    // node's own cached style, which its children's did not overwrite.
    if (hasText) {
      const text = paintStateOf(node);
      contentBox.x = 0;
      contentBox.y = 0;
      contentBox.width = Math.max(0, rec.width - rec.paddingLeft - rec.paddingRight);
      contentBox.height = Math.max(0, rec.height - rec.paddingTop - rec.paddingBottom);
      // A field scrolls its own text inside its box, as Canvas2D paints
      // it; the offset is zero for every other kind of text.
      const offsetX = rec.x + rec.paddingLeft - rec.scrollX;
      const offsetY = rec.y + rec.paddingTop - rec.scrollY;

      // The lines that show, as Canvas2D draws them, in the content box's
      // coordinates. Under a transform what shows is not known: all of them.
      let band: TextBand | null = null;
      if (state.cull !== null && !paint.hasTransform && !sticky) {
        const seen = rec.clips ? pushCull(state.cull, rec) : state.cull;
        band = { top: seen.y - (rec.clips ? rec.scrollY : 0) - offsetY, height: seen.height };
      }

      const font = buildFontString(text);
      // Prefix widths come from the measurer that produced the lines,
      // so cluster positions and the line width agree exactly. The
      // request's font is all `measureRunWidth` reads of it.
      const measureRequest = textMeasureRequest(text.text ?? '', text, contentBox);
      // Its decorations on device rows, as Canvas2D draws them (TextRenderer.ts `push`), when the transform keeps rows rows.
      const ctm = state.ctm;
      const rows = ctm[1] === 0 && ctm[2] === 0 && ctm[3] !== 0;
      const decorationDevice: DecorationDevice = {
        scale: rows ? ctm[3] * dpr : 1,
        offset: rows ? (offsetY * ctm[3] + ctm[5]) * dpr : 0,
        ascent: (measurer.fontMetrics?.(measureRequest).ascent ?? 0) / text.fontSize || CSS_PIXELS.ascent
      };
      const measureRun: MeasureRun = run => (run.length === 0 ? 0 : measurer.measureRunWidth(run, measureRequest));

      /** What cuts the text: the node's clip, and an ellipsised line's own box when it does not fit. */
      let textScissor = contentScissor;

      /** One run of placed lines, in content-box coordinates. */
      const pushTextRun = (lines: readonly TextLinePlacement[], color: string): void => {
        pushGlyphs({
          lines,
          font,
          color,
          fontSize: text.fontSize,
          measureRun,
          rtl: text.rtl,
          originX: offsetX,
          originY: offsetY,
          ctm: nodeCtm,
          opacity: effectiveOpacity,
          rounded: contentRounded,
          scissor: textScissor,
          paint: text.spans === undefined ? undefined : text,
          request: measureRequest
        });
      };

      /**
       * The paragraph's shadows (`textShadows`), as Canvas2D draws them
       * (`drawTextShadows`): under the text, the last first, each the
       * glyphs and decorations moved by its offset in the shadow's
       * colour. A blurred one is drawn into a layer of its own and
       * blurred as it is blended, by half its radius, as CSS blurs it.
       */
      const pushTextShadows = (lines: readonly TextLinePlacement[]): void => {
        const shadows = text.textShadows;
        if (shadows.length === 0 || lines.length === 0) {
          return;
        }
        const scale = Math.sqrt(Math.abs(nodeCtm[0] * nodeCtm[3] - nodeCtm[1] * nodeCtm[2]));
        const decorations = textRunDecorations(lines, text, decorationDevice);
        for (let i = shadows.length - 1; i >= 0; i--) {
          const shadow = shadows[i]!;
          if (shadow.color.a <= 0) {
            continue;
          }
          const blur = (Math.max(0, shadow.blurRadius) / 2) * scale * dpr;
          const region = blur > 0 ? shadowRegion(lines, shadow.offsetX, shadow.offsetY, blur) : null;
          if (blur > 0 && region === null) {
            continue;
          }
          if (region !== null) {
            closePrimitives();
            commands.push({ kind: CommandKind.BeginLayer, scissor: null });
          }
          const opacity = region === null ? effectiveOpacity : 1;
          const scissor = region === null ? textScissor : null;
          const rounded = region === null ? contentRounded : NO_CLIP_INDEX;
          pushGlyphs({
            lines,
            font,
            color: colorToCss(shadow.color),
            fontSize: text.fontSize,
            measureRun,
            rtl: text.rtl,
            originX: offsetX + shadow.offsetX,
            originY: offsetY + shadow.offsetY,
            ctm: nodeCtm,
            opacity,
            rounded,
            scissor,
            paint: text.spans === undefined ? undefined : text,
            request: measureRequest,
            solid: colorToCss(shadow.color)
          });
          for (const rect of decorations) {
            if (rect.rotation !== undefined) {
              continue;
            }
            beginPrimitives(scissor);
            pushInstance(
              instanceData,
              offsetX + shadow.offsetX + rect.x,
              offsetY + shadow.offsetY + rect.y,
              rect.width,
              rect.height,
              shadow.color,
              rect.radius ?? 0,
              opacity,
              0,
              PrimitiveKind.Fill,
              nodeCtm,
              rounded
            );
          }
          if (region !== null) {
            closePrimitives();
            const instance = pushTextured(
              texturedData,
              region.x / dpr,
              region.y / dpr,
              region.width / dpr,
              region.height / dpr,
              effectiveOpacity,
              IDENTITY,
              contentRounded,
              {
                u: region.x / physicalWidth,
                v: region.y / physicalHeight,
                uw: region.width / physicalWidth,
                vh: region.height / physicalHeight
              }
            );
            blurs++;
            commands.push({
              kind: CommandKind.EndLayer,
              instance,
              scissor: textScissor,
              blur,
              grayscale: 0,
              region
            });
          }
        }
      };

      /**
       * Where a blurred shadow of `lines` lands, in device pixels: the
       * lines' boxes, a line's height past each end for glyphs that
       * overhang, moved by the offset and grown by three deviations.
       * Null when that is off the surface.
       */
      const shadowRegion = (
        lines: readonly TextLinePlacement[],
        dx: number,
        dy: number,
        blur: number
      ): ScissorRect | null => {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const line of lines) {
          const x0 = offsetX + dx + line.x - line.height;
          const x1 = offsetX + dx + line.x + line.width + line.height;
          const y0 = offsetY + dy + line.y - line.height / 2;
          const y1 = offsetY + dy + line.y + line.height * 1.5;
          for (const [px, py] of [
            [x0, y0],
            [x1, y0],
            [x0, y1],
            [x1, y1]
          ] as const) {
            const sx = (px * nodeCtm[0] + py * nodeCtm[2] + nodeCtm[4]) * dpr;
            const sy = (px * nodeCtm[1] + py * nodeCtm[3] + nodeCtm[5]) * dpr;
            minX = Math.min(minX, sx);
            minY = Math.min(minY, sy);
            maxX = Math.max(maxX, sx);
            maxY = Math.max(maxY, sy);
          }
        }
        const reach = Math.ceil(blur * 3) + 1;
        const left = Math.max(0, Math.floor(minX) - reach);
        const top = Math.max(0, Math.floor(minY) - reach);
        const right = Math.min(physicalWidth, Math.ceil(maxX) + reach);
        const bottom = Math.min(physicalHeight, Math.ceil(maxY) + reach);
        return right <= left || bottom <= top ? null : { x: left, y: top, width: right - left, height: bottom - top };
      };

      /**
       * The rectangles a paragraph's runs and decorations draw as fills:
       * rounded where a run's background asks, and turned about their
       * centres for the strokes of a wavy line.
       */
      const pushTextRects = (rects: readonly TextRunRect[]): void => {
        for (const rect of rects) {
          const color = parseColor(rect.color);
          if (color === undefined) {
            continue;
          }
          const turn = rect.rotation;
          if (turn === undefined) {
            pushContentRect(rect, color, rect.radius ?? 0);
            continue;
          }
          const cx = offsetX + rect.x + rect.width / 2;
          const cy = offsetY + rect.y + rect.height / 2;
          const cos = Math.cos(turn);
          const sin = Math.sin(turn);
          // The node's transform, then the turn about the centre.
          const turned = multiplyTransform(nodeCtm, [
            cos,
            sin,
            -sin,
            cos,
            cx - cx * cos + cy * sin,
            cy - cx * sin - cy * cos
          ]);
          pushContentRect(rect, color, rect.radius ?? 0, turned);
        }
      };

      /** A rectangle in the content box, clipped like the text. */
      const pushContentRect = (box: LayoutBox, color: RgbaColor, radius = 0, transform: Affine = nodeCtm): void => {
        beginPrimitives(textScissor);
        pushInstance(
          instanceData,
          offsetX + box.x,
          offsetY + box.y,
          box.width,
          box.height,
          color,
          radius,
          effectiveOpacity,
          0,
          PrimitiveKind.Fill,
          transform,
          contentRounded
        );
      };

      if (text.editor !== undefined) {
        // An editable, in the order Canvas2D paints it: selection, text
        // or placeholder, composition underline, caret.
        const model = text.editor;
        if (model.focused) {
          // The caret blinks with the clock. Its field's box, which the
          // field's own clip holds it in wherever its text has scrolled.
          noteVolatile(rec, nodeCtm);
        }
        const editable = new EditableLayout(model, contentBox, text, measurer);
        const shown = linesInBand(editable.lines, band, text);
        // A run's own background goes under the selection, the same
        // order Canvas2D paints it in.
        pushTextRects(textRunBackgrounds(shown, text));
        const spanned = text.textSelection;
        if (spanned !== undefined || (model.focused && !model.collapsed)) {
          const selection = parseColor(text.selectionColor);
          if (selection !== undefined) {
            for (const box of editable.selectionBoxes(spanned, shown)) {
              pushContentRect(box, selection);
            }
          }
        }
        if (editable.placeholderLines.length > 0) {
          pushTextRun(editable.placeholderLines, colorToCss(text.placeholderColor));
        } else {
          pushTextShadows(shown);
          pushTextRun(shown, colorToCss(text.textColor));
          pushTextRects(textRunDecorations(shown, text, decorationDevice));
        }
        if (model.composing) {
          const underline = parseColor(text.textColor);
          if (underline !== undefined) {
            const line = editable.lines[lineIndexForOffset(editable.lines, model.composition!.start)];
            for (const box of editable.compositionBoxes()) {
              pushContentRect({ x: box.x, y: Math.round(line.baselineY + 1), width: box.width, height: 1 }, underline);
            }
          }
        }
        if (spanned === undefined && model.focused && model.collapsed && caretVisibleAt(model, now)) {
          const caretColor = parseColor(text.caretColor);
          if (caretColor !== undefined) {
            const caret = editable.caretRect();
            pushContentRect(
              { x: Math.round(caret.x), y: caret.y, width: CARET_WIDTH, height: caret.height },
              caretColor
            );
          }
        }
      } else {
        const lines = layoutTextLines(contentBox, text, measurer);
        const cut = ellipsisClip(lines, contentBox, text);
        if (cut !== undefined) {
          const scissor = logicalClipToScissor(
            { x: offsetX + cut.x, y: offsetY + cut.y, width: cut.width, height: cut.height },
            nodeCtm,
            logicalWidth,
            logicalHeight,
            dpr
          );
          textScissor =
            scissor === null
              ? emptyScissor()
              : contentScissor === null
                ? scissor
                : intersectScissors(contentScissor, scissor);
        }
        const shown = linesInBand(lines, band, text);
        // A run's own background is under the highlights, as a CSS
        // inline background is under a selection.
        pushTextRects(textRunBackgrounds(shown, text));
        if (text.textMatches !== undefined || text.textSelection !== undefined) {
          // Static text with part of it highlighted, in the order
          // Canvas2D paints it: find matches, the selection over them,
          // then the run. The lines are the ones laid out for the run.
          const geometry = paragraphGeometryFrom(lines, text.text!, contentBox, text, measurer);
          const match = text.textMatches === undefined ? undefined : parseColor(text.matchColor);
          if (match !== undefined) {
            for (const range of text.textMatches!) {
              for (const box of selectionRectsIn(geometry, range.start, range.end)) {
                pushContentRect(box, match);
              }
            }
          }
          const selection = text.textSelection === undefined ? undefined : parseColor(text.selectionColor);
          if (selection !== undefined) {
            for (const box of selectionRectsIn(geometry, text.textSelection!.start, text.textSelection!.end)) {
              pushContentRect(box, selection);
            }
          }
        }
        pushTextShadows(shown);
        pushTextRun(shown, colorToCss(text.textColor));
        pushTextRects(textRunDecorations(shown, text, decorationDevice));
      }
    }

    if (decorations !== null && hasDecorationPhase(decorations, true)) {
      pushDecorations(decorations, true);
    }

    if (rec.liftBoundary) {
      // Inside this node's own clip, over everything under it, and
      // still under whatever comes after this node.
      drawLifted(liftedFrom, nextClip, nextRounded, true);
    }

    if (rec.scrollable || rec.textScrollbars) {
      beginPrimitives(ownScissor);
      // They fade with the clock, and nothing is dirtied as they do: each
      // thumb is noted where it is drawn, and the next frame draws it
      // again there and nothing else of the container.
      pushScrollbars(instanceData, rec, effectiveOpacity, nodeCtm, ownRounded, now, noteVolatile);
    }

    if (region !== null) {
      closePrimitives();
      layerOpacities.pop();
      state.opacity = outerOpacity;
      state.clip = outerClip;
      state.rounded = outerRounded;
      const instance =
        region.width > 0 && region.height > 0
          ? pushTextured(
              texturedData,
              region.x / dpr,
              region.y / dpr,
              region.width / dpr,
              region.height / dpr,
              outerOpacity * opacity,
              IDENTITY,
              outerRounded,
              {
                u: region.x / physicalWidth,
                v: region.y / physicalHeight,
                uw: region.width / physicalWidth,
                vh: region.height / physicalHeight
              }
            )
          : null;
      const blur =
        paint.subtreeBlur > 0
          ? paint.subtreeBlur * Math.sqrt(Math.abs(nodeCtm[0] * nodeCtm[3] - nodeCtm[1] * nodeCtm[2])) * dpr
          : 0;
      if (blur > 0) {
        blurs++;
      }
      commands.push({
        kind: CommandKind.EndLayer,
        instance,
        scissor: outerClip,
        blur,
        grayscale: paint.grayscale,
        region: { x: region.x, y: region.y, width: region.width, height: region.height }
      });
    }
  }

  /**
   * The top layer, drawn once the tree is done: no clip, no scissor,
   * no cull, and after every command the walk emitted, which is the
   * whole of what `lift` promises. The list is walked by index rather
   * than iterated, so a lifted node inside a lifted subtree lands
   * after the one that carried it, as paint order says it should.
   */
  function drawLifted(
    from = 0,
    clip: ScissorRect | null = null,
    rounded: number = NO_CLIP_INDEX,
    boundary = false
  ): void {
    if (liftedPass.length <= from) {
      return;
    }
    const saved: RenderState = {
      opacity: state.opacity,
      ctm: state.ctm,
      clip: state.clip,
      rounded: state.rounded,
      cull: state.cull
    };
    for (let i = from; i < liftedPass.length; i++) {
      const entry = liftedPass[i]!;
      if (boundary) {
        boundaryLifted = true;
      } else if (!liftedNodes.includes(entry.node)) {
        liftedNodes.push(entry.node);
      }
      state.opacity = entry.opacity / layerOpacities[layerOpacities.length - 1];
      state.ctm = entry.ctm;
      // The boundary's own clip still applies; everything inside it
      // does not, which is the whole of what `lift` escapes.
      state.clip = clip;
      state.rounded = rounded;
      state.cull = null;
      visit(entry.node, true);
    }
    liftedPass.length = from;
    state.opacity = saved.opacity;
    state.ctm = saved.ctm;
    state.clip = saved.clip;
    state.rounded = saved.rounded;
    state.cull = saved.cull;
  }

  /**
   * What a lifted node keeps of its ancestors, worked out from them as
   * the walk would carry it down: their opacity, their sticky shifts,
   * transforms and scroll offsets. Undefined where the walk would not
   * draw it: the node or an ancestor hidden, or no longer under the root.
   */
  function liftedEntryFor(node: UiNode): LiftedEntry | undefined {
    const chain: UiNode[] = [];
    let reached = false;
    for (let ancestor = node.parent; ancestor !== null; ancestor = ancestor.parent) {
      chain.push(ancestor);
      if (ancestor === root) {
        reached = true;
        break;
      }
    }
    if (!reached || layout.recordFor(node) === undefined) {
      return undefined;
    }
    let opacity = 1;
    let ctm: Affine = [...IDENTITY] as Affine;
    for (let i = chain.length - 1; i >= 0; i--) {
      const ancestor = chain[i]!;
      const rec = layout.recordFor(ancestor);
      if (rec === undefined) {
        // A fragment: no box, no transform, nothing to apply.
        continue;
      }
      if (!isPaintVisible(ancestor)) {
        return undefined;
      }
      const paint = paintStateOf(ancestor);
      opacity *= paint.opacity;
      if (rec.stickyOffsetX !== 0 || rec.stickyOffsetY !== 0) {
        ctm = translateTransform(ctm, rec.stickyOffsetX, rec.stickyOffsetY);
      }
      if (paint.hasTransform) {
        ctm = multiplyTransform(ctm, buildOwnTransform(rec, paint.transform));
      }
      if (rec.scrollable) {
        ctm = translateTransform(ctm, -snapScroll(rec.scrollX, dpr), -snapScroll(rec.scrollY, dpr));
      }
    }
    return { node, opacity, ctm };
  }

  visit(root);
  if (partial !== null) {
    // The lifted nodes the last whole build met, whether or not this
    // walk reached them, in the same order: drawn over the rest and
    // clipped to the damage like it, so a rectangle under a popover gets
    // the popover back. Their ancestors are asked again, since an
    // opacity above one may be what changed.
    liftedPass.length = 0;
    for (const node of partial.lifted) {
      const entry = liftedEntryFor(node);
      if (entry !== undefined) {
        liftedPass.push(entry);
      }
    }
  }
  const lifted = liftedPass.map(entry => entry.node);
  drawLifted();
  closePrimitives();

  // The debugging overlay: unclipped, untransformed, over everything.
  for (const shape of overlay) {
    switch (shape.kind) {
      case 'fill': {
        const color = cssColor(shape.color);
        if (color !== undefined) {
          beginPrimitives(null);
          pushInstance(
            instanceData,
            shape.x,
            shape.y,
            shape.width,
            shape.height,
            color,
            0,
            1,
            0,
            PrimitiveKind.Fill,
            IDENTITY,
            NO_CLIP_INDEX
          );
        }
        break;
      }
      case 'stroke': {
        const color = cssColor(shape.color);
        if (color !== undefined) {
          beginPrimitives(null);
          pushInstance(
            instanceData,
            shape.x,
            shape.y,
            shape.width,
            shape.height,
            color,
            0,
            1,
            shape.lineWidth,
            PrimitiveKind.Border,
            IDENTITY,
            NO_CLIP_INDEX
          );
        }
        break;
      }
      case 'label': {
        const labelBox = { x: 0, y: 0, width: 0, height: shape.height };
        const labelState = {
          ...createPaintState(),
          text: shape.text,
          fontSize: shape.fontSize,
          fontFamily: shape.fontFamily,
          lineHeight: shape.height,
          textWrap: 'none' as const,
          verticalAlign: 'middle' as const
        };
        const lines = layoutTextLines(labelBox, labelState, measurer);
        if (lines.length === 0) {
          break;
        }
        const width = lines[0].width + 2 * LABEL_PADDING_X;
        const origin = labelOrigin(shape);
        const background = cssColor(shape.background);
        if (background !== undefined) {
          beginPrimitives(null);
          pushInstance(
            instanceData,
            origin.x,
            origin.y,
            width,
            shape.height,
            background,
            0,
            1,
            0,
            PrimitiveKind.Fill,
            IDENTITY,
            NO_CLIP_INDEX
          );
        }
        const labelRequest = textMeasureRequest(shape.text, labelState, labelBox);
        pushGlyphs({
          lines,
          font: shape.font,
          color: shape.textColor,
          // Overlay labels (the inspector's) are the framework's own text.
          rtl: false,
          fontSize: shape.fontSize,
          measureRun: run => (run.length === 0 ? 0 : measurer.measureRunWidth(run, labelRequest)),
          originX: origin.x + LABEL_PADDING_X,
          originY: origin.y,
          ctm: IDENTITY,
          opacity: 1,
          rounded: NO_CLIP_INDEX,
          scissor: null
        });
        break;
      }
    }
  }
  closePrimitives();

  return {
    instanceData: instanceData.take(),
    instanceCount: instanceData.length / INSTANCE_STRIDE_FLOATS,
    texturedData: texturedData.take(),
    texturedCount: texturedData.length / TEXTURED_STRIDE_FLOATS,
    clipData: clipData.take(),
    clipCount: clipData.length / CLIP_STRIDE_FLOATS,
    gradientData: gradientData.take(),
    gradientCount: gradientData.length / GRADIENT_STRIDE_FLOATS,
    commands,
    textRuns,
    volatile,
    lifted,
    liftedNodes,
    boundaryLifted,
    blurs
  };
}

function cssColor(css: string): RgbaColor | undefined {
  const color = normalizeColor(css);
  return color === undefined ? undefined : parseColor(color);
}

/**
 * The lines of text a render list draws, in paint order. For tests and
 * the profiler; the renderer walks `commands` directly.
 */
export function textRuns(list: RenderList): readonly TextRunDraw[] {
  return list.textRuns;
}

/** Glyph instances a render list draws, across every glyph command. */
export function glyphCount(list: RenderList): number {
  let count = 0;
  for (const command of list.commands) {
    if (command.kind === CommandKind.Glyphs) {
      count += command.end - command.start;
    }
  }
  return count;
}

/**
 * Overlay scrollbars as fill primitives, from the shared geometry the
 * Canvas2D renderer draws and the hit tester grabs.
 */
function pushScrollbars(
  out: FloatBuffer,
  rec: LayoutRecord,
  opacity: number,
  transform: Affine,
  rounded: number,
  now: number,
  noteVolatile?: (box: LayoutBox, ctm: Affine) => void
): void {
  const remaining = rec.scrollbarVisibleUntil - now;
  if (remaining <= 0) {
    return;
  }
  const alpha = Math.min(1, remaining / SCROLLBAR_FADE_MS) * 0.55;
  const color: RgbaColor = { r: 0.5, g: 0.5, b: 0.5, a: alpha };
  const { vertical, horizontal } = scrollbarThumbs(rec);
  for (const bar of [vertical, horizontal]) {
    if (bar === null) {
      continue;
    }
    const { x, y, width, height } = bar.thumb;
    noteVolatile?.(bar.thumb, transform);
    pushInstance(
      out,
      x,
      y,
      width,
      height,
      color,
      SCROLLBAR_THICKNESS / 2,
      opacity,
      0,
      PrimitiveKind.Fill,
      transform,
      rounded
    );
  }
}

function pushInstance(
  out: FloatBuffer,
  x: number,
  y: number,
  width: number,
  height: number,
  color: RgbaColor,
  radius: number | UiBorderRadius,
  opacity: number,
  borderWidth: number,
  kind: PrimitiveKind,
  transform: Affine,
  clip: number,
  gradient: number = NO_GRADIENT_INDEX,
  shadowX = 0,
  shadowY = 0,
  shadowSpread = 0,
  shadowRadius: number | UiBorderRadius = 0
): void {
  out.ensure(INSTANCE_STRIDE_FLOATS);
  const data = out.data;
  const at = out.length;
  data[at] = x;
  data[at + 1] = y;
  data[at + 2] = width;
  data[at + 3] = height;
  data[at + 4] = color.r;
  data[at + 5] = color.g;
  data[at + 6] = color.b;
  data[at + 7] = color.a;
  data[at + 8] = typeof radius === 'number' ? radius : uniformBorderRadius(radius);
  data[at + 9] = opacity;
  data[at + 10] = borderWidth;
  data[at + 11] = kind;
  data[at + 12] = transform[0];
  data[at + 13] = transform[1];
  data[at + 14] = transform[2];
  data[at + 15] = transform[3];
  data[at + 16] = transform[4];
  data[at + 17] = transform[5];
  data[at + 18] = clip;
  data[at + 19] = gradient;
  data[at + 20] = shadowX;
  data[at + 21] = shadowY;
  data[at + 22] = shadowSpread;
  data[at + 23] = typeof shadowRadius === 'number' ? shadowRadius : uniformBorderRadius(shadowRadius);
  // One radius is clamped to half the shorter side, as Canvas2D clamps
  // it; four arrive fitted by the caller, against the shape they round.
  writeCorners(data, at + 24, typeof radius === 'number' ? Math.min(radius, width / 2, height / 2) : radius);
  writeCorners(data, at + 28, shadowRadius);
  out.length = at + INSTANCE_STRIDE_FLOATS;
}

/** Four corners at `at`, top left first and clockwise; one radius is four of it. */
function writeCorners(data: Float32Array, at: number, radius: number | UiBorderRadius): void {
  if (typeof radius === 'number') {
    data[at] = radius;
    data[at + 1] = radius;
    data[at + 2] = radius;
    data[at + 3] = radius;
    return;
  }
  data[at] = radius.topLeft;
  data[at + 1] = radius.topRight;
  data[at + 2] = radius.bottomRight;
  data[at + 3] = radius.bottomLeft;
}

/**
 * The scale a scaled run's glyphs are rasterised at: the scale it is
 * drawn at, rounded to a quarter of an octave and held between a quarter
 * and eight. Exact scales would rasterise every glyph again on every
 * frame of a zoom; quarter octaves resample by at most 9%, which smooth
 * sampling hides, and a zoom from 1 to 2 costs four sets of cells.
 */
export function glyphScaleStep(scale: number): number {
  if (!(scale > 0)) {
    return 1;
  }
  const step = Math.pow(2, Math.round(Math.log2(scale) * 4) / 4);
  return Math.min(8, Math.max(0.25, step));
}

/** Where each node's snapped box is written; see the walk. */
const snapScratch: SnapBox = { x: 0, y: 0, width: 0, height: 0 };

/**
 * One rounded clip in the chain: the node's box, its corners fitted to
 * it, the parent it nests in, and the way back from the screen.
 */
function pushClip(clipData: FloatBuffer, rec: SnapBox, radius: UiBorderRadius, parent: number, inverse: Affine): void {
  const corners = fitBorderRadius(radius, rec.width, rec.height);
  clipData.push4(rec.x, rec.y, rec.width, rec.height);
  clipData.push4(uniformBorderRadius(corners), parent, 0, 0);
  clipData.push4(inverse[0], inverse[1], inverse[2], inverse[3]);
  clipData.push4(inverse[4], inverse[5], 0, 0);
  clipData.push4(corners.topLeft, corners.topRight, corners.bottomRight, corners.bottomLeft);
}

/**
 * One instance per outer shadow, or per inset one, in the order
 * Canvas2D draws them: the last declared first, since CSS paints the
 * first shadow on top. The shader evaluates the blurred shape exactly
 * rather than sampling a blurred texture, so a shadow costs a quad.
 */
function pushShadows(
  out: FloatBuffer,
  rec: LayoutRecord,
  paint: PaintState,
  opacity: number,
  transform: Affine,
  clip: number,
  inset: boolean
): void {
  const shadows = paint.boxShadows;
  // Fitted to the box first, as CSS fits a box's corners before a
  // shadow is spread from them.
  const radius = fitBorderRadius(paint.borderRadius, rec.width, rec.height);
  for (let i = shadows.length - 1; i >= 0; i--) {
    const shadow = shadows[i]!;
    if ((shadow.inset === true) !== inset || shadow.color.a <= 0) {
      continue;
    }
    const color = parseColor(shadow.color);
    if (color === undefined) {
      continue;
    }
    const blur = Math.max(0, shadow.blurRadius);
    const spread = shadow.spreadRadius;
    if (inset) {
      pushInstance(
        out,
        rec.x,
        rec.y,
        rec.width,
        rec.height,
        color,
        radius,
        opacity,
        blur,
        PrimitiveKind.InsetShadow,
        transform,
        clip,
        NO_GRADIENT_INDEX,
        shadow.offsetX,
        shadow.offsetY,
        spread,
        offsetBorderRadius(radius, -spread)
      );
      continue;
    }
    const width = rec.width + spread * 2;
    const height = rec.height + spread * 2;
    if (width <= 0 || height <= 0) {
      continue;
    }
    const reach = blur * BOX_SHADOW_BLUR_REACH;
    pushInstance(
      out,
      rec.x + shadow.offsetX - spread - reach,
      rec.y + shadow.offsetY - spread - reach,
      width + reach * 2,
      height + reach * 2,
      color,
      offsetBorderRadius(radius, spread),
      opacity,
      blur,
      PrimitiveKind.Shadow,
      transform,
      clip,
      NO_GRADIENT_INDEX,
      shadow.offsetX,
      shadow.offsetY,
      spread,
      radius
    );
  }
}

/**
 * Writes one gradient record for a rectangle of the given size and
 * returns its index, or NO_GRADIENT_INDEX when it would paint nothing.
 *
 * `gradientPaint` is the shared placement the Canvas2D renderer calls
 * too, so the gradient line and the stop positions are one piece of
 * arithmetic rather than two that have to agree.
 */
function pushGradient(out: FloatBuffer, gradient: ResolvedGradient, width: number, height: number): number {
  const placed = gradientPaint(gradient, width, height);
  if (placed.kind === 'radial' && !(placed.radius > 0)) {
    return NO_GRADIENT_INDEX;
  }
  if (placed.stops.length > MAX_GRADIENT_STOPS) {
    // `resolveGradient` already rejected this; the guard is here so a
    // future caller cannot quietly write past the end of a record.
    throw new Error(`A gradient may carry at most ${MAX_GRADIENT_STOPS} stops, got ${placed.stops.length}.`);
  }
  out.ensure(GRADIENT_STRIDE_FLOATS);
  const data = out.data;
  const at = out.length;
  // The scratch is reused between frames, so the unwritten stop slots
  // hold whatever the last frame put there.
  data.fill(0, at, at + GRADIENT_STRIDE_FLOATS);
  data[at] = placed.kind === 'linear' ? 0 : 1;
  data[at + 1] = placed.stops.length;
  data[at + 4] = placed.x0;
  data[at + 5] = placed.y0;
  if (placed.kind === 'linear') {
    data[at + 6] = placed.x1;
    data[at + 7] = placed.y1;
  } else {
    data[at + 6] = placed.radius;
  }
  for (let i = 0; i < placed.stops.length; i++) {
    const stop = placed.stops[i];
    const color = at + GRADIENT_COLORS_OFFSET + i * 4;
    data[color] = stop.color.r;
    data[color + 1] = stop.color.g;
    data[color + 2] = stop.color.b;
    data[color + 3] = stop.color.a;
    data[at + GRADIENT_OFFSETS_OFFSET + i] = stop.offset;
  }
  out.length = at + GRADIENT_STRIDE_FLOATS;
  return at / GRADIENT_STRIDE_FLOATS;
}

/** The whole of a texture: what an image samples. */
const FULL_TEXTURE: UvRect = { u: 0, v: 0, uw: 1, vh: 1 };

interface UvRect {
  u: number;
  v: number;
  uw: number;
  vh: number;
}

/**
 * `dx`/`dy` shift the transform's translation, which is how a glyph
 * snaps its cell onto whole physical pixels without a transform array
 * of its own — one allocation per letter per frame, otherwise.
 */
function pushTextured(
  out: FloatBuffer,
  x: number,
  y: number,
  width: number,
  height: number,
  opacity: number,
  transform: Affine,
  clip: number,
  uv: UvRect,
  dx = 0,
  dy = 0
): number {
  out.ensure(TEXTURED_STRIDE_FLOATS);
  const data = out.data;
  const at = out.length;
  data[at] = x;
  data[at + 1] = y;
  data[at + 2] = width;
  data[at + 3] = height;
  data[at + 4] = opacity;
  data[at + 5] = clip;
  data[at + 6] = transform[0];
  data[at + 7] = transform[1];
  data[at + 8] = transform[2];
  data[at + 9] = transform[3];
  data[at + 10] = transform[4] + dx;
  data[at + 11] = transform[5] + dy;
  data[at + 12] = uv.u;
  data[at + 13] = uv.v;
  data[at + 14] = uv.uw;
  data[at + 15] = uv.vh;
  out.length = at + TEXTURED_STRIDE_FLOATS;
  return at / TEXTURED_STRIDE_FLOATS;
}

function buildOwnTransform(rec: LayoutBox, local: UiTransform): Affine {
  const originX = rec.x + pivotX(local, rec.width);
  const originY = rec.y + pivotY(local, rec.height);

  const cos = Math.cos(local.rotation);
  const sin = Math.sin(local.rotation);

  // Own transform: T(translate) * T(origin) * R * S * T(-origin),
  // matching the Canvas2D renderer's translate sequence. Pre-composing
  // a translation only adds to the translation column, which is why it
  // costs two additions rather than a matrix multiply.
  // A depth turn seen straight on is a squeeze across, innermost (`flatTurn`).
  const across = local.scaleX * flatTurn(local);
  const m00 = cos * across;
  const m01 = sin * across;
  const m10 = -sin * local.scaleY;
  const m11 = cos * local.scaleY;
  const tx = originX - originX * m00 - originY * m10 + local.translateX;
  const ty = originY - originX * m01 - originY * m11 + local.translateY;

  return [m00, m01, m10, m11, tx, ty];
}

/** How far up and down a turned node's strip is cut: further than anything is drawn. */
const TURN_REACH = 1e6;

/** A strip's clip has square corners. */
const SQUARE = { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 };

/**
 * A node's own transform with one strip of its depth turn for the turn:
 * `buildOwnTransform` with no turn, after the strip's map about the
 * pivot (`x = tx + sx · u`, `y = k · v`).
 */
function stripTransform(rec: LayoutBox, local: UiTransform, strip: TurnStrip): Affine {
  const originX = rec.x + pivotX(local, rec.width);
  const originY = rec.y + pivotY(local, rec.height);
  const flat = buildOwnTransform(rec, { ...local, rotateY: 0 });
  // T(origin) · strip · T(-origin), in the node's record space.
  const turn: Affine = [strip.sx, 0, 0, strip.k, originX + strip.tx - strip.sx * originX, originY - strip.k * originY];
  return multiplyTransform(flat, turn);
}

export function multiplyTransform(a: Affine, b: Affine): Affine {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5]
  ];
}

export function translateTransform(transform: Affine, dx: number, dy: number): Affine {
  return [
    transform[0],
    transform[1],
    transform[2],
    transform[3],
    transform[4] + transform[0] * dx + transform[2] * dy,
    transform[5] + transform[1] * dx + transform[3] * dy
  ];
}

export function applyTransform(transform: Affine, x: number, y: number): [number, number] {
  return [x * transform[0] + y * transform[2] + transform[4], x * transform[1] + y * transform[3] + transform[5]];
}

export function invertTransform(t: Affine): Affine | null {
  const det = t[0] * t[3] - t[1] * t[2];
  if (det === 0 || !Number.isFinite(det)) {
    return null;
  }
  const a = t[3] / det;
  const b = -t[1] / det;
  const c = -t[2] / det;
  const d = t[0] / det;
  // `+ 0` folds -0 into 0 so equal transforms compare equal.
  return [a + 0, b + 0, c + 0, d + 0, -(a * t[4] + c * t[5]) + 0, -(b * t[4] + d * t[5]) + 0];
}

/**
 * Intersects the visible region with a clipping box and shifts by its
 * scroll offset, so child boxes (absolute, pre-scroll) can be tested
 * against the region their screen pixels occupy.
 */
function pushCull(cull: CullRect, rec: LayoutRecord): CullRect {
  const right = Math.min(cull.x + cull.width, rec.x + rec.width);
  const bottom = Math.min(cull.y + cull.height, rec.y + rec.height);
  const left = Math.max(cull.x, rec.x);
  const top = Math.max(cull.y, rec.y);
  return {
    x: left + rec.scrollX,
    y: top + rec.scrollY,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top)
  };
}

function emptyScissor(): ScissorRect {
  return { x: 0, y: 0, width: 0, height: 0 };
}

function intersectScissors(a: ScissorRect, b: ScissorRect): ScissorRect {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  const width = Math.max(0, right - left);
  const height = Math.max(0, bottom - top);
  if (width <= 0 || height <= 0) {
    return emptyScissor();
  }
  return { x: left, y: top, width, height };
}

function logicalClipToScissor(
  clip: LayoutBox,
  transform: Affine,
  logicalWidth: number,
  logicalHeight: number,
  dpr: number
): ScissorRect | null {
  if (clip.width <= 0 || clip.height <= 0) {
    return null;
  }

  // Transform the four corners to screen space and take the bounding box.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [lx, ly] of [
    [clip.x, clip.y],
    [clip.x + clip.width, clip.y],
    [clip.x, clip.y + clip.height],
    [clip.x + clip.width, clip.y + clip.height]
  ]) {
    const [sx, sy] = applyTransform(transform, lx, ly);
    minX = Math.min(minX, sx);
    minY = Math.min(minY, sy);
    maxX = Math.max(maxX, sx);
    maxY = Math.max(maxY, sy);
  }

  // Intersect with viewport.
  minX = Math.max(0, minX);
  minY = Math.max(0, minY);
  maxX = Math.min(logicalWidth, maxX);
  maxY = Math.min(logicalHeight, maxY);

  if (maxX - minX <= 0 || maxY - minY <= 0) {
    return null;
  }

  // Round the edges, never the extent. Rounding the origin and the
  // width independently lets x + width land a pixel past the
  // attachment whenever both products have a fractional part of a
  // half or more — and an out-of-bounds scissor is a validation error
  // that discards the entire command buffer, losing the whole frame
  // rather than this one rectangle. Clamping to the backing store,
  // derived through the same rule the surface sizes it with, keeps
  // the result inside the attachment for any size and dpr.
  const physicalWidth = toPhysicalPixels(logicalWidth, dpr);
  const physicalHeight = toPhysicalPixels(logicalHeight, dpr);
  const x0 = clamp(Math.round(minX * dpr), 0, physicalWidth);
  const x1 = clamp(Math.round(maxX * dpr), 0, physicalWidth);
  const y0 = clamp(Math.round(minY * dpr), 0, physicalHeight);
  const y1 = clamp(Math.round(maxY * dpr), 0, physicalHeight);
  if (x1 <= x0 || y1 <= y0) {
    return null;
  }

  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * The scissor rectangle covering the whole attachment.
 *
 * Callers that need to *undo* a scissor have to set one explicitly:
 * a render pass keeps the last rectangle it was given, so "no clip"
 * means the full viewport, not the absence of a call.
 */
export function viewportScissor(logicalWidth: number, logicalHeight: number, dpr: number): ScissorRect {
  return {
    x: 0,
    y: 0,
    width: toPhysicalPixels(logicalWidth, dpr),
    height: toPhysicalPixels(logicalHeight, dpr)
  };
}

export function scissorsEqual(a: ScissorRect | null, b: ScissorRect | null): boolean {
  if (a === b) {
    return true;
  }
  if (a === null || b === null) {
    return false;
  }
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}
