import { BehaviorSubject, isObservable } from 'rxjs';

import { UiNodeType } from '../graph/UiNodeType';
import { percent, type UiTrackSize } from '../layout/UiLength';
import { defineModifier } from '../modifiers/UiModifier';
import type { UiModifierHost } from '../modifiers/UiModifierHost';
import { Box, Column, Grid, Row } from './UiComponents';
import { isUiElement, type UiChild, type UiElement } from './UiElement';
import type { Reactive } from './UiElementProps';

export type LazyAxis = 'column' | 'row';

export interface LazyListOptions {
  /**
   * Number of items now. A list whose data changes takes an
   * Observable: `LazyColumn` binds it through the `lazySource`
   * modifier, so the window learns the new count with the same
   * lifetime as the node and without the caller holding the window.
   */
  readonly count: Reactive<number>;
  /**
   * Expected extent of an item along the scroll axis, used for items
   * that have not been measured yet. The closer it is, the less the
   * scrollbar and offsets adjust as items come into view.
   */
  readonly estimatedExtent: number;
  /** Items mounted beyond each edge of the viewport. Default 3. */
  readonly overscan?: number;
  /**
   * Reuse an item's node for the item that takes its place, as a native
   * list recycles its cells: an item scrolling out of the window hands its
   * node, and its component, to the one scrolling in, which is given the
   * new index. Nothing is built or torn down as the list scrolls, only
   * updated, which is most of what a scroll through rows of many nodes
   * costs.
   *
   * \`key\` is not used: items are keyed by their slot. The component an
   * item renders must follow its inputs as they change, since one keeps
   * its instance from item to item.
   */
  readonly recycle?: boolean;
  /** Identity of an item, for reconciliation. Default: its index. */
  readonly key?: (index: number) => string | number;
  /**
   * Viewport extent assumed before the first layout, so the first
   * frame mounts a sensible number of items. Default 600.
   */
  readonly initialViewportExtent?: number;
  /**
   * Any value that changes when what an index *means* changes — a
   * sort, a filter, a page of data arriving. The mounted items are
   * re-rendered and their measurements dropped; the indices and their
   * keys do not move, so the rows are reconciled in place rather than
   * rebuilt.
   */
  readonly revision?: Reactive<unknown>;
  /**
   * Makes the list a **lazy grid**: every mounted row and the header
   * share one set of column tracks. Without it the list is a plain
   * column of wrapped items.
   */
  readonly grid?: LazyGridOptions;
}

/**
 * The tracks a lazy grid's rows share, and the header that shares them.
 *
 * The grid work left this here: a table whose virtualized
 * rows line up with its header needs the rows to be items of one grid,
 * because tracks cannot be sized across grids that cannot see each
 * other. So the scroll container holds a single Grid, and every row is
 * a `subgrid: 'columns'` item in it.
 */
export interface LazyGridOptions {
  /** The shared column tracks. */
  readonly columns: readonly UiTrackSize[];
  /** Space between the columns, in the header and in every row. */
  readonly columnGap?: number;
  /**
   * Drawn above the rows in the same tracks. Like a row it must be a
   * `Grid` with `subgrid: 'columns'`; unlike a row it is rendered once,
   * and `position: 'sticky'` on it holds it at the top while the rows
   * scroll under it.
   */
  readonly header?: UiChild;
}

export type LazyItemRenderer = (index: number) => UiChild;

/** What the host reports about the scroll container each frame. */
export interface VirtualViewport {
  /** Scroll offset along the list axis. */
  scroll: number;
  /** Visible extent along the list axis. */
  extent: number;
  /**
   * Content before the first item — a lazy grid's header. The window's
   * offsets are measured from the first item, so this is what makes
   * "which row is at the top of the viewport" the same question with a
   * header as without one. Zero by default.
   */
  lead?: number;
}

export interface VirtualItemMeasure {
  index: number;
  /** Outer extent of the mounted item along the axis. */
  extent: number;
}

export interface VirtualUpdate {
  /**
   * How far the scroll offset must move so that the first mounted item
   * stays where the user sees it, after measurements changed the size
   * of the content above it. Zero almost always.
   */
  scrollAdjust: number;
}

