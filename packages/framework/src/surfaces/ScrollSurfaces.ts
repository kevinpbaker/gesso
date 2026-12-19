import { scrollBounds, type LayoutRecord, type UiNode } from 'gesso-core';
import type { Subscription } from 'rxjs';

import type { SurfaceAxis, SurfaceBounds } from './SurfaceProtocol';
import type { SurfaceRegistry, SurfaceView } from './SurfaceRegistry';

/** What the runtime's layout gives this: the scroll containers and their records. */
export interface ScrollSurfaceLayout {
  scrollContainers(): Iterable<UiNode>;
  recordFor(node: UiNode): LayoutRecord | undefined;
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

  /** Brings every surface scroll container and its camera into step; after each frame's layout. */
  sync(layout: ScrollSurfaceLayout): void {
    const pass = ++this.pass;
    for (const node of layout.scrollContainers()) {
      const id = node.properties.get('surface');
      const record = layout.recordFor(node);
      if (typeof id !== 'string' || record === undefined || !record.scrollable) {
        continue;
      }
      const x = scrollBounds(record, 'x');
      const y = scrollBounds(record, 'y');
      // Scrolled from the right, its offsets run below zero: not a camera the page's bounds can say.
      if (x.min < 0) {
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
