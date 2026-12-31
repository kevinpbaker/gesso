import { UiNodeType, type UiNode } from 'gesso-core';
import {
  allowOwnSurface,
  isPaintVisible,
  overflowsForScrollbar,
  paintStateOf,
  parseTransform,
  scrollBounds,
  surfaceIdOf,
  type LayoutRecord,
  type StickyTerms
} from 'gesso-core/internal';
import type { Subscription } from 'rxjs';

import type { SurfaceAxis, SurfaceBounds, SurfaceCamera } from './SurfaceProtocol';
import type { SurfaceRegistry, SurfaceView } from './SurfaceRegistry';

/** What the runtime's layout gives this: the scroll containers and their records. */
export interface ScrollSurfaceLayout {
  scrollContainers(): Iterable<UiNode>;
  recordFor(node: UiNode): LayoutRecord | undefined;
  /** Fields that scroll their own text: a box with one in it is not scrolled by the page. */
  textScrollContainers?(): Iterable<UiNode>;
  /** Sticky boxes: one in a box the page scrolls is held where it sticks by the page (\`stickyTerms\`). */
  stickyBoxes?(): Iterable<UiNode>;
  /**
   * What a sticky box sticks inside, and how its shift follows that
   * box's offset: one whose scroll container the page scrolls is held by
   * the page. A layout without it leaves the box's scroll container here.
   */
  stickyTerms?(node: UiNode): StickyTerms | null;
}

interface Synced {
  readonly view: SurfaceView;
  readonly subscription: Subscription;
  /** The options last sent, as a key: sent again only when they change. */
  configured: string;
  seen: number;
  /** The scale the boxes above draw it at (\`scaleAbove\`), the camera's: its offsets are this many CSS pixels each. */
  scale: number;
  /** How far it scrolls, and when that last got less: the page then moves it to the end there is. */
  reach: { readonly x: number; readonly y: number };
  shortAt: number;
}

/** How long after a container's content got shorter a move to its end is the page's, and no person's. */
const SHORTENED_MS = 500;

/**
 * Scroll containers that are surfaces: scrolled by the page, on its own
 * frame, rather than by this thread.
 *
 * A scroll container with a `surface` id, whose one child is its
 * `surfaceContent` at its top left, is shown by the page as a surface:
 * the page moves the camera on the wheel and the drag, and a stall here
 * stalls nothing on screen. This keeps the container's scroll offset and
 * the camera one: where the page puts the camera is written to the
 * container's `scrollX` and `scrollY`, as this thread's own scrolling
 * writes them, so hit tests, holds, semantics and `scrollPosition` follow
 * it a frame behind; a scroll this thread makes (`scrollIntoView`, a key,
 * a bound `scrollY`) is sent to the page as the camera. The page is told
 * the content's size, so it pans only as far as there is to scroll.
 *
 * Off a render worker there is no page to show surfaces, and the
 * container scrolls here, as any other: the camera it is sent is kept and
 * nothing reads it.
 */
export class ScrollSurfaces {
  private readonly synced = new Map<UiNode, Synced>();
  private pass = 0;

  constructor(
    private readonly registry: SurfaceRegistry,
    /**
     * Asks for a frame for a container whose offset the page moved: a
     * property write alone asks for none. `byHand`: a person moved it.
     */
    private readonly scrolled: (node: UiNode, byHand: boolean) => void
  ) {}

