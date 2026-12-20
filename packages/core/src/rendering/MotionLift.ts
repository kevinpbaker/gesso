import { trackValueAt, type AnimationTrack } from '../animation/AnimationTrack';
import type { UiNode } from '../graph/UiNode';
import type { DisplayOp } from './canvas2d/DisplayList';
import type { SurfaceClip } from './SurfaceLayers';

/** One channel of a motion lifted to the page: where it stands, or the track it is moving on. */
export type MotionLiftChannel = number | AnimationTrack;

/**
 * One motion layer on a node (see \`motion\`), channel by channel. The
 * page composes the layers as \`MotionComposer\` does: translations and
 * rotations add, scales and opacities multiply.
 */
export interface MotionLiftLayer {
  readonly opacity: MotionLiftChannel;
  readonly x: MotionLiftChannel;
  readonly y: MotionLiftChannel;
  readonly scaleX: MotionLiftChannel;
  readonly scaleY: MotionLiftChannel;
  readonly rotate: MotionLiftChannel;
}

/**
 * A node's motion as the page plays it: its layers, about its centre.
 * Each track's \`startedAt\` is on the wall clock (\`performance.timeOrigin\`
 * plus the frame time), the one clock the worker and the page share.
 */
export interface MotionLift {
  readonly pivotX: number;
  readonly pivotY: number;
  readonly layers: readonly MotionLiftLayer[];
}

const lifts = new WeakMap<UiNode, MotionLift>();
/** Of a node lifted inside another lifted node, that one: the page moves it with it (\`setMotionLift\`'s \`within\`). */
const liftsWithin = new WeakMap<UiNode, UiNode>();
/** How many nodes lifted inside each lifted node. */
const nestedCounts = new WeakMap<UiNode, number>();
/** Every node lifted now: few, and let go of as each is put back (\`MotionLifts\` puts back one that leaves). */
const lifted = new Set<UiNode>();

/**
 * Lifts a node to the page while its transform and opacity are moving, or
 * puts it back with null. Lifted, the renderer draws the node once, at
 * rest, sends the picture with the motion, and leaves it off its own
 * canvas; the page moves and fades the picture on its own frame. Whether
 * the node may be lifted is the caller's question (\`MotionLifts\` in the
 * framework); the renderer only refuses where it cannot place it.
 * Returns whether it changed.
 */
export function setMotionLift(node: UiNode, lift: MotionLift | null, within?: UiNode): boolean {
  const had = lifts.get(node);
  const hadWithin = liftsWithin.get(node);
  if (hadWithin !== undefined && (lift === null || hadWithin !== within)) {
    liftsWithin.delete(node);
    const count = (nestedCounts.get(hadWithin) ?? 1) - 1;
    if (count > 0) {
      nestedCounts.set(hadWithin, count);
    } else {
      nestedCounts.delete(hadWithin);
    }
  }
  if (lift === null) {
    lifts.delete(node);
    lifted.delete(node);
    return had !== undefined;
  }
  lifted.add(node);
  if (within !== undefined && hadWithin !== within) {
    liftsWithin.set(node, within);
    nestedCounts.set(within, (nestedCounts.get(within) ?? 0) + 1);
  }
  lifts.set(node, lift);
  return had === undefined || hadWithin !== within || JSON.stringify(had) !== JSON.stringify(lift);
}

/**
 * The lifted node a lifted node moves inside (\`setMotionLift\`'s \`within\`):
 * the page plays the inner one's motion inside the outer one's. Undefined
 * for a node lifted on its own.
 */
export function motionLiftWithin(node: UiNode): UiNode | undefined {
  return liftsWithin.get(node);
}

/**
 * Every node lifted to the page now (\`setMotionLift\`): what a renderer
 * looks for in a subtree its frame passes over (a surface's
 * \`surfaceLive\` subtree).
 */
export function liftedNodes(): ReadonlySet<UiNode> {
  return lifted;
}

/** Whether nodes inside a lifted node are lifted with it (\`motionLiftWithin\`). */
export function holdsNestedLifts(node: UiNode): boolean {
  return nestedCounts.has(node);
}

