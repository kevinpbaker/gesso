import {
  boxUnder,
  grown,
  IDENTITY,
  multiply,
  pathBounds,
  type VectorBounds,
  type VectorClip,
  type VectorItem,
  type VectorMatrix,
  type VectorScene
} from './VectorScene';
import { rectPath } from './VectorContext';

/** A stretch of a tall drawing that goes on one page, from its top. */
export interface PageStretch {
  readonly top: number;
  readonly bottom: number;
}

/** A height that is better not cut through. `must` is a line of text or a picture; the rest give way when they have to. */
interface Span {
  readonly top: number;
  readonly bottom: number;
  readonly must: boolean;
}

/** The least of a page that is filled before a box is cut rather than moved whole to the next. */
const LEAST_FILLED = 0.4;

/**
 * Where to cut a tall drawing into pages of this height.
 *
 * Never through a line of text or a picture that fits on a page, and not
 * through a box or a painted node if the page above is not left mostly
 * empty by it. Read from what was drawn, so it needs nothing said in the
 * layout: a row with a border is a box, and moves whole.
 */
export function paginate(scene: VectorScene, height: number): PageStretch[] {
  const spans: Span[] = [];
  collect(scene.items, IDENTITY, height, spans);
  // The ground the whole drawing lies on asks for no page of its own, unless there is nothing on it.
  const inked = scene.items.filter(
    item => !(item.kind === 'path' && item.bounds.bottom - item.bounds.top >= scene.height - 1)
  );
  const end =
    inked.length === 0
      ? scene.height
      : Math.min(
          scene.height,
          inked.reduce((low, item) => Math.max(low, inkOf(item).bottom), 0)
        );
  const pages: PageStretch[] = [];
  let top = 0;
  while (top < end - 0.5 || pages.length === 0) {
    const limit = top + height;
    if (limit >= end) {
      // With what ground there is under the last of it: the drawing's own, which ends where the drawing does.
      pages.push({ top, bottom: Math.min(limit, scene.height) });
      break;
    }
    const moved = cutAbove(limit, spans);
    const kept =
      moved >= top + height * LEAST_FILLED
        ? moved
        : cutAbove(
            limit,
            spans.filter(span => span.must)
          );
    // A line taller than a page has nowhere better to be cut.
    const bottom = kept > top + 1 ? kept : limit;
    pages.push({ top, bottom });
    // What follows starts at the head of its page, without the gap that was above it.
    const next = spans.reduce((high, span) => (span.top >= bottom - 0.01 ? Math.min(high, span.top) : high), Infinity);
    top = Number.isFinite(next) ? Math.max(bottom, next) : bottom;
  }
  return pages;
}

/** The lowest place at or above `limit` that is inside none of the spans. */
function cutAbove(limit: number, spans: readonly Span[]): number {
  let cut = limit;
  for (let moved = true; moved;) {
    moved = false;
    for (const { top, bottom } of spans) {
      if (top < cut - 0.01 && bottom > cut + 0.01) {
        cut = top;
        moved = true;
      }
    }
  }
  return cut;
}

function collect(items: readonly VectorItem[], matrix: VectorMatrix, height: number, spans: Span[]): void {
  const add = ({ top, bottom }: VectorBounds, most: number, must: boolean): void => {
    if (bottom - top <= most && bottom > top) {
      spans.push({ top, bottom, must });
    }
  };
  const under = (b: VectorBounds): VectorBounds =>
    matrix === IDENTITY ? b : boxUnder(matrix, b.left, b.top, b.right - b.left, b.bottom - b.top);
  let clip: VectorClip | null = null;
  for (const item of items) {
    // A painted node draws inside a clip of its own size, and a card that cuts its children has one too.
    if (item.clip !== null && item.clip !== clip) {
      clip = item.clip;
      add(under(clip.bounds), height, false);
    }
    if (item.kind === 'text') {
      add(boxOfLine(item, matrix), height, true);
    } else if (item.kind === 'image') {
      add(under(item.bounds), height, true);
    } else if (item.kind === 'path') {
      add(under(inkOf(item)), height / 2, false);
    } else {
      collect(item.items, multiply(matrix, item.matrix), height, spans);
    }
  }
}

/** How far an item's ink reaches: `bounds` leaves room for ends and corners it may not have, and rows would overlap. */
function inkOf(item: VectorItem): VectorBounds {
  if (item.kind === 'text') {
    return boxOfLine(item, IDENTITY);
  }
  if (item.kind === 'path' && item.stroke !== null) {
    const { matrix, width } = item.stroke;
    return grown(
      pathBounds(item.path),
      (width / 2) * Math.max(Math.hypot(matrix[0], matrix[1]), Math.hypot(matrix[2], matrix[3]))
    );
  }
  return item.bounds;
}

/** A line of text as high as its letters are, which is less than the bounds it is given to be safe. */
function boxOfLine(item: VectorItem & { kind: 'text' }, matrix: VectorMatrix): VectorBounds {
  const { size } = item.style;
  return boxUnder(multiply(matrix, item.matrix), item.x, item.y - size * 0.8, 1, size * 1.02);
}

/**
 * The items of one stretch, moved to start at nothing. One that is all in
 * the stretch is drawn as it is; one that goes on past it is cut at its
 * ends; and one that belongs to another page is left out.
 */
export function stretchOf(scene: VectorScene, { top, bottom }: PageStretch): VectorItem {
  const window = { left: 0, top, right: scene.width, bottom };
  const cut: VectorClip = {
    parent: null,
    path: rectPath(window),
    rule: 'nonzero',
    bounds: window,
    rect: true
  };
  const items: VectorItem[] = [];
  /** Items cut one after another go in one group, which a file says once. */
  let across: VectorItem[] | null = null;
  for (const item of scene.items) {
    const box = inkOf(item);
    if (box.top >= top - 0.01 && box.bottom <= bottom + 0.01) {
      items.push(item);
      across = null;
    } else if (box.top < bottom && box.bottom > top) {
      if (across === null) {
        across = [];
        items.push({
          kind: 'group',
          items: across,
          matrix: IDENTITY,
          grayscale: 0,
          mask: null,
          clip: cut,
          alpha: 1,
          blend: 'normal',
          blur: 0,
          bounds: window
        });
      }
      across.push(item);
    }
  }
  return groupAt(items, [1, 0, 0, 1, 0, -top], { left: 0, top: 0, right: scene.width, bottom: bottom - top });
}

/** Items as one, moved and scaled into place. */
export function groupAt(items: readonly VectorItem[], matrix: VectorMatrix, bounds: VectorBounds): VectorItem {
  return {
    kind: 'group',
    items,
    matrix,
    grayscale: 0,
    mask: null,
    clip: null,
    alpha: 1,
    blend: 'normal',
    blur: 0,
    bounds
  };
}
