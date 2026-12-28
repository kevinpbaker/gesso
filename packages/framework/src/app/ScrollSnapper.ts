import { type UiNode } from 'gesso-core';
import { clockOf, isScrollContainer } from 'gesso-core/internal';

import type { AnimationService } from './AnimationService';
import type { SmoothScroller } from './SmoothScroller';

/**
 * How long a container's offset has to hold still before a scroll a
 * person made counts as over: the same wait `scrollPosition`'s
 * `onSettled` uses, long enough to bridge two wheel notches.
 */
export const SNAP_SETTLE_MS = 120;

/** How near the nearest snap point has to be for `'proximity'` to go to it, as a part of the container's size. */
const PROXIMITY = 1 / 3;

/** One snap point along an axis, in the container's pre-scroll coordinates, as layout records are. */
export interface SnapArea {
  readonly start: number;
  readonly size: number;
  readonly align: 'start' | 'center' | 'end';
}

/** What a snap along one axis is worked out from. */
export interface SnapAxis {
  readonly type: 'mandatory' | 'proximity';
  /** The container's box along the axis: where its scrollport starts, and its size. */
  readonly start: number;
  readonly size: number;
  /** Where it is scrolled to now, and the offsets it can be scrolled between (see `scrollBounds`). */
  readonly offset: number;
  readonly min: number;
  readonly max: number;
  /** Start and end are swapped: across, in right-to-left text. */
  readonly reversed: boolean;
  readonly areas: readonly SnapArea[];
}

/**
 * The offset a container should come to rest at, or null to leave it.
 *
 * Each area's offset is where the container is scrolled when the area
 * and the scrollport line up as the area asks: their starts together,
 * their centres, or their ends. An offset past either end of the range
 * is held at that end, as CSS holds one, so the last card of a carousel
 * that cannot reach the start is still a place to rest: at the end.
 */
export function snapOffset(axis: SnapAxis): number | null {
  let best: number | null = null;
  for (const area of axis.areas) {
    const align = axis.reversed && area.align !== 'center' ? (area.align === 'start' ? 'end' : 'start') : area.align;
    const wanted =
      align === 'start'
        ? area.start - axis.start
        : align === 'end'
          ? area.start + area.size - (axis.start + axis.size)
          : area.start + area.size / 2 - (axis.start + axis.size / 2);
    const offset = Math.min(Math.max(wanted, axis.min), axis.max);
    if (best === null || Math.abs(offset - axis.offset) < Math.abs(best - axis.offset)) {
      best = offset;
    }
  }
  if (best === null || best === axis.offset) {
    return null;
  }
  if (axis.type === 'proximity' && Math.abs(best - axis.offset) > axis.size * PROXIMITY) {
    return null;
  }
  return best;
}

/** What the snapper reads from the layout. */
export interface SnapLayout {
  /** The node's laid-out box, in pre-scroll coordinates; undefined when it is not laid out. */
  box(
    node: UiNode
  ): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } | undefined;
  /** Where the container is scrolled to, and between what, on an axis. */
  scroll(
    node: UiNode,
    axis: 'x' | 'y'
  ): { readonly offset: number; readonly min: number; readonly max: number } | undefined;
  readsRightToLeft(node: UiNode): boolean;
  /** Whether a person still holds the container: a finger on it, a pointer pressed in it, its scrollbar's thumb. */
  held(node: UiNode): boolean;
}

/**
 * Brings a container with a `scrollSnapType` to rest on a snap point
 * once a scroll a person made is over.
 *
 * Told by the runtime's scroll sink about every scroll the input layer
 * makes: the wheel, a finger and its fling, a scrollbar's thumb, a key.
 * Each one waits for the container to settle again, and the last wait
 * to run out glides it to the nearest snap point, through the same
 * smooth scroller a notched wheel uses. A wait that runs out while the
 * person still holds the container, or while a smooth scroll is still
 * on its way, waits again, so a finger resting mid-drag is never pulled
 * from under. The glide itself does not pass through the sink, so it
 * starts no wait of its own.
 */
export class ScrollSnapper {
  private readonly waiting = new Map<UiNode, () => void>();

  constructor(
    private readonly smooth: SmoothScroller,
    private readonly animations: AnimationService,
    private readonly layout: SnapLayout
  ) {}

  /** A person scrolled `node`: snap it once it settles, if it snaps. */
  scrolled(node: UiNode): void {
    if (node.getProperty('scrollSnapType') === undefined) {
      return;
    }
    this.waiting.get(node)?.();
    this.waiting.set(
      node,
      this.animations.after(SNAP_SETTLE_MS, () => this.settle(node), { clock: clockOf(node) })
    );
  }

  handleNodeRemoved(node: UiNode): void {
    this.waiting.get(node)?.();
    this.waiting.delete(node);
  }

  private settle(node: UiNode): void {
    this.waiting.delete(node);
    const type = node.getProperty('scrollSnapType') as 'mandatory' | 'proximity' | undefined;
    const box = this.layout.box(node);
    if (type === undefined || box === undefined) {
      return;
    }
    if (this.layout.held(node) || this.smooth.isScrolling(node)) {
      this.scrolled(node);
      return;
    }
    const areas = { x: [] as SnapArea[], y: [] as SnapArea[] };
    this.collect(node, areas);
    for (const axis of ['x', 'y'] as const) {
      const scroll = this.layout.scroll(node, axis);
      if (scroll === undefined || scroll.max - scroll.min <= 0) {
        continue;
      }
      const target = snapOffset({
        type,
        start: axis === 'x' ? box.x : box.y,
        size: axis === 'x' ? box.width : box.height,
        ...scroll,
        reversed: axis === 'x' && this.layout.readsRightToLeft(node),
        areas: areas[axis]
      });
      if (target !== null) {
        this.smooth.scrollBy(node, axis === 'x' ? 'scrollX' : 'scrollY', target - scroll.offset, scroll.offset);
      }
    }
  }

  /**
   * The snap points inside a container: the nodes under it that set
   * `scrollSnapAlign`, down to the next container that scrolls on its
   * own, whose snap points are its own.
   */
  private collect(container: UiNode, into: { x: SnapArea[]; y: SnapArea[] }): void {
    for (let child = container.firstChild; child !== null; child = child.nextSibling) {
      const align = child.getProperty('scrollSnapAlign') as SnapArea['align'] | undefined;
      const box = align === undefined ? undefined : this.layout.box(child);
      if (align !== undefined && box !== undefined) {
        into.x.push({ start: box.x, size: box.width, align });
        into.y.push({ start: box.y, size: box.height, align });
      }
      if (!isScrollContainer(child)) {
        this.collect(child, into);
      }
    }
  }
}
