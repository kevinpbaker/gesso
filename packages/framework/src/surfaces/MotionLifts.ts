import { UiNodeType, type UiNode } from 'gesso-core';
import {
  describeNodeMotion,
  motionLiftReach,
  motionNodes,
  nodeMoving,
  paintStateOf,
  setMotionLift,
  transitionNodes,
  type LiftRect,
  type MotionDriver,
  type MotionLift,
  type PaintOrderSource,
  type ScreenWays
} from 'gesso-core/internal';

/** What `MotionLifts` reads of the layout: boxes and paint extents, the way to the screen, and paint order. */
export interface MotionLiftLayout extends PaintOrderSource {
  recordFor(node: UiNode):
    | {
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
        readonly extentMinX: number;
        readonly extentMinY: number;
        readonly extentMaxX: number;
        readonly extentMaxY: number;
        readonly paintOrder?: readonly UiNode[] | null;
        /** Whether it cuts its children to its box (\`overflow\`, a scroll view). */
        readonly clips?: boolean;
        readonly scrollable?: boolean;
        readonly scrollX?: number;
        readonly scrollY?: number;
      }
    | undefined;
  contentToScreen(node: UiNode | null, ways: ScreenWays): readonly [number, number, number, number, number, number];
}

/** How many times the lifts are weighed against each other before what is left is lifted. */
const MAX_ROUNDS = 4;

/**
 * Which moving nodes the page plays (`setMotionLift`), frame by frame: a
 * menu or a dialog coming in, a screen pushed on, a row arriving, a card
 * pressed. Their transform and opacity move on the page's frame, so a busy
 * worker does not stall them.
 *
 * A node is lifted while its `motion`, or a `transition` of its opacity,
 * moves and the page can play all of it (`describeNodeMotion`), when nothing in it or around it moves of its own,
 * nothing it lies in is hidden, and nothing painted after it on the
 * worker's canvas lies anywhere the motion takes it: the page draws a lift
 * over that canvas, so what the canvas paints over it would end up under
 * it. Another lift painted after it is no hindrance, since the page draws
 * the lifts in paint order. Everything else is drawn by the worker.
 */
export class MotionLifts {
  private readonly lifted = new Set<UiNode>();

  /** `changed` repaints a node lifted or put back, so the canvas takes it off or draws it again. */
  constructor(private readonly changed: (node: UiNode) => void) {}

  /** `now` is the frame's time, on the clock `toWallClock` turns into the page's. */
  sync(
    root: UiNode,
    driver: MotionDriver & { readonly isRunning: boolean },
    layout: MotionLiftLayout,
    toWallClock: (time: number) => number,
    now: number
  ): void {
    const next = driver.isRunning ? liftable(root, driver, layout, toWallClock, now) : new Map<UiNode, Lifted>();
    for (const node of this.lifted) {
      if (!next.has(node) && setMotionLift(node, null)) {
        this.changed(node);
      }
    }
    this.lifted.clear();
    for (const [node, { lift, within }] of next) {
      this.lifted.add(node);
      if (setMotionLift(node, lift, within)) {
        this.changed(node);
      }
    }
  }

  /**
   * Marks each lifted node whose motion has ended, so the frame that puts
   * it back is drawn. That frame runs only for what is dirty, and a last
   * tick can write nothing new: a retargeted motion that eased its final
   * hundredth of a pixel away wrote the value it had, no frame came, and
   * the page held the lift over the landed node for good. Called after the
   * tick, before the frame's dirt is collected.
   */
  markEnded(driver: MotionDriver): void {
    for (const node of this.lifted) {
      if (!nodeMoving(node, driver)) {
        this.changed(node);
      }
    }
  }

  /** Puts every lift back. */
  dispose(): void {
    for (const node of this.lifted) {
      setMotionLift(node, null);
    }
    this.lifted.clear();
  }
}

/** One node the page could play: its motion, and where it may paint on the screen. */
interface Candidate {
  readonly node: UiNode;
  readonly lift: MotionLift;
  readonly reach: LiftRect;
  /** The moving node it lies in, nearest first: the page moves it with that one. */
  readonly within?: UiNode;
}

/** A node the page plays, and the lifted node it moves inside. */
interface Lifted {
  readonly lift: MotionLift;
  readonly within?: UiNode;
}

