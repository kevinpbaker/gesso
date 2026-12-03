import type { UiNode } from '../graph/UiNode';
import type { LayoutBox } from './LayoutTypes';

/** A watched node's layout state: where it is, and how far it is scrolled. */
export interface NotifiedLayout {
  readonly box: LayoutBox;
  /** The container's own effective offset; zero for anything that does not scroll. */
  readonly scrollX: number;
  readonly scrollY: number;
}

/**
 * What changed in the layout since the last walk, as far as a flow
 * listener can tell: `LayoutEngine.flowVersion`, and the scroll
 * containers whose own offset changed (`LayoutEngine.takeScrolled`).
 */
export interface FlowChanges {
  readonly version: number;
  readonly scrolled: readonly UiNode[];
}

/**
 * Tells listeners when a node's layout changed.
 *
 * Layout is readable at any moment — `worldBox(node)` answers "where is
 * this" — but nothing told a listener "this changed on this frame",
 * and a behaviour that follows a box (a split pane's divider, a drag
 * ghost, a `ResizeObserver` equivalent) needs exactly that.
 *
 * The cost is proportional to the number of registered listeners, not
 * to the size of the tree: a frame with none does nothing. A scroll
 * moves the world box of everything under the scroller, and reporting
 * that is correct — a thing that follows a box has to follow it when
 * the page scrolls too.
 *
 * **A container's own scroll counts as a change, even though its box
 * does not move.** That is the one case the box alone cannot describe:
 * scrolling a list moves everything inside it and leaves the list
 * itself exactly where it was, so a listener on the list heard
 * nothing. It is also the only fact an application has no other way to
 * learn — a wheel writes the offset from inside the runtime, and there
 * is no scroll event — which is why it is reported here rather than
 * through a second mechanism of its own. See `scrollPosition`.
 */
export class LayoutNotifier {
  private readonly listeners = new Map<UiNode, Set<(box: LayoutBox) => void>>();
  private readonly last = new Map<UiNode, NotifiedLayout>();
  /**
   * Listeners told about the node's place in the layout and its scroll
   * offset, and not about where it is drawn (`addFlow`).
   */
  private readonly flowListeners = new Map<UiNode, Set<(box: LayoutBox) => void>>();
  private readonly flowLast = new Map<UiNode, NotifiedLayout>();
  /** Nodes given their first flow listener since the last walk, which nothing has told yet. */
  private readonly flowFresh = new Set<UiNode>();
  /** The `FlowChanges.version` the flow listeners were last walked at. */
  private flowVersion: number | null = null;

  /** Registers a listener; the returned function removes it. */
  add(node: UiNode, listener: (box: LayoutBox) => void): () => void {
    let forNode = this.listeners.get(node);
    if (forNode === undefined) {
      forNode = new Set();
      this.listeners.set(node, forNode);
    }
    forNode.add(listener);
    return () => {
      const set = this.listeners.get(node);
      if (set === undefined) {
        return;
      }
      set.delete(listener);
      if (set.size === 0) {
        this.listeners.delete(node);
        this.last.delete(node);
      }
    };
  }

  /**
   * Registers a listener told when the node's laid-out box or its own
   * scroll offset changes, and not when a scroll or a transform above it
   * moves it on screen; the returned function removes it.
   *
   * Most listeners are this kind: a size container, a breakpoint, a
   * layout animation, a scroll position read only the node's own box
   * and offset. Told of every move on screen, each of them was asked
   * on every step of a pan over a design tool's board, 2,600 of them,
   * to find nothing it reads had changed; and each answer was where
   * the node was drawn, worked out through every ancestor. Its place in
   * the layout is its record, read at once.
   */
  addFlow(node: UiNode, listener: (box: LayoutBox) => void): () => void {
    let forNode = this.flowListeners.get(node);
    if (forNode === undefined) {
      forNode = new Set();
      this.flowListeners.set(node, forNode);
      this.flowFresh.add(node);
    }
    forNode.add(listener);
    return () => {
      const set = this.flowListeners.get(node);
      if (set === undefined) {
        return;
      }
      set.delete(listener);
      if (set.size === 0) {
        this.flowListeners.delete(node);
        this.flowLast.delete(node);
        this.flowFresh.delete(node);
      }
    };
  }