/** Marks an item wrapper with its index so the host can measure it. */
export const VIRTUAL_INDEX_PROP = 'virtualIndex';
/**
 * Marks a lazy grid's header, whose extent sits between the top of the
 * scrolled content and the first item — so the host can tell the window
 * how far the items start down the page.
 */
export const VIRTUAL_LEAD_PROP = 'virtualLead';
/** The window sits on the scroll container under this property. */
export const VIRTUAL_WINDOW_PROP = 'virtualWindow';

/**
 * The windowing behind LazyColumn / LazyRow.
 *
 * Only the items in the viewport plus an overscan band are mounted. The
 * rest is two spacer boxes whose extents come from an estimate per item,
 * corrected by the real extent of every item that has been measured, so
 * the total extent (and the scrollbar) settle toward the truth as the
 * user scrolls. Offsets are estimate × index plus the corrections
 * before that index, which a Fenwick tree sums in log time — so a frame
 * costs the same after scrolling through 100k measured rows as before
 * the first one was seen.
 *
 * Children are emitted through a BehaviorSubject and reconciled by the
 * graph builder like any observable child: item identity is the key,
 * and an item that stays in the window keeps its node.
 */
export class UiVirtualWindow {
  readonly axis: LazyAxis;
  readonly children$: BehaviorSubject<UiElement[]>;

  private count: number;
  private readonly estimate: number;
  private readonly overscan: number;
  private readonly recycle: boolean;
  /**
   * The slot each mounted item is keyed by, when recycling: an item keeps
   * its slot while it stays, and one leaving gives its slot to the next
   * one to come, whose element then matches the node it leaves behind.
   */
  private readonly slotOf = new Map<number, number>();
  private readonly freeSlots: number[] = [];
  private nextSlot = 0;
  private readonly keyOf: (index: number) => string | number;
  private readonly renderItem: LazyItemRenderer;
  private readonly grid: LazyGridOptions | undefined;

  private first = 0;
  private last = -1;
  private leadExtent = -1;
  private trailExtent = -1;
  private readonly measured = new Map<number, number>();
  /** An item a caller scrolled to before it was measured; see `holdInView`. */
  private held: number | null = null;
  /**
   * What covers the top of the viewport for the held item: a sticky
   * header the caller measured itself, which the host's own `lead` may
   * not count.
   */
  private heldLead = 0;
  /** Measured extent minus the estimate, per index; zero for one not measured. */
  private readonly corrections: CorrectionTree;
  /** Wrappers of the items currently mounted, so a row that stays is not re-rendered. */
  private readonly mountedItems = new Map<number, UiElement>();
  /**
   * The last viewport the host reported, so a count or a revision
   * arriving between frames recomputes the window against where the
   * list actually is rather than against the top of it.
   */
  private viewport: VirtualViewport;
  /** The last few content extents, and the viewport extent last seen; see `checkViewport`. */
  private readonly recentContentExtents: number[] = [];
  private lastViewportExtent = -1;
  private viewportLandedOnContent = 0;
  private warnedAboutViewport = false;

  constructor(axis: LazyAxis, options: LazyListOptions, renderItem: LazyItemRenderer) {
    const count = typeof options.count === 'number' ? options.count : 0;
    assertCount(count);
    if (!(options.estimatedExtent > 0)) {
      throw new Error(`LazyList estimatedExtent must be positive, got ${String(options.estimatedExtent)}.`);
    }
    this.axis = axis;
    this.count = count;
    this.estimate = options.estimatedExtent;
    this.corrections = new CorrectionTree(count);
    this.overscan = options.overscan ?? 3;
    this.recycle = options.recycle === true;
    this.keyOf = options.key ?? (index => index);
    this.renderItem = renderItem;
    this.grid = options.grid;
    this.children$ = new BehaviorSubject<UiElement[]>([]);
    this.viewport = { scroll: 0, extent: options.initialViewportExtent ?? 600 };
    this.update(this.viewport, []);
  }

  /** How many items the list has, mounted or not. */
  get length(): number {
    return this.count;
  }

