import { Observable } from 'rxjs';

import { UiChildrenBinding } from '../bindings/UiChildrenBinding';
import { UiEventBinding } from '../bindings/UiEventBinding';
import { DirtyFlags } from '../graph/DirtyFlags';
import { UiGraph } from '../graph/UiGraph';
import type { NodeProperty, UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import type { UiEventListener, UiInputDispatcher } from '../input/UiInputDispatcher';
import {
  closestPropertyName,
  findPropertyDefinition,
  getPropertyNames,
  propertyEffects
} from '../properties/UiPropertyRegistry';
import { eventTypeForProp, isEventProp, knownEventPropNames } from './UiEventProps';
import type { ComponentResolver } from './ComponentResolver';
import {
  type ComponentLikeElement,
  type UiChild,
  type UiElement,
  type UiSourceLocation,
  isComponentLikeElement,
  isObservable,
  isUiElement
} from './UiElement';
import type { UiNodeRef } from './UiElementProps';
import type { UiProps } from './UiProps';
import {
  UiModifierSet,
  assertModifierList,
  type UiModifierEnvironment,
  type UiModifierFocus,
  type UiModifierLayout
} from '../modifiers/UiModifierSet';
import {
  assertTransitionMap,
  type AnimationDriver,
  type UiSharedElements,
  type UiTransitionChoice,
  type UiTransitionSpec
} from '../animation';
import { NodeTransitions } from '../graph/UiPropertyTransitions';
import { slowTaskWatching } from '../scheduler/SlowTaskWatch';
import { UiStaging } from './UiStaging';
import { isPageScrollable, noteImplicitNode, pageScrollElement, pageScrollIsDefault } from './UiPageScroll';

/**
 * Property reserved for reconciliation identity.
 *
 * The key never becomes a runtime property on the UiNode.
 */
const KEY_PROP = 'key';
/**
 * `ref` receives the UiNode an element produced, and null when the
 * node is removed. It is how a component gets hold of a node to hand
 * to `anchor`, or to focus imperatively.
 */
const REF_PROP = 'ref';
/**
 * `modifiers` attaches behaviour to an element without wrapping it.
 * Reconciled like children — matched by kind and slot — and detached
 * with the node. See `packages/core/src/modifiers`.
 */
const MODIFIERS_PROP = 'modifiers';
/**
 * `transition` says how a property gets from one value to the next.
 *
 * The fourth reserved name, beside `key`, `ref` and `modifiers`, and
 * for the same reason those three are reserved rather than registered:
 * every one of them is about the *element* — its identity, who holds
 * its node, what is attached to it — rather than a value on the node.
 * Nothing in layout, paint, input or the environment ever reads a
 * `transition`; `propertyEffects('transition')` would have no meaning,
 * and registering it would make it bindable and overridable, which is
 * nonsense for a description of how other properties are written.
 * the rule that the registry's closedness is
 * load-bearing is exactly the argument for keeping it out.
 */
const TRANSITION_PROP = 'transition';

/** The props an element takes that are no property: never an unknown prop. */
const RESERVED_PROPS: ReadonlySet<string> = new Set([KEY_PROP, REF_PROP, MODIFIERS_PROP, TRANSITION_PROP]);

/** A prop an element was written with that no element reads, and the registered name closest to it. */
export interface UiUnknownProp {
  readonly name: string;
  readonly suggestion?: string;
}

const warnedProps = new Set<string>();

/**
 * Says once a name and kind of element that a prop is left off, as a
 * radius no step has is said (UiThemeShape): with the name it is likely
 * meant to be and the line that wrote it the first time.
 */
function warnUnknownProp(type: string, property: string, source: UiSourceLocation | undefined): void {
  const key = `${type} ${property}`;
  if (warnedProps.has(key)) {
    return;
  }
  warnedProps.add(key);
  const suggestion = closestPropertyName(property, [...knownPropertyNames(), ...knownEventPropNames()]);
  console.warn(
    `Gesso: '${property}' is not a prop of ${type}, so it is drawn without it.` +
      (suggestion !== undefined ? ` Did you mean '${suggestion}'?` : '') +
      ` Props are registered UI properties (width, padding, backgroundColor, …), 'key', 'ref', 'modifiers',` +
      ` 'transition', or on* event handlers; a modifier goes in modifiers={[…]}.` +
      (source === undefined
        ? ''
        : ` The element is written at ${source.fileName}:${source.lineNumber}:${source.columnNumber}.`)
  );
}

/** What a prop's value threw, with where to fix it: the node id says where in the tree, the element's own line which code. */
function atItsLine(error: unknown, source: UiSourceLocation | undefined): unknown {
  return source === undefined || !(error instanceof Error)
    ? error
    : new Error(
        `${error.message} The element is written at ${source.fileName}:${source.lineNumber}:${source.columnNumber}.`
      );
}

export type { UiNodeRef } from './UiElementProps';

function knownPropertyNames(): string[] {
  return getPropertyNames();
}

function describeValueType(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'an array';
  }
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`;
}

export interface UiGraphBuilderOptions {
  /**
   * Mounts components encountered during reconciliation.
   *
   * Without a resolver the builder still reconciles plain elements
   * and observable children; encountering a component throws.
   */
  components?: ComponentResolver;

  /**
   * Receives listeners declared with `on*` props.
   *
   * Without a dispatcher those props are ignored (with one warning),
   * which keeps headless graph construction and non-interactive
   * renders working.
   */
  dispatcher?: UiInputDispatcher;

  /**
   * Lets a modifier read its node's box and follow it.
   *
   * Supplied by the runtime, which is where the layout engine lives.
   * Without it `host.onLayout` warns once and does nothing, as event
   * registration does without a dispatcher.
   */
  layout?: UiModifierLayout;

  /**
   * Lets a modifier move focus, read whether its node has it, and
   * follow it. Supplied by the runtime, which owns the focus manager.
   * Without it those calls warn once and do nothing, as `onLayout`
   * does without layout access.
   */
  focus?: UiModifierFocus;

  /**
   * Lets a modifier read the values its node inherits and follow them.
   * Without it `host.environment` answers with the key's default —
   * which is what an unprovided key resolves to anyway — and
   * `onEnvironment` warns once.
   */
  environment?: UiModifierEnvironment;

  /**
   * Drives the animations a `transition` prop asks for.
   *
   * Supplied by the runtime, which owns the driver and the `ticks`
   * phase that advances it. Without one a `transition` is still
   * validated — a typo in it throws whether or not anything animates —
   * and every write lands directly, so a headless build renders the
   * final values.
   */
  animations?: AnimationDriver;

  /**
   * Remembers which node currently answers to each shared-element
   * name, so a node arriving under a name can morph from where the
   * node leaving under it stood.
   *
   * Supplied by the runtime, one per runtime, for the reason the
   * driver is: several runtimes share a worker in the playground, and
   * a shared registry would let one runtime's element morph from
   * another's. Without one the `sharedElement` modifier warns once and
   * the element simply appears, which is the correct degraded
   * behaviour — no animation rather than a wrong one.
   */
  sharedElements?: UiSharedElements;
}

/**
 * Where one reconcile pass has got to in the parent's existing
 * children while matching the unkeyed definitions among them.
 *
 * An unkeyed definition has no identity of its own, so it takes the
 * first child that is still unclaimed and of the right type. Searching
 * for that from the start of the list every time is what made a flat
 * list of n unkeyed children cost n²/2 comparisons: definition i walks
 * past the i entries the definitions before it already took. A cursor
 * naming where the next search may begin walks that ground once across
 * the whole pass instead of once per definition.
 *
 * There is a cursor per node type rather than one for the pass, because
 * a single cursor can only be moved past entries that are *claimed*,
 * and a run of those is not the only thing a search wastes its time on.
 * A list of two interleaved types whose definitions all want one of
 * them has an unclaimed entry of the wrong type at the front for the
 * whole pass, which pins one shared cursor at zero and leaves every
 * definition rescanning the list. Per type, that entry is skipped for
 * good, and each type's searching adds up to one walk of the list.
 *
 * It is pass state rather than builder state on purpose. `reconcile`
 * re-enters itself, through `reconcileChildren` for every matched child
 * and through the deferred-children path for a fragment whose binding
 * emitted mid-pass, and each of those passes has its own `existing`
 * snapshot and its own `matched` set. Cursors held on the builder would
 * be shared between them and would point into the wrong list.
 */
interface UnkeyedMatchState {
  /** The parent's children when the pass began, in tree order. */
  readonly existing: readonly UiNode[];
  /**
   * Per node type, the index where the next search for that type may
   * begin. Built on the first unkeyed match rather than with the pass,
   * so the leaf nodes a pass recurses into, which have no children to
   * match at all, do not each pay for a map they never read.
   */
  cursors: Map<UiNodeType, number> | null;
}

/**
 * How many nodes one reconcile pass removes as it goes before the rest
 * are let go in slices (`UiTeardown`). A dialog or a menu is far fewer;
 * a group of frames switched away on a board is thousands.
 */
const SLICE_AFTER_NODES = 500;

/**
 * Converts declarative UiElements into runtime UiNodes.
 *
 * The builder is intentionally separated from UiGraph.
 *
 * UiGraph owns the runtime state.
 * UiGraphBuilder owns construction of that state from
 * declarative definitions.
 *
 * Calling build() again with a changed definition reconciles
 * the existing tree instead of destroying it:
 *
 *   - matching node → update properties
 *   - new node      → create
 *   - missing node  → destroy
 *   - keyed move    → reorder
 *   - observable child → fragment anchor + children binding
 *   - component child  → fragment anchor + mounted host
 */
export class UiGraphBuilder {
  private readonly refs = new Map<UiNode, UiNodeRef>();
  /**
   * The definition each node was last reconciled from. A definition is
   * a description that is never changed once made, so the same object
   * again has nothing new to say: a lazy list hands back the row it made
   * for an index on every scroll, and reconciling seventy unchanged rows
   * (their props, then every node of each row's component) to mount the
   * four that scrolled in cost a 165 Hz frame its budget.
   */
  private readonly reconciledFrom = new WeakMap<UiNode, UiElement | ComponentLikeElement>();
  /** Each page-scrollable element as it was last built, and whether it was page scrolled. */
  private readonly pageScrolledElements = new WeakMap<UiElement, { on: boolean; element: UiElement }>();
  /** Component mounts inside `staged` nodes put off to a later task. */
  private readonly staging: UiStaging;
  private readonly modifiers = new Map<UiNode, UiModifierSet>();
  private nextChildrenBindingId = 0;

  /**
   * Depth of the currently running reconcile pass.
   *
   * reconcileChildren recurses into itself and is also re-entered by
   * UiChildrenBinding when an observable emits. Only the outermost
   * pass flushes onMount hooks, so components observe a fully built
   * subtree rather than a half-reconciled one.
   */
  private reconcileDepth = 0;
  /** Nodes the outermost pass on the stack has removed so far: past `SLICE_AFTER_NODES`, the rest are let go in slices. */
  private removedInPass = 0;
  /** Fragments whose pass is on the stack, and the emissions they must run afterwards. */
  private readonly reconciling = new Set<UiNode>();
  private readonly deferredChildren = new Map<UiNode, readonly UiChild[]>();

  private readonly components: ComponentResolver | undefined;

  private readonly dispatcher: UiInputDispatcher | undefined;

  private readonly layout: UiModifierLayout | undefined;
  private readonly focus: UiModifierFocus | undefined;
  private readonly modifierEnvironment: UiModifierEnvironment | undefined;
  private readonly animations: AnimationDriver | undefined;
  private readonly sharedElements: UiSharedElements | undefined;

  /** Ensures the missing-dispatcher warning is emitted at most once. */
  private warnedAboutDispatcher = false;
  /** The same, for a `transition` with no driver behind it. */
  private warnedAboutAnimations = false;
  /** The same, for a list that arrived from an observable with no keys on it. */
  private warnedAboutIndexKeys = false;

  constructor(
    private readonly graph: UiGraph,
    options: UiGraphBuilderOptions = {}
  ) {
    this.components = options.components;
    this.dispatcher = options.dispatcher;
    this.layout = options.layout;
    this.focus = options.focus;
    this.modifierEnvironment = options.environment;
    this.animations = options.animations;
    this.sharedElements = options.sharedElements;
    this.staging = new UiStaging(graph, (anchor, element) => this.mountComponent(anchor, element));
  }

  /**
   * Builds (or reconciles) a subtree.
   *
   * Returns the runtime UiNode corresponding to the root of
   * the supplied definition.
   *
   * When no parent is supplied the definition is rendered as
   * the child of the graph root, so repeated calls update the
   * previously rendered tree in place.
   *
   * Note that observable and component definitions produce a
   * transparent Fragment anchor, which is never a valid layout root.
   * Callers that need a layout root must supply a plain UiElement.
   */
  build(definition: UiChild, parentId?: string): UiNode {
    const parent = parentId === undefined ? this.graph.root : this.graph.requireNode(parentId);
    return this.reconcileChildren(parent, [definition]).nodes[0];
  }

  /**
   * Reconciles definitions against the existing children of
   * the parent node.
   *
   * Nodes are matched by key when one is supplied, otherwise
   * by position and type. Matched nodes are reused; missing
   * definitions are created, stale children destroyed, and
   * keyed children moved into definition order.
   *
   * Observable children are anchored by invisible Fragment nodes.
   * A UiChildrenBinding subscribes to the observable and reconciles
   * the fragment's children on each emission.
   */
  reconcileChildren(parent: UiNode, definitions: readonly UiChild[]): { nodes: UiNode[]; changed: boolean } {
    // Nothing is drawn for nothing: a component written without types (a
    // mock in a .jsx file) may return null, or a list hold false from
    // `cond && child`, as React allows. The types say UiChild; the
    // runtime is told what plain script hands it.
    const present = definitions.some(isNothing) ? definitions.filter(each => !isNothing(each)) : definitions;
    if (this.reconciling.has(parent)) {
      // A binding emitted into a fragment whose own pass is still on the
      // stack: a component body, run while its list was being
      // reconciled, wrote to the observable that holds the list. The
      // pass in progress works from a snapshot of the chain and would
      // continue over one a second pass had rewritten, leaving nodes
      // registered but unreachable. Keep the newest definitions and run
      // them once the pass returns; only the last emission matters.
      this.deferredChildren.set(parent, present);
      return { nodes: this.collectChildren(parent), changed: false };
    }
    this.reconciling.add(parent);
    if (this.reconcileDepth === 0) {
      this.removedInPass = 0;
    }
    this.reconcileDepth++;
    this.staging.enter(parent);
    let result: { nodes: UiNode[]; changed: boolean };
    try {
      result = this.reconcile(parent, present);
    } finally {
      this.staging.leave();
      this.reconcileDepth--;
      this.reconciling.delete(parent);
    }
    const deferred = this.deferredChildren.get(parent);
    if (deferred !== undefined) {
      this.deferredChildren.delete(parent);
      const again = this.reconcileChildren(parent, deferred);
      return { nodes: again.nodes, changed: result.changed || again.changed };
    }
    // Deliberately outside the finally: a pass that threw left the
    // tree half-built, and mounting components onto it would only
    // widen the damage.
    if (this.reconcileDepth === 0) {
      this.components?.flushMounts();
    }
    return result;
  }

  private reconcile(parent: UiNode, definitions: readonly UiChild[]): { nodes: UiNode[]; changed: boolean } {
    const existing = this.collectChildren(parent);
    const staying = this.inOrder(parent, existing, definitions);
    const matched = new Set<UiNode>();
    const unkeyed: UnkeyedMatchState = { existing, cursors: null };
    if (!this.warnedAboutIndexKeys && definitions.length > 1 && parent.type === UiNodeType.Fragment) {
      // A list that arrived from an observable and carries no keys is
      // matched by position, so inserting a row anywhere but the end
      // shifts every row after it onto a different node: state moves
      // between rows and an animation runs on the wrong element. The
      // fallback is silent otherwise, and silence is the defect.
      // `each` supplies the key; this is the hand-written case.
      this.warnedAboutIndexKeys = definitions.every(child => this.isIndexKeyed(child));
      if (this.warnedAboutIndexKeys) {
        console.warn(
          `A list of ${definitions.length} children under '${parent.id}' arrived from an observable with no keys, ` +
            `so it is reconciled by index. Give each child a key, or build the list with \`each\`, ` +
            `which supplies one: each(items, 'id', item => ...).`
        );
      }
    }
    const result: UiNode[] = [];
    let changed = false;
    let cursor: UiNode | null = parent.firstChild;

    for (const [index, written] of definitions.entries()) {
      const definition = isUiElement(written) && isPageScrollable(written) ? this.pageScrolled(written) : written;
      if (isObservable(definition)) {
        const fragment = this.reconcileObservableChild(parent, index, definition, matched, cursor);
        if (fragment !== undefined) {
          if (this.moveBefore(parent, fragment, cursor)) {
            changed = true;
          }
          cursor = fragment.nextSibling;
          result.push(fragment);
        }
        continue;
      }

      if (isComponentLikeElement(definition)) {
        const anchor = this.reconcileComponentChild(parent, index, definition, matched, cursor);
        if (this.moveBefore(parent, anchor, cursor)) {
          changed = true;
        }
        cursor = anchor.nextSibling;
        result.push(anchor);
        continue;
      }

      let node = this.matchNode(parent, definition, unkeyed, matched);
      if (node === undefined) {
        let id = this.createNodeId(parent, definition, index);
        const stale = this.graph.getNode(id);
        if (stale !== undefined) {
          if (stale.parent !== parent) {
            throw new Error(`Node id '${id}' is already used outside parent '${parent.id}'.`);
          }
          if (matched.has(stale)) {
            // The id belongs to a child this pass has already placed, so
            // it is not stale and may not be removed: that took a child
            // off the screen without a word.
            const key = this.elementKey(definition);
            if (key !== undefined) {
              // Two children with one key and different types. With the
              // same type `matchNode` has already refused them.
              throw duplicateKey(key, parent);
            }
            // No key: the id is only this child's position, and an
            // unkeyed sibling made at that position on an earlier pass
            // still holds it from wherever it has moved to (unkeyed
            // children are matched by type and order, not by id). Any
            // position past this pass's children is free to name it.
            id = this.freePositionId(parent, definitions.length);
          } else {
            // The stale child is being replaced; make sure the cursor
            // does not keep pointing at a detached node.
            if (cursor === stale) {
              cursor = stale.nextSibling;
            }
            this.removeSubtree(stale);
            // Prevent the final cleanup from removing it a second time.
            matched.add(stale);
            changed = true;
          }
        }
        node = this.createNode(parent, definition, id);
        matched.add(node);
        changed = true;
      } else {
        matched.add(node);
        if (this.reconciledFrom.get(node) !== definition) {
          this.reconcileProps(node, definition.props, undefined, definition.source);
          if (this.reconcileChildren(node, definition.children).changed) {
            changed = true;
          }
        }
      }
      this.reconciledFrom.set(node, definition);
      // A node already in order with the others that stay is left where it
      // is, and the cursor jumps to it: what lies between is moved or
      // removed on its own turn. See `inOrder`.
      if (!staying.has(node) && this.moveBefore(parent, node, cursor)) {
        changed = true;
      }
      cursor = node.nextSibling;
      result.push(node);
    }

    for (const node of existing) {
      if (!matched.has(node)) {
        this.removeSubtree(node);
        changed = true;
      }
    }
    if (changed) {
      this.graph.markDirty(parent, DirtyFlags.Children);
    }
    return { nodes: result, changed };
  }

  /**
   * Reconciles a single observable child definition.
   *
   * Creates or reuses a Fragment anchor under the parent and ensures
   * a UiChildrenBinding is subscribed to the observable.
   */
  private reconcileObservableChild(
    parent: UiNode,
    index: number,
    observable: Observable<UiChild | readonly UiChild[]>,
    matched: Set<UiNode>,
    cursor: UiNode | null
  ): UiNode {
    const fragmentId = this.createFragmentId(parent, index);
    let fragment = this.graph.getNode(fragmentId);

    if (fragment !== undefined && fragment.type !== UiNodeType.Fragment) {
      // A non-fragment node occupied this slot; remove it so the
      // fragment can take its place.
      if (cursor === fragment) {
        cursor = fragment.nextSibling;
      }
      this.removeSubtree(fragment);
      matched.add(fragment);
      fragment = undefined;
    }

    if (fragment === undefined) {
      fragment = this.graph.createNode(fragmentId, UiNodeType.Fragment);
      this.graph.insertBefore(parent, fragment, cursor);
    } else {
      matched.add(fragment);
    }

    const existingBinding = this.graph.getChildrenBindingForNode(fragment);
    if (existingBinding === undefined || existingBinding.observable !== observable) {
      if (existingBinding !== undefined) {
        this.graph.unbindChildren(fragment);
      }
      const bindingId = this.nextChildrenBindingId++;
      const binding = new UiChildrenBinding(bindingId, parent.id, fragment.id, observable, this.graph, this);
      this.graph.bindChildren(fragment, binding);
    }

    return fragment;
  }

  /**
   * Reconciles a single component child definition.
   *
   * Creates or reuses a Fragment anchor under the parent, asks the
   * resolver for the component's current output, and reconciles that
   * output as the anchor's children.
   *
   * The anchor — not the rendered node — is the component's identity.
   * That keeps identity stable when the component renders a different
   * root element type, lets the output be an Observable (which becomes
   * a children binding on the anchor for free), and makes host
   * teardown a plain consequence of the anchor being removed.
   */
  private reconcileComponentChild(
    parent: UiNode,
    index: number,
    element: ComponentLikeElement,
    matched: Set<UiNode>,
    cursor: UiNode | null
  ): UiNode {
    const resolver = this.components;
    if (resolver === undefined) {
      throw new Error(
        `Component '${element.tag}' was passed to a UiGraphBuilder with no ComponentResolver. ` +
          `Construct the builder with { components } to mount components.`
      );
    }
    if ((element.props as Record<string, unknown>)[MODIFIERS_PROP] !== undefined) {
      // A component's root may be a fragment or an observable, so
      // "the host node" a modifier would attach to is not well
      // defined. Put them on an element inside the component instead.
      throw new Error(
        `Component '${element.tag}' cannot take 'modifiers': a component's node is its anchor, which is a ` +
          `fragment with no box and no paint, so there is nothing for a modifier to attach to. Put them on an ` +
          `element the component renders, or, if the component offers it, pass 'rootModifiers', which is the ` +
          `convention for a component that places them on its own root element (see 'modifiersOf').`
      );
    }

    const anchorId = this.createComponentAnchorId(parent, element, index);
    let anchor = this.graph.getNode(anchorId);
    if (anchor !== undefined && matched.has(anchor) && element.key !== undefined && element.key !== null) {
      // Two components with one key: the second used to take the first's
      // anchor, and the first was gone from the screen without a word.
      throw duplicateKey(String(element.key), parent);
    }

    if (anchor !== undefined && anchor.type !== UiNodeType.Fragment) {
      // A non-fragment node occupied this slot; remove it so the
      // anchor can take its place.
      if (cursor === anchor) {
        cursor = anchor.nextSibling;
      }
      this.removeSubtree(anchor);
      matched.add(anchor);
      anchor = undefined;
    }

    if (anchor === undefined) {
      anchor = this.graph.createNode(anchorId, UiNodeType.Fragment);
      this.graph.insertBefore(parent, anchor, cursor);
      // Claimed, so that a second component with the same key is refused.
      matched.add(anchor);
    } else {
      matched.add(anchor);
      const previous = this.reconciledFrom.get(anchor);
      if (previous === element) {
        return anchor;
      }
      if (previous !== undefined && isComponentLikeElement(previous) && previous.component !== element.component) {
        // A different component in this slot. That happens when a module
        // is replaced while the app runs: the new class's body runs again
        // and makes new objects for what it renders, so nothing the old
        // one rendered may be kept. A child component of a class that did
        // not change would otherwise be reconciled in place and go on
        // holding the old parent's objects, read once when it mounted.
        // The anchor stays, since the caller's cursor may be on it; its
        // host and everything under it go, from the outside in.
        resolver.release(anchorId);
        for (let child = anchor.firstChild; child !== null;) {
          const next = child.nextSibling;
          this.removeSubtree(child);
          child = next;
        }
      }
    }

    // A first mount, or one still waiting, inside a staged node this task
    // has built long enough in: its body runs in a later task (UiStaging).
    if (!this.staging.defer(anchor, element, this.reconciledFrom.has(anchor))) {
      this.mountComponent(anchor, element);
    }
    this.reconciledFrom.set(anchor, element);
    return anchor;
  }

  /** Runs a component's body into its anchor and reconciles what it renders. */
  private mountComponent(anchor: UiNode, element: ComponentLikeElement): void {
    // Timed while slow tasks are watched (development): a component
    // that builds for 300 ms is named in the report, not just its frame.
    const watch = slowTaskWatching.watch;
    watch?.beginSpan('component', element.tag, element.source);
    try {
      this.reconcileChildren(anchor, [this.components!.resolve(element, anchor.id, anchor)]);
    } finally {
      watch?.endSpan();
    }
  }

  /**
   * Removes a subtree, releasing any component hosts it anchors.
   *
   * Every node removal in this class goes through here so that a host
   * can never outlive the nodes it produced. Hosts are released from
   * the outside in: a parent component's onUnmount runs before its
   * children's, matching the order in which the subtree is leaving.
   *
   * Past the first `SLICE_AFTER_NODES` nodes a pass removes, each host
   * still leaves at once, but its disposal, `onUnmount` included, runs
   * in a later slice (UiTeardown), as does unsubscribing the bindings: a
   * small removal (a dialog closing) is taken down as it goes, a large
   * one (a board of hundreds of frames) does not stop a frame for it.
   */
  private removeSubtree(node: UiNode): void {
    const resolver = this.components;
    const stack: UiNode[] = [node];
    while (stack.length > 0) {
      const current = stack.pop()!;
      this.removedInPass++;
      if (resolver !== undefined && current.type === UiNodeType.Fragment) {
        // Its host leaves now; disposing it, which is most of what taking
        // a large tree down costs, waits for a slice (UiTeardown).
        if (resolver.retire === undefined || this.removedInPass <= SLICE_AFTER_NODES) {
          resolver.release(current.id);
        } else {
          const dispose = resolver.retire(current.id);
          if (dispose !== null) {
            this.graph.teardown.add(dispose);
          }
        }
      }
      const ref = this.refs.get(current);
      if (ref !== undefined) {
        this.refs.delete(current);
        ref(null);
      }
      // Before graph.removeNode, so a modifier's teardown still sees an
      // intact node and its bindings.
      const modifiers = this.modifiers.get(current);
      if (modifiers !== undefined) {
        this.modifiers.delete(current);
        modifiers.detach();
      }
      // An animation outliving its node is the same leak a modifier
      // would be: the driver holds the cell, the cell holds the node.
      if (current.transitions !== null) {
        current.transitions.release();
        current.transitions = null;
      }
      for (let child = current.firstChild; child !== null; child = child.nextSibling) {
        stack.push(child);
      }
    }
    this.graph.removeNode(node, this.removedInPass > SLICE_AFTER_NODES);
  }

  /**
   * Hands the node to a `ref` callback once, and again only when the
   * callback identity changes. Removal calls the current one with null.
   */
  private reconcileRef(node: UiNode, value: unknown): void {
    const previous = this.refs.get(node);
    if (typeof value !== 'function') {
      if (previous !== undefined) {
        this.refs.delete(node);
        previous(null);
      }
      return;
    }
    const ref = value as UiNodeRef;
    if (previous === ref) {
      return;
    }
    if (previous !== undefined) {
      previous(null);
    }
    this.refs.set(node, ref);
    ref(node);
  }

  /**
   * Finds an existing child that should host a definition.
   *
   * Keyed definitions match by the id derived from the key, which is a
   * map lookup and needs no search. Unkeyed definitions match the first
   * unmatched child with the same type that was not made for a key,
   * searched for from the pass's cursor rather than from the head of the
   * list.
   */
  private matchNode(
    parent: UiNode,
    definition: UiElement,
    unkeyed: UnkeyedMatchState,
    matched: Set<UiNode>
  ): UiNode | undefined {
    const key = this.elementKey(definition);
    if (key !== undefined) {
      const candidate = this.graph.getNode(keyedId(parent, key));
      if (candidate === undefined || candidate.parent !== parent || candidate.type !== definition.type) {
        return undefined;
      }
      if (matched.has(candidate)) {
        throw duplicateKey(key, parent);
      }
      return candidate;
    }

    const existing = unkeyed.existing;
    const type = definition.type;
    let cursors = unkeyed.cursors;
    if (cursors === null) {
      cursors = new Map<UiNodeType, number>();
      unkeyed.cursors = cursors;
    }

    // Walk this type's cursor to the first entry that could answer for
    // it, dropping everything passed over on the way. All three grounds
    // for dropping an entry are settled for the rest of the pass:
    //
    // Claimed. Nothing ever leaves `matched` within a pass and a
    // claimed entry is never returned twice, so an entry claimed now is
    // one every later search would skip anyway.
    //
    // Wrong type. This is the part worth pausing on, because it is only
    // permanent for a cursor that belongs to one type. A node's type is
    // fixed from the moment it is created, and a type change is a
    // different node replacing this one rather than this one changing,
    // so an entry that is not a T now will not be a T later either, and
    // no later definition of type T can want it. A cursor shared by
    // every type could make no such promise: the entry it stepped over
    // was merely the wrong type for the definition in hand, and the
    // next definition might be exactly the type it is.
    //
    // Made for a key. A node's id is fixed as well, and a keyed node
    // answers only for its key. An unkeyed definition that took one (a
    // `{banner && <box />}` arriving in front of a mapped list of boxes)
    // left the definition with that key to find its node claimed, and
    // the list failed with "Duplicate key" though no key was written
    // twice.
    //
    // What the cursor may not do is move past the entry it lands on. A
    // keyed definition can claim an entry anywhere in the list, so the
    // free entries a cursor has already reached must stay reachable;
    // the walk resumes here next time and re-tests this entry then.
    let index = cursors.get(type) ?? 0;
    while (
      index < existing.length &&
      (matched.has(existing[index]) || existing[index].type !== type || isKeyedChild(parent, existing[index]))
    ) {
      index++;
    }
    cursors.set(type, index);

    // The walk stopped either on an unclaimed, unkeyed entry of the right
    // type, which is the first such entry in the list and so the one
    // `find` over the whole array would have returned, or off the end.
    return index < existing.length ? existing[index] : undefined;
  }

  /**
   * Creates a runtime node for a new definition.
   *
   * The node id is derived from the parent and the definition
   * so that it stays stable across reconciles. The caller is
   * responsible for removing any stale node that already holds
   * the id.
   */
  /**
   * A page-scrollable view as it is built: page scrolled or not, by its
   * own `pageScroll`, else the nearest `pageScrollDefault` above it, else
   * `pageScrollByDefault`. Kept per element, so an element built again
   * unchanged is the same element and is not reconciled again.
   */
  private pageScrolled(element: UiElement): UiElement {
    const own = (element.props as { pageScroll?: boolean }).pageScroll;
    const on = own ?? this.pageScrollDefaultAbove() ?? pageScrollIsDefault();
    const kept = this.pageScrolledElements.get(element);
    if (kept !== undefined && kept.on === on) {
      return kept.element;
    }
    const built = pageScrollElement(element, on);
    this.pageScrolledElements.set(element, { on, element: built });
    return built;
  }

  /** The nearest `pageScrollDefault` above what is being built: through the nodes being built, then up the graph. */
  private pageScrollDefaultAbove(): boolean | undefined {
    const lineage = this.staging.lineage;
    for (let at = lineage.length - 1; at >= 0; at--) {
      const said = lineage[at]!.properties.get('pageScrollDefault');
      if (typeof said === 'boolean') {
        return said;
      }
    }
    for (let at = lineage[0]?.parent ?? null; at !== null; at = at.parent) {
      const said = at.properties.get('pageScrollDefault');
      if (typeof said === 'boolean') {
        return said;
      }
    }
    return undefined;
  }

  private createNode(parent: UiNode, definition: UiElement, id: string): UiNode {
    const node = this.graph.createNode(id, definition.type);
    noteImplicitNode(node, definition);
    try {
      this.reconcileProps(node, definition.props, parent, definition.source);
      this.reconcileChildren(node, definition.children);
      if (definition.props.staged === true) {
        this.staging.built(node);
      }
    } catch (error) {
      // A value refused partway through (a length that is not one): the
      // half-built node goes, or the next build of the same element
      // would find its id taken and fail on that instead.
      this.removeSubtree(node);
      throw error;
    }
    return node;
  }

  /**
   * The keyed children that can stay where they are: the longest run of
   * them whose old order is already their new order.
   *
   * The pass places children by moving each one in front of a cursor,
   * which is fine for a child moved towards the front and ruinous for
   * one moved to the back: everything it used to precede is moved in
   * front of it, one at a time. A lazy sheet keeping its rows in slots
   * moves the top row to the bottom on every row of a scroll down, so a
   * scroll down moved every row on screen while a scroll up moved one,
   * and the wheel lagged one way and not the other. Leaving this run
   * alone moves exactly the children that are out of order, the way a
   * keyed list diff does it everywhere else.
   *
   * Keyed elements only, matched as `matchNode` would match them. Others
   * are placed as before.
   */
  private inOrder(parent: UiNode, existing: readonly UiNode[], definitions: readonly UiChild[]): ReadonlySet<UiNode> {
    if (definitions.length < 3) {
      return NO_NODES;
    }
    const at = new Map<UiNode, number>();
    for (const [index, node] of existing.entries()) {
      at.set(node, index);
    }
    const nodes: UiNode[] = [];
    const positions: number[] = [];
    for (const definition of definitions) {
      if (isObservable(definition) || isComponentLikeElement(definition)) {
        continue;
      }
      const key = this.elementKey(definition);
      if (key === undefined) {
        continue;
      }
      const candidate = this.graph.getNode(keyedId(parent, key));
      const position = candidate === undefined ? undefined : at.get(candidate);
      if (candidate === undefined || position === undefined || candidate.type !== definition.type) {
        continue;
      }
      nodes.push(candidate);
      positions.push(position);
    }
    return new Set(longestIncreasing(positions).map(index => nodes[index]!));
  }

  /**
   * Positions a node immediately before the reference node.
   */
  private moveBefore(parent: UiNode, node: UiNode, reference: UiNode | null): boolean {
    if (node.parent !== parent) {
      this.graph.insertBefore(parent, node, reference);
      return true;
    }
    if (node === reference || node.nextSibling === reference) {
      return false;
    }
    this.graph.moveWithin(node, reference);
    return true;
  }

  /**
   * Reconciles declarative properties onto a runtime node.
   *
   * Plain values are written directly. RxJS Observables become
   * UiGraph bindings. Bindings are kept when the Observable
   * instance is unchanged and torn down when a property stops
   * being reactive.
   */
  /**
   * The properties each node's element declared last time, so a render
   * that stops declaring one takes it off the node.
   *
   * Only bindings used to be torn down that way. A plain value stayed:
   * a conditional that swapped `<scrollview padding={20}>` for a
   * `<scrollview>` reused the node and kept the padding, and an editor
   * switching from its source view back to its document came back
   * twenty pixels narrower. Only what the builder declared is tracked,
   * so what modifiers and the runtime write on a node is left alone.
   */
  private readonly declaredProps = new WeakMap<UiNode, Set<string>>();

  private reconcileProps(node: UiNode, props: UiProps, parent?: UiNode, source?: UiSourceLocation): void {
    // Installed before this pass writes anything, so a re-render that
    // both adds a transition and changes the value it covers animates
    // rather than jumping once and animating from then on. The prop is
    // read out of `props` directly because the loop below has not run
    // yet; it is skipped there, like `key`, `ref` and `modifiers`.
    try {
      this.reconcileTransitions(node, (props as Record<string, unknown>)[TRANSITION_PROP]);
    } catch (error) {
      throw atItsLine(error, source);
    }
    const present = new Set<string>();
    const presentEvents = new Set<string>();
    let declaredModifiers: unknown;
    let declaredRef: unknown;
    let hasRef = false;

    for (const [property, value] of Object.entries(props)) {
      if (property === KEY_PROP) {
        continue;
      }
      if (property === REF_PROP) {
        declaredRef = value;
        hasRef = true;
        continue;
      }
      if (property === MODIFIERS_PROP) {
        declaredModifiers = value;
        continue;
      }
      if (property === TRANSITION_PROP) {
        continue;
      }
      if (isEventProp(property, value)) {
        this.reconcileEventProp(node, property, value as UiEventListener, presentEvents);
        continue;
      }
      // No handler, as React takes `onClick={undefined}`: a handler that may be absent
      // (`onClick={onPress}`) leaves none, and one there before is taken off below.
      if ((value === undefined || value === null) && eventTypeForProp(property) !== undefined) {
        continue;
      }
      let known: boolean;
      try {
        known = this.knownProp(node, property, value, source);
        if (known) {
          this.assertValidValue(node, property, value);
        }
      } catch (error) {
        throw atItsLine(error, source);
      }
      if (!known) {
        continue;
      }
      present.add(property);
      // The graph indexes bindings by node and property, so this asks
      // it directly rather than copying the node's whole binding set
      // into a lookup table on every reconcile.
      const existingBinding = this.graph.getBindingForProperty(node, property as NodeProperty);
      if (this.isObservable(value)) {
        if (existingBinding !== undefined && existingBinding.observable === value) {
          continue;
        }
        if (existingBinding !== undefined) {
          this.graph.unbind(existingBinding);
        }
        this.graph.bind(node, property as NodeProperty, value, propertyEffects(property));
        continue;
      }
      if (existingBinding !== undefined) {
        this.graph.unbind(existingBinding);
      }
      this.graph.updateNodeProperty(node, property as NodeProperty, value, propertyEffects(property));
    }

    // Tear down what this render stopped declaring. Both lists are
    // materialised up front because unbinding mutates the indexes they
    // come from.
    for (const binding of this.graph.getBindingsForNode(node)) {
      if (!present.has(binding.property)) {
        this.graph.unbind(binding);
      }
    }

    for (const binding of this.graph.getEventBindingsForNode(node)) {
      if (!presentEvents.has(binding.type)) {
        this.graph.unbindEvent(node, binding);
      }
    }

    const previous = this.declaredProps.get(node);
    if (previous !== undefined) {
      for (const property of previous) {
        if (!present.has(property)) {
          this.graph.removeNodeProperty(node, property, propertyEffects(property));
        }
      }
    }
    this.declaredProps.set(node, present);

    if (node.environment === null && parent?.environment != null) {
      // A freshly built node is not in the tree yet — the builder
      // writes its props and builds its children before making the
      // edge — so what it inherits is not reachable from it. Seeding
      // it here, after the node's own provider props are written and
      // before its modifiers attach, is what makes `host.environment`
      // answer with the theme the node will actually be under rather
      // than with the default. `inheritEnvironment` recomputes at
      // attach and keeps this instance when it agrees, so nothing is
      // marked dirty twice.
      node.environment = this.graph.buildNodeEnvironment(node, parent);
    }

    // Handed over once the node has every prop written and the
    // environment it will be under, wherever `ref` sits among the
    // props: a ref that read the theme, as an overlay's placeholder
    // does, used to see the default on a node built this pass.
    if (hasRef) {
      this.reconcileRef(node, declaredRef);
    }

    this.reconcileModifiers(node, declaredModifiers);
  }

  /**
   * Attaches, updates and detaches the node's modifiers.
   *
   * Called once the declared props are written and before the
   * children are reconciled, so a modifier sees the element's own
   * values first. An element that stops declaring `modifiers` gets an
   * empty list, which detaches everything it had.
   */
  private reconcileModifiers(node: UiNode, declared: unknown): void {
    const existing = this.modifiers.get(node);
    if (declared === undefined) {
      if (existing !== undefined) {
        existing.detach();
        this.modifiers.delete(node);
      }
      return;
    }
    const list = assertModifierList(node, declared);
    const set =
      existing ??
      new UiModifierSet(
        node,
        this.graph,
        this.dispatcher,
        this.layout,
        this.focus,
        this.modifierEnvironment,
        this.animations,
        this.sharedElements
      );
    if (existing === undefined) {
      this.modifiers.set(node, set);
    }
    set.reconcile(list);
  }

  /**
   * Installs, updates or removes the node's transitions.
   *
   * An element that stops declaring `transition` loses it entirely,
   * cancelling whatever was in flight — the same rule `modifiers`
   * follows, and the same reason: what an element declares this render
   * is the whole truth about it.
   */
  private reconcileTransitions(node: UiNode, declared: unknown): void {
    if (declared === undefined) {
      if (node.transitions !== null) {
        node.transitions.release();
        node.transitions = null;
      }
      return;
    }
    const specs = assertTransitionMap(node.id, declared, name => findPropertyDefinition(name) !== undefined);
    const driver = this.animations;
    if (driver === undefined) {
      // Validated but not driven: a headless build writes final values.
      this.warnMissingAnimations();
      return;
    }
    let transitions = node.transitions;
    if (transitions === null) {
      transitions = new NodeTransitions(node, this.graph, driver);
      node.transitions = transitions;
    }
    (transitions as NodeTransitions).setSpecs(specs as ReadonlyMap<string, UiTransitionSpec | UiTransitionChoice>);
  }

  private warnMissingAnimations(): void {
    if (this.warnedAboutAnimations) {
      return;
    }
    this.warnedAboutAnimations = true;
    console.warn(
      `An element declared a 'transition', but the UiGraphBuilder was constructed without an animation driver. ` +
        `Values are written directly. Construct it with { animations }, as the runtime does.`
    );
  }

  /** The modifiers attached to a node, for the inspector and for tests. */
  modifiersFor(node: UiNode): UiModifierSet | undefined {
    return this.modifiers.get(node);
  }

  /**
   * Where the element a node was last reconciled from was written, for
   * the inspector and for tools that edit the source. For a component's
   * anchor it is where the component was used, so walking up from a
   * node gives the line that made it and then each place it was used.
   *
   * Read off the definition the builder already keeps for each node
   * rather than stored on the node, so it costs a tree nothing when no
   * element carries one, which is every element in production.
   */
  sourceOf(node: UiNode): UiSourceLocation | undefined {
    return this.reconciledFrom.get(node)?.source;
  }

  /**
   * Whether a prop is one something reads; an unknown one is left off the
   * node, said once a name, and kept for the inspector (`unknownPropsOf`).
   *
   * Every property layout, paint, input or the environment consults is
   * registered in UiProperties, so a name outside the registry is a
   * typo (`widht`) or a prop meant for a component rather than an
   * element (`borders`, the modifier's name). It threw: under a
   * component's Observable children (`show`, a list) the throw went to
   * RxJS as an unhandled error, and the element was not drawn with all it
   * held while the rest of the screen was, with nothing on the screen to
   * say why. The element is drawn as written without it now, as a radius
   * no step has is drawn square. An event prop that is not a function
   * still throws: it is a handler written wrong, not a name.
   */
  private knownProp(node: UiNode, property: string, value: unknown, source: UiSourceLocation | undefined): boolean {
    if (findPropertyDefinition(property) !== undefined) {
      return true;
    }
    if (eventTypeForProp(property) !== undefined) {
      throw new Error(
        `Event prop '${property}' on node '${node.id}' must be a function, got ${describeValueType(value)}.`
      );
    }
    warnUnknownProp(node.type, property, source);
    return false;
  }

  /**
   * The props an element was written with that no element reads, each with
   * the registered name it is closest to: left off its node as it was
   * built (`knownProp`). Empty for a component's anchor, whose props are
   * the component's inputs.
   */
  unknownPropsOf(node: UiNode): readonly UiUnknownProp[] {
    const definition = this.reconciledFrom.get(node);
    if (definition === undefined || ('kind' in definition && definition.kind === 'component')) {
      return [];
    }
    const unknown: UiUnknownProp[] = [];
    for (const property of Object.keys(definition.props ?? {})) {
      if (
        RESERVED_PROPS.has(property) ||
        findPropertyDefinition(property) !== undefined ||
        eventTypeForProp(property) !== undefined
      ) {
        continue;
      }
      const suggestion = closestPropertyName(property, [...knownPropertyNames(), ...knownEventPropNames()]);
      unknown.push(suggestion === undefined ? { name: property } : { name: property, suggestion });
    }
    return unknown;
  }

  /**
   * Rejects a value a registered property cannot hold.
   *
   * Only properties with a closed set of values declare a `validate`,
   * so this is one undefined check for the other ninety-odd. An
   * Observable is not checked here — its values arrive later, and a
   * bound value is the reader's to reject, as a bound length is
   * rejected at layout.
   */
  private assertValidValue(node: UiNode, property: string, value: unknown): void {
    const definition = findPropertyDefinition<unknown>(property);
    if (definition?.validate === undefined || this.isObservable(value)) {
      return;
    }
    const message = definition.validate(value);
    if (message !== undefined) {
      throw new Error(`Invalid '${property}' on node '${node.id}': ${message}`);
    }
  }

  /**
   * Binds one `on*` prop to the input dispatcher.
   *
   * An existing binding for the same event is kept when the handler
   * identity is unchanged, so re-reconciling a stable tree does not
   * churn listener registrations.
   */
  private reconcileEventProp(
    node: UiNode,
    property: string,
    handler: UiEventListener,
    presentEvents: Set<string>
  ): void {
    const type = eventTypeForProp(property);
    if (type === undefined) {
      throw new Error(
        `Unknown event prop '${property}' on node '${node.id}'. ` +
          `Expected one of: ${knownEventPropNames().join(', ')}.`
      );
    }
    presentEvents.add(type);

    const existing = this.graph.getEventBindingForType(node, type);
    if (existing !== undefined) {
      if (existing.listener === handler) {
        return;
      }
      this.graph.unbindEvent(node, existing);
    }

    if (this.dispatcher === undefined) {
      this.warnMissingDispatcher(property);
      return;
    }
    this.graph.bindEvent(node, new UiEventBinding(node, type, handler, this.dispatcher));
  }

  private warnMissingDispatcher(property: string): void {
    if (this.warnedAboutDispatcher) {
      return;
    }
    this.warnedAboutDispatcher = true;
    console.warn(
      `UiGraphBuilder received event prop '${property}' but was constructed without a dispatcher, ` +
        `so it and any further event props are ignored. Pass { dispatcher } to make the tree interactive.`
    );
  }

  /**
   * Determines whether a prop's value is an Observable to bind.
   *
   * The shared structural check rather than `instanceof Observable`,
   * for the reason `isObservable` in `UiElement.ts` already gives for
   * children: an application whose bundle holds a second copy of rxjs
   * produces observables that fail an `instanceof` against this one.
   * Children were structural and props were not, so an app-authored
   * `combineLatest` reached a child correctly and reached a prop as a
   * plain object, which is written once and never updates. It fails
   * silently, which is what makes it worth a named method: nothing
   * warns, nothing throws, and the element simply has no text.
   */
  private isObservable(value: unknown): value is Observable<unknown> {
    return isObservable(value);
  }

  /** Whether a child would fall back to its position for identity. */
  private isIndexKeyed(child: UiChild): boolean {
    if (isObservable(child)) {
      return true;
    }
    if (isComponentLikeElement(child)) {
      return child.key === undefined || child.key === null;
    }
    return this.elementKey(child) === undefined;
  }

  /**
   * The reconciliation key of a definition, if any.
   */
  private elementKey(definition: UiElement): string | undefined {
    const key = definition.props[KEY_PROP];
    if (key === undefined || key === null) {
      return undefined;
    }
    return String(key);
  }

  /**
   * Collects the current children of a node in tree order.
   */
  private collectChildren(parent: UiNode): UiNode[] {
    const children: UiNode[] = [];
    for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
      children.push(child);
    }
    return children;
  }

  /**
   * Generates a stable runtime node id.
   *
   * Keyed nodes use `parent:key`. Unkeyed nodes use their
   * position within the parent, which stays stable as long as
   * the surrounding structure does not reorder. The two never spell the
   * same id: see `keySegment`.
   */
  private createNodeId(parent: UiNode, definition: UiElement, index: number): string {
    const key = this.elementKey(definition);
    if (key !== undefined) {
      return keyedId(parent, key);
    }
    return `${parent.id}:${index}`;
  }

  /** An id for an unkeyed child whose own position names a sibling: the first position from `from` that names nothing. */
  private freePositionId(parent: UiNode, from: number): string {
    for (let position = from; ; position++) {
      const id = `${parent.id}:${position}`;
      if (!this.graph.hasNode(id)) {
        return id;
      }
    }
  }

  /**
   * Generates a stable id for an observable-child fragment anchor.
   */
  private createFragmentId(parent: UiNode, index: number): string {
    return `${parent.id}:fragment:${index}`;
  }

  /**
   * Generates a stable id for a component's fragment anchor.
   *
   * Keyed components use their key, so a component keeps its instance
   * across reorders. Unkeyed components fall back to position, which
   * is stable only while the surrounding structure does not reorder —
   * the same trade-off unkeyed elements make. A key that is a number is
   * not that position: see `keySegment`.
   */
  private createComponentAnchorId(parent: UiNode, element: ComponentLikeElement, index: number): string {
    const segment = element.key === undefined || element.key === null ? String(index) : keySegment(String(element.key));
    return `${parent.id}:component:${segment}`;
  }
}