/**
 * Why the renderer drew a node lifted to the page (\`setMotionLift\`) on its
 * own canvas instead, as \`UiRenderer.takeLiftRefusals\` counts them:
 *
 * - \`layer\`: inside a scroll layer's walk, which a copy would leave it out of;
 * - \`group\`: inside an opacity group, which blends it with its neighbours;
 * - \`rasterized\`: drawn into a \`rasterize\` node's kept pixels before the page had it;
 * - \`live\`: inside a surface's \`surfaceLive\` subtree, painted in live tiles
 *   or display lists, where the frame's walk down to what is lifted in it
 *   did not reach it;
 * - \`unseen\`: clipped out of sight where it is walked;
 * - \`heldLayer\`: in a surface, where it holds a layer of its own;
 * - \`sticky\`: stuck by \`position: sticky\`, which the page does not play;
 * - \`turned\`: flattened to nothing by a scale of zero (a turn, a skew or a mirror is
 *   played: the page turns the picture, and cuts it along a turned clip's own edges);
 * - \`tiles\`: drawn as tiles, with no frame to leave it off;
 * - \`noPictures\`: the renderer keeps no pictures;
 * - \`tooLarge\`: its picture would be over \`MAX_LIFT_PIXELS\`;
 * - \`volatile\`: its pixels change unannounced (a caret, a video);
 * - \`nested\`: met where the node it moves inside is drawn on this canvas, or holding one that is lifted
 *   where the page cannot move it with it (under a fade, a turn, an opacity group or a layer between them).
 */
export type MotionLiftRefusal =
  | 'layer'
  | 'group'
  | 'rasterized'
  | 'live'
  | 'unseen'
  | 'heldLayer'
  | 'sticky'
  | 'turned'
  | 'tiles'
  | 'noPictures'
  | 'tooLarge'
  | 'volatile'
  | 'nested';

/** The motion a node is lifted to the page with; see \`setMotionLift\`. */
export function motionLiftOf(node: UiNode): MotionLift | undefined {
  return lifts.get(node);
}