  /**
   * A new item count.
   *
   * L5 shipped `count` as a plain number and left an observable one to
   * this tier, because a table whose rows change cannot invalidate its
   * window without it. Measurements past the new end are dropped — a
   * shorter list must not keep corrections for items it no longer has,
   * or its scrollbar would claim space that is not there.
   *
   * The mounted items are re-rendered as well. A different count is a
   * different list, so an item cached against index 1 may be a
   * different item now; keeping it would show stale content, and with a
   * key derived from the data it would collide with the row that took
   * its place.
   */
  setCount(count: number): void {
    assertCount(count);
    if (count === this.count) {
      return;
    }
    this.count = count;
    for (const [index, extent] of this.measured) {
      if (index >= count) {
        this.measured.delete(index);
        this.corrections.add(index, this.estimate - extent);
      }
    }
    this.corrections.resize(count, this.measured, this.estimate);
    this.mountedItems.clear();
    this.refresh();
  }

  /**
   * Re-renders the mounted items and forgets what they measured.
   *
   * For when the data behind the indices moved — a sort, a filter — so
   * the row at index 5 is a different row. Keys do not change, so the
   * rows are reconciled in place: the text of a cell is written, not a
   * node rebuilt.
   */
  invalidate(): void {
    this.measured.clear();
    this.corrections.clear();
    this.mountedItems.clear();
    this.refresh();
  }

  /** Indices currently mounted, inclusive; `last < first` when none. */
  get range(): { first: number; last: number } {
    return { first: this.first, last: this.last };
  }

  /** Offset of an item's leading edge from the start of the content. */
  offsetOf(index: number): number {
    // The corrections before an index are those of the list's indices
    // below it, so one past either end, or between two, is rounded into it.
    return index * this.estimate + this.corrections.before(clamp(Math.ceil(index), 0, this.count));
  }

  totalExtent(): number {
    return this.offsetOf(this.count);
  }

  extentOf(index: number): number {
    return this.measured.get(index) ?? this.estimate;
  }

  /** Whether an item's extent is its own, measured, rather than the estimate. */
  isMeasured(index: number): boolean {
    return this.measured.has(index);
  }

  /**
   * Keeps an item in view until it has been measured.
   *
   * A caller that scrolls to an item that is not mounted places it by
   * `offsetOf`, which goes by the estimate for every unmeasured item on
   * the way. When the real items are taller or shorter the jump lands
   * off by the difference, and the item it was for can end up outside
   * the viewport. Held, the item is brought back into view by the
   * correction the next update returns, once its own extent and those
   * around it are known, and then let go. `lead` is the extent of a
   * sticky header over the top of the viewport, which the item has to
   * clear.
   */
  holdInView(index: number, lead = 0): void {
    this.held = index >= 0 && index < this.count && !this.measured.has(index) ? index : null;
    this.heldLead = lead;
  }

  /**
   * Whether an item is held in view and not yet measured, so the host
   * has to run another frame to hand this the measurements. A jump that
   * mounts new items is otherwise the last frame until something else
   * happens, and the item it was for stays where the estimate put it.
   */
  get holding(): boolean {
    return this.held !== null;
  }

  /** The item whose span contains `offset`; clamped to the list. */
  indexAt(offset: number): number {
    if (this.count === 0) {
      return 0;
    }
    return Math.min(this.count - 1, this.corrections.lastAtOrBefore(offset, this.estimate));
  }

  /**
   * The correction that brings the held item inside the viewport, below
   * the header, from where anchoring alone would leave the scroll; the
   * held item is let go once it has been measured, when its place is
   * exact.
   */
  private keepHeldInView(viewport: VirtualViewport, header: number, anchored: number): number {
    const held = this.held!;
    if (held >= this.count) {
      this.held = null;
      return anchored;
    }
    const top = header + this.offsetOf(held);
    const bottom = top + this.extentOf(held);
    const at = viewport.scroll + anchored;
    let adjust = anchored;
    if (top < at + header) {
      adjust = top - header - viewport.scroll;
    } else if (bottom > at + viewport.extent) {
      adjust = bottom - viewport.extent - viewport.scroll;
    }
    if (this.measured.has(held)) {
      this.held = null;
    }
    return adjust;
  }