const NO_NODES: ReadonlySet<UiNode> = new Set();

/**
 * The indices of a longest strictly increasing run in `values`, in order.
 *
 * Patience sorting: each value goes on the leftmost pile whose top is not
 * smaller, and a back-link to the pile before recovers the run.
 */
function longestIncreasing(values: readonly number[]): number[] {
  const tops: number[] = [];
  // Filled in order, one entry an index, so it is never holey.
  const previous: number[] = [];
  for (let index = 0; index < values.length; index++) {
    const value = values[index]!;
    let low = 0;
    let high = tops.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (values[tops[middle]!]! < value) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    previous[index] = low > 0 ? tops[low - 1]! : -1;
    tops[low] = index;
  }
  const run: number[] = [];
  for (let index = tops.length > 0 ? tops[tops.length - 1]! : -1; index !== -1; index = previous[index]!) {
    run.push(index);
  }
  return run.reverse();
}

/**
 * A key as one segment of a node id, which joins segments with colons.
 *
 * A key holding a colon would otherwise read as more than one segment,
 * and could spell another node's id: a row keyed `a:0` beside a row
 * keyed `a` whose first child is `a:0` again, which threw "already used
 * outside parent" for a list keyed by ids (a layers panel's). Escaped,
 * a key is one segment whatever it holds, and a key with no colon in it
 * is unchanged.
 *
 * A key may not spell a segment the builder writes for itself either: a
 * number, which names an unkeyed child by its position, or `fragment` or
 * `component`, which begin an anchor's id. Such a key is written `%k1`.
 * Before, `key={1}` and the unkeyed child at index 1 were both
 * `parent:1`, so a list keyed by number (`items.map(item => <box
 * key={item.id} />)`) beside an unkeyed sibling took that sibling's id,
 * and the sibling was removed as a stale holder of it: gone from the
 * screen, with nothing said. No other key can read `%k…`, since every
 * `%` a key holds is written `%25`.
 */
