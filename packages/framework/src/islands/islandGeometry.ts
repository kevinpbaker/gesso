import { UiNodeType, type UiNode } from 'gesso-core';
import { compareKeys, paintKey, pointerEventsOf } from 'gesso-core/internal';
import type { IslandRect } from './IslandProtocol';

/**
 * The part of the layout engine an island's placement is read from.
 * `LayoutEngine` is one; a spec passes a table.
 */
export interface IslandGeometrySource {
  recordFor(node: UiNode):
    | {
        readonly width: number;
        readonly height: number;
        readonly clips: boolean;
        readonly lifted: boolean;
        readonly scrollable: boolean;
        /** The order \`zIndex\` gave its children, where it reordered them (see \`paintKey\`). */
        readonly paintOrder?: readonly UiNode[] | null;
      }
    | undefined;
  screenBox(node: UiNode): IslandRect;
  allStickyNodes(): ReadonlySet<UiNode>;
}

/** Where an island is seen, how much of it, and what covers it. */
export interface IslandGeometry {
  readonly visible: boolean;
  readonly box: IslandRect;
  readonly clip: IslandRect;
  readonly cuts: IslandRect[];
  readonly opacity: number;
  /**
   * Something transparent that takes presses lies over the island: the
   * backdrop a menu or a popover spreads to close on an outside press.
   * The element stays in sight and takes no pointer, so the press goes
   * to the backdrop as it would over any canvas content.
   */
  readonly inert: boolean;
}

const EMPTY: IslandRect = { x: 0, y: 0, width: 0, height: 0 };

/**
 * Reads an island's placement from this frame's layout.
 *
 * The clip is the viewport cut down by every clipping ancestor's box, as
 * the renderer clips the node's paint, up to a lifted node: what is
 * lifted paints above the tree and outside its ancestors' clips. The
 * opacity is the product of the node's and its ancestors', so a dialog
 * fading in fades its fields with it. A node under `visible: false` is
 * not visible, whatever its box says.
 *
 * The cuts are what the canvas draws over the island, which the element
 * has to be cut away under, or a menu opened over a field would open
 * under the field:
 *
 *   - every entry of an overlay layer, unless the island is in that
 *     layer, when only the entries after its own (store order is paint
 *     order there). An entry that paints nothing, the backdrop a menu
 *     spreads to close on an outside press, does not cut: it makes the
 *     island `inert` instead;
 *   - every sticky node scrolled by a container the island is scrolled
 *     by too, which is a header stuck over a form scrolled under it.
 *
 * Rectangles, all of them: a menu's rounded corner is cut square, and
 * canvas content that is neither overlaid nor sticky does not cut (it is
 * drawn under the element). Both are said where islands are documented.
 */
export function islandGeometry(
  node: UiNode,
  source: IslandGeometrySource,
  viewport: IslandRect,
  layers: Iterable<UiNode>
): IslandGeometry {
  const rec = source.recordFor(node);
  if (rec === undefined || !(rec.width > 0) || !(rec.height > 0)) {
    return { visible: false, box: EMPTY, clip: EMPTY, cuts: [], opacity: 0, inert: false };
  }
  const box = source.screenBox(node);
  let clip: IslandRect | null = viewport;
  let opacity = 1;
  let shown = true;
  let lifted = rec.lifted;
  for (let current: UiNode | null = node; current !== null; current = current.parent) {
    if (current.properties.get('visible') === false) {
      shown = false;
    }
    const own = current.properties.get('opacity');
    if (typeof own === 'number') {
      opacity *= own;
    }
    if (current === node || lifted) {
      continue;
    }
    const ancestor = source.recordFor(current);
    if (ancestor === undefined) {
      continue;
    }
    if (ancestor.clips && clip !== null) {
      clip = intersect(clip, source.screenBox(current));
    }
    lifted = ancestor.lifted;
  }
  const seen = clip === null ? null : intersect(clip, box);
  if (!shown || opacity <= 0 || seen === null) {
    return { visible: false, box, clip: clip ?? EMPTY, cuts: [], opacity, inert: false };
  }
  const cuts: IslandRect[] = [];
  let inert = false;
  const cutBy = (other: UiNode, entry: boolean): void => {
    const cut = intersect(seen, source.screenBox(other));
    if (cut === null) {
      return;
    }
    if (entry && other.firstChild === null && other.properties.get('backgroundColor') === undefined) {
      // Paints nothing: an outside-press backdrop. It takes the press
      // and hides nothing.
      inert = true;
    } else {
      cuts.push(cut);
    }
  };
  for (const layer of layers) {
    // A layer in a hidden subtree draws nothing, so cuts nothing.
    if (hiddenFrom(layer)) {
      continue;
    }
    // Outside the layer, all of it is above; inside, what comes after.
    let above = !contains(layer, node);
    for (const entry of entriesOf(layer)) {
      if (above) {
        cutBy(entry, true);
      } else if (contains(entry, node)) {
        above = true;
      }
    }
  }
  const scrollers = scrollersOf(node, source);
  if (scrollers.size > 0) {
    for (const sticky of source.allStickyNodes()) {
      if (related(sticky, node)) {
        continue;
      }
      const scroller = nearestScroller(sticky, source);
      if (scroller !== null && scrollers.has(scroller)) {
        cutBy(sticky, false);
      }
    }
  }
  return { visible: true, box, clip: clip ?? EMPTY, cuts, opacity, inert };
}