  /**
   * One step, run by the host each frame before layout: take the
   * measurements of mounted items, keep the first mounted item anchored,
   * recompute the window for the viewport, and emit children when the
   * window or the spacers changed.
   */
  update(viewport: VirtualViewport, measures: Iterable<VirtualItemMeasure>): VirtualUpdate {
    this.viewport = viewport;
    const anchorBefore = this.last >= this.first ? this.offsetOf(this.first) : 0;
    for (const measure of measures) {
      this.record(measure.index, measure.extent);
    }
    const anchorAfter = this.last >= this.first ? this.offsetOf(this.first) : 0;
    let scrollAdjust = anchorAfter - anchorBefore;

    const total = this.totalExtent();
    const header = viewport.lead ?? 0;
    if (this.held !== null) {
      scrollAdjust = this.keepHeldInView(viewport, Math.max(header, this.heldLead), scrollAdjust);
    }
    this.checkViewport(viewport.extent, total + header);
    const scrolled = clamp(viewport.scroll + scrollAdjust, 0, Math.max(0, total + header - viewport.extent));
    // Offsets are measured from the first item, so a header above them
    // shifts what the viewport is looking at by its own extent.
    const scroll = Math.max(0, scrolled - header);
    let first = 0;
    let last = -1;
    if (this.count > 0) {
      first = Math.max(0, this.indexAt(scroll) - this.overscan);
      last = Math.min(this.count - 1, this.indexAt(scroll + Math.max(0, viewport.extent)) + this.overscan);
    }
    const lead = first <= last ? this.offsetOf(first) : 0;
    const trail = first <= last ? total - this.offsetOf(last + 1) : total;
    if (first !== this.first || last !== this.last || lead !== this.leadExtent || trail !== this.trailExtent) {
      this.first = first;
      this.last = last;
      this.leadExtent = lead;
      this.trailExtent = trail;
      this.children$.next(this.buildChildren());
    }
    return { scrollAdjust };
  }

  /**
   * Warns, once, when the viewport is the content.
   *
   * A lazy list bounded by nothing takes the extent of its rows, and its
   * host then reports that extent back as the viewport: every row is in
   * view, every row is mounted, and nothing is virtualised. The list
   * looks right the whole time, because whatever holds it clips it; it
   * only gets slower with every row it gains. Found in Sluice, where a
   * wrapper box gave the feed's list the height of its rows and forty
   * posts a second re-laid and re-mirrored a thousand of them.
   *
   * The tell is the viewport moving with the content. The host reports
   * the extent it laid out last frame, so a viewport that is the content
   * lands on a content extent this window computed an update or two ago,
   * and lands on the next one when the content grows again. Two landings
   * are the signal: a viewport that changes for a real reason, a window
   * resized, hits one of those numbers only by coincidence, and not twice.
   */
  private checkViewport(extent: number, content: number): void {
    if (!this.warnedAboutViewport && extent !== this.lastViewportExtent) {
      // A viewport of nothing is a list not shown yet, or one with nothing in it: it lands on an empty content's zero and says nothing.
      if (extent > 0 && this.recentContentExtents.some(recent => Math.abs(recent - extent) < 0.5)) {
        this.viewportLandedOnContent++;
        if (this.viewportLandedOnContent >= 2) {
          this.warnedAboutViewport = true;
          const name = this.grid !== undefined ? 'LazyGrid' : this.axis === 'column' ? 'LazyColumn' : 'LazyRow';
          const size = this.axis === 'column' ? 'height' : 'width';
          const minimum = this.axis === 'column' ? 'minHeight' : 'minWidth';
          console.warn(
            `A ${name} of ${this.count} items has a viewport the size of its content (${Math.round(extent)}px), ` +
              `so every item is mounted and nothing is virtualised. The list is taking its items' ${size} ` +
              `rather than being bounded by what holds it: give it a definite ${size}, or, when a wrapper ` +
              `between it and a flex parent is the one growing, put ${minimum}: 0 on that wrapper.`
          );
        }
      }
      this.lastViewportExtent = extent;
    }
    if (this.recentContentExtents[this.recentContentExtents.length - 1] !== content) {
      this.recentContentExtents.push(content);
      if (this.recentContentExtents.length > 4) {
        this.recentContentExtents.shift();
      }
    }
  }