  /**
   * Brings every surface scroll container and its camera into step; after
   * each frame's layout. \`wheelListeners\`: the nodes that hear the wheel
   * themselves. \`shown\`: whether a page shows the surfaces (the runtime
   * has \`onSurfaces\`). Without one, none is a surface: a picture drawn off
   * screen (\`renderFrame\`) had a hole for each, which nothing filled.
   */
  sync(
    layout: ScrollSurfaceLayout,
    wheelListeners: Iterable<UiNode> = [],
    moving: (node: UiNode) => boolean = () => false,
    shown = true
  ): void {
    const pass = ++this.pass;
    const scales = new Map<UiNode, number | null>();
    const scaleOf = (node: UiNode): number | null => {
      let scale = scales.get(node);
      if (scale === undefined) {
        scale = scaleAbove(node, moving);
        scales.set(node, scale);
      }
      return scale;
    };
    const listening = new Set(wheelListeners);
    const kept = shown ? this.keptHere(layout, listening, scaleOf) : new Set<UiNode>();
    for (const node of layout.scrollContainers()) {
      const record = layout.recordFor(node);
      if (record === undefined) {
        continue;
      }
      const x = scrollBounds(record, 'x');
      const y = scrollBounds(record, 'y');
      if (node.properties.get('surface') === true) {
        // Scrolled from the right, its offsets run below zero: not a camera the page's bounds can say.
        const allow = shown && x.min >= 0 && !kept.has(node);
        if (allowOwnSurface(node, allow)) {
          this.scrolled(node, false);
        }
      }
      const id = surfaceIdOf(node);
      if (id === undefined || x.min < 0) {
        continue;
      }
      const scale = scaleOf(node) ?? 1;
      const synced = this.synced.get(node) ?? this.start(node, id, record, scale);
      synced.seen = pass;
      synced.scale = scale;
      this.configure(synced, record, x.max, y.max, chains(node, layout, listening));
      const camera = synced.view.camera;
      if (
        camera.scale !== scale ||
        !sameOffset(camera.x, record.scrollX, scale) ||
        !sameOffset(camera.y, record.scrollY, scale)
      ) {
        synced.view.set(cameraAt(record.scrollX, record.scrollY, scale));
      }
    }
    for (const [node, synced] of this.synced) {
      if (synced.seen !== pass) {
        synced.subscription.unsubscribe();
        this.synced.delete(node);
      }
    }
  }

  /**
   * The boxes with \`surface: true\` that this thread scrolls after all:
   * those a scroll box or a text field with room to scroll or a wheel
   * listener (each where a pointer can land) is in (or is), or a sticky
   * box where the layout cannot say how it sticks, which the page, taking
   * every wheel over the box and moving its content whole, would break;
   * those in the content of one the page scrolls, whose tiles draw them;
   * those in the content of a surface that names itself (a board), which
   * a surface cannot open in; those in a box drawn as a picture, which
   * outlives them (\`inPicture\`); and those under a \`transform\` the
   * page would not follow (\`scaleAbove\`).
   */
  private keptHere(
    layout: ScrollSurfaceLayout,
    wheelListeners: Iterable<UiNode>,
    scaleOf: (node: UiNode) => number | null
  ): Set<UiNode> {
    const kept = new Set<UiNode>();
    const keep = (from: UiNode | null): void => {
      for (let at = from; at !== null; at = at.parent) {
        if (at.properties.get('surface') === true) {
          kept.add(at);
        }
      }
    };
    // What takes a wheel of its own: one that has somewhere to scroll, under no \`pointerEvents: 'none'\` (a
    // picture of a screen, with its lists and fields in it, takes none).
    const wheels = (node: UiNode): boolean => reachable(node) && overflows(layout.recordFor(node));
    for (const node of layout.scrollContainers()) {
      if (wheels(node)) {
        keep(node.parent);
      }
      if (
        node.properties.get('surface') === true &&
        (inNamedSurface(node) || inPicture(node) || scaleOf(node) === null || paintedUnder(node, layout))
      ) {
        kept.add(node);
      }
    }
    // A field of one line is not one: its text goes sideways, by the caret, and is often a few pixels taller than its box.
    for (const node of layout.textScrollContainers?.() ?? []) {
      if (node.getProperty('multiline') !== false && wheels(node)) {
        keep(node);
      }
    }
    for (const node of wheelListeners) {
      if (layout.recordFor(node) !== undefined && reachable(node)) {
        keep(node);
      }
    }
    // A sticky box sticks in its scroll container: one the page scrolls holds it where it sticks, as a layer of its own
    // (\`SurfaceLayerUpdate.stick\`); one this thread scrolls draws it where it sticks, and the page moves that whole. A
    // layout that cannot say how it sticks (\`stickyTerms\`) keeps every box it is in here.
    if (layout.stickyTerms === undefined) {
      for (const node of layout.stickyBoxes?.() ?? []) {
        if (layout.recordFor(node) !== undefined) {
          keep(node);
        }
      }
    }
    // One in the content of another the page scrolls is drawn in that one's tiles and moves with them, as one on a board
    // is: the page places a surface's box where this thread last put it, which the other's camera would leave behind.
    const scrolledHere = new Set(kept);
    for (const node of layout.scrollContainers()) {
      if (node.properties.get('surface') === true && inPageScrolled(node, scrolledHere)) {
        kept.add(node);
      }
    }
    return kept;
  }