/** The moving nodes under `root` the page may play this frame, with their motion. */
function liftable(
  root: UiNode,
  driver: MotionDriver,
  layout: MotionLiftLayout,
  toWallClock: (time: number) => number,
  now: number
): Map<UiNode, Lifted> {
  const moving = new Set<UiNode>();
  for (const nodes of [motionNodes(), transitionNodes()]) {
    for (const node of nodes) {
      if (layout.recordFor(node) !== undefined && nodeMoving(node, driver)) {
        moving.add(node);
      }
    }
  }
  if (moving.size === 0) {
    return new Map();
  }
  // A node inside another that moves is drawn in that one's frame: the page moves it with that one, then plays its
  // own motion (\`motionLiftWithin\`). Where it cannot, the outer one's picture would hold the inner one still, and
  // neither is lifted.
  const outers = new Map<UiNode, UiNode>();
  for (const node of moving) {
    for (let at = node.parent; at !== null; at = at.parent) {
      if (moving.has(at)) {
        outers.set(node, at);
        break;
      }
    }
  }
  const ways: ScreenWays = new Map();
  const wall = toWallClock(now);
  const candidates: Candidate[] = [];
  for (const node of moving) {
    if (!under(node, root) || hidden(node, moving) || keptOnWorker(node)) {
      continue;
    }
    const lift = describeNodeMotion(node, driver, toWallClock);
    const rec = layout.recordFor(node);
    if (lift === null || rec === undefined) {
      continue;
    }
    const inked = inkedExtent(node, rec, layout, INKED_DEPTH);
    const within = outers.get(node);
    if (inked === null) {
      // It draws nothing: nothing drawn after it can be in its way.
      const reach = { x: rec.x, y: rec.y, width: 0, height: 0 };
      candidates.push(within === undefined ? { node, lift, reach } : { node, lift, reach, within });
      continue;
    }
    const reach = motionLiftReach(lift, rec, inked, wall);
    const screen = onScreen(reach, layout.contentToScreen(node.parent, ways));
    const seen = cutByAncestors(screen, node, layout, ways);
    if (within !== undefined) {
      // Seen where the one it is inside takes it: measured where that one is now, a card in a screen pushed in from
      // past the edge was out of sight, and the screen with it was left to the worker.
      candidates.push({ node, lift, reach: seen ?? screen, within });
    } else if (seen !== null) {
      candidates.push({ node, lift, reach: seen });
    }
  }
  // Weighed until it holds: a candidate given back to the worker is drawn on its canvas, under every lift.
  let kept = keepNested(candidates, outers);
  for (let round = 0; round < MAX_ROUNDS && kept.length > 0; round++) {
    const lifted = new Set(kept.map(each => each.node));
    const clear = keepNested(
      kept.filter(each => !paintedOver(each, root, lifted, layout, ways)),
      outers
    );
    if (clear.length === kept.length) {
      break;
    }
    kept = clear;
  }
  return new Map(
    kept.map(each => [
      each.node,
      each.within === undefined ? { lift: each.lift } : { lift: each.lift, within: each.within }
    ])
  );
}

/**
 * The candidates whose nesting the page can play: a node inside a moving
 * one only with that one lifted, which carries it however it moves (the
 * page turns the clips between them with it, and fades the two as one
 * picture, as the worker fades a node and its subtree); and a moving node
 * only with every moving node inside it lifted, or its picture would hold
 * them still.
 */
function keepNested(candidates: readonly Candidate[], outers: ReadonlyMap<UiNode, UiNode>): Candidate[] {
  let kept = new Set(candidates);
  const byNode = new Map(candidates.map(each => [each.node, each]));
  for (;;) {
    const next = new Set<Candidate>();
    for (const each of kept) {
      const outer = each.within === undefined ? undefined : byNode.get(each.within);
      if (each.within !== undefined && (outer === undefined || !kept.has(outer))) {
        continue;
      }
      next.add(each);
    }
    // A moving node with one inside it that is not lifted: its picture would hold that one still.
    for (const [inner, outer] of outers) {
      const candidate = byNode.get(inner);
      if (candidate === undefined || !next.has(candidate)) {
        const holder = byNode.get(outer);
        if (holder !== undefined) {
          next.delete(holder);
        }
      }
    }
    if (next.size === kept.size) {
      return candidates.filter(each => next.has(each));
    }
    kept = next;
  }
}

/** Whether a node is under the root that is drawn: one being taken out of the tree is not. */
function under(node: UiNode, root: UiNode): boolean {
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    if (at === root) {
      return true;
    }
  }
  return false;
}

/** Whether a node draws nothing, itself or under it: hidden, or wholly transparent. */
function unseen(node: UiNode): boolean {
  const opacity = node.properties.get('opacity');
  return node.properties.get('visible') === false || (typeof opacity === 'number' && opacity <= 0);
}

/**
 * Where a node's motion can be seen on screen: its reach cut by every
 * ancestor that clips. Null when it cannot be seen at all. Each clip is
 * taken as its box, which for a rounded one is a little more than it
 * shows: never less.
 */
