import { composeLift, poseMatrix, type LiftPose, type SurfaceClip, type SurfaceLiftUpdate } from 'gesso-core';

/** A lift as the page holds it: the worker's last word on it, and its picture. */
interface PageLift {
  update: SurfaceLiftUpdate;
  bitmap: ImageBitmap | null;
  /** The picture cut as the worker's frame cuts it, shown once its motion has ended at rest (\`SurfaceLiftUpdate.landing\`). */
  landing: ImageBitmap | null;
  /** Let go of by the worker, but kept until the surface's tiles that show it again are up (\`LiftSurfaces.settling\`). */
  leaving: boolean;
}

/** Where a surface is on the page, for a lift in it (\`SurfaceLiftUpdate.surface\`). */
export interface LiftSurfaces {
  /** Its box and clips in CSS pixels, and its camera; undefined when the page shows no such surface. */
  view(id: string):
    | {
        readonly box: {
          readonly x: number;
          readonly y: number;
          readonly width: number;
          readonly height: number;
          readonly clips?: readonly SurfaceClip[];
        };
        readonly x: number;
        readonly y: number;
        readonly scale: number;
      }
    | undefined;
  /** Whether what the worker sent of the surfaces is not all up yet: a lift let go of waits for it. */
  settling(): boolean;
  /**
   * Asks for the surfaces' next frame, which draws this canvas too
   * (\`surfacesMoved\`): while a lift in a surface plays, both are drawn
   * at one time, so the frame it lands on shows its landing there
   * (\`landings\`) and not here.
   */
  requestDraw?(): void;
}

/** A lift's landing picture, to show among its surface's tiles (\`SurfaceLiftUpdate.landingTile\`). */
export interface TileLanding {
  readonly id: string;
  readonly bitmap: ImageBitmap;
  readonly rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly opacity: number;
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
  /** Where a lift under rounded clips is drawn before it is copied; see \`drawRounded\`. */
  private rounding: CanvasRenderingContext2D | null = null;

