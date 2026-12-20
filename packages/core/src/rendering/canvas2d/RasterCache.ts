import type { UiKeptPicture } from '../UiKeptPicture';
import { DirtyFlags } from '../../graph/DirtyFlags';
import type { UiNode } from '../../graph/UiNode';
import type { LayoutMoves, MovedFrom } from '../../layout/LayoutMoves';
import type { LayoutRecord } from '../../layout/LayoutRecord';
import type { RenderChanges } from '../RenderContext';
import type { Canvas2DContext } from './Canvas2DContext';
import { OFFSCREEN_RASTER, type CanvasHost } from './CanvasSurface';
import { boundingRect, damageGroups } from '../FrameDamage';
import { PreciseContext } from './PreciseContext';
import type { LayerCanvasFactory } from './ScrollLayers';

/**
 * Subtrees kept as pixels, for a node marked `rasterize`, and copied
 * onto the frame while only what is above them moves or scales.
 *
 * **Why.** A design tool's board is a camera over a few dozen frames,
 * each a whole screen of photographs, vector logos and text. Zooming
 * it changes nothing inside any frame, yet a full traversal draws every
 * one of them again on every step: in Atelier, twenty frames cost 10 to
 * 50 ms a step, most of it resampling the photographs and filling the
 * logos' paths at a scale they had not been drawn at before. Copied, a
 * frame is one `drawImage`.
 *
 * **What is kept.** What the node and its subtree paint, drawn once into
 * a canvas of its own at the device scale it is drawn at, over the
 * area its subtree may paint (its record's extent), relative to its own
 * corner: a node that moves without changing is copied where it is.
 *
 * **When it is drawn again.**
 *
 *   - At once, when what it shows may have changed: anything in the
 *     subtree was dirtied, an ancestor changed what it passes down, the
 *     node changed size, or the frame was not vouched for.
 *   - Once a zoom has settled, when the scale it is drawn at is not the
 *     one it was kept at. While the scale keeps changing the pixels it
 *     has are stretched, which is blurred or soft for a moment and keeps
 *     the frame rate; when the scale has held for `SETTLE_MS` it is
 *     drawn again, sharp, a few a frame, and `nextRepaint` asks the
 *     runtime for the frame that does it, since nothing else would. A
 *     surface's layers go nearest the middle of the view first
 *     (`sharpenWaiting`).
 *   - Mid-zoom, when the stretch is past what still reads as the picture
 *     (`MAX_STRETCH`) and the frame has the time left for it, by what it
 *     took the last time; one that would drop the frame waits to settle.
 *
 * **When it is drawn directly instead.** A context that rotates or
 * skews; a node with a transform or a sticky shift of its own; a
 * subtree that would not fit in `MAX_RASTER_PIXELS` at the scale it is
 * drawn at (zoomed far into it, where only a part is on screen and
 * culling draws just that part); one whose pixels change without its
 * changes saying so (a caret, a fading scrollbar, a video) or which lifts
 * something to the top layer; and one drawn again on most of its recent
 * frames, which a cache would only draw twice.
 */
/**
 * Draws the band of a kept subtree between layout `top` and `bottom`
 * into the context it is handed, already placed and clipped to the
 * band; true when what it drew may be kept. See `RasterCache.prepareInBands`.
 */
export type BandPainter = (
  target: Canvas2DContext,
  width: number,
  height: number,
  top: number,
  bottom: number
) => boolean;

/** What `prepareInBands` did: the subtree is kept now, it has more bands to draw, or it will not be kept ahead. */
export type BandResult = 'drawn' | 'more' | 'refused';