  get size(): number {
    return this.listeners.size + this.flowListeners.size;
  }

  /** Whether anything is listening, so a frame can skip the walk. */
  isEmpty(): boolean {
    return this.listeners.size === 0 && this.flowListeners.size === 0;
  }

  /**
   * Calls the listeners of every watched node whose box or scroll
   * offset differs from what it was last told about.
   *
   * **With `flow`, flow listeners are asked only when something they
   * read can have changed.** A scroll moves every box on screen and
   * no node's place in the layout, so on a frame that only scrolled,
   * the walk over every flow listener read each one's record to find
   * that the one node that changed was the list being scrolled, whose
   * offset did: hundreds of nodes a frame on a long page, to call one.
   * When the layout's version is the one of the last walk, only the
   * containers that scrolled and the nodes nothing has told yet are
   * read. Without it, every one is, as before.
   */
  notify(
    read: (node: UiNode) => NotifiedLayout,
    readFlow: (node: UiNode) => NotifiedLayout = read,
    flow?: FlowChanges
  ): void {
    notifyEach(this.listeners, this.last, read);
    if (flow !== undefined && flow.version === this.flowVersion) {
      this.notifyFlowSome(flow.scrolled, readFlow);
      return;
    }
    this.flowFresh.clear();
    this.flowVersion = flow?.version ?? null;
    notifyEach(this.flowListeners, this.flowLast, readFlow);
  }

  /** Drops a removed node's listeners, so nothing keeps it alive. */
  handleNodeRemoved(node: UiNode): void {
    this.listeners.delete(node);
    this.last.delete(node);
    this.flowListeners.delete(node);
    this.flowLast.delete(node);
    this.flowFresh.delete(node);
  }

  /** The flow walk for a layout nothing has moved: the scrolled containers and the new nodes. */
  private notifyFlowSome(scrolled: readonly UiNode[], readFlow: (node: UiNode) => NotifiedLayout): void {
    for (const node of scrolled) {
      // A container that scrolled and is also new is told once, here.
      this.flowFresh.delete(node);
      notifyNode(node, this.flowListeners.get(node), this.flowLast, readFlow);
    }
    if (this.flowFresh.size === 0) {
      return;
    }
    // Copied first: a listener can add a flow listener to another node,
    // which the next walk tells.
    const fresh = [...this.flowFresh];
    this.flowFresh.clear();
    for (const node of fresh) {
      notifyNode(node, this.flowListeners.get(node), this.flowLast, readFlow);
    }
  }
}

/** Calls the listeners of each node whose layout, as `read` gives it, differs from what they were last told. */
function notifyEach(
  listeners: ReadonlyMap<UiNode, ReadonlySet<(box: LayoutBox) => void>>,
  last: Map<UiNode, NotifiedLayout>,
  read: (node: UiNode) => NotifiedLayout
): void {
  for (const [node, forNode] of listeners) {
    notifyNode(node, forNode, last, read);
  }
}

/** Calls a node's listeners if its layout, as `read` gives it, differs from what they were last told. */
function notifyNode(
  node: UiNode,
  forNode: ReadonlySet<(box: LayoutBox) => void> | undefined,
  last: Map<UiNode, NotifiedLayout>,
  read: (node: UiNode) => NotifiedLayout
): void {
  if (forNode === undefined) {
    return;
  }
  const current = read(node);
  const previous = last.get(node);
  if (previous !== undefined && sameLayout(previous, current)) {
    return;
  }
  last.set(node, { box: { ...current.box }, scrollX: current.scrollX, scrollY: current.scrollY });
  for (const listener of forNode) {
    listener(current.box);
  }
}

function sameLayout(a: NotifiedLayout, b: NotifiedLayout): boolean {
  return a.scrollX === b.scrollX && a.scrollY === b.scrollY && sameBox(a.box, b.box);
}

function sameBox(a: LayoutBox, b: LayoutBox): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}