  /**
   * The interface is drawn at another size (`ShellService.setUiScale`): the
   * page is told each view's camera and its limits again, which are in the
   * page's pixels there. A board's camera is the page's and stays; these are
   * part of the interface, and their rows were drawn at the size before.
   */
  uiRescaled(): void {
    for (const synced of this.synced.values()) {
      synced.view.resend();
    }
  }

  /** The surface scroll containers in step, by surface id. */
  nodes(): ReadonlyMap<string, UiNode> {
    const nodes = new Map<string, UiNode>();
    for (const [node, synced] of this.synced) {
      nodes.set(synced.view.id, node);
    }
    return nodes;
  }

  dispose(): void {
    for (const synced of this.synced.values()) {
      synced.subscription.unsubscribe();
    }
    this.synced.clear();
  }

  private start(node: UiNode, id: string, record: LayoutRecord, scale: number): Synced {
    const view = this.registry.view(id, cameraAt(record.scrollX, record.scrollY, scale));
    let synced: Synced | undefined = undefined as Synced | undefined;
    const subscription = view.camera$.subscribe(camera => {
      // Written only when it moved: a camera this sent comes back through here too. In layout pixels, the camera's
      // over its scale, which no pinch changes (\`configure\`).
      const x = writeOffset(node, 'scrollX', offsetOf(camera.x, camera.scale));
      const y = writeOffset(node, 'scrollY', offsetOf(camera.y, camera.scale));
      if (x || y) {
        // Content got shorter, and the page went to the end there is: no person did.
        const { reach, shortAt } = synced ?? { reach: { x: 0, y: 0 }, shortAt: -Infinity };
        const atEnd =
          offsetOf(camera.x, camera.scale) >= reach.x - 1 && offsetOf(camera.y, camera.scale) >= reach.y - 1;
        this.scrolled(node, !(atEnd && performance.now() - shortAt < SHORTENED_MS));
      }
    });
    synced = {
      view,
      subscription,
      configured: '',
      seen: this.pass,
      scale,
      reach: { x: 0, y: 0 },
      shortAt: -Infinity
    };
    this.synced.set(node, synced);
    return synced;
  }

  private configure(synced: Synced, record: LayoutRecord, rangeX: number, rangeY: number, chained: boolean): void {
    const axis: SurfaceAxis = rangeX > 0 && rangeY > 0 ? 'both' : rangeX > 0 ? 'x' : 'y';
    const bounds: SurfaceBounds = { width: record.width + rangeX, height: record.height + rangeY };
    const scrollbars = !record.hidesScrollbars;
    const scale = synced.scale;
    const key = `${axis}|${bounds.width}|${bounds.height}|${scrollbars}|${scale}|${chained}`;
    if (key === synced.configured) {
      return;
    }
    synced.configured = key;
    if (rangeX < synced.reach.x || rangeY < synced.reach.y) {
      synced.shortAt = performance.now();
    }
    synced.reach = { x: rangeX, y: rangeY };
    synced.view.configure({
      gestures: 'camera',
      minScale: scale,
      maxScale: scale,
      dots: null,
      axis,
      bounds,
      scrollbars,
      ...(chained ? { chains: true } : {})
    });
  }
}

/** Whether a pointer can land in a box: its nearest \`pointerEvents\`, its own or an ancestor's, is not 'none'. */
function reachable(node: UiNode): boolean {
  for (let at: UiNode | null = node; at !== null; at = at.parent) {
    const value = at.properties.get('pointerEvents');
    if (value === 'none' || value === 'auto') {
      return value === 'auto';
    }
  }
  return true;
}

