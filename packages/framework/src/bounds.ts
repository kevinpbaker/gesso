import { BehaviorSubject, type Observer, type Subscription } from 'rxjs';

import { defineModifier, type LayoutBox, type UiModifier, type UiModifierHost } from 'gesso-core';
import { InternalState } from './InternalState';

/** A box that has not been laid out yet: the value before the first frame. */
const NOWHERE: LayoutBox = { x: 0, y: 0, width: 0, height: 0 };

/**
 * A node's box, as a cell.
 *
 * `ctx.bounds()` hands one out and the modifier on it fills it, so the
 * arithmetic a pointer position needs starts from a value rather than
 * from `new BehaviorSubject<LayoutBox>({ x: 0, y: 0, width: 0, height: 0 })`
 * and a `measure(subject)` beside it. It is an ordinary cell: read it
 * with `.value` in a handler, bind it, or derive from it.
 *
 *   const track = ctx.bounds();
 *   <box modifiers={[track.modifier]} onPointerMove={e => at(e.x - track.value.x)} />
 *
 * **It reports a move, and only a move.** `measure` is built on
 * `LayoutNotifier`, which fires for every layout fact a node's listeners
 * could care about, and one of those is a scroll offset that changed
 * while the box stayed exactly where it was. A
 * cell that emitted for those would wake everything derived from it on
 * every frame of every scroll, for a box that did not move, which is
 * the defect this exists to avoid. So an equal box is dropped here,
 * where the comparison is four numbers, rather than by a
 * `distinctUntilChanged` at each of the places that read it.
 *
 * **It listens only while something subscribes.** A layout listener
 * costs a box read on every frame of every scroll, whatever it does
 * with the box. A cell read only with `.value`, in a pointer handler,
 * needs no listener: the read asks the layout for the box then. A long
 * worksheet with a cell like that on each of hundreds of regions spent
 * 3 to 5 ms of a scroll frame telling them all. A binding, a `computed`
 * or a `ctx.effect` subscribes, and from then on the cell is told of
 * every move as before.
 *
 * There is no `ctx.bounds(ref)`. A box is reported by a modifier, which
 * is how a node is reached from outside the layout engine everywhere
 * else in this framework, and a ref would be a second way of naming the
 * same node with nothing else built on it.
 */
export class BoundsCell extends InternalState<LayoutBox> {
  /** Put this on the element whose box the cell should hold. */
  readonly modifier: UiModifier<BoundsCell>;
  /** The node's host while the modifier is attached. */
  private host: UiModifierHost | null = null;
  /** Removes the layout listener while there is one. */
  private stopListening: (() => void) | null = null;
  private subscribers = 0;

  constructor() {
    super(NOWHERE);
    this.modifier = measureInto(this);
  }

  override get value(): LayoutBox {
    if (this.stopListening === null) {
      this.refresh();
    }
    return super.value;
  }

  override set value(next: LayoutBox) {
    this.next(next);
  }

  /** Writes a box, unless it is the one already held. */
  override next(box: LayoutBox): void {
    const held = super.getValue();
    if (held.x === box.x && held.y === box.y && held.width === box.width && held.height === box.height) {
      return;
    }
    super.next(box);
  }

  override subscribe(
    observerOrNext?: Partial<Observer<LayoutBox>> | ((value: LayoutBox) => void) | null
  ): Subscription {
    if (this.subscribers === 0) {
      // Up to date before the first value goes out, then told of moves.
      this.refresh();
    }
    this.subscribers++;
    const subscription = super.subscribe(observerOrNext ?? undefined);
    if (this.subscribers === 1) {
      this.listen();
    }
    subscription.add(() => {
      this.subscribers--;
      if (this.subscribers === 0) {
        this.stopListening?.();
        this.stopListening = null;
      }
    });
    return subscription;
  }

  /** @internal The modifier's attach. */
  attachTo(host: UiModifierHost): void {
    this.stopListening?.();
    this.stopListening = null;
    this.host = host;
    const box = host.layoutBox();
    if (box !== null) {
      this.next(box);
    }
    if (this.subscribers > 0) {
      this.listen();
    }
  }

  /** @internal The modifier's detach. The last box stays. */
  detachFrom(host: UiModifierHost): void {
    if (this.host !== host) {
      return;
    }
    this.stopListening?.();
    this.stopListening = null;
    this.host = null;
  }

  private listen(): void {
    if (this.host !== null && this.stopListening === null) {
      this.stopListening = this.host.onLayout(box => this.next(box));
    }
  }

  /**
   * Takes the node's box now, telling no one: it runs only with no
   * subscriber, or just before the first, so there is no one to tell,
   * and a read is not a write for `noteWrite` to count.
   */
  private refresh(): void {
    const box = this.host?.layoutBox();
    if (box === null || box === undefined) {
      return;
    }
    const held = super.getValue();
    if (held.x !== box.x || held.y !== box.y || held.width !== box.width || held.height !== box.height) {
      BehaviorSubject.prototype.next.call(this, box);
    }
  }
}

/** Which cell each attached `bounds` modifier fills; `detach` is told only the host. */
const cellOf = new WeakMap<UiModifierHost, BoundsCell>();

/** `measure` for a `BoundsCell`: it hands the cell its host, and the cell decides when to listen. */
const measureInto = defineModifier<BoundsCell>({
  name: 'bounds',
  attach(host, cell) {
    cellOf.set(host, cell);
    cell.attachTo(host);
  },
  detach(host) {
    cellOf.get(host)?.detachFrom(host);
    cellOf.delete(host);
  }
});

/**
 * A bounds cell outside a component, for a class component or a test.
 * Inside a function component `ctx.bounds()` is the same thing, and it
 * completes with the component.
 */
export function bounds(label?: string): BoundsCell {
  const cell = new BoundsCell();
  if (label !== undefined) {
    cell.label = label;
  }
  return cell;
}
