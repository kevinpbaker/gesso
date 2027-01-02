import { reportBuildFailure, type UiBuildFailure } from './BuildFailures';
import { DirtyFlags } from './DirtyFlags';
import { removeDeclaredProperty, writeDeclaredProperty } from './UiPropertyOverrides';
import { DirtyNodeSet } from './DirtyNodeSet';
import { type NodeId, type NodeProperty, UiNode } from './UiNode';
import { UiNodeType } from './UiNodeType';
import { UiTeardown } from './UiTeardown';
import { sameValue } from './sameValue';
import { type BindingId, UiBinding } from '../bindings/UiBinding';
import type { UiChildrenBinding } from '../bindings/UiChildrenBinding';
import type { UiEventBinding } from '../bindings/UiEventBinding';
import { UiEnvironment } from '../environment/UiEnvironment';
import { findEnvironmentKey, type UiEnvironmentKey, type UiProvision } from '../environment/UiEnvironmentKey';
import { UiEnvironmentKeys } from '../environment/UiEnvironmentKeys';
import type { UiTheme } from '../environment/UiTheme';
import { withPointer } from '../environment/UiPointer';
import { isTypographyRole } from '../environment/UiTypography';
import { namesSpacing, respacedBy } from '../properties/UiThemeSpacing';
import { inheritedPropertyFlags, propertyNarrowers } from '../properties/UiPropertyRegistry';
import type { UiTextStyle } from '../properties/UiTextStyle';
import { DEFAULT_LINE_HEIGHT_FACTOR, isNormalLineHeight, LINE_HEIGHT_NORMAL } from '../properties/UiTextFont';
import type { Observable } from 'rxjs';

/**
 * How many times one frame rebuilds environments that rebuilding others
 * dirtied. One is the ordinary case and two is an overlay following its
 * declaration; more means listeners answering each other, which a frame
 * stops rather than hangs on.
 */
const MAX_ENVIRONMENT_PASSES = 8;

export class UiGraph {
  constructor() {
    this.root = new UiNode('root', UiNodeType.Root);
    this.root.environment = new UiEnvironment(null);
    this.nodes.set(this.root.id, this.root);
  }

  private readonly nodes = new Map<NodeId, UiNode>();

  /** What removed subtrees still have to let go of, let go a slice at a time. */
  public readonly teardown = new UiTeardown();

  /**
   * Nodes that are roots of invalidated regions.
   *
   * We don't necessarily put every dirty descendant here.
   * A single subtree-invalidated node can represent thousands
   * of affected descendants.
   */
  private readonly dirtyNodes = new DirtyNodeSet();

  /**
   * Notified whenever a node newly becomes dirty.
   *
   * A scheduler subscribes here so that marking dirty can arm
   * a frame without the graph knowing about timing.
   */
  private dirtyListener: (() => void) | null = null;
  /** See `holdRevision`. */
  private holdsWaiting = 0;

  /**
   * Notified whenever a node is removed from the graph.
   *
   * Consumers that keep per-node projections (such as the
   * layout engine) subscribe here so their state stays in sync
   * with tree lifetime.
   */
  private nodeRemovedListener: ((node: UiNode, parent: UiNode | null) => void) | null = null;
  private environmentChangedListener: ((node: UiNode) => void) | null = null;

  public readonly root: UiNode;

  private readonly bindings = new Map<BindingId, UiBinding<unknown>>();

  /**
   * Property bindings, keyed by node then by the property they drive.
   *
   * Keyed by node object rather than by id: the id is a concatenated
   * path whose length grows with depth, so hashing it costs more the
   * deeper the tree, and every teardown and rebind would pay it. The
   * inner map means finding the binding for one property is a lookup
   * rather than a scan of everything bound on the node.
   */
  private readonly nodeBindings = new Map<UiNode, Map<NodeProperty, UiBinding<unknown>>>();

  private readonly childrenBindings = new Map<UiNode, UiChildrenBinding>();

  /**
   * Declarative `on*` handlers, keyed by node then event type.
   *
   * Stored here rather than only in the dispatcher so that removing a
   * node tears its handlers down through the same path as its property
   * and children bindings.
   */
  private readonly eventBindings = new Map<UiNode, Map<string, UiEventBinding>>();

  private nextBindingId = 0;

  /** Set when any node is marked DirtyFlags.Environment. */
  private environmentDirty = false;

  /**
   * Set while the environment phase is rebuilding.
   *
   * That phase runs from the scheduler's pre-collect hook, so the
   * nodes it dirties are collected by the frame already in flight.
   * Letting those marks reach the dirty listener would arm a second,
   * redundant frame behind it.
   */
  private suppressDirtyListener = false;

  // ---------------------------------------------------------------------------
  // Node lookup
  // ---------------------------------------------------------------------------

  public getNode(id: NodeId): UiNode | undefined {
    return this.nodes.get(id);
  }

  public requireNode(id: NodeId): UiNode {
    const node = this.nodes.get(id);
    if (!node) {
      throw new Error(`UI node '${id}' does not exist.`);
    }
    return node;
  }

  public hasNode(id: NodeId): boolean {
    return this.nodes.has(id);
  }

  public get size(): number {
    return this.nodes.size;
  }

  // ---------------------------------------------------------------------------
  // Node creation
  // ---------------------------------------------------------------------------

  public createNode(id: NodeId, type: UiNodeType): UiNode {
    if (this.nodes.has(id)) {
      throw new Error(`UI node '${id}' already exists.`);
    }
    const node = new UiNode(id, type);
    this.nodes.set(id, node);
    return node;
  }

  // ---------------------------------------------------------------------------
  // Tree manipulation
  // ---------------------------------------------------------------------------

  public appendChild(parent: UiNode, child: UiNode): void {
    if (child.parent !== null) {
      throw new Error(`Node '${child.id}' already has a parent.`);
    }
    child.parent = parent;
    parent.childOrderVersion++;
    if (parent.lastChild === null) {
      // First child.
      parent.firstChild = child;
      parent.lastChild = child;
      this.inheritEnvironment(child);
      return;
    }
    const previous = parent.lastChild;
    previous.nextSibling = child;
    child.previousSibling = previous;
    parent.lastChild = child;
    this.inheritEnvironment(child);
  }

  /**
   * Inserts a child before the reference child.
   *
   * When reference is null the child is appended to the end.
   */
  public insertBefore(parent: UiNode, child: UiNode, reference: UiNode | null): void {
    if (child.parent !== null) {
      throw new Error(`Node '${child.id}' already has a parent.`);
    }
    if (reference !== null && reference.parent !== parent) {
      throw new Error(`Reference node '${reference.id}' is not a child of '${parent.id}'.`);
    }
    if (reference === null) {
      this.appendChild(parent, child);
      return;
    }
    parent.childOrderVersion++;
    const previous = reference.previousSibling;
    if (previous !== null) {
      previous.nextSibling = child;
    } else {
      parent.firstChild = child;
    }
    child.parent = parent;
    child.previousSibling = previous;
    child.nextSibling = reference;
    reference.previousSibling = child;
    // The reference keeps its place after the child, so the last child
    // does not change. Setting it to the child here, as this once did,
    // made every later append hang off the middle of the chain and left
    // the true tail registered but unreachable.
    this.inheritEnvironment(child);
  }

