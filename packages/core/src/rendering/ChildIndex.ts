import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import type { LayoutRecord } from '../layout/LayoutRecord';
import type { RenderChanges } from './RenderContext';

/** Fewer children than this are walked as before: the index costs more than it saves. */
const INDEX_MIN_CHILDREN = 32;

interface ChildLayout {
  recordFor(node: UiNode): LayoutRecord | undefined;
  readonly flowVersion?: number;
}

export interface IndexedChildren {
  /** Children in paint order, fragments expanded, those with a record only. */
  readonly children: readonly UiNode[];
  /** Position of each child in `children`. */
  readonly positions: ReadonlyMap<UiNode, number>;
  /** Each child's extent top and bottom, as the index was built. */
  readonly top: Float64Array;
  readonly bottom: Float64Array;
  /** Largest extent bottom of children 0..i. Non-decreasing. */
  readonly maxBottom: Float64Array;
  /** Smallest extent top of children i..n-1. Non-decreasing. */
  readonly minTop: Float64Array;
  /** The `paintOrder` array it was built from, or null for tree order. */
  readonly order: readonly UiNode[] | null;
}

export interface ChildIndexOptions {
  /**
   * Leaves a parent unindexed when a child has a `transform`, for a
   * renderer that culls a child where its transform draws it rather than
   * by its extent. A transform moves no box, so a child dirtied with one
   * drops its parent's index too.
   */
  readonly unindexTransformed?: boolean;
}

/**
 * Lets a culled walk, WebGPU's or Canvas2D's, visit only the children of
 * a long list that can reach the cull rectangle, instead of testing
 * every one.
 *
 * A node with many children keeps them in an array with a running
 * maximum of where each one's extent ends and a running minimum, from
 * the end, of where each one's starts, on the vertical axis. Two binary
 * searches find the first child that can reach the cull and the first
 * after it that cannot. Every child outside that range ends above the
 * cull or starts below it, so the walk would have culled it before doing
 * anything else. The range is exact for any order and tight for a list,
 * whose children are sorted. A parent with a lifted or sticky child (the
 * ones a walk acts on before its cull test, or culls somewhere other
 * than their extent) gets no index and is walked as before.
 *
 * An index is kept until it can be wrong: the layout writes a box
 * (`flowVersion` changes), or a frame dirties a node whose extent no
 * longer matches the one its parent's index holds (a shadow grows an
 * extent without a box written). A frame drawn without `changes`, or a
 * layout without `flowVersion`, gets no index at all: nothing says when
 * one would go stale. See `docs/perf/subtree-reuse.md` for the proof.
 */
export class ChildIndex {
  /** Children the index let builds skip since the renderer was made. For specs and benches. */
  skipped = 0;

  private indexes = new Map<UiNode, IndexedChildren | null>();
  private layout: ChildLayout | null = null;
  private flow = Number.NaN;
  /** Whether the frame being drawn reported its changes, so a stale index is caught. */
  private known = false;
  private readonly unindexTransformed: boolean;

  constructor(options: ChildIndexOptions = {}) {
    this.unindexTransformed = options.unindexTransformed ?? false;
  }

  /**
   * Called once per frame, before its builds, with what the frame
   * changed. An index whose dirtied child's extent moved is dropped.
   */
  observe(changes: RenderChanges | undefined, layout: ChildLayout): void {
    if (changes === undefined) {
      this.indexes.clear();
      this.known = false;
      return;
    }
    this.known = true;
    if (layout !== this.layout || this.indexes.size === 0) {
      return;
    }
    for (const [node] of changes.frame.entries()) {
      // Each ancestor's extent may have grown with the node's.
      for (let at: UiNode | null = node; at !== null;) {
        let parent: UiNode | null = at.parent;
        while (parent !== null && parent.type === UiNodeType.Fragment) {
          parent = parent.parent;
        }
        if (parent === null) {
          break;
        }
        const index = this.indexes.get(parent);
        if (index !== undefined && index !== null) {
          const position = index.positions.get(at);
          const rec = layout.recordFor(at);
          if (
            position === undefined ||
            rec === undefined ||
            (this.unindexTransformed && at.properties.get('transform') !== undefined) ||
            index.top[position] !== rec.extentMinY ||
            index.bottom[position] !== extentBottom(rec)
          ) {
            this.indexes.delete(parent);
          }
        }
        at = parent;
      }
    }
  }