  constructor(
    host: HTMLElement,
    above: HTMLCanvasElement,
    private readonly surfaces: LiftSurfaces = { view: () => undefined, settling: () => false }
  ) {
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
      const lift = this.lifts.get(id);
      if (lift?.update.surface !== undefined && this.surfaces.settling()) {
        lift.leaving = true;
      } else {
        lift?.bitmap?.close();
        lift?.landing?.close();
        this.lifts.delete(id);
      }
    }
    for (const update of lifts ?? []) {
      const held = this.lifts.get(update.id);
      if (update.bitmap !== undefined) {
        held?.bitmap?.close();
      }
      // Held while what it was cut for holds: the same picture, still clipped.
      const landing = update.landing ?? (update.keepsLanding === true ? (held?.landing ?? null) : null);
      if (held?.landing != null && held.landing !== landing) {
        held.landing.close();
      }
      this.lifts.set(update.id, {
        update,
        bitmap: update.bitmap ?? (update.color === undefined ? (held?.bitmap ?? null) : null),
        landing,
        leaving: false
      });
    }
    if (order !== undefined) {
      this.order = order;
    }
    this.requestDraw();
  }

  /**
   * The surfaces are drawn at \`wall\`: a lift in one is drawn now, where
   * that frame has it, moved with the camera.
   */
  surfacesMoved(wall: number = performance.timeOrigin + performance.now()): void {
    if (this.inSurfaces()) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      if (this.draw(wall)) {
        this.requestDraw();
      }
    }
  }

  /**
   * The landing pictures of a surface's lifts at rest at \`wall\`, for its
   * frame to show over its tiles; one let go of until its tiles are up.
   */
  landings(surface: string, wall: number): TileLanding[] {
    const settling = this.surfaces.settling();
    const found: TileLanding[] = [];
    for (const lift of this.inOrder()) {
      const { update, landing } = lift;
      if (update.surface !== surface || update.landingTile === undefined || landing === null) {
        continue;
      }
      if (lift.leaving && !settling) {
        continue;
      }
      const pose = composeLift(update.motion, wall);
      if (atRest(pose)) {
        found.push({
          id: update.id,
          bitmap: landing,
          rect: update.landingTile,
          opacity: update.opacity * pose.opacity
        });
      }
    }
    return found;
  }

  /** Each lift's landing picture for its surface's tiles, by lift: a texture made of another one is let go of. */
  landingPictures(): Map<string, ImageBitmap> {
    const held = new Map<string, ImageBitmap>();
    for (const lift of this.lifts.values()) {
      if (lift.update.landingTile !== undefined && lift.landing !== null) {
        held.set(lift.update.id, lift.landing);
      }
    }
    return held;
  }

  private inSurfaces(): boolean {
    for (const lift of this.lifts.values()) {
      if (lift.update.surface !== undefined) {
        return true;
      }
    }
    return false;
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    for (const lift of this.lifts.values()) {
      lift.bitmap?.close();
      lift.landing?.close();
    }
    this.lifts.clear();
    this.canvas.remove();
  }

  private requestDraw(): void {
    if (this.surfaces.requestDraw !== undefined && this.inSurfaces()) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.surfaces.requestDraw();
      return;
    }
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
    const settling = this.surfaces.settling();
    for (const lift of this.inOrder()) {
      const { update, bitmap } = lift;
      if (lift.leaving && !settling) {
        bitmap?.close();
        lift.landing?.close();
        this.lifts.delete(update.id);
        continue;
      }
      moving ||= lift.leaving;
      const pose = composeLift(update.motion, wall);
      moving ||= pose.moving;
      // In a surface: where the page's camera has its content now, inside its box.
      const surface = update.surface === undefined ? null : this.surfaces.view(update.surface);
      if (surface === undefined) {
        continue;
      }
      const alpha = update.opacity * pose.opacity;
      if (!(alpha > 0) || (bitmap === null && update.color === undefined)) {
        continue;
      }
      // Inside another lift: moved as that one is moved now, from where both rest.
      const outer = update.within === undefined ? null : (this.lifts.get(update.within) ?? null);
      if (update.within !== undefined && outer === null) {
        continue;
      }
      const page0: Matrix =
        surface === null
          ? [1, 0, 0, 1, 0, 0]
          : [
              surface.scale,
              0,
              0,
              surface.scale,
              Math.round((surface.box.x + surface.x) * dpr) / dpr,
              Math.round((surface.box.y + surface.y) * dpr) / dpr
            ];
      const place =
        outer === null ? page0 : times(page0, carried(outer.update, composeLift(outer.update.motion, wall)));
      // In device pixels, on whole ones: the worker clips to its boxes snapped to the pixel grid, and a clip a
      // fraction off it softened an edge pixel the worker draws hard, which moved when the lift landed.
      const clips: SurfaceClip[] = [];
      /** The rounded ones, where the worker puts them: their corners are cut there (\`drawRounded\`). */
      const corners: SurfaceClip[] = [];
      const page: Matrix = [dpr, 0, 0, dpr, 0, 0];
      const add = (clip: SurfaceClip, map: Matrix): void => {
        clips.push(deviceClip(clip, map));
        if (clip.radius.some(radius => radius > 0)) {
          corners.push(exactClip(clip, map));
        }
      };
      if (surface !== null) {
        const { x: left, y: top, width: across, height: down } = surface.box;
        add({ x: left, y: top, width: across, height: down, radius: [0, 0, 0, 0] }, page);
        for (const clip of surface.box.clips ?? []) {
          add(clip, page);
        }
      }
      const inside = times(page, page0);
      for (const clip of update.clips ?? []) {
        add(clip, inside);
      }
      const carriedInside = times(page, place);
      for (const clip of update.clipsWithin ?? []) {
        add(clip, carriedInside);
      }
      if (update.landingTile !== undefined && lift.landing !== null && surface !== null && atRest(pose)) {
        // Landed among its surface's tiles: the surface's frame shows it there (\`landings\`).
        continue;
      }
      const [a, b, c, d, e, f] = times(place, liftMatrix(update, pose));
      const device: Matrix = [a * dpr, b * dpr, c * dpr, d * dpr, e * dpr, f * dpr];
      if (lift.landing !== null && surface === null && atRest(pose)) {
        // Landed where it rests: cut already, as the frame that takes it back cuts it.
        ctx.save();
        ctx.globalAlpha = Math.min(1, alpha);
        if (update.landingAt === undefined) {
          drawLift(ctx, update, lift.landing, device);
        } else {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(lift.landing, update.landingAt.x, update.landingAt.y);
        }
        ctx.restore();
      } else if (corners.length === 0) {
        if (clips.length > 0) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          for (const clip of clips) {
            clipTo(ctx, clip);
          }
        }
        ctx.globalAlpha = Math.min(1, alpha);
        drawLift(ctx, update, bitmap, device);
        if (clips.length > 0) {
          ctx.restore();
        }
      } else {
        this.drawRounded(ctx, width, height, clips, corners, Math.min(1, alpha), target =>
          drawLift(target, update, bitmap, device)
        );
      }
      this.shown = true;
    }
    ctx.globalAlpha = 1;
    return moving;
  }

  /**
   * Draws a lift under clips with rounded corners as the worker cuts
   * them (\`CoveredClip\` in gesso-core): by their boxes, on whole pixels,
   * and in each corner's square through the coverage of the rounded box
   * where it lies, filled on the processor. Through a canvas of its own,
   * then copied at \`alpha\`.
   *
   * **Why.** Cut by the rounded path on whole pixels, as the boxes are,
   * a device frame at a scale of 0.61, whose box lies a third of a pixel
   * off the grid, had its corners half a pixel from where the worker
   * cuts them: up to 94 levels apart, on 41 pixels of the frame the
   * worker took the lift back on.
   */
  private drawRounded(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    clips: readonly SurfaceClip[],
    corners: readonly SurfaceClip[],
    alpha: number,
    draw: (target: CanvasRenderingContext2D) => void
  ): void {
    let left = 0;
    let top = 0;
    let right = width;
    let bottom = height;
    for (const clip of clips) {
      left = Math.max(left, clip.x);
      top = Math.max(top, clip.y);
      right = Math.min(right, clip.x + clip.width);
      bottom = Math.min(bottom, clip.y + clip.height);
    }
    if (right <= left || bottom <= top) {
      return;
    }
    if (this.rounding === null || this.rounding.canvas.width !== width || this.rounding.canvas.height !== height) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      // On the processor, as the worker's corner coverage is (\`OFFSCREEN_RASTER\`): the two smooth a curve apart.
      this.rounding = canvas.getContext('2d', { willReadFrequently: true });
    }
    const target = this.rounding;
    if (target === null) {
      return;
    }
    target.save();
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.clearRect(left, top, right - left, bottom - top);
    target.beginPath();
    target.rect(left, top, right - left, bottom - top);
    target.clip();
    draw(target);
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.globalCompositeOperation = 'destination-in';
    target.fillStyle = '#000';
    for (const clip of corners) {
      const [tl, tr, br, bl] = clip.radius;
      const right = clip.x + clip.width;
      const bottom = clip.y + clip.height;
      const squares: readonly (readonly [number, number, number, number, number])[] = [
        [tl, clip.x, clip.y, clip.x + tl, clip.y + tl],
        [tr, right - tr, clip.y, right, clip.y + tr],
        [br, right - br, bottom - br, right, bottom],
        [bl, clip.x, bottom - bl, clip.x + bl, bottom]
      ];
      for (const [radius, x0, y0, x1, y1] of squares) {
        if (radius > 0) {
          target.save();
          target.beginPath();
          target.rect(Math.floor(x0), Math.floor(y0), Math.ceil(x1) - Math.floor(x0), Math.ceil(y1) - Math.floor(y0));
          target.clip();
          tracePath(target, clip);
          target.fill();
          target.restore();
        }
      }
    }
    target.restore();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.drawImage(target.canvas, left, top, right - left, bottom - top, left, top, right - left, bottom - top);
    ctx.restore();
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
  return times(baseMatrix(update), poseMatrix(update.box, update.motion, pose));
}

