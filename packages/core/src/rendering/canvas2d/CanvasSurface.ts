import type { Canvas2DContext } from './Canvas2DContext';

/**
 * Something that can host a 2D drawing surface.
 *
 * Covers both HTMLCanvasElement (main thread) and OffscreenCanvas
 * (Worker) without naming either type, so the rendering core stays
 * DOM-free. Both canvas types satisfy this structurally.
 */
export interface CanvasHost {
  width: number;
  height: number;
  getContext(
    contextId: '2d',
    options?: CanvasRenderingContext2DSettings
  ): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
}

/**
 * How a canvas the renderer draws into on its own (a tile, a kept raster,
 * a cache of text or pictures) asks for its context: drawn by the CPU, in
 * the thread that draws it. Asked for on the GPU, every path, shadow and
 * glyph of it is decoded and run one by one on the GPU process's main
 * thread, which also puts the page's frames on screen: a board of
 * hundreds of stickies drawn again at a new zoom held that thread busy
 * for whole seconds, and the page showed no frame until it let go, while
 * the GPU itself sat almost idle. The canvas the page shows keeps its own
 * context, asked for in `CanvasSurface`.
 */
export const OFFSCREEN_RASTER: CanvasRenderingContext2DSettings = { willReadFrequently: true };

export interface CanvasSurfaceOptions {
  /**
   * An opaque canvas: its context is asked for with `alpha: false`, so
   * what nothing paints is black rather than see-through, and the
   * browser may draw text with subpixel (LCD) antialiasing, which it
   * draws only onto opaque pixels. See `Canvas2DRendererOptions` and
   * `createApp`'s `opaqueCanvas` for what else that changes.
   */
  readonly opaque?: boolean;
  /**
   * Drawn on the processor: its context, and that of every canvas of the
   * renderer's own that is copied onto it, is asked for with
   * `willReadFrequently`. For a host that takes a picture of each frame
   * where taking one from the GPU is slow. A canvas it copies from has to
   * be with it, or each copy waits for the GPU instead.
   */
  readonly onCpu?: boolean;
}

/**
 * Logical/physical viewport bookkeeping for a canvas surface.
 *
 * Layout and drawing operate in logical (CSS-like) pixels; the
 * backing store holds physical = logical × dpr. Resizing the
 * surface never touches UiNodes, layout records, or bindings - the
 * runtime is told about the new viewport through its existing
 * constraint mechanism and simply renders the next frame.
 */
export class CanvasSurface {
  private logicalW = 0;
  private logicalH = 0;
  private pixelRatio = 1;
  private context: Canvas2DContext | null = null;

  /** Whether the context is opaque; see `CanvasSurfaceOptions.opaque`. */
  readonly opaque: boolean;
  /** Whether it is drawn on the processor; see `CanvasSurfaceOptions.onCpu`. */
  readonly onCpu: boolean;

  constructor(
    private readonly canvas: CanvasHost,
    options: CanvasSurfaceOptions = {}
  ) {
    this.opaque = options.opaque === true;
    this.onCpu = options.onCpu === true;
  }

  get logicalWidth(): number {
    return this.logicalW;
  }

  get logicalHeight(): number {
    return this.logicalH;
  }

  get dpr(): number {
    return this.pixelRatio;
  }

  get physicalWidth(): number {
    return this.canvas.width;
  }

  get physicalHeight(): number {
    return this.canvas.height;
  }

  /**
   * The canvas drawn into, for a draw that reads back what is already
   * on it: a backdrop blur copies the pixels behind a node out of it.
   */
  get host(): CanvasHost {
    return this.canvas;
  }

  /**
   * The 2D context for the backing store, acquired lazily.
   */
  getContext2D(): Canvas2DContext {
    if (this.context === null) {
      this.context = this.acquireContext();
    }
    return this.context;
  }

  private acquireContext(): Canvas2DContext {
    // The two real context types are structurally compatible with
    // Canvas2DContext; the widening lives at this boundary only.
    const settings: CanvasRenderingContext2DSettings = {
      ...(this.opaque ? { alpha: false } : {}),
      ...(this.onCpu ? OFFSCREEN_RASTER : {})
    };
    const context = (this.opaque || this.onCpu
      ? this.canvas.getContext('2d', settings)
      : this.canvas.getContext('2d')) as unknown as Canvas2DContext;
    if (context === null) {
      throw new Error('CanvasSurface: canvas 2D context is unavailable.');
    }
    return context;
  }

  /**
   * Resizes the backing store to logical × dpr.
   *
   * The canvas backing store is only reassigned when the physical
   * size actually changes; reassigning resets context state, so
   * unchanged frames are not disturbed.
   */
  setLogicalSize(width: number, height: number, dpr: number = 1): void {
    this.logicalW = width;
    this.logicalH = height;
    this.pixelRatio = dpr;
    const physicalWidth = Math.max(1, Math.round(width * dpr));
    const physicalHeight = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== physicalWidth || this.canvas.height !== physicalHeight) {
      this.canvas.width = physicalWidth;
      this.canvas.height = physicalHeight;
      // A backing-store resize resets the context state, so an
      // already-cached context is stale. Reacquire immediately so
      // the next frame starts from a clean context; when no context
      // was ever acquired, stay lazy.
      if (this.context !== null) {
        this.context = this.acquireContext();
      }
    }
  }
}

/**
 * Wraps any canvas host (HTMLCanvasElement, OffscreenCanvas, or a
 * test double) in the logical/physical viewport bookkeeping.
 */
export function createCanvasSurface(host: CanvasHost, options: CanvasSurfaceOptions = {}): CanvasSurface {
  return new CanvasSurface(host, options);
}
