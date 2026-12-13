import type { TexturedPipeline } from './WebGPUPipeline';
import type { WebGPUGlyphAtlas, GlyphUpload } from './WebGPUGlyphAtlas';
import { createTexture, createTexturedBindGroup } from './WebGPUTextureCache';

/**
 * The GPU half of the glyph atlas: one texture per page, and the
 * rasterisation that fills the cells the builder allocated.
 *
 * The builder runs before this and has already decided where every
 * glyph goes, so all that is left here is to draw each newly allocated
 * cluster into a scratch canvas and copy it into its cell. A glyph is
 * drawn once for the life of the page — a scrolling list
 * of a thousand rows uploads nothing after its first frame, because
 * the second row's letters are the first row's.
 *
 * Cells are rasterised in the run's own colour, so what the sampler
 * reads is exactly what `fillText` would have put on the canvas.
 *
 * **One copy per page, not one per glyph.** In Chrome a
 * `copyExternalImageToTexture` costs about 0.35 ms of GPU-process time
 * whatever its size, against a few microseconds for the `fillText`, so
 * a frame that rasterises thirty glyphs spent 11–19 ms of queue time on
 * thirty copies. Every cell a flush rasterises is drawn into one
 * scratch canvas at its place in the page and copied in one call per
 * page touched (two when the cells start part-way along a shelf). See
 * `docs/perf/tinted-atlas.md`.
 */
export class WebGPUGlyphPages {
  private readonly textures: (GPUTexture | null)[] = [];
  private readonly bindGroups: (GPUBindGroup | null)[] = [];
  private readonly smoothBindGroups: (GPUBindGroup | null)[] = [];
  private scratch: OffscreenCanvas | HTMLCanvasElement | null = null;
  private scratchContext: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;
  /** Cells uploaded since the renderer was created; for tests and metrics. */
  uploads = 0;
  /** `copyExternalImageToTexture` calls those cells took; for tests and metrics. */
  copies = 0;

  constructor(
    private readonly device: GPUDevice,
    private readonly pipeline: TexturedPipeline,
    private readonly atlas: WebGPUGlyphAtlas
  ) {}

  /**
   * Recycles the textures of cleared pages and rasterises every cell
   * the last build allocated. Call after building a render list and
   * before encoding the pass that draws it.
   */
  flush(): void {
    for (const page of this.atlas.takeCleared()) {
      this.textures[page]?.destroy();
      this.textures[page] = null;
      this.bindGroups[page] = null;
      this.smoothBindGroups[page] = null;
    }
    const pending = this.atlas.takePending();
    if (pending.length === 0) {
      return;
    }
    for (const batch of batchesOf(pending)) {
      this.upload(batch);
    }
  }

  /**
   * The bind group for a page, creating its texture on first use;
   * `smooth` samples it with filtering, for glyphs drawn under a scale.
   */
  bindGroup(page: number, smooth = false): GPUBindGroup | null {
    const groups = smooth ? this.smoothBindGroups : this.bindGroups;
    const existing = groups[page];
    if (existing !== undefined && existing !== null) {
      return existing;
    }
    const texture = this.textureFor(page);
    if (texture === null) {
      return null;
    }
    const sampler = smooth ? this.pipeline.imageSampler : this.pipeline.textSampler;
    const bindGroup = createTexturedBindGroup(this.device, this.pipeline, texture, sampler);
    groups[page] = bindGroup;
    return bindGroup;
  }

  dispose(): void {
    for (const texture of this.textures) {
      texture?.destroy();
    }
    this.textures.length = 0;
    this.bindGroups.length = 0;
    this.smoothBindGroups.length = 0;
    this.scratch = null;
    this.scratchContext = null;
  }

  private textureFor(page: number): GPUTexture | null {
    const existing = this.textures[page];
    if (existing !== undefined && existing !== null) {
      return existing;
    }
    const size = this.atlas.pageSize;
    const texture = createTexture(this.device, size, size);
    this.textures[page] = texture;
    return texture;
  }