/**
 * Whether something a view is in takes the wheel its end leaves: a scroll
 * box with room to scroll, or a listener. Not a listener on the root: that
 * one watches the whole window (a field's list, which closes on a wheel),
 * and hears nothing of a wheel the page takes as it is.
 */
function chains(view: UiNode, layout: ScrollSurfaceLayout, listening: ReadonlySet<UiNode>): boolean {
  for (let at = view.parent; at !== null; at = at.parent) {
    if (at.parent !== null && listening.has(at)) {
      return true;
    }
    const record = layout.recordFor(at);
    if (record?.scrollable === true && overflows(record)) {
      return true;
    }
  }
  return false;
}

/** Whether a laid-out box has room to scroll either way. */
function overflows(record: LayoutRecord | undefined): boolean {
  // Past a rounding error, as the wheel takes it (\`overflowsForScrollbar\`): a box placed at a fraction of a pixel
  // has content a hair wider than itself, and a row of categories kept a whole page off the page (2026-12-20).
  return record !== undefined && (overflowsForScrollbar(record, 'x') || overflowsForScrollbar(record, 'y'));
}

/**
 * Whether something the page cannot draw is painted under a view: a box
 * painted before it where it stands, or a picture or gradient on a box it
 * is drawn over. The page cuts the view's box out of the canvas and fills
 * it with one colour, the view's own or the nearest background above it
 * (\`Canvas2DRenderer.openSurface\`), so what else was under it is lost: the
 * photo behind a sign-in screen's scrolling card was cut away to its
 * page's flat colour (2026-12-21). A view with an opaque background of
 * its own hides what is under it anyway, and the page fills it with that.
 */
function paintedUnder(view: UiNode, layout: ScrollSurfaceLayout): boolean {
  const box = layout.recordFor(view);
  if (box === undefined) {
    return false;
  }
  const own = paintStateOf(view);
  if (own.image !== undefined || own.backgroundGradient !== undefined) {
    return true;
  }
  if (opaque(own.backgroundColor)) {
    return false;
  }
  // Boxes are placed in one space, before scrolling: a scroll box between two levels moves what is in it by its offset.
  const under = { minX: box.x, minY: box.y, maxX: box.x + box.width, maxY: box.y + box.height };
  let child = view;
  for (let at = view.parent; at !== null; at = at.parent) {
    if (at.type === UiNodeType.Fragment) {
      continue;
    }
    for (const sibling of paintedFirst(at, layout)) {
      if (sibling === child) {
        break;
      }
      const record = layout.recordFor(sibling);
      if (record !== undefined && isPaintVisible(sibling) && overlaps(record, under)) {
        return true;
      }
    }
    const paint = paintStateOf(at);
    if (paint.image !== undefined || paint.backgroundGradient !== undefined) {
      return true;
    }
    if (opaque(paint.backgroundColor)) {
      return false;
    }
    const record = layout.recordFor(at);
    if (record?.scrollable === true) {
      under.minX -= record.scrollX;
      under.maxX -= record.scrollX;
      under.minY -= record.scrollY;
      under.maxY -= record.scrollY;
    }
    child = at;
  }
  return false;
}

/** A box's children in the order it paints them: by \`zIndex\` where layout reordered them, fragments opened. */
function paintedFirst(parent: UiNode, layout: ScrollSurfaceLayout): readonly UiNode[] {
  const order = layout.recordFor(parent)?.paintOrder;
  if (order !== null && order !== undefined) {
    return order;
  }
  const children: UiNode[] = [];
  const open = (from: UiNode): void => {
    for (let next = from.firstChild; next !== null; next = next.nextSibling) {
      if (next.type === UiNodeType.Fragment) {
        open(next);
      } else {
        children.push(next);
      }
    }
  };
  open(parent);
  return children;
}

/** Whether a colour hides what is under it. */
function opaque(color: { readonly a: number } | undefined): boolean {
  return color !== undefined && color.a >= 1;
}