/** A lift's base as a canvas matrix. */
function baseMatrix({ base }: SurfaceLiftUpdate): Matrix {
  return [base.a, base.b ?? 0, base.c ?? 0, base.d, base.e, base.f];
}

/**
 * How a lift moves what lies inside it on the page at a pose, as a map
 * from CSS pixels on the page with it at rest to CSS pixels on the page
 * now: its \`liftMatrix\` after undoing its base.
 */
export function carried(update: SurfaceLiftUpdate, pose: LiftPose): Matrix {
  const [a, b, c, d, e, f] = baseMatrix(update);
  const det = a * d - b * c;
  return times(liftMatrix(update, pose), [
    d / det,
    -b / det,
    -c / det,
    a / det,
    (c * f - d * e) / det,
    (b * e - a * f) / det
  ]);
}

/** Narrows the canvas's clip to a box, its corners rounded as the worker rounds them. */
type Matrix = [number, number, number, number, number, number];

function times([a1, b1, c1, d1, e1, f1]: Matrix, [a2, b2, c2, d2, e2, f2]: Matrix): Matrix {
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1
  ];
}

/**
 * Where a picture's pixels fall one to one on whole device pixels, through
 * \`device\` (its extent's units to device pixels), the device pixel its
 * top left lands on; null anywhere else. A lift at rest lands there, as
 * the worker drew its picture to (\`liftToPage\`).
 *
 * Drawn there untransformed, it is a copy. Drawn through the map, which
 * reaches one to one only to within a rounding (a scale of 0.61 times an
 * extent of 1003.278... device pixels), Chrome filters the draw as it
 * would a resampling, and \`high\` spreads a hard edge over three pixels:
 * every edge in a pushed screen softened while the page held it, and
 * hardened again on the frame the worker took it back.
 */