  /**
   * Removes a node and everything under it. With `later`, the bindings
   * are retired at once, so nothing they emit reaches the graph, and
   * unsubscribed in a later slice (`teardown`).
   */
  public removeNode(node: UiNode, later = false): void {
    const parent = node.parent;
    // Remove the whole subtree, not just the node itself: a
    // detached child would otherwise stay indexed with stale
    // dirty state and live bindings.
    const removed: UiNode[] = [];
    const stack: UiNode[] = [node];
    while (stack.length > 0) {
      const current = stack.pop()!;
      removed.push(current);
      // First stop all reactive subscriptions reaching the graph: at
      // once, or, `later`, retired now and unsubscribed in a slice.
      if (later) {
        this.retireNode(current);
        this.retireChildren(current);
      } else {
        this.unbindNode(current);
        this.unbindChildren(current);
      }
      this.unbindEvents(current);
      // Remove it from the node index.
      this.nodes.delete(current.id);
      // Remove any dirty state, and any it was keeping for later.
      this.dirtyNodes.delete(current);
      current.hold = null;
      current.heldBy = null;
      for (let child = current.firstChild; child !== null; child = child.nextSibling) {
        stack.push(child);
      }
    }
    // Out of the tree at its root, so the listener sees it detached.
    this.detachNode(node);
    // Structure change: the parent must be re-laid out.
    if (parent !== null) {
      this.markDirty(parent, DirtyFlags.Children);
    }
    // Notify projection consumers (layout engine) once, with the root,
    // while what was removed is still linked below it: the engine's
    // detachNode walks the subtree itself to drop every record in it.
    // This used to run after every node had been unlinked from its
    // parent, which left the walk nothing to find under the root, and
    // the engine kept the records — sticky and absolute registrations
    // included — of every descendant of every node ever removed.
    this.nodeRemovedListener?.(node, parent);
    // Then unlink the rest, so nothing removed points at a parent.
    for (let i = removed.length - 1; i > 0; i--) {
      this.detachNode(removed[i]);
    }
  }

  /**
   * Moves a child before \`reference\` among its own siblings, or to the
   * end when that is null. Its parent is unchanged, and so is everything
   * it inherits, so its subtree is not visited: a lazy list recycling its
   * rows moves one from end to end on every frame of a scroll, and
   * re-inheriting walked the whole row each time.
   */
  public moveWithin(child: UiNode, reference: UiNode | null): void {
    const parent = child.parent;
    if (parent === null) {
      throw new Error(`Node '${child.id}' has no parent to move within.`);
    }
    if (reference !== null && reference.parent !== parent) {
      throw new Error(`Reference node '${reference.id}' is not a sibling of '${child.id}'.`);
    }
    if (child === reference || child.nextSibling === reference) {
      return;
    }
    this.detachNode(child);
    parent.childOrderVersion++;
    parent.childMoveVersion++;
    child.parent = parent;
    if (reference === null) {
      const last = parent.lastChild;
      child.previousSibling = last;
      if (last !== null) {
        last.nextSibling = child;
      } else {
        parent.firstChild = child;
      }
      parent.lastChild = child;
      return;
    }
    const previous = reference.previousSibling;
    if (previous !== null) {
      previous.nextSibling = child;
    } else {
      parent.firstChild = child;
    }
    child.previousSibling = previous;
    child.nextSibling = reference;
    reference.previousSibling = child;
  }

  public detachNode(node: UiNode): void {
    const parent = node.parent;
    if (!parent) {
      return;
    }
    parent.childOrderVersion++;
    const previous = node.previousSibling;
    const next = node.nextSibling;
    if (previous) {
      previous.nextSibling = next;
    } else {
      parent.firstChild = next;
    }
    if (next) {
      next.previousSibling = previous;
    } else {
      parent.lastChild = previous;
    }
    node.parent = null;
    node.previousSibling = null;
    node.nextSibling = null;
  }

  // ---------------------------------------------------------------------------
  // Bindings
  // ---------------------------------------------------------------------------

  /**
   * The binding driving one property of one node, if any.
   */
  public getBindingForProperty(node: UiNode, property: NodeProperty): UiBinding<unknown> | undefined {
    return this.nodeBindings.get(node)?.get(property);
  }

  public bind(
    node: UiNode,
    property: NodeProperty,
    observable: Observable<unknown>,
    dirtyFlags: DirtyFlags
  ): UiBinding<unknown> {
    // Make sure the node actually belongs to this graph.
    const registeredNode = this.nodes.get(node.id);
    if (registeredNode !== node) {
      throw new Error(`Cannot bind to node '${node.id}' because it does not belong to this graph.`);
    }
    let byProperty = this.nodeBindings.get(node);
    if (byProperty !== undefined && byProperty.has(property)) {
      throw new Error(`Property '${property}' on node '${node.id}' is already bound.`);
    }
    const bindingId = this.nextBindingId++;
    const binding = new UiBinding(bindingId, node, property, observable, this, dirtyFlags);
    // Global binding lookup.
    this.bindings.set(bindingId, binding);
    // Node → property → binding lookup.
    if (byProperty === undefined) {
      byProperty = new Map<NodeProperty, UiBinding<unknown>>();
      this.nodeBindings.set(node, byProperty);
    }
    byProperty.set(property, binding);
    // Start receiving values.
    binding.connect();
    return binding;
  }

  public unbind(binding: UiBinding<unknown>): void {
    const registeredBinding = this.bindings.get(binding.id);
    // Already removed.
    if (registeredBinding !== binding) {
      return;
    }
    // Stop the RxJS subscription.
    binding.disconnect();
    // Remove global lookup.
    this.bindings.delete(binding.id);
    // Remove node → binding relationship.
    const byProperty = this.nodeBindings.get(binding.node);
    if (byProperty !== undefined && byProperty.get(binding.property) === binding) {
      byProperty.delete(binding.property);
      if (byProperty.size === 0) {
        this.nodeBindings.delete(binding.node);
      }
    }
  }

  public unbindNode(node: UiNode): void {
    const byProperty = this.nodeBindings.get(node);
    if (byProperty === undefined) {
      return;
    }
    // Drop the index first so each unbind() below finds nothing left
    // to remove and cannot mutate the map being iterated.
    this.nodeBindings.delete(node);
    for (const binding of byProperty.values()) {
      binding.disconnect();
      this.bindings.delete(binding.id);
    }
  }