function keySegment(key: string): string {
  if (isBuilderSegment(key)) {
    return `%k${key}`;
  }
  return key.includes(':') || key.includes('%') ? key.replace(/%/g, '%25').replace(/:/g, '%3A') : key;
}

/** Whether a key reads as a segment the builder writes for itself: a position, or the start of an anchor's id. */
function isBuilderSegment(key: string): boolean {
  if (key === 'fragment' || key === 'component') {
    return true;
  }
  return key.length > 0 && allDigits(key, 0);
}

function allDigits(text: string, from: number): boolean {
  for (let at = from; at < text.length; at++) {
    const code = text.charCodeAt(at);
    if (code < 48 || code > 57) {
      return false;
    }
  }
  return true;
}

/** The id of the child of `parent` with this key. */
function keyedId(parent: UiNode, key: string): string {
  return `${parent.id}:${keySegment(key)}`;
}

/**
 * Whether the builder made this child of `parent` for a key or as an
 * anchor: its id is the parent's and a segment that is not a position. A
 * child with an id from elsewhere (a node made by hand) is not.
 */
function isKeyedChild(parent: UiNode, node: UiNode): boolean {
  const id = node.id;
  const colon = parent.id.length;
  if (id.length <= colon + 1 || id.charCodeAt(colon) !== 58 || !id.startsWith(parent.id)) {
    return false;
  }
  return !allDigits(id, colon + 1);
}

/**
 * Two children of one parent with the same key. Thrown, not warned of:
 * one node cannot be both, and to build either is to drop the other.
 */
function duplicateKey(key: string, parent: UiNode): Error {
  // A plain array among the children (items.map(…)) is flattened into them, so two lists side by side
  // keyed by index claim the same keys: React keeps each array's keys apart, Gesso does not.
  return new Error(
    `Duplicate key '${key}' in parent '${parent.id}': two of its children claim it. A parent's children share ` +
      "one set of keys, lists side by side included (React keeps each list's apart): key each list apart, " +
      'such as `a${i}` and `b${i}`, or give each list a column of its own.'
  );
}

/** A child that draws nothing: null, undefined or a boolean, from plain script. */
function isNothing(child: unknown): boolean {
  return child === null || child === undefined || typeof child === 'boolean';
}
