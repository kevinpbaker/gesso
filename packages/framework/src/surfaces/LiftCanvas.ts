import {
  composeLift,
  poseMatrix,
  replayDisplayList,
  type DisplayOp,
  type LiftPose,
  type SurfaceClip,
  type SurfaceLiftUpdate
} from 'gesso-core/internal';

import { LiftGl, type LiftGlDraw } from './LiftGl';

/** A lift as the page holds it: the worker's last word on it, and its picture. */
interface PageLift {
  update: SurfaceLiftUpdate;
  bitmap: ImageBitmap | null;
  /** Its display list in place of a picture (\`SurfaceLiftUpdate.list\`). */
  ops: readonly DisplayOp[] | null;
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
 * the motion. It draws them on the GPU (\`LiftGl\`), each picture a
 * texture; those drawn from display lists, and every lift when the GPU
 * cannot draw them in order, on a 2D canvas over it.
 */
export class LiftCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D | null;
  private readonly gpu: LiftGl;
  private readonly lifts = new Map<string, PageLift>();
  private order: readonly string[] = [];
  private frame = 0;
  private shown = false;
  /** Where a corner of a lift under rounded clips is drawn before it is copied; see \`drawCorners\`. */
  private rounding: CanvasRenderingContext2D | null = null;
  private readonly masks = new CornerMasks();
  /**
   * Where a faded lift and the lifts inside it are drawn together before
   * they are faded, one for each depth of such lifts inside each other;
   * see \`drawGroups\`.
   */
  private readonly grouping: (CanvasRenderingContext2D | null)[] = [];

  constructor(
    host: HTMLElement,
    above: HTMLCanvasElement,
    private readonly surfaces: LiftSurfaces = { view: () => undefined, settling: () => false }
  ) {
    this.gpu = new LiftGl(host, above);
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.insertBefore(this.canvas, this.gpu.canvas.nextSibling);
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
        bitmap: update.bitmap ?? (update.color === undefined && update.list !== true ? (held?.bitmap ?? null) : null),
        ops: update.list === true ? (update.ops ?? held?.ops ?? null) : null,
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
   * Lets go of lifts whose nodes a picture shown in this task draws, and
   * draws the rest now, so both change on the same refresh.
   */
  letGo(gone: readonly string[]): void {
    this.apply(undefined, gone, undefined);
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (this.draw(performance.timeOrigin + performance.now())) {
      this.requestDraw();
    }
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
    this.masks.sweep();
    this.gpu.dispose();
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
    const drawn: PageLift[] = [];
    for (const lift of this.inOrder()) {
      if (lift.leaving && !settling) {
        lift.bitmap?.close();
        lift.landing?.close();
        this.lifts.delete(lift.update.id);
        continue;
      }
      moving ||= lift.leaving;
      drawn.push(lift);
    }
    const poses = drawn.map(lift => composeLift(lift.update.motion, wall));
    for (const pose of poses) {
      moving ||= pose.moving;
    }
    // On the GPU when it can. The lifts drawn from display lists are drawn on the 2D canvas over it, which keeps
    // the order only when each of them comes after every picture; when one does not, the 2D canvas draws them all.
    const split = gpuSplit(drawn.map(lift => lift.ops !== null));
    if (split !== null && this.gpu.usable()) {
      this.gpu.begin(width, height);
      this.drawGroups(this.onGpu(wall, dpr, width, height), 0, drawn, poses, 0, split, 0);
      this.prepareLandings(drawn.slice(0, split));
      this.gpu.end();
      const flat = this.on2d(wall, dpr, width, height);
      for (let at = split; at < drawn.length; at++) {
        flat.one(ctx, drawn[at]!, poses[at]!, null);
      }
    } else {
      this.gpu.clear();
      this.drawGroups(this.on2d(wall, dpr, width, height), ctx, drawn, poses, 0, drawn.length, 0);
    }
    ctx.globalAlpha = 1;
    this.masks.sweep();
    return moving;
  }

  /**
   * Draws the lifts from \`from\` up to \`to\` on \`target\`, each faded one
   * that holds others with them as one (\`liftGroups\`); whether anything
   * was drawn. \`depth\` is how many such groups they are drawn inside.
   */
  private drawGroups<T>(
    painter: LiftPainter<T>,
    target: T,
    drawn: readonly PageLift[],
    poses: readonly LiftPose[],
    from: number,
    to: number,
    depth: number
  ): boolean {
    let any = false;
    const updates = drawn.map(lift => lift.update);
    for (const group of liftGroups(updates, poses, from, to)) {
      if (group.alpha === null) {
        any = painter.one(target, drawn[group.from]!, poses[group.from]!, null) || any;
        continue;
      }
      // A faded lift that holds others: drawn with them as one, then faded, as the worker fades a node and its
      // subtree as one picture (\`opacityNeedsLayer\` in gesso-core). Faded each on its own, the one holding them
      // would show through them. One inside it that fades and holds others is a group again, inside this one.
      const inGroup = group.alpha > 0 ? painter.group(depth) : null;
      if (inGroup === null) {
        continue;
      }
      let inside = painter.one(inGroup, drawn[group.from]!, poses[group.from]!, 1);
      inside = this.drawGroups(painter, inGroup, drawn, poses, group.from + 1, group.to, depth + 1) || inside;
      if (inside) {
        painter.composite(target, inGroup, Math.min(1, group.alpha));
        any = true;
      }
    }
    return any;
  }

  /** Draws lifts on the 2D canvas, a group on a canvas of its own (\`groupCanvas\`). */
  private on2d(wall: number, dpr: number, width: number, height: number): LiftPainter<CanvasRenderingContext2D> {
    return {
      one: (target, lift, pose, alpha) => this.drawOne(target, lift, pose, wall, dpr, width, height, alpha),
      group: depth => {
        const canvas = this.groupCanvas(depth, width, height);
        canvas?.setTransform(1, 0, 0, 1, 0, 0);
        canvas?.clearRect(0, 0, width, height);
        return canvas;
      },
      composite: (target, group, alpha) => {
        target.save();
        target.setTransform(1, 0, 0, 1, 0, 0);
        target.globalAlpha = alpha;
        target.drawImage(group.canvas, 0, 0);
        target.restore();
      }
    };
  }

  /**
   * Writes the landing pictures of the lifts drawn on the GPU ahead of the
   * frame that lands them, on a frame that wrote no other picture, and
   * keeps those written.
   *
   * **Why.** Written on the frame a lift landed, a tray's landing picture
   * held that frame 16 ms in WebKit, which waits for the worker's GPU to
   * finish drawing a picture before it copies it. Written while the lift
   * still moves, it waits on a frame that has the time.
   */
  private prepareLandings(drawn: readonly PageLift[]): void {
    for (const { update, bitmap, landing } of drawn) {
      if (landing !== null && landing !== bitmap && update.landingTile === undefined) {
        this.gpu.prepare(landing);
      }
    }
  }

  /** Draws lifts on the GPU (\`LiftGl\`). */
  private onGpu(wall: number, dpr: number, width: number, height: number): LiftPainter<number> {
    return {
      one: (target, lift, pose, alpha) => {
        const placed = this.place(lift, pose, wall, dpr, alpha);
        const draw = placed === null ? null : this.forGpu(placed, width, height);
        return draw !== null && this.gpu.draw(target, draw);
      },
      group: depth => this.gpu.group(depth),
      composite: (target, group, alpha) => this.gpu.composite(target, group, alpha)
    };
  }

  /**
   * The canvas the lifts of a group are drawn on together, before they are
   * faded (\`drawGroups\`), one for each depth of groups inside groups.
   */
  private groupCanvas(depth: number, width: number, height: number): CanvasRenderingContext2D | null {
    const group = this.grouping[depth] ?? null;
    if (group === null || group.canvas.width !== width || group.canvas.height !== height) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      this.grouping[depth] = canvas.getContext('2d');
    }
    return this.grouping[depth] ?? null;
  }

  /**
   * Draws one lift on \`target\` where \`pose\` has it, at its own opacity,
   * or at \`alpha\` when given; whether anything was drawn.
   */
  private drawOne(
    target: CanvasRenderingContext2D,
    lift: PageLift,
    pose: LiftPose,
    wall: number,
    dpr: number,
    width: number,
    height: number,
    alpha: number | null
  ): boolean {
    const placed = this.place(lift, pose, wall, dpr, alpha);
    if (placed === null) {
      return false;
    }
    const { update, bitmap, ops } = lift;
    const { surface, opacity, clips, device } = placed;
    // Its own calls, under its surface's camera as the lists are drawn, moved as its motion has it now.
    let paint: Paint = (into, dx = 0, dy = 0) => drawLift(into, update, bitmap, shifted(device, dx, dy));
    if (ops !== null && surface !== null) {
      const listed = times(device, inverse(baseMatrix(update)));
      if (opacity < 1) {
        // Faded as one: the calls set their own opacity. On the first group's canvas, which no group is using: a
        // lift drawn from a list is never in one (\`SurfaceLiftUpdate.list\`).
        const faded = this.groupCanvas(0, width, height);
        if (faded === null) {
          return false;
        }
        faded.setTransform(1, 0, 0, 1, 0, 0);
        faded.clearRect(0, 0, width, height);
        replayDisplayList(faded, ops, listed, surface.scale);
        paint = (into, dx = 0, dy = 0) => {
          into.setTransform(1, 0, 0, 1, 0, 0);
          into.drawImage(faded.canvas, dx, dy);
        };
      } else {
        paint = (into, dx = 0, dy = 0) => replayDisplayList(into, ops, shifted(listed, dx, dy), surface.scale);
      }
    }
    const landing = lift.landing;
    if (placed.landed && landing !== null) {
      // Landed where it rests: cut already, as the frame that takes it back cuts it.
      target.save();
      target.globalAlpha = Math.min(1, opacity);
      if (update.landingAt === undefined) {
        drawLift(target, update, landing, device);
      } else {
        target.setTransform(1, 0, 0, 1, 0, 0);
        target.drawImage(landing, update.landingAt.x, update.landingAt.y);
      }
      target.restore();
    } else if (clips.corners.length === 0) {
      target.save();
      target.setTransform(1, 0, 0, 1, 0, 0);
      for (const clip of clips.square) {
        clipTo(target, clip);
      }
      clipAskew(target, clips.askew);
      target.globalAlpha = Math.min(1, opacity);
      paint(target);
      target.restore();
    } else {
      this.drawRounded(target, width, height, clips, Math.min(1, opacity), paint);
    }
    this.shown = true;
    return true;
  }

  /**
   * Where one lift is drawn now, and through what clips, at its own
   * opacity or at \`alpha\` when given: null when nothing of it is.
   */
  private place(lift: PageLift, pose: LiftPose, wall: number, dpr: number, alpha: number | null): PlacedLift | null {
    const { update, bitmap } = lift;
    // In a surface: where the page's camera has its content now, inside its box.
    const surface = update.surface === undefined ? null : this.surfaces.view(update.surface);
    if (surface === undefined) {
      return null;
    }
    const opacity = alpha ?? update.opacity * pose.opacity;
    const { ops } = lift;
    if (!(opacity > 0) || (bitmap === null && ops === null && update.color === undefined)) {
      return null;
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
    // Inside other lifts: moved as each is moved now, from where all rest.
    const placed = placeWithin(
      update,
      id => this.lifts.get(id)?.update,
      each => composeLift(each.motion, wall),
      page0
    );
    if (placed === null) {
      return null;
    }
    const { place } = placed;
    // In device pixels, on whole ones: the worker clips to its boxes snapped to the pixel grid, and a clip a
    // fraction off it softened an edge pixel the worker draws hard, which moved when the lift landed. One put
    // askew, by a turn of its own or of the lift it moves inside, is cut along its own edges (\`DeviceClips\`).
    const clips = new DeviceClips();
    const page: Matrix = [dpr, 0, 0, dpr, 0, 0];
    if (surface !== null) {
      const { x: left, y: top, width: across, height: down } = surface.box;
      clips.add({ x: left, y: top, width: across, height: down, radius: [0, 0, 0, 0] }, page);
      for (const clip of surface.box.clips ?? []) {
        clips.add(clip, page);
      }
    }
    const inside = times(page, page0);
    for (const clip of update.clips ?? []) {
      clips.add(clip, inside);
    }
    for (const { clip, place: carriedWith } of placed.clips) {
      clips.add(clip, times(page, carriedWith));
    }
    if (update.landingTile !== undefined && lift.landing !== null && surface !== null && atRest(pose)) {
      // Landed among its surface's tiles: the surface's frame shows it there (\`landings\`).
      return null;
    }
    const [a, b, c, d, e, f] = times(place, liftMatrix(update, pose));
    const device: Matrix = [a * dpr, b * dpr, c * dpr, d * dpr, e * dpr, f * dpr];
    return { lift, surface, opacity, clips, device, landed: lift.landing !== null && surface === null && atRest(pose) };
  }

  /**
   * One lift as the GPU draws it: its picture through the box its square
   * clips leave, the squares of their rounded corners cut by masks
   * (\`drawRounded\` draws the same on the 2D canvas); or, landed where it
   * rests, its landing picture as it is. Null when its clips leave none.
   */
  private forGpu(placed: PlacedLift, width: number, height: number): LiftGlDraw | null {
    const { update, bitmap, landing } = placed.lift;
    const alpha = Math.min(1, placed.opacity);
    if (placed.landed) {
      const at = update.landingAt;
      const spot =
        at === undefined
          ? onPixels(landing!, placed.device, update.extent)
          : { extent: { x: at.x, y: at.y, width: landing!.width, height: landing!.height }, device: IDENTITY };
      return { picture: landing, fill: null, ...spot, alpha, pieces: [{ span: null, mask: null }], askew: [] };
    }
    const { square, corners, askew } = placed.clips;
    let left = 0;
    let top = 0;
    let right = width;
    let bottom = height;
    for (const clip of square) {
      left = Math.max(left, clip.x);
      top = Math.max(top, clip.y);
      right = Math.min(right, clip.x + clip.width);
      bottom = Math.min(bottom, clip.y + clip.height);
    }
    if (right <= left || bottom <= top) {
      return null;
    }
    const box: Span = { left, top, right, bottom };
    const patches = corners.length === 0 ? [] : cornerPatches(box, corners);
    const pieces = [
      ...bandsAround(box, patches).map(span => ({ span, mask: null })),
      ...patches.flatMap(span => {
        const mask = this.masks.get(span, corners);
        return mask === null ? [] : [{ span, mask }];
      })
    ];
    const spot =
      bitmap === null
        ? { extent: update.extent, device: placed.device }
        : onPixels(bitmap, placed.device, update.extent);
    return { picture: bitmap, fill: bitmap === null ? update.color! : null, ...spot, alpha, pieces, askew };
  }

  /**
   * Draws a lift under clips with rounded corners as the worker cuts
   * them (\`CoveredClip\` in gesso-core): by their boxes, on whole pixels,
   * and in each corner's square through the coverage of the rounded box
   * where it lies, filled on the processor. Each corner's square is cut
   * by a mask of that coverage (\`drawCorners\`); the rest is drawn here,
   * as a lift under square clips is.
   *
   * **Why.** Cut by the rounded path on whole pixels, as the boxes are,
   * a device frame at a scale of 0.61, whose box lies a third of a pixel
   * off the grid, had its corners half a pixel from where the worker
   * cuts them: up to 94 levels apart, on 41 pixels of the frame the
   * worker took the lift back on.
   *
   * **Why only the squares.** The whole box of the clips drawn on a
   * canvas on the processor, then copied here, took WebKit 17 to 37 ms
   * for each lift on each frame of a tray sliding into a device frame
   * 2852 by 1604 device pixels: the page dropped most of the slide. A
   * corner's square is only its radius across.
   */
  private drawRounded(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    { square, corners, askew }: DeviceClips,
    alpha: number,
    draw: Paint
  ): void {
    let left = 0;
    let top = 0;
    let right = width;
    let bottom = height;
    for (const clip of square) {
      left = Math.max(left, clip.x);
      top = Math.max(top, clip.y);
      right = Math.min(right, clip.x + clip.width);
      bottom = Math.min(bottom, clip.y + clip.height);
    }
    if (right <= left || bottom <= top) {
      return;
    }
    const box: Span = { left, top, right, bottom };
    const patches = cornerPatches(box, corners);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    for (const band of bandsAround(box, patches)) {
      ctx.rect(band.left, band.top, band.right - band.left, band.bottom - band.top);
    }
    ctx.clip();
    clipAskew(ctx, askew);
    ctx.globalAlpha = alpha;
    draw(ctx);
    ctx.restore();
    if (patches.length > 0) {
      this.drawCorners(ctx, patches, corners, askew, alpha, draw);
    }
  }

  /**
   * The \`patches\` of a lift \`drawRounded\` draws, each cut by its
   * \`CornerMasks\` mask, then copied at \`alpha\`.
   *
   * **Why a mask.** Drawn on a canvas on the processor, as the corners'
   * coverage is, the lift's picture is fetched from the GPU, and the
   * canvas sent back to it, for each patch: WebKit waits for both each
   * time, 2 ms a patch of 19 pixels, 8 to 30 a frame of a lift in a
   * rounded device frame. A mask is filled on the processor only when
   * the corners move, and is all the processor does.
   */
  private drawCorners(
    ctx: CanvasRenderingContext2D,
    patches: readonly Span[],
    corners: readonly SurfaceClip[],
    askew: DeviceClips['askew'],
    alpha: number,
    draw: Paint
  ): void {
    const across = Math.max(...patches.map(patch => patch.right - patch.left));
    const down = Math.max(...patches.map(patch => patch.bottom - patch.top));
    if (this.rounding === null || this.rounding.canvas.width < across || this.rounding.canvas.height < down) {
      const canvas = document.createElement('canvas');
      canvas.width = across;
      canvas.height = down;
      this.rounding = canvas.getContext('2d');
    }
    const target = this.rounding;
    if (target === null) {
      return;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    for (const patch of patches) {
      const mask = this.masks.get(patch, corners);
      if (mask === null) {
        continue;
      }
      const width = patch.right - patch.left;
      const height = patch.bottom - patch.top;
      target.save();
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.clearRect(0, 0, width, height);
      target.beginPath();
      target.rect(0, 0, width, height);
      target.clip();
      clipAskew(target, askew, -patch.left, -patch.top);
      draw(target, -patch.left, -patch.top);
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.globalCompositeOperation = 'destination-in';
      target.drawImage(mask, 0, 0);
      target.restore();
      ctx.drawImage(target.canvas, 0, 0, width, height, patch.left, patch.top, width, height);
    }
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
  return times(liftMatrix(update, pose), inverse(baseMatrix(update)));
}

/**
 * Where a lift inside others (\`within\`) is moved now, as a map from CSS
 * pixels with all of them at rest to CSS pixels now, after \`page\`: each
 * it lies in carries it, the outermost last. And the clips each of them
 * lies under inside the next (\`clipsWithin\`), each with the map of the one
 * it is carried with, outermost first. Null where the page has not one of
 * them (\`outer\`).
 */
export function placeWithin(
  update: SurfaceLiftUpdate,
  outer: (id: string) => SurfaceLiftUpdate | undefined,
  pose: (update: SurfaceLiftUpdate) => LiftPose,
  page: Matrix
): {
  readonly place: Matrix;
  readonly clips: readonly { readonly clip: SurfaceClip; readonly place: Matrix }[];
} | null {
  const chain = [update];
  for (let at = update; at.within !== undefined;) {
    const next = outer(at.within);
    if (next === undefined || chain.includes(next)) {
      return null;
    }
    chain.push(next);
    at = next;
  }
  let place = page;
  const clips: { clip: SurfaceClip; place: Matrix }[] = [];
  for (let at = chain.length - 1; at >= 0; at--) {
    const each = chain[at]!;
    for (const clip of each.clipsWithin ?? []) {
      clips.push({ clip, place });
    }
    if (at > 0) {
      place = times(place, carried(each, pose(each)));
    }
  }
  return { place, clips };
}

/**
 * How many of the lifts, bottom first, the GPU draws, by whether each is
 * drawn from a display list: those before the first that is, the rest
 * going on the 2D canvas over it. Null when a picture comes after a list:
 * the 2D canvas then draws them all, in order.
 */
export function gpuSplit(listed: readonly boolean[]): number | null {
  const first = listed.indexOf(true);
  if (first < 0) {
    return listed.length;
  }
  return listed.slice(first).every(Boolean) ? first : null;
}

/** Draws lifts on a target: the 2D canvas or a canvas of a group (\`on2d\`), or the GPU's (\`onGpu\`). */
interface LiftPainter<T> {
  /** Draws one lift, at \`alpha\` when given; whether anything was drawn. */
  one(target: T, lift: PageLift, pose: LiftPose, alpha: number | null): boolean;
  /** A target, cleared, for the lifts of a group at \`depth\`; null when there is none. */
  group(depth: number): T | null;
  /** Draws a group's target on \`target\` at \`alpha\`. */
  composite(target: T, group: T, alpha: number): void;
}

/** Where a lift is drawn now (\`LiftCanvas.place\`). */
interface PlacedLift {
  readonly lift: PageLift;
  /** The surface it is in, where the page has it; null for none. */
  readonly surface: NonNullable<ReturnType<LiftSurfaces['view']>> | null;
  readonly opacity: number;
  readonly clips: DeviceClips;
  /** Its extent's units to device pixels. */
  readonly device: Matrix;
  /** Landed where it rests, off any surface: its landing picture is drawn, unclipped. */
  readonly landed: boolean;
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** A picture over \`extent\` through \`device\`, or, where it falls one to one on whole pixels, copied there (\`wholePixelSpot\`). */
function onPixels(
  bitmap: ImageBitmap,
  device: Matrix,
  extent: SurfaceLiftUpdate['extent']
): { readonly extent: SurfaceLiftUpdate['extent']; readonly device: Matrix } {
  const whole = wholePixelSpot(device, extent, bitmap);
  return whole === null
    ? { extent, device }
    : { extent: { x: whole.x, y: whole.y, width: bitmap.width, height: bitmap.height }, device: IDENTITY };
}

function inverse([a, b, c, d, e, f]: Matrix): Matrix {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

type Matrix = [number, number, number, number, number, number];

/**
 * The clips around a lift on the page, in device pixels: square ones on
 * whole pixels (\`deviceClip\`), with the rounded ones' corners where they
 * fall (\`exactClip\`); and those a turn, a skew or a mirror puts askew, by
 * their own map (\`SurfaceClip.map\`) or by the lift they move inside, each
 * with its map to device pixels.
 */
export class DeviceClips {
  readonly square: SurfaceClip[] = [];
  readonly corners: SurfaceClip[] = [];
  readonly askew: { readonly clip: SurfaceClip; readonly map: Matrix }[] = [];

  /** A clip, \`map\` taking the units it is sent in to device pixels. */
  add(clip: SurfaceClip, map: Matrix): void {
    const full = clip.map === undefined ? map : times(map, [...clip.map] as Matrix);
    if (Math.abs(full[1]) > 1e-9 || Math.abs(full[2]) > 1e-9 || !(full[0] > 0) || !(full[3] > 0)) {
      this.askew.push({ clip, map: full });
      return;
    }
    this.square.push(deviceClip(clip, full));
    if (clip.radius.some(radius => radius > 0)) {
      this.corners.push(exactClip(clip, full));
    }
  }
}

/**
 * Narrows the canvas's clip by each askew clip, along its own edges and
 * corners, as the worker's frame clips under the turn, moved by \`dx\`
 * and \`dy\` device pixels as \`Paint\` is. Leaves the canvas's transform
 * at the last one's map.
 */
function clipAskew(ctx: CanvasRenderingContext2D, askew: DeviceClips['askew'], dx = 0, dy = 0): void {
  for (const { clip, map } of askew) {
    ctx.setTransform(...shifted(map, dx, dy));
    clipTo(ctx, clip);
  }
}

/**
 * The lifts from \`start\` up to \`end\` as they are drawn, in order: alone
 * (\`alpha\` null), or, from \`from\` up to \`to\`, a faded lift and the
 * lifts that move inside it (\`within\`), or inside one inside it, which
 * come next in the order, drawn as one and faded by \`alpha\`, its opacity.
 */
export function liftGroups(
  updates: readonly SurfaceLiftUpdate[],
  poses: readonly LiftPose[],
  start = 0,
  end = updates.length
): { readonly from: number; readonly to: number; readonly alpha: number | null }[] {
  const groups: { from: number; to: number; alpha: number | null }[] = [];
  for (let from = start; from < end;) {
    const outer = updates[from]!;
    const inside = new Set([outer.id]);
    let to = from + 1;
    while (to < end && updates[to]!.within !== undefined && inside.has(updates[to]!.within!)) {
      inside.add(updates[to]!.id);
      to++;
    }
    const alpha = outer.opacity * poses[from]!.opacity;
    if (to > from + 1 && alpha < 1) {
      groups.push({ from, to, alpha });
      from = to;
    } else {
      groups.push({ from, to: from + 1, alpha: null });
      from++;
    }
  }
  return groups;
}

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

/** Draws a lift on a canvas, moved by \`dx\` and \`dy\` device pixels: onto one that holds only a part of the page. */
type Paint = (into: CanvasRenderingContext2D, dx?: number, dy?: number) => void;

/** \`map\`, then moved by \`dx\` and \`dy\`. */
function shifted([a, b, c, d, e, f]: Matrix, dx: number, dy: number): Matrix {
  return [a, b, c, d, e + dx, f + dy];
}

/** A clip's corners: each one's radius and the square it rounds, by its edges. */
function cornerSquares(clip: SurfaceClip): readonly (readonly [number, number, number, number, number])[] {
  const [tl, tr, br, bl] = clip.radius;
  const right = clip.x + clip.width;
  const bottom = clip.y + clip.height;
  return [
    [tl, clip.x, clip.y, clip.x + tl, clip.y + tl],
    [tr, right - tr, clip.y, right, clip.y + tr],
    [br, right - br, bottom - br, right, bottom],
    [bl, clip.x, bottom - bl, clip.x + bl, bottom]
  ];
}

/** A box on the device's pixels, by its edges. */
export interface Span {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * The squares of the rounded clips' corners inside \`box\`, out to whole
 * pixels, as boxes that do not overlap: two that do are one box around
 * both. What \`drawCorners\` cuts by a mask.
 */
export function cornerPatches(box: Span, corners: readonly SurfaceClip[]): Span[] {
  const found: Span[] = [];
  for (const clip of corners) {
    for (const square of cornerSquares(clip)) {
      const { left, top, right, bottom } = squareSpan(square);
      const patch = {
        left: Math.max(box.left, left),
        top: Math.max(box.top, top),
        right: Math.min(box.right, right),
        bottom: Math.min(box.bottom, bottom)
      };
      if (square[0] > 0 && patch.right > patch.left && patch.bottom > patch.top) {
        found.push(patch);
      }
    }
  }
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < found.length && !merged; i++) {
      for (let j = i + 1; j < found.length && !merged; j++) {
        const a = found[i]!;
        const b = found[j]!;
        if (overlaps(a, b)) {
          found[i] = {
            left: Math.min(a.left, b.left),
            top: Math.min(a.top, b.top),
            right: Math.max(a.right, b.right),
            bottom: Math.max(a.bottom, b.bottom)
          };
          found.splice(j, 1);
          merged = true;
        }
      }
    }
  }
  return found;
}

/** A corner's square out to whole pixels. */
function squareSpan([, x0, y0, x1, y1]: readonly [number, number, number, number, number]): Span {
  return { left: Math.floor(x0), top: Math.floor(y0), right: Math.ceil(x1), bottom: Math.ceil(y1) };
}

function overlaps(a: Span, b: Span): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * The coverage of the rounded corners in each patch \`drawCorners\`
 * draws, as the alpha of a mask, by the patch and the corners in it:
 * filled again only when one of them moves. Those no frame drew are
 * let go of (\`sweep\`).
 */
class CornerMasks {
  private readonly held = new Map<string, HTMLCanvasElement | null>();
  private readonly used = new Set<string>();

  get(patch: Span, corners: readonly SurfaceClip[]): HTMLCanvasElement | null {
    const inside = corners.filter(clip =>
      cornerSquares(clip).some(square => square[0] > 0 && overlaps(patch, squareSpan(square)))
    );
    const key = JSON.stringify([patch, inside]);
    this.used.add(key);
    let mask = this.held.get(key);
    if (mask === undefined) {
      mask = cornerMask(patch, inside);
      this.held.set(key, mask);
    }
    return mask;
  }

  /** Lets go of the masks not asked for since the last sweep. */
  sweep(): void {
    for (const key of this.held.keys()) {
      if (!this.used.has(key)) {
        this.held.delete(key);
      }
    }
    this.used.clear();
  }
}

/**
 * A patch's mask: opaque, less what of each corner's square lies
 * outside its rounded box, as the worker cuts it (\`CoveredClip\` in
 * gesso-core). On the processor, as the worker's corner coverage is
 * (\`OFFSCREEN_RASTER\`): the two smooth a curve apart.
 */
function cornerMask(patch: Span, corners: readonly SurfaceClip[]): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = patch.right - patch.left;
  canvas.height = patch.bottom - patch.top;
  const mask = canvas.getContext('2d', { willReadFrequently: true });
  if (mask === null) {
    return null;
  }
  mask.fillStyle = '#000';
  mask.fillRect(0, 0, canvas.width, canvas.height);
  mask.setTransform(1, 0, 0, 1, -patch.left, -patch.top);
  mask.globalCompositeOperation = 'destination-in';
  for (const clip of corners) {
    for (const square of cornerSquares(clip)) {
      const { left, top, right, bottom } = squareSpan(square);
      if (square[0] > 0) {
        mask.save();
        mask.beginPath();
        mask.rect(left, top, right - left, bottom - top);
        mask.clip();
        tracePath(mask, clip);
        mask.fill();
        mask.restore();
      }
    }
  }
  return canvas;
}

/** \`box\` less the \`holes\` in it, which do not overlap, as boxes that do not overlap: a clip path of them all cuts each hole out. */
export function bandsAround(box: Span, holes: readonly Span[]): Span[] {
  const edges = [...new Set([box.top, box.bottom, ...holes.flatMap(hole => [hole.top, hole.bottom])])].sort(
    (a, b) => a - b
  );
  const bands: Span[] = [];
  for (let k = 0; k + 1 < edges.length; k++) {
    const top = edges[k]!;
    const bottom = edges[k + 1]!;
    let left = box.left;
    const across = holes.filter(hole => hole.top <= top && hole.bottom >= bottom).sort((a, b) => a.left - b.left);
    for (const hole of across) {
      if (hole.left > left) {
        bands.push({ left, top, right: hole.left, bottom });
      }
      left = Math.max(left, hole.right);
    }
    if (box.right > left) {
      bands.push({ left, top, right: box.right, bottom });
    }
  }
  return bands;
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