  /** As `unbindNode`, but what unsubscribing costs is paid later, in `teardown`. */
  private retireNode(node: UiNode): void {
    const byProperty = this.nodeBindings.get(node);
    if (byProperty === undefined) {
      return;
    }
    this.nodeBindings.delete(node);
    for (const binding of byProperty.values()) {
      binding.retire();
      this.bindings.delete(binding.id);
    }
    this.teardown.add(() => {
      for (const binding of byProperty.values()) {
        binding.disconnect();
      }
    });
  }

  /** As `unbindChildren`, but what unsubscribing costs is paid later, in `teardown`. */
  private retireChildren(node: UiNode): void {
    const binding = this.childrenBindings.get(node);
    if (binding === undefined) {
      return;
    }
    binding.retire();
    this.childrenBindings.delete(node);
    this.teardown.add(() => binding.disconnect());
  }

  /**
   * Hears what failed to build in this graph, for the runtime that owns
   * it to report as an application error. `onBuildFailure` hears every
   * graph's on the thread, and could not say which app a failure is in.
   */
  public buildFailureListener: ((failure: UiBuildFailure) => void) | null = null;

  /** The nodes whose children are being built now, outermost first, as the builder keeps them (`UiStaging`). */
  public building: readonly UiNode[] = [];

  /** Says that a part of a node failed to build: in the console, then to whatever hears build failures. */
  public buildFailed(nodeId: NodeId, part: string, message: string, error: unknown): void {
    console.error(message, error);
    reportBuildFailure(
      { nodeId, node: this.getNode(nodeId), part, message, error, building: this.building },
      this.buildFailureListener
    );
  }

  public handleBindingError(binding: UiBinding<unknown>, error: unknown): void {
    const { nodeId, property } = binding;
    this.buildFailed(
      nodeId,
      `binding: ${String(property)}`,
      `UI binding ${binding.id} failed (${nodeId}.${String(property)})`,
      error
    );
    this.unbind(binding);
  }

  /**
   * A modifier threw in `attach`, `update` or `detach`.
   *
   * Reported here rather than allowed to propagate for the reason a
   * binding error is: the throw happens inside the builder, halfway
   * through reconciling a subtree, and letting it out leaves the tree
   * partly built with no way back. The caller detaches the modifier,
   * so the node keeps whatever the element declared and the rest of
   * the frame goes on.
   *
   * Like `handleBindingError`, this reaches the console and, through
   * `buildFailureListener`, the application's `onError`.
   */
  public handleModifierError(name: string, node: UiNode, phase: 'attach' | 'update' | 'detach', error: unknown): void {
    this.buildFailed(
      node.id,
      `modifier: ${name}, in ${phase}`,
      `UI modifier '${name}' threw in ${phase} on node '${node.id}'`,
      error
    );
  }

  public getBindingsForNode(node: UiNode): UiBinding<unknown>[] {
    const byProperty = this.nodeBindings.get(node);
    return byProperty === undefined ? [] : [...byProperty.values()];
  }

  /**
   * How many live subscriptions one node holds: the properties an
   * Observable drives, its children binding when its children are
   * reactive, and its declarative event handlers.
   *
   * The three are counted together because the question a devtools
   * subscription view asks is "what is this component still holding
   * on to", and a leak looks the same whichever of the three it is.
   */
  public subscriptionsForNode(node: UiNode): number {
    return (
      (this.nodeBindings.get(node)?.size ?? 0) +
      (this.childrenBindings.has(node) ? 1 : 0) +
      (this.eventBindings.get(node)?.size ?? 0)
    );
  }

  /**
   * Every live subscription in the graph.
   *
   * Counted on demand rather than kept as a running total: a counter
   * maintained across `unbind`, `unbindNode`, `unbindChildren` and
   * `unbindEvents` is a counter that drifts, and drift is precisely
   * the thing a leak hunt cannot tolerate. Nothing calls this unless a
   * panel is attached.
   */
  public get subscriptionCount(): number {
    let count = this.bindings.size + this.childrenBindings.size;
    for (const byType of this.eventBindings.values()) {
      count += byType.size;
    }
    return count;
  }

  // ---------------------------------------------------------------------------
  // Children bindings
  // ---------------------------------------------------------------------------

  /**
   * How many children bindings are connected and have had nothing from
   * their stream yet (`UiChildrenBinding.awaitingFirstValue`): parts of
   * the tree still waiting for data, a fetch say, before they draw
   * anything. Counted on demand, as `subscriptionCount` is.
   */
  public childrenAwaitingFirstValue(): number {
    let count = 0;
    for (const binding of this.childrenBindings.values()) {
      if (binding.awaitingFirstValue) {
        count++;
      }
    }
    return count;
  }

  public getChildrenBindingForNode(node: UiNode): UiChildrenBinding | undefined {
    return this.childrenBindings.get(node);
  }

  public bindChildren(fragmentNode: UiNode, binding: UiChildrenBinding): void {
    const registeredNode = this.nodes.get(fragmentNode.id);
    if (registeredNode !== fragmentNode) {
      throw new Error(`Cannot bind children to node '${fragmentNode.id}' because it does not belong to this graph.`);
    }
    this.childrenBindings.set(fragmentNode, binding);
    binding.connect();
  }

  /**
   * Stops every binding's subscription, of properties and of children.
   * For a tree being disposed whole: a binding to a stream that outlives
   * the tree (a theme, a clock shared by many frames) otherwise keeps the
   * stream subscribed, and through it the graph and every node in it.
   */
  public disconnectAll(): void {
    this.teardown.flush();
    for (const binding of this.bindings.values()) {
      binding.disconnect();
    }
    this.bindings.clear();
    this.nodeBindings.clear();
    for (const binding of this.childrenBindings.values()) {
      binding.disconnect();
    }
    this.childrenBindings.clear();
  }

  public unbindChildren(node: UiNode): void {
    const binding = this.childrenBindings.get(node);
    if (binding === undefined) {
      return;
    }
    binding.disconnect();
    this.childrenBindings.delete(node);
  }

  // ---------------------------------------------------------------------------
  // Event bindings
  // ---------------------------------------------------------------------------

  public getEventBindingsForNode(node: UiNode): UiEventBinding[] {
    const byType = this.eventBindings.get(node);
    return byType === undefined ? [] : [...byType.values()];
  }

  /**
   * The handler bound to one event type on one node, if any.
   */
  public getEventBindingForType(node: UiNode, type: string): UiEventBinding | undefined {
    return this.eventBindings.get(node)?.get(type);
  }

  public bindEvent(node: UiNode, binding: UiEventBinding): void {
    const registeredNode = this.nodes.get(node.id);
    if (registeredNode !== node) {
      throw new Error(`Cannot bind events to node '${node.id}' because it does not belong to this graph.`);
    }
    let byType = this.eventBindings.get(node);
    if (byType === undefined) {
      byType = new Map();
      this.eventBindings.set(node, byType);
    }
    const existing = byType.get(binding.type);
    if (existing !== undefined) {
      existing.disconnect();
    }
    byType.set(binding.type, binding);
    binding.connect();
  }

