import {
  allowOwnSurface,
  overflowsForScrollbar,
  parseTransform,
  scrollBounds,
  surfaceIdOf,
  type LayoutRecord,
  type StickyTerms,
  type UiNode
} from 'gesso-core';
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
}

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
    /** Asks for a frame for a container whose offset the page moved: a property write alone asks for none. */
    private readonly scrolled: (node: UiNode) => void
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
    const kept = shown ? this.keptHere(layout, wheelListeners, scaleOf) : new Set<UiNode>();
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
          this.scrolled(node);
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
      this.configure(synced, record, x.max, y.max);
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
        (inNamedSurface(node) || inPicture(node) || scaleOf(node) === null)
      ) {
        kept.add(node);
      }
    }
    for (const node of layout.textScrollContainers?.() ?? []) {
      if (wheels(node)) {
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
    const subscription = view.camera$.subscribe(camera => {
      // Written only when it moved: a camera this sent comes back through here too. In layout pixels, the camera's
      // over its scale, which no pinch changes (\`configure\`).
      const x = writeOffset(node, 'scrollX', offsetOf(camera.x, camera.scale));
      const y = writeOffset(node, 'scrollY', offsetOf(camera.y, camera.scale));
      if (x || y) {
        this.scrolled(node);
      }
    });
    const synced: Synced = { view, subscription, configured: '', seen: this.pass, scale };
    this.synced.set(node, synced);
    return synced;
  }

  private configure(synced: Synced, record: LayoutRecord, rangeX: number, rangeY: number): void {
    const axis: SurfaceAxis = rangeX > 0 && rangeY > 0 ? 'both' : rangeX > 0 ? 'x' : 'y';
    const bounds: SurfaceBounds = { width: record.width + rangeX, height: record.height + rangeY };
    const scrollbars = !record.hidesScrollbars;
    const scale = synced.scale;
    const key = `${axis}|${bounds.width}|${bounds.height}|${scrollbars}|${scale}`;
    if (key === synced.configured) {
      return;
    }
    synced.configured = key;
    synced.view.configure({
      gestures: 'camera',
      minScale: scale,
      maxScale: scale,
      dots: null,
      axis,
      bounds,
      scrollbars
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

/** Whether a laid-out box has room to scroll either way. */
function overflows(record: LayoutRecord | undefined): boolean {
  // Past a rounding error, as the wheel takes it (\`overflowsForScrollbar\`): a box placed at a fraction of a pixel
  // has content a hair wider than itself, and a row of categories kept a whole page off the page (2026-12-20).
  return record !== undefined && (overflowsForScrollbar(record, 'x') || overflowsForScrollbar(record, 'y'));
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
