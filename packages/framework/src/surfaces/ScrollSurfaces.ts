import { allowOwnSurface, scrollBounds, surfaceIdOf, type LayoutRecord, type UiNode } from 'gesso-core';
import type { Subscription } from 'rxjs';

import type { SurfaceAxis, SurfaceBounds } from './SurfaceProtocol';
import type { SurfaceRegistry, SurfaceView } from './SurfaceRegistry';

/** What the runtime's layout gives this: the scroll containers and their records. */
export interface ScrollSurfaceLayout {
  scrollContainers(): Iterable<UiNode>;
  recordFor(node: UiNode): LayoutRecord | undefined;
  /** Fields that scroll their own text: a box with one in it is not scrolled by the page. */
  textScrollContainers?(): Iterable<UiNode>;
  /** Sticky boxes: one in a box the page scrolled would move with the content, not hold. */
  stickyBoxes?(): Iterable<UiNode>;
}

interface Synced {
  readonly view: SurfaceView;
  readonly subscription: Subscription;
  /** The options last sent, as a key: sent again only when they change. */
  configured: string;
  seen: number;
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
   * themselves.
   */
  sync(layout: ScrollSurfaceLayout, wheelListeners: Iterable<UiNode> = []): void {
    const pass = ++this.pass;
    const kept = this.keptHere(layout, wheelListeners);
    for (const node of layout.scrollContainers()) {
      const record = layout.recordFor(node);
      if (record === undefined) {
        continue;
      }
      const x = scrollBounds(record, 'x');
      const y = scrollBounds(record, 'y');
      if (node.properties.get('surface') === true) {
        // Scrolled from the right, its offsets run below zero: not a camera the page's bounds can say.
        const allow = x.min >= 0 && !kept.has(node);
        if (allowOwnSurface(node, allow)) {
          this.scrolled(node);
        }
      }
      const id = surfaceIdOf(node);
      if (id === undefined || x.min < 0) {
        continue;
      }
      const synced = this.synced.get(node) ?? this.start(node, id, record);
      synced.seen = pass;
      this.configure(synced, record, x.max, y.max);
      const camera = synced.view.camera;
      if (-camera.x !== record.scrollX || -camera.y !== record.scrollY || camera.scale !== 1) {
        synced.view.set({ x: negate(record.scrollX), y: negate(record.scrollY), scale: 1 });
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
   * those a scroll box or a text field with room to scroll, a wheel
   * listener (each where a pointer can land) or a sticky box is in (or
   * is), which the page, taking every wheel over the box and moving its
   * content whole, would break; those in the content of a surface
   * that names itself (a board), which a surface cannot open in; and
   * those under a \`transform\`, which the page would not follow.
   */
  private keptHere(layout: ScrollSurfaceLayout, wheelListeners: Iterable<UiNode>): Set<UiNode> {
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
      if (node.properties.get('surface') === true && (inNamedSurface(node) || underTransform(node))) {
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
    for (const node of layout.stickyBoxes?.() ?? []) {
      if (layout.recordFor(node) !== undefined) {
        keep(node);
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

  private start(node: UiNode, id: string, record: LayoutRecord): Synced {
    const view = this.registry.view(id, { x: negate(record.scrollX), y: negate(record.scrollY), scale: 1 });
    const subscription = view.camera$.subscribe(camera => {
      // Written only when it moved: a camera this sent comes back through here too.
      const x = writeOffset(node, 'scrollX', negate(camera.x));
      const y = writeOffset(node, 'scrollY', negate(camera.y));
      if (x || y) {
        this.scrolled(node);
      }
    });
    const synced: Synced = { view, subscription, configured: '', seen: this.pass };
    this.synced.set(node, synced);
    return synced;
  }

  private configure(synced: Synced, record: LayoutRecord, rangeX: number, rangeY: number): void {
    const axis: SurfaceAxis = rangeX > 0 && rangeY > 0 ? 'both' : rangeX > 0 ? 'x' : 'y';
    const bounds: SurfaceBounds = { width: record.width + rangeX, height: record.height + rangeY };
    const scrollbars = !record.hidesScrollbars;
    const key = `${axis}|${bounds.width}|${bounds.height}|${scrollbars}`;
    if (key === synced.configured) {
      return;
    }
    synced.configured = key;
    synced.view.configure({ gestures: 'camera', minScale: 1, maxScale: 1, dots: null, axis, bounds, scrollbars });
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
  return record !== undefined && (scrollBounds(record, 'x').max > 0 || scrollBounds(record, 'y').max > 0);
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
 * Whether a box above a node has a \`transform\`, as a frame scaled to fit
 * a stage: the page shows a surface as a box on the screen, upright and
 * moved only by its camera, and follows no scale, turn or motion of a box
 * that holds it, so what it shows was drawn somewhere else.
 */
function underTransform(node: UiNode): boolean {
  for (let at = node.parent; at !== null; at = at.parent) {
    const transform = at.properties.get('transform');
    if (typeof transform === 'object' && transform !== null) {
      return true;
    }
  }
  return false;
}

/** An offset as a camera, or back: zero stays zero, not -0, which a camera's equality would tell apart in a test. */
function negate(value: number): number {
  return value === 0 ? 0 : -value;
}

/** Writes a container's offset where it differs from what it holds (unset counts as 0); whether it wrote. */
function writeOffset(node: UiNode, property: 'scrollX' | 'scrollY', offset: number): boolean {
  const held = node.getProperty(property);
  if ((typeof held === 'number' ? held : 0) === offset) {
    return false;
  }
  node.setProperty(property, offset);
  return true;
}
