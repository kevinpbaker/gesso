import { DirtyFlags } from '../graph/DirtyFlags';
import type { UiGraph } from '../graph/UiGraph';
import type { UiNode } from '../graph/UiNode';
import { clearOverrideProperty, writeOverrideProperty } from '../graph/UiPropertyOverrides';
import { slowTaskWatching } from '../scheduler/SlowTaskWatch';
import type { ComponentLikeElement } from './UiElement';

/**
 * How long one task may build components inside a `staged` node before
 * the rest wait for a later task. Half a frame at 60 Hz: the frame's
 * layout and paint still fit in the other half.
 */
export const STAGED_BUILD_MS = 8;

/** A component whose body has not run yet: its anchor is in the tree, empty. */
interface Waiting {
  readonly anchor: UiNode;
  element: ComponentLikeElement;
  /** The staged nodes it keeps hidden, read when it was put off: by when it runs, the anchor may have left them. */
  readonly boundaries: readonly UiNode[];
}

/** Hides a staged node while it waits; under any modifier, over the element's own value. */
const HIDDEN = Symbol('staged');
const HIDDEN_OVERRIDE = { source: HIDDEN, name: 'staged', order: Number.MAX_SAFE_INTEGER, value: false, snap: true };
const VISIBLE_FLAGS = DirtyFlags.Paint | DirtyFlags.Semantics;

/** Mounts waiting in every builder of this thread, for `stagedBuildsPending`. */
let pendingInThread = 0;

/**
 * How many component mounts in this thread are still waiting for a
 * later task (`staged`). A caller that judges a tree finished by its
 * quiet (`renderFrame`) is not finished while any wait.
 */
export function stagedBuildsPending(): number {
  return pendingInThread;
}

/**
 * Whether staged builds wait at all. A spec setup turns them off
 * (`globalThis.__GESSO_STAGED_BUILDS__ = false`), so a slow machine
 * cannot split a build that a spec asserts on in the same task.
 */
function stagingOn(): boolean {
  return (globalThis as { __GESSO_STAGED_BUILDS__?: boolean }).__GESSO_STAGED_BUILDS__ !== false;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * The component mounts inside `staged` nodes that a builder put off to a
 * later task, and the staged nodes they keep hidden.
 *
 * A component's body runs when it mounts, so a large subtree (a screen,
 * a page of rows) is built in one task, however long. Inside a `staged`
 * node that is not yet shown whole, a mount that starts after the task
 * has built for `STAGED_BUILD_MS` waits instead: its anchor stays in the
 * tree, empty, and the staged node is hidden until the last one has run,
 * so nothing half built is drawn, hit or read out. The waiting mounts
 * run in slices of the same length, between which other tasks (input, a
 * frame) run, as removals are let go of in `UiTeardown`.
 *
 * A staged node shown whole once is settled: what mounts in it later
 * mounts at once, so an update never hides a screen already on view.
 */