/**
 * What the overlay layers lay over the canvas, on the screen and inside
 * the viewport: the box of every entry they show, or of the layer itself
 * when it takes presses (a page an app draws over its board in the tree,
 * marked with `IslandService.markLayer`, as the runtime's layer is).
 *
 * A backdrop that paints nothing counts, since it takes the press and
 * the wheel outside its menu. A box that takes no presses itself (the
 * runtime's layer, a centred dialog's span, an entry laid over its
 * anchor) counts as the boxes inside it that do. Pointer events are
 * inherited as the hit tester has them: under 'none', only a box that
 * sets 'auto' again counts, so a layer marked inside a pass-through
 * chrome (cards floating over a board) covers its own box. A hidden
 * box, or a layer in a hidden subtree, does not count. A surface whose
 * camera the page moves takes no wheel or pinch over these: they go to
 * the worker, to what is drawn there (see `SurfaceShellUpdate.covers`).
 */
export function overlayCovers(
  source: IslandGeometrySource,
  viewport: IslandRect,
  layers: Iterable<UiNode>
): IslandRect[] {
  const covers: IslandRect[] = [];
  const cover = (node: UiNode, inheritsNone: boolean): void => {
    if (hidden(node)) {
      return;
    }
    const own = node.properties.get('pointerEvents');
    const none = own === 'none' ? true : own === 'auto' ? false : inheritsNone;
    if (none || node.properties.get('hitTestable') === false) {
      for (const entry of entriesOf(node)) {
        cover(entry, none);
      }
      return;
    }
    const rec = source.recordFor(node);
    if (rec === undefined || !(rec.width > 0) || !(rec.height > 0)) {
      return;
    }
    const seen = intersect(viewport, source.screenBox(node));
    if (seen !== null) {
      covers.push(seen);
    }
  };
  for (const layer of layers) {
    if (!hiddenFrom(layer.parent)) {
      cover(layer, pointerEventsOf(layer.parent) === 'none');
    }
  }
  return covers;
}

/**
 * The overlay layers' covers (\`overlayCovers\`), each naming the
 * \`surfaces\` drawn in its layer or one above it (\`spares\`): a cover is
 * not over those, and they take the wheel under it. A surface in no layer
 * is under them all.
 */
export function coversSparing(
  source: IslandGeometrySource,
  viewport: IslandRect,
  layers: Iterable<UiNode>,
  surfaces: ReadonlyMap<string, UiNode>
): (IslandRect & { spares?: readonly string[] })[] {
  const order = [...layers];
  if (surfaces.size === 0) {
    return overlayCovers(source, viewport, order);
  }
  // By where each is painted, as the canvas paints them: a surface painted after a layer opens (in it, or
  // above it) is over the layer's covers, and takes the wheel there.
  let root: UiNode | null = order[0] ?? null;
  while (root?.parent != null) {
    root = root.parent;
  }
  const indexes = new Map<UiNode, Map<UiNode, number>>();
  const keyOf = (node: UiNode): number[] | null =>
    root === null ? null : node === root ? [] : paintKey(node, root, source, indexes);
  const surfaceKeys = [...surfaces].map(([id, node]) => ({ id, key: keyOf(node) }));
  return order.flatMap(layer => {
    const layerKey = keyOf(layer);
    const spares =
      layerKey === null
        ? []
        : // At zero, the layer is the surface (a page that scrolls on the page, marked as a layer): it is in its layer.
          surfaceKeys.filter(each => each.key !== null && compareKeys(each.key, layerKey) >= 0).map(each => each.id);
    const rects = overlayCovers(source, viewport, [layer]);
    return spares.length === 0 ? rects : rects.map(rect => ({ ...rect, spares }));
  });
}

