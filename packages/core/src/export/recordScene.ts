import type { UiNode } from '../graph/UiNode';
import type { LayoutRecord } from '../layout/LayoutRecord';
import type { TextMeasurer } from '../layout/TextMeasurer';
import type { Canvas2DContext } from '../rendering/canvas2d/Canvas2DContext';
import { Canvas2DRenderer } from '../rendering/canvas2d/Canvas2DRenderer';
import { CanvasSurface, type CanvasHost } from '../rendering/canvas2d/CanvasSurface';
import { drawPictureOnce } from '../rendering/PaintPicture';
import type { PaintContext2D } from '../rendering/PaintTarget';
import type { LayoutReader } from '../rendering/RenderContext';
import { VectorCanvas, type TextGauge } from './VectorContext';
import type { VectorScene } from './VectorScene';

/**
 * How many pixels the renderer is told make a logical one. It puts box
 * edges and baselines on whole pixels, so this is how finely a drawing is
 * placed: 2 is a high-density screen, which is what the drawing is meant
 * to look like. A file has no pixels of its own to be sharp on.
 */
const UNIT = 2;

/** The box of a tree to keep, in its layout's logical pixels. */
export interface SceneBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface RecordSceneOptions {
  /** Which part of the layout becomes the drawing. Default: the node's own box. */
  readonly box?: SceneBox;
  /** Measures text. Default: an `OffscreenCanvas`, or an estimate where there is none. */
  readonly gauge?: TextGauge | null;
}

/**
 * A laid-out tree, or a part of one, as shapes and text.
 *
 * The renderer that draws the screen draws this too, onto a canvas that
 * keeps the calls (`VectorContext`), so paint order, clips and geometry
 * are the screen's. The node is drawn as if it were the whole tree:
 * nothing above it moves it, fades it or cuts it.
 *
 * Synchronous, and it changes nothing the screen draws from: it has a
 * renderer of its own, which keeps no pixels, and it records each
 * painter's calls anew instead of sharing the bitmaps kept of them.
 */
export function recordScene(
  root: UiNode,
  layout: LayoutReader,
  text: TextMeasurer,
  options: RecordSceneOptions = {}
): VectorScene {
  const rec = layout.recordFor(root);
  const box = options.box ?? rec;
  if (box === undefined || !(box.width > 0) || !(box.height > 0)) {
    return { width: 0, height: 0, items: [] };
  }
  const gauge = options.gauge === undefined ? measuringContext() : options.gauge;
  const canvas = new VectorCanvas(1, 1, UNIT, gauge, { view: box });
  // The renderer culls by the surface, which starts at the layout's corner, so it reaches as far as the box does. What
  // it draws before the box shows nowhere, and the context drops it with everything else outside.
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const surface = new CanvasSurface(canvas.host);
  surface.setLogicalSize(Math.max(right, 1), Math.max(bottom, 1), UNIT);
  const renderer = new VectorRenderer(surface, gauge);
  try {
    // A clock past every scrollbar's fade: thumbs belong to the screen, not to the drawing.
    renderer.render(root, { layout, text, now: Number.MAX_SAFE_INTEGER });
  } finally {
    renderer.dispose();
  }
  return { width: box.width, height: box.height, items: canvas.context.items };
}

/**
 * The screen's renderer with nothing kept between frames, since there is
 * one frame and pixels are what a file is made to avoid.
 *
 * Three things it draws from pixels have no other form. A picture is
 * drawn as itself rather than from a copy scaled to the screen; a painted
 * node is replayed, never rasterised; and a blur of what lies behind a
 * node (`backdropBlur`) is left out, so the node lies over a sharp
 * backdrop, as it does on a canvas without filters.
 */
class VectorRenderer extends Canvas2DRenderer {
  constructor(
    private readonly target: CanvasSurface,
    gauge: TextGauge | null
  ) {
    super({
      surface: target,
      scrollLayers: false,
      textCache: false,
      rasterCache: false,
      dirtyRects: false,
      liveDisplayLists: false,
      stillFrames: true,
      createLayerCanvas: (width, height) => new VectorCanvas(width, height, UNIT, gauge).host
    });
    this.layer = (width, height) => new VectorCanvas(width, height, UNIT, gauge, { mask: true });
  }

  private readonly layer: (width: number, height: number) => VectorCanvas;

  protected override scaledFor(_ctx: Canvas2DContext, source: ImageBitmap): ImageBitmap {
    return source;
  }

  protected override paintPicture(ctx: Canvas2DContext, node: UiNode, rec: LayoutRecord): void {
    drawPictureOnce(node, rec, this.target.dpr, ctx as unknown as PaintContext2D, (width, height) => {
      const canvas = this.layer(width, height);
      return { context: () => canvas.context, take: () => canvas.picture().image };
    });
  }

  protected override paintBackdrop(): void {}

  /** Nothing plays a moving node here: it is drawn where it is. */
  protected override liftToPage(): boolean {
    return false;
  }
}

let shared: TextGauge | null | undefined;

/** A context to measure with, made once; null where there is no canvas (in Node, without a DOM). */
export function measuringContext(): TextGauge | null {
  shared ??=
    typeof OffscreenCanvas === 'undefined'
      ? null
      : (new OffscreenCanvas(1, 1).getContext('2d') as unknown as TextGauge | null);
  return shared;
}

/**
 * A canvas that measures text and draws nothing: for a runtime that lays
 * a tree out to be recorded. A long document is taller than any real
 * canvas may be.
 */
export function blankCanvas(width: number, height: number, gauge: TextGauge | null = measuringContext()): CanvasHost {
  return new VectorCanvas(width, height, 1, gauge, { view: { x: 0, y: 0, width: 0, height: 0 } }).host;
}