  public unbindEvent(node: UiNode, binding: UiEventBinding): void {
    const byType = this.eventBindings.get(node);
    if (byType === undefined || byType.get(binding.type) !== binding) {
      return;
    }
    binding.disconnect();
    byType.delete(binding.type);
    if (byType.size === 0) {
      this.eventBindings.delete(node);
    }
  }

  public unbindEvents(node: UiNode): void {
    const byType = this.eventBindings.get(node);
    if (byType === undefined) {
      return;
    }
    this.eventBindings.delete(node);
    for (const binding of byType.values()) {
      binding.disconnect();
    }
  }

  // ---------------------------------------------------------------------------
  // Dirty state
  // ---------------------------------------------------------------------------

  /**
   * How many marks so far could change a layout. A layout whose count is
   * still the current one stands: nothing has asked for another since.
   */
  public layoutMarks = 0;

  public markDirty(node: UiNode, flags: DirtyFlags): void {
    node.dirtyMarks++;
    if ((flags & LAYOUT_MARKS) !== 0) {
      this.layoutMarks++;
    }
    const holder = node.heldBy;
    if (holder !== null) {
      // Inside a held subtree: the mark waits for it to be let go.
      const pending = holder.hold!.pending;
      if (pending.size === 0) {
        this.holdsWaiting++;
      }
      pending.set(node, (pending.get(node) ?? DirtyFlags.None) | flags);
      return;
    }
    const newlyDirty = this.dirtyNodes.mark(node);
    node.dirtyFlags |= flags;
    if ((flags & DirtyFlags.Environment) !== 0) {
      this.environmentDirty = true;
    }
    if (newlyDirty && !this.suppressDirtyListener) {
      this.dirtyListener?.();
    }
  }

  /**
   * Whether any node is waiting for its environment to be rebuilt.
   *
   * Lets a frame skip the environment phase outright, which is the
   * common case: themes change far less often than anything else.
   */
  public hasEnvironmentDirty(): boolean {
    return this.environmentDirty;
  }

