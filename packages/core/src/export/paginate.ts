import {
  boxUnder,
  covers,
  grown,
  IDENTITY,
  intersect,
  invert,
  multiply,
  pathBounds,
  pathRect,
  PathStep,
  STEP_NUMBERS,
  transformPath,
  type VectorBounds,
  type VectorClip,
  type VectorGroupItem,
  type VectorItem,
  type VectorMatrix,
  type VectorPath,
  type VectorPathItem,
  type VectorScene
} from './VectorScene';
import { rectPath } from './VectorContext';

/**
 * A stretch of a tall drawing that goes on one page, from its top.
 *
 * Two stretches overlap where no level cut runs clear of every line, as
 * between two columns whose lines are at different heights. The lines the
 * cut runs through then go to the second page whole, and `held` and
 * `shown` say which those are.
 */
export interface PageStretch {
  readonly top: number;
  readonly bottom: number;
  /** A line or a picture from here down that goes on past `bottom` is left for the next page. Without it, none is. */
  readonly held?: number;
  /** What ends above here is on the page before, which this one overlaps. Without it, that is `top`. */
  readonly shown?: number;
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
 *
 * Everything drawn is on a page. A gap between two pages is left out, and
 * so is a plain piece of a box that runs through one.
 */
export function paginate(scene: VectorScene, height: number): PageStretch[] {
  const spans: Span[] = [];
  collect(scene.items, IDENTITY, height, spans);
  const inks: Ink[] = [];
  inksOf(scene.items, IDENTITY, inks);
  // The ground the whole drawing lies on asks for no page of its own, unless there is nothing on it.
  const above = inks.filter(ink => !isGround(ink, scene.height));
  const inked = above.length === 0 ? inks : above;
  const end =
    inked.length === 0
      ? scene.height
      : Math.min(
          scene.height,
          inked.reduce((low, ink) => Math.max(low, ink.box.bottom), 0)
        );
  const pages: PageStretch[] = [];
  let top = 0;
  /** How far down everything is on a page already, which is past `top` where two pages overlap. */
  let shown = 0;
  while (top < end - 0.5 || pages.length === 0) {
    const limit = top + height;
    const overlap = shown > top ? { shown } : {};
    if (limit >= end) {
      // With what ground there is under the last of it: the drawing's own, which ends where the drawing does.
      pages.push({ top, bottom: Math.min(limit, scene.height), ...overlap });
      break;
    }
    const must = spans.filter(span => span.must);
    const filled = top + height * LEAST_FILLED;
    const moved = cutAbove(limit, spans);
    const kept = moved >= filled && moved > shown ? moved : cutAbove(limit, must);
    // Where the first of the lines and pictures the page's end runs through starts: on this page, since each fits on one.
    const held = must.reduce(
      (high, span) => (span.top < limit - 0.01 && span.bottom > limit + 0.01 ? Math.min(high, span.top) : high),
      limit
    );
    // No level cut is clear of them until far up the page, or none at all. So each goes to the next page by itself.
    const apart = held < limit && (kept <= Math.max(top + 1, shown) || (kept < filled && held >= filled));
    const bottom = !apart && kept > Math.max(top + 1, shown) ? kept : limit;
    const isHere = ({ item, box }: Ink): boolean => {
      const whole = item.kind === 'text' || item.kind === 'image';
      if (box.top >= bottom - 0.01 || box.bottom <= shown + 0.01) {
        return false;
      }
      if (whole && box.top >= top - 0.01) {
        return !(apart && box.top >= held - 0.01 && box.bottom > limit + 0.01);
      }
      // Half a pixel of something is not worth a page, as at the end.
      return Math.min(box.bottom, bottom) - Math.max(box.top, top, shown) > 0.5;
    };
    if (inked.length > 0 && !inked.some(isHere)) {
      // Nothing but a gap: what comes after it starts here instead of on a page further on.
      const from = Math.min(bottom, held);
      top = inked.reduce(
        (high, { box }) => (box.bottom > from + 0.01 ? Math.min(high, Math.max(box.top, from)) : high),
        end
      );
      shown = Math.max(shown, top);
      continue;
    }
    pages.push({ top, bottom, ...(apart ? { held } : {}), ...overlap });
    if (apart) {
      top = held;
      shown = limit;
    } else {
      top = shown = nextTop(bottom, spans, inked);
    }
  }
  return pages;
}

/**
 * Where the page after a cut starts: at the head of what follows, without
 * the gap that was above it. Not if the gap has something in it that does
 * not look the same all the way down, such as the rest of a picture too
 * tall for one page, or the foot of a box.
 */
function nextTop(cut: number, spans: readonly Span[], inks: readonly Ink[]): number {
  let next = Infinity;
  for (const { top } of spans) {
    if (top >= cut - 0.01) {
      next = Math.min(next, top);
    }
  }
  for (const { box } of inks) {
    if (box.top >= cut - 0.01) {
      next = Math.min(next, box.top);
    }
  }
  return next > cut && Number.isFinite(next) && inks.every(ink => isPlain(ink, cut, next)) ? next : cut;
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
  let clip: VectorClip | null = null;
  for (const item of items) {
    // A painted node draws inside a clip of its own size, and a card that cuts its children has one too.
    if (item.clip !== null && item.clip !== clip) {
      clip = item.clip;
      add(under(matrix, clip.bounds), height, false);
    }
    if (item.kind === 'text') {
      add(boxOfLine(item, matrix), height, true);
    } else if (item.kind === 'image') {
      add(under(matrix, shownOf(item)), height, true);
    } else if (item.kind === 'path') {
      add(under(matrix, inkOf(item)), height / 2, false);
    } else {
      collect(item.items, multiply(matrix, item.matrix), height, spans);
    }
  }
}

/** One thing drawn, in the scene's own space however deep in groups it is. */
interface Ink {
  readonly item: VectorItem;
  readonly matrix: VectorMatrix;
  /** Where it shows. */
  readonly box: VectorBounds;
  /** The clips of the groups it is in, each under the matrix that group is drawn in. */
  readonly within: Within;
}

type Within = readonly { readonly clip: VectorClip; readonly matrix: VectorMatrix }[];

function inksOf(items: readonly VectorItem[], matrix: VectorMatrix, inks: Ink[], within: Within = []): void {
  for (const item of items) {
    if (isOpen(item)) {
      const { clip } = item;
      inksOf(item.items, multiply(matrix, item.matrix), inks, clip === null ? within : [...within, { clip, matrix }]);
    } else {
      const box = within.reduce(
        (seen, outer) => intersect(seen, under(outer.matrix, outer.clip.bounds)),
        under(matrix, shownOf(item))
      );
      inks.push({ item, matrix, box, within });
    }
  }
}

/** Whether a group only holds its items, so that some of them can go on one page and some on another. */
function isOpen(item: VectorItem): item is VectorGroupItem {
  return item.kind === 'group' && item.blur === 0 && item.mask === null;
}

const under = (matrix: VectorMatrix, b: VectorBounds): VectorBounds =>
  matrix === IDENTITY ? b : boxUnder(matrix, b.left, b.top, b.right - b.left, b.bottom - b.top);

/** How far an item's ink reaches inside its clip. */
function shownOf(item: VectorItem): VectorBounds {
  const box = inkOf(item);
  return item.clip === null || item.kind === 'text' ? box : intersect(box, item.clip.bounds);
}

/**
 * Whether an ink looks the same at every height from `top` to `bottom`:
 * it is not there, or it is one colour with straight upright sides.
 */
function isPlain({ item, matrix, box, within }: Ink, top: number, bottom: number): boolean {
  const reach = item.blur * 3;
  if (box.top - reach >= bottom - 0.01 || box.bottom + reach <= top + 0.01 || box.bottom <= box.top) {
    return true;
  }
  return (
    item.kind === 'path' &&
    (item.fill ?? item.stroke!.paint).kind === 'color' &&
    (item.stroke === null || item.stroke.dash.length === 0) &&
    isUpright(item, matrix, top - reach, bottom + reach) &&
    within.every(outer => clipsStraight(outer.clip, outer.matrix, top, bottom))
  );
}

/** Whether no side of an item, or of a clip it is in, bends, ends or slants between two heights. */
function isUpright(item: VectorPathItem, matrix: VectorMatrix, top: number, bottom: number): boolean {
  const pen = item.stroke === null ? 0 : inkOf(item).bottom - pathBounds(item.path).bottom;
  if (!goesStraight(transformPath(item.path, matrix), top - pen, bottom + pen)) {
    return false;
  }
  return clipsStraight(item.clip, matrix, top, bottom);
}

function clipsStraight(from: VectorClip | null, matrix: VectorMatrix, top: number, bottom: number): boolean {
  for (let clip = from; clip !== null; clip = clip.parent) {
    if (!goesStraight(transformPath(clip.path, matrix), top, bottom)) {
      return false;
    }
  }
  return true;
}

function goesStraight(path: VectorPath, top: number, bottom: number): boolean {
  let [x, y, startX, startY] = [0, 0, 0, 0];
  const straight = (toX: number, toY: number): boolean =>
    Math.max(y, toY) <= top + 0.01 ||
    Math.min(y, toY) >= bottom - 0.01 ||
    (Math.abs(toX - x) < 0.01 && Math.min(y, toY) <= top + 0.01 && Math.max(y, toY) >= bottom - 0.01);
  for (let i = 0; i < path.length;) {
    const step = path[i++]!;
    if (step === PathStep.Curve) {
      const across = [path[i]!, path[i + 2]!, path[i + 4]!];
      const down = [y, path[i + 1]!, path[i + 3]!, path[i + 5]!];
      const clear = Math.max(...down) <= top + 0.01 || Math.min(...down) >= bottom - 0.01;
      if (!clear && !(across.every(to => Math.abs(to - x) < 0.01) && straight(path[i + 4]!, path[i + 5]!))) {
        return false;
      }
    } else if (step !== PathStep.Move) {
      const [toX, toY] = step === PathStep.Close ? [startX, startY] : [path[i]!, path[i + 1]!];
      if (!straight(toX, toY)) {
        return false;
      }
    }
    i += STEP_NUMBERS[step]!;
    [x, y] = step === PathStep.Close ? [startX, startY] : [path[i - 2]!, path[i - 1]!];
    if (step === PathStep.Move) {
      [startX, startY] = [x, y];
    }
  }
  return true;
}

/** Whether an ink is what the whole drawing lies on: as tall as it is, with straight sides but for its corners. */
function isGround({ item, matrix, box }: Ink, height: number): boolean {
  if (item.kind !== 'path' || box.bottom - box.top < height - 1) {
    return false;
  }
  const corner = Math.min(height / 4, 100);
  return isUpright(item, matrix, box.top + corner, box.bottom - corner);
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
export function stretchOf(scene: VectorScene, stretch: PageStretch): VectorItem {
  const { top, bottom, held = bottom, shown = top } = stretch;
  const here: PageItems = {
    top,
    bottom,
    shown,
    width: scene.width,
    apart: held < bottom || shown > top,
    // What the page before left for this one starts at this one's top.
    from: shown > top ? leftFor(scene, top, shown) : NONE,
    onward: held < bottom ? leftFor(scene, held, bottom) : NONE
  };
  return groupAt(itemsOn(scene.items, IDENTITY, here), [1, 0, 0, 1, 0, -top], {
    left: 0,
    top: 0,
    right: scene.width,
    bottom: bottom - top
  });
}

interface PageItems {
  readonly top: number;
  readonly bottom: number;
  readonly shown: number;
  readonly width: number;
  /** Whether it overlaps a page beside it, so that items of one group can be on either. */
  readonly apart: boolean;
  readonly from: ReadonlySet<VectorItem>;
  readonly onward: ReadonlySet<VectorItem>;
}

const NONE: ReadonlySet<VectorItem> = new Set();

/**
 * What a page that ends at `bottom` leaves for the next one: the lines and
 * pictures from `held` down that go on past its end, and what is drawn on
 * or under them, such as the line under a word.
 */
function leftFor(scene: VectorScene, held: number, bottom: number): Set<VectorItem> {
  const inks: Ink[] = [];
  inksOf(scene.items, IDENTITY, inks);
  const left = new Set<VectorItem>();
  const places: VectorBounds[] = [];
  for (const { item, matrix, box } of inks) {
    const whole = item.kind === 'text' || item.kind === 'image';
    if (whole && box.top >= held - 0.01 && box.top < bottom - 0.01 && box.bottom > bottom + 0.01) {
      left.add(item);
      const { left: from, right: to } = under(matrix, item.bounds);
      places.push({ left: from, right: to, top: box.top, bottom: box.bottom });
    }
  }
  for (const { item, matrix, box } of inks) {
    if (box.top >= held - 0.01 && box.top < bottom && !left.has(item)) {
      const { left: from, right: to } = under(matrix, item.bounds);
      if (places.some(place => covers(place, { left: from, right: to, top: box.top, bottom: box.bottom }))) {
        left.add(item);
      }
    }
  }
  return left;
}

function itemsOn(from: readonly VectorItem[], matrix: VectorMatrix, page: PageItems): VectorItem[] {
  const { top, bottom, shown } = page;
  const items: VectorItem[] = [];
  /** Items cut one after another at the same place go in one group, which a file says once. */
  let across: { readonly head: number; readonly items: VectorItem[] } | null = null;
  for (const item of from) {
    if (page.apart && isOpen(item)) {
      const inside = itemsOn(item.items, multiply(matrix, item.matrix), page);
      if (inside.length > 0) {
        items.push({ ...item, items: inside });
        across = null;
      }
      continue;
    }
    const box = under(matrix, shownOf(item));
    const late = page.from.has(item);
    if (page.onward.has(item) || (shown > top && !late && box.bottom <= shown + 0.01)) {
      continue;
    }
    const head = late || shown <= top || isRepeated({ item, matrix, box, within: [] }, page) ? top : shown;
    if (box.top >= head - 0.01 && box.bottom <= bottom + 0.01) {
      items.push(item);
      across = null;
    } else if (box.top < bottom && box.bottom > head) {
      if (across === null || across.head !== head) {
        across = { head, items: [] };
        items.push(cutTo({ left: 0, top: head, right: page.width, bottom }, matrix, across.items));
      }
      across.items.push(item);
    }
  }
  return items;
}

/**
 * Whether what goes on from the page before is drawn from this page's top,
 * and so twice where the two overlap. A box is, since the lines left for
 * this page lie on it; a picture and a curve go on from where they were cut.
 */
function isRepeated(ink: Ink, { top, bottom, shown }: PageItems): boolean {
  return ink.item.kind === 'path' && (ink.box.bottom <= bottom + 0.01 || isPlain(ink, top, shown));
}

/** A group that shows only a window of the scene, for items under a matrix. */
function cutTo(window: VectorBounds, matrix: VectorMatrix, items: VectorItem[]): VectorItem {
  const back = matrix === IDENTITY ? IDENTITY : (invert(matrix) ?? IDENTITY);
  const path = back === IDENTITY ? rectPath(window) : transformPath(rectPath(window), back);
  const bounds = back === IDENTITY ? window : pathBounds(path);
  return {
    kind: 'group',
    items,
    matrix: IDENTITY,
    grayscale: 0,
    mask: null,
    clip: { parent: null, path, rule: 'nonzero', bounds, rect: back === IDENTITY || pathRect(path) !== null },
    alpha: 1,
    blend: 'normal',
    blur: 0,
    bounds
  };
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
