import { trackValueAt, type MotionLift, type MotionLiftChannel, type SurfaceLiftUpdate } from 'gesso-core';

/** A lift as the page holds it: the worker's last word on it, and its picture. */
interface PageLift {
  update: SurfaceLiftUpdate;
  bitmap: ImageBitmap | null;
}

/** Where a lift's layers put it at a moment, composed; see `composeLift`. */
export interface LiftPose {
  readonly opacity: number;
  readonly x: number;
  readonly y: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly rotate: number;
  /** Whether any channel is still on its way. */
  readonly moving: boolean;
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

/** One channel at a moment: where it stands, or where its track has it. */
function channelAt(channel: MotionLiftChannel, wall: number): { value: number; moving: boolean } {
  if (typeof channel === 'number') {
    return { value: channel, moving: false };
  }
  const { value, done } = trackValueAt(channel, wall);
  return { value, moving: !done };
}

/**
 * A lift's layers composed at a moment, as `MotionComposer` composes them:
 * translations and rotations add, scales and opacities multiply.
 */
export function composeLift(motion: MotionLift, wall: number): LiftPose {
  let opacity = 1;
  let x = 0;
  let y = 0;
  let scaleX = 1;
  let scaleY = 1;
  let rotate = 0;
  let moving = false;
  for (const layer of motion.layers) {
    const o = channelAt(layer.opacity, wall);
    const dx = channelAt(layer.x, wall);
    const dy = channelAt(layer.y, wall);
    const sx = channelAt(layer.scaleX, wall);
    const sy = channelAt(layer.scaleY, wall);
    const r = channelAt(layer.rotate, wall);
    opacity *= o.value;
    x += dx.value;
    y += dy.value;
    scaleX *= sx.value;
    scaleY *= sy.value;
    rotate += r.value;
    moving ||= o.moving || dx.moving || dy.moving || sx.moving || sy.moving || r.moving;
  }
  return { opacity, x, y, scaleX, scaleY, rotate, moving };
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
  const ox = update.box.x + update.motion.pivotX;
  const oy = update.box.y + update.motion.pivotY;
  const cos = Math.cos(pose.rotate);
  const sin = Math.sin(pose.rotate);
  const a1 = cos * pose.scaleX;
  const b1 = sin * pose.scaleX;
  const c1 = -sin * pose.scaleY;
  const d1 = cos * pose.scaleY;
  const e1 = pose.x + ox - (a1 * ox + c1 * oy);
  const f1 = pose.y + oy - (b1 * ox + d1 * oy);
  const { a, d, e, f } = update.base;
  return [a * a1, d * b1, a * c1, d * d1, a * e1 + e, d * f1 + f];
}