  /**
   * Holds a subtree as it is: from now until `release`, nothing beneath
   * `node` is marked dirty, so nothing there is laid out, described or
   * drawn again, and a change to a provider above it stops at it. The
   * marks are kept instead, and given again on release, so the subtree
   * then catches up in one frame with everything that happened to it.
   * `node` itself is not held: its own size and place still follow.
   *
   * For a subtree nobody can see, whose reactive sources would otherwise
   * keep a whole tree busy: a design tool's board of hundreds of frames,
   * each a live screen with its own clocks, most of them out of view or
   * too small to read. Its bindings keep running and keep writing the
   * values they produce, which costs a property write each; what it no
   * longer costs is the layout, environment, semantics and paint every
   * one of those writes set off. What the renderer has kept of it
   * (`rasterize`) stays its picture, since nothing in it is dirty.
   *
   * Holding is not nested: a held node inside another's subtree is held
   * by the outer one until that one is let go.
   */
  public hold(node: UiNode): void {
    if (node.hold !== null) {
      return;
    }
    this.holdsWaiting++;
    node.hold = { pending: new Map(), environment: DirtyFlags.None };
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      setHeldBy(child, node.heldBy ?? node);
    }
  }

  /**
   * A number that moves whenever a node is held or let go, and whenever a
   * held subtree keeps its first mark: unchanged, each node is held, and
   * holds marks waiting (`hold.pending`), as it was. A reader that asks
   * that of many nodes after each frame skips a frame that left it.
   */
  public get holdRevision(): number {
    return this.holdsWaiting;
  }

  /** Lets a held subtree go, and marks again what was marked while it was held. */
  public release(node: UiNode): void {
    const hold = node.hold;
    if (hold === null) {
      return;
    }
    node.hold = null;
    this.holdsWaiting++;
    // Back to the node that holds this one, if any, else to none.
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      setHeldBy(child, node.heldBy, true);
    }
    if (hold.environment !== DirtyFlags.None && node.heldBy === null) {
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        this.rebuildEnvironment(child, hold.environment);
      }
    }
    const into = node.heldBy;
    for (const [marked, flags] of hold.pending) {
      // Only what is still in the tree. A mark beneath a node that holds
      // a subtree of its own waits on, for that one.
      if (this.nodes.get(marked.id) !== marked) {
        continue;
      }
      this.markDirty(marked, flags);
    }
    if (into !== null && hold.environment !== DirtyFlags.None) {
      into.hold!.environment |= hold.environment;
    }
  }

  public markDirtyById(id: NodeId, flags: DirtyFlags): void {
    const node = this.requireNode(id);
    this.markDirty(node, flags);
  }

  public clearDirty(node: UiNode): void {
    node.dirtyFlags = DirtyFlags.None;
    this.dirtyNodes.delete(node);
  }

  /**
   * Subscribes to new dirty marks.
   *
   * The listener is invoked once per node that newly enters the
   * dirty set. Pass null to clear the subscription.
   */
  public setDirtyListener(listener: (() => void) | null): void {
    this.dirtyListener = listener;
  }

  /**
   * Subscribes to node removals.
   *
   * The listener is invoked once per removal, with the root of the
   * removed subtree. It is already out of the tree, and everything
   * that was under it is still linked under it, so a listener that
   * keeps state per node walks down from it. The parent it was taken
   * from comes with it, for a listener that needs to know where it was.
   * Pass null to clear the subscription.
   */
  public setNodeRemovedListener(listener: ((node: UiNode, parent: UiNode | null) => void) | null): void {
    this.nodeRemovedListener = listener;
  }

  /**
   * Subscribes to environment reassignment.
   *
   * Invoked once per node whose inherited environment resolved to
   * something different — at attach, and after a provider above it
   * changed. An inherited *property* needs no such thing, because the
   * node is marked dirty and re-resolves on the next frame; a modifier
   * that read a value out of the environment holds it where no dirty
   * flag reaches, which is what this exists for.
   */
  public setEnvironmentChangedListener(listener: ((node: UiNode) => void) | null): void {
    this.environmentChangedListener = listener;
  }

  /**
   * The shared dirty set, for a scheduler to drain.
   */
  public getDirtyNodes(): DirtyNodeSet {
    return this.dirtyNodes;
  }

  public updateProperty<T>(
    nodeId: string,
    property: string,
    value: T,
    dirtyFlags: DirtyFlags = DirtyFlags.Properties
  ): boolean {
    return this.updateNodeProperty(this.requireNode(nodeId), property, value, dirtyFlags);
  }

  /**
   * Writes a property, marking the node dirty only when the value
   * actually changed.
   *
   * The node-taking form of updateProperty, for callers that already
   * hold the node and would otherwise pay for an id lookup.
   */
  public updateNodeProperty<T>(
    node: UiNode,
    property: string,
    value: T,
    dirtyFlags: DirtyFlags = DirtyFlags.Properties
  ): boolean {
    // A declared transition is not consulted here but where the drawn
    // value is settled (`applyResolvedProperty`), so it animates what
    // is drawn whoever changed it: the element, or a modifier's hover
    // or press over it.
    return this.updateNodePropertyNow(node, property, value, dirtyFlags);
  }

  /**
   * Removes a property the element declared and no longer does, through
   * the same cascade a write goes through, so a modifier overriding it
   * keeps its value. See `UiGraphBuilder.reconcileProps`.
   */
  public removeNodeProperty(node: UiNode, property: string, dirtyFlags: DirtyFlags = DirtyFlags.Properties): boolean {
    return removeDeclaredProperty(this, node, property as NodeProperty, dirtyFlags);
  }

  /**
   * Writes the element's value for a property: onto the node, or into
   * the cascade under a modifier writing over it. The same as
   * `updateNodeProperty`, kept by its name for the callers that write
   * a value of the runtime's own, such as the root's pointer.
   */
  public updateNodePropertyNow<T>(
    node: UiNode,
    property: string,
    value: T,
    dirtyFlags: DirtyFlags = DirtyFlags.Properties
  ): boolean {
    if (node.overrides !== null) {
      // A modifier is writing over something on this node, so the
      // element's value goes into the cascade rather than onto the
      // node. One field read for every node that has no modifiers.
      return writeDeclaredProperty(this, node, property, value, dirtyFlags);
    }
    return this.applyResolvedProperty(node, property, true, value, dirtyFlags);
  }

  /**
   * Writes the value a cascade resolved to, or removes the property
   * when it resolved to nothing.
   *
   * Removing rather than writing a default is what lets a detaching
   * modifier restore inheritance: a node that never declared `color`
   * reads it from the environment again, as it did before.
   *
   * `snap` draws it at once, past any transition the node declares;
   * see `UiPropertyOverride.snap`.
   */
  public applyResolvedProperty(
    node: UiNode,
    property: NodeProperty,
    present: boolean,
    value: unknown,
    dirtyFlags: DirtyFlags,
    snap = false
  ): boolean {
    if (snap) {
      node.transitions?.cancel(property);
    }
    if (!present) {
      if (!node.properties.has(property)) {
        return false;
      }
      // A colour taken off a node in the tree fades to transparent first, where a transition is declared.
      if (!snap && node.transitions !== null && node.transitions.remove(property, dirtyFlags)) {
        return true;
      }
      return this.removeAnimatedValue(node, property, dirtyFlags);
    }
    const previousValue = node.getProperty(property);
    // An equal plain object is no change either (\`sameValue\`), but not where a modifier writes the transform:
    // motion's writes are by identity, and a shared element's morph compared by value lost its first frame.
    if (
      Object.is(previousValue, value) ||
      ((property !== 'transform' || node.overrides?.has('transform') !== true) && sameValue(previousValue, value))
    ) {
      // Back to what is drawn before a transition moved it (a fade told
      // on, then off again within a frame): nothing to move, and one on
      // its way to the other value stops rather than going on without it.
      node.transitions?.cancel(property);
      return false;
    }
    // A declared transition turns a change of what is drawn into a
    // target rather than a value: here, below the cascade, so it moves
    // whether the element or a modifier over it made the change, as a
    // CSS transition follows a :hover. One field read for every node
    // that declares no transition.
    if (!snap && node.transitions !== null && node.transitions.write(property, value, dirtyFlags)) {
      return true;
    }
    return this.applyAnimatedValue(node, property, value, dirtyFlags);
  }

  /**
   * Writes what a transition's frame drew, without consulting the
   * transition again: the frame is already the animation towards the
   * target, and re-entering it would start an animation towards the
   * value it had just produced.
   */
  public applyAnimatedValue(node: UiNode, property: NodeProperty, value: unknown, dirtyFlags: DirtyFlags): boolean {
    const previousValue = node.getProperty(property);
    // By identity, not \`sameValue\`: an animation may write a value it changed in place.
    if (Object.is(previousValue, value)) {
      return false;
    }
    node.setProperty(property, value);
    // One lookup that finds nothing for nearly every property; see `narrowEffects`.
    const narrow = propertyNarrowers.get(property);
    const flags = narrow === undefined ? dirtyFlags : narrow(previousValue, value, dirtyFlags);
    this.markDirty(node, this.withProvidedFlags(property, flags));
    return true;
  }

  /** Takes a value off, as a transition's last frame does when it ends on none: without consulting the transition again. */
  public removeAnimatedValue(node: UiNode, property: NodeProperty, dirtyFlags: DirtyFlags): boolean {
    if (!node.properties.has(property)) {
      return false;
    }
    node.removeProperty(property);
    this.markDirty(node, this.withProvidedFlags(property, dirtyFlags));
    return true;
  }

  /**
   * Adds the environment flag to a write of `color` or of a text
   * style field, which a node provides to its subtree as well as
   * paints with.
   *
   * Here rather than in the properties' `affects`, because `affects`
   * is also what the layout layer reads to classify a property, and
   * these have to stay what they are there: `color` and
   * `textDecoration` paint-only, `fontSize` layout and paint. The
   * rebuild this schedules dirties the subtree for paint alone when
   * only paint changed (see `environmentChangeFlags`). Marked for a
   * childless node too, since a child appended later inherits from
   * the environment this rebuilds.
   */
  private withProvidedFlags(property: NodeProperty, dirtyFlags: DirtyFlags): DirtyFlags {
    return property === 'color' || textStyleFields.has(property) ? dirtyFlags | DirtyFlags.Environment : dirtyFlags;
  }

  // ---------------------------------------------------------------------------
  // Dirty traversal
  // ---------------------------------------------------------------------------

  /**
   * Drains the dirty set and visits every node of every dirty subtree.
   *
   * Dirty roots can nest, so a node reached from an outer root is not
   * visited again when its own root comes up.
   */
  public processDirty(callback: (node: UiNode) => void): void {
    const roots = this.dirtyNodes.take();
    if (roots.length <= 1) {
      if (roots.length === 1) {
        this.traverse(roots[0], callback);
      }
      return;
    }
    const visited = new Set<UiNode>();
    for (const root of roots) {
      this.traverseOnce(root, visited, callback);
    }
  }

  /**
   * Pre-order traversal that stops at anything an earlier root already
   * covered.
   *
   * A visited node implies a visited subtree, because every traversal
   * runs to the leaves, so the whole branch can be skipped rather than
   * re-walked and filtered.
   */
  private traverseOnce(node: UiNode, visited: Set<UiNode>, callback: (node: UiNode) => void): void {
    if (visited.has(node)) {
      return;
    }
    visited.add(node);
    callback(node);
    let child = node.firstChild;
    while (child !== null) {
      this.traverseOnce(child, visited, callback);
      child = child.nextSibling;
    }
  }

  public traverse(node: UiNode, callback: (node: UiNode) => void): void {
    callback(node);
    let child = node.firstChild;
    while (child !== null) {
      this.traverse(child, callback);
      child = child.nextSibling;
    }
  }

  public traverseChildren(node: UiNode, callback: (child: UiNode) => void): void {
    let child = node.firstChild;
    while (child !== null) {
      callback(child);
      child = child.nextSibling;
    }
  }

  // ---------------------------------------------------------------------------
  // Environment propagation
  // ---------------------------------------------------------------------------

  /**
   * Builds the environment a node should use given its parent and its
   * own provider properties.
   *
   * `parent` defaults to the node's own, and is passed explicitly for
   * a node the builder has constructed but not yet put in the tree —
   * which is every node at the moment its modifiers attach.
   */
  public buildNodeEnvironment(node: UiNode, parent: UiNode | null = node.parent): UiEnvironment {
    const base = parent !== null ? parent.environment : null;
    if (base !== null && !providesEnvironment(node)) {
      return base;
    }
    let env = base ?? new UiEnvironment(null);

    const pointer = node.getProperty<unknown>('pointer');
    if (pointer === 'fine' || pointer === 'coarse') {
      env = env.set(UiEnvironmentKeys.pointer as UiEnvironmentKey<unknown>, pointer);
    }
    const textScale = node.getProperty<unknown>('textScale');
    if (typeof textScale === 'number' && textScale > 0 && Number.isFinite(textScale)) {
      env = env.set(UiEnvironmentKeys.textScale as UiEnvironmentKey<unknown>, textScale);
    }
    const theme = node.getProperty<unknown>('theme');
    if (theme !== undefined) {
      const { below } = env.get(UiEnvironmentKeys.theme);
      env = env.set(UiEnvironmentKeys.theme as UiEnvironmentKey<unknown>, below?.(theme as UiTheme) ?? theme);
    }
    // The theme in scope, turned for the pointer in scope: where either
    // is provided, so a theme given under a finger, or a finger given
    // over a theme, draws its subtree for touch (`withPointer`).
    if (pointer !== undefined || theme !== undefined) {
      const scoped = env.get(UiEnvironmentKeys.theme);
      const turned = withPointer(scoped, env.get(UiEnvironmentKeys.pointer));
      if (turned !== scoped) {
        env = env.set(UiEnvironmentKeys.theme as UiEnvironmentKey<unknown>, turned);
      }
    }

    const textStyle = node.getProperty<unknown>('textStyle');
    if (textStyle !== undefined) {
      // A role name is looked up in the theme this node is under,
      // which is the environment built so far and so includes a theme
      // the same node provides. Resolved here rather than at paint
      // because the text properties already inherit through this key,
      // and a role that turned into a style anywhere later would be a
      // second resolution path for the same six numbers.
      const scale = env.get(UiEnvironmentKeys.theme).typography;
      let style: UiTextStyle | undefined;
      if (isTypographyRole(textStyle, scale)) {
        style = (scale as unknown as Record<string, UiTextStyle>)[textStyle];
      } else if (typeof textStyle !== 'string') {
        style = textStyle as UiTextStyle;
      }
      // A string the scale does not carry provides nothing: the
      // subtree keeps the type it inherited, which is quieter than
      // every word under it falling back to a default size.
      // A role keeps a reading direction an ancestor set for itself; see
      // `UiEnvironmentKeys.textDirection`. A style written out whole is
      // the caller's to say everything in, direction included.
      const set = env.get(UiEnvironmentKeys.textDirection);
      if (style !== undefined && set !== undefined && typeof textStyle === 'string' && style.textDirection !== set) {
        style = { ...style, textDirection: set };
      }
      if (style !== undefined) {
        env = env.set(UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>, style);
        // A style carries a colour, and the nearer of a style and a
        // `color` is the one that wins below it, as the nearer
        // declaration does in CSS. So a style resets the inherited
        // colour to its own, and a `color` on the same node, applied
        // next, overrides it in turn.
        env = env.set(UiEnvironmentKeys.color as UiEnvironmentKey<unknown>, style.color);
      }
    }

    const color = node.getProperty<unknown>('color');
    if (color !== undefined) {
      // The value itself, a palette name unresolved, so it is looked up
      // against the theme in scope where it is painted rather than here.
      // Until this was provided, `color` was inherited in name only: a
      // descendant read the colour of the nearest text style, and
      // `<box theme={darkTheme} color="text">` drew its plain text in
      // the default style's near-black on its own dark background.
      env = env.set(UiEnvironmentKeys.color as UiEnvironmentKey<unknown>, color);
    }

    // The text style fields a node sets itself are provided too, laid
    // over the style it inherits or provides, so `fontSize={12}` on a
    // row reaches the text in it. Until this, the twelve properties
    // were inherited only from the nearest `textStyle`, and a container
    // that set one changed nothing below it although the reference
    // said it did. After `textStyle`, so a node's own field beats its
    // own style's, as a property beats the style it sits beside.
    let own: Record<string, unknown> | null = null;
    for (const field of textStyleFieldNames) {
      const value = node.getProperty<unknown>(field);
      if (value !== undefined) {
        own ??= { ...env.get(UiEnvironmentKeys.textStyle) };
        own[field] = value;
      }
    }
    const direction = node.getProperty<unknown>('textDirection');
    if (direction === 'ltr' || direction === 'rtl') {
      env = env.set(UiEnvironmentKeys.textDirection as UiEnvironmentKey<unknown>, direction);
    }
    if (own !== null) {
      // The line-height rule of `resolveFont`, carried down: a node
      // that sets a size and no line height gets a normal line for
      // that size, and so does the text under it, rather than the
      // inherited pixel height that belonged to another size.
      // A `normal` line is the font's at any size, and carried down as it is.
      if (isNormalLineHeight(own.lineHeight)) {
        own.lineHeight = LINE_HEIGHT_NORMAL;
      } else if (
        positive(node.getProperty<unknown>('lineHeight')) === undefined &&
        node.getProperty<unknown>('fontSize') !== undefined
      ) {
        own.lineHeight =
          (positive(own.fontSize) ?? UiEnvironmentKeys.textStyle.defaultValue.fontSize) * DEFAULT_LINE_HEIGHT_FACTOR;
      }
      env = env.set(UiEnvironmentKeys.textStyle as UiEnvironmentKey<unknown>, own);
    }

    const contentColor = node.getProperty<unknown>('contentColor');
    if (contentColor !== undefined) {
      env = env.set(UiEnvironmentKeys.contentColor as UiEnvironmentKey<unknown>, contentColor);
    }

    const provide = node.getProperty<readonly UiProvision[] | undefined>('provide');
    for (const each of provide ?? []) {
      env = env.set(each.key as UiEnvironmentKey<unknown>, each.value);
    }

    // The last two provide a *source* rather than a value: a size that
    // changes with a drag and a set of insets that changes with a
    // keyboard would otherwise rebuild the environment of everything
    // beneath them per frame. The source's identity is what is
    // provided, so it is set once and never compares unequal again.
    const containerSize = node.getProperty<unknown>('containerSize');
    if (containerSize !== undefined) {
      env = env.set(UiEnvironmentKeys.containerSize as UiEnvironmentKey<unknown>, containerSize);
    }

    const insets = node.getProperty<unknown>('insets');
    if (insets !== undefined) {
      env = env.set(UiEnvironmentKeys.insets as UiEnvironmentKey<unknown>, insets);
    }

    return env;
  }

  /**
   * Assigns an environment to a node and returns whether it changed.
   */
  public setNodeEnvironment(node: UiNode, environment: UiEnvironment): boolean {
    const previous = node.environment;
    if (previous === environment) {
      return false;
    }
    node.environment = environment;
    return true;
  }

  /**
   * Gives a freshly attached subtree the environment of the tree it
   * joined.
   *
   * Environments used to be built once, when the root was built, and
   * afterwards only for a node whose own provider property changed. So
   * every node mounted later — a keyed list's new row, and every row a
   * lazy list mounts as it scrolls — kept `environment === null` and
   * resolved its palette names against the *default* theme: a row
   * chosen in a dark table came out in the light theme's blue, in a
   * card that had provided a dark theme since the first frame.
   *
   * This runs at attach because the builder writes a node's props and
   * builds its children before putting it in the tree, so by the time
   * an edge is made both the subtree and its new parent's environment
   * are final. The walk is bounded by the subtree being attached, which
   * is what a mount costs anyway.
   */
  private inheritEnvironment(child: UiNode): void {
    // Joining a held subtree, it is held with it: before the marks below.
    const parent = child.parent;
    const holder = parent === null ? null : parent.hold !== null ? parent : parent.heldBy;
    if (holder !== null) {
      setHeldBy(child, holder);
    }
    if (child.parent?.environment == null) {
      return;
    }
    const visit = (node: UiNode): void => {
      const previous = node.environment;
      const base = node.parent?.environment ?? null;
      // Built from this very environment already, and so was everything
      // beneath it. The builder attaches a tree from its leaves up, so
      // each subtree used to be walked again at every level above it: a
      // page of 3,000 nodes built 28,000 environments as it mounted.
      if (previous !== null && node.environmentBase === base && (node.dirtyFlags & DirtyFlags.Environment) === 0) {
        return;
      }
      node.environmentBase = base;
      const next = this.buildNodeEnvironment(node);
      const flags =
        previous === null ? DirtyFlags.None : this.environmentChangeFlags(previous, next, inheritedPropertyFlags);
      if (previous === null || flags !== DirtyFlags.None) {
        node.environment = next;
        // A node that already had an environment and now resolves a
        // different one has to repaint. A node that had none is new,
        // and its creation dirtied it already — marking it again would
        // only widen the flags a freshly built node reports.
        if (previous !== null) {
          this.markDirty(
            node,
            namesSpacing(node.properties) && respacedBy(previous, next) ? flags | DirtyFlags.Layout : flags
          );
        }
        this.environmentChangedListener?.(node);
      }
      for (let current = node.firstChild; current !== null; current = current.nextSibling) {
        visit(current);
      }
    };
    visit(child);
  }

  /**
   * Recomputes environments for a node and its descendants after a
   * provider change. Nodes whose environment changes are marked dirty
   * with the flags of the inherited properties they may resolve.
   */
  public propagateEnvironment(node: UiNode): void {
    this.rebuildEnvironment(node, inheritedPropertyFlags);
  }

  /**
   * Processes all nodes carrying the Environment dirty flag, propagating
   * the change to descendants and clearing the flag.
   */
  public processEnvironmentDirty(): void {
    // This runs inside the frame that is about to collect the dirty
    // set, so the marks below belong to that frame; letting them reach
    // the listener would arm a redundant one behind it.
    this.suppressDirtyListener = true;
    try {
      // Again while a pass dirtied another environment: a listener told
      // that one node's environment changed may provide the new value
      // on another (an overlay re-provides the theme of the place it was
      // declared), and that one has to be rebuilt in this frame too.
      // Without the second pass its flag was collected with the rest of
      // the frame's dirty set and the rebuild never happened.
      for (let pass = 0; pass === 0 || (this.environmentDirty && pass < MAX_ENVIRONMENT_PASSES); pass++) {
        this.environmentDirty = false;
        const taken = this.dirtyNodes.take();
        const rebuilt = new Set<UiNode>();
        for (const node of taken) {
          if ((node.dirtyFlags & DirtyFlags.Environment) !== 0) {
            rebuilt.add(node);
          }
        }
        for (const node of taken) {
          if ((node.dirtyFlags & DirtyFlags.Environment) !== 0) {
            node.dirtyFlags &= ~DirtyFlags.Environment;
            if (!this.rebuiltFromAbove(node, rebuilt)) {
              this.rebuildEnvironment(node, inheritedPropertyFlags);
            }
          }
          if (node.dirtyFlags !== DirtyFlags.None) {
            this.dirtyNodes.mark(node);
          }
        }
      }
    } finally {
      this.suppressDirtyListener = false;
    }
  }

  /**
   * Whether `node`'s environment is rebuilt by the rebuild of a node
   * above it in `rebuilt`, which walks every node beneath it down to a
   * held one. A mock mounting on a board marked each of its nested
   * providers, and each rebuilt the whole mock again: five walks of
   * four thousand nodes in one frame where one does.
   */
  private rebuiltFromAbove(node: UiNode, rebuilt: ReadonlySet<UiNode>): boolean {
    for (let above = node.parent; above !== null; above = above.parent) {
      if (above.hold !== null) {
        return false;
      }
      if (rebuilt.has(above)) {
        return true;
      }
    }
    return false;
  }

  private rebuildEnvironment(node: UiNode, inheritedFlags: DirtyFlags, above?: EnvironmentChange): void {
    const previous = node.environment;
    node.environmentBase = node.parent?.environment ?? null;
    const next = this.buildNodeEnvironment(node);
    // A node that provides nothing went from its parent's old environment
    // to its parent's new one, which the parent has already compared: a
    // theme changed over a board of hundreds of frames compared the two
    // themes, key by key, once for every node under it.
    const flags =
      previous === null
        ? inheritedFlags
        : above !== undefined && previous === above.from && next === above.to
          ? above.flags
          : this.environmentChangeFlags(previous, next, inheritedFlags);
    const respaced =
      previous !== null &&
      flags !== DirtyFlags.None &&
      (above !== undefined && previous === above.from && next === above.to
        ? above.respaced
        : respacedBy(previous, next));

    // Keep the existing instance when the values match. Environments
    // are immutable snapshots, so holding identity steady is what lets
    // an unchanged subtree be recognised by a pointer compare instead
    // of a key-by-key walk on every propagation.
    if (flags !== DirtyFlags.None) {
      node.environment = next;
      this.markDirty(node, respaced && namesSpacing(node.properties) ? flags | DirtyFlags.Layout : flags);
      this.environmentChangedListener?.(node);
    }

    if (node.hold !== null) {
      // Held: what is beneath it takes the change when it is let go.
      node.hold.environment |= inheritedFlags;
      return;
    }
    const change = previous === null ? undefined : { from: previous, to: next, flags, respaced };
    let child = node.firstChild;
    while (child !== null) {
      this.rebuildEnvironment(child, inheritedFlags, change);
      child = child.nextSibling;
    }
  }

  /**
   * What a node whose environment went from `a` to `b` has to redo:
   * nothing when they hold the same values, a repaint when what
   * differs can only change how text is painted, and otherwise
   * everything an inherited property can affect.
   *
   * Paint is singled out because the provided values that change with
   * a hover or a selection are a colour or an underline, and
   * everything else provided, such as a font size, can move a line
   * break, so a colour change counted as one of them re-laid out the
   * subtree of every box whose colour was animated.
   *
   * A theme is paint too. What layout takes from one is its typography,
   * and that arrives through `textStyle`, where a role is resolved when
   * the environment is built and compared as a key of its own, and its
   * spacing, which only a node that names a step of it reads: those are
   * marked for layout one by one (`respaced`). The rest is colours, radii and shadows, and how far a named shadow reaches is
   * read again for a repaint. Counted as layout, switching a page of
   * 3,000 nodes to dark measured all of it, 20 ms for a frame that is 6.
   */
  private environmentChangeFlags(a: UiEnvironment, b: UiEnvironment, inheritedFlags: DirtyFlags): DirtyFlags {
    // The common case by far: a node that provides nothing gets its
    // parent's environment handed straight back.
    if (a === b) {
      return DirtyFlags.None;
    }
    let flags = DirtyFlags.None;
    for (const keyName of a.providedKeys()) {
      flags |= this.providedChangeFlags(keyName, a, b, inheritedFlags);
      if (flags === inheritedFlags) {
        return flags;
      }
    }
    for (const keyName of b.providedKeys()) {
      if (!a.providesOwn(keyName)) {
        flags |= this.providedChangeFlags(keyName, a, b, inheritedFlags);
      }
    }
    return flags;
  }

  /** `environmentChangeFlags` for one key either side provides. */
  private providedChangeFlags(
    keyName: string,
    a: UiEnvironment,
    b: UiEnvironment,
    inheritedFlags: DirtyFlags
  ): DirtyFlags {
    const key = findEnvironmentKey(keyName);
    // A key provided on one side only is a change whatever it holds,
    // as it always was; its value is still compared with the default
    // the other side resolves, so a node gaining a `color` or a
    // `textDecoration` is classified as the paint it is.
    const previouslyProvided = a.providesOwn(keyName);
    const nextProvided = b.providesOwn(keyName);
    const previousValue = previouslyProvided ? a.getOwn(keyName) : key?.defaultValue;
    const nextValue = nextProvided ? b.getOwn(keyName) : key?.defaultValue;
    if (previouslyProvided === nextProvided) {
      if (Object.is(previousValue, nextValue)) {
        return DirtyFlags.None;
      }
      // A key without a comparison function falls back to identity
      // rather than counting as a change, which would have re-dirtied
      // the whole subtree on every propagation.
      const compare = key?.compare;
      if (compare !== undefined && compare(previousValue, nextValue)) {
        return DirtyFlags.None;
      }
    }
    if (keyName === UiEnvironmentKeys.color.name || keyName === UiEnvironmentKeys.theme.name) {
      return DirtyFlags.Paint;
    }
    if (
      keyName === UiEnvironmentKeys.textStyle.name &&
      textStyleFontsEqual(previousValue as UiTextStyle, nextValue as UiTextStyle)
    ) {
      return DirtyFlags.Paint;
    }
    return inheritedFlags;
  }
}

