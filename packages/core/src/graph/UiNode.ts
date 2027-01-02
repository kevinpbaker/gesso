import type { AnimatedCell } from '../animation/UiAnimation';
import { DirtyFlags } from './DirtyFlags';
import { type UiNodeType } from './UiNodeType';
import type { UiEnvironment } from '../environment/UiEnvironment';
import type { UiTransitionSpec } from '../animation/UiTransition';
import type { DecorationShape } from '../rendering/Decorations';

export type NodeId = string;
export type NodeProperty = string;

/** One modifier's write of one property. `order` is its position in the list. */
export interface UiPropertyOverride {
  readonly source: symbol;
  /** The modifier kind's name, for the conflict warning and the inspector. */
  readonly name: string;
  /** Its kind's `composes`: writers that share one are not in conflict. */
  readonly composes?: symbol;
  order: number;
  value: unknown;
  /**
   * Drawn at once, past any transition the node declares, and taken
   * away at once too: a design tool's preview of a value being chosen,
   * which has to keep up with the drag that chooses it.
   */
  readonly snap?: boolean;
}

/**
 * The cascade for one overridden property: the element's own value,
 * and the modifier writes stacked on top of it in list order.
 */
export interface UiPropertyOverrides {
  /** What the element declared. Absent means it declared nothing. */
  declared: { present: boolean; value: unknown };
  /** Ordered by `order`; the last one wins. */
  entries: UiPropertyOverride[];
}

/**
 * The transitions an element declared, as the graph sees them.
 *
 * Structural rather than the class itself so that `UiNode` — which
 * every part of the engine imports — does not pull in the animation
 * module. `UiPropertyTransitions.ts` holds the implementation and the
 * argument for where it sits.
 */
export interface UiNodeTransitions {
  /** Takes over a write by animating towards it, or declines it. */
  write(property: NodeProperty, value: unknown, flags: DirtyFlags): boolean;
  /** Takes over a property's removal by animating to none (a colour to transparent), or declines it. */
  remove(property: NodeProperty, flags: DirtyFlags): boolean;
  /** Stops animating one property, leaving it where it stands, for a write that is drawn at once. */
  cancel(property: NodeProperty): void;
  /** What the element declares, by property, as written: a name stays a name. For a tool that reads it. */
  readonly declared: ReadonlyMap<NodeProperty, UiTransitionSpec>;
  /** Cancels everything, for a node leaving the tree. */
  release(): void;
  /** The cell a property animates through, once it has animated; for a reader asking whether it moves. */
  cellOf(property: NodeProperty): AnimatedCell<unknown> | undefined;
}

/**
 * What a held subtree is waiting to do: the marks its descendants were
 * given while it was held, and the environment its descendants are to
 * take again when it is let go. See `UiGraph.hold`.
 */
export interface UiHold {
  readonly pending: Map<UiNode, DirtyFlags>;
  /** The inherited-property flags a rebuild of the subtree's environment is owed, or None. */
  environment: DirtyFlags;
}

export class UiNode {
  constructor(
    public readonly id: NodeId,
    public readonly type: UiNodeType
  ) {}

  public parent: UiNode | null = null;

  public firstChild: UiNode | null = null;
  public lastChild: UiNode | null = null;

  /**
   * Bumped whenever this node's children are inserted, moved or
   * removed — never when a child merely changes size.
   *
   * It is the difference between "this node reordered" and "the node
   * above it grew", which look identical to anything watching boxes
   * and want opposite behaviour from a layout animation. Every change
   * to the child list goes through `appendChild`, `insertBefore` or
   * `detachNode`, so one counter here is exact and costs a comparison
   * rather than a walk of the sibling list.
   */
  public childOrderVersion = 0;

  /**
   * Bumped when a child is moved among its siblings (`UiGraph.moveWithin`),
   * and at no other time. A child added or taken away changes the list
   * and leaves the others in the order they were in, so which of them is
   * drawn over which changes with this alone: what a layout asks before
   * it notes where each child was drawn (`LayoutEngine.layoutForFrame`).
   */
  public childMoveVersion = 0;