export class UiStaging {
  private readonly waiting: Waiting[] = [];
  private readonly byAnchor = new Map<UiNode, Waiting>();
  /** Staged nodes hidden now, each with how many of its mounts wait. */
  private readonly hidden = new Map<UiNode, number>();
  /** Staged nodes shown whole at least once. */
  private readonly settled = new WeakSet<UiNode>();
  /**
   * The parents the builder is reconciling now, outermost first. A node
   * being built is joined to its parent only once what it holds is
   * built, so the staged nodes around a mount are found here, and above
   * the outermost by its parents.
   */
  private readonly building: UiNode[] = [];
  /** Staged nodes built in this task, settled at its end unless something in them waits. */
  private fresh: UiNode[] = [];
  private taskStarted: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly graph: UiGraph,
    /** Runs a waiting mount: the component's body, and what it renders. */
    private readonly mount: (anchor: UiNode, element: ComponentLikeElement) => void
  ) {
    graph.building = this.building;
  }

  /**
   * Whether the mount of `element` into the new, empty `anchor` waits for
   * a later task: it is inside a staged node not yet shown whole, and
   * this task has built for long enough. When it does, it is queued, and
   * the staged nodes around it are hidden.
   */
  defer(anchor: UiNode, element: ComponentLikeElement, mountedBefore: boolean): boolean {
    const queued = this.byAnchor.get(anchor);
    if (queued !== undefined) {
      // Still waiting, now for a newer element: that one runs instead.
      queued.element = element;
      return true;
    }
    if (mountedBefore || !this.overBudget()) {
      return false;
    }
    const boundaries = this.unsettledAround(anchor);
    if (boundaries.length === 0 || !stagingOn()) {
      return false;
    }
    const entry: Waiting = { anchor, element, boundaries };
    this.waiting.push(entry);
    this.byAnchor.set(anchor, entry);
    pendingInThread++;
    for (const boundary of boundaries) {
      const count = this.hidden.get(boundary) ?? 0;
      if (count === 0) {
        writeOverrideProperty(this.graph, boundary, 'visible', HIDDEN_OVERRIDE, VISIBLE_FLAGS);
      }
      this.hidden.set(boundary, count + 1);
    }
    this.timer ??= setTimeout(this.slice, 0);
    return true;
  }

  /**
   * A staged node just built. It is settled at the end of the task if
   * nothing in it waits by then: what it holds may still arrive later in
   * the task (a screen's content, from an observable), and may wait too.
   */
  built(node: UiNode): void {
    if (this.fresh.length === 0) {
      queueMicrotask(() => {
        for (const each of this.fresh.splice(0)) {
          if (!this.hidden.has(each)) {
            this.settled.add(each);
          }
        }
      });
    }
    this.fresh.push(node);
  }

  /** The builder starts reconciling what `parent` holds. */
  /** The nodes whose children are being built, outermost first: the ancestors of what is built, linked or not. */
  get lineage(): readonly UiNode[] {
    return this.building;
  }

  enter(parent: UiNode): void {
    this.building.push(parent);
  }

  /** The builder is done with the parent it entered last. */
  leave(): void {
    this.building.pop();
  }

  /** How many mounts wait. */
  get pending(): number {
    return this.byAnchor.size;
  }

  /** Runs every waiting mount now: a graph disposed, or a caller that needs the tree whole. */
  flush(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    while (this.waiting.length > 0) {
      this.runNext();
    }
  }

  /** Whether this task has built for `STAGED_BUILD_MS`; the first read in a task starts its clock. */
  private overBudget(): boolean {
    const at = now();
    if (this.taskStarted === null) {
      this.taskStarted = at;
      // The next task starts its own clock.
      queueMicrotask(() => (this.taskStarted = null));
      return false;
    }
    return at - this.taskStarted >= STAGED_BUILD_MS;
  }

  /** The staged nodes around a mount that are not yet shown whole: in what is being built, and above it. */
  private unsettledAround(anchor: UiNode): UiNode[] {
    const found: UiNode[] = [];
    const consider = (node: UiNode): void => {
      if (node.properties.get('staged') === true && !this.settled.has(node) && !found.includes(node)) {
        found.push(node);
      }
    };
    this.building.forEach(consider);
    for (let at = (this.building[0] ?? anchor).parent; at !== null; at = at.parent) {
      consider(at);
    }
    return found;
  }

  private readonly slice = (): void => {
    this.timer = null;
    const watch = slowTaskWatching.watch;
    watch?.beginTask('staged build');
    try {
      // The slice's own clock: a mount in it that goes over waits for the next.
      this.taskStarted = now();
      queueMicrotask(() => (this.taskStarted = null));
      do {
        this.runNext();
      } while (this.waiting.length > 0 && now() - this.taskStarted < STAGED_BUILD_MS);
    } finally {
      watch?.endTask();
    }
    if (this.waiting.length > 0) {
      this.timer ??= setTimeout(this.slice, 0);
    }
  };

  private runNext(): void {
    const entry = this.waiting.shift()!;
    this.byAnchor.delete(entry.anchor);
    pendingInThread--;
    // Removed while it waited (a row scrolled away, a screen closed): nothing to build.
    const live = this.graph.getNode(entry.anchor.id) === entry.anchor;
    try {
      if (live) {
        this.mount(entry.anchor, entry.element);
      }
    } catch (error) {
      // Said as a child's that throws at once is, and the others that wait still run: let out, it left
      // them waiting and the staged node hidden.
      const { id } = entry.anchor;
      this.graph.buildFailed(id, 'children', `Component '${entry.element.tag}' failed to build (${id})`, error);
    } finally {
      this.release(entry.boundaries);
    }
  }

  /** One mount less for each staged node it kept hidden; one with none left is shown. */
  private release(boundaries: readonly UiNode[]): void {
    for (const at of boundaries) {
      const count = this.hidden.get(at);
      if (count === undefined) {
        continue;
      }
      if (count > 1) {
        this.hidden.set(at, count - 1);
        continue;
      }
      this.hidden.delete(at);
      this.settled.add(at);
      clearOverrideProperty(this.graph, at, 'visible', HIDDEN, VISIBLE_FLAGS);
    }
  }
}