  /**
   * Starts a build. Returns whether it may use the index: every index is
   * dropped when the layout wrote a box since the last build.
   */
  beginBuild(layout: ChildLayout): boolean {
    const flow = layout.flowVersion ?? Number.NaN;
    if (layout !== this.layout || flow !== this.flow) {
      this.indexes.clear();
      this.layout = layout;
      this.flow = flow;
    }
    return this.known && !Number.isNaN(flow);
  }

  /**
   * The child index of `node`, or null when it has too few children or
   * one the index cannot skip. Built on first use and kept until the
   * layout writes a box or a child's extent moves.
   */
  indexFor(node: UiNode, order: readonly UiNode[] | null, layout: ChildLayout): IndexedChildren | null {
    if (node.type === UiNodeType.Fragment) {
      // Its parent's index holds its children; one of its own `observe` would not check.
      return null;
    }
    const kept = this.indexes.get(node);
    if (kept !== undefined && (kept === null || kept.order === order)) {
      return kept;
    }
    const all: UiNode[] = [];
    if (order !== null) {
      all.push(...order);
    } else {
      expandChildren(node, all);
    }
    const index = all.length >= INDEX_MIN_CHILDREN ? buildIndex(all, order, layout, this.unindexTransformed) : null;
    this.indexes.set(node, index);
    return index;
  }
}

/**
 * Where a record's extent ends, summed as the cull tests sum it
 * (top plus height), so the index skips exactly what the test rejects.
 */
function extentBottom(rec: LayoutRecord): number {
  return rec.extentMinY + (rec.extentMaxY - rec.extentMinY);
}

function expandChildren(parent: UiNode, into: UiNode[]): void {
  for (let child = parent.firstChild; child !== null; child = child.nextSibling) {
    if (child.type === UiNodeType.Fragment) {
      expandChildren(child, into);
    } else {
      into.push(child);
    }
  }
}

function buildIndex(
  all: readonly UiNode[],
  order: readonly UiNode[] | null,
  layout: ChildLayout,
  unindexTransformed: boolean
): IndexedChildren | null {
  const children: UiNode[] = [];
  const records: LayoutRecord[] = [];
  for (const child of all) {
    const rec = layout.recordFor(child);
    if (rec === undefined) {
      // Never drawn; the walk returns before anything else.
      continue;
    }
    if (
      rec.lifted ||
      rec.sticky ||
      rec.stickyOffsetX !== 0 ||
      rec.stickyOffsetY !== 0 ||
      (unindexTransformed && child.properties.get('transform') !== undefined)
    ) {
      // Acted on before the cull test, or culled where its record is not.
      return null;
    }
    children.push(child);
    records.push(rec);
  }
  const n = children.length;
  const top = new Float64Array(n);
  const bottom = new Float64Array(n);
  const maxBottom = new Float64Array(n);
  const minTop = new Float64Array(n);
  const positions = new Map<UiNode, number>();
  let running = -Infinity;
  for (let i = 0; i < n; i++) {
    top[i] = records[i]!.extentMinY;
    bottom[i] = extentBottom(records[i]!);
    running = Math.max(running, bottom[i]!);
    maxBottom[i] = running;
    positions.set(children[i]!, i);
  }
  running = Infinity;
  for (let i = n - 1; i >= 0; i--) {
    running = Math.min(running, top[i]!);
    minTop[i] = running;
  }
  return { children, positions, top, bottom, maxBottom, minTop, order };
}

/**
 * The children of an index that can reach `[y, y + height)`, as
 * `[first, end)`: from the first whose running bottom passes `y` to the
 * first after it whose running top reaches `y + height`. Every child
 * outside it ends at or above the top or starts at or below the bottom,
 * so the cull test rejects it.
 */
export function indexRange(index: IndexedChildren, y: number, height: number): [number, number] {
  const n = index.children.length;
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (index.maxBottom[mid]! > y) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  const first = lo;
  const bottom = y + height;
  hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (index.minTop[mid]! >= bottom) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }
  return [first, lo];
}
