import { composeLift, poseMatrix, type LiftPose, type SurfaceClip, type SurfaceLiftUpdate } from 'gesso-core';

/** A lift as the page holds it: the worker's last word on it, and its picture. */
interface PageLift {
  update: SurfaceLiftUpdate;
  bitmap: ImageBitmap | null;
}

/**
 * Nodes lifted off the worker's canvas while their transform and opacity
 * move (`setMotionLift` in gesso-core): a menu, a dialog, a scrim coming
 * in or going. The worker draws each once, at rest, and sends the picture
 * with its motion as data; this canvas, over the worker's, moves and fades
 * the picture on the page's own frame, so a busy worker does not stall
 * the motion. It draws in 2D: a few pictures, each one `drawImage` under a
 * transform, which the browser composites on the GPU.
 */
export class LiftCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D | null;
  private readonly lifts = new Map<string, PageLift>();
  private order: readonly string[] = [];
  private frame = 0;
  private shown = false;

  constructor(host: HTMLElement, above: HTMLCanvasElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.insertBefore(this.canvas, above.nextSibling);
    this.context = this.canvas.getContext('2d');
  }

  /** What a worker update says of the lifts. */
  apply(
    lifts: readonly SurfaceLiftUpdate[] | undefined,
    gone: readonly string[] | undefined,
    order: readonly string[] | undefined
  ): void {
    if (lifts === undefined && gone === undefined && order === undefined) {
      return;
    }
    for (const id of gone ?? []) {
      this.lifts.get(id)?.bitmap?.close();
      this.lifts.delete(id);
    }
    for (const update of lifts ?? []) {
      const held = this.lifts.get(update.id);
      if (update.bitmap !== undefined) {
        held?.bitmap?.close();
      }
      this.lifts.set(update.id, {
        update,
        bitmap: update.bitmap ?? (update.color === undefined ? (held?.bitmap ?? null) : null)
      });
    }
    if (order !== undefined) {
      this.order = order;
    }
    this.requestDraw();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    for (const lift of this.lifts.values()) {
      lift.bitmap?.close();
    }
    this.lifts.clear();
    this.canvas.remove();
  }

  private requestDraw(): void {
    if (this.frame !== 0) {
      return;
    }
    this.frame = requestAnimationFrame(time => {
      this.frame = 0;
      if (this.draw(performance.timeOrigin + time)) {
        this.requestDraw();
      }
    });
  }

  /** Draws every lift where its motion has it at `wall` (the wall clock); whether any is still moving. */
  private draw(wall: number): boolean {
    const ctx = this.context;
    if (ctx === null) {
      return false;
    }
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    } else if (this.shown) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
    }
    this.shown = false;
    let moving = false;
    for (const lift of this.inOrder()) {
      const { update, bitmap } = lift;
      const pose = composeLift(update.motion, wall);
      moving ||= pose.moving;
      const alpha = update.opacity * pose.opacity;
      if (!(alpha > 0) || (bitmap === null && update.color === undefined)) {
        continue;
      }
      const clipped = update.clips !== undefined && update.clips.length > 0;
      if (clipped) {
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        for (const clip of update.clips!) {
          clipTo(ctx, clip);
        }
      }
      const [a, b, c, d, e, f] = liftMatrix(update, pose);
      ctx.setTransform(a * dpr, b * dpr, c * dpr, d * dpr, e * dpr, f * dpr);
      ctx.globalAlpha = Math.min(1, alpha);
      const { x, y, width: w, height: h } = update.extent;
      if (bitmap !== null) {
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, x, y, w, h);
      } else {
        ctx.fillStyle = update.color!;
        ctx.fillRect(x, y, w, h);
      }
      if (clipped) {
        ctx.restore();
      }
      this.shown = true;
    }
    ctx.globalAlpha = 1;
    return moving;
  }

  /** The lifts bottom first: in the worker's order, any it has not placed yet on top. */
  private inOrder(): PageLift[] {
    const placed = this.order.map(id => this.lifts.get(id)).filter((lift): lift is PageLift => lift !== undefined);
    const rest = [...this.lifts.values()].filter(lift => !this.order.includes(lift.update.id));
    return [...placed, ...rest];
  }
}

/**
 * The map from the lifted node's parent's layout pixels to CSS pixels on
 * the page at a pose: its base, then its own transform as the canvas
 * applies one (`applyTransformTo`): moved, then turned and scaled about its
 * pivot. As a canvas matrix, `[a, b, c, d, e, f]`.
 */
export function liftMatrix(
  update: SurfaceLiftUpdate,
  pose: LiftPose
): [number, number, number, number, number, number] {
  const [a1, b1, c1, d1, e1, f1] = poseMatrix(update.box, update.motion, pose);
  const { a, d, e, f } = update.base;
  return [a * a1, d * b1, a * c1, d * d1, a * e1 + e, d * f1 + f];
}

/** Narrows the canvas's clip to a box, its corners rounded as the worker rounds them. */
function clipTo(ctx: CanvasRenderingContext2D, clip: SurfaceClip): void {
  const { x, y, width, height } = clip;
  const [tl, tr, br, bl] = clip.radius;
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.arcTo(x + width, y, x + width, y + height, tr);
  ctx.arcTo(x + width, y + height, x, y + height, br);
  ctx.arcTo(x, y + height, x, y, bl);
  ctx.arcTo(x, y, x + width, y, tl);
  ctx.closePath();
  ctx.clip();
}