  /**
   * Draws a batch's cells into the scratch canvas at their offsets in
   * the batch's rectangle and copies the rectangle into the page.
   *
   * Each cell is clipped to itself, as it was when every cell had the
   * canvas to itself: ink past a cell's padding (an italic overhang)
   * is cut off rather than spilled into the next cell, so the page
   * holds the same pixels either way.
   */
  private upload(batch: UploadBatch): void {
    const context = this.scratchFor(batch.width, batch.height);
    if (context === null) {
      return;
    }
    const texture = this.textureFor(batch.page);
    if (texture === null) {
      return;
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, batch.width, batch.height);
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';
    for (const upload of batch.uploads) {
      const cellX = upload.pageX - batch.x;
      const cellY = upload.pageY - batch.y;
      context.font = upload.font;
      context.direction = upload.rtl ? 'rtl' : 'ltr';
      // Sticky, like the direction: written for every cell. Ignored by an
      // engine without it (Safari), where the page's language decides.
      (context as { lang?: string }).lang = upload.lang === '' ? 'inherit' : upload.lang;
      context.fillStyle = upload.color;
      context.save();
      context.beginPath();
      context.rect(cellX, cellY, upload.pixelWidth, upload.pixelHeight);
      context.clip();
      // Translated by whole pixels to the cell, then scaled to logical.
      // The pen is in physical pixels — its subpixel phase is a fraction
      // of one — so divide it back.
      context.setTransform(upload.dpr, 0, 0, upload.dpr, cellX, cellY);
      context.fillText(upload.cluster, upload.penX / upload.dpr, upload.penY / upload.dpr);
      context.restore();
    }
    this.device.queue.copyExternalImageToTexture(
      { source: this.scratch as GPUImageCopyExternalImageSource },
      { texture, origin: [batch.x, batch.y] },
      [batch.width, batch.height]
    );
    this.uploads += batch.uploads.length;
    this.copies++;
  }

  /**
   * One scratch canvas, grown to the largest batch seen: at most a
   * page, after a first frame that fills one. Growing resets the
   * context, which costs nothing here: every draw sets its own font,
   * fill and transform.
   */
  private scratchFor(width: number, height: number): typeof this.scratchContext {
    const canvas = this.scratch;
    if (canvas !== null && canvas.width >= width && canvas.height >= height) {
      return this.scratchContext;
    }
    const nextWidth = Math.max(width, canvas?.width ?? 0);
    const nextHeight = Math.max(height, canvas?.height ?? 0);
    const created = createCanvas(nextWidth, nextHeight);
    if (created === null) {
      return null;
    }
    this.scratch = created;
    this.scratchContext = created.getContext('2d') as
      | OffscreenCanvasRenderingContext2D
      | CanvasRenderingContext2D
      | null;
    return this.scratchContext;
  }
}

/** Cells copied into one page in one call, and the page rectangle they cover. */
interface UploadBatch {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  uploads: GlyphUpload[];
}

/**
 * Splits a flush's cells into rectangles that can each be copied in
 * one call without overwriting a cell uploaded by an earlier flush.
 *
 * This leans on how the atlas packs: a page only ever grows at its
 * frontier, the free end of its current shelf and the shelves below
 * it (`WebGPUGlyphAtlas.tryPlace`), and a cleared page arrives here as
 * a fresh texture. So on each page, the cells a flush brings are the
 * tail of one shelf, from wherever the last flush left off, and then
 * whole new shelves. The tail is one rectangle; the shelves below it
 * are another, which the tail joins when it starts at the left edge.
 * Neither covers a cell from before: the tail's columns right of its
 * first cell are this flush's or empty, and so is everything below.
 */
function batchesOf(pending: readonly GlyphUpload[]): UploadBatch[] {
  const byPage = new Map<number, GlyphUpload[]>();
  for (const upload of pending) {
    const page = upload.slot.page;
    const list = byPage.get(page);
    if (list === undefined) {
      byPage.set(page, [upload]);
    } else {
      list.push(upload);
    }
  }
  const batches: UploadBatch[] = [];
  for (const [page, uploads] of byPage) {
    let firstShelf = Infinity;
    let firstShelfLeft = Infinity;
    for (const upload of uploads) {
      if (upload.pageY < firstShelf) {
        firstShelf = upload.pageY;
        firstShelfLeft = upload.pageX;
      } else if (upload.pageY === firstShelf) {
        firstShelfLeft = Math.min(firstShelfLeft, upload.pageX);
      }
    }
    if (firstShelfLeft === 0) {
      batches.push(boundsOf(page, uploads));
      continue;
    }
    const tail = uploads.filter(upload => upload.pageY === firstShelf);
    const below = uploads.filter(upload => upload.pageY !== firstShelf);
    batches.push(boundsOf(page, tail));
    if (below.length > 0) {
      batches.push(boundsOf(page, below));
    }
  }
  return batches;
}

function boundsOf(page: number, uploads: GlyphUpload[]): UploadBatch {
  let left = Infinity;
  let top = Infinity;
  let right = 0;
  let bottom = 0;
  for (const upload of uploads) {
    left = Math.min(left, upload.pageX);
    top = Math.min(top, upload.pageY);
    right = Math.max(right, upload.pageX + upload.pixelWidth);
    bottom = Math.max(bottom, upload.pageY + upload.pixelHeight);
  }
  return { page, x: left, y: top, width: right - left, height: bottom - top, uploads };
}

function createCanvas(width: number, height: number): OffscreenCanvas | HTMLCanvasElement | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}