/** A rectangle in layout pixels of a lifted node's parent. */
export interface LiftRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A node lifted to the page (\`setMotionLift\`), as the worker sends it: where
 * it is drawn, its motion, and its picture when that changed.
 */
export interface SurfaceLiftUpdate {
  readonly id: string;
  /**
   * The surface it lies in (a \`pageScroll\` view): then \`base\` and
   * \`clips\` are in that surface's content units, which the page's camera
   * places as it scrolls, and the surface's box clips it. Absent, they are
   * on the page.
   */
  readonly surface?: string;
  /**
   * The node's parent's layout pixels on the page: CSS pixels across (\`a\`)
   * and down (\`d\`) per layout pixel, and where its origin is (\`e\`, \`f\`).
   * Under a turned or skewed ancestor, \`b\` and \`c\` too, as a canvas
   * matrix's; absent, 0. Its picture is then drawn in those layout pixels
   * at the map's scale, and the page turns it.
   */
  readonly base: {
    readonly a: number;
    readonly b?: number;
    readonly c?: number;
    readonly d: number;
    readonly e: number;
    readonly f: number;
  };
  /** What the ancestors' opacity leaves of it. */
  readonly opacity: number;
  /** The node's box. */
  readonly box: LiftRect;
  /** What its picture covers: its box and what its subtree paints past it (a shadow). */
  readonly extent: LiftRect;
  readonly motion: MotionLift;
  /** Its picture, drawn at rest, when it changed; absent, the last one stands. */
  readonly bitmap?: ImageBitmap;
  /**
   * The picture again, cut by every clip around it as the worker's frame
   * cuts each thing it draws, for once its motion has ended at rest (no
   * move, scale or turn): the page draws it there instead of the picture
   * through \`clips\`, and the frame that takes the lift back shows the same
   * pixels. Sent with \`bitmap\` when a clip cuts it at rest, and kept with
   * it until a new one comes. Cut once on the page instead, the picture's
   * edges along a device's clip at Fit were up to 65 levels from the
   * frame's, which cuts each layer of a screen on its own and, on the GPU,
   * a rounded clip in quarters of a pixel.
   */
  readonly landing?: ImageBitmap;
  /**
   * Of a lift under a turned ancestor, the device pixel on the page that
   * \`landing\`'s top left is drawn on, one to one: it is drawn on the
   * screen's grid, turned as the frame turns it, not in layout pixels.
   */
  readonly landingAt?: { readonly x: number; readonly y: number };
  /**
   * Of a lift in a surface's content, where \`landing\` lies in the
   * content's units: drawn on the surface's tiles' grid, at their level,
   * and shown at rest by the page as a tile is, through the same sampling,
   * over the tiles that leave it out. Drawn by the page's 2D canvas, the
   * picture's edges at a MacBook's size were up to 42 levels from the
   * tiles' along a screen's corners when Play's screen landed.
   */
  readonly landingTile?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  /**
   * Sent again without a new picture, the landing picture sent before
   * still holds: what it was cut for stands. Absent with no \`landing\`,
   * the page lets go of the one it has. Held only for clips, a turned
   * lift's was dropped by any update without a picture, and Play's tag
   * landed through its map, 45 levels off along its edges, in CI.
   */
  readonly keepsLanding?: true;
  /** A plain fill instead of a picture: a scrim. */
  readonly color?: string;
  /**
   * Drawn from a display list instead of a picture: one in a surface's
   * \`surfaceLive\` subtree, which the surface shows as display lists. The
   * page draws \`ops\` as it draws those (\`replayDisplayList\`), under its
   * camera, through its motion, so at rest it shows what the lists show
   * once it lands.
   */
  readonly list?: true;
  /** Of one drawn from a display list, its calls at rest, when they changed; absent, the last ones stand. */
  readonly ops?: readonly DisplayOp[];
  /**
   * The boxes that clip it on the page, in CSS pixels, rounded corners and
   * all: the ones it may cross as it moves. Absent, nothing clips it.
   */
  readonly clips?: readonly SurfaceClip[];
  /**
   * The lift it moves inside (\`motionLiftWithin\`): its \`base\`, box,
   * extent and clips are where they are with that one at rest, and the
   * page moves them all with that one's motion, then plays its own. In
   * a surface when that one is.
   */
  readonly within?: string;
  /**
   * The boxes between it and the lift it moves inside that clip it, as
   * \`clips\` with that one at rest: they move with that one.
   */
  readonly clipsWithin?: readonly SurfaceClip[];
}

/** A lift's layers composed at a moment (\`composeLift\`): where it stands, and whether it is still moving. */
export interface LiftPose {
  readonly opacity: number;
  readonly x: number;
  readonly y: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly rotate: number;
  readonly moving: boolean;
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
 * A lift's layers composed at a moment on the wall clock, as
 * \`MotionComposer\` composes them: translations and rotations add, scales
 * and opacities multiply.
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
 * A pose as a map within the node's parent's layout pixels, as the canvas
 * applies a transform (\`applyTransformTo\`): moved, then turned and scaled
 * about the pivot. \`[a, b, c, d, e, f]\`.
 */
export function poseMatrix(
  box: LiftRect,
  motion: MotionLift,
  pose: LiftPose
): [number, number, number, number, number, number] {
  const ox = box.x + motion.pivotX;
  const oy = box.y + motion.pivotY;
  const cos = Math.cos(pose.rotate);
  const sin = Math.sin(pose.rotate);
  const a = cos * pose.scaleX;
  const b = sin * pose.scaleX;
  const c = -sin * pose.scaleY;
  const d = cos * pose.scaleY;
  return [a, b, c, d, pose.x + ox - (a * ox + c * oy), pose.y + oy - (b * ox + d * oy)];
}

/** How often \`motionLiftReach\` looks at a motion, in milliseconds, and for how long at most. */
const REACH_STEP_MS = 1000 / 60;
const REACH_LONGEST_MS = 3000;

/**
 * Everywhere a rectangle of the node's (its extent) goes from \`wall\` until
 * its motion settles, in its parent's layout pixels: what the node may
 * paint over while the page plays it. Looked at once a display frame, so
 * a spring's overshoot is in it; past three seconds, what is left of a
 * motion counts as where it then is.
 */
export function motionLiftReach(motion: MotionLift, box: LiftRect, rect: LiftRect, wall: number): LiftRect {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (let at = 0; at <= REACH_LONGEST_MS; at += REACH_STEP_MS) {
    const pose = composeLift(motion, wall + at);
    const [a, b, c, d, e, f] = poseMatrix(box, motion, pose);
    for (const [x, y] of [
      [rect.x, rect.y],
      [rect.x + rect.width, rect.y],
      [rect.x, rect.y + rect.height],
      [rect.x + rect.width, rect.y + rect.height]
    ] as const) {
      const px = a * x + c * y + e;
      const py = b * x + d * y + f;
      left = Math.min(left, px);
      top = Math.min(top, py);
      right = Math.max(right, px);
      bottom = Math.max(bottom, py);
    }
    if (!pose.moving) {
      break;
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