  public previousSibling: UiNode | null = null;
  public nextSibling: UiNode | null = null;

  public dirtyFlags: DirtyFlags = DirtyFlags.None;

  /**
   * Runtime values for this node.
   * Examples:
   *   text     → "Hello"
   *   opacity  → 0.5
   *   visible  → true
   *   width    → 200
   *
   * Read it directly; write it through `setProperty` and
   * `removeProperty`, which count the change in `propertyVersion`.
   */
  public readonly properties = new Map<NodeProperty, unknown>();

  /**
   * Counts writes to `properties`.
   *
   * Lets something derived from a node's own properties tell that it
   * is still right without reading them again. The layout engine
   * resolves forty of them into each record, and on a full pass over a
   * tree where nothing changed that reading was most of a sixth of the
   * pass. A counter is exact where a dirty flag is not: flags are
   * cleared by whichever pass runs next, and a record is resolved by
   * whichever pass reaches it.
   */
  public propertyVersion = 0;

  /**
   * Counts the times the graph marked this node dirty, whatever for.
   *
   * Dirty flags say what kind of change a node had, not how many nor
   * from whom: a caret's blink and a colour written on the same frame
   * are both `Paint`. Something that knows how many of a node's marks
   * were its own (`EditableTextModel.caretMarks`) can tell from this
   * that the node had no others.
   */
  public dirtyMarks = 0;

  /**
   * Values a modifier has written over the element's own.
   *
   * Null until the first modifier writes, so a tree without modifiers
   * pays one field read per property write and nothing else. See
   * `UiPropertyOverrides.ts` for how the effective value is resolved.
   */
  public overrides: Map<NodeProperty, UiPropertyOverrides> | null = null;

  /**
   * The scoped environment this node reads inherited values from.
   *
   * Null means the node uses the default environment values. The
   * environment is assigned by the graph builder when a node or an
   * ancestor provides environment values.
   */
  public environment: UiEnvironment | null = null;
  /** The parent's environment `environment` was last built from; null when it has not been. */
  public environmentBase: UiEnvironment | null = null;

  /**
   * Shapes the node's modifiers put in its own paint pass, merged in
   * modifier order.
   *
   * Null until a modifier decorates, so the cost to an undecorated
   * node is the one null check each renderer already makes per node,
   * and a tree of ten thousand plain boxes pays nothing. Written only
   * through `UiModifierHost.decorate`; see `rendering/Decorations.ts`
   * for what a shape means and where it lands.
   */
  public decorations: readonly DecorationShape[] | null = null;

  /**
   * How this node's properties get from one value to the next.
   *
   * Null until the element declares a `transition`, so the cost to a
   * tree without one is a field read on the property write path — the
   * same shape, and the same argument, as `overrides` above.
   */
  public transitions: UiNodeTransitions | null = null;

  /**
   * Set on a node whose subtree is held (see `UiGraph.hold`): what its
   * descendants were marked dirty with while it was, to be marked again
   * when it is let go. Null on every node that holds nothing.
   */
  public hold: UiHold | null = null;

  /**
   * The held node this one is inside, or null. Kept on every descendant
   * of a held node, so a mark finds out it is to wait with one field
   * read rather than a walk up the tree.
   */
  public heldBy: UiNode | null = null;

  hasChildren(): boolean {
    return this.firstChild !== null;
  }

  isDirty(): boolean {
    return this.dirtyFlags !== DirtyFlags.None;
  }

  getProperty<T>(property: NodeProperty): T | undefined {
    return this.properties.get(property) as T | undefined;
  }

  setProperty<T>(property: NodeProperty, value: T): void {
    this.properties.set(property, value);
    this.propertyVersion++;
  }

  /** Removes a property; whether it was there. */
  removeProperty(property: NodeProperty): boolean {
    if (!this.properties.delete(property)) {
      return false;
    }
    this.propertyVersion++;
    return true;
  }
}
