import {
  compareKeys,
  describeMotion,
  motionRunning,
  paintKey,
  setMotionLift,
  type MotionDriver,
  type MotionLift,
  type PaintOrderSource,
  type UiNode
} from 'gesso-core';

/** What `MotionLifts` reads of the layout: paint order, and where a box is on the screen. */
export interface MotionLiftLayout extends PaintOrderSource {
  screenBox(node: UiNode): { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** How far past its box a lifted node may paint (a panel's shadow), for what covers it. */
const SHADOW_REACH = 32;
/** The most nodes looked at in one overlay layer for motion: a layer holding more is left alone. */
const MAX_WALK = 4000;

/**
 * Which moving overlays the page plays (`setMotionLift`), frame by frame:
 * a menu, a dialog, a scrim, a toast coming in or going, its transform and
 * opacity moved on the page's frame, so a busy worker does not stall it.
 *
 * A node in an overlay layer is lifted while its `motion` moves and the
 * page can play all of it (`describeMotion`), when nothing in it moves of
 * its own, nothing it lies in is hidden, and no overlay painted after it
 * covers it: the page draws a lift over the whole canvas, so what the
 * canvas paints over it would end up under it. Everything else is drawn
 * by the worker, as before.
 */
export class MotionLifts {
  private readonly lifted = new Set<UiNode>();

  /** `changed` repaints a node lifted or put back, so the canvas takes it off or draws it again. */
  constructor(private readonly changed: (node: UiNode) => void) {}

  sync(
    layers: Iterable<UiNode>,
    driver: MotionDriver & { readonly isRunning: boolean },
    layout: MotionLiftLayout,
    toWallClock: (time: number) => number
  ): void {
    const next = new Map<UiNode, MotionLift>();
    if (driver.isRunning) {
      const all = [...layers];
      for (const layer of all) {
        const found: { node: UiNode; lift: MotionLift }[] = [];
        if (!visit(layer, driver, toWallClock, found, { left: MAX_WALK })) {
          continue;
        }
        for (const each of found) {
          if (!hiddenUpTo(each.node, layer) && !covered(each.node, layer, all, layout)) {
            next.set(each.node, each.lift);
          }
        }
      }
    }
    for (const node of this.lifted) {
      if (!next.has(node) && setMotionLift(node, null)) {
        this.changed(node);
      }
    }
    this.lifted.clear();
    for (const [node, lift] of next) {
      this.lifted.add(node);
      if (setMotionLift(node, lift)) {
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

/**
 * Walks a subtree for the outermost moving nodes the page can play,
 * into `found`; whether anything in it moves. False also once the walk has
 * looked at too many nodes, which leaves the layer to the worker.
 */
function visit(
  node: UiNode,
  driver: MotionDriver,
  toWallClock: (time: number) => number,
  found: { node: UiNode; lift: MotionLift }[],
  budget: { left: number }
): boolean {
  if (--budget.left < 0) {
    return false;
  }
  const at = found.length;
  let inside = false;
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    inside = visit(child, driver, toWallClock, found, budget) || inside;
    if (budget.left < 0) {
      return false;
    }
  }
  if (!motionRunning(node, driver)) {
    return inside;
  }
  // Something in it moves of its own: a picture of it would go out of date on every frame.
  found.length = at;
  if (!inside) {
    const lift = describeMotion(node, driver, toWallClock);
    if (lift !== null) {
      found.push({ node, lift });
    }
  }
  return true;
}

/** Whether a node, or anything between it and its layer, is hidden. */
function hiddenUpTo(node: UiNode, layer: UiNode): boolean {
  for (let at: UiNode | null = node; at !== null && at !== layer; at = at.parent) {
    const opacity = at.properties.get('opacity');
    if (at.properties.get('visible') === false || (typeof opacity === 'number' && opacity <= 0 && at !== node)) {
      return true;
    }
  }
  return false;
}

/** The child of `layer` a node lies in: its overlay entry. */
function entryOf(node: UiNode, layer: UiNode): UiNode | null {
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    if (at.parent === layer) {
      return at;
    }
  }
  return null;
}

/**
 * Whether an overlay entry painted after the node's own draws over it: one
 * that holds anything (an empty backdrop draws nothing) and whose box
 * meets the node's, its shadow's reach included.
 */
function covered(node: UiNode, layer: UiNode, layers: readonly UiNode[], layout: MotionLiftLayout): boolean {
  const own = entryOf(node, layer);
  if (own === null) {
    return true;
  }
  let root: UiNode = layer;
  while (root.parent !== null) {
    root = root.parent;
  }
  const indexes = new Map<UiNode, Map<UiNode, number>>();
  const ownKey = paintKey(own, root, layout, indexes);
  if (ownKey === null) {
    return true;
  }
  const box = layout.screenBox(node);
  const reach = {
    left: box.x - SHADOW_REACH,
    top: box.y - SHADOW_REACH,
    right: box.x + box.width + SHADOW_REACH,
    bottom: box.y + box.height + SHADOW_REACH
  };
  for (const each of layers) {
    for (let entry = each.firstChild; entry !== null; entry = entry.nextSibling) {
      if (entry === own || entry.firstChild === null) {
        continue;
      }
      const key = paintKey(entry, root, layout, indexes);
      if (key === null || compareKeys(key, ownKey) <= 0) {
        continue;
      }
      const other = layout.screenBox(entry);
      if (
        other.x < reach.right &&
        other.x + other.width > reach.left &&
        other.y < reach.bottom &&
        other.y + other.height > reach.top
      ) {
        return true;
      }
    }
  }
  return false;
}