/**
 * The properties a node provides to its subtree as fields of the text
 * style, which are the ones that resolve through it.
 */
const textStyleFieldNames: readonly string[] = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'letterSpacing',
  'textAlign',
  'textDirection',
  'fontStyle',
  'fontStretch',
  'fontVariant',
  'fontVariantNumeric',
  'fontKerning',
  'textDecoration',
  'textDecorationStyle',
  'textDecorationColor',
  'textShadows',
  'lang'
];

/** The marks `layoutMarks` counts: those a frame lays out for, and a provider's, which may become one. */
const LAYOUT_MARKS =
  DirtyFlags.Layout | DirtyFlags.Children | DirtyFlags.SubtreeLayout | DirtyFlags.Transform | DirtyFlags.Environment;

/** Every property `buildNodeEnvironment` reads: a node with none of them hands its parent's environment on. */
const providerNames: ReadonlySet<string> = new Set([
  'pointer',
  'textScale',
  'theme',
  'textStyle',
  'color',
  'textDirection',
  'contentColor',
  'provide',
  'containerSize',
  'insets',
  ...textStyleFieldNames
]);

function providesEnvironment(node: UiNode): boolean {
  for (const name of node.properties.keys()) {
    if (providerNames.has(name)) {
      return true;
    }
  }
  return false;
}

