import { UiNodeType } from '../../graph/UiNodeType';
import { snapBorderWidth, snapBox, snapsUnder, type SnapBox } from '../PixelSnap';
import { snapScroll } from '../ScrollSnap';
import { clipBorder, overflowClip, type OverflowClip } from '../OverflowClip';
import { compareKeys, paintKey } from '../paintOrder';
import {
  composeLift,
  holdsNestedLifts,
  liftedNodes,
  motionLiftOf,
  motionLiftReach,
  motionLiftWithin,
  type LiftRect,
  type MotionLift,
  type MotionLiftRefusal,
  type SurfaceLiftUpdate
} from '../MotionLift';
import type { UiNode } from '../../graph/UiNode';
import type { LayoutRecord } from '../../layout/LayoutRecord';
import type { Canvas2DContext, Canvas2DGradient } from './Canvas2DContext';
import { OFFSCREEN_RASTER, type CanvasHost, type CanvasSurface } from './CanvasSurface';
import type { DeviceRect } from '../GroupOpacity';
import type { UiColor } from '../../properties/UiColor';
import type { ResolvedGradient } from '../../properties/UiGradient';
import { gradientPaint } from '../../properties/UiGradient';
import { resolveBoolean } from '../../properties/UiPropertyResolver';
import {
  colorToCss,
  computeObjectFitRect,
  createPaintState,
  isFadedOut,
  isPaintVisible,
  paintStateOf
} from '../PaintState';
import type { PaintBoxShadow, PaintState } from '../PaintState';
import type { MovedFrom } from '../../layout/LayoutMoves';
import {
  borderRadiusIsUniform,
  borderRadiusIsZero,
  fitBorderRadius,
  offsetBorderRadius,
  type UiBorderRadius
} from '../../properties/UiBorderRadius';
import { videoFrameSize } from '../../properties/UiVideo';
import type { LayoutReader, RenderChanges, RenderContext } from '../RenderContext';
import {
  buildFontString,
  clipToBox,
  drawText,
  linesInBand,
  type TextBand,
  drawTextLines,
  drawTextShadows,
  shadowMatrix,
  ellipsisClip,
  fillTextRects,
  layoutTextLines,
  textRunBackgrounds,
  textRunDecorations,
  canvasDecorationDevice
} from '../TextRenderer';
import { EditableLayout } from '../../editing/EditableLayout';
import { lineIndexForOffset } from '../../editing/TextGeometry';
import { CARET_WIDTH, caretVisibleAt, editorOf } from '../../editing/UiEditable';
import { paragraphGeometryFrom, selectionRectsIn } from '../../selection/TextSelectionGeometry';
import {
  carryExtent,
  SCROLLBAR_FADE_MS,
  type ScreenWays,
  type StickyTerm,
  type StickyTerms
} from '../../layout/LayoutEngine';
import { SCROLLBAR_THICKNESS, scrollbarThumbs } from '../../layout/Scrollbars';
import type { LayoutBox } from '../../layout/LayoutTypes';
import type { RendererBackend, UiRenderer } from '../UiRenderer';
import { drawOverlayShapes } from '../OverlayShapes';
import {
  NODE_BOX,
  decorationColor,
  decorationPieces,
  decorationRect,
  hasDecorationPhase,
  type DecorationRect,
  type DecorationShape
} from '../Decorations';
import { ScaledImageCache } from '../ScaledImageCache';
import { PICTURE_SETTLE_MS, paintPictures, pictureScale } from '../PaintPicture';
import type { PaintContext2D } from '../PaintTarget';
import { PreciseContext } from './PreciseContext';
import {
  canvasLike,
  clipsHard,
  closeCoveredClip,
  openCoveredClip,
  pixelContext,
  type CoveredClip,
  type CoveredClipScratch,
  type PixelContext
} from './CoveredClip';
import { offscreenLayerCanvas, SCROLL_LAYER_OVERSCAN } from './LayerCanvas';
import { TextRasterCache } from './TextRasterCache';
import { ChildIndex, indexRange } from '../ChildIndex';
import {
  floorLevel,
  markTile,
  ringRects,
  splitParts,
  TILE,
  TILE_PART_LIMIT,
  tilePart,
  uncovered,
  type ContentRect,
  type SurfaceTile,
  type TileOrigin,
  type TileRect
} from './SurfaceTiles';
import type { BandPainter, KeptBox, KeptPainter, KeptPart, KeptRaster, RasterCache } from './RasterCache';
import { REST_MS, settledStep } from './KeptScale';
import type { UiKeptPicture } from '../UiKeptPicture';
import {
  clipsThatCut,
  surfaceIdOf,
  type SurfaceClip,
  type SurfaceFrameUpdate,
  type SurfaceLayerUpdate,
  type SurfaceStick
} from '../SurfaceLayers';
import { DisplayListRecorder, displayListDraws, type DisplayOp } from './DisplayList';
import { collectHoverBoxes, HoverMatrix, type SurfaceHoverRoot } from './SurfaceHover';
import { pointerEventsOf } from '../../input/UiInteraction';
import { resolveColorValue } from '../../properties/UiThemeColor';
import type { UiSurfaceHover } from '../../properties/UiProperty';
import { damageGroups, FrameDamage, placeThrough, SPILL, type FrameDamageStats } from '../FrameDamage';
import { UiFrame } from '../../scheduler/UiFrame';
import { DirtyFlags } from '../../graph/DirtyFlags';
import { layerRegion, opacityNeedsLayer } from '../GroupOpacity';
import {
  flatTurn,
  parseTransform,
  turnBox,
  turnsInDepth,
  turnStrips,
  turnsWithPerspective,
  type TurnStrip,
  type UiTransform,
  pivotX,
  pivotY
} from '../../properties/UiTransform';
import { type BorderDashes, borderDashes, squareBorderDashes } from '../../properties/UiBorderStyle';
import type { LayerCanvasFactory } from './LayerCanvas';
import type { LayerPlacement, LayerRect, ScrollLayer, ScrollLayerCache, ScrollLayerStats } from './ScrollLayers';

type AfterFirstFrame = typeof import('./Canvas2DAfterFirstFrame');

/** What a renderer needs only after its first frame, once it has loaded; see \`loadCanvas2DAfterFirstFrame\`. */
let afterFirstFrame: AfterFirstFrame | undefined;
let loadingAfterFirstFrame: Promise<void> | undefined;

/**
 * Loads what a Canvas2D renderer needs only after its first frame:
 * scroll layers, which a container is given on its second scroll at the
 * earliest, and kept pixels (\`rasterize\`), which pay for themselves
 * on the frames after the one that keeps them. A renderer asks for it
 * once it has drawn a frame, and draws every container and every
 * \`rasterize\` subtree directly until it is here; one made after it
 * has loaded has it from its first frame, which is what specs await it
 * for.
 *
 * **Why.** A render worker loads and evaluates all of its code before
 * its first frame (\`check-bundle-size.ts\`), and these took a worker
 * drawing one \`Text\` past its budget.
 */
export function loadCanvas2DAfterFirstFrame(): Promise<void> {
  return (loadingAfterFirstFrame ??= import('./Canvas2DAfterFirstFrame').then(loaded => {
    afterFirstFrame = loaded;
  }));
}

export interface Canvas2DRendererOptions {
  /**
   * The canvas surface this renderer draws into.
   *
   * Owns the backing store, device pixel ratio and resize; the
   * renderer only reads it per frame. Passed at construction so the
   * renderer can be swapped (e.g. for a WebGPU surface) without the
   * runtime knowing.
   */
  surface: CanvasSurface;
  /**
   * Whether a scroll container's content is kept as pixels across
   * frames that only scroll it. Defaults to true, and to false on an
   * opaque surface: a layer is a transparent canvas, and text copied
   * from one is grayscale where the surface would have drawn it with
   * subpixel antialiasing.
   *
   * It only ever acts on a frame whose `RenderContext.changes` says
   * what changed, which only the runtime supplies, so a caller drawing
   * frames of its own is unaffected either way. False draws every
   * frame from scratch, as before layers existed. See `ScrollLayers.ts`.
   * Their code loads after the first frame (\`loadCanvas2DAfterFirstFrame\`).
   */
  scrollLayers?: boolean;
  /**
   * Makes the canvases scroll layers, kept text and opacity groups are
   * held in. Defaults to an `OffscreenCanvas`; a spec passes a double.
   * Where none can be had, a group's opacity is multiplied into each of
   * its draws instead (see `GroupOpacity.ts`).
   */
  createLayerCanvas?: LayerCanvasFactory;
  /**
   * Whether text is kept as pixels across frames and copied rather than
   * drawn again while it has not changed. Defaults to true, and to false
   * on an opaque surface, for the reason `scrollLayers` gives; false
   * draws every glyph every frame. See `TextRasterCache.ts`.
   */
  textCache?: boolean;
  /**
   * How many frames in a row a container must scroll quietly before it
   * gets a layer. Defaults to `SCROLL_LAYER_SETTLE_FRAMES`; a spec of
   * the layers themselves passes 1.
   */
  scrollLayerSettleFrames?: number;
  /**
   * Each frame is a still, drawn once to be looked at (`renderFrame`):
   * a picture drawn smaller than its file is drawn from a smooth copy
   * at its first frame, not after its size has held for two, and a
   * `paint` picture at the scale it lands at, not stretched until that
   * scale has held for `PICTURE_SETTLE_MS`. That wait is of real time:
   * in a video drawn frame by frame, which frames were soft depended on
   * how fast the machine drew them. Off by default, so an animated size
   * costs no copies.
   */
  stillFrames?: boolean;
  /**
   * How tall each band painted ahead above and below a scroll layer's
   * viewport is, as a share of the viewport's height. Defaults to
   * \`SCROLL_LAYER_OVERSCAN\`; 0 gives a layer no bands, which most specs
   * of the layers themselves pass.
   */
  scrollLayerOverscan?: number;
  /**
   * Whether a node marked \`rasterize\` keeps its subtree as pixels.
   * Defaults to true; false draws it every frame. See \`RasterCache.ts\`.
   * Its code loads after the first frame (\`loadCanvas2DAfterFirstFrame\`).
   */
  rasterCache?: boolean;
  /**
   * How long a zoom's scale must hold before what was kept at another is
   * drawn again, sharp. Defaults to \`SETTLE_MS\`; a spec passes 0.
   */
  rasterSettleMs?: number;
  /**
   * Whether a frame whose changes the caller vouched for draws only the
   * parts of the surface they touch. Defaults to true; false clears and
   * draws every frame whole, as before. See `FrameDamage.ts`.
   */
  dirtyRects?: boolean;
  /**
   * Whether a surface's `surfaceLive` subtrees go to the page as display
   * lists, which it draws under its camera, rather than painted into
   * live tiles. Defaults to true; a subtree that paints what a list
   * cannot carry (a picture, a pattern) puts its surface on live tiles
   * all the same. See `DisplayList.ts`.
   */
  liveDisplayLists?: boolean;
}

/** An opacity group's canvas; see `Canvas2DRenderer.groups`. */
interface GroupLayer {
  host: CanvasHost;
  ctx: PreciseContext;
  raw: Canvas2DContext;
}

/**
 * Into how many pieces \`fillBands\` cuts a band's worth of rows a
 * viewport tall: each is one walk, and the deadline is looked at
 * between them.
 */

/**
 * How far past each edge a tile is drawn before its middle is copied out.
 * Chrome's processor canvas smooths a curve within a few pixels of the
 * canvas's edge differently from the same curve away from it: a rounded
 * card's corner cut by a tile's edge came out up to 23 levels from the
 * corner drawn whole, and a lift's landing picture, drawn whole, landed
 * 6 pixels up to 57 levels from the tiles under Play's device. Drawn 4
 * pixels past it, every pixel is within a level.
 */
const TILE_MARGIN = 4;

const BAND_STEPS = 8;
/** How far, in content units, a display list's walk reaches each way from the content's corner: culled by nothing. */
const UNCULLED = 1e9;
/** The changes that move a `surfaceHover` box. */
const HOVER_CHANGES = DirtyFlags.Layout | DirtyFlags.SubtreeLayout | DirtyFlags.Children | DirtyFlags.Transform;
/** How long a frame spends on `surfaceHover` boxes before it leaves the rest to the next. */
const HOVER_BUDGET_MS = 3;

/** How many layers built ahead a container may have dropped unused; see `buildLayerAhead`. */
const MAX_UNUSED_AHEAD = 3;
/**
 * How long, in milliseconds, a layer whose node left stays on the page
 * for a layer due where it lay (\`settleLeftLayers\`).
 */
const LEFT_LAYER_MS = 2000;

/** How far past the visible surface, in screens, `prepareAhead` makes pictures. */
const AHEAD_SCREENS = 1;

/**
 * How far past the visible surface, in screens, a node is far enough
 * for `prepareAhead` to look at it again only every
 * `AHEAD_FAR_TURNS` turns. Coming from there into reach takes a scroll
 * of two screens; at a hundred pixels a frame that is twenty frames.
 */
const AHEAD_FAR_SCREENS = 3;
const AHEAD_FAR_TURNS = 4;

/** How far past the visible surface, in screens, `prepareAhead` draws kept subtrees: what a zoom out by nine shows. */
const RASTER_AHEAD_SCREENS = 4;

/**
 * The share of the surface's pixels the most a subtree drawn ahead is
 * kept at. What a zoom out brings in is drawn smaller than it is now, and
 * kept at its full scale a board's worth would not fit the cache; a pan
 * at this zoom stretches it until it settles and is drawn sharp.
 */
const RASTER_AHEAD_SHARE = 1 / 16;

/** Half the width of the column a band drawn ahead is culled to: every column a subtree can reach. */
const BAND_CULL_REACH = 1e9;

/** How long no frame must have been drawn before `prepareAhead` draws a kept subtree, whose walk is longer than a frame. */
const RASTER_AHEAD_QUIET_MS = 250;

/** How many frames a subtree the cache would not keep ahead waits before `prepareAhead` tries it again. */
const RASTER_AHEAD_RETRY = 120;

/** How many frames a painted node with no picture to make waits before `prepareAhead` looks at it again. */
const PICTURES_AHEAD_RETRY = 120;

/**
 * Canvas2D rendering backend.
 *
 * Consumes the retained UiNode tree plus LayoutRecords produced by
 * the layout engine and turns them into canvas operations. It owns
 * none of: composition, bindings, layout, scheduling, or dirty
 * state - those live upstream and are the only reason a frame runs.
 *
 * Painting per node (in order):
 *
 *   0. outer shadows     (boxShadows, last declared first, as CSS stacks them)
 *   1. background fill   (backgroundColor, rounded rect when radius > 0)
 *   1b. inset shadows    (boxShadows marked `inset`, over the background)
 *   2. background image  (image + objectFit)
 *   2b. picture          (what a Paint node's `paint`/`path` drew)
 *   3. border            (borderWidth/borderColor)
 *   4. decorations       (what the node's modifiers drew)
 *   5. children          (tree order)
 *   6. foreground text   (text + text style)
 *   7. decorations       (those marked `after: 'children'`)
 *
 * All geometry is absolute layout-root coordinates. Scroll
 * containers clip to their viewport and translate by
 * (-scrollX, -scrollY); node transforms compose on the current CTM.
 *
 * Opacity groups: a node at `opacity < 1` whose subtree paints more
 * than one draw is drawn into an offscreen layer and blended onto the
 * frame once, as CSS composites it (`GroupOpacity.ts`). One that
 * paints a single draw multiplies `globalAlpha` instead, which is the
 * same picture for nothing.
 *
 * State isolation: save()/restore() are used exactly when a node
 * introduces opacity, a transform, or a scroll viewport. Flat style
 * fields (fillStyle, font, lineWidth, ...) are assigned before each
 * draw and cannot leak between nodes.
 *
 * The frame strategy is a full clear + full traversal whenever what
 * changed is not known or not local. Off-screen subtrees are culled
 * (while no ancestor transform is active) so scrolling large lists
 * only issues draws for the visible window. A frame the runtime
 * vouched for, in which no box moved, clears and draws only the
 * rectangles its dirty nodes cover, and walks only what reaches them;
 * the rest of the surface keeps the last frame's pixels
 * (`FrameDamage.ts`). And a scroll container's content on a frame that
 * only scrolled it is copied from the last frame's pixels and has only
 * the strip that came into view drawn (`ScrollLayers.ts`).
 */
export class Canvas2DRenderer implements UiRenderer {
  /** The box `snappedBox` last wrote, and the device scale it was snapped at. */
  private readonly snapped: SnapBox = { x: 0, y: 0, width: 0, height: 0 };
  private snapScale = 1;
  readonly backend: RendererBackend = 'canvas2d';
  private disposed = false;

  /** Scratch for the padded box text is drawn in; reused across nodes. */
  private readonly contentBox: LayoutBox = { x: 0, y: 0, width: 0, height: 0 };
  /** The style `resolvePaint` last returned: a node's own cached state, see `paintStateOf`. */
  private paint: PaintState = createPaintState();
  /** The frame's context, wrapped so a huge scroll offset keeps its precision; reset each frame. */
  private precise: PreciseContext | null = null;
  /**
   * Whose style the shared paint scratch currently holds.
   *
   * `resolvePaintState` folds about thirty properties — several of
   * them inherited, so each is an ancestor walk — into one reused
   * object. A node that paints text resolved twice: once for its own
   * box, and again after the walk into its children, because a child
   * overwrites the scratch before the text is drawn.
   *
   * Only the second one is conditional. A leaf never had a child to
   * clobber it, and neither did a node whose children turned out to be
   * every one of them invisible, culled or lifted — and leaves are
   * most of the text in an application. Recording the owner answers
   * "is the scratch still mine" exactly, for one reference compare,
   * where asking `node.firstChild === null` would only approximate it
   * and would go quietly wrong as the early-outs in `renderNode`
   * change. Every write goes through `resolvePaint`, so the answer
   * cannot drift from the truth.
   */
  private paintOwner: UiNode | null = null;
  private cullX = 0;
  private cullY = 0;
  private cullWidth = 0;
  private cullHeight = 0;
  private readonly cullStack: number[] = [];
  /**
   * Copies of images at the size they are drawn.
   *
   * A `drawImage` that resamples is the most expensive call this
   * renderer makes on an engine that resamples on the CPU, and it
   * makes one per picture per frame. See `ScaledImageCache`.
   */
  private readonly scaledImages: ScaledImageCache;
  /**
   * The lifted nodes met on this frame's walk, with the state they
   * were met in: the matrix and the alpha their ancestors had built
   * up, which is everything about the ancestors a lifted node keeps.
   * Drained after the walk; see `render`.
   */
  private readonly liftedPass: UiNode[] = [];
  /**
   * Scroll containers' content held as pixels; see \`ScrollLayers.ts\`. Null until the code for them has loaded
   * (\`loadCanvas2DAfterFirstFrame\`), and every container is drawn directly until then.
   */
  private layers: ScrollLayerCache | null;
  /**
   * How deep inside a layer's walk the traversal is. A layer is drawn
   * onto the frame, never onto another layer: an inner container that
   * scrolls dirties the outer one's subtree anyway, so a layer inside
   * a layer would be rebuilt every frame the inner one was useful.
   */
  private layerDepth = 0;
  /** Where `backdropBlur` copies what is behind a node; undefined until first asked, null where none can be made. */
  private backdrop: { host: CanvasHost; ctx: Canvas2DContext } | null | undefined = undefined;
  /**
   * Bumped whenever something is drawn whose pixels change without the
   * frame's changes saying so — a caret, a scrollbar still fading, a
   * video frame. A layer's walk compares it before and after, and does
   * not keep what it drew if it moved.
   */
  private volatileDraws = 0;
  /**
   * Bumped whenever a scroll layer's walk meets a node the page would play
   * (\`setMotionLift\`), which it cannot from inside a layer and so draws
   * here. A layer's walk compares it before and after, and refuses the
   * layer if it moved, so the next frame draws the container directly and
   * the node goes to the page. A surface met there is counted too: its box
   * is a hole in the canvas at its place on the screen, and a layer has
   * neither.
   */
  private liftsInLayers = 0;
  /** The ancestors of the nodes lifted to the page that \`liftChangedFrame\` dirtied. */
  private readonly liftChangedAbove = new Set<UiNode>();
  private liftChangedFrame: UiFrame | null = null;
  /** Lifts drawn here instead, by why, since \`takeLiftRefusals\`. */
  private liftRefusals: Partial<Record<MotionLiftRefusal, number>> = {};
  /** What each frame draws again; see `FrameDamage.ts`. */
  private readonly damage = this.withSurfaceContents(new FrameDamage());
  /**
   * The lifted nodes the last whole walk met, in the order it met them:
   * what a partial walk draws over the rest, since it may not reach them
   * itself. Unchanged by a partial frame, which no box moved in.
   */
  private liftedTop: UiNode[] = [];
  /** Every lifted node this frame drew over the rest, nested ones too; see \`FrameDamage\`. */
  private liftedDrawn: UiNode[] = [];
  /** Whether this frame drew a lifted node at a lift boundary, which a partial walk cannot. */
  private boundaryLiftedDrawn = false;
  /**
   * The canvases opacity groups are drawn in, one per depth of nesting,
   * so a group inside a group never draws over what holds it. Each
   * group sizes the one at its depth to its region (`layerRegion`).
   */
  private readonly groups: GroupLayer[] = [];
  /** How many groups the walk is inside. */
  private groupDepth = 0;
  /** Whether the frame's canvas, and the renderer's own, cut a clip's curve hard; unasked until a rounded clip needs to know. */
  private hardFrameClips: boolean | undefined;
  private hardLayerClips: boolean | undefined;
  /** The renderer's own canvases drawn on the GPU, as the frame is (\`gpuContext\`): they clip as it does. */
  private readonly onGpu = new WeakSet<object>();
  private readonly coveredScratch: CoveredClipScratch = { before: null, coverage: null, shape: null };
  /**
   * How many surface contents the walk is inside, walked for their
   * layers alone under a clip that lets nothing through (see
   * `renderNode`). Nothing drawn there shows, so a node in one that
   * fades is drawn with its alpha rather than in a group: a group sized
   * a canvas, drew the subtree into it and blended it back onto the
   * frame, all for nothing. On a board, a toast fading over the frames'
   * names (faded to 0.55) did that for each name under it, on each
   * frame of the fade.
   */
  private unseenDepth = 0;

  /** Whether scroll containers are kept as layers; see `Canvas2DRendererOptions.scrollLayers`. */
  private readonly scrollLayersOn: boolean;
  /** See \`Canvas2DRendererOptions.scrollLayerOverscan\`. */
  private readonly overscan: number;

  constructor(private readonly options: Canvas2DRendererOptions) {
    this.scaledImages = new ScaledImageCache(undefined, options.stillFrames === true ? 1 : undefined);
    this.layers = null;
    // On an opaque surface text is drawn straight onto it, where the
    // browser may give it subpixel antialiasing; a copy from a kept
    // canvas, which is transparent, would be grayscale.
    const opaque = options.surface.opaque === true;
    this.scrollLayersOn = options.scrollLayers ?? !opaque;
    this.overscan = Math.max(0, options.scrollLayerOverscan ?? SCROLL_LAYER_OVERSCAN);
    this.textCache =
      (options.textCache ?? !opaque) ? new TextRasterCache(options.createLayerCanvas ?? offscreenLayerCanvas) : null;
    this.useAfterFirstFrame();
  }

  /** Puts to work what loads after the first frame (\`loadCanvas2DAfterFirstFrame\`), once it is here. */
  private useAfterFirstFrame(): void {
    const loaded = afterFirstFrame;
    if (loaded === undefined) {
      return;
    }
    this.layers ??= new loaded.ScrollLayerCache(
      this.options.createLayerCanvas ?? offscreenLayerCanvas,
      this.options.scrollLayerSettleFrames,
      canvas => this.gpuContext(canvas)
    );
    if (this.rasters === null && this.options.rasterCache !== false) {
      this.rasters = new loaded.RasterCache(
        this.options.createLayerCanvas ?? offscreenLayerCanvas,
        this.options.rasterSettleMs
      );
      // The page holds a copy of each layer it shows; one the cache let go of
      // goes from there too, or the page's memory grows with every frame seen.
      this.rasters.onDrop = node => this.dropLayer(node);
    }
  }

  /** See `UiRenderer.pictureVersion`. */
  pictureVersion(node: UiNode): number | undefined {
    return this.rasters?.currentVersion(node);
  }

  /** See \`UiRenderer.takeLiftRefusals\`. */
  takeLiftRefusals(): Readonly<Partial<Record<MotionLiftRefusal, number>>> {
    const taken = this.liftRefusals;
    this.liftRefusals = {};
    return taken;
  }

  /** See `UiRenderer.pictureOf`. */
  pictureOf(node: UiNode): UiKeptPicture | null {
    return this.rasters?.pictureOf(node) ?? null;
  }

  /** See `UiRenderer.pictureRevision`. */
  pictureRevision(): number | undefined {
    return this.rasters?.revision;
  }

  /** See `UiRenderer.pictureKept`. */
  pictureKept(node: UiNode): boolean {
    return this.rasters?.has(node) ?? false;
  }

  /** See `UiRenderer.takeLostPictures`. */
  takeLostPictures(): ReadonlySet<UiNode> | undefined {
    return this.rasters?.takeLost();
  }

  /**
   * Subtrees marked \`rasterize\` kept as pixels; see \`RasterCache.ts\`. Null with
   * \`Canvas2DRendererOptions.rasterCache\` false, and until the code for it has loaded
   * (\`loadCanvas2DAfterFirstFrame\`): every such subtree is drawn directly until then.
   */
  private rasters: RasterCache | null = null;
  /** How deep inside a kept subtree's own walk the traversal is. One is not kept inside another. */
  private rasterDepth = 0;
  /**
   * The surface the walk is inside (see the \`surface\` property), and
   * once inside its \`surfaceContent\`, what maps that node's content to
   * device pixels: the camera as this thread last heard of it.
   */
  private surfaceId: string | null = null;
  private surfaceCamera: SurfaceMatrix | null = null;
  /** Each surface's camera as last drawn, for layers drawn between frames. */
  private readonly surfaceCameras = new Map<string, SurfaceMatrix>();
  /** The layout's `flowVersion` when `followUnwalkedLayers` last asked where every layer is. */
  private followedFlow: number | undefined = undefined;
  /** Whether a transform changed inside a surface content since then (\`insideSurfaceContent\`). */
  private layerTransformsChanged = true;
  /** Whether the walk under way draws the frame in part (`walkDamage`), not whole. */
  private walkingPart = false;
  /** The layers sent to the page, by the node kept. */
  private readonly surfaceLayers = new Map<UiNode, SentLayer>();
  /** Whether a layer was made since \`orderLayers\` last ranked them. */
  private layersAdded = false;
  /** The layout's \`flowVersion\` when \`orderLayers\` last ranked the layers. */
  private orderedFlow: number | undefined = undefined;
  /**
   * Which children of a long list a culled walk visits (`ChildIndex`).
   * A child is culled where its transform draws it, so one with a
   * transform leaves its parent unindexed.
   */
  private readonly childIndex = new ChildIndex({ unindexTransformed: true });
  /**
   * Whether the walk under way may use `childIndex`: only inside
   * `render`, after the index has seen the frame's changes. A walk
   * between frames (`prepareAhead`) may follow changes it has not seen.
   */
  private indexing = false;
  /**
   * Layers whose node left the layout where a layer not drawn yet lies,
   * by id: kept on the page until it comes (\`settleLeftLayers\`).
   */
  private readonly leftLayers = new Map<number, LeftLayer>();
  private readonly surfaceBoxes = new Map<string, string>();
  private surfacePending: SurfaceFrameUpdate | null = null;
  private nextLayerId = 1;
  /** Each surface's content node, camera and box (device pixels) as the last walk that reached it found them. */
  private readonly surfaceContents = new Map<string, SurfaceContent>();
  /** The frame \`nextRepaint\` asked for is the next one; see \`repaintComing\`. */
  private repaintAsked = false;
  /** Surface contents this frame walks though they only panned or held still: what they keep is drawn sharp. */
  private readonly contentsWalked = new Set<UiNode>();
  /**
   * Surface contents a walk of this frame has been through, over all that the frame has to reach in them. One
   * walked only where its part lies (a camera that turns) is not among them, so every part is.
   */
  private readonly contentsReached = new Set<UiNode>();
  /** The tiles each surface's content is painted in, besides its layers. */
  private readonly surfaceTiles = new Map<string, SurfaceTileSet>();
  /**
   * The tiles each surface's \`surfaceLive\` subtrees are painted in, apart,
   * shown over the content's: what follows the pointer is painted from
   * those subtrees alone, and the page draws it under its own camera.
   */
  private readonly surfaceLiveTiles = new Map<string, SurfaceTileSet>();
  /** A coarse copy of each surface's whole content, under its tiles (see `renderFloor`). */
  private readonly surfaceFloors = new Map<string, SurfaceFloor>();
  /** Each field's dirty marks that were not its caret's blink, as of the last frame its tiles took its changes (`caretAlone`). */
  private readonly marksSeen = new WeakMap<UiNode, number>();
  /** The \`surfaceLive\` subtrees under each surface's content, found again when its nodes come or go. */
  private readonly surfaceLiveRoots = new Map<string, { content: UiNode; roots: readonly UiNode[] }>();
  /** Nodes a walk for live subtrees has been through: a child put in since is one it has not. */
  private liveScanned = new WeakSet<UiNode>();
  /** The `surfaceHover` subtrees under each surface's content, kept as the live ones are. */
  private readonly surfaceHoverRoots = new Map<string, { content: UiNode; roots: readonly UiNode[] }>();
  private hoverScanned = new WeakSet<UiNode>();
  /**
   * Each surface's `surfaceHover` subtrees the page holds boxes for, by
   * the id it knows each by, and the content's origin the boxes were
   * laid in.
   */
  private readonly surfaceHovers = new Map<
    string,
    { ids: Map<UiNode, number>; originX: number; originY: number; pending: Set<UiNode> }
  >();
  private nextHoverId = 1;
  /** What each of those paints, by subtree (see \`liveInk\`), and all of it in drawing order once asked. */
  private readonly surfaceLiveInk = new Map<
    string,
    { roots: readonly UiNode[]; byRoot: Map<UiNode, LiveInk[]>; all: LiveInk[] | null }
  >();
  /**
   * What each surface's `surfaceLive` subtrees paint, as display lists
   * (see `renderLiveList`): one a subtree, null for one a list cannot
   * carry, and the content's origin they were recorded from.
   */
  private readonly surfaceLiveLists = new Map<
    string,
    {
      roots: readonly UiNode[];
      byRoot: Map<UiNode, readonly DisplayOp[] | null>;
      originX: number;
      originY: number;
      refused: boolean;
      sent: readonly DisplayOp[] | null;
    }
  >();
  /** What each surface's live tiles were last painted from, which a change there may have taken away. */
  private readonly surfaceLiveInkShown = new Map<string, readonly LiveInk[]>();
  /** Some surface's tiles at a new level were left for the next frame (see \`paintTiles\`). */
  private tilesWanted = false;
  /**
   * When each surface's content last changed under its floor, and so
   * when its floor may be painted again (see `renderFloor`).
   */
  private readonly floorQuietUntil = new Map<string, number>();
  /** The soonest a floor held back for its content's changes may be painted, for `nextRepaint`. */
  private floorDue: number | undefined = undefined;
  /** The soonest a tile painted with a stretched picture is painted again, sharp (`SurfaceTile.softUntil`), for `nextRepaint`. */
  private softDue: number | undefined = undefined;
  /** Whether the tile being walked drew a picture stretched, its zoom not settled (`paintPicture`). */
  private tileSoft = false;
  /** Whether the tile being walked is painted again because its zoom has settled (`resharpen`). */
  private tileSettled = false;
  /** The soonest a surface's zoom rests, and its layers and tiles are drawn at its scale (\`keptScale\`), for \`nextRepaint\`. */
  private restDue: number | undefined = undefined;
  /** Walking for a tile: rasterized subtrees shown as layers are cut out, and nothing goes to the frame. */
  private tileMode = false;
  /** Whether the tile being walked was painted on. */
  private tileInk = false;
  /** Where a tile drawn between its margins is copied out to (\`tileOut\`). */
  private tileOutTarget: { host: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D } | null = null;
  private tileTarget: {
    host: OffscreenCanvas;
    raw: Canvas2DContext;
    ctx: PreciseContext;
  } | null = null;
  private tilePartTarget: {
    host: OffscreenCanvas;
    raw: Canvas2DContext;
    ctx: PreciseContext;
  } | null = null;
  private tileGeometry = Number.NaN;
  /** Painting a live tile: the \`surfaceLive\` subtrees are drawn, not passed over. */
  private drawingLive = false;
  /** Surfaces whose camera the page is moving. */
  private readonly surfacesMoving = new Set<string>();
  /** Those of them the browser scrolls, whatever the page is doing: their tiles are painted ahead as they move (`paintAhead`). */
  private readonly surfacesLed = new Set<string>();
  /** The middle of each scroll surface's view when its tiles were last painted ahead, for which way it goes. */
  private readonly aheadFrom = new Map<string, { x: number; y: number }>();
  /**
   * The clips the walk is inside, outermost first, as the page's units: a
   * surface opened under them is sent them (\`SurfaceBoxUpdate.clips\`).
   */
  private readonly clipStack: SurfaceClip[] = [];
  /** The surfaces this frame's walk opened, in the order it opened them. */
  private readonly surfacesWalked = new Set<string>();
  /** The surfaces in the order they are painted, as last sent (\`SurfaceFrameUpdate.order\`). */
  private surfaceOrder: string[] = [];
  /** Nodes lifted to the page while they move (\`setMotionLift\`), by id: what was last sent of each. */
  private readonly pageLifts = new Map<string, PageLiftSent>();
  /** The lifts this frame's damage left out, the page drawing them (\`drawnElsewhere\`). */
  private readonly liftsPassed = new Set<UiNode>();
  /** One of \`liftsPassed\` the walk let go of: drawn nowhere, so the frame is drawn again whole. */
  private passedLiftLanded = false;
  /** Of each surface content, the nodes lifted when its tiles were last brought up to date (\`tileLiftsOf\`). */
  private readonly tileLifts = new WeakMap<UiNode, ReadonlySet<UiNode>>();
  /** The clips around what is walked in a surface's content, in its units (\`contentClip\`). */
  private readonly contentClipStack: SurfaceClip[] = [];
  /** While a lifted node holding others is drawn at rest, the ones its walk meets (\`noteNested\`). */
  private nesting: Nesting | null = null;
  /**
   * While the frame walks a \`surfaceLive\` subtree to lift what moves in
   * it (\`walkLiveLifts\`): the nodes on the way to those, the only ones
   * walked.
   */
  private liftPath: ReadonlySet<UiNode> | null = null;
  /** The \`surfaceLive\` subtree \`walkLiveLifts\` walks. */
  private liveRoot: UiNode | null = null;
  /** The clips around what is walked on the page, as the frame applies them, for a lift's landing picture. */
  private readonly restClips: RestClip[] = [];
  /** See \`UiRenderer.canvasDrawn\`. */
  canvasDrawn = true;
  /** The clips of a surface's content around what is drawn, in the walk's pixels: a lift's there cut its landing. */
  private readonly contentRestClips: RestClip[] = [];
  /**
   * \`unseenDepth\` just inside the surface content being walked: the empty
   * clip the content is walked under, and nothing else unseen. -1 outside one.
   */
  private contentUnseen = -1;
  /** The lifted nodes in the order they are painted, as last sent (\`SurfaceFrameUpdate.liftOrder\`). */
  private pageLiftOrder: string[] = [];
  /** The node drawn at rest for its lift's picture: its own transform and opacity are the page's. */
  private restingNode: UiNode | null = null;
  /** The content whose tile \`drawTile\` is painting. */
  private tileContent: UiNode | null = null;
  /** The node a kept subtree's picture is being drawn of (\`keptPainter\`); null outside one. */
  private keptRoot: UiNode | null = null;
  /** Layers this frame's budget held back: nothing of them is shown yet, on a layer or a tile. */
  private readonly deferredLayers = new Set<UiNode>();
  /**
   * Layers a tile was painted over without clearing where they lie: held
   * back, or not drawn by a frame yet. What lies under them on the tile (a
   * section's colour) stays there until the tile is painted again, which
   * nothing else asks for, so their layer, once it comes, asks for it.
   */
  private readonly uncutLayers = new Set<UiNode>();
  /** Where such layers came, in their surface's content units, for its tiles to paint again. */
  private readonly cutsDue = new Map<string, ContentRect[]>();
  /** A layer turned to drawing directly: every tile is painted again, with it. */
  private tilesStale = false;
  /** Surfaces left unpainted while hidden (\`renderSurfaceTiles\`), to be painted whole once shown. */
  private readonly surfacesHidden = new Set<string>();
  /** The surfaces hidden, as last sent to the page (\`SurfaceFrameUpdate.hidden\`). */
  private surfacesHiddenSent: string[] = [];
  /**
   * Layers turned to drawing directly that the page still shows, until
   * their tiles are in (\`handOffHidden\`): where the page shows each, and
   * where it lies now.
   */
  private readonly layersHiding = new Map<
    UiNode,
    { readonly layer: SentLayer; readonly under: readonly ContentRect[] }
  >();
  /** Layers kept again that the tiles still draw, until \`tilesHoldUntil\` (\`releaseTileHolds\`). */
  private readonly layersHeldInTiles = new Set<UiNode>();
  /**
   * Nodes that held only layers when last changed (see \`movesOnlyLayers\`):
   * a change to one moves pictures the page holds, and nothing on a tile.
   */
  private readonly layersOnly = new WeakSet<UiNode>();
  /**
   * What a plain box filled with one colour fills itself with, and the
   * edge it paints, as last seen on a tile (see \`plainFill\`): a box that
   * fills the same and only moves or resizes changes the pixels along its
   * edges, old and new, and between them, not the whole of its inside.
   */
  private fills = new WeakMap<UiNode, PlainFill>();
  /**
   * The boxes that painted only their border when they last changed: a
   * change to one paints the strips along its edges. A box that has only
   * now let go of its fill has it on the tiles still, inside the strips.
   */
  private rings = new WeakSet<UiNode>();
  /**
   * Such nodes moving, by where they were before they began, in content
   * units: their tiles are painted again, once, on the first frame they
   * hold still (see \`contentChanges\`).
   */
  private readonly layerMovesDue = new Map<UiNode, ContentRect | null>();
  /**
   * The device pixels the walk draws within: the surface's, or a kept
   * subtree's or a scroll layer's canvas while it is drawn into. An
   * opacity group's region is cut to them.
   */
  private boundsWidth = 0;
  private boundsHeight = 0;

  /** What the raster cache did since the last reset, or null with it off. For budget specs. */
  get rasterCacheStats(): RasterCache['stats'] | null {
    return this.rasters?.stats ?? null;
  }

  /** How many frames were drawn whole and in part, and how much of them. */
  get damageStats(): FrameDamageStats {
    return this.damage.stats;
  }

  resetDamageStats(): void {
    this.damage.resetStats();
  }

  repaintComing(): boolean {
    this.repaintAsked = true;
    return true;
  }

  /**
   * What the frame \`nextRepaint\` asked for draws: the kept subtrees the
   * raster cache waits to draw sharp, where they lie, and the content of
   * a surface whose zoom has rested, for its layers to be drawn at its
   * scale; a surface's tiles and floor need the frame alone. Asked for by
   * marking the root, the frame drew the whole canvas again: during a
   * board's pinch, ten times a second in a Mockz editor (2026-12-11).
   * Anything else that waits, or a subtree not known, draws it whole.
   */
  private placeRepaint(now: number): void {
    const drawn: UiNode[] = [];
    // A surface's content holding one walks, as a pan or a stop would not (\`contentStill\`).
    const walk = (node: UiNode): void => {
      for (let at: UiNode | null = node; at !== null; at = at.parent) {
        if (at.properties.get('surfaceContent') === true) {
          this.contentsWalked.add(at);
        }
      }
    };
    if (this.restDue !== undefined && this.restDue <= now) {
      for (const content of this.surfaceContents.values()) {
        if (content.node !== null) {
          drawn.push(content.node);
          walk(content.node);
        }
      }
    }
    const kept = this.rasters?.nextRepaint;
    let whole = false;
    if (kept !== undefined && kept <= now) {
      const wanting = this.rasters!.wanting;
      whole = wanting.unplaced;
      for (const node of wanting.nodes) {
        drawn.push(node);
        walk(node);
      }
    }
    const pictures = paintPictures.nextRepaint;
    if (pictures !== undefined && pictures <= now) {
      whole = true;
    }
    // A move of layers alone that has held still: its tiles are painted again where it began and where it is, as
    // its content is walked (\`settleLayerMoves\`), which takes the frame alone. Drawn whole for it, the canvas was
    // copied whole to the page on most frames of a pan over a board at fit, as the frames the board builds near the
    // view came and went: WebKit dropped up to 17 frames a pan (Mockz, 2026-12-21).
    for (const node of this.layerMovesDue.keys()) {
      const content = surfaceContentOf(node);
      if (content === null) {
        whole = true;
        break;
      }
      drawn.push(content);
      walk(content);
    }
    // A scroll container held still long enough, drawn directly where it lies.
    if (this.layers !== null) {
      drawn.push(...this.layers.restingBy(now));
    }
    // Walked to, a lift whose landing picture is due draws it (\`sendLift\`). Asked for once: one the walk does not
    // reach draws it when it is next sent.
    for (const sent of this.pageLifts.values()) {
      if (sent.landingDue) {
        sent.landingDue = false;
        drawn.push(sent.node);
      }
    }
    if (whole) {
      this.damage.invalidate();
    } else {
      this.damage.alsoDraw(drawn);
    }
  }

  /**
   * When a frame is wanted though nothing changes: a zoom settling, whose kept pixels are then drawn sharp, or
   * a surface's tiles at a new level still being painted.
   */
  /** Whether a lift waits for its landing picture (\`PageLiftSent.landingDue\`). */
  private landingDue(): boolean {
    for (const sent of this.pageLifts.values()) {
      if (sent.landingDue) {
        return true;
      }
    }
    return false;
  }

  nextRepaint(): number | undefined {
    const rest = this.restDue;
    const kept = rest === undefined ? this.rasters?.nextRepaint : Math.min(rest, this.rasters?.nextRepaint ?? Infinity);
    const pictures = paintPictures.nextRepaint;
    const soonest = kept === undefined ? pictures : pictures === undefined ? kept : Math.min(kept, pictures);
    if (this.tilesWanted || this.layerMovesDue.size > 0 || this.landingDue()) {
      return performance.now();
    }
    // A left layer is dropped at the latest by a frame after its time (\`settleLeftLayers\`).
    let left: number | undefined;
    for (const { since } of this.leftLayers.values()) {
      left = Math.min(left ?? Infinity, since + LEFT_LAYER_MS);
    }
    let floor = left === undefined ? this.floorDue : Math.min(left, this.floorDue ?? Infinity);
    if (this.softDue !== undefined) {
      floor = Math.min(floor ?? Infinity, this.softDue);
    }
    const resting = this.layers?.restDue;
    if (resting !== undefined) {
      floor = Math.min(floor ?? Infinity, resting);
    }
    return floor === undefined ? soonest : soonest === undefined ? floor : Math.min(floor, soonest);
  }

  /**
   * Between frames, until `deadline`: builds a scroll container's layer
   * ahead of its first scroll (`buildLayerAhead`), then makes the
   * the bands of the layers above and below their viewports
   * (\`fillBands\`), then makes the pictures of `paint` nodes about to
   * scroll into view; true when it stopped with more to make. See
   * `UiRenderer.prepareAhead`.
   *
   * **Why.** A painter runs the first time its node is drawn, and a
   * picture is drawn first in the frame it scrolls into view: a plot or
   * a drawing coming up from below cost that frame 1.5 to 2.5 ms of
   * recording and rasterising, and it was those frames, with whatever
   * else landed in them, that went past 8 ms on a long worksheet. A
   * frame of a scroll takes a millisecond or two of the sixteen there
   * are, so the rest of the gap is where the picture is made instead.
   *
   * **Which.** Nodes with no picture yet, within a screen of the
   * visible surface, nearest first, at the scale `draw` will ask for:
   * the whole transform's, from where the node is drawn. A picture made
   * at a scale `draw` does not then ask for is made again by `draw`,
   * as it would have been; one made for a node that never shows costs
   * the time, which is bounded by the band. Finding them costs a
   * `screenBox` for each node with no picture, every turn: 45 ms over
   * a scroll down a long Calcwright sheet, almost all for nodes nowhere
   * near the view. One more than `AHEAD_FAR_SCREENS` away is looked at
   * again only after `AHEAD_FAR_TURNS` turns; one missed for it is
   * drawn the way it was before there was a `prepareAhead`.
   *
   * Last, the kept pixels of `rasterize` subtrees off screen
   * (`rastersAhead`), which may answer with the time to be asked again.
   */
  prepareAhead(
    layout: LayoutReader,
    deadline: number,
    clock: () => number = () => performance.now()
  ): boolean | number {
    if (
      this.buildLayerAhead(layout, deadline, clock) ||
      this.fillBands(layout, deadline, clock) ||
      this.picturesAhead(layout, deadline, clock)
    ) {
      return true;
    }
    return this.rastersAhead(layout, deadline, clock);
  }

  /**
   * The pictures of `paint` nodes about to scroll into view; true when it
   * stopped with more to make. See `prepareAhead`.
   *
   * The search keeps its place across turns (`picturesScan`): on a Mockz
   * board, three thousand painted nodes, it alone took 15 to 19 ms, more
   * than a turn may have, and a turn that had to finish it and then make
   * one picture besides took 20 to 126 ms after every frame of a hover.
   * Now a turn stops at its deadline wherever it is, in the search or in
   * making, and the next goes on from there. What the search found is
   * looked at again before its picture is made, so a node moved or given
   * a picture by a frame in between is passed over.
   */
  private picturesAhead(layout: LayoutReader, deadline: number, clock: () => number): boolean {
    const nodes = layout.allPaintNodes?.();
    if (nodes === undefined || nodes.size === 0 || layout.screenBox === undefined) {
      this.picturesScan = null;
      return false;
    }
    const width = this.surface.logicalWidth;
    const height = this.surface.logicalHeight;
    if (!(width > 0) || !(height > 0)) {
      return false;
    }
    const dpr = this.surface.dpr;
    const reach = AHEAD_SCREENS * Math.max(width, height);
    const far = AHEAD_FAR_SCREENS * Math.max(width, height);
    let scan = this.picturesScan;
    if (scan === null || scan.nodes !== nodes) {
      scan = this.picturesScan = {
        nodes,
        iterator: nodes.values(),
        searching: true,
        turn: ++this.aheadTurn,
        found: [],
        next: 0
      };
    }
    // Whether this turn has done anything yet: each does at least one
    // node's worth, so turns that start past their deadline still end.
    let progressed = false;
    while (scan.searching) {
      progressed = true;
      const step = scan.iterator.next();
      if (step.done === true) {
        scan.searching = false;
        scan.found.sort((a, b) => a.distance - b.distance);
        break;
      }
      const node = step.value;
      if (
        !paintPictures.hasPicture(node) &&
        (this.aheadFarUntil.get(node) ?? 0) <= scan.turn &&
        (this.picturesAheadSkip.get(node) ?? 0) <= this.renderCount
      ) {
        const rec = layout.recordFor(node);
        if (rec !== undefined && rec.width > 0 && rec.height > 0) {
          const box = layout.screenBox(node);
          const distance = Math.max(0, -(box.x + box.width), box.x - width, -(box.y + box.height), box.y - height);
          if (distance > reach) {
            if (distance > far) {
              this.aheadFarUntil.set(node, scan.turn + AHEAD_FAR_TURNS);
            }
          } else {
            const s = (dpr * box.width) / rec.width;
            scan.found.push({ node, rec, distance, scale: pictureScale({ a: s, b: 0, c: 0, d: s }, dpr) });
          }
        }
      }
      if (clock() >= deadline) {
        return true;
      }
    }
    while (scan.next < scan.found.length) {
      if (progressed && clock() >= deadline) {
        return true;
      }
      progressed = true;
      const { node, rec, scale } = scan.found[scan.next++]!;
      // A frame since the search may have drawn it, or moved it.
      if (paintPictures.hasPicture(node) || layout.recordFor(node) !== rec) {
        continue;
      }
      if (!paintPictures.prepare(node, rec, dpr, scale, clock())) {
        // Nothing to make (no painter): looked for again only after
        // frames have drawn, or the turns would ask for it without end.
        this.picturesAheadSkip.set(node, this.renderCount + PICTURES_AHEAD_RETRY);
      }
    }
    this.picturesScan = null;
    return false;
  }

  /**
   * Draws the kept pixels of `rasterize` subtrees near the surface that
   * have none yet, nearest first, once no frame has been drawn for
   * `RASTER_AHEAD_QUIET_MS`. True when it stopped with more to draw; the
   * time to be asked again when it waits for that quiet; false when
   * there is nothing to draw. See `prepareAhead`.
   *
   * **Why.** A subtree is kept the first time a frame draws it, and a
   * frame draws only what is on screen. A zoom out over a Mockz board
   * brought thirty-three frames into view at once, each a 30 ms walk, and
   * the frame that drew them took a second. Drawn here, that frame
   * copies them.
   *
   * **When.** One walk is longer than a frame, so only after a quiet
   * spell, and one a turn: an input that arrives meanwhile waits for one
   * walk at most. Until then it asks only whether some subtree has no
   * pixels, not where any of them is: a pan asks after every frame, and
   * finding each of 1,500 on screen, to draw none, took 2 to 3 ms of the
   * time between two in Chrome. So where every one is out of reach it is asked once
   * more than it need be, when the quiet comes. Within
   * `RASTER_AHEAD_SCREENS` of the surface, at the
   * scale a frame would draw it at now or at `RASTER_AHEAD_SHARE` of the
   * surface's pixels, whichever is less, so a zoom out copies it and a pan
   * stretches a large one until it settles. Only while the cache holds
   * less than `AHEAD_PIXELS`: drawn ahead, nothing the frames drew is let
   * go. One it would not keep is tried again after `RASTER_AHEAD_RETRY`
   * frames.
   */
  private rastersAhead(layout: LayoutReader, deadline: number, clock: () => number): boolean | number {
    const rasters = this.rasters;
    const context = this.lastContext;
    const nodes = layout.allRasterizedNodes?.();
    if (
      rasters === null ||
      context === null ||
      this.disposed ||
      nodes === undefined ||
      nodes.size === 0 ||
      layout.screenBox === undefined
    ) {
      return false;
    }
    const width = this.surface.logicalWidth;
    const height = this.surface.logicalHeight;
    if (!(width > 0) || !(height > 0)) {
      return false;
    }
    const dpr = this.surface.dpr;
    const reach = RASTER_AHEAD_SCREENS * Math.max(width, height);
    const quiet = this.lastRenderAt + RASTER_AHEAD_QUIET_MS;
    const waiting = clock() < quiet;
    const ways: ScreenWays = new Map();
    let ahead: { node: UiNode; rec: LayoutRecord; box: LayoutBox; distance: number }[] | undefined;
    for (const node of nodes) {
      if (
        node.properties.get('rasterize') !== true ||
        node.properties.get('transform') !== undefined ||
        // Its picture is what it kept; drawn ahead, it would be what is beneath it now.
        node.properties.get('keepPicture') === true ||
        rasters.has(node) ||
        (this.rasterAheadSkip.get(node) ?? 0) > this.renderCount
      ) {
        continue;
      }
      const rec = layout.recordFor(node);
      if (rec === undefined || !(rec.width > 0) || !(rec.height > 0)) {
        continue;
      }
      if (waiting) {
        return quiet;
      }
      const box = layout.screenBoxVia?.(node, ways) ?? layout.screenBox(node);
      const distance = Math.max(0, -(box.x + box.width), box.x - width, -(box.y + box.height), box.y - height);
      // On screen it is the next frame's to draw.
      if (distance > 0 && distance <= reach) {
        (ahead ??= []).push({ node, rec, box, distance });
      }
    }
    if (ahead === undefined) {
      return false;
    }
    // The one part drawn first, so a subtree is finished before another is begun; then the nearest.
    ahead.sort(
      (a, b) => Number(rasters.hasPending(b.node)) - Number(rasters.hasPending(a.node)) || a.distance - b.distance
    );
    for (let k = 0; k < ahead.length; k++) {
      // One band at least, as for pictures: the searches before it may
      // have taken the turn's time already.
      if (k > 0 && clock() >= deadline) {
        return true;
      }
      const { node, rec, box } = ahead[k]!;
      const pixels = this.surface.physicalWidth * this.surface.physicalHeight * RASTER_AHEAD_SHARE;
      // In a surface, at the step of the scale its layers are kept at, so that coming on screen it is not drawn again.
      const surface = this.surfaceOf(node);
      const camera = surface === null ? undefined : this.surfaceCameras.get(surface);
      const snap = camera === undefined ? 1 : (this.layerSnap(surface!, camera) ?? 1);
      const scale = Math.min((snap * dpr * box.width) / rec.width, Math.sqrt(pixels / (rec.width * rec.height)));
      const drawn = rasters.prepareInBands(
        node,
        rec,
        scale,
        dpr * box.x,
        dpr * box.y,
        deadline,
        this.keptBandPainter(node, context),
        clock
      );
      if (drawn === 'more') {
        return true;
      }
      if (drawn === 'refused') {
        this.rasterAheadSkip.set(node, this.renderCount + RASTER_AHEAD_RETRY);
        continue;
      }
      // In a surface, the page shows it from now on: sent as soon as it is drawn.
      if (camera !== undefined) {
        this.noteLayer(
          node,
          rec,
          surface!,
          camera,
          layout,
          dpr * box.x,
          dpr * box.y,
          (dpr * box.width) / rec.width,
          (dpr * box.height) / rec.height
        );
      }
    }
    return false;
  }

  /**
   * Gives the scroll containers the last frame drew directly a layer
   * now, between frames, so that their first scroll copies the layer
   * and paints the strip it exposed; true when the deadline stopped it
   * with more to build. See `prepareAhead`.
   *
   * **Why.** A container gets a layer only once it has scrolled for
   * `SCROLL_LAYER_SETTLE_FRAMES` frames running, so the first frames of
   * the first scroll each drew its whole viewport directly and the last
   * of them drew it again into the new layer: 4 to 8 ms each on a long
   * Calcwright sheet, where every later frame of a scroll is 1 or 2.
   * The settle rule is about frames: a layer built in one and dropped
   * by the next is paid for inside both. Built here it costs a frame
   * nothing.
   *
   * **Which, and how often.** The candidates, largest first, as long as
   * the layers waiting ahead together cover no more than the surface
   * and its bands: each is two canvases the size of its viewport and
   * bands. Only the viewport is painted here; the bands are
   * \`fillBands\`'s, after. A container that
   * scrolls along with another (a gutter following a page) is a
   * candidate too, and its first frames were the same cost. One dropped before it served a scroll is common enough —
   * the app opened another document, or hid the container for a frame —
   * but a container whose layers built ahead keep being dropped is
   * given no more, after `MAX_UNUSED_AHEAD`, until a scroll has used a
   * layer there. One that holds something a layer cannot keep is
   * refused at once, as in a frame.
   */
  private buildLayerAhead(layout: LayoutReader, deadline: number, clock: () => number): boolean {
    const layers = this.layers;
    if (layers === null) {
      return false;
    }
    const context = this.lastContext;
    const candidates = this.layerCandidates;
    let room = this.surface.physicalWidth * this.surface.physicalHeight * (1 + 2 * this.overscan);
    for (const node of this.layersAhead) {
      const layer = layers.get(node);
      if (layer === undefined) {
        // Dropped before it served a scroll.
        this.aheadUnused.set(node, (this.aheadUnused.get(node) ?? 0) + 1);
        this.layersAhead.delete(node);
      } else {
        room -= layer.width * layer.height;
      }
    }
    if (context === null || candidates.size === 0 || this.disposed) {
      return false;
    }
    const wanted = [...candidates]
      .filter(
        ([node, { rec }]) =>
          layout.recordFor(node) === rec &&
          (this.aheadUnused.get(node) ?? 0) < MAX_UNUSED_AHEAD &&
          layers.mayBuildAhead(node)
      )
      .sort((a, b) => b[1].placement.width * b[1].placement.height - a[1].placement.width * a[1].placement.height);
    for (const [node, { placement, rec }] of wanted) {
      const band = this.bandFor(rec, placement);
      const area = placement.width * (placement.height + 2 * band);
      if (area > room || !layers.mayBuildAhead(node)) {
        candidates.delete(node);
        continue;
      }
      if (this.holdsPageLift(node) || this.holdsSurface(node)) {
        // Its walk would draw the lift into it, and let go of it on the page mid-push: built once it has landed. One
        // with a surface in it would be refused as soon as it was built.
        continue;
      }
      if (clock() >= deadline) {
        return true;
      }
      candidates.delete(node);
      const layer = layers.create(node, placement, rec, band);
      if (layer === null) {
        continue;
      }
      room -= area;
      this.layersAhead.add(node);
      const volatileBefore = this.volatileDraws;
      const liftedBefore = this.liftedPass.length;
      const liftsBefore = this.liftsInLayers;
      this.paintLayer(layer, null, node, rec, context);
      layers.remember(layer, node, context.layout);
      // Not composited yet: the next frame that reaches it brings it up
      // to date and copies it, as for any layer a frame left standing.
      layer.used = false;
      if (
        this.volatileDraws !== volatileBefore ||
        this.liftedPass.length !== liftedBefore ||
        this.liftsInLayers !== liftsBefore
      ) {
        // Something in it follows the clock, or is drawn outside it.
        this.liftedPass.length = liftedBefore;
        layers.refuse(node);
        this.layersAhead.delete(node);
      }
    }
    candidates.clear();
    return false;
  }

  /**
   * Paints the bands of the layers above and below their viewports, a
   * few rows a walk, until \`deadline\`; true when it stopped with rows
   * still to paint. See \`SCROLL_LAYER_OVERSCAN\` for why.
   *
   * Painted with the last frame's context, as a layer built ahead is:
   * the next frame's changes are drawn over it as damage, the band rows
   * included once they are right. Something met there that a layer
   * cannot keep refuses the layer, as in a frame.
   */
  private fillBands(layout: LayoutReader, deadline: number, clock: () => number): boolean {
    const context = this.lastContext;
    const layers = this.layers;
    if (context === null || this.disposed || layers === null || !layers.idle) {
      return false;
    }
    for (const [node, layer] of layers.unfilled()) {
      const rec = layout.recordFor(node);
      // Holding a lift, filled once it has landed, as a layer built ahead is (\`holdsPageLift\`).
      if (rec === undefined || this.holdsPageLift(node)) {
        continue;
      }
      const rows = Math.max(1, Math.ceil(layer.viewHeight / BAND_STEPS));
      for (let band = layers.nextBand(layer, rows); band !== null; band = layers.nextBand(layer, rows)) {
        if (clock() >= deadline) {
          return true;
        }
        const front = layer.frontContext;
        // Rows are drawn where their drift puts them on the canvas.
        front.setTransform(1, 0, 0, 1, 0, layer.drift);
        front.clearRect(band.x, band.y, band.width, band.height);
        const volatileBefore = this.volatileDraws;
        const liftedBefore = this.liftedPass.length;
        const liftsBefore = this.liftsInLayers;
        this.paintLayer(layer, [band], node, rec, context);
        layers.painted(layer, band);
        if (
          this.volatileDraws !== volatileBefore ||
          this.liftedPass.length !== liftedBefore ||
          this.liftsInLayers !== liftsBefore
        ) {
          this.liftedPass.length = liftedBefore;
          layers.refuse(node);
          break;
        }
      }
    }
    return false;
  }

  /**
   * Whether a node the page has lifted lies inside \`container\`: work on
   * its layer between frames would draw the lift into it and let go of it
   * on the page, as Play's first push did when its stage first scrolled.
   */
  private holdsPageLift(container: UiNode): boolean {
    for (const sent of this.pageLifts.values()) {
      for (let at = sent.node.parent; at !== null; at = at.parent) {
        if (at === container) {
          return true;
        }
      }
    }
    return false;
  }

  /** Whether a surface the page shows lies inside \`container\`, which a scroll layer cannot hold (\`liftsInLayers\`). */
  private holdsSurface(container: UiNode): boolean {
    for (const { owner } of this.surfaceContents.values()) {
      for (let at = owner.parent; at !== null; at = at.parent) {
        if (at === container) {
          return true;
        }
      }
    }
    return false;
  }

  /** How many rows each band of a new layer for the container has: none for one that does not scroll vertically. */
  private bandFor(rec: LayoutRecord, placement: LayerPlacement): number {
    return rec.contentHeight > rec.height + 0.5 ? Math.round(this.overscan * placement.height) : 0;
  }

  /** The last frame's context, which `prepareAhead` walks a layer with. */
  private lastContext: RenderContext | null = null;
  /** When the last frame was drawn, on the `performance.now` clock, and how many have been. */
  private lastRenderAt = -Infinity;
  private renderCount = 0;
  /** Kept subtrees the cache would not take ahead, and the frame count from which to try again. */
  private readonly rasterAheadSkip = new WeakMap<UiNode, number>();
  /** Painted nodes with no picture to make ahead, and the frame count from which to look again. */
  private readonly picturesAheadSkip = new WeakMap<UiNode, number>();
  /**
   * Scroll containers the last frame drew directly, for want of a
   * layer, that have something to scroll: what `prepareAhead` may build
   * a layer for, where the frame placed them.
   */
  private readonly layerCandidates = new Map<UiNode, { placement: LayerPlacement; rec: LayoutRecord }>();
  /** The containers whose layers were built ahead and have not served a scroll yet. */
  private readonly layersAhead = new Set<UiNode>();
  /**
   * How many layers built ahead each container has had dropped before
   * they served a scroll. At `MAX_UNUSED_AHEAD` it is given no more
   * until a scroll has used a layer there.
   */
  private readonly aheadUnused = new WeakMap<UiNode, number>();

  /** `prepareAhead`'s searches for pictures to make, and the search each far node is next looked at in. */
  private aheadTurn = 0;
  /** The search `picturesAhead` is part way through, and what it has found; null between searches. */
  private picturesScan: {
    readonly nodes: ReadonlySet<UiNode>;
    readonly iterator: Iterator<UiNode>;
    searching: boolean;
    readonly turn: number;
    readonly found: { node: UiNode; rec: LayoutRecord; distance: number; scale: number }[];
    next: number;
  } | null = null;
  private readonly aheadFarUntil = new WeakMap<UiNode, number>();

  /** Text kept as pixels; see `TextRasterCache.ts`. */
  /** A lift's picture drawn as the frame draws it (\`drawAtRest\`): its text is copied from \`textCache\`, as the frame's is. */
  private restTextCopied = false;
  private readonly textCache: TextRasterCache | null;

  /** What the text cache did since the last reset, or null with it off. For budget specs. */
  get textCacheStats(): TextRasterCache['stats'] | null {
    return this.textCache?.stats ?? null;
  }

  /** What the scroll layers did since the last reset. For budget specs. */
  get scrollLayerStats(): ScrollLayerStats {
    return this.layers?.stats ?? { built: 0, composited: 0, shifted: 0, copied: 0, dropped: 0 };
  }

  resetScrollLayerStats(): void {
    this.layers?.resetStats();
  }

  private get surface(): CanvasSurface {
    return this.options.surface;
  }

  /** A 2D context needs no asynchronous setup. */
  initialize(): Promise<void> {
    return Promise.resolve();
  }

  get isReady(): boolean {
    return !this.disposed;
  }

  resize(width: number, height: number, dpr: number): void {
    this.surface.setLogicalSize(width, height, dpr);
    this.layers?.dropAll();
    this.damage.invalidate();
  }

  /** A restored scroll layer reads as healthy and holds nothing. */
  surfaceRestored(): void {
    this.layers?.dropAll();
    this.textCache?.dropAll();
    this.rasters?.dropAll();
    this.groups.length = 0;
    this.damage.invalidate();
  }

  /** See `UiRenderer.surfaceShown`. Kept subtrees are checked one by one rather than all let go. */
  surfaceShown(): void {
    this.layers?.dropAll();
    this.textCache?.dropAll();
    this.rasters?.dropTakenBack();
    this.groups.length = 0;
    this.damage.invalidate();
  }

  /** Kept subtrees, and everything on the surface, were drawn with the fallback face. */
  fontsChanged(): void {
    for (const set of [
      ...this.surfaceTiles.values(),
      ...this.surfaceLiveTiles.values(),
      ...this.surfaceFloors.values()
    ]) {
      for (const tile of set.tiles.values()) {
        tile.stale = true;
      }
    }
    this.surfaceLiveLists.clear();
    this.rasters?.dropAll();
    this.damage.invalidate();
  }

  dispose(): void {
    this.disposed = true;
    this.scaledImages.dispose();
    this.layers?.dropAll();
    this.textCache?.dropAll();
    this.rasters?.dropAll();
    this.groups.length = 0;
  }

  render(root: UiNode, context: RenderContext): void {
    // Until a walk draws on it, or a frame is drawn whole; one that threw part way drew who knows what.
    this.canvasDrawn = true;
    // Empty after every walk; a walk that threw part way left what it was inside.
    this.clipStack.length = 0;
    this.childIndex.observe(context.changes, context.layout);
    this.indexing = this.childIndex.beginBuild(context.layout);
    try {
      this.renderFrame(root, context);
    } finally {
      this.indexing = false;
    }
    if (loadingAfterFirstFrame === undefined) {
      loadCanvas2DAfterFirstFrame().catch(() => {
        // Not to be had (offline, say): every subtree is drawn directly, as with \`scrollLayers\` and \`rasterCache\` off.
      });
    }
  }

  private renderFrame(root: UiNode, context: RenderContext): void {
    // Through a context that holds a scroll offset of millions of pixels
    // in doubles, so a row at the bottom of a five-million-row grid lands
    // on its pixel; see `PreciseContext`.
    const raw = this.surface.getContext2D();
    const ctx = this.precise === null ? (this.precise = new PreciseContext(raw)) : this.precise.reset(raw);
    const dpr = this.surface.dpr;
    const width = this.surface.physicalWidth;
    const height = this.surface.physicalHeight;
    // Null draws the whole surface; otherwise only these rectangles,
    // which may be none at all. Turned off, every frame is drawn whole.
    if (this.options.dirtyRects === false) {
      this.damage.invalidate();
    }
    // Counted on every frame, those drawn in part too: how many frames
    // text has been still decides whether it is copied or drawn
    // directly, and the two differ by a shade in a glyph's edge. Counting
    // only whole frames left text drawn one way after a run of partial
    // frames where a whole frame would have drawn it the other. Text
    // whose direct drawing ends now is counted as repainted, before the
    // damage and the layers read the changes: what the surface or a
    // layer kept of it is a direct draw, which a whole frame would now
    // draw as a copy (see `TextRasterCache`).
    this.useAfterFirstFrame();
    const frameContext = withRepainted(context, this.textCache?.beginFrame());
    this.lastContext = frameContext;
    this.lastRenderAt = performance.now();
    this.renderCount++;
    this.contentsWalked.clear();
    this.contentsReached.clear();
    const asked = this.repaintAsked;
    if (asked) {
      this.repaintAsked = false;
      this.placeRepaint(this.lastRenderAt);
    }
    const { restDue } = this;
    const keptDrawn = asked && (this.rasters?.nextRepaint ?? Infinity) <= this.lastRenderAt;
    this.restDue = undefined;
    this.layerCandidates.clear();
    this.deferredLayers.clear();
    // Before the tiles are painted: where a layer that stays a while lay, they cut it out on this frame.
    this.leaveGoneLayers(context.layout, true);
    this.liftsPassed.clear();
    this.passedLiftLanded = false;
    let damage = this.damage.begin(root, frameContext, dpr, width, height);
    this.canvasDrawn = damage === null || this.damage.drawsCanvas;
    // What waits to be drawn sharp waits on through a frame for something else, which does not reach it: a caret
    // that blinked while a board was drawn sharp left the rest of it blurred. Not while the page moves a camera,
    // whose stop asks for all of it (\`surfaceMoving\`).
    const passing = damage !== null && this.surfacesMoving.size === 0;
    if (passing && !asked && restDue !== undefined && restDue <= this.lastRenderAt) {
      this.restDue = restDue;
    }
    if (!this.layerTransformsChanged && this.surfaceLayers.size > 0) {
      const changes = frameContext.changes;
      if (changes === undefined) {
        this.layerTransformsChanged = true;
      } else {
        for (const [node, flags] of changes.frame.entries()) {
          if ((flags & DirtyFlags.Transform) !== 0 && insideSurfaceContent(node)) {
            this.layerTransformsChanged = true;
            break;
          }
        }
      }
    }
    this.liftedDrawn = [];
    this.boundaryLiftedDrawn = false;
    this.boundsWidth = width;
    this.boundsHeight = height;
    const layout = frameContext.layout;
    this.rasters?.beginFrame(
      frameContext.changes,
      width * height,
      (node, kept, from) => keptRect(node, kept, layout, from),
      passing && !keptDrawn
    );
    paintPictures.beginFrame(width * height);
    this.notePageLiftChanges(frameContext.changes);
    this.layers?.beginFrame(this.scrollLayersOn ? frameContext.changes : undefined, dpr, width, height);
    if (damage === null) {
      this.beginFrame(ctx);
      this.walk(root, frameContext, ctx, 0, 0, this.surface.logicalWidth, this.surface.logicalHeight, false);
      if (frameContext.overlay !== undefined && frameContext.overlay.length > 0) {
        drawOverlayShapes(ctx, frameContext.overlay);
      }
    } else {
      // Rectangles far apart are walked apart, as a layer's strips are:
      // one walk over both would visit everything between them.
      for (const group of damageGroups(damage, 2 * SPILL * dpr)) {
        this.walkDamage(group, root, frameContext, ctx);
      }
      // A lift the damage left out to the page, which the walk then drew here instead: under no rectangle, it was
      // drawn nowhere, and one that entered with this frame is on the page nowhere either. Rare: drawn whole.
      if (this.passedLiftLanded) {
        damage = null;
        this.canvasDrawn = true;
        this.liftsPassed.clear();
        this.beginFrame(ctx);
        this.walk(root, frameContext, ctx, 0, 0, this.surface.logicalWidth, this.surface.logicalHeight, false);
        if (frameContext.overlay !== undefined && frameContext.overlay.length > 0) {
          drawOverlayShapes(ctx, frameContext.overlay);
        }
      }
    }
    if (this.surfaceContents.size > 0) {
      this.renderSurfaceTiles(frameContext);
    }
    // A layer not reached by a frame drawn in part was not drawn over
    // either, so it still holds what is on the surface.
    this.layers?.endFrame(damage !== null);
    // Text kept for a node not drawn lately is let go, and a frame drawn
    // in part draws only a little of it, so only a whole frame lets go.
    if (damage === null) {
      this.textCache?.endFrame();
    }
    this.rasters?.endFrame();
    paintPictures.endFrame();
    this.damage.end(this.liftedDrawn, this.boundaryLiftedDrawn);
  }

  /** One walk of the tree from the root, culled to a region in layout-root pixels. */
  private walk(
    root: UiNode,
    context: RenderContext,
    ctx: Canvas2DContext,
    x: number,
    y: number,
    width: number,
    height: number,
    partial: boolean
  ): void {
    this.cullStack.length = 0;
    this.cullX = x;
    this.cullY = y;
    this.cullWidth = width;
    this.cullHeight = height;
    this.liftedPass.length = 0;
    // A property the scratch folded last frame may have changed since,
    // so ownership does not carry across frames. Nothing observes it
    // today — every check follows an unconditional resolve of the same
    // node within one `renderNode` — but the field would otherwise be
    // a true statement about the wrong frame.
    this.paintOwner = null;
    this.layerDepth = 0;
    this.groupDepth = 0;
    this.unseenDepth = 0;
    this.rasterDepth = 0;
    this.walkingPart = partial;
    this.renderNode(root, context, ctx, true, false);
    if (partial) {
      // The lifted nodes the last whole walk met, whether or not this one
      // reached them, in the same order: drawn over the rest and clipped
      // to the damage like it, so a rectangle under a popover gets the
      // popover back.
      this.liftedPass.length = 0;
      this.liftedPass.push(...this.liftedTop);
    } else {
      this.liftedTop = this.liftedPass.slice();
    }
    this.renderLifted(context, ctx);
  }

  /**
   * Clears and draws again the damaged rectangles (device pixels), and
   * only them: the walk is clipped to them and culled to what reaches
   * them a \`SPILL\` away, as a scroll layer's strip is. Clipped rather
   * than culled alone, because a node the walk reaches paints wherever
   * it paints, and everything outside the rectangles is right already.
   */
  private walkDamage(rects: readonly LayerRect[], root: UiNode, context: RenderContext, ctx: Canvas2DContext): void {
    const dpr = this.surface.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.save();
    ctx.beginPath();
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const rect of rects) {
      ctx.rect(rect.x, rect.y, rect.width, rect.height);
      left = Math.min(left, rect.x);
      top = Math.min(top, rect.y);
      right = Math.max(right, rect.x + rect.width);
      bottom = Math.max(bottom, rect.y + rect.height);
    }
    ctx.clip();
    for (const rect of rects) {
      ctx.clearRect(rect.x, rect.y, rect.width, rect.height);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const x0 = Math.max(0, left / dpr - SPILL);
    const y0 = Math.max(0, top / dpr - SPILL);
    const x1 = Math.min(this.surface.logicalWidth, right / dpr + SPILL);
    const y1 = Math.min(this.surface.logicalHeight, bottom / dpr + SPILL);
    try {
      this.walk(root, context, ctx, x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0), true);
    } finally {
      ctx.restore();
    }
  }

  /**
   * Something drawn now that follows the clock rather than a property:
   * a scroll layer or a kept subtree will not keep it, and the next
   * frame draws it again wherever it landed on the surface.
   *
   * \`freezable\`: something a lift's picture may hold as it is for the
   * length of an entrance or an exit (a caret, a scrollbar thumb as it
   * fades), as a panel on the move is not read closely. Drawn at rest
   * for a lift (\`drawAtRest\`), it is not counted.
   */
  private noteVolatile(
    ctx: Canvas2DContext,
    rec: { x: number; y: number; width: number; height: number },
    freezable = false
  ): void {
    if (this.tileMode || (freezable && this.restingNode !== null)) {
      return;
    }
    this.volatileDraws++;
    if (this.unseenDepth > 0 && this.layerDepth === 0 && this.groupDepth === 0 && this.rasterDepth === 0) {
      // In a surface's content, which the frame walks under a clip that lets nothing through: no pixel of the canvas
      // follows the clock here, the page shows the content from its tiles. Noted, the box was drawn over on the next
      // frame, which changed nothing, and a frame that draws on the canvas is copied whole to the page: a caret in a
      // view the page scrolls sent the whole canvas after every blink and every key (700,000 pixels of a small
      // window; a quarter of a keystroke's time in WebKitGTK).
      return;
    }
    const m = this.layerDepth > 0 || this.groupDepth > 0 || this.rasterDepth > 0 ? undefined : ctx.getTransform?.();
    if (m === undefined) {
      this.damage.noteVolatile(null);
      return;
    }
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const px of [rec.x - SPILL, rec.x + rec.width + SPILL]) {
      for (const py of [rec.y - SPILL, rec.y + rec.height + SPILL]) {
        const x = m.a * px + m.c * py + m.e;
        const y = m.b * px + m.d * py + m.f;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    const x = Math.max(0, Math.floor(left));
    const y = Math.max(0, Math.floor(top));
    const width = Math.min(this.surface.physicalWidth, Math.ceil(right)) - x;
    const height = Math.min(this.surface.physicalHeight, Math.ceil(bottom)) - y;
    // In a surface's content, walked under a clip that lets nothing through: the page shows it.
    this.damage.noteVolatile({ x, y, width, height }, this.surfaceCamera !== null && this.unseenDepth > 0);
  }

  /**
   * Tells the damage which nodes the page draws: a surface's content
   * whose own box paints nothing, and everything inside one, walked
   * under a clip that lets nothing through. A content that paints a
   * background, a border or a shadow paints them here, over the surface,
   * and is damaged as any node is.
   */
  private withSurfaceContents(damage: FrameDamage): FrameDamage {
    // The `surfaceContent` box of a surface this frame hands to the page.
    const handedOver = (node: UiNode): boolean => {
      if (node.properties.get('surfaceContent') !== true) {
        return false;
      }
      for (const surface of this.surfaceContents.values()) {
        if (surface.node === node) {
          return true;
        }
      }
      return false;
    };
    damage.drawnElsewhere = (node, takenFrom) => {
      // A node taken out of the tree has no parent; where it was drawn is decided by the one it was taken from.
      const up = (at: UiNode): UiNode | null => (at === node && takenFrom !== undefined ? takenFrom : at.parent);
      // In a lift the page moves, or one that enters with this frame: what changes in it changes nothing this
      // canvas holds, the page draws it (its picture is drawn again when its subtree changes). Drawn here, a
      // HighGuide tray sliding in over Mockz's Play drew the whole canvas again and copied it whole to the page on
      // the frame it opened and on each frame of its slide, 25 to 40 ms of the worker's. One the walk then lets go of
      // is drawn here by the next frame (\`landPageLift\`).
      const added = this.lastContext?.changes?.moved?.nodes;
      for (let at: UiNode | null = node; at !== null; at = up(at)) {
        if (
          (this.pageLifts.size > 0 && this.liftedOverTiles(at)) ||
          (added !== undefined && added.get(at)?.added === true && motionLiftOf(at) !== undefined)
        ) {
          this.liftsPassed.add(at);
          return true;
        }
      }
      // The nearest content the page draws, past any that it does not: a scroll view's content inside a
      // board's is a `surfaceContent` box too (page scroll by default), and stopping there drew what changed
      // in it on this canvas, under the board's tiles, which kept what they held before.
      let content: UiNode | null = node;
      while (content !== null && !handedOver(content)) {
        content = up(content);
      }
      if (content === null) {
        return false;
      }
      if (content !== node) {
        return true;
      }
      // A zoom, or a rest, draws its layers again at the scale, all of them: the walk reaches them through
      // this pixel and takes in the surface's whole view there (`contentCull`).
      const paint = paintStateOf(node);
      return !paintsInk(node, paint) && paint.backdropBlur === 0;
    };
    return damage;
  }

  /**
   * Folds a node's style into the shared scratch and records that it
   * is now that node's. The one writer; see `paintOwner`.
   */
  private resolvePaint(node: UiNode): PaintState {
    this.paintOwner = node;
    this.paint = paintStateOf(node);
    return this.paint;
  }

  // -------------------------------------------------------------------------
  // Frame setup
  // -------------------------------------------------------------------------

  private beginFrame(ctx: Canvas2DContext): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.surface.physicalWidth, this.surface.physicalHeight);
    if (this.surface.dpr !== 1) {
      // All drawing stays in logical pixels; the backing store is
      // physical = logical × dpr.
      ctx.setTransform(this.surface.dpr, 0, 0, this.surface.dpr, 0, 0);
    }
  }

  // -------------------------------------------------------------------------
  // Traversal
  // -------------------------------------------------------------------------

  private renderNode(node: UiNode, context: RenderContext, ctx: Canvas2DContext, cull: boolean, lifted: boolean): void {
    const rec = context.layout.recordFor(node);
    if (rec === undefined || (this.liftPath !== null && !this.liftPath.has(node))) {
      return;
    }
    // Visibility from its own two properties rather than from the paint
    // state, and the cull test from the record alone, so that a node
    // this walk is about to discard never pays for the twenty-five or so
    // property resolutions the full state costs. A long list culls most
    // of what it walks, which is where that adds up. Not one the page is to
    // play, faded out on its first frame (a fade in from nothing): met here,
    // it is lifted on that frame, with what it comes in with. Left to the
    // next, a worker busy before then held it unseen until it was free.
    if (!isPaintVisible(node) && !(motionLiftOf(node) !== undefined && isFadedOut(node))) {
      if (this.surfaceCamera !== null && this.rasterDepth === 0) {
        this.fadeOutLayers(node, context);
      }
      return;
    }
    if (rec.lifted && !lifted) {
      // Held back for the top layer, and held back *before* the cull
      // test: a lifted node is nearly always somewhere its record box
      // is not — that is what it is for — so the box it would be culled
      // by says nothing about where it will be drawn.
      this.liftedPass.push(node);
      return;
    }
    // The page holds it where it sticks (\`stickyOnPage\`): drawn as a layer of its own at its place, its shift the page's.
    const onPage = this.stickyOnPage(node, context.layout) !== null;
    const sticky = (rec.stickyOffsetX !== 0 || rec.stickyOffsetY !== 0) && !(onPage && node === this.keptRoot);
    // By where its subtree may paint, not its own box: a node that
    // doesn't clip lets an absolute child stand anywhere. Not one the page
    // is to play (\`MotionLifts\` lifted it where its motion can be seen):
    // where it stands now says nothing of where its motion takes it. A
    // screen pushed in from past the edge was culled, and only lifted on a
    // later frame; a worker busy before then left the device empty.
    const liftsHere =
      !this.tileMode && this.rasterDepth === 0 && this.restingNode === null && motionLiftOf(node) !== undefined;
    if (cull && !liftsHere && !this.extentVisible(node, rec)) {
      return;
    }
    if (this.tileMode) {
      // The page draws it over the tiles while it is lifted: in them as well, it would show twice.
      if (node !== this.restingNode && this.liftedOverTiles(node)) {
        return;
      }
      if (this.drawingLive && node !== this.restingNode && motionLiftOf(node) !== undefined) {
        // In a live subtree (\`surfaceLive\`), which the frame's walk did not lift it from (\`walkLiveLifts\`).
        this.countLiftRefusal('live');
      }
    } else if (this.rasterDepth === 0 && this.restingNode === null) {
      const lift = liftsHere ? motionLiftOf(node) : undefined;
      if (lift !== undefined) {
        if (this.liftToPage(node, rec, lift, context, ctx)) {
          return;
        }
      } else if (this.pageLifts.size > 0) {
        this.landPageLift(node);
      }
    } else if (this.restingNode !== null && node !== this.restingNode && motionLiftWithin(node) === this.restingNode) {
      // Lifted inside the node drawn at rest: left out of its picture, and sent from here with a picture of its own.
      this.noteNested(node, ctx);
      return;
    } else if (this.rasterDepth > 0 && this.restingNode === null && motionLiftOf(node) !== undefined) {
      const id = pageLiftIds.get(node);
      if (id !== undefined && this.pageLifts.has(id)) {
        // The page has it: left out of the kept pixels, as the frame leaves it out. Put back, it is dirtied
        // (\`MotionLifts\`), which draws the part of them it covers again.
        return;
      }
      this.countLiftRefusal('rasterized');
    }
    if (this.turning?.node !== node) {
      const turn = parseTransform(node.properties.get('transform'));
      if (turnsWithPerspective(turn)) {
        this.renderTurned(node, rec, turn!, context, ctx, cull, lifted);
        return;
      }
    }
    if (
      (this.tileMode || this.surfaceCamera !== null) &&
      !this.drawingLive &&
      this.liftPath === null &&
      // A live root lifted itself is drawn into its picture, as its lists and tiles leave it out.
      node !== this.restingNode &&
      node.properties.get('surfaceLive') === true
    ) {
      // In its own tiles (\`surfaceLiveTiles\`) or lists, neither on the content's nor on the canvas. The frame walks
      // down to what is lifted in it, which the page plays.
      if (!this.tileMode && this.rasterDepth === 0) {
        this.walkLiveLifts(node, context, ctx, cull, lifted);
      }
      return;
    }
    if (this.tileMode && onPage) {
      // The page draws it over the tiles, shifted as it scrolls; at its place on them it would scroll away under it.
      // Drawn here only while its layer is drawn directly instead (hidden).
      const layer = this.surfaceLayers.get(node);
      if (this.deferredLayers.has(node) || layer === undefined) {
        this.uncutLayers.add(node);
        return;
      }
      if (!layer.hidden && !((layer.tilesHoldUntil ?? 0) > 0)) {
        return;
      }
    } else if (this.tileMode && !sticky && node.properties.get('rasterize') === true) {
      const layer = this.surfaceLayers.get(node);
      // Held back, or not reached by a frame's walk yet: its layer comes
      // when it is, and painting it here would cost what the budget saved.
      if (this.deferredLayers.has(node) || layer === undefined) {
        this.uncutLayers.add(node);
        if (this.leftCovers(node, context.layout)) {
          // The layer of what stood here stays on the page until this one's comes (\`settleLeftLayers\`): the tile
          // does not paint over it.
          this.cutOutLayer(ctx, node, rec);
        }
        return;
      }
      if (!layer.hidden && !((layer.tilesHoldUntil ?? 0) > 0)) {
        this.cutOutLayer(ctx, node, rec);
        return;
      }
    }
    if (
      !this.tileMode &&
      this.rasters !== null &&
      this.rasterDepth === 0 &&
      this.liftPath === null &&
      (onPage ? this.surfaceCamera !== null : !sticky && node.properties.get('rasterize') === true) &&
      !this.keptGivesWayToLift(node, context) &&
      (this.surfaceCamera !== null ? this.drawLayer(node, rec, context, ctx) : this.drawKept(node, rec, context, ctx))
    ) {
      return;
    }

    const paint = this.resolvePaint(node);
    if (node === this.restingNode) {
      // Drawn for its lift's picture: where it is going and how faded it is are the page's to apply.
      paint.opacity = 1;
      paint.hasTransform = false;
    }

    if (this.tileMode && !this.tileInk && this.inks(ctx, node, rec, paint)) {
      this.tileInk = true;
    }
    // Captured before children reuse the shared scratch below.
    const hasText = paint.text !== undefined;
    const opacity = paint.opacity;

    // Everything this node and its subtree paint goes to `draw`: the
    // frame's context, or the layer an opacity group is drawn in.
    let draw = ctx;
    let group: GroupLayer | null = null;
    let region: DeviceRect | null = null;
    /** A subtree blurred, in device pixels, drawn back from its group through a filter; 0 for none. */
    let blurred = 0;
    let saves = 0;
    if (paint.opacity < 1 || paint.subtreeBlur > 0 || paint.grayscale > 0 || paint.hasTransform || sticky) {
      ctx.save();
      saves++;
      if (sticky) {
        // A sticky node is drawn shifted to its scroll container's edge,
        // children included; its record keeps the flow position.
        ctx.translate(rec.stickyOffsetX, rec.stickyOffsetY);
      }
      // A blurred subtree is drawn whole into a layer and drawn back through the blur, as an opacity group is faded.
      // Not where nothing shows (`unseenDepth`): there the alpha alone does.
      group =
        this.unseenDepth === 0 &&
        ((paint.opacity < 1 && opacityNeedsLayer(node, rec, paint, context.layout)) ||
          paint.subtreeBlur > 0 ||
          paint.grayscale > 0)
          ? this.groupLayer(ctx)
          : null;
      if (paint.opacity < 1 && group === null) {
        ctx.globalAlpha *= paint.opacity;
      }
      if (paint.hasTransform) {
        this.applyTransform(ctx, rec, paint);
      }
      if (group !== null && paint.backdropBlur > 0) {
        // Before the group opens: its canvas starts empty, and the
        // backdrop is what lies under the group, faded with the node.
        ctx.save();
        ctx.globalAlpha *= paint.opacity;
        this.paintBackdrop(ctx, rec, paint);
        ctx.restore();
      }
      if (group !== null) {
        // Under the node's own transform, so the layer draws the
        // subtree exactly where the frame would have, less the
        // region's corner. Sizing the canvas gives it a fresh, clear
        // backing: drawing into the one the last group was blended
        // from would make Chrome copy it first, which costs more than
        // everything else a group does.
        const m = ctx.getTransform!();
        blurred = paint.subtreeBlur * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
        region = layerRegion(node, rec, m, context.layout, this.boundsWidth, this.boundsHeight, this.surface.dpr);
        group.host.width = Math.max(1, region.width);
        group.host.height = Math.max(1, region.height);
        draw = group.ctx.reset(group.raw);
        draw.save();
        group.ctx.adoptTransform(ctx, region.x, region.y);
        this.groupDepth++;
      }
    }

    if (paint.backdropBlur > 0 && group === null) {
      this.paintBackdrop(draw, rec, paint);
    }
    if (paint.boxShadows.length > 0) {
      this.paintShadows(draw, rec, paint, false);
    }
    this.paintBackground(draw, rec, this.snappedBox(draw, rec), paint);
    if (paint.boxShadows.length > 0) {
      this.paintShadows(draw, rec, paint, true);
    }
    this.paintImage(draw, rec, paint);
    if (node.type === UiNodeType.Paint) {
      this.paintPicture(draw, node, rec, context);
    }
    this.paintBorder(draw, this.snappedBox(draw, rec), paint);
    // Decorations sit beside the border, outside the node's own clip:
    // a focus ring's every pixel lies outside the box that would clip
    // it. Ancestors' clips and the node's transform do apply, which is
    // what makes a ring disappear with a scrolled-away row.
    const decorations = node.decorations;
    if (decorations !== null && hasDecorationPhase(decorations, false)) {
      this.paintDecorations(draw, node, rec, paint, decorations, false);
    }

    // Culling works in record coordinates, which a transform or a sticky
    // shift moves what is drawn away from. One that only moves and
    // scales (a camera) takes the visible region back through it, so
    // its descendants are culled in their own coordinates; one that
    // turns stops culling below it.
    const mapped = cull && (paint.hasTransform || sticky) && this.pushMappedCull(rec, paint, sticky);
    const cullChildren = cull && (mapped || (!paint.hasTransform && !sticky));
    let covered: CoveredClip | null = null;
    let clipPushed = false;
    let contentClipPushed = false;
    let nestClipPushed = false;
    if (rec.clips) {
      // overflow hidden/scroll/auto and ScrollView: children and the
      // node's own text are clipped to the box (following its corner
      // radius); for a scroll container the children are also
      // translated by the scroll offset.
      draw.save();
      // The same pixels the background and border were snapped to, so
      // a child flush with its parent's edge is cut where the parent's
      // own edge is drawn: inside the border, as CSS clips to the
      // padding box, so the border painted under the children shows.
      const box = this.snappedBox(draw, rec);
      const width = box === this.snapped ? snapBorderWidth(paint.borderWidth, this.snapScale) : paint.borderWidth;
      const clip = overflowClip(box, paint.borderRadius, clipBorder(node, paint, width));
      // Where this canvas would cut a curve hard, the rectangle clips and
      // the corners are blended afterwards (`CoveredClip.ts`).
      covered = borderRadiusIsZero(clip.radius) || this.unseenDepth > 0 ? null : this.openCovered(draw, clip);
      if (covered !== null) {
        draw.beginPath();
        draw.rect(clip.x, clip.y, clip.width, clip.height);
      } else if (!borderRadiusIsZero(clip.radius)) {
        traceRoundedRect(draw, clip.x, clip.y, clip.width, clip.height, clip.radius);
      } else {
        draw.beginPath();
        draw.rect(clip.x, clip.y, clip.width, clip.height);
      }
      draw.clip();
      this.pushCull(rec);
      // Kept only where a surface could open under it: not in a surface's content, whose walk is the tiles'.
      if (this.rasters !== null && !this.tileMode && this.surfaceCamera === null && draw.getTransform !== undefined) {
        this.clipStack.push(this.pageClip(draw, clip));
        const m = draw.getTransform();
        this.restClips.push({ m: [m.a, m.b, m.c, m.d, m.e, m.f], clip });
        clipPushed = true;
      } else if (!this.tileMode && this.surfaceCamera !== null && draw.getTransform !== undefined) {
        // In a surface's content, in its units: a lift there is cut by them where the page's camera puts them.
        this.contentClipStack.push(this.contentClip(draw, clip, this.surfaceCamera));
        const m = draw.getTransform();
        this.contentRestClips.push({ m: [m.a, m.b, m.c, m.d, m.e, m.f], clip });
        contentClipPushed = true;
      }
      if (this.nesting !== null && draw.getTransform !== undefined) {
        // Around a node lifted inside the one drawn at rest, in this picture's pixels (\`noteNested\`).
        const m = draw.getTransform();
        const r = clip.radius;
        this.nesting.clips.push(
          turnedMatrix(m)
            ? askewClip(clip, [m.a, m.b, m.c, m.d, m.e, m.f])
            : {
                x: m.a * clip.x + m.e,
                y: m.d * clip.y + m.f,
                width: m.a * clip.width,
                height: m.d * clip.height,
                radius: [r.topLeft * m.a, r.topRight * m.a, r.bottomRight * m.a, r.bottomLeft * m.a]
              }
        );
        nestClipPushed = true;
      }
    }
    // The node's own text is drawn after its children, once the culling
    // above is undone, so what of it shows is noted now. A clip's region
    // is in scrolled space, and the text places its own scroll itself.
    const textBand =
      hasText && cullChildren ? { top: this.cullY - (rec.clips ? rec.scrollY : 0), height: this.cullHeight } : null;
    const liftedBefore = this.liftedPass.length;
    let emptyClip = false;
    let contentUnseen = -1;
    let contentStill = false;
    let contentCull: readonly [number, number, number, number] | null = null;
    const outerSurface = this.surfaceId;
    const outerCamera = this.surfaceCamera;
    const surface = surfaceIdOf(node);
    // Nor in a tile: a view in the content of one that stops being a surface this frame is painted into its last tiles
    // too, where its box is a place in the tile, not on the screen.
    const mayOpenSurface =
      surface !== undefined &&
      this.rasters !== null &&
      !this.tileMode &&
      this.rasterDepth === 0 &&
      this.groupDepth === 0;
    // Nor in a scroll layer, for the same reason: its content is drawn into the layer for this frame, and the layer is
    // refused, so the next frame draws the container directly and opens it.
    const opensSurface = mayOpenSurface && this.layerDepth === 0;
    if (mayOpenSurface && !opensSurface) {
      this.liftsInLayers++;
    }
    if (opensSurface) {
      this.openSurface(draw, node, rec, paint, surface);
    } else if (
      !this.tileMode &&
      this.surfaceId !== null &&
      this.surfaceCamera === null &&
      node.properties.get('surfaceContent') === true
    ) {
      const m = draw.getTransform!();
      const before = this.surfaceCameras.get(this.surfaceId);
      this.surfaceCamera = { a: m.a, d: m.d, e: m.e, f: m.f, originX: rec.x, originY: rec.y };
      this.surfaceCameras.set(this.surfaceId, this.surfaceCamera);
      const content = this.surfaceContents.get(this.surfaceId);
      // A frame drawn in part that reaches the content only because the camera panned it: its layers are in
      // content units and none of them changed, so its subtree has nothing to do. A board's pan reached
      // here on every frame (the content's own box moves with the camera) and walked thousands of nodes.
      // Whole frames walk it all the same: a settling zoom's sharpening and a deferred layer ask for one.
      // Nor has a content an earlier walk of this frame went through, which reached all of this in it: each
      // layer waiting to be drawn sharp is a pixel of its own for the walk to pass through, and a board with
      // fifty waiting was walked whole fifty times, 60 ms in WebKit (2026-12-17).
      const reached = this.contentsReached.has(node);
      contentStill =
        reached ||
        (this.walkingPart &&
          content?.node === node &&
          before !== undefined &&
          before.a === m.a &&
          before.d === m.d &&
          before.originX === rec.x &&
          before.originY === rec.y &&
          this.deferredLayers.size === 0 &&
          this.uncutLayers.size === 0 &&
          !this.contentsWalked.has(node) &&
          nothingChangedIn(node, context));
      if (content !== undefined) {
        if (content.node !== node) {
          // Its tiles hold its subtree alone: its moves, apart from the rest's, say which to paint again.
          if (content.node !== null) {
            context.layout.untrackMoves?.(content.node);
          }
          context.layout.trackMoves?.(node);
        }
        content.node = node;
        content.camera = this.surfaceCamera;
      }
      // A frame drawn in part reaches the content through one pixel of it, or of what changed in it
      // (`withSurfaceContents`). It walks, for the layers, all the surface shows of a content that zoomed or
      // rests, at the scale, and otherwise where what changed lies (`FrameDamage.reached`). Damaged whole
      // instead, the content's box, over half a board's window, drew the window again on every frame of a
      // pinch in WebKit (2026-12-12), and the boxes a board's names ease after one, on the frames after.
      const reach =
        !this.walkingPart || contentStill || content === undefined || m.b !== 0 || m.c !== 0 || !(m.a > 0) || !(m.d > 0)
          ? null
          : before === undefined || before.a !== m.a || before.d !== m.d || this.contentsWalked.has(node)
            ? content.box
            : boundsOf(this.damage.reached);
      if (reach !== null) {
        this.contentsReached.add(node);
        contentCull = [this.cullX, this.cullY, this.cullWidth, this.cullHeight];
        const left = Math.min(this.cullX, (reach.x - m.e) / m.a - SPILL);
        const top = Math.min(this.cullY, (reach.y - m.f) / m.d - SPILL);
        const right = Math.max(this.cullX + this.cullWidth, (reach.x + reach.width - m.e) / m.a + SPILL);
        const bottom = Math.max(this.cullY + this.cullHeight, (reach.y + reach.height - m.f) / m.d + SPILL);
        this.cullX = left;
        this.cullY = top;
        this.cullWidth = right - left;
        this.cullHeight = bottom - top;
      }
      // The content is the page's to show, as tiles and layers, on its own frame: walked here for its
      // layers alone, under a clip that lets nothing through.
      draw.save();
      draw.beginPath();
      draw.rect(0, 0, 0, 0);
      draw.clip();
      emptyClip = true;
      this.unseenDepth++;
      contentUnseen = this.contentUnseen;
      this.contentUnseen = this.unseenDepth;
    }
    if (contentStill) {
      // Nothing to walk; see above.
    } else if (
      !rec.scrollable ||
      this.tileMode ||
      // A scroll box that is a surface: its content is the page's to show, not a layer's here.
      opensSurface ||
      // On the way to a lift in a live subtree: the walk passes over all but that way, which a layer would keep.
      this.liftPath !== null ||
      !this.renderScrolledThroughLayer(node, rec, context, draw)
    ) {
      if (rec.scrollable) {
        draw.save();
        draw.translate(-snapScroll(rec.scrollX, this.surface.dpr), -snapScroll(rec.scrollY, this.surface.dpr));
      }
      this.renderChildren(node, context, draw, cullChildren);
      if (rec.scrollable) {
        draw.restore();
      }
    }
    if (emptyClip) {
      const { x, y, width, height } = this.surfaceContents.get(this.surfaceId!)!.box;
      this.rasters!.sharpenWaiting(x + width / 2, y + height / 2);
    }
    if (contentCull !== null) {
      [this.cullX, this.cullY, this.cullWidth, this.cullHeight] = contentCull;
    }
    if (emptyClip) {
      draw.restore();
      this.unseenDepth--;
      this.contentUnseen = contentUnseen;
    }
    this.surfaceId = outerSurface;
    this.surfaceCamera = outerCamera;
    if (rec.clips) {
      this.popCull();
    }
    if (mapped) {
      this.popCull();
    }

    if (hasText) {
      // Foreground text is painted after children, inside the node's
      // own clip and in its own (unscrolled) space. If the walk below
      // wrote the shared scratch, it now holds some descendant's style
      // and this node's has to be folded again before the text is
      // drawn with it; if nothing wrote, the scratch is still this
      // node's and re-resolving would only spend the thirty property
      // lookups over.
      if (this.paintOwner !== node) {
        this.resolvePaint(node);
      }
      this.paintContent(draw, node, rec, this.paint, context, textBand);
    }
    if (rec.liftBoundary && this.liftedPass.length > liftedBefore) {
      // A boundary: everything the subtree lifted is drawn here, over
      // the rest of this subtree and inside whatever holds it. The
      // context is back at this node's own state, because every clip
      // and transform the walk opened below it has been restored, so
      // the descendants' clips are gone and this node's is not.
      this.renderLifted(context, draw, liftedBefore, node);
    }

    if (rec.clips) {
      draw.restore();
      if (clipPushed) {
        this.clipStack.pop();
        this.restClips.pop();
      }
      if (contentClipPushed) {
        this.contentClipStack.pop();
        this.contentRestClips.pop();
      }
      if (nestClipPushed) {
        this.nesting?.clips.pop();
      }
      if (covered !== null) {
        // Before anything outside the clip is drawn over the corners.
        this.closeCovered(draw, covered);
      }
    }
    if (decorations !== null && hasDecorationPhase(decorations, true)) {
      // Same argument as the text pass above: the lifted pass and the
      // child walk may both have left, or may both have left alone.
      this.paintDecorations(
        draw,
        node,
        rec,
        this.paintOwner === node ? this.paint : this.resolvePaint(node),
        decorations,
        true
      );
    }
    // A scroll box that is a surface has its scrollbars drawn by the page, which moves them with the content.
    if ((rec.scrollable || rec.textScrollbars) && !opensSurface) {
      this.paintScrollbars(draw, rec, context.now ?? performance.now());
    }

    if (group !== null) {
      draw.restore();
      this.groupDepth--;
      if (region!.width > 0 && region!.height > 0) {
        // One pixel of the layer to one of the frame, under whatever
        // clips the node's ancestors set, which are the ones a group is
        // held in.
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha *= opacity;
        if ((blurred > 0 || paint.grayscale > 0) && ctx.filter !== undefined) {
          ctx.filter = [
            blurred > 0 ? `blur(${blurred}px)` : '',
            paint.grayscale > 0 ? `grayscale(${paint.grayscale})` : ''
          ]
            .filter(Boolean)
            .join(' ');
        }
        ctx.drawImage(group.host as unknown as OffscreenCanvas, region!.x, region!.y, region!.width, region!.height);
        ctx.restore();
      }
    }

    while (saves > 0) {
      ctx.restore();
      saves--;
    }
  }

  /**
   * Whether a \`rasterize\` node is drawn directly this frame because a
   * node in it was lifted to the page (\`setMotionLift\`) or changed while
   * lifted: drawn directly, the walk lifts it. Its kept pixels, which have
   * it baked in, are let go of, and kept again from the next frame without
   * it (the fill leaves out a node the page has).
   */
  private keptGivesWayToLift(node: UiNode, context: RenderContext): boolean {
    if (!this.liftChangedWithin(node, context)) {
      return false;
    }
    this.rasters!.forget(node);
    return true;
  }

  /**
   * Draws a node marked \`rasterize\` from its kept pixels, drawing it
   * into them first when they are out of date. False when it is to be
   * drawn directly: a transform of its own, which its extent does not
   * include, or anything \`RasterCache\` declines.
   */
  private drawKept(node: UiNode, rec: LayoutRecord, context: RenderContext, ctx: Canvas2DContext): boolean {
    if (node.properties.get('transform') !== undefined) {
      return false;
    }
    return this.rasters!.draw(ctx, node, rec, context.now ?? performance.now(), this.keptPainter(node, context));
  }

  /**
   * A surface's box: cleared on the canvas, so what the page draws under
   * it shows, and sent with the background the page fills it with.
   */
  private openSurface(draw: Canvas2DContext, node: UiNode, rec: LayoutRecord, paint: PaintState, id: string): void {
    const box = this.snappedBox(draw, rec);
    const m = draw.getTransform!();
    const dpr = this.surface.dpr;
    // On whole device pixels, whatever scale it is drawn at (a frame scaled to fit a stage), as the page cuts it:
    // cleared across part of a pixel at an edge, the canvas let the surfaces under it show through there, the
    // names of a list under a played frame a dashed line down its edge (2026-12-20).
    const left = Math.round(m.a * box.x + m.e);
    const top = Math.round(m.d * box.y + m.f);
    const right = Math.round(m.a * (box.x + box.width) + m.e);
    const bottom = Math.round(m.d * (box.y + box.height) + m.f);
    draw.save();
    draw.setTransform(1, 0, 0, 1, 0, 0);
    draw.clearRect(left, top, right - left, bottom - top);
    draw.restore();
    // A scroll box seldom has a background of its own: what was under it on the canvas is cleared, and the page
    // draws the one it sat on instead, or a board under its page showed through.
    const background = paint.backgroundColor ?? (rec.scrollable ? backgroundUnder(node) : undefined);
    const sent = {
      id,
      x: left / dpr,
      y: top / dpr,
      width: (right - left) / dpr,
      height: (bottom - top) / dpr,
      background: background === undefined ? null : colorToCss(background)
    };
    const clips = clipsThatCut(sent, this.clipStack).map(squareClip);
    const key = `${sent.x}|${sent.y}|${sent.width}|${sent.height}|${sent.background}|${JSON.stringify(clips)}`;
    if (this.surfaceBoxes.get(id) !== key) {
      this.surfaceBoxes.set(id, key);
      this.pendingSurfaces().surfaces.push(clips.length === 0 ? sent : { ...sent, clips });
    }
    this.surfacesWalked.add(id);
    const content = this.surfaceContents.get(id);
    const deviceBox = {
      x: sent.x * dpr,
      y: sent.y * dpr,
      width: sent.width * dpr,
      height: sent.height * dpr
    };
    if (content === undefined) {
      this.surfaceContents.set(id, {
        owner: node,
        node: null,
        camera: null,
        box: deviceBox,
        unit: m.a,
        scale: Number.NaN,
        scaleSince: 0
      });
    } else {
      content.owner = node;
      content.box = deviceBox;
      content.unit = m.a;
    }
    this.surfaceId = id;
    this.surfaceCamera = null;
  }

  /**
   * A \`rasterize\` subtree inside a surface: kept as \`drawKept\` keeps it,
   * and sent to the page rather than copied here. False when it is to be
   * drawn directly, which hides its layer until it is kept again.
   */
  private drawLayer(node: UiNode, rec: LayoutRecord, context: RenderContext, ctx: Canvas2DContext): boolean {
    const surface = this.surfaceId!;
    const camera = this.surfaceCamera!;
    const m = ctx.getTransform!();
    const send = (): void =>
      this.noteLayer(node, rec, surface, camera, context.layout, m.a * rec.x + m.e, m.d * rec.y + m.f, m.a, m.d);
    const kept =
      node.properties.get('transform') === undefined &&
      this.rasters!.draw(
        ctx,
        node,
        rec,
        context.now ?? performance.now(),
        this.keptPainter(node, context),
        false,
        this.layerOnScreen(surface, rec, ctx) ? 'visible' : 'near',
        this.layerSnap(surface, camera),
        send
      );
    if (!kept && this.rasters!.deferred) {
      this.deferredLayers.add(node);
      return true;
    }
    if (!kept) {
      this.hideLayer(node, surface, context.layout);
      return false;
    }
    send();
    return true;
  }

  /**
   * The terms the page shifts a \`position: sticky\` box by, when its
   * scroll container is the surface whose content is being walked or
   * tiled: the page scrolls that one, so it holds the box where it sticks
   * itself, as a layer drawn over the tiles (\`SurfaceLayerUpdate.stick\`).
   * Null for any other box.
   */
  private stickyOnPage(node: UiNode, layout: LayoutReader): StickyTerms | null {
    if (node.properties.get('position') !== 'sticky' || this.rasters === null || layout.stickyTerms === undefined) {
      return null;
    }
    const content = this.tileMode
      ? this.tileContent
      : this.surfaceId === null
        ? null
        : (this.surfaceContents.get(this.surfaceId)?.node ?? null);
    if (content === null || content.parent === null) {
      return null;
    }
    const terms = layout.stickyTerms(node);
    return terms !== null && terms.scroller === content.parent && (terms.x !== null || terms.y !== null) ? terms : null;
  }

  /**
   * What a surface's layers are kept at over the scale they are drawn at:
   * the camera's scale to its step (\`settledStep\`) over the camera's,
   * until the zoom has rested, and then undefined, the scale itself.
   */
  private layerSnap(surface: string, camera: SurfaceMatrix): number | undefined {
    const kept = this.keptScale(surface, camera.a);
    return kept === camera.a && this.rests(surface) ? undefined : kept / camera.a;
  }

  /** Whether a surface's zoom has rested; see \`keptScale\`. */
  private rests(surface: string): boolean {
    const content = this.surfaceContents.get(surface);
    return (
      content !== undefined && !this.surfacesMoving.has(surface) && performance.now() - content.scaleSince >= REST_MS
    );
  }

  /**
   * The scale a surface's layers and tiles are kept at for a camera's: its
   * step (\`settledStep\`) while the zoom moves or has only paused, the scale
   * itself once it has held still \`REST_MS\` with the page not moving it.
   */
  private keptScale(surface: string, scale: number): number {
    const content = this.surfaceContents.get(surface);
    const now = performance.now();
    if (content !== undefined && content.scale !== scale) {
      content.scale = scale;
      content.scaleSince = now;
    }
    if (this.rests(surface)) {
      return scale;
    }
    if (content !== undefined && !this.surfacesMoving.has(surface)) {
      // The frame that draws it at rest, which nothing else would ask for.
      // While the page moves the camera, its stop asks (`surfaceMoving`):
      // asked for here, a pan's every frame came due at once, and the
      // frame it was asked for in drew the whole canvas again.
      this.restDue = Math.min(this.restDue ?? Infinity, content.scaleSince + REST_MS);
    }
    return settledStep(scale, content?.unit ?? this.surface.dpr);
  }

  /** Whether a layer's box lies on its surface's box on screen, so it is drawn before those only near it. */
  private layerOnScreen(surface: string, rec: LayoutRecord, ctx: Canvas2DContext): boolean {
    const box = this.surfaceContents.get(surface)?.box;
    const m = ctx.getTransform!();
    if (box === undefined) {
      return true;
    }
    const left = m.a * rec.x + m.e;
    const top = m.d * rec.y + m.f;
    const right = left + m.a * rec.width;
    const bottom = top + m.d * rec.height;
    return right > box.x && bottom > box.y && left < box.x + box.width && top < box.y + box.height;
  }

  /**
   * Places a layer in its surface's units, from where its node's corner
   * lands in device pixels and how many device pixels a layout pixel is
   * there, and sends its pixels when they were drawn again.
   */
  private noteLayer(
    node: UiNode,
    rec: LayoutRecord,
    surface: string,
    camera: SurfaceMatrix,
    layout: LayoutReader,
    cornerX: number,
    cornerY: number,
    perLayoutX: number,
    perLayoutY: number
  ): void {
    const kept = this.rasters?.keptFor(node);
    if (kept === undefined || !(kept.scaleX > 0) || !(kept.scaleY > 0)) {
      return;
    }
    const kx = perLayoutX / camera.a;
    const ky = perLayoutY / camera.d;
    const x = (cornerX - camera.e) / camera.a - camera.originX + (kept.left - kept.fractionX / kept.scaleX) * kx;
    const y = (cornerY - camera.f) / camera.d - camera.originY + (kept.top - kept.fractionY / kept.scaleY) * ky;
    const width = (kept.canvasWidth / kept.scaleX) * kx;
    const height = (kept.canvasHeight / kept.scaleY) * ky;
    // A box smaller now than what is kept of it shows only what lies in it (\`keptCut\`).
    const cutOf = afterFirstFrame!.keptCut(kept, rec);
    const cut = cutOf === null ? undefined : { width: cutOf.width * kx, height: cutOf.height * ky };
    let layer = this.surfaceLayers.get(node);
    if (layer === undefined) {
      layer = {
        id: this.nextLayerId++,
        surface,
        version: -1,
        x: NaN,
        y: NaN,
        width: NaN,
        height: NaN,
        hidden: false,
        opacity: 1,
        at: null,
        cut: undefined,
        clip: null,
        stick: null,
        stuck: null,
        order: -1
      };
      this.surfaceLayers.set(node, layer);
      this.layersAdded = true;
    }
    const content = this.surfaceContents.get(surface)?.node;
    const at = content == null ? null : contentRect(node, content, layout);
    layer.at = at ?? null;
    if (this.uncutLayers.delete(node)) {
      if (at == null) {
        this.tilesStale = true;
      } else {
        const due = this.cutsDue.get(surface);
        if (due === undefined) {
          this.cutsDue.set(surface, [at]);
        } else {
          due.push(at);
        }
      }
    }
    const fresh = layer.version !== kept.version;
    const moved =
      !near(layer.x, x) ||
      !near(layer.y, y) ||
      !near(layer.width, width) ||
      !near(layer.height, height) ||
      (cut === undefined
        ? layer.cut !== undefined
        : layer.cut === undefined || !near(layer.cut.width, cut.width) || !near(layer.cut.height, cut.height));
    const opacity = opacityAbove(node, content ?? null);
    const faded = opacity !== layer.opacity;
    layer.opacity = opacity;
    const clip = content == null ? null : clipAbove(node, content, layout, camera);
    const reclipped = !sameClip(clip, layer.clip);
    layer.clip = clip;
    const stick = content == null ? null : stickOf(node, content, layout, kx, ky);
    const restuck = !sameStick(stick, layer.stick);
    layer.stick = stick;
    layer.stuck = stick === null ? null : { x: rec.stickyOffsetX * kx, y: rec.stickyOffsetY * ky, kx, ky };
    // What the boxes above it changed, sent with whatever else is: the page applies them to its pixels as they are.
    const above: Pick<SurfaceLayerUpdate, 'opacity' | 'clip' | 'stick'> = {
      ...(faded ? { opacity } : {}),
      ...(reclipped ? { clip } : {}),
      ...(restuck ? { stick } : {})
    };
    if (!fresh && !moved && !layer.hidden) {
      if (faded || reclipped || restuck) {
        this.pendingSurfaces().layers.push({ id: layer.id, surface, ...above });
      }
      return;
    }
    const pending = this.pendingSurfaces();
    // Drawn again in part since the page took it (\`RasterCache.repair\`): those parts alone, written into the
    // texture the page holds. A character typed sent the whole frame, and the page took every pixel again.
    const parts = fresh && !moved && !layer.hidden ? kept.partsSince(layer.version) : null;
    if (parts !== null) {
      const copies = copyKeptParts(kept, parts);
      if (copies !== null) {
        layer.version = kept.version;
        for (const copy of copies) {
          pending.transfer.push(copy.bitmap);
          pending.layers.push({
            id: layer.id,
            surface,
            bitmap: copy.bitmap,
            region: { x: copy.x, y: copy.y },
            ...above
          });
        }
        if (copies.length === 0 && (faded || reclipped || restuck)) {
          pending.layers.push({ id: layer.id, surface, ...above });
        }
        return;
      }
    }
    let bitmap: ImageBitmap | null = null;
    let bands: { y: number; bitmap: ImageBitmap }[] | null = null;
    if (fresh) {
      if (kept.canvasWidth * kept.canvasHeight > BAND_PIXELS) {
        bands = copyKeptBands(kept);
      } else {
        bitmap = copyKept(kept);
      }
      if (bitmap !== null) {
        pending.transfer.push(bitmap);
      }
      layer.version = kept.version;
    }
    layer.x = x;
    layer.y = y;
    layer.width = width;
    layer.height = height;
    layer.cut = cut;
    if (layer.hidden && layer.version !== -1 && layer.at !== null) {
      // Drawn on the tiles until now: they go on drawing it while its pixels reach the page, which puts tiles up before
      // layers. Cut out of them at once, it showed nothing there until its bands were up.
      layer.tilesHoldUntil = performance.now() + SHOWN_HANDOFF_MS;
      this.layersHeldInTiles.add(node);
    }
    layer.hidden = false;
    if (bands !== null && bands.length > 0) {
      // The place goes with the first band, and the page applies it with the last.
      for (const [index, band] of bands.entries()) {
        pending.transfer.push(band.bitmap);
        const last = index === bands.length - 1;
        const of = { y: band.y, width: kept.canvasWidth, height: kept.canvasHeight, last };
        pending.layers.push(
          index === 0
            ? {
                id: layer.id,
                surface,
                x,
                y,
                width,
                height,
                ...(cut === undefined ? {} : { cut }),
                bitmap: band.bitmap,
                band: of,
                ...above
              }
            : { id: layer.id, surface, bitmap: band.bitmap, band: of }
        );
      }
      return;
    }
    const update: SurfaceLayerUpdate =
      bitmap === null
        ? {
            id: layer.id,
            surface,
            x,
            y,
            width,
            height,
            ...(cut === undefined ? {} : { cut }),
            ...above
          }
        : {
            id: layer.id,
            surface,
            x,
            y,
            width,
            height,
            ...(cut === undefined ? {} : { cut }),
            bitmap,
            ...above
          };
    pending.layers.push(update);
  }

  /**
   * The layers under a node that paints nothing now (hidden, or faded to
   * nothing), shown at no opacity on the page: the walk stops at the node
   * and places none of them, so the page went on showing each as it last
   * was, a name faded to a twentieth left at a twentieth. Only on the frame
   * the node changes: on the others the page already has it.
   */
  private fadeOutLayers(node: UiNode, context: RenderContext): void {
    if ((context.changes?.frame.dirtyFlagsFor(node) ?? DirtyFlags.Paint) === 0) {
      return;
    }
    const stack = [node];
    while (stack.length > 0) {
      const at = stack.pop()!;
      const layer = this.surfaceLayers.get(at);
      if (layer !== undefined) {
        if (layer.opacity !== 0) {
          layer.opacity = 0;
          this.pendingSurfaces().layers.push({ id: layer.id, surface: layer.surface, opacity: 0 });
        }
        continue;
      }
      for (let child = at.firstChild; child !== null; child = child.nextSibling) {
        stack.push(child);
      }
    }
  }

  /**
   * A layer drawn directly instead, on the tiles: those under it are
   * painted again, with it. The page shows the layer until they are all
   * in (\`handOffHidden\`), so the frame is never blank while they come.
   *
   * Hidden at once, a frame with a playing video in it (kept, sent, then
   * drawn directly again, each second) showed nothing where it lay for
   * the frame or two its tiles took: in WebKit, 300 ms, over and over.
   */
  private hideLayer(node: UiNode, surface: string, layout: LayoutReader): void {
    const layer = this.surfaceLayers.get(node);
    if (layer === undefined) {
      this.surfaceLayers.set(node, {
        id: this.nextLayerId++,
        surface,
        version: -1,
        x: NaN,
        y: NaN,
        width: NaN,
        height: NaN,
        hidden: true,
        opacity: 1,
        at: null,
        cut: undefined,
        clip: null,
        stick: null,
        stuck: null,
        order: -1
      });
      this.layersAdded = true;
      this.tilesStale = true;
    } else if (!layer.hidden) {
      layer.hidden = true;
      layer.tilesHoldUntil = 0;
      this.layersHeldInTiles.delete(node);
      const content = this.surfaceContents.get(surface)?.node;
      const now = content == null ? null : contentRect(node, content, layout);
      if (layer.version === -1 || layer.at === null || now == null) {
        // Never on the page, or where it lies cannot be said: every tile, and hidden now.
        this.tilesStale = true;
        this.pendingSurfaces().layers.push({ id: layer.id, surface, hidden: true });
        return;
      }
      // Where the page shows it, and where it lies now, should it have moved since.
      this.repaintTilesAt(surface, layer.at);
      if (!sameRect(now, layer.at)) {
        this.repaintTilesAt(surface, now);
      }
      this.layersHiding.set(node, { layer, under: [layer.at, now] });
    }
  }

  /**
   * Hides on the page the layers drawn directly whose tiles are all in
   * where they lie (\`hideLayer\`). The tiles are drawn over the layers, so
   * each one painted with the content takes the layer's place there, and
   * one not painted yet still shows the layer under it.
   */
  private handOffHidden(surface: string, camera: SurfaceMatrix): void {
    if (this.layersHiding.size === 0) {
      return;
    }
    const set = this.surfaceTiles.get(surface);
    for (const [node, hiding] of this.layersHiding) {
      const { layer } = hiding;
      if (layer.surface !== surface) {
        continue;
      }
      if (this.surfaceLayers.get(node) !== layer || !layer.hidden) {
        // Kept again, and shown as it is now, or let go of: the page has what it should.
        this.layersHiding.delete(node);
        continue;
      }
      if (set !== undefined && hiding.under.some(rect => tilesDue(set, rect, camera))) {
        continue;
      }
      this.layersHiding.delete(node);
      this.pendingSurfaces().layers.push({ id: layer.id, surface, hidden: true });
    }
  }

  /**
   * Cuts out of a surface's tiles the layers kept again whose hold has
   * ended (\`tilesHoldUntil\`): by then the page has their pixels. A frame
   * is asked for while one is held.
   */
  private releaseTileHolds(surface: string): void {
    if (this.layersHeldInTiles.size === 0) {
      return;
    }
    const now = performance.now();
    for (const node of this.layersHeldInTiles) {
      const layer = this.surfaceLayers.get(node);
      if (layer === undefined || layer.hidden || !((layer.tilesHoldUntil ?? 0) > 0)) {
        this.layersHeldInTiles.delete(node);
        continue;
      }
      if (layer.surface !== surface) {
        continue;
      }
      if (layer.tilesHoldUntil! > now) {
        this.tilesWanted = true;
        continue;
      }
      layer.tilesHoldUntil = 0;
      this.layersHeldInTiles.delete(node);
      if (layer.at !== null) {
        this.repaintTilesAt(surface, layer.at);
      }
    }
  }

  private pendingSurfaces(): SurfaceFrameUpdate {
    return (this.surfacePending ??= {
      surfaces: [],
      layers: [],
      drops: [],
      transfer: []
    });
  }

  /** A clip the walk opened, in the page's units as a surface's box is (\`openSurface\`). */
  private pageClip(draw: Canvas2DContext, clip: OverflowClip): SurfaceClip {
    const m = draw.getTransform!();
    const dpr = this.surface.dpr;
    const r = clip.radius;
    if (turnedMatrix(m)) {
      // Askew: its own box, and the map to the page (\`SurfaceClip.map\`).
      return askewClip(clip, [m.a / dpr, m.b / dpr, m.c / dpr, m.d / dpr, m.e / dpr, m.f / dpr]);
    }
    return {
      x: (m.a * clip.x + m.e) / dpr,
      y: (m.d * clip.y + m.f) / dpr,
      width: (m.a * clip.width) / dpr,
      height: (m.d * clip.height) / dpr,
      radius: [r.topLeft, r.topRight, r.bottomRight, r.bottomLeft].map(each => (m.a * each) / dpr) as [
        number,
        number,
        number,
        number
      ]
    };
  }

  /**
   * Whether a layer the page holds of a surface (\`keepPicture\`) lies in a
   * node's subtree: lifted, the node would leave it standing where it was.
   */
  private holdsLayer(node: UiNode): boolean {
    for (const layer of this.surfaceLayers.keys()) {
      for (let at: UiNode | null = layer; at !== null; at = at.parent) {
        if (at === node) {
          return true;
        }
      }
    }
    return false;
  }

  /** A clip in a surface's content units, as \`pageClip\` gives one on the page: under the worker's camera taken off. */
  private contentClip(draw: Canvas2DContext, clip: OverflowClip, camera: SurfaceMatrix): SurfaceClip {
    const m = draw.getTransform!();
    const r = clip.radius;
    if (turnedMatrix(m)) {
      return askewClip(clip, [
        m.a / camera.a,
        m.b / camera.d,
        m.c / camera.a,
        m.d / camera.d,
        (m.e - camera.e) / camera.a - camera.originX,
        (m.f - camera.f) / camera.d - camera.originY
      ]);
    }
    const sx = m.a / camera.a;
    return {
      x: (m.a * clip.x + m.e - camera.e) / camera.a - camera.originX,
      y: (m.d * clip.y + m.f - camera.f) / camera.d - camera.originY,
      width: (m.a * clip.width) / camera.a,
      height: (m.d * clip.height) / camera.d,
      radius: [r.topLeft * sx, r.topRight * sx, r.bottomRight * sx, r.bottomLeft * sx]
    };
  }

  /** The surface a node lies in, under its \`surfaceContent\`; null when none. */
  private surfaceOf(node: UiNode): string | null {
    let content = false;
    for (let at = node.parent; at !== null; at = at.parent) {
      if (!content) {
        content = at.properties.get('surfaceContent') === true;
        continue;
      }
      const id = surfaceIdOf(at);
      if (id !== undefined) {
        return id;
      }
    }
    return null;
  }

  /**
   * Paints each surface's content, less its layers, in tiles the page
   * shows over the layers with its own camera, so names and outlines
   * move on the same frame as the frames they belong to. A tile is
   * painted again when something in it changed or the zoom stepped to
   * another scale, never because the camera moved.
   */
  private renderSurfaceTiles(context: RenderContext): void {
    this.tilesWanted = false;
    this.floorDue = undefined;
    this.softDue = undefined;
    for (const [id, content] of this.surfaceContents) {
      const node = content.node;
      const camera = content.camera;
      if (node === null || camera === null || !(camera.a > 0)) {
        continue;
      }
      // Hidden (\`visible\` false on it or above it): nothing of it shows, so its tiles wait. A page under Play
      // whose placeholder cards breathed had its tiles painted and sent on every frame, and WebKit made the page
      // wait on those uploads while a tray slid over Play. Shown again, it is painted whole.
      if (hiddenFromView(content.owner)) {
        this.surfacesHidden.add(id);
        continue;
      }
      const shownAgain = this.surfacesHidden.delete(id);
      // The view, in content units.
      const left = (content.box.x - camera.e) / camera.a - camera.originX;
      const top = (content.box.y - camera.f) / camera.d - camera.originY;
      const view = {
        left,
        top,
        right: left + content.box.width / camera.a,
        bottom: top + content.box.height / camera.d
      };
      // Before the tiles: a subtree made live on this frame, or live no longer, is painted off them or onto them.
      const liveBefore = this.surfaceLiveRoots.get(id);
      const roots = this.liveRoots(id, node, context);
      const crossed =
        liveBefore === undefined || liveBefore.content !== node ? NO_NODES : differing(liveBefore.roots, roots);
      const changed = this.tilesStale || shownAgain ? 'all' : this.contentChanges(node, context, false, crossed);
      if (changed === 'all') {
        // Painted whole from what they are now, whatever was seen of them before.
        this.fills = new WeakMap();
        this.rings = new WeakSet();
      }
      this.releaseTileHolds(id);
      const cuts = this.cutsDue.get(id);
      this.cutsDue.delete(id);
      this.renderTileSet(
        id,
        node,
        context,
        view,
        changed === 'all' || cuts === undefined ? changed : [...changed, ...cuts],
        scrollAhead(node, view, context)
      );
      this.handOffHidden(id, camera);
      if (!this.renderLiveList(id, node, context, roots)) {
        const ink = this.liveInk(id, node, context, roots);
        this.renderLiveTiles(id, node, context, view, ink, this.surfaceLiveInkShown.get(id) ?? []);
        this.surfaceLiveInkShown.set(id, ink);
      }
      this.sendHoverBoxes(id, node, context);
      this.renderFloor(id, node, context, view, changed);
    }
    this.tileGeometry = context.changes?.geometryVersion ?? Number.NaN;
    this.tilesStale = false;
  }

  /** Brings a surface's content tiles up to date over the view (content units), and lets go of those well out of it. */
  private renderTileSet(
    id: string,
    node: UiNode,
    context: RenderContext,
    view: ContentRect,
    changed: ContentRect[] | 'all',
    ahead: ContentRect | null = null
  ): void {
    const camera = this.surfaceContents.get(id)!.camera!;
    let set = this.surfaceTiles.get(id);
    if (set === undefined) {
      set = { level: sharpLevel(camera), tiles: new Map(), outgoing: [] };
      this.surfaceTiles.set(id, set);
    }
    this.relevel(id, set, camera);
    this.resharpen(set, camera.a, context);
    const level = set.level;
    for (const tile of set.tiles.values()) {
      if (tile.stale) {
        continue;
      }
      if (changed === 'all') {
        tile.stale = true;
        continue;
      }
      for (const rect of changed) {
        markTile(tile, rect, level, camera);
      }
    }
    if (changed !== 'all') {
      // The old levels' tiles still show: what moved on them is painted again too, or it shows twice.
      for (const old of set.outgoing) {
        for (const tile of old.tiles.values()) {
          for (const rect of changed) {
            markTile(tile, rect, old.level, camera);
          }
        }
      }
    }
    const span = TILE / level;
    const x0 = Math.floor(view.left / span);
    const y0 = Math.floor(view.top / span);
    const x1 = Math.floor(view.right / span);
    const y1 = Math.floor(view.bottom / span);
    const todo: TileToPaint[] = [];
    for (let iy = y0; iy <= y1; iy++) {
      for (let ix = x0; ix <= x1; ix++) {
        const key = `${ix},${iy}`;
        let tile = set.tiles.get(key);
        if (tile === undefined) {
          tile = { ix, iy, layerId: null, stale: true, dirty: null };
          set.tiles.set(key, tile);
        }
        if (tile.stale || tile.dirty !== null) {
          todo.push({ tile, roots: null });
        }
      }
    }
    this.paintTiles(id, node, context, set, todo, view, ahead ?? view);
    if (ahead === null) {
      // Tiles well out of view are let go; coming back paints them again.
      this.dropOutside(set, x0 - 4, y0 - 4, x1 + 4, y1 + 4);
      return;
    }
    this.paintAhead(id, node, context, set, view, ahead);
    this.dropOutside(
      set,
      Math.floor(ahead.left / span) - 4,
      Math.floor(ahead.top / span) - 4,
      Math.floor(ahead.right / span) + 4,
      Math.floor(ahead.bottom / span) + 4
    );
  }

  /**
   * Paints a scroll surface's tiles past its view, nearest first, while
   * its camera holds still: the page scrolls on its own frame, ahead of
   * this thread, and what comes into view there was painted before it was
   * asked for, rather than shown as the floor until this thread hears of
   * the scroll. A few a frame (\`PAINT_AHEAD\`): each is an upload on the
   * page, which in WebKit costs a frame most of a tile's time. Not while
   * the page moves the camera, when it uploads what comes into view, nor
   * while a zoom's old tiles still show.
   *
   * A surface the browser scrolls (`surfacesLed`) is painted ahead while
   * it moves too, the way it goes, once its view is all in: the browser
   * waits for no upload, and goes on past the tiles there are while the
   * page is stopped.
   */
  private paintAhead(
    id: string,
    node: UiNode,
    context: RenderContext,
    set: SurfaceTileSet,
    view: ContentRect,
    ahead: ContentRect
  ): void {
    const led = this.surfacesLed.has(id);
    if ((this.surfacesMoving.has(id) && !led) || set.outgoing.length > 0) {
      return;
    }
    if (led && this.tilesWanted) {
      // Some of the view is still to come: that first.
      return;
    }
    const span = TILE / set.level;
    const cx = (view.left + view.right) / 2 / span - 0.5;
    const cy = (view.top + view.bottom) / 2 / span - 0.5;
    const from = this.aheadFrom.get(id);
    const goesX = led && from !== undefined ? Math.sign(cx - from.x) : 0;
    const goesY = led && from !== undefined ? Math.sign(cy - from.y) : 0;
    this.aheadFrom.set(id, { x: cx, y: cy });
    const vx0 = Math.floor(view.left / span);
    const vy0 = Math.floor(view.top / span);
    const vx1 = Math.floor(view.right / span);
    const vy1 = Math.floor(view.bottom / span);
    const due: { tile: SurfaceTile; away: number }[] = [];
    for (let iy = Math.floor(ahead.top / span); iy <= Math.floor(ahead.bottom / span); iy++) {
      for (let ix = Math.floor(ahead.left / span); ix <= Math.floor(ahead.right / span); ix++) {
        if (ix >= vx0 && ix <= vx1 && iy >= vy0 && iy <= vy1) {
          continue;
        }
        const key = `${ix},${iy}`;
        let tile = set.tiles.get(key);
        if (tile === undefined) {
          tile = { ix, iy, layerId: null, stale: true, dirty: null };
          set.tiles.set(key, tile);
        }
        if (tile.stale || tile.dirty !== null) {
          // Behind a scroll last, whatever its distance.
          const behind = (ix - cx) * goesX < 0 || (iy - cy) * goesY < 0;
          due.push({ tile, away: (ix - cx) ** 2 + (iy - cy) ** 2 + (behind ? 1e9 : 0) });
        }
      }
    }
    due.sort((a, b) => a.away - b.away);
    const start = performance.now();
    for (let k = 0; k < due.length; k++) {
      if (led ? k > 0 && performance.now() - start > PAINT_WHILE_MOVING_MS : k === PAINT_AHEAD) {
        this.tilesWanted = true;
        return;
      }
      const { tile } = due[k]!;
      if (tile.layerId === null || tile.stale || tile.empty === true) {
        this.paintTile(id, node, context, set.level, tile, null);
      } else {
        this.paintTilePart(id, node, context, set.level, tile, null);
      }
    }
  }

  /**
   * Brings a surface's live tiles up to date over the view: only where
   * one of its \`surfaceLive\` subtrees paints (\`ink\`), each from the
   * subtrees that reach it. A tile nothing paints on any more is let go.
   * A change is painted again only where those subtrees paint now or did
   * (\`shown\`): elsewhere a live tile is clear before and after, and the
   * subtrees are mostly boxes that paint nothing over a whole frame.
   */
  private renderLiveTiles(
    id: string,
    node: UiNode,
    context: RenderContext,
    view: ContentRect,
    ink: readonly LiveInk[],
    shown: readonly LiveInk[]
  ): void {
    const camera = this.surfaceContents.get(id)!.camera!;
    let set = this.surfaceLiveTiles.get(id);
    if (set === undefined) {
      if (ink.length === 0) {
        return;
      }
      set = { level: sharpLevel(camera), tiles: new Map(), outgoing: [] };
      this.surfaceLiveTiles.set(id, set);
    }
    const changed = this.tilesStale ? 'all' : this.contentChanges(node, context, true);
    if (changed === 'all') {
      this.fills = new WeakMap();
      this.rings = new WeakSet();
      this.dropTiles(set);
    }
    this.relevel(id, set, camera);
    this.resharpen(set, camera.a, context);
    const level = set.level;
    if (changed !== 'all') {
      const painted = inkedChanges(changed, ink, shown, camera);
      for (const tile of set.tiles.values()) {
        for (const rect of painted) {
          markTile(tile, rect, level, camera);
        }
      }
    }
    const span = TILE / level;
    const x0 = Math.floor(view.left / span);
    const y0 = Math.floor(view.top / span);
    const x1 = Math.floor(view.right / span);
    const y1 = Math.floor(view.bottom / span);
    const todo: TileToPaint[] = [];
    for (let iy = y0; iy <= y1; iy++) {
      for (let ix = x0; ix <= x1; ix++) {
        const key = `${ix},${iy}`;
        let tile = set.tiles.get(key);
        const area = { left: ix * span, top: iy * span, right: (ix + 1) * span, bottom: (iy + 1) * span };
        const roots = liveRootsIn(ink, area);
        if (roots.length === 0) {
          if (tile !== undefined) {
            if (tile.layerId !== null) {
              this.pendingSurfaces().drops.push(tile.layerId);
            }
            set.tiles.delete(key);
          }
          continue;
        }
        if (tile === undefined) {
          tile = { ix, iy, layerId: null, stale: true, dirty: null };
          set.tiles.set(key, tile);
        }
        if (tile.stale || tile.dirty !== null) {
          todo.push({ tile, roots });
        }
      }
    }
    this.paintTiles(id, node, context, set, todo, view);
    this.dropOutside(set, x0, y0, x1, y1);
  }

  /**
   * While the camera moves, the tiles it has are stretched, as the layers
   * are, and painted again only at half the sharp scale: once the zoom has
   * gone four times past them, or an octave out, where tiles that fine
   * would be four times as many. Still, they are painted sharp.
   *
   * Painted again a few a frame (\`paintTiles\`), not all in one: a view of
   * a hundred tiles is a fifth of a second, which an input would wait
   * behind. The tiles it has stay on the page meanwhile, under the new
   * ones, and so do those of each level a pinch passes through before the
   * new ones are all in: zoomed in and back out, the view is still covered.
   */
  private relevel(id: string, set: SurfaceTileSet, camera: SurfaceMatrix): void {
    const sharp = sharpLevel(camera);
    const moving = this.surfacesMoving.has(id);
    const ratio = sharp / set.level;
    // Still, at the camera's step (\`keptScale\`), and once the zoom has rested, at its scale: a pixel of a tile is a
    // pixel of the screen. A zoom that pauses again in the same step paints nothing until it rests. Rounded up to
    // \`sharpLevel\` and shrunk on the page, small text blurred.
    const target = moving ? sharp / 2 : this.keptScale(id, camera.a);
    if (Math.abs(set.level - target) > target * 1e-6 && (!moving || ratio > 4 || ratio < 1)) {
      const shown = new Map<string, SurfaceTile>();
      for (const [key, tile] of set.tiles) {
        if (tile.layerId !== null) {
          shown.set(key, tile);
        }
      }
      if (shown.size > 0) {
        set.outgoing.push({ level: set.level, tiles: shown });
      }
      let kept = set.outgoing.reduce((n, old) => n + old.tiles.size, 0);
      while (kept > OUTGOING_LIMIT && set.outgoing.length > 1) {
        const oldest = set.outgoing.shift()!;
        kept -= oldest.tiles.size;
        this.dropTileMap(oldest.tiles);
      }
      set.tiles = new Map();
      set.level = target;
    }
  }

  /**
   * Paints what a set needs this frame. What changed on the tiles that
   * show is all painted, on the old levels' tiles too: a label that keeps its
   * size on screen changes on every frame of a zoom, across several
   * tiles, and painting some of them cuts it at a tile's edge. New
   * tiles, while the camera moves or tiles of another level still show,
   * go a few a frame and one at least (\`PAINT_WHILE_MOVING\`,
   * \`PAINT_WHILE_REPLACING\`): first where no old tile shows, then nearest
   * the middle of the view; another frame is asked for while some wait,
   * and once none do the old tiles go.
   *
   * An old level's content tile is painted only where it shows
   * (\`paintOutgoing\`), after this frame's new tiles, which cover more of
   * it: within \`reach\`, the view, or as far past it as a scroll surface's
   * tiles are kept painted. The live tiles' old levels are all painted,
   * first: the page draws those one over the other, and each shows
   * wherever it is.
   */
  private paintTiles(
    id: string,
    node: UiNode,
    context: RenderContext,
    set: SurfaceTileSet,
    todo: TileToPaint[],
    view: ContentRect,
    reach: ContentRect = view
  ): void {
    const ofContent = this.surfaceTiles.get(id) === set;
    if (!ofContent) {
      this.paintOutgoing(id, node, context, set, null);
    }
    const whole: TileToPaint[] = [];
    for (const each of todo) {
      if (each.tile.layerId === null) {
        whole.push(each);
      } else if (each.tile.stale || each.tile.empty === true) {
        this.paintTile(id, node, context, set.level, each.tile, each.roots);
      } else {
        this.paintTilePart(id, node, context, set.level, each.tile, each.roots);
      }
    }
    todo = whole;
    const moving = this.surfacesMoving.has(id);
    const limited = set.outgoing.length > 0 || moving;
    // Of one the browser scrolls, as many as the time holds: no frame here holds that scroll up, and a flick that got
    // ahead of its tiles while the page was stopped is caught only with more of them.
    const most = this.surfacesLed.has(id) ? Infinity : moving ? PAINT_WHILE_MOVING : PAINT_WHILE_REPLACING;
    if (limited && todo.length > 1) {
      const span = TILE / set.level;
      const cx = (view.left + view.right) / 2 / span - 0.5;
      const cy = (view.top + view.bottom) / 2 / span - 0.5;
      const order = new Map<TileToPaint, number>();
      for (const each of todo) {
        const away = (each.tile.ix - cx) ** 2 + (each.tile.iy - cy) ** 2;
        // A hole, where nothing shows, before a tile that only sharpens what does.
        order.set(each, (each.tile.layerId === null && !oldTileUnder(set, each.tile) ? 0 : 1e9) + away);
      }
      todo.sort((a, b) => order.get(a)! - order.get(b)!);
    }
    const start = performance.now();
    let painted = 0;
    for (const { tile, roots } of todo) {
      if (limited && painted > 0 && (painted >= most || performance.now() - start > PAINT_WHILE_MOVING_MS)) {
        this.tilesWanted = true;
        if (ofContent) {
          this.paintOutgoing(id, node, context, set, reach);
        }
        return;
      }
      this.paintTile(id, node, context, set.level, tile, roots);
      painted++;
    }
    for (const old of set.outgoing) {
      this.dropTileMap(old.tiles);
    }
    set.outgoing = [];
  }

  /**
   * Paints what changed on the old levels' tiles, which stay on the page
   * until the new level's cover the view. With \`reach\`, only where each
   * still shows within it (\`shownOf\`); what changed on the rest of it
   * waits, and is painted if that part comes to show, or goes with the tile.
   *
   * The page draws each pixel from one tile, the newest that has it
   * (\`SurfaceHost.drawTilesNewestFirst\`), so an old tile under newer ones
   * shows nothing. A pinch out and back in left four old levels on the
   * page, 73 tiles one over the other, and each step of the zoom, which
   * changes every name on a board, painted what it changed on all of
   * them: 1.4 of the 2 seconds a stepped zoom over 90 screens spent
   * painting tiles, in frames of 90 to 190 ms, most of it for pixels the
   * page did not draw.
   */
  private paintOutgoing(
    id: string,
    node: UiNode,
    context: RenderContext,
    set: SurfaceTileSet,
    reach: ContentRect | null
  ): void {
    for (const [index, old] of set.outgoing.entries()) {
      for (const [key, tile] of old.tiles) {
        if (!tile.stale && tile.dirty === null) {
          continue;
        }
        if (tile.empty === true) {
          // An old level's clear tile something now paints on is let go rather than painted again: what shows
          // there meanwhile is older (the floor), and the new level's tile comes over it.
          this.pendingSurfaces().drops.push(tile.layerId!);
          old.tiles.delete(key);
          continue;
        }
        const shown = reach === null ? WHOLE_TILE : shownOf(set, index, tile, reach);
        if (shown === null) {
          continue;
        }
        const { now, rest } = splitParts(tile.stale ? [WHOLE_TILE] : tile.dirty!, shown);
        if (now.length === 0) {
          continue;
        }
        let area = 0;
        for (const part of now) {
          area += (part.right - part.left) * (part.bottom - part.top);
        }
        if (tile.stale && (rest.length === 0 || area > TILE_PART_LIMIT * TILE * TILE)) {
          // Most of it shows: one walk, and no part to cut.
          this.paintTile(id, node, context, old.level, tile, null);
          continue;
        }
        tile.stale = false;
        tile.dirty = now;
        this.paintTilePart(id, node, context, old.level, tile, null);
        tile.dirty = rest.length === 0 ? null : rest;
      }
    }
  }

  /**
   * Keeps a coarse copy of a surface's whole content, less its layers,
   * which the page shows under the layers where no tile does: a zoom out
   * that outruns the tiles shows the content blurred instead of holes
   * while they come in. Its level is the finest at which the content's extent takes at
   * most `FLOOR_TILES` tiles, so it is painted once and again only where
   * something changes: the part of a tile a change reaches, as the view's
   * tiles are, or the whole tile once the changes are most of it. A tile
   * was painted whole for any change on it, and a floor tile of a long
   * scrolled document is a thousand pixels of prose or many more: a caret
   * blinking in one paragraph painted them all, 300 ms after every blink.
   *
   * Painted only while nothing else is, the camera still and the view's
   * tiles all in, for at most `FLOOR_PAINT_MS` a frame, and once the
   * content has rested `FLOOR_QUIET_MS` since it last changed: a frame
   * dragged on a board changes it on every step.
   *
   * A floor tile something changed on stays on the page until it is
   * painted again, as does the floor of the level before while a new
   * level's comes in: a hole is worse than a stale blur. The page draws
   * the floor only where no tile is drawn, a clear one included
   * (`SurfaceLayerUpdate.empty`), so what is gone shows from it only where
   * the view's tiles have not come in yet. A board whose names and status
   * colours follow the zoom changes the floor under all of them at the end
   * of every zoom; when that took the floor from the page, the next zoom
   * out showed holes until the new tiles came in.
   */
  private renderFloor(
    id: string,
    node: UiNode,
    context: RenderContext,
    view: ContentRect,
    changed: ContentRect[] | 'all'
  ): void {
    const camera = this.surfaceContents.get(id)!.camera!;
    const rec = context.layout.recordFor(node);
    if (rec === undefined || !(rec.extentMaxX > rec.extentMinX) || !(rec.extentMaxY > rec.extentMinY)) {
      return;
    }
    const left = rec.extentMinX - SPILL - camera.originX;
    const top = rec.extentMinY - SPILL - camera.originY;
    const right = rec.extentMaxX + SPILL - camera.originX;
    const bottom = rec.extentMaxY + SPILL - camera.originY;
    const level = floorLevel(right - left, bottom - top);
    let floor = this.surfaceFloors.get(id);
    if (floor === undefined || floor.level !== level) {
      // The old level's floor stays under the new one, which the page draws over it, until the new one is all in.
      const outgoing = floor === undefined ? [] : [...floor.outgoing, floor.tiles];
      while (outgoing.length > FLOOR_OUTGOING) {
        this.dropTileMap(outgoing.shift()!);
      }
      floor = { level, tiles: new Map(), outgoing };
      this.surfaceFloors.set(id, floor);
    }
    const span = TILE / level;
    const x0 = Math.floor(left / span);
    const y0 = Math.floor(top / span);
    const x1 = Math.floor(right / span);
    const y1 = Math.floor(bottom / span);
    const moving = this.surfacesMoving.has(id);
    // A change to content the floor already shows, painted or waiting to be: the floor covers all of it.
    const touched = changed === 'all' ? floor.tiles.size > 0 : changed.length > 0;
    for (const [key, tile] of floor.tiles) {
      if (tile.ix < x0 || tile.ix > x1 || tile.iy < y0 || tile.iy > y1) {
        if (tile.layerId !== null) {
          this.pendingSurfaces().drops.push(tile.layerId);
        }
        floor.tiles.delete(key);
        continue;
      }
      if (changed === 'all') {
        tile.stale = true;
      } else {
        for (const rect of changed) {
          markTile(tile, rect, level, camera);
        }
      }
      // One the page holds no pixels of (it painted nothing) has no part to write into: painted whole.
      if (tile.dirty !== null && tile.layerId === null) {
        tile.stale = true;
        tile.dirty = null;
      }
    }
    const todo: SurfaceTile[] = [];
    for (let iy = y0; iy <= y1; iy++) {
      for (let ix = x0; ix <= x1; ix++) {
        const key = `${ix},${iy}`;
        let tile = floor.tiles.get(key);
        if (tile === undefined) {
          tile = { ix, iy, layerId: null, stale: true, dirty: null };
          floor.tiles.set(key, tile);
        }
        if (tile.stale || tile.dirty !== null) {
          todo.push(tile);
        }
      }
    }
    const now = performance.now();
    if (touched) {
      this.floorQuietUntil.set(id, now + FLOOR_QUIET_MS);
    }
    if (todo.length === 0) {
      this.dropFloorOutgoing(floor);
      return;
    }
    if (moving || this.tilesWanted) {
      return;
    }
    // Content that keeps changing (a frame dragged, resized, typed into) is painted again once it rests: under
    // the view's tiles the floor does not show, and each step painted again every floor tile the change crossed.
    const quiet = this.floorQuietUntil.get(id);
    if (quiet !== undefined && now < quiet) {
      this.floorDue = this.floorDue === undefined ? quiet : Math.min(this.floorDue, quiet);
      return;
    }
    const cx = (view.left + view.right) / 2 / span - 0.5;
    const cy = (view.top + view.bottom) / 2 / span - 0.5;
    todo.sort((a, b) => (a.ix - cx) ** 2 + (a.iy - cy) ** 2 - ((b.ix - cx) ** 2 + (b.iy - cy) ** 2));
    const start = performance.now();
    for (const [index, tile] of todo.entries()) {
      if (index > 0 && performance.now() - start > FLOOR_PAINT_MS) {
        this.tilesWanted = true;
        return;
      }
      if (tile.stale) {
        this.paintTile(id, node, context, level, tile, null, true);
      } else {
        this.paintTilePart(id, node, context, level, tile, null, true);
      }
    }
    this.dropFloorOutgoing(floor);
  }

  /** Lets go of the floor levels kept under a floor now all painted. */
  private dropFloorOutgoing(floor: SurfaceFloor): void {
    for (const old of floor.outgoing) {
      this.dropTileMap(old);
    }
    floor.outgoing.length = 0;
  }

  /** Lets go of a set's tiles outside these tile indices. */
  private dropOutside(set: SurfaceTileSet, x0: number, y0: number, x1: number, y1: number): void {
    for (const [key, tile] of set.tiles) {
      if (tile.ix < x0 || tile.ix > x1 || tile.iy < y0 || tile.iy > y1) {
        if (tile.layerId !== null) {
          this.pendingSurfaces().drops.push(tile.layerId);
        }
        set.tiles.delete(key);
      }
    }
  }

  /**
   * What the \`surfaceLive\` subtrees of a surface paint, node by node: a
   * board can hold hundreds of them, frame-sized and empty until hovered
   * or selected, and a live tile is painted only where one paints. Found
   * again for the subtrees a frame changed, or all when it cannot say.
   */
  private liveInk(id: string, content: UiNode, context: RenderContext, roots: readonly UiNode[]): readonly LiveInk[] {
    const camera = this.surfaceContents.get(id)!.camera!;
    let kept = this.surfaceLiveInk.get(id);
    const touched =
      kept === undefined || kept.roots !== roots || this.tilesStale ? 'all' : touchedLive(content, context, roots);
    if (touched === 'all') {
      kept = { roots, byRoot: new Map(), all: null };
      for (const root of roots) {
        this.inkOf(root, content, context, kept.byRoot, camera);
      }
      this.surfaceLiveInk.set(id, kept);
    } else if (touched.size > 0) {
      for (const root of touched) {
        kept!.byRoot.delete(root);
        this.inkOf(root, content, context, kept!.byRoot, camera);
      }
      kept!.all = null;
    }
    // In the order the subtrees are drawn in.
    return (kept!.all ??= roots.flatMap(root => kept!.byRoot.get(root) ?? []));
  }

  /** Notes what a live subtree paints, and where, in the units a surface's tiles are laid on. */
  private inkOf(
    root: UiNode,
    content: UiNode,
    context: RenderContext,
    byRoot: Map<UiNode, LiveInk[]>,
    origin: SurfaceMatrix
  ): void {
    const originX = origin.originX;
    const originY = origin.originY;
    const stack = [root];
    let found: LiveInk[] | null = null;
    while (stack.length > 0) {
      const node = stack.pop()!;
      if (!isPaintVisible(node)) {
        continue;
      }
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        stack.push(child);
      }
      // A fragment is laid out through, and paints nothing of its own.
      if (context.layout.recordFor(node) === undefined) {
        continue;
      }
      const paint = this.resolvePaint(node);
      const filled =
        paint.backgroundColor !== undefined ||
        paint.backgroundGradient !== undefined ||
        paint.image !== undefined ||
        paint.boxShadows.length > 0 ||
        paint.text !== undefined ||
        paint.editor !== undefined ||
        node.type === UiNodeType.Paint ||
        node.decorations !== null;
      const bordered = paint.borderWidth > 0 && paint.borderColor !== undefined;
      if (filled || bordered) {
        const rect = contentRect(node, content, context.layout, undefined, undefined, true);
        if (rect !== null && rect !== undefined) {
          (found ??= []).push({
            root,
            left: rect.left - originX,
            top: rect.top - originY,
            right: rect.right - originX,
            bottom: rect.bottom - originY,
            // A border alone paints nothing inside its ring: its width and the spill each side, in content units.
            ring: filled ? null : ringWidth(node, rect, paint.borderWidth, context.layout)
          });
        }
      }
    }
    if (found !== null) {
      byRoot.set(root, found);
    }
  }

  /**
   * Keeps what a surface's `surfaceLive` subtrees paint as display lists,
   * one a subtree, recorded again only for the subtrees a frame changed,
   * and sends the surface's whole list when it changed. The page draws
   * it under its camera every frame, so a hover outline costs a short
   * message rather than a tile's raster, transfer and upload. False when
   * a subtree paints what a list cannot carry: live tiles show it then,
   * and the page is sent an empty list.
   */
  private renderLiveList(id: string, content: UiNode, context: RenderContext, roots: readonly UiNode[]): boolean {
    if (this.options.liveDisplayLists === false) {
      return false;
    }
    const camera = this.surfaceContents.get(id)!.camera!;
    let kept = this.surfaceLiveLists.get(id);
    const touched =
      kept === undefined ||
      kept.roots !== roots ||
      kept.originX !== camera.originX ||
      kept.originY !== camera.originY ||
      this.tilesStale
        ? 'all'
        : touchedLive(content, context, roots);
    if (touched === 'all') {
      kept = {
        roots,
        byRoot: new Map(),
        originX: camera.originX,
        originY: camera.originY,
        refused: false,
        sent: kept?.sent ?? null
      };
      this.surfaceLiveLists.set(id, kept);
    }
    const list = kept!;
    if (touched === 'all' || touched.size > 0) {
      for (const root of touched === 'all' ? roots : touched) {
        list.byRoot.set(root, this.recordLive(root, content, context, camera));
      }
      list.refused = roots.some(root => list.byRoot.get(root) === null);
      // What follows the hover apart, for the page to leave out while its own outline is newer.
      const hovering = (root: UiNode): boolean => root.properties.get('surfaceHoverOverlay') === true;
      const ops = list.refused ? [] : roots.flatMap(root => (hovering(root) ? [] : (list.byRoot.get(root) ?? [])));
      const hoverOps = list.refused ? [] : roots.flatMap(root => (hovering(root) ? (list.byRoot.get(root) ?? []) : []));
      if (ops.length + hoverOps.length > 0 || (list.sent?.length ?? 1) > 0) {
        (this.pendingSurfaces().lists ??= []).push(
          hoverOps.length > 0 ? { surface: id, ops, hoverOps } : { surface: id, ops }
        );
        list.sent = ops.length + hoverOps.length > 0 ? [...ops, ...hoverOps] : [];
      }
    }
    if (list.refused) {
      return false;
    }
    // The list shows the subtrees now: tiles painted of them before would show them twice.
    const tiles = this.surfaceLiveTiles.get(id);
    if (tiles !== undefined) {
      this.dropTiles(tiles);
      this.surfaceLiveTiles.delete(id);
      this.surfaceLiveInk.delete(id);
      this.surfaceLiveInkShown.delete(id);
    }
    return true;
  }

  /**
   * What one `surfaceLive` subtree paints, as calls in the units the
   * surface's tiles are laid on, wrapped so the next subtree's start as
   * the context does. Empty when it paints nothing; null when it paints
   * what a list cannot carry. Walked as a live tile walks it, culled by
   * nothing: the page shows it wherever its camera goes.
   */
  private recordLive(
    root: UiNode,
    content: UiNode,
    context: RenderContext,
    origin: SurfaceMatrix
  ): readonly DisplayOp[] | null {
    const recorder = new DisplayListRecorder();
    recorder.save();
    recorder.setTransform(1, 0, 0, 1, -origin.originX, -origin.originY);
    this.cullStack.length = 0;
    this.cullX = -UNCULLED;
    this.cullY = -UNCULLED;
    this.cullWidth = 2 * UNCULLED;
    this.cullHeight = 2 * UNCULLED;
    this.paintOwner = null;
    this.layerDepth = 0;
    this.groupDepth = 0;
    this.unseenDepth = 0;
    this.rasterDepth = 0;
    const lifted = this.liftedPass.length;
    const surfaceId = this.surfaceId;
    const camera = this.surfaceCamera;
    this.surfaceId = null;
    this.surfaceCamera = null;
    this.tileMode = true;
    this.tileInk = false;
    this.drawingLive = true;
    try {
      const plain = this.placeLive(recorder, root, content, context.layout);
      this.renderNode(root, context, recorder, plain, false);
    } finally {
      this.drawingLive = false;
      this.tileMode = false;
      this.liftedPass.length = lifted;
      this.surfaceId = surfaceId;
      this.surfaceCamera = camera;
    }
    recorder.restore();
    if (recorder.unsupported !== null) {
      return null;
    }
    return displayListDraws(recorder.ops) ? recorder.ops : [];
  }

  /**
   * Sends the page the boxes of each `surfaceHover` subtree a frame
   * changed something in, or put in, and tells it of those taken out
   * (see `SurfaceHover.ts`). All of them when the content's origin moved
   * or what changed cannot be said.
   */
  private sendHoverBoxes(id: string, content: UiNode, context: RenderContext): void {
    const roots = this.liveRoots(id, content, context, 'surfaceHover');
    const kept = this.surfaceHovers.get(id);
    if (kept === undefined && roots.length === 0) {
      return;
    }
    const camera = this.surfaceContents.get(id)!.camera!;
    const all =
      kept === undefined || kept.originX !== camera.originX || kept.originY !== camera.originY || this.tilesStale;
    // Only what moves a box: a repaint does not, and a board's mocks repaint on most frames.
    const touched = all ? 'all' : touchedLive(content, context, roots, 'surfaceHover', HOVER_CHANGES);
    const old = kept?.ids ?? new Map<UiNode, number>();
    const ids = new Map<UiNode, number>();
    // Those never sent and those a frame left go first, so a frame that resends all cannot starve them.
    const owed: UiNode[] = [];
    const again: UiNode[] = [];
    for (const root of roots) {
      const known = old.get(root);
      ids.set(root, known ?? this.nextHoverId++);
      if (known === undefined || kept!.pending.has(root)) {
        owed.push(root);
      } else if (touched === 'all' || touched.has(root)) {
        again.push(root);
      }
    }
    const pending = new Set([...owed, ...again]);
    // A few milliseconds of boxes a frame, the rest on the next: a mock holds thousands of boxes.
    const changed: SurfaceHoverRoot[] = [];
    const frame = this.pendingSurfaces();
    const start = performance.now();
    for (const root of pending) {
      if (changed.length > 0 && performance.now() - start > HOVER_BUDGET_MS) {
        this.tilesWanted = true;
        break;
      }
      pending.delete(root);
      const boxes = this.hoverBoxesOf(root, content, context, camera);
      const style = root.properties.get('surfaceHover') as UiSurfaceHover;
      const color = resolveColorValue(root, style.color);
      changed.push({
        root: ids.get(root)!,
        boxes,
        color: color === undefined ? 'transparent' : colorToCss(color),
        width: style.width ?? 1
      });
      frame.transfer.push(boxes.buffer);
    }
    this.surfaceHovers.set(id, { ids, originX: camera.originX, originY: camera.originY, pending });
    const sameRoots = old.size === ids.size && sameKeys(old, ids);
    if (changed.length > 0 || !sameRoots) {
      (frame.hovers ??= []).push({ surface: id, roots: [...ids.values()], changed });
    }
  }

  /** A `surfaceHover` subtree's boxes, in the units its surface's tiles are laid on. */
  private hoverBoxesOf(
    root: UiNode,
    content: UiNode,
    context: RenderContext,
    camera: { originX: number; originY: number }
  ): Float64Array {
    const matrix = new HoverMatrix();
    matrix.translate(-camera.originX, -camera.originY);
    this.placeLive(matrix as unknown as Canvas2DContext, root, content, context.layout);
    return collectHoverBoxes(
      root,
      context.layout,
      matrix,
      (into, rec, transform) => applyTransformTo(into as unknown as Canvas2DContext, rec, transform),
      pointerEventsOf(root.parent) === 'none'
    );
  }

  /**
   * The `surfaceLive` subtrees under a surface's content, outermost only,
   * looked for again only when a node under the content came or went.
   */
  private liveRoots(
    id: string,
    content: UiNode,
    context: RenderContext,
    marker: RootMarker = 'surfaceLive'
  ): readonly UiNode[] {
    const kept = (marker === 'surfaceLive' ? this.surfaceLiveRoots : this.surfaceHoverRoots).get(id);
    if (kept !== undefined && kept.content === content && !this.tilesStale) {
      // From what came and went: a board that mounts its frames a few a frame changes its structure on every
      // frame, and walking the whole content for each costs more than the rest of the frame.
      const moved = context.changes?.moved?.scopes?.get(content);
      if (moved?.complete === true) {
        const scanned = marker === 'surfaceLive' ? this.liveScanned : this.hoverScanned;
        const roots = updatedLiveRoots(kept.roots, content, moved.nodes, context.changes!.frame, scanned, marker);
        if (roots !== kept.roots) {
          (marker === 'surfaceLive' ? this.surfaceLiveRoots : this.surfaceHoverRoots).set(id, { content, roots });
        }
        return roots;
      }
    }
    const roots: UiNode[] = [];
    const scanned = new WeakSet<UiNode>();
    if (marker === 'surfaceLive') {
      this.liveScanned = scanned;
    } else {
      this.hoverScanned = scanned;
    }
    collectLiveRoots(content, roots, scanned, true, marker);
    // The same subtrees found again (a node came or went inside one) keep what is known of what they paint.
    if (kept !== undefined && kept.content === content && sameNodes(kept.roots, roots)) {
      return kept.roots;
    }
    (marker === 'surfaceLive' ? this.surfaceLiveRoots : this.surfaceHoverRoots).set(id, { content, roots });
    return roots;
  }

  private paintTile(
    surface: string,
    content: UiNode,
    context: RenderContext,
    level: number,
    tile: SurfaceTile,
    live: readonly UiNode[] | null,
    floor = false
  ): void {
    tile.stale = false;
    tile.dirty = null;
    const camera = this.surfaceContents.get(surface)?.camera;
    if (camera === null || camera === undefined) {
      return;
    }
    this.tileSoft = false;
    this.tileSettled = tile.settled === true;
    tile.settled = undefined;
    const bitmap = this.drawTile(content, camera, context, level, tile.ix, tile.iy, live);
    this.tileSettled = false;
    if (!floor) {
      this.noteSoft(tile, context);
    }
    const span = TILE / level;
    if (bitmap === null && (floor || live !== null)) {
      if (tile.layerId !== null) {
        this.pendingSurfaces().drops.push(tile.layerId);
        tile.layerId = null;
      }
      return;
    }
    if (bitmap === null) {
      // Painted, and clear: sent as a square with no pixels, so the page shows nothing older there (the floor,
      // another level's tile) and knows the square is drawn. Once it is, a floor still to be painted again may
      // stay on the page wherever no tile is yet, rather than leave a hole (see `renderFloor`).
      if (tile.layerId !== null && tile.empty === true) {
        return;
      }
      tile.layerId ??= this.nextLayerId++;
      tile.empty = true;
      this.pendingSurfaces().layers.push({
        id: tile.layerId,
        surface,
        x: tile.ix * span,
        y: tile.iy * span,
        width: span,
        height: span,
        empty: true,
        overlay: true
      });
      return;
    }
    tile.layerId ??= this.nextLayerId++;
    tile.empty = false;
    const pending = this.pendingSurfaces();
    pending.transfer.push(bitmap);
    pending.layers.push({
      id: tile.layerId,
      surface,
      x: tile.ix * span,
      y: tile.iy * span,
      width: span,
      height: span,
      bitmap,
      ...(floor ? { floor: true } : { overlay: true }),
      ...(live === null ? {} : { live: true })
    });
  }

  /**
   * Paints again only the part of a tile that changed, and sends that
   * part alone, for the page to write into the tile it holds: a hover
   * outline moving over a frame changes thin strips of a few tiles, not
   * every pixel of each tile it touches.
   */
  private paintTilePart(
    surface: string,
    content: UiNode,
    context: RenderContext,
    level: number,
    tile: SurfaceTile,
    live: readonly UiNode[] | null,
    floor = false
  ): void {
    const parts = tile.dirty!;
    tile.dirty = null;
    const camera = this.surfaceContents.get(surface)?.camera;
    if (camera === null || camera === undefined || tile.layerId === null) {
      return;
    }
    const pending = this.pendingSurfaces();
    const wasSoft = tile.softUntil;
    this.tileSoft = false;
    for (const dirty of parts) {
      const part = tilePart(dirty);
      if (part === null) {
        continue;
      }
      const bitmap = this.drawTile(content, camera, context, level, tile.ix, tile.iy, live, part);
      if (bitmap !== null) {
        pending.transfer.push(bitmap);
        pending.layers.push({
          id: tile.layerId,
          surface,
          bitmap,
          region: { x: part.x, y: part.y },
          ...(floor ? { floor: true } : { overlay: true }),
          ...(live === null ? {} : { live: true })
        });
      }
    }
    if (!floor) {
      this.noteSoft(tile, context);
      if (tile.softUntil === undefined && wasSoft !== undefined) {
        // The rest of the tile is as soft as it was.
        tile.softUntil = wasSoft;
        this.softDue = Math.min(this.softDue ?? Infinity, wasSoft);
      }
    }
  }

  /**
   * A tile just painted with a picture stretched (its zoom not settled,
   * \`paintPicture\`) is painted again once it has: the picture's own
   * settling frame draws the frame again, but a tile is painted only
   * where content changed, and kept the soft pixels. A drawing on a
   * board stayed blurred after a load until something in it changed
   * (Mockz, 2026-12-19).
   */
  private noteSoft(tile: SurfaceTile, context: RenderContext): void {
    if (!this.tileSoft) {
      tile.softUntil = undefined;
      return;
    }
    this.tileSoft = false;
    tile.softUntil = (context.now ?? performance.now()) + PICTURE_SETTLE_MS;
    this.softDue = Math.min(this.softDue ?? Infinity, tile.softUntil);
  }

  /**
   * Marks a set's tiles painted with a stretched picture to be painted
   * again, once that picture has settled: not before the zoom has held as
   * long, as until then it is stretched whenever it is drawn. Painted
   * again while the zoom moved, they came out as soft, and were due once
   * more 120 ms on: a third to half of the tiles a zoom over a board of
   * drawings painted, all of a view's in one frame (Mockz, 2026-12-27).
   */
  private resharpen(set: SurfaceTileSet, scale: number, context: RenderContext): void {
    const now = context.now ?? performance.now();
    if (set.scale !== scale) {
      set.scale = scale;
      set.scaleSince = now;
    }
    const held = (set.scaleSince ?? now) + PICTURE_SETTLE_MS;
    let marked = 0;
    for (const tile of set.tiles.values()) {
      if (tile.softUntil === undefined) {
        continue;
      }
      tile.softUntil = Math.max(tile.softUntil, held);
      if (now >= tile.softUntil && marked < SHARPENED_A_FRAME) {
        tile.softUntil = undefined;
        tile.stale = true;
        tile.settled = true;
        marked++;
      } else {
        this.softDue = Math.min(this.softDue ?? Infinity, tile.softUntil);
      }
    }
  }

  private dropTiles(set: SurfaceTileSet): void {
    this.dropTileMap(set.tiles);
    for (const old of set.outgoing) {
      this.dropTileMap(old.tiles);
    }
    set.outgoing = [];
  }

  private dropTileMap(tiles: Map<string, SurfaceTile>): void {
    for (const tile of tiles.values()) {
      if (tile.layerId !== null) {
        this.pendingSurfaces().drops.push(tile.layerId);
      }
    }
    tiles.clear();
  }

  /**
   * One tile of a surface's content, its layers and \`surfaceLive\`
   * subtrees cut out; or with \`live\`, of those subtrees alone. Null when
   * it paints nothing. With a part, only that part of the tile, in its
   * device pixels, and never null: what was there before is cleared.
   */
  private drawTile(
    content: UiNode,
    origin: SurfaceMatrix,
    context: RenderContext,
    level: number,
    ix: number,
    iy: number,
    live: readonly UiNode[] | null,
    part?: { x: number; y: number; width: number; height: number }
  ): ImageBitmap | null {
    if (typeof OffscreenCanvas === 'undefined') {
      return null;
    }
    const target = part === undefined ? this.tileCanvas() : this.tilePartCanvas(part.width, part.height);
    if (target === null) {
      return null;
    }
    const px = part?.x ?? 0;
    const py = part?.y ?? 0;
    const width = part?.width ?? TILE;
    const height = part?.height ?? TILE;
    const ctx = target.ctx.reset(target.raw);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width + 2 * TILE_MARGIN, height + 2 * TILE_MARGIN);
    // The content's own units start at its layout corner, which the walk draws in. Drawn \`TILE_MARGIN\` in from the
    // canvas's edges, which the tile is copied out from between.
    ctx.setTransform(
      level,
      0,
      0,
      level,
      -ix * TILE - px - level * origin.originX + TILE_MARGIN,
      -iy * TILE - py - level * origin.originY + TILE_MARGIN
    );
    this.cullStack.length = 0;
    this.cullX = origin.originX + (ix * TILE + px - TILE_MARGIN) / level - SPILL;
    this.cullY = origin.originY + (iy * TILE + py - TILE_MARGIN) / level - SPILL;
    this.cullWidth = (width + 2 * TILE_MARGIN) / level + 2 * SPILL;
    this.cullHeight = (height + 2 * TILE_MARGIN) / level + 2 * SPILL;
    this.paintOwner = null;
    this.layerDepth = 0;
    this.groupDepth = 0;
    this.unseenDepth = 0;
    this.rasterDepth = 0;
    const lifted = this.liftedPass.length;
    const surfaceId = this.surfaceId;
    const camera = this.surfaceCamera;
    this.surfaceId = null;
    this.surfaceCamera = null;
    this.tileMode = true;
    this.tileInk = false;
    this.tileContent = content;
    try {
      if (live === null) {
        this.renderChildren(content, context, ctx, true);
      } else {
        this.drawingLive = true;
        for (const root of live) {
          ctx.save();
          // Under what its ancestors below the content pass down, as the content's walk would have it.
          const plain = this.placeLive(ctx, root, content, context.layout);
          this.renderNode(root, context, ctx, plain, false);
          ctx.restore();
        }
      }
    } finally {
      this.drawingLive = false;
      this.tileMode = false;
      this.liftedPass.length = lifted;
      this.surfaceId = surfaceId;
      this.surfaceCamera = camera;
      this.tileContent = null;
    }
    if (part === undefined && !this.tileInk) {
      return null;
    }
    const out = this.tileOut(width, height);
    if (out === null) {
      return null;
    }
    out.ctx.setTransform(1, 0, 0, 1, 0, 0);
    out.ctx.clearRect(0, 0, width, height);
    out.ctx.drawImage(target.host as unknown as CanvasImageSource, -TILE_MARGIN, -TILE_MARGIN);
    return out.host.transferToImageBitmap();
  }

  /** The canvas a tile is copied out to from between its margins, sized to the tile or the part. */
  private tileOut(
    width: number,
    height: number
  ): { host: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D } | null {
    if (this.tileOutTarget === null) {
      const host = new OffscreenCanvas(width, height);
      const ctx = host.getContext('2d', OFFSCREEN_RASTER) as OffscreenCanvasRenderingContext2D | null;
      this.tileOutTarget = ctx === null ? null : { host, ctx };
    }
    const out = this.tileOutTarget;
    if (out !== null && (out.host.width !== width || out.host.height !== height)) {
      out.host.width = width;
      out.host.height = height;
    }
    return out;
  }

  /** The canvas a whole tile is painted on, made once. */
  private tileCanvas(): { host: OffscreenCanvas; raw: Canvas2DContext; ctx: PreciseContext } | null {
    if (this.tileTarget === null) {
      const host = new OffscreenCanvas(TILE + 2 * TILE_MARGIN, TILE + 2 * TILE_MARGIN);
      const raw = host.getContext('2d', OFFSCREEN_RASTER) as unknown as Canvas2DContext | null;
      if (raw === null) {
        return null;
      }
      this.tileTarget = { host, raw, ctx: new PreciseContext(raw) };
    }
    return this.tileTarget;
  }

  /** The canvas a part of a tile is painted on, sized to the part. */
  private tilePartCanvas(
    width: number,
    height: number
  ): { host: OffscreenCanvas; raw: Canvas2DContext; ctx: PreciseContext } | null {
    if (this.tilePartTarget === null) {
      const host = new OffscreenCanvas(width + 2 * TILE_MARGIN, height + 2 * TILE_MARGIN);
      const raw = host.getContext('2d', OFFSCREEN_RASTER) as unknown as Canvas2DContext | null;
      if (raw === null) {
        return null;
      }
      this.tilePartTarget = { host, raw, ctx: new PreciseContext(raw) };
    }
    const target = this.tilePartTarget;
    if (target.host.width !== width + 2 * TILE_MARGIN || target.host.height !== height + 2 * TILE_MARGIN) {
      target.host.width = width + 2 * TILE_MARGIN;
      target.host.height = height + 2 * TILE_MARGIN;
    }
    return target;
  }

  /** Where a rasterized subtree the page shows as a layer lies, cleared on a tile: the layer is under it. */
  private cutOutLayer(ctx: Canvas2DContext, node: UiNode, rec: LayoutRecord): void {
    const paint = this.resolvePaint(node);
    const box = this.snappedBox(ctx, rec);
    ctx.save();
    if (!borderRadiusIsZero(paint.borderRadius)) {
      traceRoundedRect(ctx, box.x, box.y, box.width, box.height, paint.borderRadius);
      ctx.clip();
    }
    ctx.clearRect(box.x, box.y, box.width, box.height);
    ctx.restore();
  }

  /** Whether a node paints anything on the tile being walked. */
  private inks(ctx: Canvas2DContext, node: UiNode, rec: LayoutRecord, paint: PaintState): boolean {
    if (!paintsInk(node, paint)) {
      return false;
    }
    const filled = fills(node, paint);
    const m = ctx.getTransform?.();
    // Its own transform is not applied yet, and its box is not where it paints: a name scaled up
    // from its box reaches tiles its box does not, which were let go as blank.
    if (m === undefined || m.b !== 0 || m.c !== 0 || paint.hasTransform) {
      return true;
    }
    // From the tile's corner, which is drawn `TILE_MARGIN` in from the canvas's: measured from the canvas's, what
    // painted only on a tile's last pixels painted nothing, and the tile stayed blank.
    const x = m.e - TILE_MARGIN;
    const y = m.f - TILE_MARGIN;
    const left = m.a * (filled ? rec.extentMinX : rec.x) + x;
    const top = m.d * (filled ? rec.extentMinY : rec.y) + y;
    const right = m.a * (filled ? rec.extentMaxX : rec.x + rec.width) + x;
    const bottom = m.d * (filled ? rec.extentMaxY : rec.y + rec.height) + y;
    if (right < 0 || bottom < 0 || left > TILE || top > TILE) {
      return false;
    }
    if (!filled) {
      // A border alone: the tile may lie inside the ring, where it paints nothing.
      const ring = paint.borderWidth * Math.max(m.a, m.d) + 1;
      if (left + ring < 0 && top + ring < 0 && right - ring > TILE && bottom - ring > TILE) {
        return false;
      }
    }
    return true;
  }

  /**
   * Where what changed this frame lies in a surface's content units,
   * where it was and where it is; 'all' where that cannot be said.
   */
  private contentChanges(
    content: UiNode,
    context: RenderContext,
    live: boolean,
    /**
     * For the content's own tiles: the roots of the `surfaceLive` subtrees that were not live a frame ago, and of
     * those that are live no longer. Where each lies changes on the tiles, which hold what is not live: it is
     * dirty for the property alone, and by now it is on the other side of `inLive`.
     */
    crossed: readonly UiNode[] = NO_NODES
  ): ContentRect[] | 'all' {
    const changes = context.changes;
    if (changes === undefined) {
      return 'all';
    }
    // The moves under the content alone, when the layout keeps them apart: the chrome laid out again around the
    // surface (a panel shown or hidden) moves nothing in its tiles.
    const movedHere = changes.moved?.scopes?.get(content) ?? changes.moved;
    if (changes.geometryVersion !== this.tileGeometry && movedHere?.complete !== true) {
      return 'all';
    }
    const layout = context.layout;
    const rects: ContentRect[] = [];
    const lifts = live ? null : this.tileLiftsOf(content, layout, rects);
    const deferred = new Set<UiNode>();
    /** Plain fills whose move or resize is pushed as their edges; their paint change on this frame is in that. */
    const edged = new Set<UiNode>();
    if (movedHere !== undefined) {
      for (const [node, from] of movedHere.nodes) {
        if (node === content || inLive(node, content, from.parent) !== live || stillLifted(node, lifts)) {
          continue;
        }
        let was: ContentRect | undefined;
        if (from.added !== true) {
          const before = contentRect(node, content, layout, from, movedHere.nodes, live);
          if (before === null) {
            this.layerMovesDue.clear();
            return 'all';
          }
          if (!live && this.movesOnlyLayers(node, context)) {
            this.deferLayerMove(node, before ?? null, deferred);
            continue;
          }
          was = before;
        }
        const is = contentRect(node, content, layout, undefined, undefined, live);
        if (is === null) {
          this.layerMovesDue.clear();
          return 'all';
        }
        const fill = this.fillChange(node);
        if (fill !== null && was !== undefined && is !== undefined) {
          // Its inside is the same colour where it was and where it is: its edges, and what lies between them.
          edged.add(node);
          pushFillMove(rects, was, is, fill, from, layout.recordFor(node));
          continue;
        }
        if (was !== undefined) {
          this.pushChange(rects, node, was, from);
        }
        if (is !== undefined) {
          this.pushChange(rects, node, is, layout.recordFor(node), from.added === true);
        }
      }
    }
    const movesComplete = movedHere?.complete === true;
    for (const [node, flags] of changes.frame.entries()) {
      if ((flags & ~DirtyFlags.Semantics) === 0) {
        continue;
      }
      if (node === content) {
        // Tiles hold neither its transform, the camera, nor its own paint, only its children's; what it passes
        // down to them changes them all.
        if ((flags & (DirtyFlags.Content | DirtyFlags.Properties | DirtyFlags.Environment)) !== 0) {
          this.layerMovesDue.clear();
          return 'all';
        }
        continue;
      }
      if (inLive(node, content) !== live || edged.has(node) || stillLifted(node, lifts)) {
        continue;
      }
      // Only its children changed, and each child added, taken away or reordered is in the moves, where it was and
      // where it is (as `FrameDamage` has it). Its own extent is not the change, and a fragment's is its parent's: an
      // overlay over a whole board, whose every tile in view was painted again when one label in it came or went.
      if (movesComplete && (flags & ~(DirtyFlags.Semantics | DirtyFlags.Children)) === 0) {
        continue;
      }
      // Kept up to date on every change, so a later move compares with what it filled last.
      this.fillChange(node);
      if (!live && (deferred.has(node) || this.movesOnlyLayers(node, context))) {
        this.deferLayerMove(node, null, deferred);
        continue;
      }
      const rect = contentRect(node, content, layout, undefined, undefined, live);
      if (rect === null) {
        this.layerMovesDue.clear();
        return 'all';
      }
      if (rect !== undefined) {
        // Only its caret went on or off: the caret's own box, where the node's would paint its every line again.
        const caret = this.caretAlone(node, flags, context);
        const blink = caret === null ? null : contentRect(node, content, layout, undefined, undefined, live, caret);
        if (blink != null) {
          rects.push(blink);
        } else {
          this.pushChange(rects, node, rect, layout.recordFor(node));
        }
      }
    }
    for (const node of crossed) {
      const rect = contentRect(node, content, layout);
      if (rect === null) {
        this.layerMovesDue.clear();
        return 'all';
      }
      if (rect !== undefined) {
        rects.push(rect);
      }
    }
    if (!live) {
      this.settleLayerMoves(content, layout, deferred, rects);
    }
    return rects;
  }

  /**
   * Where a focused field's caret is drawn, in the field's own layout
   * units with a pixel around it, when the caret's blink is all that
   * marked the field since its tiles were last brought up to date; null
   * for anything else, the first time it is seen included.
   *
   * A blink marks the field `Paint`, as a colour written on it does, and
   * its whole box was painted again on every tile under it: a paragraph
   * of a manuscript is ten lines across four tiles, twice a second, and
   * its floor after each. The field's marks are counted
   * (`UiNode.dirtyMarks`) and the caret's own among them
   * (`EditableTextModel.caretMarks`): while the rest stand where they
   * stood, nothing else of it changed. Asked only of a node in the
   * content whose tiles are being brought up to date, so the count kept
   * is of what those tiles hold.
   */
  private caretAlone(node: UiNode, flags: DirtyFlags, context: RenderContext): ContentRect | null {
    const model = editorOf(node);
    if (model === undefined) {
      return null;
    }
    const others = node.dirtyMarks - model.caretMarks;
    const before = this.marksSeen.get(node);
    this.marksSeen.set(node, others);
    if (before !== others || (flags & ~DirtyFlags.Semantics) !== DirtyFlags.Paint || !model.focused) {
      return null;
    }
    const rec = context.layout.recordFor(node);
    const paint = paintStateOf(node);
    if (rec === undefined || paint.editor !== model) {
      return null;
    }
    // The box `paintContent` lays the field's text out in.
    const box = {
      x: rec.x + rec.paddingLeft - rec.scrollX,
      y: rec.y + rec.paddingTop - rec.scrollY,
      width: Math.max(0, rec.width - rec.paddingLeft - rec.paddingRight),
      height: Math.max(0, rec.height - rec.paddingTop - rec.paddingBottom)
    };
    const caret = new EditableLayout(model, box, paint, context.text).caretRect();
    const x = Math.round(caret.x);
    return { left: x - 1, top: caret.y - 1, right: x + CARET_WIDTH + 1, bottom: caret.y + caret.height + 1 };
  }

  /**
   * Whether the page draws a node over the tiles: lifted, and still moving
   * as it was. One whose motion ended is painted on them from this frame,
   * the frame whose walk lets go of it, so the page has both at once.
   */
  private liftedOverTiles(node: UiNode): boolean {
    const id = pageLiftIds.get(node);
    return id !== undefined && this.pageLifts.get(id)?.node === node && motionLiftOf(node) !== undefined;
  }

  /**
   * The nodes of a content the page draws over its tiles (\`liftToPage\`)
   * now and when its tiles were last brought up to date: what they hold
   * nothing of, whatever changes in them. One lifted or let go of since is
   * pushed to \`rects\` where it is, for its tiles to be painted without it,
   * or with it again.
   */
  private tileLiftsOf(content: UiNode, layout: RenderContext['layout'], rects: ContentRect[]): ReadonlySet<UiNode> {
    const now = new Set<UiNode>();
    for (const sent of this.pageLifts.values()) {
      if (!this.liftedOverTiles(sent.node)) {
        continue;
      }
      for (let at = sent.node.parent; at !== null; at = at.parent) {
        if (at === content) {
          now.add(sent.node);
          break;
        }
      }
    }
    const before = this.tileLifts.get(content);
    const held = new Set<UiNode>();
    for (const node of now) {
      if (before?.has(node) === true) {
        held.add(node);
      }
    }
    for (const node of [...now, ...(before ?? [])]) {
      if (!held.has(node) && layout.recordFor(node) !== undefined) {
        const rect = contentRect(node, content, layout);
        if (rect != null) {
          this.pushChange(rects, node, rect, layout.recordFor(node));
        }
      }
    }
    if (now.size === 0) {
      this.tileLifts.delete(content);
    } else {
      this.tileLifts.set(content, now);
    }
    return held;
  }

  /**
   * Whether a change to a node moves only pictures the page holds: it
   * paints nothing itself, and what is under it paints only in layers
   * shown as such (or in live subtrees, which are not on tiles), now and
   * when it last changed. Then its tiles hold nothing of it, and a change
   * that only moves or scales it paints none of them again.
   *
   * A board's names are each a box that scales a kept picture. On every
   * step of the ease after a zoom, each one changed painted the tiles under
   * it again and sent them to the page: most of what a step cost, and, as a
   * step costs more than a frame, what made the ease look like a low frame
   * rate.
   *
   * Last time too: a box that painted a background and paints none now
   * left it on its tiles, which only painting them again clears.
   */
  private movesOnlyLayers(node: UiNode, context: RenderContext): boolean {
    const was = this.layersOnly.has(node);
    const now = this.holdsOnlyLayers(node, context);
    if (now) {
      this.layersOnly.add(node);
    } else {
      this.layersOnly.delete(node);
    }
    return was && now;
  }

  /** Whether a subtree paints nothing on tiles and holds a layer, which it then moves. */
  private holdsOnlyLayers(node: UiNode, context: RenderContext): boolean {
    let layers = 0;
    const stack = [node];
    while (stack.length > 0) {
      const at = stack.pop()!;
      const layer = this.surfaceLayers.get(at);
      if (layer !== undefined && !layer.hidden) {
        layers++;
        continue;
      }
      if (at !== node && at.properties.get('surfaceLive') === true) {
        continue;
      }
      // Hidden, it may have just been: what it painted is still on the tiles.
      if (!isPaintVisible(at)) {
        return false;
      }
      if (context.layout.recordFor(at) !== undefined && paintsInk(at, this.resolvePaint(at))) {
        return false;
      }
      for (let child = at.firstChild; child !== null; child = child.nextSibling) {
        stack.push(child);
      }
    }
    return layers > 0;
  }

  /** Leaves a move of a node that holds only layers for the frame it holds still, keeping where it began. */
  private deferLayerMove(node: UiNode, was: ContentRect | null, deferred: Set<UiNode>): void {
    deferred.add(node);
    if (!this.layerMovesDue.has(node)) {
      this.layerMovesDue.set(node, was);
    }
  }

  /**
   * Paints again, once, the tiles of the nodes that moved only layers and
   * held still this frame, where they began and where they are: each
   * layer is cut out of the tiles where it lies, so what a tile holds
   * under it does not cover it, and the cut stays where it was made while
   * the layer moves. Until then, a tile that holds something under a
   * moving name shows it over the name's new edge, for the few frames of
   * an ease.
   */
  private settleLayerMoves(
    content: UiNode,
    layout: RenderContext['layout'],
    deferred: ReadonlySet<UiNode>,
    rects: ContentRect[]
  ): void {
    for (const [node, was] of this.layerMovesDue) {
      if (deferred.has(node)) {
        continue;
      }
      this.layerMovesDue.delete(node);
      if (was !== null) {
        rects.push(was);
      }
      const is = attachedUnder(node, content) ? contentRect(node, content, layout) : undefined;
      if (is !== null && is !== undefined) {
        rects.push(is);
      }
    }
  }

  /**
   * A changed node's rect in content units, as the tiles take it: a box
   * that paints only its border (a hover outline) as the strips along its
   * edges, since inside them it paints nothing, there or where it was.
   * Whole the first time it is seen to paint no more than that, for what
   * it painted inside before, unless it was `added` this frame.
   */
  private pushChange(
    rects: ContentRect[],
    node: UiNode,
    rect: ContentRect,
    own: { extentMinX: number; extentMaxX: number } | undefined,
    added = false
  ): void {
    const border = own === undefined ? null : borderOnly(node);
    if (border === null) {
      this.rings.delete(node);
      rects.push(rect);
      return;
    }
    const was = added || this.rings.has(node);
    this.rings.add(node);
    if (!was) {
      rects.push(rect);
      return;
    }
    const scale = (rect.right - rect.left) / (own!.extentMaxX - own!.extentMinX + 2 * SPILL);
    for (const strip of ringRects(rect, border, scale, SPILL)) {
      rects.push(strip);
    }
  }

  /**
   * A plain fill's edges before and now, when it fills the same as when
   * it was last seen (\`fills\`), or null: the first time, another fill,
   * or no plain fill. Remembers what it fills now either way.
   *
   * A Mockz board's status colours are such boxes behind each section, and
   * their margins and corners follow the names' scale through the ease
   * after a zoom: each of its frames painted every tile under them again,
   * all the tiles in view, and sent them to the page (2026-12-12).
   */
  private fillChange(node: UiNode): { readonly was: number; readonly is: number } | null {
    const now = plainFill(node);
    const before = this.fills.get(node);
    if (now === null) {
      this.fills.delete(node);
      return null;
    }
    this.fills.set(node, now);
    return before === undefined || before.inside !== now.inside ? null : { was: before.edge, is: now.edge };
  }

  /** A node's layer let go of: the page drops its copy, and it is sent again when it is kept again. */
  private dropLayer(node: UiNode): void {
    const layer = this.surfaceLayers.get(node);
    if (layer === undefined) {
      return;
    }
    this.surfaceLayers.delete(node);
    if (layer.version !== -1) {
      this.pendingSurfaces().drops.push(layer.id);
    }
  }

  /**
   * The page lost what it held (its GPU context was reset): every layer
   * is sent again as it is next drawn, and every tile painted again.
   */
  surfaceReset(): void {
    for (const layer of this.surfaceLayers.values()) {
      layer.version = -1;
    }
    this.layersHiding.clear();
    this.layersHeldInTiles.clear();
    this.leftLayers.clear();
    for (const set of [...this.surfaceTiles.values(), ...this.surfaceLiveTiles.values()]) {
      this.dropTiles(set);
    }
    for (const floor of this.surfaceFloors.values()) {
      this.dropTileMap(floor.tiles);
      this.dropFloorOutgoing(floor);
    }
    this.surfaceLiveLists.clear();
    this.surfaceHovers.clear();
    // A page that starts again knows no order: the next walk's is sent whole.
    this.surfaceOrder = [];
    // Nor any lift: each is sent again, picture and all, as it is next drawn.
    for (const sent of this.pageLifts.values()) {
      sent.key = '';
      sent.stale = true;
    }
    this.pageLiftOrder = [];
  }

  surfaceMoving(id: string, moving: boolean, leads = false): void {
    if (moving) {
      this.surfacesMoving.add(id);
    } else {
      this.surfacesMoving.delete(id);
    }
    if (moving && leads) {
      this.surfacesLed.add(id);
    } else {
      this.surfacesLed.delete(id);
    }
  }

  /**
   * Walks a \`surfaceLive\` subtree that the frame otherwise passes over,
   * down to each node lifted in it and no further, under the clip the
   * content is walked under, which lets nothing through: each is lifted
   * to the page there (\`liftToPage\`), which its live tiles or lists then
   * leave out (\`liftedOverTiles\`). As those paint the subtree, without
   * the clips or opacity of what it lies in (\`placeLive\`).
   *
   * Passed over, it was drawn in its live tiles or lists alone, and a
   * worker busy while it moved held it still there.
   */
  private walkLiveLifts(
    root: UiNode,
    context: RenderContext,
    ctx: Canvas2DContext,
    cull: boolean,
    lifted: boolean
  ): void {
    let path: Set<UiNode> | null = null;
    for (const node of liftedNodes()) {
      for (let at: UiNode | null = node; at !== null; at = at.parent) {
        if (at === root) {
          path ??= new Set();
          for (let on: UiNode | null = node; on !== root; on = on!.parent) {
            path.add(on!);
          }
          path.add(root);
          break;
        }
      }
    }
    if (path === null) {
      return;
    }
    const clips = this.contentClipStack.splice(0);
    const restClips = this.contentRestClips.splice(0);
    this.liftPath = path;
    this.liveRoot = root;
    ctx.save();
    ctx.globalAlpha = 1;
    try {
      this.renderNode(root, context, ctx, cull, lifted);
    } finally {
      ctx.restore();
      this.liftPath = null;
      this.liveRoot = null;
      this.contentClipStack.push(...clips);
      this.contentRestClips.push(...restClips);
    }
  }

  /**
   * A node in a live subtree at rest, as its surface's display lists
   * record it (\`recordLive\`): what the page draws for it while it is
   * lifted (\`SurfaceLiftUpdate.ops\`). Null where a list cannot carry it.
   * Recorded in the middle of the frame's walk, whose place it keeps.
   */
  private recordAtRest(node: UiNode, context: RenderContext, camera: SurfaceMatrix): readonly DisplayOp[] | null {
    const content = this.surfaceContents.get(this.surfaceId!)?.node;
    if (content == null) {
      return null;
    }
    const cull = [this.cullX, this.cullY, this.cullWidth, this.cullHeight] as const;
    const cullStack = this.cullStack.slice();
    const depths = [this.layerDepth, this.groupDepth, this.unseenDepth, this.rasterDepth] as const;
    const liftPath = this.liftPath;
    this.liftPath = null;
    this.restingNode = node;
    try {
      return this.recordLive(node, content, context, camera);
    } finally {
      this.restingNode = null;
      this.liftPath = liftPath;
      this.paintOwner = null;
      [this.cullX, this.cullY, this.cullWidth, this.cullHeight] = cull;
      this.cullStack.length = 0;
      this.cullStack.push(...cullStack);
      [this.layerDepth, this.groupDepth, this.unseenDepth, this.rasterDepth] = depths;
    }
  }

  /**
   * Lifts a node to the page (\`setMotionLift\`): sends its picture, drawn
   * at rest, with its motion, and leaves it off this canvas. False where it
   * cannot be placed on the page as it is here (turned or skewed, inside an
   * opacity group or a scroll layer, holding a surface's layer, or with
   * pixels that change unannounced), which draws it here as before. One in
   * a surface's content is sent in its units, for the page's camera.
   */
  protected liftToPage(
    node: UiNode,
    rec: LayoutRecord,
    lift: MotionLift,
    context: RenderContext,
    ctx: Canvas2DContext
  ): boolean {
    const id = pageLiftIds.get(node);
    const sent = id === undefined ? undefined : this.pageLifts.get(id);
    if (sent?.node === node && sent.sentIn === this.renderCount) {
      return true;
    }
    const m = ctx.getTransform?.();
    const camera = this.surfaceCamera;
    if (this.layerDepth > 0) {
      this.liftsInLayers++;
    }
    const refused = this.liftRefusalOf(node, rec, m, camera);
    if (refused !== null || m === undefined) {
      return this.refuseLift(node, refused ?? 'turned');
    }
    // One lifted inside another is sent from that one's picture walk (\`motionLiftWithin\`): met here, that one is
    // drawn on this canvas, and so is it. One that holds others is moved with them only unfaded.
    if (motionLiftWithin(node) !== undefined || (holdsNestedLifts(node) && ctx.globalAlpha !== 1)) {
      return this.refuseLift(node, 'nested');
    }
    return this.sendLift(node, rec, lift, context, m, ctx.globalAlpha, camera, null);
  }

  /**
   * Sends a lift (\`liftToPage\`) whose parent's frame is \`m\` in device
   * pixels: one lifted on its own, or one lifted inside another
   * (\`within\`), moved with it on the page. False where the page cannot
   * hold it, which draws it here.
   */
  private sendLift(
    node: UiNode,
    rec: LayoutRecord,
    lift: MotionLift,
    context: RenderContext,
    m: {
      readonly a: number;
      readonly b: number;
      readonly c: number;
      readonly d: number;
      readonly e: number;
      readonly f: number;
    },
    opacity: number,
    camera: SurfaceMatrix | null,
    within: {
      readonly id: string;
      readonly clips: readonly SurfaceClip[];
      readonly clipsWithin: readonly SurfaceClip[];
    } | null
  ): boolean {
    const dpr = this.surface.dpr;
    const turned = turnedMatrix(m);
    // One that holds others is moved with them only unfaded by what it lies in (\`liftToPage\`), inside another too.
    if (holdsNestedLifts(node) && (turned || opacity !== 1)) {
      return this.refuseLift(node, 'nested');
    }
    // On whole device pixels: the picture's grid is the screen's, so at rest it is drawn one pixel to one. Under a
    // turned ancestor, in its parent's layout pixels at the map's scale, which the page turns: no grid is the screen's.
    // Mirrored too: the picture is drawn unmirrored, and the base mirrors it.
    const scaleX = turned ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : m.a;
    const scaleY = turned ? scaleX : m.d;
    const fractionX = turned ? 0 : m.e - Math.floor(m.e);
    const fractionY = turned ? 0 : m.f - Math.floor(m.f);
    const ink = inkExtent(node, context.layout) ?? {
      minX: rec.extentMinX,
      minY: rec.extentMinY,
      maxX: rec.extentMaxX,
      maxY: rec.extentMaxY
    };
    const left = Math.floor((ink.minX - LIFT_SPARE) * scaleX + fractionX);
    const top = Math.floor((ink.minY - LIFT_SPARE) * scaleY + fractionY);
    const width = Math.ceil((ink.maxX + LIFT_SPARE) * scaleX + fractionX) - left;
    const height = Math.ceil((ink.maxY + LIFT_SPARE) * scaleY + fractionY) - top;
    const extent = {
      x: (left - fractionX) / scaleX,
      y: (top - fractionY) / scaleY,
      width: width / scaleX,
      height: height / scaleY
    };
    if (width <= 0 || height <= 0 || width * height > MAX_LIFT_PIXELS) {
      return this.refuseLift(node, 'tooLarge');
    }
    const picture = [scaleX, 0, 0, scaleY, fractionX - left, fractionY - top] as const;
    const box = { x: rec.x, y: rec.y, width: rec.width, height: rec.height };
    // Everywhere it goes while the page plays it: the clips it may cross there are the page's to apply.
    const reach = motionLiftReach(lift, box, extent, (context.now ?? performance.now()) + performance.timeOrigin);
    // On the page, or in a surface's content units, which the page's camera places as it scrolls.
    const across = camera?.a ?? dpr;
    const down = camera?.d ?? dpr;
    const base = {
      a: m.a / across,
      ...(turned ? { b: m.b / down, c: m.c / across } : {}),
      d: m.d / down,
      e: (m.e - (camera?.e ?? 0)) / across - (camera?.originX ?? 0),
      f: (m.f - (camera?.f ?? 0)) / down - (camera?.originY ?? 0)
    };
    // Inside another lift, the clips around that one: they cut where it may go, which holds this one.
    const clips =
      within !== null
        ? [...within.clips]
        : clipsThatCut(mappedBounds(base, reach), camera === null ? this.clipStack : this.contentClipStack);
    const id = pageLiftId(node);
    const sent = this.pageLifts.get(id);
    // In a live subtree its surface shows as display lists, sent as a list of its own, which the page draws as it
    // draws those (\`SurfaceLiftUpdate.list\`). Sent as a picture, snapped to the tiles' pixels as the frame snaps,
    // its edges landed a fraction of a pixel from the list's, which the page draws unsnapped: up to 110 levels
    // apart around Play's live card when it landed.
    let ops: readonly DisplayOp[] | undefined;
    let list =
      within === null &&
      camera !== null &&
      this.liveRoot !== null &&
      !holdsNestedLifts(node) &&
      this.options.liveDisplayLists !== false &&
      this.surfaceLiveLists.get(this.surfaceId!)?.refused !== true;
    if (list && (sent === undefined || sent.stale || sent.list !== true)) {
      ops = this.recordAtRest(node, context, camera!) ?? undefined;
      // What a list cannot carry: a picture.
      list = ops !== undefined;
    }
    const color = list ? undefined : liftFill(node, this.resolvePaint(node));
    let bitmap: ImageBitmap | undefined;
    let nesting: Nesting | null = null;
    if (
      !list &&
      color === undefined &&
      (sent === undefined ||
        sent.stale ||
        sent.list === true ||
        sent.scaleX !== scaleX ||
        sent.scaleY !== scaleY ||
        sent.turned !== turned ||
        sent.color !== undefined)
    ) {
      // The nodes lifted inside it are met in this walk, where it is at rest: each is sent from there. Inside another
      // lift too, sent from that one's walk: each is sent from here in turn, moved with both.
      nesting = holdsNestedLifts(node)
        ? {
            offsetX: Math.floor(m.e) + left - m.e,
            offsetY: Math.floor(m.f) + top - m.f,
            clips: [],
            groups: this.groupDepth,
            // The picture walk's own (\`keptPainter\`).
            layers: this.layerDepth + 1,
            found: [],
            refused: false
          }
        : null;
      this.nesting = nesting;
      let drawn: ImageBitmap | null;
      try {
        drawn = this.drawAtRest(node, context, picture, width, height);
      } finally {
        this.nesting = null;
      }
      if (drawn === null) {
        return this.refuseLift(node, 'volatile');
      }
      if (nesting?.refused === true) {
        drawn.close();
        for (const each of nesting.found) {
          this.landPageLift(each.node);
        }
        return this.refuseLift(node, 'nested');
      }
      bitmap = drawn;
    }
    // Turned, on the screen's grid as the frame turns it: its own box of device pixels, drawn there one to one. In
    // a surface, on its tiles' grid (\`landingTile\`).
    const level = camera === null ? undefined : this.surfaceTiles.get(this.surfaceId!)?.level;
    const landingBox =
      camera !== null
        ? // Only where the tiles are this walk's pixels (the camera at rest at their level): its clips are in these.
          level !== undefined && Math.abs(level - camera.a) <= camera.a * 1e-6 && Math.abs(camera.a - camera.d) <= 1e-9
          ? tileLandingBox(m, extent, camera)
          : null
        : turned
          ? deviceBounds(m, extent)
          : null;
    // Cut as the frame cuts it, for once it has landed (\`SurfaceLiftUpdate.landing\`): drawn again when its
    // picture is, or when the clips around it moved against it. Turned, though nothing cuts it: its picture is
    // never one to one on the screen. In a surface, always: the page draws its tiles, and the landing with them.
    const lands =
      within === null &&
      !list &&
      color === undefined &&
      endsAtRest(lift) &&
      (camera !== null ? landingBox !== null : clips.length > 0 || turned);
    const restClips = camera === null ? this.restClips : this.contentRestClips;
    const restKey = lands
      ? restClipsKey(restClips, m.e, m.f) +
        (camera === null || landingBox === null
          ? ''
          : `|${landingBox.x - m.e},${landingBox.y - m.f},${landingBox.width}`)
      : undefined;
    let landing: ImageBitmap | undefined;
    // Not with the picture of a lift just starting, which the page waits for: the next frame draws it, long before
    // it lands. Drawn with it, a HighGuide tray's panel took the frame that opened it 12 ms longer, and the tray
    // began to move that much later.
    const landingLater = restKey !== undefined && sent === undefined && bitmap !== undefined;
    if (
      !landingLater &&
      restKey !== undefined &&
      (bitmap !== undefined || sent?.restKey !== restKey) &&
      (landingBox === null || landingBox.width * landingBox.height <= MAX_LIFT_PIXELS)
    ) {
      landing =
        (landingBox === null
          ? this.drawAtRest(node, context, picture, width, height, restClips, {
              x: Math.floor(m.e) + left,
              y: Math.floor(m.f) + top
            })
          : // Where the tiles draw it at rest. A node in a \`rasterize\` node is drawn there in its kept pixels, a canvas
            // of their own drawn whole, as \`drawAtRest\` draws it.
            camera !== null && !inKept(node)
            ? this.drawLandingOnTiles(node, context, m, landingBox, restClips, camera)
            : this.drawAtRest(
                node,
                context,
                [m.a, m.b, m.c, m.d, m.e - landingBox.x, m.f - landingBox.y],
                landingBox.width,
                landingBox.height,
                restClips,
                landingBox
              )) ?? undefined;
    }
    // The landing picture sent before, still right: what it was cut for stands, and its picture is not drawn again.
    const keepsLanding =
      landing === undefined && bitmap === undefined && restKey !== undefined && sent?.restKey === restKey;
    const update: SurfaceLiftUpdate = {
      id,
      ...(camera === null ? {} : { surface: this.surfaceId! }),
      base,
      opacity,
      box,
      extent,
      motion: lift,
      ...(clips.length === 0 ? {} : { clips }),
      ...(color === undefined ? {} : { color }),
      ...(list ? { list } : {}),
      ...(within === null ? {} : { within: within.id }),
      ...(within === null || within.clipsWithin.length === 0 ? {} : { clipsWithin: within.clipsWithin }),
      ...(keepsLanding ? { keepsLanding } : {}),
      ...((landing !== undefined || keepsLanding) && landingBox !== null
        ? camera === null
          ? { landingAt: { x: landingBox.x, y: landingBox.y } }
          : {
              landingTile: {
                x: (landingBox.x - camera.e) / across - camera.originX,
                y: (landingBox.y - camera.f) / down - camera.originY,
                width: landingBox.width / across,
                height: landingBox.height / down
              }
            }
        : {})
    };
    const key = JSON.stringify(update);
    if (bitmap !== undefined || landing !== undefined || ops !== undefined || sent === undefined || sent.key !== key) {
      const pending = this.pendingSurfaces();
      (pending.lifts ??= []).push({
        ...update,
        ...(bitmap === undefined ? {} : { bitmap }),
        ...(ops === undefined ? {} : { ops }),
        ...(landing === undefined ? {} : { landing })
      });
      if (bitmap !== undefined) {
        pending.transfer.push(bitmap);
      }
      if (landing !== undefined) {
        pending.transfer.push(landing);
      }
    }
    this.pageLifts.set(id, {
      node,
      key,
      stale: false,
      scaleX,
      scaleY,
      turned,
      color,
      list,
      restKey: landing !== undefined || keepsLanding ? restKey : undefined,
      nested: nesting?.found ?? (bitmap === undefined ? (sent?.nested ?? []) : []),
      sentIn: this.renderCount,
      landingDue: landingLater
    });
    return this.sendNested(node, id, m, camera, clips, context);
  }

  /**
   * Sends the nodes lifted inside a lifted node, as its last picture walk
   * met them. Where the page cannot hold one, it lets go of them all and of
   * the node, and false draws them here.
   */
  private sendNested(
    node: UiNode,
    id: string,
    m: { readonly e: number; readonly f: number },
    camera: SurfaceMatrix | null,
    clips: readonly SurfaceClip[],
    context: RenderContext
  ): boolean {
    const dpr = this.surface.dpr;
    // From device pixels on the frame to where its lifts are sent: CSS pixels on the page, or the surface's units.
    const toSent = (clip: SurfaceClip): SurfaceClip => {
      const sx = camera?.a ?? dpr;
      const sy = camera?.d ?? dpr;
      if (clip.map !== undefined) {
        const dx = m.e - (camera?.e ?? 0) - (camera?.originX ?? 0) * sx;
        const dy = m.f - (camera?.f ?? 0) - (camera?.originY ?? 0) * sy;
        return { ...clip, map: moveMap(clip.map, dx, dy, 1 / sx, 1 / sy) };
      }
      return {
        x: (clip.x + m.e - (camera?.e ?? 0)) / sx - (camera?.originX ?? 0),
        y: (clip.y + m.f - (camera?.f ?? 0)) / sy - (camera?.originY ?? 0),
        width: clip.width / sx,
        height: clip.height / sy,
        radius: clip.radius.map(each => each / sx) as [number, number, number, number]
      };
    };
    const nested = this.pageLifts.get(id)?.nested ?? [];
    for (const each of nested) {
      const lift = motionLiftOf(each.node);
      const rec = context.layout.recordFor(each.node);
      // One put back or moved elsewhere changed the node: its picture is drawn again, with it, on the next frame.
      if (lift === undefined || rec === undefined || motionLiftWithin(each.node) !== node) {
        continue;
      }
      const at = { ...each.m, e: each.m.e + m.e, f: each.m.f + m.f };
      const clipsWithin = each.clipsWithin.map(toSent);
      if (!this.sendLift(each.node, rec, lift, context, at, each.opacity, camera, { id, clips, clipsWithin })) {
        for (const other of nested) {
          this.landPageLift(other.node);
        }
        return this.refuseLift(node, 'nested');
      }
    }
    return true;
  }

  /**
   * Paints the node's subtree at rest on \`target\` (\`drawAtRest\`):
   * cut by \`clips\` where the frame cuts it, \`origin\` being the
   * frame's device pixel at the canvas's corner; with \`part\`, only what
   * may reach that box (layout pixels). True when what it drew may be kept.
   */
  private paintAtRest(
    target: PreciseContext,
    node: UiNode,
    context: RenderContext,
    picture: readonly [number, number, number, number, number, number],
    width: number,
    height: number,
    clips: readonly RestClip[],
    origin: { readonly x: number; readonly y: number } | undefined,
    onFrame: boolean,
    part?: KeptBox
  ): boolean {
    // All of it: met on the way to it in a live subtree (\`walkLiveLifts\`), the walk would pass over the rest.
    const liftPath = this.liftPath;
    this.liftPath = null;
    // Each clip around it where the frame applies it, on this canvas's grid: whole device pixels from the frame's.
    const covers: CoveredClip[] = [];
    if (clips.length > 0 && origin !== undefined) {
      target.save();
      for (const { m, clip } of clips) {
        target.setTransform(m[0], m[1], m[2], m[3], m[4] - origin.x, m[5] - origin.y);
        const covered = borderRadiusIsZero(clip.radius) ? null : this.openCovered(target, clip);
        if (covered !== null) {
          covers.push(covered);
          target.beginPath();
          target.rect(clip.x, clip.y, clip.width, clip.height);
        } else if (!borderRadiusIsZero(clip.radius)) {
          traceRoundedRect(target, clip.x, clip.y, clip.width, clip.height, clip.radius);
        } else {
          target.beginPath();
          target.rect(clip.x, clip.y, clip.width, clip.height);
        }
        target.clip();
      }
    }
    target.setTransform(...picture);
    this.restingNode = node;
    this.restTextCopied = onFrame;
    try {
      // Its bounds in the canvas's own pixels, as kept pixels are drawn: what an opacity group may cover. In layout
      // pixels, a picture drawn at more than one device pixel a layout pixel lost every group past them, as a
      // faded button at a screen's right edge was lost from a pushed screen in Mockz's Play.
      return this.keptPainter(node, context)(target, width, height, part);
    } finally {
      this.restingNode = null;
      this.restTextCopied = false;
      this.liftPath = liftPath;
      if (clips.length > 0 && origin !== undefined) {
        target.restore();
        for (let index = covers.length - 1; index >= 0; index--) {
          this.closeCovered(target, covers[index]!);
        }
      }
    }
  }

  /**
   * Where a lift in a surface lands (\`landingTile\`), drawn as its tiles
   * are: one tile at a time, on a canvas the size of a tile's with its
   * margins, at that tile's place on the grid, and copied out from between
   * the margins. Drawn on one canvas of its own, a rounded corner's edge
   * pixel could land up to 48 levels from the tiles it is handed to. Skia
   * smooths a row of a path in pieces split wherever any of its edges
   * starts or ends in that row, and a canvas's own edge cuts the paths
   * that cross it: where a tile's edge cut a card's far corner changed how
   * its near corner was smoothed. A clip does not: it masks what is drawn.
   */
  private drawLandingOnTiles(
    node: UiNode,
    context: RenderContext,
    m: {
      readonly a: number;
      readonly b: number;
      readonly c: number;
      readonly d: number;
      readonly e: number;
      readonly f: number;
    },
    box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
    clips: readonly RestClip[],
    camera: SurfaceMatrix
  ): ImageBitmap | null {
    if (typeof OffscreenCanvas === 'undefined') {
      return null;
    }
    const span = TILE + 2 * TILE_MARGIN;
    const host = new OffscreenCanvas(box.width, box.height);
    const out = host.getContext('2d', OFFSCREEN_RASTER) as OffscreenCanvasRenderingContext2D | null;
    const tile = new OffscreenCanvas(span, span);
    const raw = tile.getContext('2d', OFFSCREEN_RASTER) as unknown as Canvas2DContext | null;
    if (out === null || raw === null) {
      return null;
    }
    const target = new PreciseContext(raw);
    // The layout pixels a tile's canvas shows, for the walk to pass over what misses it, as a tile's walk does.
    const det = m.a * m.d - m.b * m.c;
    const reach = (x0: number, y0: number): KeptBox | undefined => {
      if (det === 0) {
        return undefined;
      }
      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;
      for (const px of [x0, x0 + span]) {
        for (const py of [y0, y0 + span]) {
          const dx = px - m.e;
          const dy = py - m.f;
          const x = (m.d * dx - m.c * dy) / det;
          const y = (m.a * dy - m.b * dx) / det;
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x);
          bottom = Math.max(bottom, y);
        }
      }
      return { left: left - SPILL, top: top - SPILL, right: right + SPILL, bottom: bottom + SPILL };
    };
    // The tiles' grid starts at the content's origin, in the walk's pixels (\`tileLandingBox\`).
    const gridX = camera.e + camera.originX * camera.a;
    const gridY = camera.f + camera.originY * camera.d;
    const firstLeft = gridX + Math.floor((box.x - gridX) / TILE) * TILE;
    const firstTop = gridY + Math.floor((box.y - gridY) / TILE) * TILE;
    for (let top = firstTop; top < box.y + box.height; top += TILE) {
      for (let left = firstLeft; left < box.x + box.width; left += TILE) {
        const x0 = left - TILE_MARGIN;
        const y0 = top - TILE_MARGIN;
        raw.setTransform(1, 0, 0, 1, 0, 0);
        raw.clearRect(0, 0, span, span);
        const picture = [m.a, m.b, m.c, m.d, m.e - x0, m.f - y0] as const;
        if (
          !this.paintAtRest(
            target.reset(raw),
            node,
            context,
            picture,
            span,
            span,
            clips,
            { x: x0, y: y0 },
            false,
            reach(x0, y0)
          )
        ) {
          return null;
        }
        // The tile's own pixels where they fall in the landing's box, one to one: both are on the grid.
        const fromX = Math.max(left, box.x);
        const fromY = Math.max(top, box.y);
        const toX = Math.min(left + TILE, box.x + box.width);
        const toY = Math.min(top + TILE, box.y + box.height);
        out.drawImage(
          tile,
          fromX - x0,
          fromY - y0,
          toX - fromX,
          toY - fromY,
          fromX - box.x,
          fromY - box.y,
          toX - fromX,
          toY - fromY
        );
      }
    }
    return host.transferToImageBitmap();
  }

  /**
   * The node's subtree drawn at rest, on a canvas of its own whose pixel
   * (0, 0) is the device pixel (\`left\`, \`top\`) of its parent's frame; null
   * when its pixels would change without its changes saying so (a caret, a
   * video), which a picture would not follow.
   */
  private drawAtRest(
    node: UiNode,
    context: RenderContext,
    picture: readonly [number, number, number, number, number, number],
    width: number,
    height: number,
    clips: readonly RestClip[] = [],
    origin?: { readonly x: number; readonly y: number }
  ): ImageBitmap | null {
    const host = offscreenLayerCanvas(width, height);
    // Drawn as what it stands in for is drawn: the page shows it in that place, and that takes it back on the frame
    // it lands. The frame is on the GPU; a surface's content is in tiles and layers on the processor
    // (\`OFFSCREEN_RASTER\`). Drawn the other way, every edge and glyph in a pushed screen was smoothed a little
    // differently, up to 19 levels along a whole edge, and changed as it landed. What that rule keeps off the GPU is
    // hundreds of tiles drawn at once; this is a screen or two (\`MAX_LIFT_PIXELS\`), once a transition: a frame's
    // worth of a subtree the frame draws on the GPU every time it draws it. A node in a \`rasterize\` node lands in
    // its kept pixels, which are on the processor too.
    const onFrame = this.surfaceOf(node) === null && !inKept(node);
    const raw = (host == null
      ? null
      : onFrame
        ? this.gpuContext(host)
        : host.getContext('2d', OFFSCREEN_RASTER)) as unknown as Canvas2DContext | null | undefined;
    if (host == null || raw == null) {
      return null;
    }
    if (!this.paintAtRest(new PreciseContext(raw), node, context, picture, width, height, clips, origin, onFrame)) {
      return null;
    }
    // Sent from a copy on the processor when drawn on the GPU. The page writes each picture into a texture before it
    // draws it (\`LiftGl\`): WebKit took 5 to 16 ms to write one of 700 by 1600 device pixels drawn on the GPU, which
    // it fetches from the worker's GPU first, and a tray sliding in lost its first frame to the two it brought. One
    // on the processor takes 3 to 4 ms, and the copy costs the worker under a millisecond. Copied from the canvas,
    // not from a picture taken of it, which made the worker wait for the GPU to finish it: the first was sent 20 ms
    // later. Only \`offscreenLayerCanvas\` canvases are drawn on the GPU, so an OffscreenCanvas exists to copy onto.
    const copy = this.onGpu.has(host) ? new OffscreenCanvas(width, height) : null;
    const copied = copy?.getContext('2d', OFFSCREEN_RASTER);
    copied?.drawImage(host as unknown as OffscreenCanvas, 0, 0);
    return ((copied ? copy : host) as unknown as OffscreenCanvas).transferToImageBitmap();
  }

  /**
   * Notes a node lifted inside the one drawn at rest, where this walk meets
   * it: its parent's frame and the clips since that one, on the page with
   * that one at rest. Refused under a turn, an opacity group or a layer
   * between them, which the page would not apply to it.
   */
  private noteNested(node: UiNode, ctx: Canvas2DContext): void {
    const nesting = this.nesting;
    if (nesting === null) {
      return;
    }
    const m = ctx.getTransform?.();
    if (
      m === undefined ||
      this.groupDepth > nesting.groups ||
      this.layerDepth > nesting.layers ||
      m.b !== 0 ||
      m.c !== 0 ||
      !(m.a > 0) ||
      !(m.d > 0)
    ) {
      nesting.refused = true;
      return;
    }
    nesting.found.push({
      node,
      m: { a: m.a, b: 0, c: 0, d: m.d, e: m.e + nesting.offsetX, f: m.f + nesting.offsetY },
      opacity: ctx.globalAlpha,
      clipsWithin: nesting.clips.map(clip =>
        clip.map === undefined
          ? { ...clip, x: clip.x + nesting.offsetX, y: clip.y + nesting.offsetY }
          : { ...clip, map: moveMap(clip.map, nesting.offsetX, nesting.offsetY, 1, 1) }
      )
    });
  }

  /**
   * Whether this frame dirtied a node lifted to the page (\`setMotionLift\`)
   * inside \`container\`, or a node inside one: a card put back in a pushed
   * screen still lifted changes that screen's picture, and a scroll layer
   * reused on that frame met the screen in its walk.
   */
  private liftChangedWithin(container: UiNode, context: RenderContext): boolean {
    const frame = context.changes?.frame;
    if (frame === undefined) {
      return false;
    }
    if (this.liftChangedFrame !== frame) {
      // Once a frame, as every scroll layer and kept node standing asks.
      this.liftChangedFrame = frame;
      this.liftChangedAbove.clear();
      for (const [node] of frame.entries()) {
        let lifted: UiNode | null = node;
        while (lifted !== null && motionLiftOf(lifted) === undefined) {
          lifted = lifted.parent;
        }
        if (lifted !== null) {
          for (let at = lifted.parent; at !== null && !this.liftChangedAbove.has(at); at = at.parent) {
            this.liftChangedAbove.add(at);
          }
        }
      }
    }
    return this.liftChangedAbove.has(container);
  }

  /** Why a lifted node cannot go to the page from where the walk meets it, or null when it can. */
  private liftRefusalOf(
    node: UiNode,
    rec: LayoutRecord,
    m: ReturnType<NonNullable<Canvas2DContext['getTransform']>> | undefined,
    camera: SurfaceMatrix | null
  ): MotionLiftRefusal | null {
    if (this.rasters === null) {
      return 'noPictures';
    }
    if (this.tileMode) {
      return 'tiles';
    }
    if (this.layerDepth > 0) {
      return 'layer';
    }
    if (this.groupDepth > 0) {
      return 'group';
    }
    // In a surface's content, unseen only by the clip it is walked under: the page draws it there.
    if (this.unseenDepth > (camera === null ? 0 : this.contentUnseen)) {
      return 'unseen';
    }
    if (camera !== null && this.holdsLayer(node)) {
      return 'heldLayer';
    }
    if (rec.stickyOffsetX !== 0 || rec.stickyOffsetY !== 0) {
      return 'sticky';
    }
    // Flattened to nothing, no picture can be drawn of it. Mirrored, its picture is drawn unmirrored and the page
    // mirrors it (\`sendLift\`); under a clip a turn put askew, the page cuts it along the clip's own edges.
    if (m === undefined || !(Math.abs(m.a * m.d - m.b * m.c) > 0)) {
      return 'turned';
    }
    return null;
  }

  /** Draws a lifted node here, from this frame, and counts why. */
  private refuseLift(node: UiNode, why: MotionLiftRefusal): false {
    this.countLiftRefusal(why);
    this.landPageLift(node);
    return false;
  }

  private countLiftRefusal(why: MotionLiftRefusal): void {
    this.liftRefusals[why] = (this.liftRefusals[why] ?? 0) + 1;
  }

  /** Draws a lifted node on this canvas again, from this frame: the page lets go of it. */
  private landPageLift(node: UiNode): void {
    if (this.liftsPassed.has(node)) {
      this.passedLiftLanded = true;
    }
    const id = pageLiftIds.get(node);
    if (id !== undefined && this.pageLifts.delete(id)) {
      (this.pendingSurfaces().liftsGone ??= []).push(id);
    }
  }

  /**
   * Lets go of each lift whose node left the tree or is lifted no more,
   * and sends the order the rest are painted in when it changed. One whose
   * subtree changed is drawn again, picture and all, when it is next walked.
   */
  private leaveGonePageLifts(layout: LayoutReader): void {
    if (this.pageLifts.size === 0 && this.pageLiftOrder.length === 0) {
      return;
    }
    for (const [id, sent] of this.pageLifts) {
      // A node taken out of the tree has no record: the layout lets go of it.
      if (motionLiftOf(sent.node) === undefined || layout.recordFor(sent.node) === undefined) {
        this.pageLifts.delete(id);
        (this.pendingSurfaces().liftsGone ??= []).push(id);
      }
    }
    let root: UiNode | null = this.pageLifts.values().next().value?.node ?? null;
    while (root?.parent != null) {
      root = root.parent;
    }
    const indexes = new Map<UiNode, Map<UiNode, number>>();
    const order = [...this.pageLifts]
      .map(([id, sent]) => ({ id, key: root === null ? null : paintKey(sent.node, root, layout, indexes) }))
      .sort((a, b) =>
        a.key === null || b.key === null ? Number(a.key === null) - Number(b.key === null) : compareKeys(a.key, b.key)
      )
      .map(each => each.id);
    if (order.length !== this.pageLiftOrder.length || order.some((id, at) => id !== this.pageLiftOrder[at])) {
      this.pageLiftOrder = order;
      this.pendingSurfaces().liftOrder = order;
    }
  }

  /** Marks the lifts whose subtree changed this frame, below the lifted node: their pictures are drawn again. */
  private notePageLiftChanges(changes: RenderChanges | undefined): void {
    if (this.pageLifts.size === 0) {
      return;
    }
    if (changes === undefined) {
      for (const sent of this.pageLifts.values()) {
        sent.stale = true;
      }
      return;
    }
    const lifted = new Map<UiNode, PageLiftSent>();
    for (const sent of this.pageLifts.values()) {
      lifted.set(sent.node, sent);
    }
    for (const [node] of changes.frame.entries()) {
      // The lifted node's own changes are its motion's, which the page plays. Of one lifted inside another, sent
      // already, they leave that one's picture as it is.
      if (motionLiftWithin(node) !== undefined && lifted.has(node)) {
        continue;
      }
      for (let at = node.parent; at !== null; at = at.parent) {
        const sent = lifted.get(at);
        if (sent !== undefined) {
          sent.stale = true;
          break;
        }
      }
    }
  }

  takeSurfaceUpdate(layout: LayoutReader): SurfaceFrameUpdate | null {
    this.leaveGoneLayers(layout, false);
    this.leaveGoneSurfaces(layout);
    this.sendHiddenSurfaces();
    this.sendSurfaceOrder(layout);
    this.followUnwalkedLayers(layout);
    this.orderLayers(layout);
    this.settleLeftLayers(layout);
    this.leaveGonePageLifts(layout);
    if (this.tilesWanted && this.surfaceContents.size > 0) {
      this.pendingSurfaces().tilesComing = true;
    }
    const update = this.surfacePending;
    this.surfacePending = null;
    return update;
  }

  /**
   * The surfaces hidden now (\`visible\` false on their box or above it), to
   * the page when that changed: it draws them no more and takes no wheel
   * over them until they show again. Hidden, a box stays in the layout, so
   * it is not gone, and the walk no longer opens it to say where it is:
   * the page drew its last tiles on. Mockz's side card hides the lists of
   * the tabs not chosen, and each list stayed drawn under the next.
   */
  private sendHiddenSurfaces(): void {
    const hidden: string[] = [];
    for (const [id, content] of this.surfaceContents) {
      if (hiddenFromView(content.owner)) {
        hidden.push(id);
      }
    }
    const sent = this.surfacesHiddenSent;
    if (hidden.length !== sent.length || hidden.some((id, at) => id !== sent[at])) {
      this.surfacesHiddenSent = hidden;
      this.pendingSurfaces().hidden = hidden;
    }
  }

  /**
   * The order the surfaces are painted in, to the page when it changed: by
   * where each box is painted in the tree (\`paintKey\`), worked out again
   * on a frame that opened one, which a box moved or raised is.
   */
  private sendSurfaceOrder(layout: LayoutReader): void {
    if (this.surfacesWalked.size === 0 && this.surfaceOrder.every(id => this.surfaceContents.has(id))) {
      return;
    }
    this.surfacesWalked.clear();
    const owners = [...this.surfaceContents].map(([id, content]) => ({ id, node: content.owner }));
    let root = owners[0]?.node ?? null;
    while (root?.parent != null) {
      root = root.parent;
    }
    const indexes = new Map<UiNode, Map<UiNode, number>>();
    const keyed = owners.map(owner => ({
      id: owner.id,
      key: root === null ? null : owner.node === root ? [] : paintKey(owner.node, root, layout, indexes)
    }));
    // Array sort is stable: one whose key is unknown (a box of no root's) stays last, in the order it came.
    const order = keyed
      .sort((a, b) =>
        a.key === null || b.key === null ? Number(a.key === null) - Number(b.key === null) : compareKeys(a.key, b.key)
      )
      .map(each => each.id);
    if (order.length !== this.surfaceOrder.length || order.some((id, at) => id !== this.surfaceOrder[at])) {
      this.surfaceOrder = order;
      this.pendingSurfaces().order = order;
    }
  }

  /**
   * Lets go of each surface whose box left the layout: its tiles and its
   * floor are dropped from the page, and the page is told it is gone, so
   * it draws it no more and takes no wheel where it was. Before, a list
   * scrolled by the page, on a page an app closed, stayed drawn under
   * what replaced it, and took the wheels over it.
   */
  private leaveGoneSurfaces(layout: LayoutReader): void {
    for (const [id, content] of this.surfaceContents) {
      // Gone from the layout, or a box that is a surface no more (\`allowOwnSurface\`).
      if (layout.recordFor?.(content.owner) !== undefined && surfaceIdOf(content.owner) === id) {
        continue;
      }
      this.surfaceContents.delete(id);
      this.surfacesHidden.delete(id);
      this.surfaceBoxes.delete(id);
      this.surfaceCameras.delete(id);
      for (const sets of [this.surfaceTiles, this.surfaceLiveTiles]) {
        const set = sets.get(id);
        if (set !== undefined) {
          this.dropTiles(set);
          sets.delete(id);
        }
      }
      const floor = this.surfaceFloors.get(id);
      if (floor !== undefined) {
        this.dropTileMap(floor.tiles);
        this.dropFloorOutgoing(floor);
        this.surfaceFloors.delete(id);
      }
      for (const kept of [
        this.surfaceLiveRoots,
        this.surfaceHoverRoots,
        this.surfaceHovers,
        this.surfaceLiveInk,
        this.surfaceLiveLists,
        this.surfaceLiveInkShown,
        this.cutsDue
      ]) {
        kept.delete(id);
      }
      this.surfacesMoving.delete(id);
      this.surfacesLed.delete(id);
      this.aheadFrom.delete(id);
      const update = this.pendingSurfaces();
      (update.gone ??= []).push(id);
    }
  }

  /**
   * Lets go of the layers whose node left the layout (\`leaveLayer\`), and
   * of the nodes held back that left with them. \`beforeTiles\`: on a
   * frame, before its tiles are painted.
   */
  private leaveGoneLayers(layout: LayoutReader, beforeTiles: boolean): void {
    if (this.surfaceLayers.size === 0 && this.uncutLayers.size === 0) {
      return;
    }
    const rasterized = layout.allRasterizedNodes?.();
    if (rasterized === undefined) {
      return;
    }
    // A sticky box the page holds (\`stickyOnPage\`) has a layer as a \`rasterize\` one does, for as long as it sticks.
    const sticky = layout.allStickyNodes?.();
    const live = (node: UiNode): boolean =>
      rasterized.has(node) || (sticky?.has(node) === true && node.properties.get('position') === 'sticky');
    for (const [node, layer] of this.surfaceLayers) {
      if (!live(node)) {
        this.surfaceLayers.delete(node);
        this.leaveLayer(node, layer, beforeTiles);
      }
    }
    for (const node of this.uncutLayers) {
      if (!live(node)) {
        this.uncutLayers.delete(node);
      }
    }
  }

  /**
   * A layer whose node left the layout: dropped from the page, or kept
   * there a while when it showed (\`settleLeftLayers\`).
   */
  private leaveLayer(node: UiNode, layer: SentLayer, beforeTiles: boolean): void {
    const content = this.surfaceContents.get(layer.surface)?.node;
    if (layer.version === -1 || layer.hidden || layer.at === null || content == null) {
      this.pendingSurfaces().drops.push(layer.id);
      return;
    }
    this.leftLayers.set(layer.id, {
      node,
      surface: layer.surface,
      content,
      at: layer.at,
      since: performance.now(),
      cut: false,
      beforeTiles
    });
  }

  /** Paints a surface's tiles again where a rect lies, on the next frame. */
  private repaintTilesAt(surface: string, at: ContentRect): void {
    const due = this.cutsDue.get(surface);
    if (due === undefined) {
      this.cutsDue.set(surface, [at]);
    } else {
      due.push(at);
    }
    this.tilesWanted = true;
  }

  /** Whether a layer whose node left still lies on the page where a node of the tile being painted lies. */
  private leftCovers(node: UiNode, layout: LayoutReader): boolean {
    const content = this.tileContent;
    if (content === null || this.leftLayers.size === 0) {
      return false;
    }
    const at = contentRect(node, content, layout);
    if (at == null) {
      return false;
    }
    for (const left of this.leftLayers.values()) {
      if (left.node !== node && left.content === content && overlaps(at, left.at)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Drops the layers whose node left, but for those where a layer due
   * lies (held back by the frame's budget, or not drawn by a frame yet),
   * for at most \`LEFT_LAYER_MS\`: what is built in a node's place, a
   * board's frame rebuilt for a save, is drawn a frame or more after the
   * node goes, and until then the page showed neither, a hole in the
   * board. Dropped on the frame the layer due comes, the page applies the
   * drop after it (\`SurfaceUploads\`).
   */
  private settleLeftLayers(layout: LayoutReader): void {
    if (this.leftLayers.size === 0) {
      return;
    }
    const now = performance.now();
    const due = new Set<UiNode>([...this.deferredLayers, ...this.uncutLayers]);
    for (const [id, left] of this.leftLayers) {
      const content = this.surfaceContents.get(left.surface)?.node;
      let waits = false;
      if (content != null && now - left.since < LEFT_LAYER_MS) {
        for (const node of due) {
          if (node === left.node) {
            continue;
          }
          const at = contentRect(node, content, layout);
          if (at != null && overlaps(at, left.at)) {
            waits = true;
            break;
          }
        }
      }
      if (waits && !left.cut) {
        left.cut = true;
        if (!left.beforeTiles) {
          // Its tiles were painted without it, over what is due there: painted again, they cut it out.
          this.repaintTilesAt(left.surface, left.at);
        }
      } else if (!waits) {
        this.leftLayers.delete(id);
        this.pendingSurfaces().drops.push(id);
        if (left.cut) {
          // Painted again, its tiles show what is there now.
          this.repaintTilesAt(left.surface, left.at);
        }
      }
    }
  }

  /**
   * Moves on the page the layers whose nodes the layout moved and no
   * frame drew since: a node is placed only as a frame draws it, and one
   * moved out of view is culled, so the page went on showing its layer
   * where it was, over what is there now (a board's frames, all moved
   * down by one that grew). Moved, the layer follows; resized, its pixels
   * are no longer the node's, and the page drops them until it is drawn.
   */
  private followUnwalkedLayers(layout: LayoutReader): void {
    // Nothing moved since the last time: every layer is where it was. A pan moves the content's own
    // transform alone, which places no layer in its content, and this asked every layer on every frame.
    const flow = layout.flowVersion;
    if (flow !== undefined && flow === this.followedFlow && !this.layerTransformsChanged) {
      return;
    }
    this.followedFlow = flow;
    this.layerTransformsChanged = false;
    for (const [node, layer] of this.surfaceLayers) {
      const was = layer.at;
      const content = this.surfaceContents.get(layer.surface)?.node;
      if (layer.version === -1 || layer.hidden || was === null || content == null) {
        continue;
      }
      // A box above it that clips it changed, and no frame drew it: one wiped out of view is culled, and the
      // page went on cutting it where the box last was.
      const origin = this.surfaceCameras.get(layer.surface);
      if (origin !== undefined) {
        const clip = clipAbove(node, content, layout, origin);
        if (!sameClip(clip, layer.clip)) {
          layer.clip = clip;
          this.pendingSurfaces().layers.push({ id: layer.id, surface: layer.surface, clip });
        }
      }
      const now = contentRect(node, content, layout);
      if (now == null) {
        continue;
      }
      // Less the sticky shift of one the page shifts as it scrolls: it is the page's to apply, and moved by it
      // here as well, the page's shift came on top, and a stuck header sank as far as the list scrolled.
      const rec = layer.stuck === null ? undefined : layout.recordFor(node);
      const stuckX = rec === undefined ? 0 : rec.stickyOffsetX * layer.stuck!.kx;
      const stuckY = rec === undefined ? 0 : rec.stickyOffsetY * layer.stuck!.ky;
      const dx = now.left - stuckX - (was.left - (layer.stuck?.x ?? 0));
      const dy = now.top - stuckY - (was.top - (layer.stuck?.y ?? 0));
      if (!near(now.right - now.left, was.right - was.left) || !near(now.bottom - now.top, was.bottom - was.top)) {
        this.surfaceLayers.delete(node);
        this.pendingSurfaces().drops.push(layer.id);
        continue;
      }
      layer.at = now;
      if (layer.stuck !== null && rec !== undefined) {
        layer.stuck = { ...layer.stuck, x: stuckX, y: stuckY };
      }
      if (near(dx, 0) && near(dy, 0)) {
        continue;
      }
      layer.x += dx;
      layer.y += dy;
      this.pendingSurfaces().layers.push({
        id: layer.id,
        surface: layer.surface,
        x: layer.x,
        y: layer.y,
        width: layer.width,
        height: layer.height
      });
    }
  }

  /**
   * Ranks each surface's layers in the order they are painted, and sends
   * the ranks that changed: the page draws layers from the lowest. They
   * are ranked again only when one was made or the layout may have moved
   * a node, which a child put in, taken out or raised by \`zIndex\` does.
   */
  private orderLayers(layout: LayoutReader): void {
    const flow = layout.flowVersion;
    if (!this.layersAdded && flow !== undefined && flow === this.orderedFlow) {
      return;
    }
    this.layersAdded = false;
    this.orderedFlow = flow;
    const bySurface = new Map<string, { node: UiNode; layer: SentLayer; key: number[] }[]>();
    const indexes = new Map<UiNode, Map<UiNode, number>>();
    for (const [node, layer] of this.surfaceLayers) {
      const content = this.surfaceContents.get(layer.surface)?.node;
      if (layer.version === -1 || content == null) {
        continue;
      }
      const key = paintKey(node, content, layout, indexes);
      if (key === null) {
        continue;
      }
      const list = bySurface.get(layer.surface);
      if (list === undefined) {
        bySurface.set(layer.surface, [{ node, layer, key }]);
      } else {
        list.push({ node, layer, key });
      }
    }
    for (const list of bySurface.values()) {
      list.sort((a, b) => compareKeys(a.key, b.key));
      for (const [order, { layer }] of list.entries()) {
        if (layer.order !== order) {
          layer.order = order;
          this.pendingSurfaces().layers.push({ id: layer.id, surface: layer.surface, order });
        }
      }
    }
  }

  /** What draws a kept subtree into its canvas; true when what it drew may be kept. See `RasterCache.draw`. */
  private keptPainter(node: UiNode, context: RenderContext): KeptPainter {
    return (target, width, height, part) => {
      const volatile = this.volatileDraws;
      const lifted = this.liftedPass.length;
      const boundsWidth = this.boundsWidth;
      const boundsHeight = this.boundsHeight;
      const cull = [this.cullX, this.cullY, this.cullWidth, this.cullHeight] as const;
      const cullDepth = this.cullStack.length;
      this.boundsWidth = width;
      this.boundsHeight = height;
      if (part !== undefined) {
        // A part drawn again (\`RasterCache.repair\`): the walk passes over
        // what misses it, as a frame's passes over what is off screen.
        this.cullX = part.left;
        this.cullY = part.top;
        this.cullWidth = part.right - part.left;
        this.cullHeight = part.bottom - part.top;
      }
      this.rasterDepth++;
      // Not through a scroll layer, which is placed on the frame, not here.
      this.layerDepth++;
      const unseen = this.unseenDepth;
      // Every pixel of its own canvas is seen, though a surface's content is walked under a clip that lets nothing
      // through: drawn as unseen, its rounded clips were cut hard (\`openCovered\`) and its opacity groups dropped.
      this.unseenDepth = 0;
      const keptRoot = this.keptRoot;
      this.keptRoot = node;
      try {
        // The whole subtree, culled by nothing unless a part: a pan shows the rest.
        this.renderNode(node, context, target, part !== undefined, false);
      } finally {
        this.keptRoot = keptRoot;
        this.unseenDepth = unseen;
        this.layerDepth--;
        this.rasterDepth--;
        this.boundsWidth = boundsWidth;
        this.boundsHeight = boundsHeight;
        [this.cullX, this.cullY, this.cullWidth, this.cullHeight] = cull;
        this.cullStack.length = cullDepth;
      }
      // Pixels that change unannounced, or a node lifted out of it to
      // the top layer, which a copy would leave out: drawn this once.
      return this.volatileDraws === volatile && this.liftedPass.length === lifted;
    };
  }

  /**
   * What draws a band of a kept subtree drawn ahead: the subtree culled
   * to the band's rows, `top` to `bottom` in layout pixels, so a band
   * costs about its share of the whole. See `RasterCache.prepareInBands`.
   */
  private keptBandPainter(node: UiNode, context: RenderContext): BandPainter {
    return (target, width, height, top, bottom) => {
      const volatile = this.volatileDraws;
      const lifted = this.liftedPass.length;
      const boundsWidth = this.boundsWidth;
      const boundsHeight = this.boundsHeight;
      const cull = [this.cullX, this.cullY, this.cullWidth, this.cullHeight] as const;
      const cullDepth = this.cullStack.length;
      this.boundsWidth = width;
      this.boundsHeight = height;
      // Every column, only the band's rows: the walk passes over a child
      // whose extent misses them, as a frame's walk passes over one off
      // screen.
      this.cullX = -BAND_CULL_REACH;
      this.cullWidth = 2 * BAND_CULL_REACH;
      this.cullY = top;
      this.cullHeight = bottom - top;
      this.rasterDepth++;
      this.layerDepth++;
      const unseen = this.unseenDepth;
      // Seen, as a whole kept subtree is (\`keptPainter\`).
      this.unseenDepth = 0;
      const keptRoot = this.keptRoot;
      this.keptRoot = node;
      try {
        this.renderNode(node, context, target, true, false);
      } finally {
        this.keptRoot = keptRoot;
        this.unseenDepth = unseen;
        this.layerDepth--;
        this.rasterDepth--;
        this.boundsWidth = boundsWidth;
        this.boundsHeight = boundsHeight;
        [this.cullX, this.cullY, this.cullWidth, this.cullHeight] = cull;
        this.cullStack.length = cullDepth;
      }
      return this.volatileDraws === volatile && this.liftedPass.length === lifted;
    };
  }

  /**
   * The canvas an opacity group at the current depth is drawn in, made
   * the first time a group reaches that depth. Null where no canvas can
   * be had, or where the frame's context cannot say what transform the
   * layer should take on; the group then multiplies its opacity into
   * each draw, as before.
   */
  /**
   * Opens a rounded clip whose corners are blended by hand, where the
   * context `draw` is drawn into would cut them hard; null where it
   * would not, or where this cannot be done (`CoveredClip.ts`).
   */
  private openCovered(draw: Canvas2DContext, clip: OverflowClip): CoveredClip | null {
    const raw = pixelContext(draw instanceof PreciseContext ? draw.drawingInto : draw);
    const m = raw === null ? undefined : draw.getTransform?.();
    return m === undefined || !this.clipsHardOn(raw!) ? null : openCoveredClip(raw!, m, clip);
  }

  private closeCovered(draw: Canvas2DContext, covered: CoveredClip): void {
    const raw = pixelContext(draw instanceof PreciseContext ? draw.drawingInto : draw);
    if (raw !== null) {
      closeCoveredClip(raw, covered, this.coveredScratch, (width, height) => this.pixelCanvas(width, height));
    }
  }

  /**
   * Whether `raw` cuts a clip's curve hard, asked once of each kind of
   * canvas: the frame's, and the ones the renderer makes for itself.
   */
  private clipsHardOn(raw: PixelContext): boolean {
    if (raw.canvas === (this.surface.host as unknown) || this.onGpu.has(raw.canvas as object)) {
      if (this.hardFrameClips === undefined) {
        const probe = canvasLike(this.surface.host)?.getContext(
          '2d',
          this.options.surface.onCpu === true ? OFFSCREEN_RASTER : undefined
        ) as unknown as Canvas2DContext | null | undefined;
        this.hardFrameClips = clipsHard(probe === undefined || probe === null ? null : pixelContext(probe));
      }
      return this.hardFrameClips;
    }
    if (this.hardLayerClips === undefined) {
      this.hardLayerClips = clipsHard(this.pixelCanvas(8, 8));
    }
    return this.hardLayerClips;
  }

  /**
   * A context on the GPU for a canvas of the renderer's own that is copied
   * to the frame, so that what it holds is smoothed as the frame smooths
   * what it draws directly. The rest are on the processor (\`OFFSCREEN_RASTER\`),
   * and so are these when the frame is (\`CanvasSurfaceOptions.onCpu\`).
   */
  private gpuContext(canvas: CanvasHost): Canvas2DContext | null {
    if (this.options.surface.onCpu === true) {
      return canvas.getContext('2d', OFFSCREEN_RASTER) as unknown as Canvas2DContext | null;
    }
    this.onGpu.add(canvas);
    return canvas.getContext('2d') as unknown as Canvas2DContext | null;
  }

  /** A canvas of the renderer's own, as its layers are made, with the pixel calls; null where there is none. */
  private pixelCanvas(width: number, height: number): PixelContext | null {
    const host = (this.options.createLayerCanvas ?? offscreenLayerCanvas)(width, height);
    const ctx = host?.getContext('2d', OFFSCREEN_RASTER) as unknown as Canvas2DContext | null | undefined;
    return ctx === undefined || ctx === null ? null : pixelContext(ctx);
  }

  private groupLayer(ctx: Canvas2DContext): GroupLayer | null {
    if (ctx.getTransform === undefined) {
      return null;
    }
    const existing = this.groups[this.groupDepth];
    if (existing !== undefined) {
      return existing;
    }
    const host = (this.options.createLayerCanvas ?? offscreenLayerCanvas)(1, 1);
    const raw = host?.getContext('2d', OFFSCREEN_RASTER) as Canvas2DContext | null | undefined;
    if (host === null || raw === null || raw === undefined) {
      return null;
    }
    const layer: GroupLayer = { host, ctx: new PreciseContext(raw), raw };
    this.groups[this.groupDepth] = layer;
    return layer;
  }

  private renderChildren(node: UiNode, context: RenderContext, ctx: Canvas2DContext, cull: boolean): void {
    // zIndex reordered these children: layout recorded the order (with
    // fragments already expanded) so paint and hit testing agree.
    const order = context.layout.recordFor(node)?.paintOrder;
    if (
      cull &&
      this.indexing &&
      // A hidden child fades out its surface layers before the cull test (`fadeOutLayers`).
      !(this.surfaceCamera !== null && this.rasterDepth === 0 && this.surfaceLayers.size > 0)
    ) {
      const index = this.childIndex.indexFor(node, order ?? null, context.layout);
      if (index !== null) {
        // Only the children that can reach the cull; the rest `renderNode` would cull unseen.
        const children = index.children;
        const [first, end] =
          this.cullWidth <= 0 || this.cullHeight <= 0 ? [0, 0] : indexRange(index, this.cullY, this.cullHeight);
        this.childIndex.skipped += children.length - (end - first);
        for (let i = first; i < end; i++) {
          this.renderNode(children[i]!, context, ctx, true, false);
        }
        return;
      }
    }
    if (order !== null && order !== undefined) {
      for (const child of order) {
        this.renderNode(child, context, ctx, cull, false);
      }
      return;
    }
    let child = node.firstChild;
    while (child !== null) {
      if (child.type === UiNodeType.Fragment) {
        this.renderChildren(child, context, ctx, cull);
      } else {
        this.renderNode(child, context, ctx, cull, false);
      }
      child = child.nextSibling;
    }
  }

  /**
   * The top layer: the nodes that asked for `lift`, drawn after the
   * tree and outside every clip in it.
   *
   * The clips are gone because the walk has unwound: every `save` it
   * made is restored by the time this runs, so the context is back at
   * the frame's base transform with no clipping region at all. What is
   * *not* free is everything else a lifted node keeps, so the ancestor
   * chain is replayed here: their sticky shifts, opacities, transforms
   * and scroll offsets, in the same order `renderNode` applies them.
   * Replaying beats recording the matrix on the way past, because it
   * costs nothing at all on the frames where nothing is lifted, which
   * is nearly every frame.
   */
  private renderLifted(context: RenderContext, ctx: Canvas2DContext, from = 0, boundary: UiNode | null = null): void {
    if (this.liftedPass.length <= from) {
      return;
    }
    // Walked by index rather than iterated: a lifted node inside a
    // lifted subtree is appended while this runs, and it belongs after
    // the one that carried it, as paint order says.
    const dpr = this.surface.dpr;
    for (let i = from; i < this.liftedPass.length; i++) {
      const node = this.liftedPass[i]!;
      if (boundary !== null) {
        this.boundaryLiftedDrawn = true;
      } else if (!this.liftedDrawn.includes(node)) {
        this.liftedDrawn.push(node);
      }
      ctx.save();
      if (boundary === null) {
        // The frame's own base: every clip is unwound and the walk is
        // over, so this is the top of everything.
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      // From the boundary, or from the root when there is none. The
      // boundary's own transform and clip are already in force, so
      // only what lies below it is replayed.
      this.applyAncestors(node, context, ctx, boundary);
      // No culling: the ancestors' cull rectangles have been unwound
      // with their clips, and the node is drawn wherever its transform
      // puts it.
      this.renderNode(node, context, ctx, false, true);
      ctx.restore();
    }
    this.liftedPass.length = from;
  }

  /** Everything between the boundary (or the root) and a lifted node. */
  private applyAncestors(
    node: UiNode,
    context: RenderContext,
    ctx: Canvas2DContext,
    boundary: UiNode | null = null
  ): void {
    const chain: UiNode[] = [];
    for (let parent = node.parent; parent !== null && parent !== boundary; parent = parent.parent) {
      chain.push(parent);
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      const ancestor = chain[i]!;
      const rec = context.layout.recordFor(ancestor);
      if (rec === undefined) {
        // A fragment: no box, no transform, nothing to apply.
        continue;
      }
      // Through the helper, like every other write: this leaves an
      // *ancestor's* style in the scratch, and a check further up the
      // walk that believed otherwise would paint text in it.
      const paint = this.resolvePaint(ancestor);
      if (rec.stickyOffsetX !== 0 || rec.stickyOffsetY !== 0) {
        ctx.translate(rec.stickyOffsetX, rec.stickyOffsetY);
      }
      if (paint.opacity < 1) {
        ctx.globalAlpha *= paint.opacity;
      }
      if (paint.hasTransform) {
        this.applyTransform(ctx, rec, paint);
      }
      if (rec.scrollable) {
        ctx.translate(-snapScroll(rec.scrollX, this.surface.dpr), -snapScroll(rec.scrollY, this.surface.dpr));
      }
    }
  }

  // -------------------------------------------------------------------------
  // Painting
  // -------------------------------------------------------------------------

  /**
   * The node's box with its edges on device pixels, under the current
   * transform; the record itself when the transform scales or turns,
   * or the context cannot say what it is. See `PixelSnap.ts`.
   *
   * Written into one scratch box, read before the walk goes on to the
   * children, so the per-node cost is one `getTransform` and no
   * allocation beyond the matrix it returns.
   */
  private snappedBox(ctx: Canvas2DContext, rec: LayoutRecord): SnapBox {
    const m = ctx.getTransform?.();
    if (m === undefined || !snapsUnder(m.a, m.b, m.c, m.d, this.surface.dpr)) {
      return rec;
    }
    this.snapScale = m.a;
    return snapBox(rec, m.a, m.e, m.f, this.snapped);
  }

  /**
   * Blurs what the surface already holds behind the node, inside the
   * node's box and its corners: CSS's `backdrop-filter: blur()`, drawn
   * before the node's own background, which tints it.
   *
   * The pixels behind the box, and as far past it as the blur reaches,
   * are copied out to a canvas of their own and drawn back through the
   * blur, clipped to the box. Copied rather than drawn from the surface
   * itself, because a filter on a draw of a whole canvas blurs every
   * pixel of it; the copy is only the part the blur reads.
   *
   * Read from the canvas being drawn into: the surface, or inside an
   * opacity group, a scroll layer, a kept subtree or a surface's tile
   * that one's own canvas, which holds what of it was drawn before the
   * node (a scrim over a scrolled page blurs the page under it; one over
   * a frame on a board blurs the frame, not the app around the board).
   * What lies under such a canvas, outside its subtree, is not in it and
   * is not blurred: a tile holds its own square, so a blur at its edge
   * reads no further than the edge. A context that only records, to be
   * drawn later, has no pixels to read, and one without filters cannot
   * blur: in either case the node is drawn as it would be without the
   * property, over a backdrop left sharp.
   *
   * What it drew depends on pixels other nodes drew, which a partial
   * frame may not redraw before it, so the area is noted to be drawn
   * again whole on the next frame, as a video's is.
   */
  protected paintBackdrop(ctx: Canvas2DContext, rec: LayoutRecord, paint: PaintState): void {
    const source =
      this.layerDepth > 0 || this.groupDepth > 0 || this.rasterDepth > 0 || this.tileMode
        ? canvasDrawnInto(ctx)
        : this.surface.host;
    const m = source === null ? undefined : ctx.getTransform?.();
    if (source === null || m === undefined || ctx.filter === undefined) {
      return;
    }
    const scratch = this.backdropScratch();
    if (scratch === null) {
      return;
    }
    const device = paint.backdropBlur * Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
    // A Gaussian's tail past three deviations is under a percent; the
    // radius is CSS's deviation, so this is where the blur stops reading.
    const reach = Math.ceil(device * 3);
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const px of [rec.x, rec.x + rec.width]) {
      for (const py of [rec.y, rec.y + rec.height]) {
        const x = m.a * px + m.c * py + m.e;
        const y = m.b * px + m.d * py + m.f;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    const width = source === this.surface.host ? this.surface.physicalWidth : source.width;
    const height = source === this.surface.host ? this.surface.physicalHeight : source.height;
    const x0 = Math.max(0, Math.floor(left) - reach);
    const y0 = Math.max(0, Math.floor(top) - reach);
    const x1 = Math.min(width, Math.ceil(right) + reach);
    const y1 = Math.min(height, Math.ceil(bottom) + reach);
    if (x1 <= x0 || y1 <= y0) {
      return;
    }
    // Resizing gives the copy a fresh, clear backing, as a group's does.
    scratch.host.width = x1 - x0;
    scratch.host.height = y1 - y0;
    scratch.ctx.drawImage(source as unknown as OffscreenCanvas, -x0, -y0, width, height);
    const reachLogical = reach / Math.max(1e-6, Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)));
    this.noteVolatile(ctx, {
      x: rec.x - reachLogical,
      y: rec.y - reachLogical,
      width: rec.width + 2 * reachLogical,
      height: rec.height + 2 * reachLogical
    });
    ctx.save();
    const box = this.snappedBox(ctx, rec);
    if (!borderRadiusIsZero(paint.borderRadius)) {
      traceRoundedRect(ctx, box.x, box.y, box.width, box.height, paint.borderRadius);
    } else {
      ctx.beginPath();
      ctx.rect(box.x, box.y, box.width, box.height);
    }
    ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = `blur(${device}px)`;
    ctx.drawImage(scratch.host as unknown as OffscreenCanvas, x0, y0, x1 - x0, y1 - y0);
    ctx.restore();
  }

  /** The canvas a backdrop is copied into, made once; null where no canvas can be made. */
  private backdropScratch(): { host: CanvasHost; ctx: Canvas2DContext } | null {
    if (this.backdrop === undefined) {
      const host = (this.options.createLayerCanvas ?? offscreenLayerCanvas)(1, 1);
      const raw = host?.getContext('2d', OFFSCREEN_RASTER) as Canvas2DContext | null | undefined;
      this.backdrop = host === null || raw === null || raw === undefined ? null : { host, ctx: raw };
    }
    return this.backdrop;
  }

  private paintBackground(ctx: Canvas2DContext, rec: LayoutRecord, box: SnapBox, paint: PaintState): void {
    if (paint.backgroundColor !== undefined) {
      ctx.fillStyle = colorToCss(paint.backgroundColor);
      this.fillBox(ctx, box, paint);
    }
    // The gradient goes over the colour and under the image, which is
    // where CSS puts a `background-image`. Both are the node's own box,
    // so a node with both pays for two fills, as it would in a browser.
    if (paint.backgroundGradient !== undefined) {
      const style = canvasGradient(ctx, paint.backgroundGradient, rec);
      if (style !== undefined) {
        ctx.fillStyle = style;
        this.fillBox(ctx, box, paint);
      }
    }
  }

  /**
   * The node's outer shadows, or its inset ones, with CSS `box-shadow`
   * semantics: see `UiBoxShadow`.
   *
   * Drawn with the canvas's own shadow, which blurs whatever a fill
   * covers. The fill itself must not show, so the shape is drawn well
   * away from the box, outside the clip, and its shadow is cast back by
   * exactly that distance. The clip is what CSS clips a shadow to: for
   * an outer shadow the ring around the box, so a translucent background
   * does not show the shadow through it; for an inset one the box. An
   * inset shadow is the shadow of a frame around a hole, the hole being
   * the box moved by the offset and shrunk by the spread.
   *
   * A canvas shadow's offset and blur are in device pixels and ignore
   * the transform, so both are carried through it here: the throw by
   * the transform's linear part, the blur by its scale. The list is
   * walked backwards because CSS paints the first shadow on top.
   */
  private paintShadows(ctx: Canvas2DContext, rec: LayoutRecord, paint: PaintState, inset: boolean): void {
    const shadows = paint.boxShadows;
    // Fitted to the box first, as CSS fits a box's corners before a
    // shadow is spread from them.
    const radius = fitBorderRadius(paint.borderRadius, rec.width, rec.height);
    const dpr = this.surface.dpr;
    const m = shadowMatrix(ctx, dpr);
    const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
    for (let i = shadows.length - 1; i >= 0; i--) {
      const shadow = shadows[i]!;
      if ((shadow.inset === true) !== inset || shadow.color.a <= 0) {
        continue;
      }
      const blur = Math.max(0, shadow.blurRadius);
      const spread = shadow.spreadRadius;
      // Past anything the blur, spread or offset can reach, so the clip
      // never cuts into the shadow and the thrown shape never lands in it.
      const reach = blur * 2 + Math.abs(spread) + Math.abs(shadow.offsetX) + Math.abs(shadow.offsetY) + 1;
      const away = rec.width + reach * 2;
      if (!inset) {
        const width = rec.width + spread * 2;
        const height = rec.height + spread * 2;
        if (width <= 0 || height <= 0) {
          continue;
        }
        ctx.save();
        ctx.beginPath();
        traceFrame(ctx, rec.x - reach, rec.y - reach, rec.width + reach * 2, rec.height + reach * 2);
        appendRoundedRect(ctx, rec.x, rec.y, rec.width, rec.height, radius);
        ctx.clip();
        castShadow(ctx, shadow, blur * scale, -m.a * away, -m.b * away);
        traceRoundedRect(
          ctx,
          rec.x + shadow.offsetX - spread + away,
          rec.y + shadow.offsetY - spread,
          width,
          height,
          offsetBorderRadius(radius, spread)
        );
        ctx.fill();
        ctx.restore();
        continue;
      }
      ctx.save();
      traceRoundedRect(ctx, rec.x, rec.y, rec.width, rec.height, radius);
      ctx.clip();
      castShadow(ctx, shadow, blur * scale, -m.a * away, -m.b * away);
      ctx.beginPath();
      traceFrame(ctx, rec.x - reach + away, rec.y - reach, rec.width + reach * 2, rec.height + reach * 2);
      const width = rec.width - spread * 2;
      const height = rec.height - spread * 2;
      if (width > 0 && height > 0) {
        appendRoundedRect(
          ctx,
          rec.x + shadow.offsetX + spread + away,
          rec.y + shadow.offsetY + spread,
          width,
          height,
          offsetBorderRadius(radius, -spread)
        );
      }
      ctx.fill();
      ctx.restore();
    }
  }

  /** The node's box, following its corner radius. */
  private fillBox(ctx: Canvas2DContext, rec: SnapBox, paint: PaintState): void {
    if (!borderRadiusIsZero(paint.borderRadius)) {
      traceRoundedRect(ctx, rec.x, rec.y, rec.width, rec.height, paint.borderRadius);
      ctx.fill();
    } else {
      ctx.fillRect(rec.x, rec.y, rec.width, rec.height);
    }
  }

  /**
   * The image is clipped to the node's (rounded) box, as CSS clips
   * `object-fit`: `cover` and `none` produce a rectangle larger than
   * the box, and only the box shows.
   */
  private paintImage(ctx: Canvas2DContext, rec: LayoutRecord, paint: PaintState): void {
    // A video draws exactly where an image would, under the same
    // object-fit and the same rounded clip — the only difference is
    // where the pixels came from, which `drawImage` does not care
    // about. It wins over a still on the same node: an element with
    // both has a poster it has finished with.
    const video = paint.video;
    const source = video?.frame ?? paint.image;
    if (source === undefined || source === null) {
      return;
    }
    if (video !== undefined) {
      // A new frame arrives on the same surface object, so nothing
      // about it is dirtied; see `UiVideo.ts`.
      this.noteVolatile(ctx, rec);
    }
    const size =
      video === undefined ? { width: paint.image!.width, height: paint.image!.height } : videoFrameSize(video);
    const fitted = computeObjectFitRect(paint.objectFit, size.width, size.height, rec, paint.objectPosition);
    if (fitted.width <= 0 || fitted.height <= 0) {
      return;
    }
    // Whether it spills out of its box is a question about layout, asked
    // before the edges move; snapped, a picture inside its box stays
    // inside the box's snapped edges, since rounding keeps order.
    const overflows =
      fitted.x < rec.x ||
      fitted.y < rec.y ||
      fitted.x + fitted.width > rec.x + rec.width ||
      fitted.y + fitted.height > rec.y + rec.height;
    // On whole device pixels, as the box is: a picture shown at its own
    // size that landed half a pixel off was resampled across two.
    const m = ctx.getTransform?.();
    const snaps = m !== undefined && snapsUnder(m.a, m.b, m.c, m.d, this.surface.dpr);
    const rect = snaps ? snapBox(fitted, m.a, m.e, m.f, { x: 0, y: 0, width: 0, height: 0 }) : fitted;
    const clipBox = snaps ? snapBox(rec, m.a, m.e, m.f, { x: 0, y: 0, width: 0, height: 0 }) : rec;
    const rounded = !borderRadiusIsZero(paint.borderRadius);
    // Only a still is worth a pre-scaled copy. A video's frame is a
    // different object every time, so a copy of one could never be
    // reused; the saving there is made in `VideoResolver` instead, by
    // converting each decoded frame once rather than on every draw.
    const still = video === undefined ? paint.image : undefined;
    const drawn = still === undefined || still === null ? source : this.scaledFor(ctx, still, rect.width, rect.height);
    if (!overflows && !rounded) {
      ctx.drawImage(drawn, rect.x, rect.y, rect.width, rect.height);
      return;
    }
    ctx.save();
    traceRoundedRect(ctx, clipBox.x, clipBox.y, clipBox.width, clipBox.height, rounded ? paint.borderRadius : 0);
    ctx.clip();
    ctx.drawImage(drawn, rect.x, rect.y, rect.width, rect.height);
    ctx.restore();
  }

  /**
   * What the node's `paint` or `path` drew, as one image the size of
   * the box.
   *
   * The picture is made by `PaintPicture.ts` when the painter's inputs
   * move and reused otherwise, so a still frame costs this one
   * `drawImage` and nothing else. It is made at the scale it lands at,
   * the device's times any zoom above it, so a zoomed picture is as
   * sharp as one at 100%. While that scale moves (a zoom, a morph) the
   * picture is stretched rather than made again on every frame, and it
   * counts as volatile, so a scroll layer does not keep the soft
   * pixels; once the scale holds it is made sharp, on a frame
   * `nextRepaint` asks for. Inside a kept subtree being drawn again,
   * and where each frame is a still (`stillFrames`), the scale has
   * settled already.
   *
   * The WebGPU backend draws the same bitmap in the same box, because
   * it asks the same cache for it. That is the whole of the parity
   * story for a painted node.
   */
  protected paintPicture(ctx: Canvas2DContext, node: UiNode, rec: LayoutRecord, context: RenderContext): void {
    // `draw` rather than `pictureFor`: a picture that changed this frame
    // is replayed onto this context instead of rasterised into a bitmap
    // used once. See `PaintPictureCache.draw`.
    const stretched = paintPictures.draw(
      node,
      rec,
      this.surface.dpr,
      ctx as unknown as PaintContext2D,
      context.now ?? performance.now(),
      this.rasterDepth > 0 || this.options.stillFrames === true
    );
    if (stretched) {
      if (this.tileMode) {
        this.tileSoft = true;
      }
      this.noteVolatile(ctx, rec);
    }
  }

  /**
   * The image to draw for a destination `width` x `height` in the
   * units the current transform is in.
   *
   * The cache works in device pixels, because a copy only saves the
   * resample when it is the size the backing store actually receives.
   * That is the box under the whole current transform, not under the
   * device pixel ratio alone: a node a morph is scaling covers a
   * different number of pixels every frame, and a copy made for the
   * untransformed size would be resampled again on the way down.
   */
  protected scaledFor(ctx: Canvas2DContext, source: ImageBitmap, width: number, height: number): ImageBitmap {
    const transform = ctx.getTransform?.();
    const w = width * (transform === undefined ? this.surface.dpr : Math.hypot(transform.a, transform.b));
    const h = height * (transform === undefined ? this.surface.dpr : Math.hypot(transform.c, transform.d));
    // In a kept subtree the scale has settled already, as for a painter (`paintPicture`), and it is drawn there once.
    const settled = this.tileSettled || this.rasterDepth > 0;
    const drawn = this.scaledImages.resolve(source, w, h, settled);
    if (this.tileMode && !settled && drawn === source && (source.width > 2 * w || source.height > 2 * h)) {
      // Drawn straight from a source over twice its size, its lines break into black specks. A tile is painted once
      // and kept, so the second draw that would have earned a copy never came: it is painted again once the zoom rests.
      this.tileSoft = true;
    }
    return drawn;
  }

  /**
   * Borders lie inside the box, as CSS draws them and as the WebGPU
   * backend's border band does: the stroke is centred on a path inset
   * by half its width, so its outer edge is the box edge.
   */
  private paintBorder(ctx: Canvas2DContext, rec: SnapBox, paint: PaintState): void {
    if (paint.borderWidth <= 0) {
      return;
    }
    // Whole device pixels when the box was snapped, as Chrome rounds a
    // border's width; as given otherwise.
    const borderWidth = rec === this.snapped ? snapBorderWidth(paint.borderWidth, this.snapScale) : paint.borderWidth;
    const inset = borderWidth / 2;
    const x = rec.x + inset;
    const y = rec.y + inset;
    const width = Math.max(0, rec.width - borderWidth);
    const height = Math.max(0, rec.height - borderWidth);
    ctx.strokeStyle = paint.borderColor !== undefined ? colorToCss(paint.borderColor) : '#000';
    ctx.lineWidth = borderWidth;
    const rounded = !borderRadiusIsZero(paint.borderRadius);
    // Square corners on a square box, as CSS and the WebGPU band draw
    // them. A round join cut the outer corner by half the width, which
    // left that pixel part covered, and Chrome's GPU canvas covers it
    // differently the first time a stroke is drawn than after: a cell's
    // outline painted into a scroll layer on the frame it changed kept a
    // corner 17 levels off what a whole frame drew.
    ctx.lineJoin = rounded ? 'round' : 'miter';
    if (paint.borderStyle === 'dashed') {
      const scale = rec === this.snapped ? this.snapScale : this.surface.dpr;
      if (rounded) {
        const outer = fitBorderRadius(paint.borderRadius, rec.width, rec.height);
        const dashes = borderDashes(rec.width, rec.height, outer, borderWidth, scale);
        if (dashes !== null) {
          this.paintDashedRoundedBorder(ctx, rec, outer, borderWidth, dashes);
          return;
        }
      } else {
        this.paintDashedSquareBorder(ctx, rec, borderWidth, scale, ctx.strokeStyle);
        return;
      }
    }
    if (rounded) {
      // The stroke's centre line: every corner pulled in by half the
      // width, after fitting to the box the border's outer edge is.
      const outer = fitBorderRadius(paint.borderRadius, rec.width, rec.height);
      traceRoundedRect(ctx, x, y, width, height, offsetBorderRadius(outer, -inset));
      ctx.stroke();
    } else {
      ctx.strokeRect(x, y, width, height);
    }
  }

  /**
   * A dashed border with a rounded corner, as Chrome draws it: one
   * closed path, `dashes.inset` in from the outer edge, dashed from where
   * the top edge leaves the top-left corner (`borderDashes`). When the
   * inset is not half the width (an odd number of device pixels), the
   * stroke is as wide as reaches the inner edge from the path and is cut
   * at the outer edge, as Chrome's is.
   */
  private paintDashedRoundedBorder(
    ctx: Canvas2DContext,
    rec: SnapBox,
    outer: UiBorderRadius,
    borderWidth: number,
    dashes: BorderDashes
  ): void {
    const inset = dashes.inset;
    const reach = borderWidth - inset;
    const cut = reach * 2 > borderWidth + 1e-6;
    ctx.save();
    if (cut) {
      traceRoundedRect(ctx, rec.x, rec.y, rec.width, rec.height, outer);
      ctx.clip();
    }
    ctx.lineWidth = reach * 2;
    ctx.lineJoin = 'round';
    ctx.setLineDash?.([dashes.dash, dashes.gap]);
    traceRoundedRect(
      ctx,
      rec.x + inset,
      rec.y + inset,
      Math.max(0, rec.width - 2 * inset),
      Math.max(0, rec.height - 2 * inset),
      offsetBorderRadius(outer, -inset)
    );
    ctx.stroke();
    ctx.setLineDash?.([]);
    ctx.restore();
  }

  /**
   * A dashed border on a box with square corners, as Chrome draws it:
   * each side on its own, its whole length, corners included, dashed as
   * one edge is (`edgeDashes`). The left and right sides leave out the
   * corner squares the top and bottom have drawn, so no corner is drawn
   * twice.
   */
  private paintDashedSquareBorder(
    ctx: Canvas2DContext,
    rec: SnapBox,
    borderWidth: number,
    scale: number,
    color: Canvas2DContext['strokeStyle']
  ): void {
    ctx.fillStyle = color;
    for (const piece of squareBorderDashes(rec.width, rec.height, borderWidth, scale)) {
      ctx.fillRect(rec.x + piece.x, rec.y + piece.y, piece.width, piece.height);
    }
  }

  /**
   * The shapes the node's modifiers put on it, in modifier order.
   *
   * The geometry and the colour come from `Decorations.ts` rather than
   * from here, because the WebGPU backend asks the same two questions
   * and a second copy of either is a way for the two to drift.
   */
  private paintDecorations(
    ctx: Canvas2DContext,
    node: UiNode,
    rec: LayoutRecord,
    paint: PaintState,
    shapes: readonly DecorationShape[],
    after: boolean
  ): void {
    const nodeRadius = paint.borderRadius;
    // On whole device pixels, as the box and its border are, so a ring
    // drawn round a crisp border is as crisp; see `PixelSnap.ts`.
    const m = ctx.getTransform?.();
    const scale = m !== undefined && snapsUnder(m.a, m.b, m.c, m.d, this.surface.dpr) ? m.a : 0;
    for (const shape of shapes) {
      if ((shape.after === 'children') !== after) {
        continue;
      }
      const color = decorationColor(node, shape);
      if (color === undefined) {
        continue;
      }
      const laid = decorationRect(shape, rec, nodeRadius);
      const box = scale > 0 ? snapBox(laid, scale, m!.e, m!.f, { ...laid }) : laid;
      if (box.width <= 0 || box.height <= 0) {
        continue;
      }
      if (shape.clip === 'node') {
        // Cut to the node's own box and corners, then drawn as any other.
        const own = decorationRect(NODE_BOX, rec, nodeRadius);
        const cut = scale > 0 ? snapBox(own, scale, m!.e, m!.f, { ...own }) : own;
        ctx.save();
        traceRoundedRect(ctx, cut.x, cut.y, cut.width, cut.height, cut.corners);
        ctx.clip();
        for (const piece of decorationPieces(shape, box)) {
          this.paintDecoration(ctx, shape, piece, color, scale);
        }
        ctx.restore();
        continue;
      }
      for (const piece of decorationPieces(shape, box)) {
        this.paintDecoration(ctx, shape, piece, color, scale);
      }
    }
  }

  /** One decoration, placed and coloured. */
  private paintDecoration(
    ctx: Canvas2DContext,
    shape: DecorationShape,
    box: DecorationRect,
    color: UiColor,
    scale: number
  ): void {
    if (shape.kind === 'fill') {
      ctx.fillStyle = colorToCss(color);
      if (box.radius > 0) {
        traceRoundedRect(ctx, box.x, box.y, box.width, box.height, box.corners);
        ctx.fill();
      } else {
        ctx.fillRect(box.x, box.y, box.width, box.height);
      }
      return;
    }
    if (shape.lineWidth <= 0) {
      return;
    }
    // The band lies inside the shape's box, as a border does: the
    // stroke is centred on a path inset by half its width, which is
    // whole device pixels when the box is.
    const lineWidth = scale > 0 ? snapBorderWidth(shape.lineWidth, scale) : shape.lineWidth;
    const inset = lineWidth / 2;
    ctx.strokeStyle = colorToCss(color);
    ctx.lineWidth = lineWidth;
    // Square corners on a square box, as a border's (see `paintBorder`).
    ctx.lineJoin = box.radius > 0 ? 'round' : 'miter';
    const x = box.x + inset;
    const y = box.y + inset;
    const width = Math.max(0, box.width - lineWidth);
    const height = Math.max(0, box.height - lineWidth);
    if (box.radius > 0) {
      traceRoundedRect(
        ctx,
        x,
        y,
        width,
        height,
        offsetBorderRadius(fitBorderRadius(box.corners, box.width, box.height), -inset)
      );
      ctx.stroke();
    } else {
      ctx.strokeRect(x, y, width, height);
    }
  }

  private paintContent(
    ctx: Canvas2DContext,
    node: UiNode,
    rec: LayoutRecord,
    paint: PaintState,
    context: RenderContext,
    band: TextBand | null
  ): void {
    if (paint.text !== undefined) {
      // Text lives in the content box: layout sized the paragraph inside
      // the padding, so paint must place it there too. A field also
      // scrolls its own text — the offset is zero for everything else —
      // and the node's clip is already open, so the line is cut at the
      // box rather than painted over what is beside it.
      this.contentBox.x = rec.x + rec.paddingLeft - rec.scrollX;
      this.contentBox.y = rec.y + rec.paddingTop - rec.scrollY;
      this.contentBox.width = Math.max(0, rec.width - rec.paddingLeft - rec.paddingRight);
      this.contentBox.height = Math.max(0, rec.height - rec.paddingTop - rec.paddingBottom);
      if (paint.editor !== undefined) {
        this.paintEditable(ctx, rec, paint, context, band);
        return;
      }
      if (paint.textSelection !== undefined || paint.textMatches !== undefined) {
        this.paintHighlightedText(ctx, paint, context, band);
        return;
      }
      // Inside a kept subtree the text is kept with it, once; a picture of a lift that stands in for the frame copies
      // it as the frame does (\`restTextCopied\`). Drawn directly there, a HighGuide tray's text in Mockz moved a
      // device pixel and was smoothed otherwise when the frame took it back as it landed.
      // Text with shadows is drawn each time: they reach past the box the cache keeps.
      if (
        this.rasterDepth === (this.restTextCopied ? 1 : 0) &&
        paint.textShadows.length === 0 &&
        this.textCache?.draw(ctx, node, this.contentBox, paint, context.text) === true
      ) {
        return;
      }
      drawText(ctx, this.contentBox, paint, context.text, band);
    }
  }

  /**
   * Static text with part of it highlighted: find matches, then the
   * selection over them, then the glyphs — so the active match, which
   * is both, reads as the strongest. The lines are laid out once and
   * shared, so a highlighted paragraph is measured no more often than a
   * plain one.
   */
  private paintHighlightedText(
    ctx: Canvas2DContext,
    paint: PaintState,
    context: RenderContext,
    band: TextBand | null
  ): void {
    const all = layoutTextLines(this.contentBox, paint, context.text);
    const geometry = paragraphGeometryFrom(all, paint.text!, this.contentBox, paint, context.text);
    const cut = ellipsisClip(all, this.contentBox, paint);
    const lines = linesInBand(all, band, paint);
    if (cut !== undefined) {
      ctx.save();
      clipToBox(ctx, cut);
    }
    // A run's own background is under the highlights, as a CSS inline
    // background is under a selection.
    fillTextRects(ctx, textRunBackgrounds(lines, paint));
    if (paint.textMatches !== undefined) {
      ctx.fillStyle = colorToCss(paint.matchColor);
      for (const range of paint.textMatches) {
        for (const box of selectionRectsIn(geometry, range.start, range.end)) {
          ctx.fillRect(box.x, box.y, box.width, box.height);
        }
      }
    }
    if (paint.textSelection !== undefined) {
      ctx.fillStyle = colorToCss(paint.selectionColor);
      for (const box of selectionRectsIn(geometry, paint.textSelection.start, paint.textSelection.end)) {
        ctx.fillRect(box.x, box.y, box.width, box.height);
      }
    }
    drawTextShadows(ctx, lines, paint, this.surface.dpr);
    drawTextLines(
      ctx,
      lines,
      buildFontString(paint),
      colorToCss(paint.textColor),
      paint.letterSpacing,
      paint.rtl,
      paint
    );
    fillTextRects(
      ctx,
      textRunDecorations(lines, paint, () => canvasDecorationDevice(ctx, paint, buildFontString(paint)))
    );
    if (cut !== undefined) {
      ctx.restore();
    }
  }

  /**
   * An editable: the selection behind the text, the text (or the
   * placeholder while it is empty), the underline of an IME composition,
   * and the caret — only while focused, and in the lit half of its
   * blink. The geometry is `EditableLayout`'s, the same the input
   * layer places the caret with.
   */
  private paintEditable(
    ctx: Canvas2DContext,
    rec: LayoutRecord,
    paint: PaintState,
    context: RenderContext,
    band: TextBand | null
  ): void {
    const model = paint.editor!;
    if (model.focused) {
      // The caret blinks with the clock. Its field's box, which the
      // field's own clip holds it in wherever its text has scrolled.
      this.noteVolatile(ctx, rec, true);
    }
    const layout = new EditableLayout(model, this.contentBox, paint, context.text);
    const lines = linesInBand(layout.lines, band, paint);
    // A run's own background goes under the selection, as a CSS inline
    // background goes under one. Nothing is drawn here unless the
    // field was given runs, which almost none are.
    fillTextRects(ctx, textRunBackgrounds(lines, paint));
    // A field's part of a selection across an editing group is drawn
    // whether or not it has focus; its own selection only while it does.
    const spanned = paint.textSelection;
    if (spanned !== undefined || (model.focused && !model.collapsed)) {
      ctx.fillStyle = colorToCss(paint.selectionColor);
      for (const box of layout.selectionBoxes(spanned, lines)) {
        ctx.fillRect(box.x, box.y, box.width, box.height);
      }
    }
    if (layout.placeholderLines.length > 0) {
      drawTextLines(
        ctx,
        layout.placeholderLines,
        buildFontString(paint),
        colorToCss(paint.placeholderColor),
        paint.letterSpacing,
        paint.rtl
      );
    } else {
      // `paint` last: that is what turns this into a run-by-run draw
      // for a field that was given runs, and changes nothing for one
      // that was not.
      drawTextShadows(ctx, lines, paint, this.surface.dpr);
      drawTextLines(
        ctx,
        lines,
        buildFontString(paint),
        colorToCss(paint.textColor),
        paint.letterSpacing,
        paint.rtl,
        paint
      );
      fillTextRects(
        ctx,
        textRunDecorations(lines, paint, () => canvasDecorationDevice(ctx, paint, buildFontString(paint)))
      );
    }
    if (model.composing) {
      ctx.fillStyle = colorToCss(paint.textColor);
      for (const box of layout.compositionBoxes()) {
        const line = layout.lines[lineIndexForOffset(layout.lines, model.composition!.start)];
        const underlineY = Math.round(line.baselineY + 1);
        ctx.fillRect(box.x, underlineY, box.width, 1);
      }
    }
    if (
      spanned === undefined &&
      model.focused &&
      model.collapsed &&
      caretVisibleAt(model, context.now ?? performance.now())
    ) {
      const caret = layout.caretRect();
      ctx.fillStyle = colorToCss(paint.caretColor);
      ctx.fillRect(Math.round(caret.x), caret.y, CARET_WIDTH, caret.height);
    }
  }

  // -------------------------------------------------------------------------
  // Scroll layers
  // -------------------------------------------------------------------------

  /**
   * Draws a scroll container's children through its layer, and returns
   * whether it did. False means the caller draws them directly, as it
   * always used to; that is the answer to every doubt below.
   *
   * Called where the direct path would translate by the scroll offset,
   * so the container's clip is open and its background and border are
   * already drawn. The layer is copied onto the frame under that clip,
   * which is how a rounded viewport stays rounded.
   */
  private renderScrolledThroughLayer(
    node: UiNode,
    rec: LayoutRecord,
    context: RenderContext,
    ctx: Canvas2DContext
  ): boolean {
    const layers = this.layers;
    if (layers === null || !layers.active) {
      return false;
    }
    if (this.layerDepth > 0) {
      // Drawn inside another layer's walk, as long as that layer stands:
      // a layer of its own would never be copied.
      layers.drop(node);
      return false;
    }
    const dpr = this.surface.dpr;
    const width = this.surface.physicalWidth;
    const height = this.surface.physicalHeight;
    const placement =
      rec.clips && node.type !== UiNodeType.EditableText && node.firstChild !== null
        ? afterFirstFrame!.placeLayer(ctx, rec, dpr, width, height)
        : null;
    let layer = layers.get(node);
    if (placement === null) {
      layers.drop(node);
      return false;
    }
    if (layer !== undefined && !layers.fits(layer, placement)) {
      layers.drop(node);
      layer = undefined;
    }
    if (layer !== undefined && this.liftChangedWithin(node, context)) {
      // A node in it lifted to the page this frame, or changed while lifted: the layer's walk would draw it here,
      // once, before refusing the layer below. Refused now, the frame draws the container directly and lifts it.
      layers.refuse(node);
      return false;
    }

    const volatileBefore = this.volatileDraws;
    const liftedBefore = this.liftedPass.length;
    const liftsBefore = this.liftsInLayers;
    if (layer === undefined) {
      if (this.holdsSurface(node)) {
        // Refused once built, and built again some frames of scrolling later, for as long as the surface is in it.
        return false;
      }
      if (!layers.wants(node)) {
        if (rec.contentHeight > rec.height + 0.5 || rec.contentWidth > rec.width + 0.5) {
          this.layerCandidates.set(node, { placement, rec });
        }
        return false;
      }
      const created = layers.create(
        node,
        placement,
        rec,
        this.bandFor(rec, placement),
        context.now ?? this.lastRenderAt
      );
      if (created === null) {
        return false;
      }
      layer = created;
      this.paintLayer(layer, null, node, rec, context);
    } else if (!layer.used) {
      if (layers.rests(layer, rec, context.now ?? this.lastRenderAt)) {
        // Held still: drawn directly; see \`SCROLL_LAYER_REST_MS\`.
        return false;
      }
      // Brought up to date once a frame. A frame drawn in part walks
      // once per group of its rectangles, and every walk that crosses the
      // container reaches it here; the frame's changes, which `damage`
      // reads, name the same items each time. Painting them again in each
      // walk cost a repaint per walk, and a layer painted between two
      // copies of it in one frame left the antialiased pixels at a data
      // table's rounded corner up to 3 levels off what a whole frame
      // draws (Chrome). A layer the frame copied already is right for it.
      const strips = layers.shift(layer, rec);
      if (strips === null) {
        layers.drop(node);
        return false;
      }
      if (strips.length > 0) {
        // A layer has served a scroll here: one built ahead was worth
        // it, and this container may be given one ahead again.
        this.aheadUnused.delete(node);
        this.layersAhead.delete(node);
      }
      // Changed items' old pixels go first, and whatever a band row not
      // painted yet held where a strip now is.
      const damage = layers.damage(layer, node, context.layout);
      const wrong = damage === 'all' ? [layers.narrow(layer)] : damage;
      const paint = [...strips, ...wrong];
      if (paint.length > 0) {
        const front = layer.frontContext;
        front.setTransform(1, 0, 0, 1, 0, layer.drift);
        for (const rect of paint) {
          front.clearRect(rect.x, rect.y, rect.width, rect.height);
        }
        this.paintLayer(layer, paint, node, rec, context);
      }
    }
    layers.remember(layer, node, context.layout);

    layer.used = true;
    layers.stats.composited++;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // The bands land above and below the viewport, outside the
    // container's clip, so only the viewport reaches the frame. Its rows
    // are \`drift\` further down the canvas than they are numbered.
    ctx.drawImage(
      layer.front as unknown as OffscreenCanvas,
      placement.x,
      placement.y - layer.top - layer.drift,
      layer.width,
      layer.height
    );
    ctx.restore();

    // Drawn correctly for this frame either way. What is decided here is
    // whether the pixels can stand for the next one: not if any of them
    // follow the clock, and not if the walk met a lifted node, which is
    // drawn on the frame outside the layer and would be lost on the
    // next frame that did not walk. Nor if it met a node the page would
    // play, which the next frame, drawn directly, lifts to the page.
    if (
      this.volatileDraws !== volatileBefore ||
      this.liftedPass.length !== liftedBefore ||
      this.liftsInLayers !== liftsBefore
    ) {
      layers.refuse(node);
    }
    return true;
  }

  /**
   * Draws the container's children into its layer: the whole of it
   * when `strip` is null, otherwise only the strip a scroll exposed.
   *
   * A strip is clipped, not culled. The walk visits exactly the nodes a
   * direct draw of the viewport would, and the clip keeps their pixels
   * inside the strip; culling to the strip instead would miss a shadow,
   * a focus ring or overflowing text reaching into it from a node whose
   * box does not, and leave a seam where a direct draw has none. What a
   * strip saves is raster, which is the cost it exists for; the walk
   * costs what a direct draw's walk would.
   *
   * Strips far apart are walked apart. A walk takes in everything
   * between the strips it is given, and the two that come together most
   * often are at opposite edges: a sticky header damaged at the top on
   * every frame of a scroll, and the strip a scroll down exposes at the
   * bottom. One walk over both drew every row on screen into a clip that
   * kept almost none of it — each row's text one more copy for the GPU,
   * which at 165Hz was more copies than it could take, so scrolling down
   * a spreadsheet stuttered and scrolling up, its strip beside the
   * header, did not. Strips whose walks would meet share one, so no
   * pixel is painted twice.
   */
  private paintLayer(
    layer: ScrollLayer,
    strips: readonly LayerRect[] | null,
    node: UiNode,
    rec: LayoutRecord,
    context: RenderContext
  ): void {
    if (strips === null) {
      this.walkLayer(layer, null, node, rec, context);
      return;
    }
    for (const group of damageGroups(strips, 2 * SPILL * layer.dpr)) {
      this.walkLayer(layer, group, node, rec, context);
    }
  }

  /** One walk of a layer's children, clipped to `strips` and culled to what reaches them. */
  private walkLayer(
    layer: ScrollLayer,
    strips: readonly LayerRect[] | null,
    node: UiNode,
    rec: LayoutRecord,
    context: RenderContext
  ): void {
    // A layer of its own: a nested layer is painted while this one is
    // still in the middle of its walk, so they cannot share a wrapper.
    const lctx = new PreciseContext(layer.frontContext);
    lctx.save();
    if (strips !== null) {
      // The strip a scroll exposed, the items something changed (see
      // \`ScrollLayerCache.damage\`), or both where they lie together.
      lctx.setTransform(1, 0, 0, 1, 0, layer.drift);
      lctx.beginPath();
      for (const strip of strips) {
        lctx.rect(strip.x, strip.y, strip.width, strip.height);
      }
      lctx.clip();
    }
    const dpr = layer.dpr;
    const originY = layer.offsetY + layer.top + layer.drift;
    lctx.setTransform(dpr, 0, 0, dpr, layer.offsetX, originY);
    lctx.translate(-layer.scrollX, -layer.scrollY);

    const savedCullX = this.cullX;
    const savedCullY = this.cullY;
    const savedCullWidth = this.cullWidth;
    const savedCullHeight = this.cullHeight;
    const savedBoundsWidth = this.boundsWidth;
    const savedBoundsHeight = this.boundsHeight;
    // The layer's canvas is what the walk draws within, as a kept
    // subtree's is (\`keptPainter\`): an opacity group's region is cut
    // to it. Cut to the frame's size instead, a faded row lower on the
    // canvas than the frame is tall, which a band and a drift put there,
    // was blended cut short or not at all.
    this.boundsWidth = layer.width;
    this.boundsHeight = layer.height;
    // The viewport in the children's coordinates, which is what the
    // direct path's `pushCull` produces for a container nothing above
    // clips. The layer covers the whole viewport even where the frame
    // does not show it, so a later scroll of an outer container finds
    // it already drawn.
    this.cullX = rec.x + layer.scrollX;
    this.cullY = rec.y + layer.scrollY;
    this.cullWidth = rec.width;
    this.cullHeight = rec.height;
    if (strips !== null && strips.length > 0) {
      // Only what reaches the strips, a spill's width past them, is
      // walked: a scroll's strip is a row or two, and walking every row on
      // screen to paint it cost what a direct draw's walk would. What
      // paints further past its box than a spill (see \`SPILL\`) is not
      // caught, here or by the damage that names the strips.
      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;
      for (const strip of strips) {
        left = Math.min(left, strip.x);
        top = Math.min(top, strip.y);
        right = Math.max(right, strip.x + strip.width);
        bottom = Math.max(bottom, strip.y + strip.height);
      }
      // Down to the layer's edges rather than the viewport's: a band's
      // rows lie past the viewport. The strips and the edges are rows, as
      // numbered, so the drift that places them on the canvas is left out.
      const rowsY = originY - layer.drift;
      const layerTop = this.cullY - (layer.top + layer.drift) / dpr;
      const layerBottom =
        this.cullY + this.cullHeight + (layer.height - layer.top - layer.viewHeight - layer.drift) / dpr;
      const x0 = Math.max(this.cullX, (left - layer.offsetX) / dpr + layer.scrollX - SPILL);
      const y0 = Math.max(layerTop, (top - rowsY) / dpr + layer.scrollY - SPILL);
      const x1 = Math.min(this.cullX + this.cullWidth, (right - layer.offsetX) / dpr + layer.scrollX + SPILL);
      const y1 = Math.min(layerBottom, (bottom - rowsY) / dpr + layer.scrollY + SPILL);
      this.cullX = x0;
      this.cullY = y0;
      this.cullWidth = Math.max(0, x1 - x0);
      this.cullHeight = Math.max(0, y1 - y0);
    }
    this.layerDepth++;
    try {
      this.renderChildren(node, context, lctx, true);
    } finally {
      this.layerDepth--;
      this.cullX = savedCullX;
      this.cullY = savedCullY;
      this.cullWidth = savedCullWidth;
      this.cullHeight = savedCullHeight;
      this.boundsWidth = savedBoundsWidth;
      this.boundsHeight = savedBoundsHeight;
      lctx.restore();
    }
  }

  private applyTransform(ctx: Canvas2DContext, rec: LayoutRecord, paint: PaintState): void {
    const turning = this.turning;
    if (turning !== null && turning.rec === rec) {
      applyStripTo(ctx, rec, paint.transform, turning.strip);
      return;
    }
    applyTransformTo(ctx, rec, paint.transform);
  }

  /** The node drawn a strip at a time now, and its strip (`renderTurned`); null while none is. */
  private turning: { readonly node: UiNode; readonly rec: LayoutRecord; readonly strip: TurnStrip } | null = null;

  /**
   * A node turned in depth with a perspective (`rotateY` and
   * `perspective` in its transform), drawn as its strips: the whole
   * node once per strip, each cut to its columns and placed where the
   * turn draws them. A canvas's transforms are affine and a perspective
   * is not; within a strip it nearly is.
   */
  private renderTurned(
    node: UiNode,
    rec: LayoutRecord,
    transform: UiTransform,
    context: RenderContext,
    ctx: Canvas2DContext,
    cull: boolean,
    lifted: boolean
  ): void {
    const originX = rec.x + pivotX(transform, rec.width);
    const m = ctx.getTransform?.();
    const pixelsPerUnit = Math.hypot(m?.a ?? this.surface.dpr, m?.b ?? 0) * Math.abs(transform.scaleX);
    const outer = this.turning;
    try {
      for (const strip of turnStrips(transform, rec.extentMinX - originX, rec.extentMaxX - originX, pixelsPerUnit)) {
        this.turning = { node, rec, strip };
        this.renderNode(node, context, ctx, cull, lifted);
      }
    } finally {
      this.turning = outer;
    }
  }

  /**
   * Sets \`ctx\` up to draw a \`surfaceLive\` root alone as the content's
   * walk would reach it: each ancestor below the content shifts it if
   * sticky, transforms it, and scrolls it. Their clips and opacity are
   * not passed down. Whether nothing did, so culling by the tile still
   * holds.
   */
  private placeLive(ctx: Canvas2DContext, root: UiNode, content: UiNode, layout: RenderContext['layout']): boolean {
    const chain: UiNode[] = [];
    for (let at = root.parent; at !== null && at !== content; at = at.parent) {
      chain.push(at);
    }
    let plain = true;
    for (let i = chain.length - 1; i >= 0; i--) {
      const node = chain[i]!;
      const rec = layout.recordFor(node);
      if (rec === undefined) {
        continue;
      }
      if (rec.stickyOffsetX !== 0 || rec.stickyOffsetY !== 0) {
        ctx.translate(rec.stickyOffsetX, rec.stickyOffsetY);
        plain = false;
      }
      const raw = node.properties.get('transform');
      const transform = raw === undefined ? undefined : parseTransform(raw);
      if (transform !== undefined) {
        applyTransformTo(ctx, rec, transform);
        plain = false;
      }
      if (rec.scrollable && (rec.scrollX !== 0 || rec.scrollY !== 0)) {
        ctx.translate(-snapScroll(rec.scrollX, this.surface.dpr), -snapScroll(rec.scrollY, this.surface.dpr));
        plain = false;
      }
    }
    return plain;
  }

  // -------------------------------------------------------------------------
  // Bounds culling
  // -------------------------------------------------------------------------

  /**
   * Whether where a node's subtree may paint meets the visible region,
   * after its sticky shift and its own transform, which its extent does
   * not include: a node a transform moves on screen from off it is
   * drawn. One that rotates is always drawn. One turned in depth is not:
   * drawn on every tile of a surface, a spinning mark's stretched picture
   * had each of them painted again (\`noteSoft\`), a whole screen every
   * \`PICTURE_SETTLE_MS\`.
   */
  private extentVisible(node: UiNode, rec: LayoutRecord): boolean {
    let left = rec.extentMinX;
    let top = rec.extentMinY;
    let right = rec.extentMaxX;
    let bottom = rec.extentMaxY;
    // Not a node drawn at rest (\`restingNode\`): it is drawn without its transform, which may be where its motion
    // starts. Culled there, a pushed screen's landing drawn a tile at a time lost every tile its first pose missed.
    const raw = node === this.restingNode ? undefined : node.properties.get('transform');
    const transform = raw === undefined ? undefined : parseTransform(raw);
    if (transform !== undefined) {
      if (transform.rotation !== 0) {
        return true;
      }
      // Drawn at translate + origin + scale·(p − origin), as \`applyTransform\` places it.
      const originX = rec.x + pivotX(transform, rec.width);
      const originY = rec.y + pivotY(transform, rec.height);
      if (turnsInDepth(transform)) {
        // Turned about the pivot first, as it is drawn: its near side reaches past where it lies flat.
        const turned = { left, top, right, bottom };
        turnBox(transform, originX, originY, turned);
        ({ left, top, right, bottom } = turned);
      }
      const x0 = transform.translateX + originX + transform.scaleX * (left - originX);
      const x1 = transform.translateX + originX + transform.scaleX * (right - originX);
      const y0 = transform.translateY + originY + transform.scaleY * (top - originY);
      const y1 = transform.translateY + originY + transform.scaleY * (bottom - originY);
      left = Math.min(x0, x1);
      right = Math.max(x0, x1);
      top = Math.min(y0, y1);
      bottom = Math.max(y0, y1);
    }
    return this.intersectsCull(left + rec.stickyOffsetX, top + rec.stickyOffsetY, right - left, bottom - top);
  }

  private intersectsCull(x: number, y: number, width: number, height: number): boolean {
    if (this.cullWidth <= 0 || this.cullHeight <= 0) {
      return false;
    }
    return (
      x < this.cullX + this.cullWidth &&
      this.cullX < x + width &&
      y < this.cullY + this.cullHeight &&
      this.cullY < y + height
    );
  }

  /**
   * Intersects the visible region with a scroll viewport and shifts
   * by its scroll offset, so child boxes (absolute, pre-scroll) can
   * be tested against the region their screen pixels occupy.
   */
  /**
   * Overlay scrollbars: a thin rounded thumb along the end edge of each
   * overflowing axis, sized by viewport/content and placed by the
   * scroll offset. Shown while scrolling and for a moment after, fading
   * out over the last part of that time.
   */
  private paintScrollbars(ctx: Canvas2DContext, rec: LayoutRecord, now: number): void {
    const remaining = rec.scrollbarVisibleUntil - now;
    if (remaining <= 0) {
      return;
    }
    // It fades with the clock, and nothing is dirtied as it does: each
    // thumb is noted where it is drawn, so the next frame draws it again
    // there and nothing else of the container.
    const alpha = Math.min(1, remaining / SCROLLBAR_FADE_MS) * 0.55;
    ctx.fillStyle = `rgba(128,128,128,${alpha.toFixed(3)})`;
    const { vertical, horizontal } = scrollbarThumbs(rec);
    for (const bar of [vertical, horizontal]) {
      if (bar === null) {
        continue;
      }
      const { x, y, width, height } = bar.thumb;
      this.noteVolatile(ctx, bar.thumb, true);
      traceRoundedRect(ctx, x, y, width, height, SCROLLBAR_THICKNESS / 2);
      ctx.fill();
    }
  }

  private pushCull(rec: LayoutRecord): void {
    const right = Math.min(this.cullX + this.cullWidth, rec.x + rec.width);
    const bottom = Math.min(this.cullY + this.cullHeight, rec.y + rec.height);
    const left = Math.max(this.cullX, rec.x);
    const top = Math.max(this.cullY, rec.y);
    const width = Math.max(0, right - left);
    const height = Math.max(0, bottom - top);
    this.cullStack.push(this.cullX, this.cullY, this.cullWidth, this.cullHeight);
    this.cullX = left + rec.scrollX;
    this.cullY = top + rec.scrollY;
    this.cullWidth = width;
    this.cullHeight = height;
  }

  /**
   * Takes the visible region back through a node's sticky shift and a
   * transform that only moves and scales, into the coordinates its
   * children are laid out in. False, with nothing pushed, for one that
   * turns or flips.
   */
  private pushMappedCull(rec: LayoutRecord, paint: PaintState, sticky: boolean): boolean {
    let shiftX = sticky ? rec.stickyOffsetX : 0;
    let shiftY = sticky ? rec.stickyOffsetY : 0;
    let scaleX = 1;
    let scaleY = 1;
    let originX = 0;
    let originY = 0;
    if (paint.hasTransform) {
      const transform = paint.transform;
      if (transform.rotation !== 0 || turnsInDepth(transform) || !(transform.scaleX > 0) || !(transform.scaleY > 0)) {
        return false;
      }
      shiftX += transform.translateX;
      shiftY += transform.translateY;
      scaleX = transform.scaleX;
      scaleY = transform.scaleY;
      originX = rec.x + pivotX(transform, rec.width);
      originY = rec.y + pivotY(transform, rec.height);
    }
    // Drawn at shift + origin + scale·(p − origin); so p = origin + (q − shift − origin) / scale.
    this.cullStack.push(this.cullX, this.cullY, this.cullWidth, this.cullHeight);
    this.cullX = originX + (this.cullX - shiftX - originX) / scaleX;
    this.cullY = originY + (this.cullY - shiftY - originY) / scaleY;
    this.cullWidth /= scaleX;
    this.cullHeight /= scaleY;
    return true;
  }

  private popCull(): void {
    this.cullHeight = this.cullStack.pop() ?? 0;
    this.cullWidth = this.cullStack.pop() ?? 0;
    this.cullY = this.cullStack.pop() ?? 0;
    this.cullX = this.cullStack.pop() ?? 0;
  }
}

/**
 * A `CanvasGradient` for the node's box, or undefined when the gradient
 * covers nothing (a zero radius, or a box with no area).
 *
 * `gradientPaint` places the gradient in the box's own coordinates and
 * the box's origin is added here, so the arithmetic that decides where
 * a gradient line runs is the one the WebGPU builder uses too.
 */
function canvasGradient(
  ctx: Canvas2DContext,
  gradient: ResolvedGradient,
  rec: LayoutRecord
): Canvas2DGradient | undefined {
  const placed = gradientPaint(gradient, rec.width, rec.height);
  if (placed.kind === 'radial' && !(placed.radius > 0)) {
    return undefined;
  }
  const style =
    placed.kind === 'linear'
      ? ctx.createLinearGradient(rec.x + placed.x0, rec.y + placed.y0, rec.x + placed.x1, rec.y + placed.y1)
      : ctx.createRadialGradient(
          rec.x + placed.x0,
          rec.y + placed.y0,
          0,
          rec.x + placed.x0,
          rec.y + placed.y0,
          placed.radius
        );
  for (const stop of placed.stops) {
    style.addColorStop(stop.offset, colorToCss(stop.color));
  }
  return style;
}

/**
 * Sets up the shadow a fill is about to cast: the shadow's colour, a
 * blur and a throw already in device pixels, and an opaque fill, since
 * a shadow is as opaque as what casts it.
 */
function castShadow(ctx: Canvas2DContext, shadow: PaintBoxShadow, blur: number, throwX: number, throwY: number): void {
  ctx.fillStyle = '#000';
  ctx.shadowColor = colorToCss(shadow.color);
  ctx.shadowBlur = blur;
  ctx.shadowOffsetX = throwX;
  ctx.shadowOffsetY = throwY;
}

/**
 * A rectangle traced the other way round from `appendRoundedRect`, so
 * that under the nonzero rule a rectangle traced inside it is a hole.
 */
function traceFrame(ctx: Canvas2DContext, x: number, y: number, width: number, height: number): void {
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + height);
  ctx.lineTo(x + width, y + height);
  ctx.lineTo(x + width, y);
  ctx.closePath();
}

/**
 * The frame's context with `nodes` counted as repainted: drawn again
 * by the damage, and by a scroll layer or a kept subtree that holds
 * them, as a node whose paint changed is. The context itself when
 * there are none, or no changes to add them to (a frame drawn whole).
 */
function withRepainted(context: RenderContext, nodes: readonly UiNode[] | undefined): RenderContext {
  const changes = context.changes;
  if (nodes === undefined || nodes.length === 0 || changes === undefined) {
    return context;
  }
  const repainted = new Map<UiNode, DirtyFlags>();
  for (const node of nodes) {
    repainted.set(node, DirtyFlags.Paint);
  }
  const frame = changes.frame.merged(new UiFrame(changes.frame.id, changes.frame.time, repainted));
  return { ...context, changes: { ...changes, frame } };
}

/**
 * Emits a rounded-rectangle path (clamped radius) onto a context.
 *
 * Uses arcTo instead of roundRect so the renderer does not depend
 * on the newer roundRect API. The radius is clamped to half the
 * smaller box dimension; radius <= 0 falls back to a plain rect.
 */
export function traceRoundedRect(
  ctx: Canvas2DContext,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number | UiBorderRadius
): void {
  ctx.beginPath();
  appendRoundedRect(ctx, x, y, width, height, radius);
}

/** The same rectangle, added to the current path rather than starting one. */
function appendRoundedRect(
  ctx: Canvas2DContext,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number | UiBorderRadius
): void {
  if (typeof radius !== 'number') {
    if (!borderRadiusIsUniform(radius)) {
      appendCorneredRect(ctx, x, y, width, height, fitBorderRadius(radius, width, height));
      return;
    }
    radius = radius.topLeft;
  }
  const r = Math.min(radius, width / 2, height / 2);
  if (r <= 0) {
    ctx.rect(x, y, width, height);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

/**
 * A rectangle whose corners differ, each already fitted to the box.
 * `arcTo` with a radius of zero runs straight to the corner, so a
 * square corner needs no case of its own.
 */
function appendCorneredRect(
  ctx: Canvas2DContext,
  x: number,
  y: number,
  width: number,
  height: number,
  r: UiBorderRadius
): void {
  ctx.moveTo(x + r.topLeft, y);
  ctx.arcTo(x + width, y, x + width, y + height, r.topRight);
  ctx.arcTo(x + width, y + height, x, y + height, r.bottomRight);
  ctx.arcTo(x, y + height, x, y, r.bottomLeft);
  ctx.arcTo(x, y, x + width, y, r.topLeft);
  ctx.closePath();
}

/** What maps a surface's content to device pixels: a scale and a move, no turn. */
interface SurfaceMatrix {
  readonly a: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
  /**
   * Where the content node lies in layout, which its transform turns
   * about: the page's camera places the content's own units, which
   * start there, so layers and tiles are sent less it.
   */
  readonly originX: number;
  readonly originY: number;
}

/** A surface's content as the walk found it. */
interface SurfaceContent {
  /** The box that is the surface: once it leaves the layout, so does the surface (\`leaveGoneSurfaces\`). */
  owner: UiNode;
  node: UiNode | null;
  camera: SurfaceMatrix | null;
  /** The surface's box, in device pixels. */
  box: { x: number; y: number; width: number; height: number };
  /** Device pixels per layout pixel at the surface's box: the camera's scale at a zoom of 1. */
  unit: number;
  /** The camera's scale as last drawn, and since when, on \`performance.now\`'s clock; see \`keptScale\`. */
  scale: number;
  scaleSince: number;
}

/** The tiles a surface's content is painted in, at one scale. */
interface SurfaceTileSet {
  /** Device pixels per content unit the tiles are painted at. */
  level: number;
  tiles: Map<string, SurfaceTile>;
  /**
   * The tiles painted at the levels before, oldest first, left on the
   * page, stretched, until those at this level cover the view (see
   * \`relevel\`); empty when none wait.
   */
  outgoing: OutgoingTiles[];
  /** The camera's scale at the last frame, and when it came to be that, on the frame's clock; see `resharpen`. */
  scale?: number;
  scaleSince?: number;
}

/** Tiles of an old level still on the page. */
interface OutgoingTiles {
  readonly level: number;
  readonly tiles: Map<string, SurfaceTile>;
}

/** A surface's floor: its content's whole extent in tiles at one coarse level (see `renderFloor`). */
interface SurfaceFloor {
  readonly level: number;
  readonly tiles: Map<string, SurfaceTile>;
  /** The tiles of the levels before, oldest first, kept on the page under this one until it is all painted. */
  readonly outgoing: Map<string, SurfaceTile>[];
}

/** How many floor levels before the newest are kept on the page while it comes in. */
const FLOOR_OUTGOING = 2;

/** How long a frame paints floor tiles for, past the first. */
const FLOOR_PAINT_MS = 4;

/** How long a surface's content rests after a change before its floor is painted again. */
const FLOOR_QUIET_MS = 300;

/** Past this many old tiles kept, the oldest level's go first. */
const OUTGOING_LIMIT = 512;

/** Whether a tile of the set, in view, where \`rect\` lies is still to be painted (\`handOffHidden\`). */
function tilesDue(set: SurfaceTileSet, rect: ContentRect, origin: TileOrigin): boolean {
  const span = TILE / set.level;
  for (const tile of set.tiles.values()) {
    if (!tile.stale && tile.dirty === null) {
      continue;
    }
    const left = tile.ix * span + origin.originX;
    const top = tile.iy * span + origin.originY;
    if (left < rect.right && rect.left < left + span && top < rect.bottom && rect.top < top + span) {
      return true;
    }
  }
  return false;
}

function sameRect(a: ContentRect, b: ContentRect): boolean {
  return near(a.left, b.left) && near(a.top, b.top) && near(a.right, b.right) && near(a.bottom, b.bottom);
}

/** A tile's every pixel, as a part of it. */
const WHOLE_TILE: TileRect = { left: 0, top: 0, right: TILE, bottom: TILE };

/**
 * How far past what it is given an old level's tile still counts as
 * showing, as a share of it each way: the page moves its camera on its
 * own frame, ahead of the view this thread last heard of.
 */
const SHOWN_LEAD = 1 / 8;

/**
 * The part of an old level's tile that shows, in its device pixels: the
 * box around what of it lies in \`reach\` (content units) and under no
 * painted tile of a newer level, the set's own or an old one after it.
 * Null when none of it shows. A tile's ids are handed out as it is first
 * painted, so a newer level's are the higher, and the page draws those
 * first.
 */
function shownOf(set: SurfaceTileSet, index: number, tile: SurfaceTile, reach: ContentRect): TileRect | null {
  const level = set.outgoing[index]!.level;
  const span = TILE / level;
  const leadX = (reach.right - reach.left) * SHOWN_LEAD;
  const leadY = (reach.bottom - reach.top) * SHOWN_LEAD;
  const area = {
    left: Math.max(tile.ix * span, reach.left - leadX),
    top: Math.max(tile.iy * span, reach.top - leadY),
    right: Math.min((tile.ix + 1) * span, reach.right + leadX),
    bottom: Math.min((tile.iy + 1) * span, reach.bottom + leadY)
  };
  if (!(area.right > area.left && area.bottom > area.top)) {
    return null;
  }
  const covers: ContentRect[] = [];
  for (let k = index + 1; k <= set.outgoing.length; k++) {
    const newer = k === set.outgoing.length ? set : set.outgoing[k]!;
    const across = TILE / newer.level;
    for (const over of newer.tiles.values()) {
      const left = over.ix * across;
      const top = over.iy * across;
      if (
        over.layerId !== null &&
        left < area.right &&
        left + across > area.left &&
        top < area.bottom &&
        top + across > area.top
      ) {
        covers.push({ left, top, right: left + across, bottom: top + across });
      }
    }
  }
  // A hundredth of one of its pixels: narrower than that shows nothing.
  const box = uncovered(area, covers, 0.01 / level);
  if (box === null) {
    return null;
  }
  return {
    left: Math.max(0, (box.left - tile.ix * span) * level),
    top: Math.max(0, (box.top - tile.iy * span) * level),
    right: Math.min(TILE, (box.right - tile.ix * span) * level),
    bottom: Math.min(TILE, (box.bottom - tile.iy * span) * level)
  };
}

/** Whether a tile of an old level still shows somewhere on a tile of the set's level. */
function oldTileUnder(set: SurfaceTileSet, tile: SurfaceTile): boolean {
  const span = TILE / set.level;
  const left = tile.ix * span;
  const top = tile.iy * span;
  for (const old of set.outgoing) {
    const oldSpan = TILE / old.level;
    const x0 = Math.floor(left / oldSpan);
    const y0 = Math.floor(top / oldSpan);
    const x1 = Math.ceil((left + span) / oldSpan) - 1;
    const y1 = Math.ceil((top + span) / oldSpan) - 1;
    for (let iy = y0; iy <= y1; iy++) {
      for (let ix = x0; ix <= x1; ix++) {
        if (old.tiles.get(`${ix},${iy}`)?.layerId != null) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * How long the tiles go on drawing a layer kept again after it was drawn
 * directly (\`SentLayer.tilesHoldUntil\`): long enough for the page to put
 * its bands up, a few of its frames.
 */
const SHOWN_HANDOFF_MS = 250;

/**
 * How many tiles a frame paints while the camera moves or tiles of an old level still show, and for how long
 * at most. Counted rather than timed alone: a tile costs little to draw on the worker and most of its cost
 * where its pixels are made, which the frame that sends them waits for, in WebKit as long as 8 ms a tile.
 */
const PAINT_WHILE_MOVING = 8;
/** How many tiles past a scroll surface's view a frame paints while its camera holds still; see \`paintAhead\`. */
const PAINT_AHEAD = 4;
/** How far past its view a scroll surface's tiles are painted and kept, in views, along each way it scrolls. */
const SCROLL_AHEAD_VIEWS = 1;
/** As many, while the camera holds still and old tiles still show. */
const PAINT_WHILE_REPLACING = 24;
/** How many tiles a frame paints again for the soft pictures in them, once a zoom rests: each may shrink several from their whole size. */
const SHARPENED_A_FRAME = 4;
const PAINT_WHILE_MOVING_MS = 8;

/** What a tile set paints this frame: a tile, and the live subtrees it is painted from (null for the content). */
interface TileToPaint {
  readonly tile: SurfaceTile;
  readonly roots: readonly UiNode[] | null;
}

/**
 * Where a node's subtree paints in a surface's content units: undefined
 * where it is not in that content or paints nothing that shows, null
 * where this cannot say.
 */
/** Moves a context as a node's transform places its subtree: translate + origin + scale·(p − origin), turned. */
function applyTransformTo(ctx: Canvas2DContext, rec: LayoutRecord, transform: UiTransform): void {
  const originX = rec.x + pivotX(transform, rec.width);
  const originY = rec.y + pivotY(transform, rec.height);
  // Outside the pivot dance, so it moves the node rather than moving
  // where it turns. See `UiTransform` for the difference.
  if (transform.translateX !== 0 || transform.translateY !== 0) {
    ctx.translate(transform.translateX, transform.translateY);
  }
  ctx.translate(originX, originY);
  if (transform.rotation !== 0) {
    ctx.rotate(transform.rotation);
  }
  // A depth turn seen straight on is a squeeze across, innermost; one with a perspective is drawn a strip at a
  // time (`renderTurned`), each strip's map from `applyStripTo`.
  const across = transform.scaleX * flatTurn(transform);
  if (across !== 1 || transform.scaleY !== 1) {
    ctx.scale(across, transform.scaleY);
  }
  ctx.translate(-originX, -originY);
}

/**
 * Moves a context as `applyTransformTo` does, with a depth turn's strip
 * for the turn: what lies across the strip is drawn where the turn puts
 * it, and the context cut to the strip, so the strips together draw the
 * turned node.
 */
function applyStripTo(ctx: Canvas2DContext, rec: LayoutRecord, transform: UiTransform, strip: TurnStrip): void {
  const originX = rec.x + pivotX(transform, rec.width);
  const originY = rec.y + pivotY(transform, rec.height);
  if (transform.translateX !== 0 || transform.translateY !== 0) {
    ctx.translate(transform.translateX, transform.translateY);
  }
  ctx.translate(originX, originY);
  if (transform.rotation !== 0) {
    ctx.rotate(transform.rotation);
  }
  if (transform.scaleX !== 1 || transform.scaleY !== 1) {
    ctx.scale(transform.scaleX, transform.scaleY);
  }
  // In the turned space, about the pivot: the strip's columns.
  ctx.beginPath();
  ctx.rect(strip.x0, -TURN_REACH, strip.x1 - strip.x0, 2 * TURN_REACH);
  ctx.clip();
  ctx.translate(strip.tx, 0);
  ctx.scale(strip.sx, strip.k);
  ctx.translate(-originX, -originY);
}

/** How far up and down a turned node's strip is cut: further than anything is drawn. */
const TURN_REACH = 1e6;

/** Device pixels per content unit a surface's tiles are sharp at: half an octave a step, never below the camera's own scale. */
function sharpLevel(camera: SurfaceMatrix): number {
  return Math.pow(2, Math.ceil(Math.log2(camera.a) * 2) / 2);
}

/** Something a \`surfaceLive\` subtree paints, where, in the units a surface's tiles are laid on. */
interface LiveInk extends ContentRect {
  readonly root: UiNode;
  /** For a border alone, how far in from the edge it paints; null when it paints across. */
  readonly ring: number | null;
}

/** How far in from its extent a box that paints only its border paints, in content units, as \`ringRects\` cuts it. */
function ringWidth(node: UiNode, rect: ContentRect, borderWidth: number, layout: RenderContext['layout']): number {
  const own = layout.recordFor(node);
  const scale = own === undefined ? 1 : (rect.right - rect.left) / (own.extentMaxX - own.extentMinX + 2 * SPILL);
  return (borderWidth + 2 * SPILL) * scale;
}

/** Past this many pairs of a change and an ink rect, a change is painted again whole rather than cut to the ink. */
const INK_CUT_LIMIT = 20_000;

/**
 * The parts of the changes (layout units) where live subtrees paint, now
 * (\`ink\`) or when last painted (\`shown\`), both in tile units; a border
 * alone counts as its four strips.
 */
function inkedChanges(
  changes: readonly ContentRect[],
  ink: readonly LiveInk[],
  shown: readonly LiveInk[],
  origin: TileOrigin
): readonly ContentRect[] {
  if (changes.length * (ink.length + shown.length) > INK_CUT_LIMIT) {
    return changes;
  }
  const cut: ContentRect[] = [];
  const ox = origin.originX;
  const oy = origin.originY;
  for (const change of changes) {
    const left = change.left - ox;
    const top = change.top - oy;
    const right = change.right - ox;
    const bottom = change.bottom - oy;
    for (const list of [ink, shown]) {
      for (const each of list) {
        if (each.right <= left || each.left >= right || each.bottom <= top || each.top >= bottom) {
          continue;
        }
        for (const strip of inkStrips(each)) {
          const l = Math.max(left, strip.left);
          const t = Math.max(top, strip.top);
          const r = Math.min(right, strip.right);
          const b = Math.min(bottom, strip.bottom);
          if (r > l && b > t) {
            cut.push({ left: l + ox, top: t + oy, right: r + ox, bottom: b + oy });
          }
        }
      }
    }
  }
  return cut;
}

/** Where an ink rect paints: all of it, or the four strips of a border alone. */
function inkStrips(ink: LiveInk): readonly ContentRect[] {
  const t = ink.ring;
  if (t === null || ink.right - ink.left <= 4 * t || ink.bottom - ink.top <= 4 * t) {
    return [ink];
  }
  const { left, top, right, bottom } = ink;
  return [
    { left, top, right, bottom: top + t },
    { left, top: bottom - t, right, bottom },
    { left, top: top + t, right: left + t, bottom: bottom - t },
    { left: right - t, top: top + t, right, bottom: bottom - t }
  ];
}

/**
 * Pushes the outermost `surfaceLive` subtrees under a node, in tree
 * order; the node itself too unless `below`. Notes each node it goes
 * through in `scanned`, a live subtree's insides apart.
 */
function collectLiveRoots(
  node: UiNode,
  roots: UiNode[],
  scanned: WeakSet<UiNode>,
  below = false,
  marker: RootMarker = 'surfaceLive'
): void {
  const stack: UiNode[] = [];
  if (below) {
    for (let child = node.lastChild; child !== null; child = child.previousSibling) {
      stack.push(child);
    }
  } else {
    stack.push(node);
  }
  while (stack.length > 0) {
    const at = stack.pop()!;
    scanned.add(at);
    if (marks(at, marker)) {
      roots.push(at);
      continue;
    }
    for (let child = at.lastChild; child !== null; child = child.previousSibling) {
      stack.push(child);
    }
  }
}

/** Whether a node is in the tree under another. */
function attachedUnder(node: UiNode, ancestor: UiNode): boolean {
  for (let at = node.parent; at !== null; at = at.parent) {
    if (at === ancestor) {
      return true;
    }
  }
  return false;
}

/** Whether `a` comes before `b` in tree order; neither holds the other. */
function precedes(a: UiNode, b: UiNode): boolean {
  const childOnPath = new Map<UiNode, UiNode>();
  for (let child = a, at = a.parent; at !== null; child = at, at = at.parent) {
    childOnPath.set(at, child);
  }
  for (let child = b, at = b.parent; at !== null; child = at, at = at.parent) {
    const fromA = childOnPath.get(at);
    if (fromA !== undefined) {
      for (let next = fromA.nextSibling; next !== null; next = next.nextSibling) {
        if (next === child) {
          return true;
        }
      }
      return false;
    }
  }
  return false;
}

/**
 * The outermost `surfaceLive` subtrees under a surface's content after
 * a frame, from those before it: the ones taken out of the tree let go,
 * and those under what the frame put in found and placed in tree order.
 * A node put in is neither a move nor dirty; its parent is marked
 * `Children`, and among that parent's children it is one no walk has
 * been through (`scanned`). The same array when nothing came or went.
 *
 * A node marked or unmarked where it stands is neither put in nor taken
 * out: its property was written, so it is dirty, and that is all the
 * frame says of it. Looked for only among what came and went, the
 * paragraph of a manuscript that is made live when it takes the keyboard
 * was never found: the tiles leave a live node out, no list or live tile
 * held it, and it was drawn nowhere.
 */
function updatedLiveRoots(
  roots: readonly UiNode[],
  content: UiNode,
  moved: ReadonlyMap<UiNode, MovedFrom>,
  frame: UiFrame,
  scanned: WeakSet<UiNode>,
  marker: RootMarker = 'surfaceLive'
): readonly UiNode[] {
  let removed = false;
  const added: UiNode[] = [];
  for (const [node, from] of moved) {
    // A node taken out names its parent; one moved elsewhere also does, and is in the tree again.
    if (from.parent !== undefined) {
      removed = true;
    }
    if ((from.added === true || from.parent !== undefined) && attachedUnder(node, content)) {
      added.push(node);
    }
  }
  /** Dirty and marked, and not a root before: marked on this frame, unless it is inside another. */
  const marked: UiNode[] = [];
  let known: Set<UiNode> | null = null;
  for (const [node, flags] of frame.entries()) {
    if (node !== content && marks(node, marker)) {
      known ??= new Set(roots);
      if (!known.has(node)) {
        marked.push(node);
      }
    }
    if ((flags & DirtyFlags.Children) === 0 || (node !== content && !attachedUnder(node, content))) {
      continue;
    }
    // Marked for a child taken out as well as one put in.
    removed = true;
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      if (!scanned.has(child)) {
        added.push(child);
      }
    }
  }
  /** Roots whose mark was taken off: what is marked inside each is outermost now. */
  let unmarked: UiNode[] | null = null;
  for (const root of roots) {
    if (!marks(root, marker)) {
      (unmarked ??= []).push(root);
    }
  }
  if (!removed && added.length === 0 && marked.length === 0 && unmarked === null) {
    return roots;
  }
  // A node put in is both a move and a child of a parent marked for it: walked once.
  const putIn = new Set(added);
  const found: UiNode[] = [];
  for (const node of putIn) {
    let walkedFromAbove = false;
    for (let at = node.parent; at !== null && at !== content; at = at.parent) {
      // Walked from an added ancestor, or inside a live subtree already: nothing new outermost here.
      if (putIn.has(at) || marks(at, marker)) {
        walkedFromAbove = true;
        break;
      }
    }
    if (!walkedFromAbove) {
      collectLiveRoots(node, found, scanned, false, marker);
    }
  }
  let remarked = false;
  for (const node of marked) {
    if (attachedUnder(node, content) && liveRootOf(node, content, undefined, marker) === node) {
      // Outermost: the roots inside it are its own to draw from here.
      found.push(node);
      remarked = true;
    }
  }
  for (const root of unmarked ?? []) {
    remarked = true;
    if (attachedUnder(root, content) && liveRootOf(root, content, undefined, marker) === null) {
      collectLiveRoots(root, found, scanned, false, marker);
    }
  }
  if (!removed && !remarked && found.length === 0) {
    return roots;
  }
  const fresh = new Set(found);
  const next = roots.filter(
    root =>
      !fresh.has(root) &&
      (!removed || attachedUnder(root, content)) &&
      (!remarked || liveRootOf(root, content, undefined, marker) === root)
  );
  for (const root of fresh) {
    let low = 0;
    let high = next.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (precedes(next[mid]!, root)) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }
    next.splice(low, 0, root);
  }
  return sameNodes(roots, next) ? roots : next;
}

const NO_NODES: readonly UiNode[] = [];

/** The nodes in one of two lists and not the other. */
function differing(a: readonly UiNode[], b: readonly UiNode[]): readonly UiNode[] {
  if (a === b) {
    return NO_NODES;
  }
  const inA = new Set(a);
  const inB = new Set(b);
  return [...a.filter(node => !inB.has(node)), ...b.filter(node => !inA.has(node))];
}

function sameNodes(a: readonly UiNode[], b: readonly UiNode[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

/** The live subtrees that paint on an area, in drawing order. */
function liveRootsIn(ink: readonly LiveInk[], area: ContentRect): UiNode[] {
  const roots: UiNode[] = [];
  for (const each of ink) {
    if (each.right <= area.left || each.left >= area.right || each.bottom <= area.top || each.top >= area.bottom) {
      continue;
    }
    if (
      each.ring !== null &&
      area.left >= each.left + each.ring &&
      area.right <= each.right - each.ring &&
      area.top >= each.top + each.ring &&
      area.bottom <= each.bottom - each.ring
    ) {
      continue;
    }
    if (roots.at(-1) !== each.root && !roots.includes(each.root)) {
      roots.push(each.root);
    }
  }
  return roots;
}

/**
 * The live subtrees of a surface's content a frame changed something in,
 * by its changes and moves; 'all' when it cannot say.
 */
function touchedLive(
  content: UiNode,
  context: RenderContext,
  /** Every such subtree of the content. */
  roots: readonly UiNode[],
  marker: RootMarker = 'surfaceLive',
  /** The changes that count; all but semantics by default. */
  mask: number = ~DirtyFlags.Semantics
): ReadonlySet<UiNode> | 'all' {
  const changes = context.changes;
  const moved = changes?.moved?.scopes?.get(content) ?? changes?.moved;
  if (changes === undefined || moved === undefined || !moved.complete) {
    return 'all';
  }
  const touched = new Set<UiNode>();
  let above = false;
  for (const [node, from] of moved.nodes) {
    const root = liveRootOf(node, content, from.parent, marker);
    if (root !== null) {
      touched.add(root);
    } else if (node !== content && node.firstChild !== null) {
      above = true;
    }
  }
  // A subtree the layout moved whole is one move, its top's: the roots under it moved with it.
  if (above) {
    for (const root of roots) {
      if (!touched.has(root) && movedAbove(root, content, moved.nodes)) {
        touched.add(root);
      }
    }
  }
  for (const [node, flags] of changes.frame.entries()) {
    if ((flags & mask) === 0) {
      continue;
    }
    const root = liveRootOf(node, content, undefined, marker);
    if (root !== null) {
      touched.add(root);
    } else if (
      (flags & DirtyFlags.Transform) !== 0 &&
      node !== content &&
      under(node, content) &&
      holdsRoot(node, marker)
    ) {
      // A transform above live subtrees moves what they paint, and the moves do not say so. Only above one: a
      // board's names, each scaled on every step of the ease after a zoom, sent every mock's boxes again on each.
      return 'all';
    }
  }
  // The frame says what changed in every surface's content, and on a node on its way out of the tree as well. Kept for
  // a subtree that is not one of these, what it paints was recorded for nothing, and let go of by no one: an editor
  // with two surfaces beside its board held every screen it had ever taken off the board.
  if (touched.size > 0) {
    const known = new Set(roots);
    for (const root of touched) {
      if (!known.has(root)) {
        touched.delete(root);
      }
    }
  }
  return touched;
}

/** Whether a box a node is in, short of the content, is one of those moved. */
function movedAbove(node: UiNode, content: UiNode, moved: ReadonlyMap<UiNode, unknown>): boolean {
  for (let at = node.parent; at !== null && at !== content; at = at.parent) {
    if (moved.has(at)) {
      return true;
    }
  }
  return false;
}

/** Whether a node lies under another. */
function under(node: UiNode, ancestor: UiNode): boolean {
  for (let at = node.parent; at !== null; at = at.parent) {
    if (at === ancestor) {
      return true;
    }
  }
  return false;
}

/** The most nodes \`holdsRoot\` looks at before it takes a subtree to hold a root. */
const ROOT_SEARCH_LIMIT = 256;

/**
 * Whether a root of that kind lies under a node: its subtree looked
 * through, up to \`ROOT_SEARCH_LIMIT\` nodes, past which it is taken to
 * hold one, as every transform once was. What a frame transforms most
 * often is small (a name scaled through an ease), and a walk up from
 * every root, kept until a node moved, was a board's mocks walked again
 * on every frame that mounted one.
 */
function holdsRoot(node: UiNode, marker: RootMarker): boolean {
  const stack: UiNode[] = [];
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    stack.push(child);
  }
  let seen = 0;
  while (stack.length > 0) {
    if (++seen > ROOT_SEARCH_LIMIT) {
      return true;
    }
    const at = stack.pop()!;
    if (marks(at, marker)) {
      return true;
    }
    for (let child = at.firstChild; child !== null; child = child.nextSibling) {
      stack.push(child);
    }
  }
  return false;
}

/** The property that marks the roots of a kind of subtree under a surface's content: live, or hovered on the page. */
type RootMarker = 'surfaceLive' | 'surfaceHover';

/** Whether a node is a root of that kind: `surfaceLive` set true, or a `surfaceHover` style set. */
function marks(node: UiNode, marker: RootMarker): boolean {
  const value = node.properties.get(marker);
  return value !== undefined && value !== false;
}

/** The outermost `marker` node (`surfaceLive` unless said) at or above a node, below the content; null when none. */
function liveRootOf(
  node: UiNode,
  content: UiNode,
  parent?: UiNode | null,
  marker: RootMarker = 'surfaceLive'
): UiNode | null {
  let root: UiNode | null = marks(node, marker) ? node : null;
  for (let at = parent ?? node.parent; at !== null && at !== content; at = at.parent) {
    if (marks(at, marker)) {
      root = at;
    }
  }
  return root;
}

/**
 * The opacity a layer's node is drawn at from the boxes above it, under
 * the surface's content: the page applies it, since a layer's pixels hold
 * only what its own subtree paints. Faded by a box above it rather than by
 * its own opacity, its pixels stay as they are while it fades, and a fade
 * is a number sent to the page, not a picture drawn again on every step.
 */
function opacityAbove(node: UiNode, content: UiNode | null): number {
  let opacity = 1;
  for (let at = node.parent; at !== null && at !== content; at = at.parent) {
    const own = at.properties.get('opacity') as number | undefined;
    if (own !== undefined) {
      opacity *= Math.max(0, Math.min(1, own));
    }
  }
  return opacity;
}

/**
 * The boxes above a layer's node that clip it (\`clips\` in layout: an
 * \`overflow: 'hidden'\`, a scroll container), under the surface's
 * content, as one rectangle in the surface's units, the units the layer
 * is placed in; null when none does. Carried out through the transforms
 * and scrolls above as \`contentRect\` carries a node's box: a clip under
 * a turn becomes the box that holds it.
 */
function clipAbove(
  node: UiNode,
  content: UiNode,
  layout: RenderContext['layout'],
  origin: { readonly originX: number; readonly originY: number }
): LayerClip | null {
  let rect: { left: number; top: number; right: number; bottom: number } | null = null;
  for (let at = node.parent; at !== null && at !== content; at = at.parent) {
    const above = layout.recordFor(at);
    if (above === undefined) {
      continue;
    }
    if (rect !== null && above.scrollable) {
      rect.left -= above.scrollX;
      rect.right -= above.scrollX;
      rect.top -= above.scrollY;
      rect.bottom -= above.scrollY;
    }
    if (above.clips) {
      // Inside its border, as CSS clips to the padding box (`overflowClip`).
      const paint = paintStateOf(at);
      const clip = overflowClip(above, paint.borderRadius, clipBorder(at, paint));
      const right = clip.x + clip.width;
      const bottom = clip.y + clip.height;
      rect =
        rect === null
          ? { left: clip.x, top: clip.y, right, bottom }
          : {
              left: Math.max(rect.left, clip.x),
              top: Math.max(rect.top, clip.y),
              right: Math.min(rect.right, right),
              bottom: Math.min(rect.bottom, bottom)
            };
    }
    if (rect !== null) {
      placeThrough(at.properties.get('transform'), above, rect);
    }
  }
  if (rect === null) {
    return null;
  }
  return {
    x: rect.left - origin.originX,
    y: rect.top - origin.originY,
    width: Math.max(0, rect.right - rect.left),
    height: Math.max(0, rect.bottom - rect.top)
  };
}

/** Whether a node fills its box: a background, an image, a shadow, text, drawing of its own. */
function fills(node: UiNode, paint: PaintState): boolean {
  return (
    paint.backgroundColor !== undefined ||
    paint.backgroundGradient !== undefined ||
    paint.image !== undefined ||
    paint.boxShadows.length > 0 ||
    paint.text !== undefined ||
    paint.editor !== undefined ||
    node.type === UiNodeType.Paint ||
    node.decorations !== null
  );
}

/** The box around rectangles; null of none. */
function boundsOf(rects: readonly LayerRect[]): LayerRect | null {
  if (rects.length === 0) {
    return null;
  }
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const rect of rects) {
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Whether \`node\` or a node it is inside is set not \`visible\`. */
function hiddenFromView(node: UiNode): boolean {
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    if (resolveBoolean(at, 'visible') === false) {
      return true;
    }
  }
  return false;
}

/** Where a subtree paints, by its edges, in the space of its extent (\`LayoutRecord.extentMinX\`). */
interface InkExtent {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Where a lifted node's subtree paints, in the space of its extent: its
 * extent, less the box of each node in it that paints nothing of its own
 * and does not clip, which the walk passes through to what it holds. Null
 * where nothing in it paints.
 *
 * **Why.** A wrapper the size of the screen around a tray, as \`Presence\`
 * makes one, made the tray's picture the screen's size: four times the
 * pixels the tray paints, drawn by the worker, sent, and drawn again by
 * the page on each frame of the slide. WebKit draws the page's canvas in
 * another process, and the page waited on it to take each tile it was
 * sent: up to 28 ms a frame.
 */
function inkExtent(node: UiNode, layout: { recordFor(node: UiNode): LayoutRecord | undefined }): InkExtent | null {
  const rec = layout.recordFor(node);
  if (rec === undefined) {
    return null;
  }
  const paint = paintStateOf(node);
  if (
    rec.clips ||
    paintsInk(node, paint) ||
    paint.backdropBlur > 0 ||
    paint.subtreeBlur > 0 ||
    paint.video !== undefined
  ) {
    return { minX: rec.extentMinX, minY: rec.extentMinY, maxX: rec.extentMaxX, maxY: rec.extentMaxY };
  }
  let ink: InkExtent | null = null;
  const visit = (parent: UiNode): void => {
    for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
      if (child.type === UiNodeType.Fragment) {
        visit(child);
        continue;
      }
      const inner = inkExtent(child, layout);
      const childRec = layout.recordFor(child);
      if (inner === null || childRec === undefined) {
        continue;
      }
      const { minX, minY, maxX, maxY } = carryExtent(childRec, child, inner.minX, inner.minY, inner.maxX, inner.maxY);
      ink =
        ink === null
          ? { minX, minY, maxX, maxY }
          : {
              minX: Math.min(ink.minX, minX),
              minY: Math.min(ink.minY, minY),
              maxX: Math.max(ink.maxX, maxX),
              maxY: Math.max(ink.maxY, maxY)
            };
    }
  };
  visit(node);
  return ink;
}

/** Whether a node paints anything of its own: what \`fills\` says, or a border. */
function paintsInk(node: UiNode, paint: PaintState): boolean {
  return fills(node, paint) || (paint.borderWidth > 0 && paint.borderColor !== undefined);
}

/** Whether two rects in content units share any area. */
function overlaps(a: ContentRect, b: ContentRect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * Whether a node lies inside a surface's content (below its \`surfaceContent\`
 * node, not that node itself). A layer is placed by the transforms between
 * its node and the content alone (\`contentRect\`): one changed anywhere
 * else, the content's own (its camera) or a spinner's over the board, moves
 * none, and followed every layer of a board on each frame it turned.
 */
/** The surface content a node is in, the nearest; null outside any, or out of the tree. */
function surfaceContentOf(node: UiNode): UiNode | null {
  for (let up = node.parent; up !== null; up = up.parent) {
    if (up.properties.get('surfaceContent') === true) {
      return up;
    }
  }
  return null;
}

function insideSurfaceContent(node: UiNode): boolean {
  for (let up = node.parent; up !== null; up = up.parent) {
    if (up.properties.get('surfaceContent') === true) {
      return true;
    }
  }
  return false;
}

/** Whether a node is in, or is, one lifted since its tiles were last brought up to date: they hold nothing of it. */
function stillLifted(node: UiNode, lifts: ReadonlySet<UiNode> | null): boolean {
  if (lifts === null || lifts.size === 0) {
    return false;
  }
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    if (lifts.has(at)) {
      return true;
    }
  }
  return false;
}

/** Whether a node lies under one that moved, with no entry of its own (`LayoutMoves`): where it was is not known. */
function movedWith(node: UiNode, content: UiNode, moved: ReadonlyMap<UiNode, MovedFrom> | undefined): boolean {
  if (moved === undefined) {
    return false;
  }
  for (let at = node.parent; at !== null && at !== content; at = at.parent) {
    if (moved.has(at)) {
      return true;
    }
  }
  return false;
}

function contentRect(
  node: UiNode,
  content: UiNode,
  layout: RenderContext['layout'],
  from?: MovedFrom,
  /** With `from`: what else moved, for a node's ancestors to be taken where they were too. */
  moved?: ReadonlyMap<UiNode, MovedFrom>,
  /**
   * In a `surfaceLive` subtree: cut by what clips inside it alone, as it is painted (`placeLive`). Cut by the clips
   * above it too, a label that hangs below a frame was painted, and never cleared once it moved.
   */
  live = false,
  /** A part of the node, in the units its record is in, taken for its extent: where that part paints. */
  part?: ContentRect
): ContentRect | null | undefined {
  const rec = layout.recordFor(node);
  if (rec === undefined && from === undefined) {
    if (node.type !== UiNodeType.Fragment) {
      return undefined;
    }
    for (let up = node.parent; up !== null && up !== content; up = up.parent) {
      if (layout.recordFor(up) !== undefined) {
        return contentRect(up, content, layout, undefined, undefined, live);
      }
    }
    return undefined;
  }
  const own = from ?? rec!;
  const rect =
    part !== undefined
      ? { ...part }
      : {
          left: own.extentMinX - SPILL,
          top: own.extentMinY - SPILL,
          right: own.extentMaxX + SPILL,
          bottom: own.extentMaxY + SPILL
        };
  placeThrough(from === undefined ? node.properties.get('transform') : from.transform, own, rect);
  const start = from?.parent ?? node.parent;
  /** The outermost live node above this one: past it, nothing cuts. Null when the node is the subtree's own root. */
  let liveRoot: UiNode | null = null;
  if (live) {
    for (let at = start; at !== null && at !== content; at = at.parent) {
      if (at.properties.get('surfaceLive') === true) {
        liveRoot = at;
      }
    }
  }
  let cuts = !live || liveRoot !== null;
  for (let ancestor = start; ancestor !== null; ancestor = ancestor.parent) {
    if (ancestor === content) {
      return rect;
    }
    const cutHere = cuts;
    if (ancestor === liveRoot) {
      cuts = false;
    }
    const above = layout.recordFor(ancestor);
    if (above === undefined) {
      continue;
    }
    if (above.scrollable) {
      rect.left -= above.scrollX;
      rect.right -= above.scrollX;
      rect.top -= above.scrollY;
      rect.bottom -= above.scrollY;
    }
    // Where it was is cut and placed by its ancestors as they were: a frame's outline that moved with the frame, cut to
    // where the frame is now, was left painted everywhere outside that.
    const was = from === undefined ? undefined : moved?.get(ancestor);
    const at = was === undefined || was.added === true ? above : was;
    if (cutHere && above.clips && (from === undefined || at === was || !movedWith(ancestor, content, moved))) {
      rect.left = Math.max(rect.left, at.x - 1);
      rect.top = Math.max(rect.top, at.y - 1);
      rect.right = Math.min(rect.right, at.x + at.width + 1);
      rect.bottom = Math.min(rect.bottom, at.y + at.height + 1);
      if (rect.right <= rect.left || rect.bottom <= rect.top) {
        return undefined;
      }
    }
    placeThrough(at === was ? was!.transform : ancestor.properties.get('transform'), at, rect);
  }
  return undefined;
}

/** What the page was last sent of a layer. */
/** A layer whose node left, kept on the page a while (\`settleLeftLayers\`). */
interface LeftLayer {
  /** The node it was the layer of, which it never waits for. */
  readonly node: UiNode;
  readonly surface: string;
  /** Its surface's content node, whose tiles cut it out (\`leftCovers\`). */
  readonly content: UiNode;
  /** Where it lay, in its surface's content units. */
  readonly at: ContentRect;
  readonly since: number;
  /** Kept past the frame it left on, and cut out of its tiles, which are painted again once it goes. */
  cut: boolean;
  /** Left before its frame's tiles were painted, which cut it out then. */
  readonly beforeTiles: boolean;
}

interface SentLayer {
  readonly id: number;
  readonly surface: string;
  version: number;
  x: number;
  y: number;
  width: number;
  height: number;
  hidden: boolean;
  /** The opacity of the boxes above it, as last sent; see \`SurfaceLayerUpdate.opacity\`. */
  opacity: number;
  /** Where its node was, in its surface's content units, when it was last placed; null when it could not be said. */
  at: ContentRect | null;
  /** What of it shows, as last sent (\`SurfaceLayerUpdate.cut\`); undefined for all of it. */
  cut: { readonly width: number; readonly height: number } | undefined;
  /** The boxes above it that clip it, as last sent (\`SurfaceLayerUpdate.clip\`); null for none. */
  clip: LayerClip | null;
  /** How the page shifts it as it scrolls, as last sent (\`SurfaceLayerUpdate.stick\`); null for none. */
  stick: SurfaceStick | null;
  /**
   * The sticky shift \`at\` holds, in content units, and the content units
   * to a layout pixel it was measured at, while the page shifts it
   * (\`stick\`); null otherwise. The page shifts such a layer itself, so a
   * change in that shift alone is no move (\`followUnwalkedLayers\`).
   */
  stuck: { x: number; y: number; kx: number; ky: number } | null;
  /** Where it is painted among its surface's layers, as last sent (\`SurfaceLayerUpdate.order\`); -1 before it is first ranked. */
  order: number;
  /**
   * Kept again after it was drawn directly: until when, on
   * \`performance.now\`'s clock, the tiles still draw it, over the layer
   * on its way to the page (\`releaseTileHolds\`); 0 when they do not.
   */
  tilesHoldUntil?: number;
}

/** A layer's clip, in its surface's units; see \`SurfaceLayerUpdate.clip\`. */
interface LayerClip {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * How the page shifts a layer as it scrolls its surface (\`SurfaceLayerUpdate.stick\`): the terms of a sticky box whose
 * scroll container is the one the content is in, in the content's units (\`kx\`, \`ky\` of them to a layout pixel).
 */
function stickOf(node: UiNode, content: UiNode, layout: LayoutReader, kx: number, ky: number): SurfaceStick | null {
  if (node.properties.get('position') !== 'sticky' || content.parent === null) {
    return null;
  }
  const terms = layout.stickyTerms?.(node) ?? null;
  if (terms === null || terms.scroller !== content.parent || (terms.x === null && terms.y === null)) {
    return null;
  }
  const scaled = (term: StickyTerm | null, k: number): StickyTerm | null =>
    term === null ? null : { at: term.at * k, min: term.min * k, max: term.max * k };
  return { x: scaled(terms.x, kx), y: scaled(terms.y, ky) };
}

function sameStick(a: SurfaceStick | null, b: SurfaceStick | null): boolean {
  const same = (s: StickyTerm | null, t: StickyTerm | null): boolean =>
    s === null || t === null ? s === t : near(s.at, t.at) && near(s.min, t.min) && near(s.max, t.max);
  return a === null || b === null ? a === b : same(a.x, b.x) && same(a.y, b.y);
}

function sameClip(a: LayerClip | null, b: LayerClip | null): boolean {
  return a === null || b === null
    ? a === b
    : near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height);
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-3;
}

/**
 * Pixels past which a layer goes to the page in bands: about 2.5 ms of
 * upload each in WebKit, which takes about a millisecond for every
 * hundred thousand pixels and holds the page's thread while it does.
 */
const BAND_PIXELS = 256 * 1024;

/** Kept pixels as bands of rows to transfer, each under `BAND_PIXELS`. Empty where there is no OffscreenCanvas. */
function copyKeptBands(kept: KeptRaster): { y: number; bitmap: ImageBitmap }[] {
  if (typeof OffscreenCanvas === 'undefined' || kept.canvasWidth <= 0 || kept.canvasHeight <= 0) {
    return [];
  }
  const rows = Math.max(16, Math.floor(BAND_PIXELS / kept.canvasWidth));
  const bands: { y: number; bitmap: ImageBitmap }[] = [];
  const canvas = new OffscreenCanvas(kept.canvasWidth, Math.min(rows, kept.canvasHeight));
  const context = canvas.getContext('2d', OFFSCREEN_RASTER);
  if (context === null) {
    return [];
  }
  for (let y = 0; y < kept.canvasHeight; y += rows) {
    const height = Math.min(rows, kept.canvasHeight - y);
    if (canvas.height !== height) {
      canvas.height = height;
    }
    context.clearRect(0, 0, kept.canvasWidth, height);
    context.drawImage(
      kept.host as unknown as OffscreenCanvas,
      0,
      y,
      kept.canvasWidth,
      height,
      0,
      0,
      kept.canvasWidth,
      height
    );
    bands.push({ y, bitmap: canvas.transferToImageBitmap() });
  }
  return bands;
}

/** Parts of kept pixels as bitmaps to transfer, each with where it goes. Null where there is no OffscreenCanvas. */
function copyKeptParts(
  kept: KeptRaster,
  parts: readonly KeptPart[]
): { x: number; y: number; bitmap: ImageBitmap }[] | null {
  if (typeof OffscreenCanvas === 'undefined') {
    return null;
  }
  const copies: { x: number; y: number; bitmap: ImageBitmap }[] = [];
  for (const part of parts) {
    const canvas = new OffscreenCanvas(part.width, part.height);
    const context = canvas.getContext('2d', OFFSCREEN_RASTER);
    if (context === null) {
      for (const copy of copies) {
        copy.bitmap.close();
      }
      return null;
    }
    context.drawImage(
      kept.host as unknown as OffscreenCanvas,
      part.x,
      part.y,
      part.width,
      part.height,
      0,
      0,
      part.width,
      part.height
    );
    copies.push({ x: part.x, y: part.y, bitmap: canvas.transferToImageBitmap() });
  }
  return copies;
}

/**
 * Where a node under a kept subtree paints, in the layout pixels it is
 * kept in (see \`KeptPlacer\`): \`contentRect\` up to the kept node, then
 * through the kept node's own scroll and clip, which its children are
 * drawn under.
 */
function keptRect(
  node: UiNode,
  kept: UiNode,
  layout: RenderContext['layout'],
  from?: MovedFrom
): KeptBox | null | undefined {
  const rect = contentRect(node, kept, layout, from);
  if (rect === null || rect === undefined) {
    return rect;
  }
  const own = layout.recordFor(kept);
  if (own === undefined) {
    return null;
  }
  if (own.scrollable) {
    rect.left -= own.scrollX;
    rect.right -= own.scrollX;
    rect.top -= own.scrollY;
    rect.bottom -= own.scrollY;
  }
  if (own.clips) {
    rect.left = Math.max(rect.left, own.x - 1);
    rect.top = Math.max(rect.top, own.y - 1);
    rect.right = Math.min(rect.right, own.x + own.width + 1);
    rect.bottom = Math.min(rect.bottom, own.y + own.height + 1);
    if (rect.right <= rect.left || rect.bottom <= rect.top) {
      return undefined;
    }
  }
  return rect;
}

/** A copy of kept pixels as a bitmap to transfer; the cache keeps its own. Null where there is no OffscreenCanvas. */
function copyKept(kept: KeptRaster): ImageBitmap | null {
  if (typeof OffscreenCanvas === 'undefined' || kept.canvasWidth <= 0 || kept.canvasHeight <= 0) {
    return null;
  }
  const canvas = new OffscreenCanvas(kept.canvasWidth, kept.canvasHeight);
  const context = canvas.getContext('2d', OFFSCREEN_RASTER);
  if (context === null) {
    return null;
  }
  context.drawImage(kept.host as unknown as OffscreenCanvas, 0, 0);
  return canvas.transferToImageBitmap();
}

/**
 * Whether a node is or lies in a \`surfaceLive\` subtree of a surface's
 * content (through `parent` for one taken out), which no tile holds.
 */
function inLive(node: UiNode, content: UiNode, parent?: UiNode | null): boolean {
  if (node.properties.get('surfaceLive') === true) {
    return true;
  }
  for (let at = parent ?? node.parent; at !== null && at !== content; at = at.parent) {
    if (at.properties.get('surfaceLive') === true) {
      return true;
    }
  }
  return false;
}

/**
 * The border width of a box that paints its border alone, with nothing
 * in it, under it or around it; null for anything else.
 */
function borderOnly(node: UiNode): number | null {
  if (
    node.firstChild !== null ||
    node.decorations !== null ||
    node.type === UiNodeType.Paint ||
    node.type === UiNodeType.Text ||
    node.type === UiNodeType.EditableText
  ) {
    return null;
  }
  const paint = paintStateOf(node);
  if (
    paint.backgroundColor !== undefined ||
    paint.backgroundGradient !== undefined ||
    paint.image !== undefined ||
    paint.video !== undefined ||
    paint.boxShadows.length > 0 ||
    paint.backdropBlur > 0 ||
    paint.text !== undefined ||
    paint.editor !== undefined
  ) {
    return null;
  }
  return paint.borderWidth > 0 ? paint.borderWidth : null;
}

/** What a plain fill paints inside its edges, as a key, and how far in from its box its edge reaches, in its units. */
interface PlainFill {
  readonly inside: string;
  readonly edge: number;
}

/**
 * A box with nothing in it that fills itself with one colour, its border
 * and its corners aside, and draws nothing past its box: what it paints
 * inside and how deep its edge is; null for anything else.
 */
function plainFill(node: UiNode): PlainFill | null {
  if (
    node.firstChild !== null ||
    node.decorations !== null ||
    node.type === UiNodeType.Paint ||
    node.type === UiNodeType.Text ||
    node.type === UiNodeType.EditableText
  ) {
    return null;
  }
  const paint = paintStateOf(node);
  if (
    paint.backgroundColor === undefined ||
    paint.backgroundGradient !== undefined ||
    paint.image !== undefined ||
    paint.video !== undefined ||
    paint.boxShadows.length > 0 ||
    paint.backdropBlur > 0 ||
    paint.subtreeBlur > 0 ||
    paint.hasTransform ||
    paint.text !== undefined ||
    paint.editor !== undefined
  ) {
    return null;
  }
  const radius = paint.borderRadius;
  const edge = Math.max(paint.borderWidth, radius.topLeft, radius.topRight, radius.bottomRight, radius.bottomLeft);
  return {
    inside: `${colorToCss(paint.backgroundColor)} ${paint.opacity} ${paint.grayscale} ${paint.visible}`,
    edge
  };
}

/**
 * The tiles' changes for a plain fill that moved or resized from \`was\`
 * to \`is\` (content units, their spill included): each box's edge, as
 * deep as \`fill\` says in the node's own units, and the strips between
 * the two boxes; inside both, it is the same colour as before.
 */
function pushFillMove(
  rects: ContentRect[],
  was: ContentRect,
  is: ContentRect,
  fill: { readonly was: number; readonly is: number },
  from: { extentMinX: number; extentMaxX: number },
  own: { extentMinX: number; extentMaxX: number } | undefined
): void {
  if (
    own === undefined ||
    was.right <= is.left ||
    is.right <= was.left ||
    was.bottom <= is.top ||
    is.bottom <= was.top
  ) {
    rects.push(was, is);
    return;
  }
  rects.push(
    ...ringRects(was, fill.was, (was.right - was.left) / (from.extentMaxX - from.extentMinX + 2 * SPILL), SPILL)
  );
  rects.push(...ringRects(is, fill.is, (is.right - is.left) / (own.extentMaxX - own.extentMinX + 2 * SPILL), SPILL));
  const left = Math.min(was.left, is.left);
  const right = Math.max(was.right, is.right);
  const top = Math.min(was.top, is.top);
  const bottom = Math.max(was.bottom, is.bottom);
  if (was.top !== is.top) rects.push({ left, right, top, bottom: Math.max(was.top, is.top) });
  if (was.bottom !== is.bottom) rects.push({ left, right, top: Math.min(was.bottom, is.bottom), bottom });
  if (was.left !== is.left) rects.push({ left, right: Math.max(was.left, is.left), top, bottom });
  if (was.right !== is.right) rects.push({ left: Math.min(was.right, is.right), right, top, bottom });
}

/** Whether two maps hold the same keys in the same order: one walk of each, not one of `a` per key of `b`. */
function sameKeys<K>(a: ReadonlyMap<K, unknown>, b: ReadonlyMap<K, unknown>): boolean {
  const theirs = b.keys();
  for (const key of a.keys()) {
    if (theirs.next().value !== key) return false;
  }
  return theirs.next().done === true;
}

/**
 * Whether this frame changed nothing a surface's layers are drawn from:
 * nothing under its content, moved or dirtied, and nothing above it that
 * passes something down. The content's own transform (the camera) and
 * position are not its layers' business.
 */
function nothingChangedIn(content: UiNode, context: RenderContext): boolean {
  const changes = context.changes;
  if (changes === undefined) {
    return false;
  }
  const moved = changes.moved;
  if (moved !== undefined) {
    if (moved.complete !== true) {
      return false;
    }
    for (const node of moved.nodes.keys()) {
      if (node !== content && isUnder(content, node)) {
        return false;
      }
    }
  }
  for (const [node, flags] of changes.frame.entries()) {
    if ((flags & ~DirtyFlags.Semantics) === 0) {
      continue;
    }
    if (node === content) {
      if ((flags & (DirtyFlags.Content | DirtyFlags.Properties | DirtyFlags.Environment)) !== 0) {
        return false;
      }
      continue;
    }
    // Under the content, or above it passing down an opacity or a colour.
    if (
      isUnder(content, node) ||
      ((flags & ~(DirtyFlags.Semantics | DirtyFlags.Layout | DirtyFlags.Transform | DirtyFlags.Children)) !== 0 &&
        isUnder(node, content))
    ) {
      return false;
    }
  }
  return true;
}

function isUnder(ancestor: UiNode, node: UiNode): boolean {
  for (let at = node.parent; at !== null; at = at.parent) {
    if (at === ancestor) {
      return true;
    }
  }
  return false;
}

/**
 * The canvas a context draws into, read through the wrappers the renderer puts on one, for what has to copy what is
 * already drawn there (a backdrop blur). Null for a context that only records, as a display list does, or that has no
 * canvas to say.
 */
function canvasDrawnInto(ctx: Canvas2DContext): CanvasHost | null {
  const raw = ctx instanceof PreciseContext ? ctx.drawingInto : ctx;
  const canvas = (raw as { canvas?: unknown }).canvas as CanvasHost | undefined;
  return canvas !== undefined && canvas !== null && typeof canvas.width === 'number' && canvas.width > 0
    ? canvas
    : null;
}

/**
 * What of a scroll surface's content is painted past its view
 * (\`paintAhead\`): a view further along each way its container scrolls,
 * kept inside the content. Null for a surface that is not a scroll
 * container's (a board), whose tiles are painted over the view alone.
 */
function scrollAhead(content: UiNode, view: ContentRect, context: RenderContext): ContentRect | null {
  const owner = content.parent;
  const rec = owner === null ? undefined : context.layout.recordFor?.(owner);
  if (rec === undefined || !rec.scrollable) {
    return null;
  }
  const width = view.right - view.left;
  const height = view.bottom - view.top;
  const alongX = rec.contentWidth > rec.width ? width * SCROLL_AHEAD_VIEWS : 0;
  const alongY = rec.contentHeight > rec.height ? height * SCROLL_AHEAD_VIEWS : 0;
  return {
    left: Math.max(0, view.left - alongX),
    top: Math.max(0, view.top - alongY),
    right: Math.min(Math.max(view.right, rec.contentWidth), view.right + alongX),
    bottom: Math.min(Math.max(view.bottom, rec.contentHeight), view.bottom + alongY)
  };
}

/** The background of the nearest box above a node that has one; undefined when none does. */
function backgroundUnder(node: UiNode): PaintState['backgroundColor'] {
  for (let up = node.parent; up !== null; up = up.parent) {
    const color = paintStateOf(up).backgroundColor;
    if (color !== undefined) {
      return color;
    }
  }
  return undefined;
}

/** What was last sent of a node lifted to the page; see \`Canvas2DRenderer.liftToPage\`. */
interface PageLiftSent {
  readonly node: UiNode;
  /** The update as sent, less its picture. */
  key: string;
  /** Its subtree changed since its picture was drawn. */
  stale: boolean;
  /** The device scale its picture was drawn at. */
  scaleX: number;
  scaleY: number;
  /** Its fill, when it is sent as one rather than as a picture. */
  color: string | undefined;
  /** Whether it was sent as a display list (\`SurfaceLiftUpdate.list\`). */
  list: boolean;
  /** Whether it was under a turned ancestor, its picture drawn in layout pixels. */
  turned: boolean;
  /** Where the clips around it stood against it when its landing picture was drawn; none sent, undefined. */
  restKey: string | undefined;
  /** The nodes lifted inside it, as its last picture walk met them: sent with it each frame. */
  nested: readonly NestedLift[];
  /**
   * The frame it was last sent on (\`renderCount\`). A frame walks damage far apart in walks of their own
   * (\`damageGroups\`), and each meets it: sent on the first, it is lifted already on the rest.
   */
  sentIn: number;
  /** Sent without its landing picture, which the next frame draws (\`sendLift\`). */
  landingDue: boolean;
}

/** A node lifted inside another, as that one's picture walk met it (\`noteNested\`). */
interface NestedLift {
  readonly node: UiNode;
  /** Its parent's frame in device pixels, from that of the one it is inside, at rest. */
  readonly m: {
    readonly a: number;
    readonly b: number;
    readonly c: number;
    readonly d: number;
    readonly e: number;
    readonly f: number;
  };
  readonly opacity: number;
  /** The clips between the two, in device pixels from that one's parent's frame, at rest: they move with it. */
  readonly clipsWithin: readonly SurfaceClip[];
}

/** A picture walk that meets nodes lifted inside the node it draws. */
interface Nesting {
  /** The picture's pixel (0, 0), in device pixels from the frame of the node's parent. */
  readonly offsetX: number;
  readonly offsetY: number;
  /** The clips the walk is under, in the picture's pixels: those between the node and one lifted inside it. */
  readonly clips: SurfaceClip[];
  /** How deep in opacity groups and layers the walk is at the node: deeper, one is between them. */
  readonly groups: number;
  readonly layers: number;
  readonly found: NestedLift[];
  refused: boolean;
}

/** A clip the frame applies, under the frame's device matrix then, for a lift's landing picture. */
interface RestClip {
  readonly m: readonly [number, number, number, number, number, number];
  readonly clip: OverflowClip;
}

/** Where \`clips\` stand against a node drawn at device offset (\`e\`, \`f\`): its landing picture holds while this does. */
function restClipsKey(clips: readonly RestClip[], e: number, f: number): string {
  return JSON.stringify([
    e - Math.floor(e),
    f - Math.floor(f),
    clips.map(({ m, clip }) => [m[0], m[1], m[2], m[3], m[4] - e, m[5] - f, clip])
  ]);
}

/**
 * Where a lift in a surface's content lands, in the walk's pixels (its
 * tiles' level): the box its extent covers, from a corner that is on the
 * tiles' grid a multiple of \`TILE_LANDING_ALIGN\` pixels from the content's
 * origin, so its mipmaps sample as the tiles' do when the page shrinks it.
 */
function tileLandingBox(
  m: {
    readonly a: number;
    readonly b: number;
    readonly c: number;
    readonly d: number;
    readonly e: number;
    readonly f: number;
  },
  extent: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  camera: SurfaceMatrix
): { x: number; y: number; width: number; height: number } {
  const bounds = deviceBounds(m, extent);
  // The content's origin in the walk's pixels: the tiles' grid starts there.
  const originX = camera.e + camera.originX * camera.a;
  const originY = camera.f + camera.originY * camera.d;
  const snap = (at: number, origin: number): number =>
    origin + Math.floor((at - origin) / TILE_LANDING_ALIGN) * TILE_LANDING_ALIGN;
  const x = snap(bounds.x, originX);
  const y = snap(bounds.y, originY);
  const right = bounds.x + bounds.width;
  const bottom = bounds.y + bounds.height;
  return {
    x,
    y,
    width: Math.ceil((right - x) / TILE_LANDING_ALIGN) * TILE_LANDING_ALIGN,
    height: Math.ceil((bottom - y) / TILE_LANDING_ALIGN) * TILE_LANDING_ALIGN
  };
}

/** How far apart, in a tile's pixels, a landing's corner may fall on the tiles' grid: its mipmaps meet theirs. */
const TILE_LANDING_ALIGN = 8;

/** Whether a frame's map turns, skews or mirrors: a lift's picture under it is not on the screen's grid. */
function turnedMatrix(m: { readonly a: number; readonly b: number; readonly c: number; readonly d: number }): boolean {
  return Math.abs(m.b) > 1e-9 || Math.abs(m.c) > 1e-9 || !(m.a > 0) || !(m.d > 0);
}

/** A clip put askew by a turn, a skew or a mirror: its own box and corners, and \`map\` from them to the page's units. */
function askewClip(clip: OverflowClip, map: readonly [number, number, number, number, number, number]): SurfaceClip {
  const r = clip.radius;
  return {
    x: clip.x,
    y: clip.y,
    width: clip.width,
    height: clip.height,
    radius: [r.topLeft, r.topRight, r.bottomRight, r.bottomLeft],
    map: [map[0], map[1], map[2], map[3], map[4], map[5]]
  };
}

/** A map moved by (\`dx\`, \`dy\`), then scaled by (\`sx\`, \`sy\`): the same clip in other units. */
function moveMap(
  [a, b, c, d, e, f]: readonly [number, number, number, number, number, number],
  dx: number,
  dy: number,
  sx: number,
  sy: number
): [number, number, number, number, number, number] {
  return [a * sx, b * sy, c * sx, d * sy, (e + dx) * sx, (f + dy) * sy];
}

/** A clip as a surface's box takes it: an askew one as the square box it covers. The page clips a surface by boxes. */
function squareClip(clip: SurfaceClip): SurfaceClip {
  if (clip.map === undefined) {
    return clip;
  }
  const [a, b, c, d, e, f] = clip.map;
  const { x, y, width, height } = mappedBounds({ a, b, c, d, e, f }, clip);
  return { x, y, width, height, radius: [0, 0, 0, 0] };
}

/** The box a rectangle covers through a map. */
function mappedBounds(
  m: {
    readonly a: number;
    readonly b?: number;
    readonly c?: number;
    readonly d: number;
    readonly e: number;
    readonly f: number;
  },
  rect: LiftRect
): LiftRect {
  const b = m.b ?? 0;
  const c = m.c ?? 0;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const x of [rect.x, rect.x + rect.width]) {
    for (const y of [rect.y, rect.y + rect.height]) {
      xs.push(m.a * x + c * y + m.e);
      ys.push(b * x + m.d * y + m.f);
    }
  }
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** The whole device pixels a rectangle covers through a map. */
function deviceBounds(
  m: {
    readonly a: number;
    readonly b: number;
    readonly c: number;
    readonly d: number;
    readonly e: number;
    readonly f: number;
  },
  rect: LiftRect
): { x: number; y: number; width: number; height: number } {
  const bounds = mappedBounds(m, rect);
  const x = Math.floor(bounds.x);
  const y = Math.floor(bounds.y);
  return { x, y, width: Math.ceil(bounds.x + bounds.width) - x, height: Math.ceil(bounds.y + bounds.height) - y };
}

/** Whether a lift's motion ends where it rests (no move, scale or turn): what its landing picture shows. */
function endsAtRest(lift: MotionLift): boolean {
  const end = composeLift(lift, Date.now() + 1e9);
  return (
    !end.moving &&
    Math.abs(end.x) < 1e-6 &&
    Math.abs(end.y) < 1e-6 &&
    Math.abs(end.scaleX - 1) < 1e-6 &&
    Math.abs(end.scaleY - 1) < 1e-6 &&
    Math.abs(end.rotate) < 1e-9
  );
}

/** Layout pixels drawn past a lift's extent on each side, for its antialiased edges. */
const LIFT_SPARE = 1;
/** The most device pixels a lift's picture may have: past it (a scrim drawn whole), it stays on the canvas. */
const MAX_LIFT_PIXELS = 4096 * 4096;

const pageLiftIds = new WeakMap<UiNode, string>();

/** Whether a node is drawn into the kept pixels of a \`rasterize\` node above it (\`RasterCache\`). */
function inKept(node: UiNode): boolean {
  for (let at = node.parent; at !== null; at = at.parent) {
    if (at.properties.get('rasterize') === true) {
      return true;
    }
  }
  return false;
}
let pageLiftCount = 0;

function pageLiftId(node: UiNode): string {
  let id = pageLiftIds.get(node);
  if (id === undefined) {
    id = `gesso-lift-${++pageLiftCount}`;
    pageLiftIds.set(node, id);
  }
  return id;
}

/**
 * A node that paints one flat colour over its box and nothing else (a
 * scrim), as CSS: the page fills it rather than taking a picture of it.
 */
function liftFill(node: UiNode, paint: PaintState): string | undefined {
  if (
    node.firstChild !== null ||
    paint.backgroundColor === undefined ||
    paint.backgroundGradient !== undefined ||
    paint.image !== undefined ||
    paint.video !== undefined ||
    paint.text !== undefined ||
    paint.boxShadows.length > 0 ||
    paint.borderWidth > 0 ||
    paint.backdropBlur > 0 ||
    !borderRadiusIsZero(paint.borderRadius) ||
    node.decorations !== null ||
    node.type === UiNodeType.Paint
  ) {
    return undefined;
  }
  return colorToCss(paint.backgroundColor);
}