/** Whether what a subtree may paint (its record's extent) reaches into an area. */
function overlaps(
  record: LayoutRecord,
  area: { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number }
): boolean {
  return (
    record.extentMaxX > record.extentMinX &&
    record.extentMaxY > record.extentMinY &&
    record.extentMinX < area.maxX &&
    area.minX < record.extentMaxX &&
    record.extentMinY < area.maxY &&
    area.minY < record.extentMaxY
  );
}

/** Whether a box is in the content of a scroll view with \`surface: true\` that is not kept here: one the page scrolls. */
function inPageScrolled(node: UiNode, kept: ReadonlySet<UiNode>): boolean {
  for (let at = node.parent; at !== null; at = at.parent) {
    if (at.properties.get('surface') === true && !kept.has(at)) {
      return true;
    }
  }
  return false;
}

/**
 * Whether a box is in one drawn as a picture (\`rasterize\`), as a frame
 * mounted only to be drawn small: a surface in it is a hole in the
 * picture, which the page fills only while the surface lasts, and the
 * picture is kept (\`keepPicture\`) and shown after it is gone. Flows of a
 * screen with a sticky header showed their pictures blank, but for a
 * popover over the list (2026-12-20).
 */
function inPicture(node: UiNode): boolean {
  for (let at = node.parent; at !== null; at = at.parent) {
    if (at.properties.get('rasterize') === true) {
      return true;
    }
  }
  return false;
}

/** Whether a box is in the content of a surface with an id of its own, as a board's. */
function inNamedSurface(node: UiNode): boolean {
  for (let at = node.parent; at !== null; at = at.parent) {
    if (at.properties.get('surfaceContent') === true && typeof at.parent?.properties.get('surface') === 'string') {
      return true;
    }
  }
  return false;
}

/**
 * The scale the boxes above a node draw it at, as a frame scaled to fit a
 * stage: the page's camera draws the view's content at it. Null where the
 * page would not follow them: a turn, a skew, a scale that differs across
 * and down, or a transform that is moving, whose frames the page does not
 * see. The page shows a surface as a box on the screen, upright, and moves
 * it only by its camera.
 */
function scaleAbove(node: UiNode, moving: (node: UiNode) => boolean): number | null {
  let scale = 1;
  for (let at = node.parent; at !== null; at = at.parent) {
    const value = at.properties.get('transform');
    if (typeof value !== 'object' || value === null) {
      continue;
    }
    const transform = parseTransform(value);
    if (
      transform === undefined ||
      moving(at) ||
      transform.rotation !== 0 ||
      (transform.rotateY ?? 0) !== 0 ||
      transform.scaleX !== transform.scaleY ||
      !(transform.scaleX > 0)
    ) {
      return null;
    }
    scale *= transform.scaleX;
  }
  return scale;
}

/** The camera that shows a view scrolled to an offset, at a scale. */
function cameraAt(scrollX: number, scrollY: number, scale: number): SurfaceCamera {
  return { x: negate(scrollX * scale), y: negate(scrollY * scale), scale };
}

/** A camera's position as a scroll offset, in layout pixels. */
function offsetOf(position: number, scale: number): number {
  return negate(position / scale);
}

/**
 * Whether a camera's position says a scroll offset. Measured in layout
 * pixels, to a millionth of one: a camera at a scale other than 1 comes back
 * from the page a rounding away from the offset it was sent from.
 */
function sameOffset(position: number, offset: number, scale: number): boolean {
  return Math.abs(offsetOf(position, scale) - offset) < 1e-6;
}

/** An offset as a camera, or back: zero stays zero, not -0, which a camera's equality would tell apart in a test. */
function negate(value: number): number {
  return value === 0 ? 0 : -value;
}

/** Writes a container's offset where it differs from what it holds (unset counts as 0); whether it wrote. */
function writeOffset(node: UiNode, property: 'scrollX' | 'scrollY', offset: number): boolean {
  const held = node.getProperty(property);
  // To a millionth of a pixel: a camera at a scale other than 1 comes back a rounding away from the offset it said.
  if (Math.abs((typeof held === 'number' ? held : 0) - offset) < 1e-6) {
    return false;
  }
  node.setProperty(property, offset);
  return true;
}