const textStyleFields: ReadonlySet<string> = new Set(textStyleFieldNames);

/**
 * Whether two text styles measure the same, so that a change between
 * them repaints and lays out nothing: they differ at most in colour,
 * alignment, direction or decoration, the fields whose properties are
 * paint-only.
 */
function textStyleFontsEqual(a: UiTextStyle, b: UiTextStyle): boolean {
  return (
    a.fontFamily === b.fontFamily &&
    a.fontSize === b.fontSize &&
    a.fontWeight === b.fontWeight &&
    a.lineHeight === b.lineHeight &&
    a.letterSpacing === b.letterSpacing &&
    a.fontStyle === b.fontStyle &&
    a.fontStretch === b.fontStretch &&
    a.fontVariant === b.fontVariant &&
    a.fontVariantNumeric === b.fontVariantNumeric &&
    a.fontKerning === b.fontKerning &&
    a.lang === b.lang
  );
}

function positive(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** One node's environment change, for a child that inherits it unchanged; see `rebuildEnvironment`. */
interface EnvironmentChange {
  readonly from: UiEnvironment;
  readonly to: UiEnvironment;
  readonly flags: DirtyFlags;
  /** Whether the theme's spacing scale is another one: what names a step of it is laid out again. */
  readonly respaced: boolean;
}

/**
 * Points a subtree at the node holding it, or at none. Releasing, a node
 * that holds a subtree of its own keeps it: what is beneath it stays
 * pointed at it.
 */
function setHeldBy(root: UiNode, holder: UiNode | null, releasing = false): void {
  const stack: UiNode[] = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    node.heldBy = holder;
    if (releasing && node.hold !== null) {
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        setHeldBy(child, holder ?? node);
      }
      continue;
    }
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      stack.push(child);
    }
  }
}