function cutByAncestors(reach: LiftRect, node: UiNode, layout: MotionLiftLayout, ways: ScreenWays): LiftRect | null {
  let seen = reach;
  for (let at = node.parent; at !== null; at = at.parent) {
    const rec = layout.recordFor(at);
    if (rec?.clips !== true) {
      continue;
    }
    // Its own box as it is drawn: through its own transform, but not its scroll, which moves only what is in it.
    const scrollX = rec.scrollable === true ? (rec.scrollX ?? 0) : 0;
    const scrollY = rec.scrollable === true ? (rec.scrollY ?? 0) : 0;
    const box = onScreen({ ...rec, x: rec.x + scrollX, y: rec.y + scrollY }, layout.contentToScreen(at, ways));
    const x = Math.max(seen.x, box.x);
    const y = Math.max(seen.y, box.y);
    const right = Math.min(seen.x + seen.width, box.x + box.width);
    const bottom = Math.min(seen.y + seen.height, box.y + box.height);
    if (right <= x || bottom <= y) {
      return null;
    }
    seen = { x, y, width: right - x, height: bottom - y };
  }
  return seen;
}

/** Whether it, or a node it is in, says `pageMotion: false`: its motion is the worker's to draw. */
function keptOnWorker(node: UiNode): boolean {
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    if (at.properties.get('pageMotion') === false) {
      return true;
    }
  }
  return false;
}

/**
 * Whether a node, or anything it lies in, is hidden: not visible, or an
 * ancestor faded out. Not by a moving one's fade, which the page plays
 * with it: a card in a dialog fading in from nothing is lifted with it.
 */
function hidden(node: UiNode, moving: ReadonlySet<UiNode>): boolean {
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    const opacity = at.properties.get('opacity');
    if (
      at.properties.get('visible') === false ||
      (at !== node && !moving.has(at) && typeof opacity === 'number' && opacity <= 0)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Whether the worker's canvas paints anything after the candidate where
 * its motion takes it: a box that draws something of its own, outside the
 * candidate and not in a lift, after it in paint order. One walk in paint
 * order, which passes over a subtree whose paint extent misses the reach,
 * except on the way down to the candidate, where the walk learns what
 * comes after it.
 */
function paintedOver(
  candidate: Candidate,
  root: UiNode,
  lifted: ReadonlySet<UiNode>,
  layout: MotionLiftLayout,
  ways: ScreenWays
): boolean {
  const reach = candidate.reach;
  const path = new Set<UiNode>();
  for (let at: UiNode | null = candidate.node; at !== null; at = at.parent) {
    path.add(at);
  }
  let after = false;
  const visit = (node: UiNode): boolean => {
    if (node === candidate.node) {
      after = true;
      return false;
    }
    const rec = layout.recordFor(node);
    // Another lift is drawn by the page, in paint order, under the candidate or over it: never in its way.
    // Nor is what is not drawn at all.
    if (rec === undefined || lifted.has(node) || unseen(node)) {
      return false;
    }
    const toScreen = layout.contentToScreen(node.parent, ways);
    if (!path.has(node) && !meets(onScreen(extentOf(rec), toScreen), reach)) {
      return false;
    }
    if (after && inksWithin(node, onScreen(rec, toScreen), rec.width, reach)) {
      return true;
    }
    for (const child of paintedChildren(node, layout)) {
      if (visit(child)) {
        return true;
      }
    }
    return false;
  };
  return visit(root);
}

/** A box's children in the order it paints them: as \`zIndex\` put them, fragments opened, as \`paintKey\` counts them. */
function paintedChildren(node: UiNode, layout: MotionLiftLayout): readonly UiNode[] {
  const order = layout.recordFor(node)?.paintOrder;
  if (order != null) {
    return order;
  }
  const children: UiNode[] = [];
  const open = (parent: UiNode): void => {
    for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
      if (child.type === UiNodeType.Fragment) {
        open(child);
      } else {
        children.push(child);
      }
    }
  };
  open(node);
  return children;
}

/**
 * What a node and its subtree draw on, in its parent's layout pixels: its
 * extent, less its own box where it draws nothing of its own. A drawer
 * that slides in a box the size of the screen and draws only at its edge
 * reached all of the screen: the bar shown over the screen's foot when
 * Mockz's tray closed met that reach, and the tray was drawn by the worker,
 * the whole window copied to the page on each frame of its slide.
 * Looked into through boxes that draw nothing, not clip, not scroll and
 * are not transformed, \`depth\` deep and \`INKED_CHILDREN\` wide; past
 * that, or where unsure, its extent. Null where it draws nothing at all.
 */
function inkedExtent(
  node: UiNode,
  rec: NonNullable<ReturnType<MotionLiftLayout['recordFor']>>,
  layout: MotionLiftLayout,
  depth: number
): LiftRect | null {
  const whole = extentOf(rec);
  if (depth <= 0 || rec.clips === true || rec.scrollable === true || drawsOwn(node)) {
    return whole;
  }
  const children = paintedChildren(node, layout);
  if (children.length > INKED_CHILDREN) {
    return whole;
  }
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const child of children) {
    const at = layout.recordFor(child);
    if (at === undefined || unseen(child)) {
      continue;
    }
    if (child.properties.get('transform') !== undefined) {
      return whole;
    }
    const inked = inkedExtent(child, at, layout, depth - 1);
    if (inked === null) {
      continue;
    }
    left = Math.min(left, inked.x);
    top = Math.min(top, inked.y);
    right = Math.max(right, inked.x + inked.width);
    bottom = Math.max(bottom, inked.y + inked.height);
  }
  return right < left ? null : { x: left, y: top, width: right - left, height: bottom - top };
}