/** Whether a node draws nothing of itself or what is in it: `visible: false`, or no opacity. */
function hidden(node: UiNode): boolean {
  if (node.properties.get('visible') === false) {
    return true;
  }
  const opacity = node.properties.get('opacity');
  return typeof opacity === 'number' && opacity <= 0;
}

/** Whether the node or one of its ancestors is hidden. */
function hiddenFrom(node: UiNode | null): boolean {
  for (let current = node; current !== null; current = current.parent) {
    if (hidden(current)) {
      return true;
    }
  }
  return false;
}

/** The overlap of two rectangles, or null when they do not overlap. */
export function intersect(a: IslandRect, b: IslandRect): IslandRect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  if (right <= x || bottom <= y) {
    return null;
  }
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * What is left of `from` once every rectangle in `cuts` is taken away,
 * as rectangles that do not overlap.
 *
 * Each cut splits every piece it touches into at most four (the bands
 * above and below it, and the parts beside it between them), so holes
 * that overlap each other come out right. A `clip-path` with the
 * even-odd rule, which is the obvious way to punch holes, would fill a
 * place two holes share back in.
 */
export function subtractRects(from: IslandRect, cuts: readonly IslandRect[]): IslandRect[] {
  let pieces: IslandRect[] = [from];
  for (const cut of cuts) {
    const next: IslandRect[] = [];
    for (const piece of pieces) {
      const overlap = intersect(piece, cut);
      if (overlap === null) {
        next.push(piece);
        continue;
      }
      const right = piece.x + piece.width;
      const bottom = piece.y + piece.height;
      const overlapBottom = overlap.y + overlap.height;
      const overlapRight = overlap.x + overlap.width;
      if (overlap.y > piece.y) {
        next.push({ x: piece.x, y: piece.y, width: piece.width, height: overlap.y - piece.y });
      }
      if (overlapBottom < bottom) {
        next.push({ x: piece.x, y: overlapBottom, width: piece.width, height: bottom - overlapBottom });
      }
      if (overlap.x > piece.x) {
        next.push({ x: piece.x, y: overlap.y, width: overlap.x - piece.x, height: overlap.height });
      }
      if (overlapRight < right) {
        next.push({ x: overlapRight, y: overlap.y, width: right - overlapRight, height: overlap.height });
      }
    }
    pieces = next;
  }
  return pieces;
}

/**
 * A layer's entries in paint order: its children, with a fragment (what
 * an observable child is realised as) read through to its own.
 */
function entriesOf(layer: UiNode): UiNode[] {
  const entries: UiNode[] = [];
  const visit = (parent: UiNode): void => {
    for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
      if (child.type === UiNodeType.Fragment) {
        visit(child);
      } else {
        entries.push(child);
      }
    }
  };
  visit(layer);
  return entries;
}

/** Whether one node is the other or contains it. */
function related(a: UiNode, b: UiNode): boolean {
  return contains(a, b) || contains(b, a);
}

function contains(ancestor: UiNode, node: UiNode): boolean {
  for (let current: UiNode | null = node; current !== null; current = current.parent) {
    if (current === ancestor) {
      return true;
    }
  }
  return false;
}

function scrollersOf(node: UiNode, source: IslandGeometrySource): Set<UiNode> {
  const found = new Set<UiNode>();
  for (let current = node.parent; current !== null; current = current.parent) {
    if (source.recordFor(current)?.scrollable === true) {
      found.add(current);
    }
  }
  return found;
}

function nearestScroller(node: UiNode, source: IslandGeometrySource): UiNode | null {
  for (let current = node.parent; current !== null; current = current.parent) {
    if (source.recordFor(current)?.scrollable === true) {
      return current;
    }
  }
  return null;
}
