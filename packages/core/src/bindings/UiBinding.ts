import { Observable, Subscription } from 'rxjs';
import type { DirtyFlags } from '../graph/DirtyFlags';
import type { NodeId, NodeProperty, UiNode } from '../graph/UiNode';
import type { UiGraph } from '../graph/UiGraph';

export type BindingId = number;

export class UiBinding<T> {
  constructor(
    public readonly id: BindingId,
    public readonly node: UiNode,
    public readonly property: NodeProperty,
    public readonly observable: Observable<T>,
    graph: UiGraph,
    dirtyFlags: DirtyFlags
  ) {
    this.received = new BindingReceiver<T>(this, graph, dirtyFlags);
  }

  /**
   * The bound node's id.
   *
   * The binding holds the node itself so that an emission writes the
   * property without going back through the graph's id index — that
   * index is keyed by a concatenated path, and this runs on every
   * value a bound observable produces.
   */
  get nodeId(): NodeId {
    return this.node.id;
  }

  private subscription: Subscription | null = null;

  /** Told what the source says, and keeps the last of it. */
  private readonly received: BindingReceiver<T>;

  /**
   * Start listening to the Observable.
   */
  connect(): void {
    if (this.subscription !== null) {
      throw new Error(`Binding ${this.id} is already connected.`);
    }
    this.subscription = this.observable.subscribe(this.received);
  }

  /**
   * Stop listening to the Observable.
   */
  disconnect(): void {
    this.subscription?.unsubscribe();
    this.subscription = null;
  }

  /** Stops it reaching its node, which was removed; it is disconnected later, a slice at a time. */
  retire(): void {
    this.received.retired = true;
  }

  /**
   * Whether this binding is currently subscribed.
   */
  connected(): boolean {
    return this.subscription !== null;
  }

  /**
   * Most recently emitted value.
   */
  value(): T {
    return this.received.value;
  }

  /** How many values the source has produced since `connect`. */
  emissionCount(): number {
    return this.received.emissions;
  }

  /**
   * When the last value arrived, on the clock of the thread that owns
   * the graph, or null before the first one.
   */
  emittedAt(): number | null {
    return this.received.emissions === 0 ? null : this.received.emittedAt;
  }
}

/**
 * The observer a binding gives its source.
 *
 * One object, where two functions written in `connect` were two
 * closures and what they closed over for every bound property there is.
 */
class BindingReceiver<T> {
  /** Its node was removed: what it emits until it is disconnected (`UiTeardown`) is dropped. */
  retired = false;

  value!: T;

  /**
   * How many values the source has produced since this binding
   * connected, and when the last one arrived.
   *
   * Kept unconditionally rather than behind a devtools switch, because
   * the question they answer — "is this prop bound, to what, and is it
   * still emitting" — is asked *after* something has already gone
   * wrong, and a counter that only starts when the panel opens would
   * answer it about a different run. The cost is an increment and a
   * read of `turnNow`, against a write that already walks the override
   * cascade and marks a node dirty.
   *
   * `emittedAt` is on the emitting thread's clock, which is why the
   * node report sends an age rather than the reading itself: a panel
   * on another thread cannot subtract it from its own.
   */
  emissions = 0;
  emittedAt = 0;

  constructor(
    private readonly binding: UiBinding<T>,
    private readonly graph: UiGraph,
    private readonly dirtyFlags: DirtyFlags
  ) {}

  next(value: T): void {
    if (this.retired) {
      return;
    }
    this.value = value;
    this.emissions++;
    this.emittedAt = turnNow();
    this.graph.updateNodeProperty(this.binding.node, this.binding.property, value, this.dirtyFlags);
  }

  error(error: unknown): void {
    this.graph.handleBindingError(this.binding, error);
    this.binding.disconnect();
  }
}

function now(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now();
}

/** The clock as `turnNow` last read it, or -1 when it is to be read again. */
let turnTime = -1;

/**
 * The clock, read once per turn of the event loop.
 *
 * `performance.now()` per emission was 6% of a scrollbar drag through a
 * sheet: a window jump connects about five thousand bindings a frame and
 * each emits at once, so the clock was read eleven thousand times to
 * stamp the same frame. An age a panel reports is good to a turn, which
 * is a frame at worst, so the first emission of a turn reads the clock
 * and the rest share it.
 */
function turnNow(): number {
  if (turnTime < 0) {
    turnTime = now();
    queueMicrotask(forgetTurnTime);
  }
  return turnTime;
}

function forgetTurnTime(): void {
  turnTime = -1;
}