/** A rectangle in layout pixels, by its edges. */
export interface KeptBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Where a node under a kept subtree paints, in the layout pixels the
 * subtree is drawn in (`paint`'s): its extent, a spill wider, carried
 * through its own placement and the scrolls, clips and transforms between
 * it and the kept node, the kept node's own scroll and clip included;
 * through `from` (`LayoutMoves`) for where it was. Undefined where it
 * paints nothing there, null where that cannot be said.
 */
export type KeptPlacer = (node: UiNode, kept: UiNode, from?: MovedFrom) => KeptBox | null | undefined;

/**
 * Draws a kept subtree into the context it is handed, already placed;
 * with `part`, only what may reach that box (layout pixels), the context
 * clipped to it. True when what it drew may be kept.
 */
export type KeptPainter = (target: Canvas2DContext, width: number, height: number, part?: KeptBox) => boolean;

/** A rectangle of a kept canvas's pixels. */
export interface KeptPart {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Bumped each time a kept picture is made, let go, drawn again or put out
 * of date, in any cache of this thread: unchanged, what \`currentVersion\`
 * and \`has\` answer for every node is what they answered. See \`revision\`.
 */
let keptRevision = 0;

export class RasterCache {
  private readonly entries = new Map<UiNode, Raster>();
  /** Subtrees part drawn ahead, each in a canvas of its own until it is whole; see `prepareInBands`. */
  private readonly pending = new Map<UiNode, PendingRaster>();
  private frame = 0;
  private pixels = 0;
  private open = false;
  /** Pixels drawn again this frame for a sharper scale, and the milliseconds their walks took. */
  private spent = 0;
  private spentMs = 0;
  /** The frame's own size in device pixels; nothing larger is kept. */
  private surfacePixels = Infinity;
  private wanted: number | undefined = undefined;
  /** The nodes the frame \`wanted\` is for, and whether one of them is not known (see \`wanting\`). */
  private readonly wantedNodes = new Set<UiNode>();
  private wantedUnplaced = false;
  /** Those of the frame before that this frame is not for, until it draws them; see \`beginFrame\`. */
  private readonly passedOver = new Set<UiNode>();
  private passedAt = 0;
  /** A surface's layers to be drawn sharp after the walk that met them; see \`sharpenWaiting\`. */
  private readonly waiting: WaitingLayer[] = [];
  /**
   * Whether the last `draw` held a surface's layer back for the frame's
   * budget: nothing kept to show yet, and the frame after draws it.
   */
  deferred = false;
  /** Told when a node's kept pixels are let go, so a surface's page lets go of its copy too. */
  onDrop: ((node: UiNode) => void) | null = null;
  /** Nodes with a `pictureListener` whose pixels were let go since `takeLost`. */
  private readonly lost = new Set<UiNode>();
  /** Copies, draws into the cache, and draws left to the frame, since the last reset. For budget specs. */
  readonly stats = { copied: 0, drawn: 0, direct: 0, derived: 0 };
  /** False once an engine's canvas could not shrink kept pixels into another; see \`derive\`. */
  private canDerive = true;
  /** The layout's geometry as of the last frame begun with changes; NaN after one without. */
  private geometry = Number.NaN;
  /** Repairs drawn (see \`repair\`) and the canvas pixels they drew, since the last reset. For specs and benchmarks. */
  readonly repairs = { count: 0, pixels: 0 };

  constructor(
    private readonly createCanvas: LayerCanvasFactory,
    private readonly settleMs: number = SETTLE_MS,
    private readonly clock: () => number = () => performance.now()
  ) {}

  /**
   * Marks what the frame's changes leave out of date, before anything is
   * drawn. A frame the caller could not vouch for, or one after a frame
   * that never finished, leaves everything out of date.
   *
   * With \`place\`, a change inside a kept subtree marks only where it
   * was and where it is (\`KeptRaster\` damage), and \`draw\` repairs
   * that part alone: a character typed into a frame draws its line again,
   * not the frame. What \`place\` cannot say, the kept node's own paint,
   * and moves the layout could not list leave the whole out of date.
   *
   * \`passing\` for a frame drawn in part that is not the one
   * \`nextRepaint\` asked for: what waits and is not drawn in it waits on.
   */
  beginFrame(changes: RenderChanges | undefined, surfacePixels = Infinity, place?: KeptPlacer, passing = false): void {
    this.surfacePixels = surfacePixels;
    const interrupted = this.open;
    this.open = true;
    this.frame++;
    this.spent = 0;
    this.spentMs = 0;
    this.passedOver.clear();
    if (passing && this.wanted !== undefined) {
      this.passedAt = this.wanted;
      for (const node of this.wantedNodes) {
        this.passedOver.add(node);
      }
    }
    this.wanted = undefined;
    this.wantedNodes.clear();
    this.wantedUnplaced = false;
    this.waiting.length = 0;
    if (this.pending.size > 0) {
      this.restartChanged(changes, interrupted);
    }
    const geometryMoved = changes === undefined || changes.geometryVersion !== this.geometry;
    this.geometry = interrupted || changes === undefined ? Number.NaN : changes.geometryVersion;
    if (this.entries.size === 0) {
      return;
    }
    // A picture kept on purpose (`keepPicture`) is never out of date: what
    // is beneath it now may be nothing, and drawing that would lose it.
    if (interrupted || changes === undefined) {
      for (const [node, entry] of this.entries) {
        entry.stale = !keepsPicture(node);
      }
      return;
    }
    const frame = changes.frame;
    const marker = new KeptDamage(this.entries, changes.moved, geometryMoved, place);
    // Anything dirtied inside a kept subtree, the node itself included,
    // may show in it: a scroll inside it, a colour, a child added. Where
    // it paints is out of date; the node's own paint, all of it.
    for (const [node, flags] of frame.entries()) {
      for (let at: UiNode | null = node; at !== null; at = at.parent) {
        const entry = this.entries.get(at);
        if (entry !== undefined && !keepsPicture(at)) {
          marker.changed(entry, at, node, flags);
        }
      }
    }
    // Moved, added or taken away inside one: where it was and where it is.
    marker.moved();
    // What an ancestor passes down reaches the subtree without dirtying
    // it. An ancestor that only moved or scaled (a camera) changes
    // nothing kept: that is what the cache is for.
    for (const [node, entry] of this.entries) {
      if (keepsPicture(node)) {
        continue;
      }
      for (let ancestor = node.parent; ancestor !== null && !entry.stale; ancestor = ancestor.parent) {
        if ((frame.dirtyFlagsFor(ancestor) & INHERITED) !== 0) {
          entry.stale = true;
        }
      }
    }
  }

  /** Lets go of what was not drawn lately: removed, culled for a while, or hidden. */
  endFrame(): void {
    this.open = false;
    for (const node of this.passedOver) {
      this.want(this.passedAt, node);
    }
    for (const [node, entry] of this.entries) {
      if (this.frame - entry.used > IDLE_FRAMES) {
        this.drop(node, entry);
      }
    }
  }

  /**
   * On a page shown again, lets go only of the kept
   * pixels a browser took back while it was hidden: a canvas whose
   * context is lost, or whose marker pixel (`markKept`) reads blank or
   * cannot be read. The rest are still good, and drawing them all again
   * would cost as much as the first draw of the board. What is drawn
   * ahead in bands starts again either way.
   */
  dropTakenBack(): void {
    for (const [node, entry] of this.entries) {
      if (!stillKept(entry)) {
        this.drop(node, entry);
      }
    }
    for (const node of this.pending.keys()) {
      this.dropPending(node);
    }
  }

  dropAll(): void {
    for (const [node, entry] of this.entries) {
      this.drop(node, entry);
    }
    for (const node of this.pending.keys()) {
      this.dropPending(node);
    }
  }

  /**
   * A subtree part drawn ahead starts again from its first band when the
   * frame changed what it shows, as a kept one would be drawn again.
   */
  private restartChanged(changes: RenderChanges | undefined, interrupted: boolean): void {
    if (interrupted || changes === undefined) {
      for (const pending of this.pending.values()) {
        pending.row = 0;
      }
      return;
    }
    for (const [node] of changes.frame.entries()) {
      for (let at: UiNode | null = node; at !== null; at = at.parent) {
        const pending = this.pending.get(at);
        if (pending !== undefined) {
          pending.row = 0;
        }
      }
    }
    for (const [node, pending] of this.pending) {
      for (let ancestor = node.parent; ancestor !== null && pending.row > 0; ancestor = ancestor.parent) {
        if ((changes.frame.dirtyFlagsFor(ancestor) & INHERITED) !== 0) {
          pending.row = 0;
        }
      }
    }
  }

  /**
   * Between frames, until `deadline`: draws a subtree that has nothing
   * kept yet into the cache a band of rows at a time, the node's corner
   * at device (`x`, `y`), into a canvas of its own that takes its place
   * once every band is drawn. `drawn` when it is whole and kept now,
   * `more` when the deadline came first (the next call goes on from the
   * band it reached, at the scale it started at), `refused` when it has
   * something kept, would not be kept (see `draw`), or would take the
   * cache past `AHEAD_PIXELS`.
   *
   * **Why bands.** One walk of a dense subtree, a Mockz frame of product
   * cards, took 30 to 360 ms, and between frames that was a turn nothing
   * could interrupt: a hover that arrived at its start waited it out. A
   * band is a walk culled to its rows, so it costs about its share of
   * the whole, and how many rows go in the next is taken from what the
   * rows so far cost, to end near the deadline. At least one band of
   * `MIN_BAND_ROWS` is drawn a call.
   *
   * A frame that changes what the subtree shows starts it again from the
   * top; one that draws it first, on screen, makes it moot.
   */
  prepareInBands(
    node: UiNode,
    rec: LayoutRecord,
    scale: number,
    x: number,
    y: number,
    deadline: number,
    paint: BandPainter,
    clock: () => number = this.clock
  ): BandResult {
    if (this.entries.has(node)) {
      this.dropPending(node);
      return 'refused';
    }
    const area = areaOf(rec);
    let pending = this.pending.get(node);
    if (
      pending !== undefined &&
      (pending.width !== area.width ||
        pending.height !== area.height ||
        pending.left !== area.left ||
        pending.top !== area.top ||
        pending.cornerX !== rec.x + area.left ||
        pending.cornerY !== rec.y + area.top)
    ) {
      this.dropPending(node);
      pending = undefined;
    }
    if (pending === undefined) {
      if (!(scale > 0) || !this.fits(area.width, area.height, scale, scale)) {
        return 'refused';
      }
      const canvasWidth = Math.ceil(area.width * scale) + 1;
      const canvasHeight = Math.ceil(area.height * scale) + 1;
      if (this.pixels + canvasWidth * canvasHeight > AHEAD_PIXELS) {
        return 'refused';
      }
      const host = this.createCanvas(canvasWidth, canvasHeight);
      const raw = host?.getContext('2d', OFFSCREEN_RASTER) as Canvas2DContext | null | undefined;
      if (host === null || raw === null || raw === undefined) {
        return 'refused';
      }
      host.width = canvasWidth;
      host.height = canvasHeight;
      this.pixels += canvasWidth * canvasHeight;
      const cornerX = x + scale * area.left;
      const cornerY = y + scale * area.top;
      pending = new PendingRaster(
        host,
        raw,
        canvasWidth,
        canvasHeight,
        scale,
        cornerX - Math.floor(cornerX),
        cornerY - Math.floor(cornerY),
        rec.x + area.left,
        rec.y + area.top,
        area
      );
      this.pending.set(node, pending);
    }
    do {
      const rows = pending.rowsFor(deadline - clock());
      const from = pending.row;
      const started = clock();
      const kept = this.drawBand(pending, rows, paint);
      pending.spend(clock() - started, pending.row - from);
      if (!kept) {
        // Something in it is drawn outside it or follows the clock: not
        // kept ahead, and tried again only as `draw` would, on screen.
        this.dropPending(node);
        return 'refused';
      }
      if (pending.row >= pending.canvasHeight) {
        this.install(node, pending);
        return 'drawn';
      }
    } while (clock() < deadline);
    return 'more';
  }

  /** Whether a subtree is part drawn ahead. */
  hasPending(node: UiNode): boolean {
    return this.pending.has(node);
  }

  /** Draws the next `rows` device rows of a subtree drawn ahead; false when what was drawn may not be kept. */
  private drawBand(pending: PendingRaster, rows: number, paint: BandPainter): boolean {
    const top = pending.row;
    const bottom = Math.min(pending.canvasHeight, top + rows);
    const target = pending.ctx.reset(pending.raw);
    pending.raw.setTransform(1, 0, 0, 1, 0, 0);
    pending.raw.clearRect(0, top, pending.canvasWidth, bottom - top);
    target.save();
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.beginPath();
    target.rect(0, top, pending.canvasWidth, bottom - top);
    target.clip();
    target.setTransform(
      pending.scaleX,
      0,
      0,
      pending.scaleY,
      pending.fractionX - pending.scaleX * pending.cornerX,
      pending.fractionY - pending.scaleY * pending.cornerY
    );
    target.globalAlpha = 1;
    let kept: boolean;
    try {
      // The rows in layout pixels, a pixel spare either side for what
      // antialiasing spills across the band's edge.
      kept = paint(
        target,
        pending.canvasWidth,
        pending.canvasHeight,
        pending.cornerY + (top - pending.fractionY) / pending.scaleY - 1,
        pending.cornerY + (bottom - pending.fractionY) / pending.scaleY + 1
      );
    } finally {
      target.restore();
    }
    pending.row = bottom;
    return kept;
  }

  /** Puts a subtree drawn ahead in place, whole, as `prepare` would have. */
  private install(node: UiNode, pending: PendingRaster): void {
    this.pending.delete(node);
    const entry = new Raster(pending.host, pending.raw);
    entry.canvasWidth = pending.canvasWidth;
    entry.canvasHeight = pending.canvasHeight;
    entry.scaleX = entry.seenX = pending.scaleX;
    entry.scaleY = entry.seenY = pending.scaleY;
    entry.fractionX = pending.fractionX;
    entry.fractionY = pending.fractionY;
    entry.left = pending.left;
    entry.top = pending.top;
    entry.width = pending.width;
    entry.height = pending.height;
    entry.cost = pending.cost;
    entry.used = this.frame;
    entry.changedAt = this.frame;
    // Drawn, as `draw` counts it: a surface's layer sends what is kept when this moves.
    entry.version++;
    markKept(entry);
    this.entries.set(node, entry);
    keptRevision++;
    this.stats.drawn++;
  }

  private dropPending(node: UiNode): void {
    const pending = this.pending.get(node);
    if (pending === undefined) {
      return;
    }
    this.pending.delete(node);
    this.pixels -= pending.canvasWidth * pending.canvasHeight;
    pending.host.width = 0;
    pending.host.height = 0;
  }

  resetStats(): void {
    this.stats.copied = 0;
    this.stats.drawn = 0;
    this.stats.direct = 0;
    this.stats.derived = 0;
    this.repairs.count = 0;
    this.repairs.pixels = 0;
  }

  /**
   * When the frame just drawn would like another though nothing changes:
   * a zoom settling, whose kept pixels are then drawn again at the scale
   * it stopped at. Undefined when nothing waits.
   */
  get nextRepaint(): number | undefined {
    return this.wanted;
  }

  /**
   * The kept subtrees \`nextRepaint\`'s frame is for, so it draws them
   * and not the whole surface; \`unplaced\` when one of them is not known,
   * and the frame has to draw everything.
   */
  get wanting(): { readonly nodes: ReadonlySet<UiNode>; readonly unplaced: boolean } {
    return { nodes: this.wantedNodes, unplaced: this.wantedUnplaced };
  }

  /**
   * Draws a node and its subtree from the cache, drawing them into it
   * first when what it holds is out of date. `paint` draws them into the
   * context it is handed, already placed, and answers whether what it
   * drew may be kept (see the class comment). False when the node should
   * be drawn directly.
   */
  draw(
    ctx: Canvas2DContext,
    node: UiNode,
    rec: LayoutRecord,
    now: number,
    paint: KeptPainter,
    /**
     * False when what is kept goes to the page rather than onto this frame
     * (a surface's layer): kept, sharpened and budgeted the same, and not
     * copied. Not bound by the frame's own size either, since the page,
     * not this frame, shows it.
     */
    copy = true,
    /**
     * For a layer: whether it is on screen (`visible`) or only near it
     * (`near`), and so how much of the frame drawing it anew may take.
     * Over that, an out-of-date layer keeps what it shows and a new one
     * waits, so a board that comes into view a hundred frames at once
     * fills in over a few frames instead of holding up one for seconds.
     */
    budget: LayerBudget = 'none',
    /**
     * For a layer: what its pixels are kept at over the scale it is drawn
     * at while a zoom moves or has only paused (\`settledStep\`). Pixels
     * kept anywhere in that step are kept as they are, and smaller ones
     * are shrunk from larger rather than walked (\`derive\`): a zoom that
     * paused at each step drew every frame on the board again at each
     * pause. Undefined once the zoom has rested (\`REST_MS\`), and for
     * anything not a layer: drawn again at the scale it is drawn at,
     * walked, and as sharp as a direct draw.
     */
    step?: number,
    /**
     * For a layer: sends its pixels to the page. Given, one whose zoom
     * has settled at another scale than it is kept at is not drawn again
     * here but by \`sharpenWaiting\`, which calls this once it is.
     */
    send?: () => void
  ): boolean {
    this.deferred = false;
    this.passedOver.delete(node);
    const m = ctx.getTransform?.();
    if (m === undefined || m.b !== 0 || m.c !== 0 || !(m.a > 0) || !(m.d > 0)) {
      return false;
    }
    // The scale the pixels are kept at, and the frame's.
    const keepX = m.a * (step ?? 1);
    const keepY = m.d * (step ?? 1);
    // On screen now, so the frame draws it: what was being drawn ahead is moot.
    if (this.pending.size > 0) {
      this.dropPending(node);
    }
    let entry = this.entries.get(node);
    if (entry !== undefined && keepsPicture(node)) {
      // Copied as it was kept, where it was kept: nothing beneath it is
      // drawn, at any scale, whatever its size or its churn would decide.
      entry.used = this.frame;
      if (copy) {
        this.copy(
          ctx,
          entry,
          m,
          m.a * (rec.x + entry.left) + m.e,
          m.d * (rec.y + entry.top) + m.f,
          keptCut(entry, rec)
        );
      }
      return true;
    }
    // Drawn directly for `DIRECT_FRAMES` frames or `DIRECT_MS`, whichever ends first, and a
    // frame asked for then. Counted in frames alone, a board that went still kept it direct, and stale, for good.
    if (entry !== undefined && entry.directUntil > this.frame && this.clock() < entry.directUntilMs) {
      entry.used = this.frame;
      this.stats.direct++;
      this.want(entry.directUntilMs, node);
      return false;
    }
    const { left, top, width, height } = areaOf(rec);
    if (!this.fits(width, height, keepX, keepY, !copy)) {
      // What it kept at a smaller scale stays, to be stretched when the
      // zoom comes back out: drawn anew, every frame it holds would be
      // drawn on one step.
      if (entry !== undefined) {
        entry.used = this.frame;
      }
      this.stats.direct++;
      return false;
    }
    // Where the area's corner lands on the frame, in device pixels.
    const x = m.a * (rec.x + left) + m.e;
    const y = m.d * (rec.y + top) + m.f;
    // Out of date in part only: those parts are drawn again, if they are
    // few and the rest still holds (same area, same scale).
    let parts: KeptPart[] | null = null;
    if (entry !== undefined && entry.damage !== null && !entry.stale) {
      parts = this.partsOf(entry, keepX, keepY, rec.x + left, rec.y + top, left, top, width, height);
      if (parts === null) {
        entry.stale = true;
      }
    }
    const changed =
      entry === undefined ||
      entry.stale ||
      entry.width !== width ||
      entry.height !== height ||
      entry.left !== left ||
      entry.top !== top;
    if (changed) {
      if (entry !== undefined) {
        // Out of date within a few frames of the last time, often: a
        // subtree that changes as fast as it is drawn.
        entry.churn = this.frame - entry.changedAt <= CHURN_FRAMES ? entry.churn + 1 : 0;
        if (entry.churn >= CHURN_LIMIT) {
          entry.churn = 0;
          entry.directUntil = this.frame + DIRECT_FRAMES;
          entry.directUntilMs = this.clock() + DIRECT_MS;
          this.want(entry.directUntilMs, node);
          entry.used = this.frame;
          this.stats.direct++;
          return false;
        }
      }
      const pixels = (Math.ceil(width * keepX) + 1) * (Math.ceil(height * keepY) + 1);
      if (budget !== 'none' && !this.mayDraw(budget, pixels, entry?.cost ?? 0)) {
        this.want(now + 1, node);
        if (entry !== undefined) {
          entry.used = this.frame;
          return true;
        }
        this.deferred = true;
        return false;
      }
      const started = this.clock();
      const drawn = this.redraw(
        node,
        entry,
        keepX,
        keepY,
        x,
        y,
        rec.x + left,
        rec.y + top,
        left,
        top,
        width,
        height,
        paint
      );
      if (budget !== 'none') {
        this.spent += pixels;
        this.spentMs += this.clock() - started;
      }
      if (drawn === null) {
        this.stats.direct++;
        return false;
      }
      drawn.changedAt = this.frame;
      entry = drawn;
    } else if (parts !== null) {
      const started = this.clock();
      this.repair(entry!, parts, rec.x + left, rec.y + top, paint);
      for (const part of parts) {
        this.spent += part.width * part.height;
      }
      this.spentMs += this.clock() - started;
    } else if (
      step === undefined
        ? !sameScale(entry!.scaleX, keepX) || !sameScale(entry!.scaleY, keepY)
        : !sameStep(entry!.scaleX, keepX) || !sameStep(entry!.scaleY, keepY)
    ) {
      const shrink = !copy && step !== undefined;
      entry = this.resharpen(
        node,
        entry!,
        keepX,
        keepY,
        m.a,
        m.d,
        x,
        y,
        rec.x + left,
        rec.y + top,
        now,
        paint,
        shrink,
        send
      );
    }
    const raster = entry!;
    raster.used = this.frame;
    if (copy) {
      this.copy(ctx, raster, m, x, y);
    }
    return true;
  }

  /** Copies kept pixels onto the frame with their area's corner at device (`x`, `y`), stretched to the frame's scale. */
  private copy(
    ctx: Canvas2DContext,
    raster: Raster,
    m: { readonly a: number; readonly d: number },
    x: number,
    y: number,
    /** What of it shows, from its pixels' corner (\`keptCut\`); null for all of it. */
    cut: { readonly width: number; readonly height: number } | null = null
  ): void {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (cut !== null) {
      ctx.beginPath();
      ctx.rect(
        x - raster.fractionX * (m.a / raster.scaleX),
        y - raster.fractionY * (m.d / raster.scaleY),
        cut.width * m.a,
        cut.height * m.d
      );
      ctx.clip();
    }
    if (sameScale(raster.scaleX, m.a) && sameScale(raster.scaleY, m.d)) {
      // One pixel to one, on whole device pixels: the pixels a direct
      // draw at the fraction they were kept at would have made, moved by
      // under half a pixel at most.
      ctx.drawImage(
        raster.host as unknown as OffscreenCanvas,
        Math.round(x - raster.fractionX),
        Math.round(y - raster.fractionY),
        raster.canvasWidth,
        raster.canvasHeight
      );
    } else {
      const stretchX = m.a / raster.scaleX;
      const stretchY = m.d / raster.scaleY;
      ctx.drawImage(
        raster.host as unknown as OffscreenCanvas,
        x - raster.fractionX * stretchX,
        y - raster.fractionY * stretchY,
        raster.canvasWidth * stretchX,
        raster.canvasHeight * stretchY
      );
    }
    ctx.restore();
    this.stats.copied++;
  }

  /**
   * Between frames: draws a subtree that has nothing kept yet into the
   * cache at a scale, the node's corner at device (`x`, `y`), so that the
   * frame it comes into view in copies it rather than walking it. False
   * when it has something kept, would not be kept (see `draw`), or would
   * take the cache past `AHEAD_PIXELS`: drawn ahead, nothing is let go
   * to make room.
   */
  prepare(
    node: UiNode,
    rec: LayoutRecord,
    scale: number,
    x: number,
    y: number,
    paint: (target: Canvas2DContext, width: number, height: number) => boolean
  ): boolean {
    if (this.entries.has(node) || !(scale > 0)) {
      return false;
    }
    const { left, top, width, height } = areaOf(rec);
    if (!this.fits(width, height, scale, scale)) {
      return false;
    }
    const pixels = (Math.ceil(width * scale) + 1) * (Math.ceil(height * scale) + 1);
    if (this.pixels + pixels > AHEAD_PIXELS) {
      return false;
    }
    const drawn = this.redraw(
      node,
      undefined,
      scale,
      scale,
      x + scale * left,
      y + scale * top,
      rec.x + left,
      rec.y + top,
      left,
      top,
      width,
      height,
      paint
    );
    if (drawn === null) {
      return false;
    }
    drawn.used = this.frame;
    drawn.changedAt = this.frame;
    return true;
  }

  /** What is kept for a node, for a surface's layer to show; undefined when nothing is. */
  /**
   * Lets go of what is kept for a node, so no frame can show it again:
   * something in it now lifts out of it (\`setMotionLift\`), and the kept
   * pixels have it baked in. Kept again from the next draw, without it.
   */
  forget(node: UiNode): void {
    const entry = this.entries.get(node);
    if (entry !== undefined) {
      this.drop(node, entry);
    }
  }

  keptFor(node: UiNode): KeptRaster | undefined {
    return this.entries.get(node);
  }

  /**
   * A copy of the pixels kept for a node, when they show its subtree as
   * it is now: a bitmap of its own, which the cache's later draws do not
   * touch, and where it lies in the node's layout coordinates. Null when
   * nothing current is kept, or where a canvas cannot be turned into a
   * bitmap.
   */
  pictureOf(node: UiNode): UiKeptPicture | null {
    const entry = this.entries.get(node);
    if (entry === undefined || entry.version === 0 || entry.stale) {
      return null;
    }
    const copy = this.createCanvas(entry.canvasWidth, entry.canvasHeight) as
      | (CanvasHost & { transferToImageBitmap?: () => ImageBitmap })
      | null;
    const ctx = copy?.getContext('2d', OFFSCREEN_RASTER);
    if (copy === null || ctx === null || ctx === undefined || typeof copy.transferToImageBitmap !== 'function') {
      return null;
    }
    ctx.drawImage(entry.host as unknown as CanvasImageSource, 0, 0);
    return {
      bitmap: copy.transferToImageBitmap(),
      x: entry.left - entry.fractionX / entry.scaleX,
      y: entry.top - entry.fractionY / entry.scaleY,
      width: entry.canvasWidth / entry.scaleX,
      height: entry.canvasHeight / entry.scaleY
    };
  }

  /** How many times the node's pixels were drawn, when they show its subtree as it is now. */
  currentVersion(node: UiNode): number | undefined {
    const entry = this.entries.get(node);
    return entry !== undefined && entry.version > 0 && !entry.stale ? entry.version : undefined;
  }

  /**
   * The nodes with a `pictureListener` whose pixels were let go since the
   * last call. One drawn again in the same frame would otherwise read as only out of date.
   */
  takeLost(): ReadonlySet<UiNode> {
    if (this.lost.size === 0) {
      return this.lost;
    }
    const lost = new Set(this.lost);
    this.lost.clear();
    return lost;
  }

  /**
   * A number that moves whenever what \`currentVersion\` or \`has\` answers
   * for any node may have: a reader that asks each of many nodes after
   * each frame (\`pictureListener\`) asks none on a frame that left it,
   * and a board of hundreds of frames under an animating overlay was asked
   * of each on every frame of it. Shared by the caches of a thread, so it
   * may move for another's.
   */
  get revision(): number {
    return keptRevision;
  }

  /** Whether the node has pixels kept, up to date or not. */
  has(node: UiNode): boolean {
    return this.entries.has(node);
  }

  /**
   * Whether a subtree's area, at a scale, may be kept. Larger than the
   * frame, most of it is off screen, which a direct draw culls; and what
   * it would hold is drawn again at every step of the zoom that made it
   * so large.
   */
  private fits(width: number, height: number, scaleX: number, scaleY: number, unbounded = false): boolean {
    if (!(width > 0) || !(height > 0)) {
      return false;
    }
    const canvasWidth = Math.ceil(width * scaleX) + 1;
    const canvasHeight = Math.ceil(height * scaleY) + 1;
    const pixels = canvasWidth * canvasHeight;
    return (
      canvasWidth <= MAX_SIDE &&
      canvasHeight <= MAX_SIDE &&
      pixels <= MAX_RASTER_PIXELS &&
      (unbounded || pixels <= this.surfacePixels)
    );
  }

  /**
   * A subtree kept at another scale than it is to be (\`scaleX\`, \`scaleY\`):
   * stretched while the scale it is drawn at (\`drawnX\`, \`drawnY\`) is
   * moving, drawn again once it has settled or when it is stretched too
   * far, as the frame's budget allows. Smaller than what is kept, it is
   * shrunk from those pixels rather than walked again (\`derive\`).
   */
  private resharpen(
    node: UiNode,
    entry: Raster,
    scaleX: number,
    scaleY: number,
    drawnX: number,
    drawnY: number,
    x: number,
    y: number,
    cornerX: number,
    cornerY: number,
    now: number,
    paint: (target: Canvas2DContext, width: number, height: number) => boolean,
    /**
     * Whether smaller pixels may be shrunk from those kept: for a layer,
     * which the page samples. Copied onto the frame a pixel to a pixel,
     * a subtree is walked again, as sharp as a direct draw.
     */
    shrink: boolean,
    /** Once settled, waits for \`sharpenWaiting\`, which calls this when it is drawn; see \`draw\`. */
    send?: () => void,
    /** Settled, whether it is drawn whatever the frame has spent: the first is, so each frame sharpens one. */
    first = this.spent === 0
  ): Raster {
    // Settled by the scale it is drawn at: a zoom that moves on inside
    // one step is still moving.
    if (entry.seenX !== drawnX || entry.seenY !== drawnY) {
      entry.seenX = drawnX;
      entry.seenY = drawnY;
      entry.seenAt = now;
    }
    const stretch = Math.max(
      drawnX / entry.scaleX,
      drawnY / entry.scaleY,
      entry.scaleX / drawnX,
      entry.scaleY / drawnY
    );
    const settled = now - entry.seenAt >= this.settleMs;
    if (settled && send !== undefined) {
      this.waiting.push({
        node,
        x: x + (entry.width * drawnX) / 2,
        y: y + (entry.height * drawnY) / 2,
        retryAt: now + 1,
        sharpen: first => {
          const { version } = entry;
          this.resharpen(
            node,
            entry,
            scaleX,
            scaleY,
            drawnX,
            drawnY,
            x,
            y,
            cornerX,
            cornerY,
            now,
            paint,
            shrink,
            undefined,
            first
          );
          if (entry.version === version) {
            // Not drawn: for the frame's budget, which asks for it again, or for want of room, which does not.
            return this.wantedNodes.has(node) ? 'full' : 'kept';
          }
          // Sent within the same time: an engine that puts off a canvas's drawing (Chromium, for a shrink) does it
          // as the pixels are copied out.
          const started = this.clock();
          send();
          this.spentMs += this.clock() - started;
          return 'drawn';
        }
      });
      return entry;
    }
    // Counted in pixels and in the time its walk took the last time.
    // An engine that defers a canvas's drawing (WebKit) does it when the
    // copy reaches the frame, so the pixels stand for that part; the
    // walk is what a dense frame costs whatever its size, and zoomed
    // out, thirty of them fit a pixel budget and take a second. Settled,
    // the zoom has stopped and a long frame is not seen, so a frame's
    // worth at a time, and at least one; while it moves, only a little,
    // since one dropped frame is a stutter, and the rest is stretched
    // until it settles.
    const pixels = (Math.ceil(entry.width * scaleX) + 1) * (Math.ceil(entry.height * scaleY) + 1);
    const shrinks = shrink && this.mayDerive(entry, scaleX, scaleY);
    if (
      shrinks &&
      (settled ? first || this.spentMs < SETTLED_MS : stretch > MAX_STRETCH) &&
      this.spent + pixels <= SETTLED_PIXELS
    ) {
      const started = this.clock();
      if (this.derive(entry, scaleX, scaleY, x, y)) {
        this.spent += pixels;
        this.spentMs += this.clock() - started;
        return entry;
      }
    }
    const sharpen = settled
      ? first || (this.spent + pixels <= SETTLED_PIXELS && this.spentMs + entry.cost <= SETTLED_MS)
      : stretch > MAX_STRETCH && this.spent + pixels <= MOVING_PIXELS && this.spentMs + entry.cost <= MOVING_MS;
    if (sharpen) {
      const started = this.clock();
      const drawn = this.redraw(
        node,
        entry,
        scaleX,
        scaleY,
        x,
        y,
        cornerX,
        cornerY,
        entry.left,
        entry.top,
        entry.width,
        entry.height,
        paint
      );
      this.spentMs += this.clock() - started;
      if (drawn !== null) {
        this.spent += pixels;
        return drawn;
      }
      return this.entries.get(node) ?? entry;
    }
    // Not yet, or not this frame: asked for when it will be.
    this.want(settled ? now + 1 : entry.seenAt + this.settleMs, node);
    return entry;
  }

  /**
   * Draws the settled layers a surface's walk met sharp at their scale,
   * those nearest (\`x\`, \`y\`) first, in device pixels: the middle of the
   * view. As many as the frame's budget takes, one at least; the rest
   * show what they have, and another frame is asked for them.
   *
   * **Why after the walk.** Drawn as the walk met them, they came in the
   * order of the tree, a board's corner before its middle, and took the
   * frame's budget from a layer further on whose content had changed.
   */
  sharpenWaiting(x: number, y: number): void {
    if (this.waiting.length === 0) {
      return;
    }
    const waiting = this.waiting.splice(0);
    const away = (each: WaitingLayer): number => (each.x - x) ** 2 + (each.y - y) ** 2;
    waiting.sort((a, b) => away(a) - away(b));
    let first = true;
    for (const [index, each] of waiting.entries()) {
      const sharpened = each.sharpen(first);
      if (sharpened === 'full') {
        // None further out goes before it. Each waits for itself: it may change, and be drawn, on a frame that
        // does not reach them.
        for (const { node, retryAt } of waiting.slice(index)) {
          this.want(retryAt, node);
        }
        return;
      }
      first &&= sharpened === 'kept';
    }
  }

  /** Whether a layer drawn anew still fits the frame: always the first, then by what the frame has spent. */
  private mayDraw(budget: LayerBudget, pixels: number, cost: number): boolean {
    if (this.spent === 0) {
      return true;
    }
    const ms = budget === 'visible' ? SETTLED_MS : MOVING_MS;
    return this.spentMs + cost <= ms && this.spent + pixels <= SETTLED_PIXELS;
  }

  /**
   * Whether kept pixels may be shrunk to a smaller scale rather than the
   * subtree walked again: they are up to date and larger on both axes,
   * with no part waiting to be drawn again (\`repair\`), and not themselves
   * shrunk from others more than \`MAX_DERIVED\` times running, unless by
   * an octave or more, where averaging the pixels leaves what an earlier
   * shrink softened sharp again.
   */
  private mayDerive(entry: Raster, scaleX: number, scaleY: number): boolean {
    if (
      entry.stale ||
      entry.damage !== null ||
      !(scaleX < entry.scaleX) ||
      !(scaleY < entry.scaleY) ||
      !this.canDerive
    ) {
      return false;
    }
    return entry.derived < MAX_DERIVED || (2 * scaleX <= entry.scaleX && 2 * scaleY <= entry.scaleY);
  }

  /**
   * Kept pixels shrunk to a smaller scale, the area's corner at device
   * (\`x\`, \`y\`): a first level of detail. Zoomed out, a board's frames are
   * what they were, smaller, and walking each again to say so was most
   * of what a zoom out's settling cost; a copy averages them down in a
   * fraction of it. Into a canvas of its own, which then takes the old
   * one's place. False when no canvas could be had.
   */
  private derive(entry: Raster, scaleX: number, scaleY: number, x: number, y: number): boolean {
    const canvasWidth = Math.ceil(entry.width * scaleX) + 1;
    const canvasHeight = Math.ceil(entry.height * scaleY) + 1;
    const host = this.createCanvas(canvasWidth, canvasHeight);
    const raw = host?.getContext('2d', OFFSCREEN_RASTER) as
      | (Canvas2DContext & {
          imageSmoothingEnabled?: boolean;
          imageSmoothingQuality?: string;
        })
      | null
      | undefined;
    if (host === null || raw === null || raw === undefined || typeof raw.drawImage !== 'function') {
      this.canDerive = host === null ? this.canDerive : false;
      return false;
    }
    host.width = canvasWidth;
    host.height = canvasHeight;
    const fractionX = x - Math.floor(x);
    const fractionY = y - Math.floor(y);
    const kx = scaleX / entry.scaleX;
    const ky = scaleY / entry.scaleY;
    const octave = 2 * kx <= 1 && 2 * ky <= 1;
    raw.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in raw) {
      raw.imageSmoothingQuality = 'high';
    }
    // A kept pixel's corner at (fx + (i - fractionX) * k): where the subtree's
    // point it shows lands at the new scale, with the new fraction.
    raw.drawImage(
      entry.host as unknown as OffscreenCanvas,
      fractionX - entry.fractionX * kx,
      fractionY - entry.fractionY * ky,
      entry.canvasWidth * kx,
      entry.canvasHeight * ky
    );
    // The old canvas's pixels are freed with it; shrinking it first frees them now.
    entry.host.width = 0;
    entry.host.height = 0;
    this.pixels += canvasWidth * canvasHeight - entry.canvasWidth * entry.canvasHeight;
    entry.replace(host, raw);
    entry.canvasWidth = canvasWidth;
    entry.canvasHeight = canvasHeight;
    entry.scaleX = scaleX;
    entry.scaleY = scaleY;
    entry.fractionX = fractionX;
    entry.fractionY = fractionY;
    entry.derived = octave ? 1 : entry.derived + 1;
    entry.version++;
    markKept(entry);
    this.stats.derived++;
    return true;
  }

  private want(at: number, node?: UiNode): void {
    this.wanted = this.wanted === undefined ? at : Math.min(this.wanted, at);
    if (node === undefined) {
      this.wantedUnplaced = true;
    } else {
      this.wantedNodes.add(node);
    }
  }

  /**
   * Draws the subtree into the node's canvas at a scale, its area's
   * corner at (`cornerX`, `cornerY`) in layout pixels, with the
   * fraction of a device pixel its corner lands on, so a copy at that
   * scale is the direct draw's pixels. Null when no canvas could be had,
   * or when what `paint` drew may not be kept; the entry then draws
   * directly for a while, and this frame copies what was drawn.
   */
  private redraw(
    node: UiNode,
    previous: Raster | undefined,
    scaleX: number,
    scaleY: number,
    x: number,
    y: number,
    cornerX: number,
    cornerY: number,
    left: number,
    top: number,
    width: number,
    height: number,
    paint: (target: Canvas2DContext, width: number, height: number) => boolean
  ): Raster | null {
    const canvasWidth = Math.ceil(width * scaleX) + 1;
    const canvasHeight = Math.ceil(height * scaleY) + 1;
    let entry = previous;
    if (entry !== undefined) {
      // Not the least recently drawn while room is made for it.
      entry.used = this.frame;
    }
    let sized = false;
    if (entry === undefined || entry.canvasWidth !== canvasWidth || entry.canvasHeight !== canvasHeight) {
      sized = true;
      const growth = canvasWidth * canvasHeight - (entry === undefined ? 0 : entry.canvasWidth * entry.canvasHeight);
      if (!this.make(growth)) {
        return null;
      }
      if (entry === undefined) {
        const host = this.createCanvas(canvasWidth, canvasHeight);
        const raw = host?.getContext('2d', OFFSCREEN_RASTER) as Canvas2DContext | null | undefined;
        if (host === null || raw === null || raw === undefined) {
          return null;
        }
        entry = new Raster(host, raw);
        this.entries.set(node, entry);
        keptRevision++;
      }
      // Sizing a canvas clears it, and frees what it held beyond the new size.
      entry.host.width = canvasWidth;
      entry.host.height = canvasHeight;
      this.pixels += growth;
      entry.canvasWidth = canvasWidth;
      entry.canvasHeight = canvasHeight;
    }
    // Before it is cleared: what a draw that threw left saved on it is
    // restored, so the clear is not clipped (see `PreciseContext.reset`).
    const target = entry.ctx.reset(entry.raw);
    if (!sized) {
      entry.raw.setTransform(1, 0, 0, 1, 0, 0);
      entry.raw.clearRect(0, 0, canvasWidth, canvasHeight);
    }
    const fractionX = x - Math.floor(x);
    const fractionY = y - Math.floor(y);
    // `paint` draws in layout coordinates; the area's corner lands on
    // the canvas's, at the fraction it lands at on the frame.
    target.setTransform(scaleX, 0, 0, scaleY, fractionX - scaleX * cornerX, fractionY - scaleY * cornerY);
    target.globalAlpha = 1;
    const started = this.clock();
    const kept = paint(target, canvasWidth, canvasHeight);
    entry.cost = this.clock() - started;
    entry.scaleX = entry.seenX = scaleX;
    entry.scaleY = entry.seenY = scaleY;
    entry.fractionX = fractionX;
    entry.fractionY = fractionY;
    entry.left = left;
    entry.top = top;
    entry.width = width;
    entry.height = height;
    entry.stale = false;
    entry.derived = 0;
    entry.damage = null;
    entry.version++;
    markKept(entry);
    this.stats.drawn++;
    if (!kept) {
      this.declined(entry, node);
    } else {
      entry.declines = 0;
    }
    return entry;
  }

  /**
   * The parts of a kept canvas its damage (\`beginFrame\`) puts out of
   * date, in its pixels, grouped so that no two overlap: none when none
   * of it shows. Null when it is to be drawn whole: the area or the scale
   * it is to be kept at moved, or the parts would cover most of it.
   */
  private partsOf(
    entry: Raster,
    scaleX: number,
    scaleY: number,
    cornerX: number,
    cornerY: number,
    left: number,
    top: number,
    width: number,
    height: number
  ): KeptPart[] | null {
    if (
      !sameScale(entry.scaleX, scaleX) ||
      !sameScale(entry.scaleY, scaleY) ||
      entry.left !== left ||
      entry.top !== top ||
      entry.width !== width ||
      entry.height !== height
    ) {
      return null;
    }
    const rects: KeptPart[] = [];
    for (const box of entry.damage!) {
      // Out to whole pixels, and one more each side for what antialiasing reaches.
      const x0 = Math.max(0, Math.floor(entry.fractionX + entry.scaleX * (box.left - cornerX)) - 1);
      const y0 = Math.max(0, Math.floor(entry.fractionY + entry.scaleY * (box.top - cornerY)) - 1);
      const x1 = Math.min(entry.canvasWidth, Math.ceil(entry.fractionX + entry.scaleX * (box.right - cornerX)) + 1);
      const y1 = Math.min(entry.canvasHeight, Math.ceil(entry.fractionY + entry.scaleY * (box.bottom - cornerY)) + 1);
      if (x1 > x0 && y1 > y0) {
        rects.push({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
      }
    }
    if (rects.length === 0) {
      return rects;
    }
    // Each group is one walk and one part sent; their boxes never overlap.
    const parts = damageGroups(rects, REPAIR_REACH).map(group => boundingRect(group));
    let area = 0;
    for (const part of parts) {
      area += part.width * part.height;
    }
    return area > entry.canvasWidth * entry.canvasHeight * REPAIR_MOST ? null : parts;
  }

  /**
   * Draws again the parts of a kept subtree its changes put out of date,
   * each cleared and walked culled to it at the scale and fraction the
   * rest was drawn at, so its pixels are the ones a whole draw makes. A
   * character typed into a Mockz frame drew the frame again, every pixel,
   * and the page took the whole of it again; now its line. What it drew
   * is \`partsSince\` the version before, for a surface's layer to send alone.
   */
  private repair(
    entry: Raster,
    parts: readonly KeptPart[],
    cornerX: number,
    cornerY: number,
    paint: KeptPainter
  ): void {
    entry.damage = null;
    entry.used = this.frame;
    if (parts.length === 0) {
      return;
    }
    const target = entry.ctx.reset(entry.raw);
    let kept = true;
    for (const part of parts) {
      entry.raw.setTransform(1, 0, 0, 1, 0, 0);
      entry.raw.clearRect(part.x, part.y, part.width, part.height);
      target.save();
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.beginPath();
      target.rect(part.x, part.y, part.width, part.height);
      target.clip();
      target.setTransform(
        entry.scaleX,
        0,
        0,
        entry.scaleY,
        entry.fractionX - entry.scaleX * cornerX,
        entry.fractionY - entry.scaleY * cornerY
      );
      target.globalAlpha = 1;
      try {
        // In layout pixels, one spare each side, as a band drawn ahead.
        const box = {
          left: cornerX + (part.x - entry.fractionX) / entry.scaleX - 1,
          top: cornerY + (part.y - entry.fractionY) / entry.scaleY - 1,
          right: cornerX + (part.x + part.width - entry.fractionX) / entry.scaleX + 1,
          bottom: cornerY + (part.y + part.height - entry.fractionY) / entry.scaleY + 1
        };
        kept = paint(target, entry.canvasWidth, entry.canvasHeight, box) && kept;
      } finally {
        target.restore();
      }
      this.repairs.pixels += part.width * part.height;
    }
    this.repairs.count++;
    entry.version++;
    entry.partsOf = entry.version;
    entry.parts = parts;
    markKept(entry);
    if (!kept) {
      // Something in it now follows the clock or lifts out of it: as \`redraw\` does.
      this.declined(entry);
    }
  }

  /**
   * What it drew cannot be kept (something in it follows the clock, a
   * playing video say, or lifts out of it): drawn directly for a while,
   * then kept again if it can be. Each time running it cannot, the while
   * is twice as long, up to 8 s (\`DECLINE_DOUBLINGS\`): a frame with a video
   * playing was drawn whole and sent to the page every second, for
   * nothing, and its layer taken off the page again.
   */
  private declined(entry: Raster, node?: UiNode): void {
    const times = Math.pow(2, Math.min(entry.declines, DECLINE_DOUBLINGS));
    entry.declines++;
    entry.directUntil = this.frame + DIRECT_FRAMES * times;
    entry.directUntilMs = this.clock() + DIRECT_MS * times;
    this.want(entry.directUntilMs, node);
    entry.stale = true;
  }

  /** Makes room for `needed` more pixels, letting go of what was drawn least recently; false when it cannot. */
  private make(needed: number): boolean {
    if (this.pixels + needed <= MAX_PIXELS) {
      return true;
    }
    const byAge = [...this.entries].sort((a, b) => a[1].used - b[1].used);
    for (const [node, entry] of byAge) {
      if (this.pixels + needed <= MAX_PIXELS || entry.used === this.frame) {
        break;
      }
      this.drop(node, entry);
    }
    return this.pixels + needed <= MAX_PIXELS;
  }

  private drop(node: UiNode, entry: Raster): void {
    this.entries.delete(node);
    keptRevision++;
    this.onDrop?.(node);
    if (node.properties.get('pictureListener') !== undefined) {
      this.lost.add(node);
    }
    this.pixels -= entry.canvasWidth * entry.canvasHeight;
    // A canvas's pixels are freed with it; shrinking it first frees them now.
    entry.host.width = 0;
    entry.host.height = 0;
  }
}

/** A surface's layer whose zoom has settled, to be drawn sharp after the walk; see \`RasterCache.sharpenWaiting\`. */
interface WaitingLayer {
  readonly node: UiNode;
  /** The middle of it on the surface, in device pixels. */
  readonly x: number;
  readonly y: number;
  /** When to ask for another frame, if this one has no room for it. */
  readonly retryAt: number;
  /**
   * Draws it and sends it, if it is the \`first\` this frame or fits its
   * budget: \`full\` when it does not fit, \`kept\` when it cannot be drawn
   * at all and shows what it has.
   */
  sharpen(first: boolean): 'drawn' | 'full' | 'kept';
}

/** A subtree being drawn ahead a band at a time; see `RasterCache.prepareInBands`. */
class PendingRaster {
  readonly ctx: PreciseContext;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** The next device row to draw; 0 to start again. */
  row = 0;
  /** What the bands drawn so far took, in milliseconds, and how many rows they drew. */
  cost = 0;
  private rowsDrawn = 0;

  constructor(
    readonly host: CanvasHost,
    readonly raw: Canvas2DContext,
    readonly canvasWidth: number,
    readonly canvasHeight: number,
    readonly scale: number,
    readonly fractionX: number,
    readonly fractionY: number,
    readonly cornerX: number,
    readonly cornerY: number,
    area: { left: number; top: number; width: number; height: number }
  ) {
    this.ctx = new PreciseContext(raw);
    this.left = area.left;
    this.top = area.top;
    this.width = area.width;
    this.height = area.height;
  }

  get scaleX(): number {
    return this.scale;
  }

  get scaleY(): number {
    return this.scale;
  }

  /** How many rows to draw next in `ms`: by what rows have cost so far, else a sixteenth of the whole. */
  rowsFor(ms: number): number {
    const left = this.canvasHeight - this.row;
    if (this.rowsDrawn === 0 || this.cost <= 0) {
      return Math.min(left, Math.max(MIN_BAND_ROWS, Math.ceil(this.canvasHeight / FIRST_BAND_SHARE)));
    }
    const perRow = this.cost / this.rowsDrawn;
    return Math.min(left, Math.max(MIN_BAND_ROWS, Math.floor(ms / perRow)));
  }

  spend(ms: number, rows: number): void {
    this.cost += ms;
    this.rowsDrawn += rows;
  }
}

/** What a surface's layer reads of a kept subtree: its pixels, and where and at what scale they were drawn. */
/** How much of a frame drawing a surface's layer anew may take; `none` for a subtree copied onto the frame. */
export type LayerBudget = 'none' | 'visible' | 'near';

export interface KeptRaster {
  readonly host: CanvasHost;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly fractionX: number;
  readonly fractionY: number;
  readonly left: number;
  readonly top: number;
  /** The area drawn, in layout pixels, from (\`left\`, \`top\`) off the node's corner. */
  readonly width: number;
  readonly height: number;
  /** Counts the times it was drawn: a layer sends its pixels again when this moves. */
  readonly version: number;
  /**
   * The parts that changed from \`version\` − 1 to \`version\` when only
   * they were drawn again (\`RasterCache.repair\`), for a layer that holds
   * \`version\` − 1 to send alone; null when it was drawn whole, or since.
   */
  partsSince(version: number): readonly KeptPart[] | null;
}

/** One subtree as pixels, and what they were drawn for. */
class Raster implements KeptRaster {
  ctx: PreciseContext;
  canvasWidth = 0;
  canvasHeight = 0;
  /** The device scale it was drawn at, and the fraction of a pixel its corner sat at. */
  scaleX = 0;
  scaleY = 0;
  fractionX = 0;
  fractionY = 0;
  /** The area kept, from the node's corner, in layout pixels. */
  left = 0;
  top = 0;
  width = 0;
  height = 0;
  /** The scale it was last drawn at on the frame, and since when. */
  seenX = 0;
  seenY = 0;
  seenAt = 0;
  private isStale = false;
  used = 0;
  changedAt = 0;
  churn = 0;
  /** How many times running what it drew could not be kept (\`RasterCache.declined\`). */
  declines = 0;
  directUntil = 0;
  /** When, on the cache's clock, it is drawn directly no longer, whatever the frames. */
  directUntilMs = 0;
  /** How long its subtree's walk took the last time it was drawn, in milliseconds. */
  cost = 0;
  private drawnVersion = 0;
  /** Where the frames since it was last drawn changed it, in layout pixels (\`RasterCache.beginFrame\`); null for nowhere. */
  damage: KeptBox[] | null = null;
  /** What its last repair drew, and the version it made; see \`KeptRaster.partsSince\`. */
  parts: readonly KeptPart[] | null = null;
  partsOf = -1;
  /** How many times running its pixels were shrunk from those it had rather than walked (\`RasterCache.derive\`); 0 when walked. */
  derived = 0;

  constructor(
    public host: CanvasHost,
    public raw: Canvas2DContext
  ) {
    this.ctx = new PreciseContext(raw);
  }

  /** Whether its pixels no longer show its subtree as it is. Set, it moves \`keptRevision\`. */
  get stale(): boolean {
    return this.isStale;
  }

  set stale(stale: boolean) {
    if (stale !== this.isStale) {
      this.isStale = stale;
      keptRevision++;
    }
  }

  /** Moved each time it is drawn; see \`RasterCache.currentVersion\`. Set, it moves \`keptRevision\`. */
  get version(): number {
    return this.drawnVersion;
  }

  set version(version: number) {
    this.drawnVersion = version;
    keptRevision++;
  }

  partsSince(version: number): readonly KeptPart[] | null {
    return this.partsOf === this.version && version === this.version - 1 ? this.parts : null;
  }

  /** Takes another canvas in place of its own, which the caller has let go of. */
  replace(host: CanvasHost, raw: Canvas2DContext): void {
    this.host = host;
    this.raw = raw;
    this.ctx = new PreciseContext(raw);
  }
}

/**
 * One nearly clear pixel in the canvas's spare
 * bottom-right corner, past the area anything paints, so a canvas a
 * browser emptied behind the page's back can be told from one that kept
 * its pixels. At an alpha of 1/255 it does not show when copied.
 *
 * Filled, not put: `putImageData` waits for the canvas's drawing so far
 * to be done before it writes, which for a kept frame of text took about
 * a millisecond, every time one was drawn (107 ms of a board's pan, all of
 * it here). A fill is queued behind the drawing like any other.
 */
function markKept(entry: Raster): void {
  const raw = entry.raw as Canvas2DContext & { filter?: string; globalCompositeOperation?: string };
  if (entry.canvasWidth < 1 || entry.canvasHeight < 1) {
    return;
  }
  // Past any transform, blend or shadow the paint left set; a clip it
  // left would keep the marker out, which only checks the canvas less
  // well later (`stillKept` reads it blank), never a frame lost.
  raw.save();
  try {
    raw.setTransform(1, 0, 0, 1, 0, 0);
    raw.globalAlpha = 1;
    if (raw.globalCompositeOperation !== undefined) {
      raw.globalCompositeOperation = 'source-over';
    }
    raw.shadowColor = 'transparent';
    if (raw.filter !== undefined) {
      raw.filter = 'none';
    }
    raw.fillStyle = MARKER;
    raw.fillRect(entry.canvasWidth - 1, entry.canvasHeight - 1, 1, 1);
  } catch {
    // As above.
  } finally {
    raw.restore();
  }
}

/** White at an alpha of 1/255: what `markKept` leaves, read back as an alpha above none. */
const MARKER = '#ffffff01';

/** Whether a kept canvas still holds what was drawn: its context alive and its marker there. */
function stillKept(entry: Raster): boolean {
  const raw = entry.raw as Canvas2DContext & {
    isContextLost?: () => boolean;
    getImageData?: (x: number, y: number, w: number, h: number) => { data: ArrayLike<number> };
  };
  if (raw.isContextLost?.() === true || typeof raw.getImageData !== 'function') {
    return false;
  }
  try {
    return (raw.getImageData(entry.canvasWidth - 1, entry.canvasHeight - 1, 1, 1)?.data?.[3] ?? 0) > 0;
  } catch {
    return false;
  }
}

/**
 * How much of what is kept of a node shows now that its area is
 * smaller than the one it was drawn for, in layout pixels from the kept
 * pixels' top left corner; null when its area is no smaller, and all of
 * it shows. Pixels kept on purpose (\`keepPicture\`) are kept whatever
 * the node's size, and an out-of-date layer that waits to be drawn again
 * shows what it kept meanwhile: drawn whole, a tall picture kept of a box
 * made short again lay over what was laid out below it.
 */
export function keptCut(kept: KeptRaster, rec: LayoutRecord): { width: number; height: number } | null {
  const area = areaOf(rec);
  const right = area.left + area.width;
  const bottom = area.top + area.height;
  if (right >= kept.left + kept.width - CUT_SLACK && bottom >= kept.top + kept.height - CUT_SLACK) {
    return null;
  }
  const fromX = kept.left - kept.fractionX / kept.scaleX;
  const fromY = kept.top - kept.fractionY / kept.scaleY;
  return {
    width: Math.max(0, Math.min(right - fromX, kept.canvasWidth / kept.scaleX)),
    height: Math.max(0, Math.min(bottom - fromY, kept.canvasHeight / kept.scaleY))
  };
}

/** Layout pixels an area may lose to rounding before what is kept of it is cut (\`keptCut\`). */
const CUT_SLACK = 0.5;

/** The area a subtree may paint, from the node's corner, with a pixel spare for antialiasing past it. */
function areaOf(rec: LayoutRecord): { left: number; top: number; width: number; height: number } {
  return {
    left: rec.extentMinX - rec.x - SPARE,
    top: rec.extentMinY - rec.y - SPARE,
    width: rec.extentMaxX - rec.extentMinX + 2 * SPARE,
    height: rec.extentMaxY - rec.extentMinY + 2 * SPARE
  };
}

/**
 * Whether pixels kept at one scale are the frame's at another. Drawn
 * ahead, a subtree's scale comes from its box on screen, which rounds
 * apart from the frame's transform in the last bits; taken for another
 * scale, it would be drawn again once the camera had settled.
 */
function sameScale(kept: number, drawn: number): boolean {
  return Math.abs(kept - drawn) <= drawn * 1e-9;
}

/**
 * The scale a surface's layers and tiles are kept at once a zoom settles
 * at \`scale\`: the nearest of \`STEPS_PER_OCTAVE\` steps an octave, counted
 * from \`unit\`, the scale of a zoom of 1, which is always a step itself.
 *
 * A board's zoom settles wherever a pinch or a wheel leaves it, and
 * kept at that exact scale, every frame on screen and every tile was drawn
 * again at each settle: a zoom in small steps drew the board again on
 * each, which saturated the worker. In steps, a settle in the step the
 * pixels were kept at draws nothing. The page shows them at most an
 * eighth of an octave larger or smaller than they were drawn, sampled
 * from their own pixels, not a softer mipmap (\`SurfaceHost\`), which
 * leaves text sharp.
 */
export function settledStep(scale: number, unit: number): number {
  // While it moves; once it rests, a surface's pixels are drawn at the scale itself (\`REST_MS\`).
  if (!(scale > 0) || !(unit > 0)) {
    return scale;
  }
  const steps = Math.round(Math.log2(scale / unit) * STEPS_PER_OCTAVE);
  return unit * Math.pow(2, steps / STEPS_PER_OCTAVE);
}

/** The steps an octave of zoom a surface's kept pixels are drawn at; see \`settledStep\`. */
export const STEPS_PER_OCTAVE = 4;

/**
 * Marks where a frame's changes put kept subtrees out of date, for
 * \`RasterCache.beginFrame\`: a box for each change inside one, where it
 * paints, and where each moved node was and is; the whole of one when
 * that cannot be said. Moves are read from the scope the layout keeps
 * for the surface's content a subtree lies in (\`LayoutMoves.scopes\`),
 * when it keeps one: a frame that laid out a side panel leaves the whole
 * frame's moves incomplete and a board's own complete.
 */
class KeptDamage {
  private readonly scopeOf = new Map<UiNode, LayoutMoves | undefined>();

  constructor(
    private readonly entries: ReadonlyMap<UiNode, Raster>,
    private readonly moves: LayoutMoves | undefined,
    private readonly geometryMoved: boolean,
    private readonly place: KeptPlacer | undefined
  ) {}

  /** \`node\`, at or under the kept \`kept\`, was dirtied with \`flags\`. */
  changed(entry: Raster, kept: UiNode, node: UiNode, flags: number): void {
    if (entry.stale || (flags & ~DirtyFlags.Semantics) === 0) {
      return;
    }
    const moves = this.movesFor(kept);
    if (this.place === undefined || (this.geometryMoved && moves?.complete !== true)) {
      entry.stale = true;
      return;
    }
    if (node === kept) {
      // Only its children changed, and each one added, taken away or
      // moved is in the moves. Anything else is its own paint, under all.
      if (moves?.complete !== true || (flags & ~(DirtyFlags.Semantics | DirtyFlags.Children)) !== 0) {
        entry.stale = true;
      }
      return;
    }
    this.add(entry, this.place(node, kept));
  }

  /** Each node moved, added or taken away inside a kept subtree: where it was, and where it is. */
  moved(): void {
    const moves = this.moves;
    if (this.place === undefined || moves === undefined) {
      return;
    }
    const lists = moves.complete ? [moves] : [...(moves.scopes?.values() ?? [])].filter(scope => scope.complete);
    for (const list of lists) {
      for (const [node, from] of list.nodes) {
        this.movedIn(node, from, node.parent);
        if (from.parent !== undefined && from.parent !== node.parent) {
          this.movedIn(node, from, from.parent);
        }
      }
    }
  }

  /** A move inside each kept subtree above \`start\`; the kept node's own is its area's, which \`draw\` compares. */
  private movedIn(node: UiNode, from: MovedFrom, start: UiNode | null): void {
    for (let at = start; at !== null; at = at.parent) {
      const entry = this.entries.get(at);
      if (entry === undefined || entry.stale || keepsPicture(at)) {
        continue;
      }
      if (this.movesFor(at)?.complete !== true) {
        entry.stale = true;
        continue;
      }
      if (from.added !== true) {
        this.add(entry, this.place!(node, at, from));
      }
      if (!entry.stale) {
        this.add(entry, this.place!(node, at));
      }
    }
  }

  private add(entry: Raster, box: KeptBox | null | undefined): void {
    if (box === null) {
      entry.stale = true;
    } else if (box !== undefined && box.right > box.left && box.bottom > box.top) {
      const damage = (entry.damage ??= []);
      if (damage.length >= MAX_DAMAGE) {
        entry.stale = true;
      } else {
        damage.push(box);
      }
    }
  }

  /** The moves that hold what happens under a kept node: its surface content's scope, else the whole frame's. */
  private movesFor(kept: UiNode): LayoutMoves | undefined {
    const scopes = this.moves?.scopes;
    if (scopes === undefined || scopes.size === 0) {
      return this.moves;
    }
    if (this.scopeOf.has(kept)) {
      return this.scopeOf.get(kept);
    }
    let found: LayoutMoves | undefined = this.moves;
    for (let at = kept.parent; at !== null; at = at.parent) {
      const scope = scopes.get(at);
      if (scope !== undefined) {
        found = scope;
        break;
      }
    }
    this.scopeOf.set(kept, found);
    return found;
  }
}

/** Boxes of damage a kept subtree collects before it is taken to be out of date whole. */
const MAX_DAMAGE = 64;

/** The share of a kept canvas past which its parts are drawn as a whole: one walk, and one picture sent. */
const REPAIR_MOST = 0.5;

/** Canvas pixels apart under which two parts are drawn and sent as one. */
const REPAIR_REACH = 16;

/** Whether pixels kept at one scale lie in the step of the zoom (\`settledStep\`) another stands for. */
function sameStep(kept: number, step: number): boolean {
  return Math.abs(Math.log2(kept / step)) <= 0.5 / STEPS_PER_OCTAVE + 1e-9;
}

/**
 * How long a surface's zoom holds still, the page no longer moving it,
 * before its layers and tiles are drawn again at the scale it rests at
 * (see \`settledStep\`): past the pauses of a zoom made in steps, so it
 * is done once, when the zoom is done.
 */
export const REST_MS = 500;

/** What an ancestor's dirt can say about how its descendants look. */
const INHERITED = DirtyFlags.Properties | DirtyFlags.Environment;

/** Whether a node shows what it kept whatever is beneath it now; see `keepPicture`. */
function keepsPicture(node: UiNode): boolean {
  return node.properties.get('keepPicture') === true;
}

/** How long a scale must hold before what was kept at another is drawn again, sharp. */
export const SETTLE_MS = 120;

/**
 * How many times running kept pixels are shrunk from those shrunk before
 * by less than an octave, each a little softer, before the subtree is walked again.
 */
const MAX_DERIVED = 2;

/** How far kept pixels are stretched, either way, before they are drawn again mid-zoom. */
const MAX_STRETCH = 3;

/** How many pixels a frame draws again for sharpness while a zoom moves: a phone frame or two. */
const MOVING_PIXELS = 500_000;

/** The same once it has settled: about a screen's worth, and the rest the next frame. */
const SETTLED_PIXELS = 8_000_000;

/** The time a frame's walks may take drawing again for sharpness while a zoom moves: a frame keeps its 60 Hz. */
const MOVING_MS = 4;

/** The same once it has settled: most of a 60 Hz frame, the first one always, and the rest the next frame. */
const SETTLED_MS = 12;

/** The fewest device rows a band drawn ahead has; see `prepareInBands`. */
const MIN_BAND_ROWS = 8;

/** The share of a subtree's rows its first band drawn ahead has, before what rows cost is known. */
const FIRST_BAND_SHARE = 64;

/** Layout pixels kept past the extent on each side, for antialiasing. */
const SPARE = 2;

/** The most one subtree is kept at: 4096², 64 MB. */
const MAX_RASTER_PIXELS = 16_777_216;

/** The longest side a canvas is made with; engines refuse longer. */
const MAX_SIDE = 8192;

/** The most all of them are kept at: 192 MB. */
const MAX_PIXELS = 50_331_648;

/** The most `prepare` fills the cache to, leaving the rest for what the frames draw: 96 MB. */
const AHEAD_PIXELS = MAX_PIXELS / 2;

/**
 * Frames an entry is kept without being drawn: long, since a zoom in
 * culls what a zoom back out shows again, and drawing all of that anew
 * on its way back is the stutter the cache is for. \`MAX_PIXELS\` is
 * what bounds the memory.
 */
const IDLE_FRAMES = 3600;

/** Out of date this many frames apart, `CHURN_LIMIT` times running, and it is drawn directly. */
const CHURN_FRAMES = 3;
const CHURN_LIMIT = 3;

/** How long a subtree that churned, or that cannot be kept, is drawn directly. */
const DIRECT_FRAMES = 60;
/** At most this long, in milliseconds, so a board that goes still draws it kept again. */
const DIRECT_MS = 1000;
/** How many times running a subtree that cannot be kept waits twice as long to be tried again: at most 8 s. */
const DECLINE_DOUBLINGS = 3;