  /**
   * Recomputes the window against the last viewport and emits, whatever
   * the arithmetic says. The sentinels force the emission: the window
   * may land on exactly the same range while the items in it mean
   * something different.
   */
  private refresh(): void {
    this.first = 0;
    this.last = -1;
    this.leadExtent = -1;
    this.trailExtent = -1;
    this.update(this.viewport, []);
  }

  private record(index: number, extent: number): void {
    if (index < 0 || index >= this.count || !(extent >= 0)) {
      return;
    }
    const previous = this.measured.get(index);
    if (previous === extent) {
      return;
    }
    this.measured.set(index, extent);
    this.corrections.add(index, extent - (previous ?? this.estimate));
  }

  private buildChildren(): UiElement[] {
    if (this.recycle) {
      // Slots of the items leaving first, so those coming in take them.
      for (const [index, slot] of this.slotOf) {
        if (index < this.first || index > this.last) {
          this.slotOf.delete(index);
          this.freeSlots.push(slot);
        }
      }
      for (let index = this.first; index <= this.last; index++) {
        if (!this.slotOf.has(index)) {
          this.slotOf.set(index, this.freeSlots.pop() ?? this.nextSlot++);
        }
      }
    }
    const children: UiElement[] = [];
    if (this.grid?.header !== undefined) {
      children.push(markRow(this.grid.header, { key: 'lazy:header', [VIRTUAL_LEAD_PROP]: true }, 'The header of'));
    }
    children.push(this.spacer('lazy:lead', this.leadExtent));
    for (const index of this.mountedItems.keys()) {
      if (index < this.first || index > this.last) {
        this.mountedItems.delete(index);
      }
    }
    for (let index = this.first; index <= this.last; index++) {
      let wrapper = this.mountedItems.get(index);
      if (wrapper === undefined) {
        wrapper = this.wrap(index, this.renderItem(index));
        this.mountedItems.set(index, wrapper);
      }
      children.push(wrapper);
    }
    children.push(this.spacer('lazy:trail', this.trailExtent));
    if (this.grid === undefined) {
      return children;
    }
    // One Grid holds the header, the spacers and every mounted row, so
    // the tracks are sized across all of them at once. The scroll
    // container's only child; its rows are contiguous, which is why the
    // grid takes no row gap — the window's offsets assume it.
    return [
      Grid(
        {
          key: 'lazy:grid',
          columns: this.grid.columns,
          columnGap: this.grid.columnGap,
          rowGap: 0,
          autoFlow: 'row',
          width: percent(100),
          // As wide as the list, and no narrower than the tracks that
          // have a size of their own. A scroll container measures its
          // content by its children's boxes, and at a bare 100% this
          // grid's box was the viewport however far its tracks ran past
          // it, so columns wider than the list were clipped with
          // nothing to scroll to.
          minWidth: tracksMinimum(this.grid.columns, this.grid.columnGap ?? 0)
        },
        ...children
      )
    ];
  }

  private spacer(key: string, extent: number): UiElement {
    if (this.grid !== undefined) {
      // A spacer in a lazy grid is a grid item across every column, so
      // it occupies a whole row of its own rather than one cell.
      return Box({ key, height: extent, columnSpan: this.grid.columns.length });
    }
    return this.axis === 'column'
      ? Box({ key, height: extent, flexShrink: 0 })
      : Box({ key, width: extent, flexShrink: 0 });
  }