export function wholePixelSpot(
  [a, b, c, d, e, f]: Matrix,
  extent: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  picture: { readonly width: number; readonly height: number }
): { x: number; y: number } | null {
  if (b !== 0 || c !== 0) {
    return null;
  }
  const left = a * extent.x + e;
  const top = d * extent.y + f;
  const x = Math.round(left);
  const y = Math.round(top);
  const near = (value: number, to: number, within: number): boolean => Math.abs(value - to) < within;
  return near((a * extent.width) / picture.width, 1, 1e-6) &&
    near((d * extent.height) / picture.height, 1, 1e-6) &&
    near(left, x, 1e-3) &&
    near(top, y, 1e-3)
    ? { x, y }
    : null;
}

/** A clip through a map that only scales and moves, into device pixels, its edges on whole ones. */
export function deviceClip(clip: SurfaceClip, [a, , , d, e, f]: Matrix): SurfaceClip {
  const left = Math.round(a * clip.x + e);
  const top = Math.round(d * clip.y + f);
  const right = Math.round(a * (clip.x + clip.width) + e);
  const bottom = Math.round(d * (clip.y + clip.height) + f);
  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
    radius: clip.radius.map(radius => radius * a) as [number, number, number, number]
  };
}

/** A clip through a map that only scales and moves, into device pixels, where it falls. */
export function exactClip(clip: SurfaceClip, [a, , , d, e, f]: Matrix): SurfaceClip {
  return {
    x: a * clip.x + e,
    y: d * clip.y + f,
    width: a * clip.width,
    height: d * clip.height,
    radius: clip.radius.map(radius => radius * a) as [number, number, number, number]
  };
}

function clipTo(ctx: CanvasRenderingContext2D, clip: SurfaceClip): void {
  tracePath(ctx, clip);
  ctx.clip();
}

/** A box's outline, its corners rounded as the worker rounds them. */
function tracePath(ctx: CanvasRenderingContext2D, clip: SurfaceClip): void {
  const { x, y, width, height } = clip;
  const [tl, tr, br, bl] = clip.radius;
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.arcTo(x + width, y, x + width, y + height, tr);
  ctx.arcTo(x + width, y + height, x, y + height, br);
  ctx.arcTo(x, y + height, x, y, bl);
  ctx.arcTo(x, y, x + width, y, tl);
  ctx.closePath();
}

/** Whether a pose has ended where the node rests: no move, scale or turn. */
export function atRest(pose: LiftPose): boolean {
  return (
    !pose.moving &&
    Math.abs(pose.x) < 1e-6 &&
    Math.abs(pose.y) < 1e-6 &&
    Math.abs(pose.scaleX - 1) < 1e-6 &&
    Math.abs(pose.scaleY - 1) < 1e-6 &&
    Math.abs(pose.rotate) < 1e-9
  );
}

/** A lift's picture, or its fill, through \`device\` (its parent's layout pixels to device pixels). */
function drawLift(
  ctx: CanvasRenderingContext2D,
  update: SurfaceLiftUpdate,
  bitmap: ImageBitmap | null,
  device: Matrix
): void {
  ctx.setTransform(...device);
  const { x, y, width: w, height: h } = update.extent;
  const whole = bitmap === null ? null : wholePixelSpot(device, update.extent, bitmap);
  if (whole !== null) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bitmap!, whole.x, whole.y);
  } else if (bitmap !== null) {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, x, y, w, h);
  } else {
    ctx.fillStyle = update.color!;
    ctx.fillRect(x, y, w, h);
  }
}