/** Whether a box draws anything of its own: a fill, a border, a picture, a drawing. */
function drawsOwn(node: UiNode): boolean {
  if (node.type === UiNodeType.Paint || node.decorations !== null) {
    return true;
  }
  const paint = paintStateOf(node);
  return fills(paint) || paint.borderWidth > 0;
}

/** How deep \`inkedExtent\` looks through boxes that draw nothing. */
const INKED_DEPTH = 4;
/** The most children \`inkedExtent\` looks at in one box. */
const INKED_CHILDREN = 16;

/** What a node and its subtree paint, in its parent's layout pixels. */
function extentOf(rec: {
  readonly extentMinX: number;
  readonly extentMinY: number;
  readonly extentMaxX: number;
  readonly extentMaxY: number;
}): LiftRect {
  return {
    x: rec.extentMinX,
    y: rec.extentMinY,
    width: rec.extentMaxX - rec.extentMinX,
    height: rec.extentMaxY - rec.extentMinY
  };
}

/**
 * Whether a box draws anything of its own: a fill, a border, a shadow,
 * text, a picture, a drawing. Its own box stands for where; a shadow past
 * it is in its parent's extent, which the walk tests before it.
 */
/**
 * Whether a node draws anything of its own inside the reach, given its
 * box on screen. A box that draws only a border draws only its ring: an
 * outline around the reach does not cover it.
 */
function inksWithin(node: UiNode, box: LiftRect, width: number, reach: LiftRect): boolean {
  if (!meets(box, reach)) {
    return false;
  }
  if (node.type === UiNodeType.Paint || node.decorations !== null) {
    return true;
  }
  const paint = paintStateOf(node);
  if (fills(paint)) {
    return true;
  }
  if (paint.borderWidth <= 0) {
    return false;
  }
  const ring = Math.min(paint.borderWidth * (width > 0 ? box.width / width : 1), box.width / 2, box.height / 2);
  return [
    { x: box.x, y: box.y, width: box.width, height: ring },
    { x: box.x, y: box.y + box.height - ring, width: box.width, height: ring },
    { x: box.x, y: box.y, width: ring, height: box.height },
    { x: box.x + box.width - ring, y: box.y, width: ring, height: box.height }
  ].some(side => meets(side, reach));
}

/** Whether a node's paint covers its box, or spills out of it: anything but a border. */
function fills(paint: ReturnType<typeof paintStateOf>): boolean {
  return (
    paint.backgroundColor !== undefined ||
    paint.backgroundGradient !== undefined ||
    paint.image !== undefined ||
    paint.video !== undefined ||
    paint.text !== undefined ||
    paint.editor !== undefined ||
    paint.boxShadows.length > 0 ||
    paint.backdropBlur > 0
  );
}

/** A rectangle through a map, as the box that holds it. */
function onScreen(
  rect: LiftRect,
  [a, b, c, d, e, f]: readonly [number, number, number, number, number, number]
): LiftRect {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const x of [rect.x, rect.x + rect.width]) {
    for (const y of [rect.y, rect.y + rect.height]) {
      const px = a * x + c * y + e;
      const py = b * x + d * y + f;
      left = Math.min(left, px);
      top = Math.min(top, py);
      right = Math.max(right, px);
      bottom = Math.max(bottom, py);
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Whether two rectangles overlap by more than a hair. */
function meets(one: LiftRect, other: LiftRect): boolean {
  return (
    one.x < other.x + other.width - 0.01 &&
    other.x < one.x + one.width - 0.01 &&
    one.y < other.y + other.height - 0.01 &&
    other.y < one.y + one.height - 0.01
  );
}