  /**
   * Marks an item so the host can find its index and measure it.
   *
   * A plain lazy list wraps the item in a flex container, so it
   * stretches across the list like a row in any column and its own
   * props are untouched. A lazy grid cannot: a row's cells have to be
   * items of the shared grid, so the row the renderer returns *is* the
   * wrapper, and the index is written onto it.
   */
  private wrap(index: number, item: UiChild): UiElement {
    const key = this.recycle ? `lazy:slot:${this.slotOf.get(index)!}` : `lazy:${String(this.keyOf(index))}`;
    // Staged: a row that takes long to build is built over several tasks, and not drawn half built.
    const props = { key, [VIRTUAL_INDEX_PROP]: index, staged: true };
    if (this.grid !== undefined) {
      return markRow(item, props, `Row ${index} of`);
    }
    return this.axis === 'column' ? Column({ ...props, flexShrink: 0 }, item) : Row({ ...props, flexShrink: 0 }, item);
  }
}

/**
 * The width a lazy grid's tracks need before any of them is given
 * free space: every fixed track, the floor of every `minmax`, and the
 * gaps between them.
 *
 * A track sized by its content (`auto`, or the minimum an `fr` track
 * takes from its cells) adds nothing here, because nothing is laid out
 * yet to ask; a percentage adds nothing either, being a share of the
 * very width this answers. So a table of fixed widths scrolls sideways
 * exactly as far as it is wide, and one of `fr` tracks still fits its
 * box, as it did.
 */
function tracksMinimum(columns: readonly UiTrackSize[], gap: number): number {
  let total = gap * Math.max(0, columns.length - 1);
  for (const track of columns) {
    if (typeof track === 'number') {
      total += track;
    } else if (track.unit === 'minmax' && typeof track.min === 'number') {
      total += track.min;
    }
  }
  return total;
}

/**
 * Copies the window's own props onto a row of a lazy grid.
 *
 * The row must be a `Grid` with `subgrid: 'columns'`, because that is
 * the only thing whose cells land in the tracks the header sized. The
 * check is here rather than in a comment: a row that is an ordinary
 * Row would line up by accident on the first frame and drift from the
 * header on the second.
 */
function markRow(row: UiChild, props: Record<string, unknown>, subject: string): UiElement {
  if (!isUiElement(row) || row.type !== UiNodeType.Grid || row.props.subgrid !== 'columns') {
    throw new Error(`${subject} a lazy grid must be a Grid with subgrid: 'columns', so its cells share the tracks.`);
  }
  return { ...row, props: { ...row.props, ...props } };
}

/**
 * The corrections behind a window's offsets, as a Fenwick tree.
 *
 * They were a sorted array once, walked from the start for every
 * offset. That was cheap while few rows were measured, but every row
 * scrolled past is measured, and the binary search for the row at the
 * top of the viewport asks for an offset at every step — so a frame
 * after scrolling through 10k rows of text walked tens of thousands of
 * corrections a few times over. The tree answers "the corrections
 * before this index" and "the last index at or before this offset" in
 * log time whatever has been measured.
 *
 * It is sized to a power of two at least the count and holds zero past
 * the count, so a list that grows within it moves nothing; one that
 * outgrows it, or shrinks to a quarter of it, is rebuilt from what was
 * measured. Both queries add the same nodes in the same order, so an
 * index `lastAtOrBefore` returns has exactly the offset `before` gives
 * it, not one an ulp away.
 */
class CorrectionTree {
  /** One-based: node `i` sums the corrections of indices `i - (i & -i)` up to `i - 1`. */
  private tree: Float64Array;
  /** The largest power of two that fits, where a descent starts. */
  private top: number;

  constructor(count: number) {
    this.tree = new Float64Array(capacityFor(count) + 1);
    this.top = this.tree.length - 1;
  }

  /** Adds `delta` to the correction at `index`. */
  add(index: number, delta: number): void {
    const size = this.tree.length - 1;
    for (let node = index + 1; node <= size; node += node & -node) {
      this.tree[node] += delta;
    }
  }

  /** Sum of the corrections of every index below `index`. */
  before(index: number): number {
    let sum = 0;
    let node = 0;
    for (let step = this.top; step > 0; step >>= 1) {
      if ((index & step) !== 0) {
        node += step;
        sum += this.tree[node];
      }
    }
    return sum;
  }

  /**
   * The last index whose offset — `index × estimate` plus the
   * corrections before it — is at or before `offset`; zero when none
   * is. Offsets never decrease along the list, since no extent is
   * negative, so one descent from the top of the tree finds it. The
   * answer may be past the count; the caller clamps it.
   */
  lastAtOrBefore(offset: number, estimate: number): number {
    let sum = 0;
    let node = 0;
    for (let step = this.top; step > 0; step >>= 1) {
      const next = node + step;
      const candidate = sum + this.tree[next];
      if (next * estimate + candidate <= offset) {
        node = next;
        sum = candidate;
      }
    }
    return node;
  }

  /**
   * Fits the tree to a new count, once the measurements past it are
   * gone. Within the capacity nothing moves; outside it the tree is
   * rebuilt from the measurements left.
   */
  resize(count: number, measured: ReadonlyMap<number, number>, estimate: number): void {
    const capacity = capacityFor(count);
    const size = this.tree.length - 1;
    if (capacity <= size && capacity * 4 > size) {
      return;
    }
    this.tree = new Float64Array(capacity + 1);
    this.top = capacity;
    for (const [index, extent] of measured) {
      this.tree[index + 1] = extent - estimate;
    }
    // The linear build: each node hands its sum to the one that covers it.
    for (let node = 1; node <= capacity; node++) {
      const parent = node + (node & -node);
      if (parent <= capacity) {
        this.tree[parent] += this.tree[node];
      }
    }
  }

  clear(): void {
    this.tree.fill(0);
  }
}

/** A power of two at least `count`, and at least one. */
function capacityFor(count: number): number {
  let capacity = 1;
  while (capacity < count) {
    capacity *= 2;
  }
  return capacity;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function assertCount(count: number): void {
  if (!(count >= 0) || !Number.isInteger(count)) {
    throw new Error(`LazyList count must be a non-negative integer, got ${String(count)}.`);
  }
}

/** What `lazySource` carries from a LazyColumn's props to its window. */
export interface LazySourceArgs {
  readonly window: UiVirtualWindow;
  readonly count: Reactive<number>;
  readonly revision?: Reactive<unknown>;
  /**
   * Makes the list a **lazy grid**: every mounted row and the header
   * share one set of column tracks. Without it the list is a plain
   * column of wrapped items.
   */
  readonly grid?: LazyGridOptions;
}

/**
 * The tracks a lazy grid's rows share, and the header that shares them.
 *
 * The grid work left this here: a table whose virtualized
 * rows line up with its header needs the rows to be items of one grid,
 * because tracks cannot be sized across grids that cannot see each
 * other. So the scroll container holds a single Grid, and every row is
 * a `subgrid: 'columns'` item in it.
 */
export interface LazyGridOptions {
  /** The shared column tracks. */
  readonly columns: readonly UiTrackSize[];
  /** Space between the columns, in the header and in every row. */
  readonly columnGap?: number;
  /**
   * Drawn above the rows in the same tracks. Like a row it must be a
   * `Grid` with `subgrid: 'columns'`; unlike a row it is rendered once,
   * and `position: 'sticky'` on it holds it at the top while the rows
   * scroll under it.
   */
  readonly header?: UiChild;
}

/**
 * Feeds a window the inputs that may change: the item count and the
 * revision of the data behind the indices.
 *
 * A modifier rather than a subscription taken in `LazyColumn`, because
 * a modifier's lifetime is exactly its node's — `own` releases the
 * subscription inside `removeSubtree`, before the node is gone — and
 * because attachment runs after the element's props and *before* its
 * children are reconciled, so a count that arrives with the tree is
 * already in the window when the first children are read from it.
 */
export const lazySource = defineModifier<LazySourceArgs>({
  name: 'lazySource',
  attach(host, args) {
    follow(host, args.count, value => args.window.setCount(value));
    if (args.revision !== undefined) {
      let first = true;
      follow(host, args.revision, () => {
        // The value the list was built with is not a change.
        if (first) {
          first = false;
          return;
        }
        args.window.invalidate();
      });
    }
  }
});

function follow<T>(host: UiModifierHost, source: Reactive<T>, apply: (value: T) => void): void {
  if (!isObservable(source)) {
    apply(source as T);
    return;
  }
  host.own(
    source.subscribe(value => {
      apply(value);
      host.requestFrame();
    })
  );
}
