/**
 * The arithmetic of a canvas editor, apart from any canvas: the eight
 * handles of a box and what dragging one does, snapping a move or a
 * point to what is near it, and the words a readout says.
 *
 * Every function here is pure and in the editor's own coordinates
 * (logical pixels in the canvas node, y down), so an application that
 * keeps its own pointer handling can still use them: Calcwright's
 * drawing tools snap with `snapPoint` and its readout says what
 * `readoutText` says.
 */

export interface CanvasPoint {
  readonly x: number;
  readonly y: number;
}

export interface CanvasRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The eight handles of a box, by compass point: corners and side middles. */
export type BoxHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const BOX_HANDLES: readonly BoxHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

const CORNER_HANDLES: readonly BoxHandle[] = ['nw', 'ne', 'se', 'sw'];

/**
 * The handles a box shows at `scale`: all eight, or only the corners when
 * its shorter side is under `room` on screen. As in Figma: on a short
 * box, a line of text, the side handles cover what it draws, and a
 * corner resizes it as well.
 */
export function boxHandlesAt(rect: CanvasRect, scale: number, room: number): readonly BoxHandle[] {
  return Math.min(Math.abs(rect.width), Math.abs(rect.height)) * scale < room ? CORNER_HANDLES : BOX_HANDLES;
}

/** Where each of a box's handles is. */
export function boxHandlePoint(rect: CanvasRect, handle: BoxHandle): CanvasPoint {
  const [fx, fy] = HANDLE_FRACTIONS[handle];
  return { x: rect.x + rect.width * fx, y: rect.y + rect.height * fy };
}

const HANDLE_FRACTIONS: Record<BoxHandle, readonly [number, number]> = {
  nw: [0, 0],
  n: [0.5, 0],
  ne: [1, 0],
  e: [1, 0.5],
  se: [1, 1],
  s: [0.5, 1],
  sw: [0, 1],
  w: [0, 0.5]
};

/** The cursor that says which way a handle drags. */
export function boxHandleCursor(handle: BoxHandle): 'nwse-resize' | 'nesw-resize' | 'ns-resize' | 'ew-resize' {
  switch (handle) {
    case 'nw':
    case 'se':
      return 'nwse-resize';
    case 'ne':
    case 'sw':
      return 'nesw-resize';
    case 'n':
    case 's':
      return 'ns-resize';
    default:
      return 'ew-resize';
  }
}

/**
 * The box after dragging one of its handles by `dx`, `dy`. A side
 * handle moves that side only; a corner moves its two sides. `keepAspect`
 * (Shift, on a corner) keeps the box's proportions, following whichever
 * side moved further. A box dragged past its opposite side turns over
 * rather than going negative: the width and height are never below zero.
 */
export function resizeRect(
  rect: CanvasRect,
  handle: BoxHandle,
  dx: number,
  dy: number,
  keepAspect = false
): CanvasRect {
  let left = rect.x;
  let top = rect.y;
  let right = rect.x + rect.width;
  let bottom = rect.y + rect.height;
  const west = handle === 'nw' || handle === 'w' || handle === 'sw';
  const east = handle === 'ne' || handle === 'e' || handle === 'se';
  const north = handle === 'nw' || handle === 'n' || handle === 'ne';
  const south = handle === 'sw' || handle === 's' || handle === 'se';
  if (keepAspect && (west || east) && (north || south) && rect.width > 0 && rect.height > 0) {
    const ratio = rect.width / rect.height;
    const sx = (east ? dx : -dx) / rect.width;
    const sy = (south ? dy : -dy) / rect.height;
    const s = Math.abs(sx) > Math.abs(sy) ? sx : sy;
    const width = rect.width * (1 + s);
    const height = width / ratio;
    dx = east ? width - rect.width : rect.width - width;
    dy = south ? height - rect.height : rect.height - height;
  }
  if (west) left += dx;
  if (east) right += dx;
  if (north) top += dy;
  if (south) bottom += dy;
  return {
    x: Math.min(left, right),
    y: Math.min(top, bottom),
    width: Math.abs(right - left),
    height: Math.abs(bottom - top)
  };
}

/** The smallest box round all of `rects`, or null for none. */
export function unionRect(rects: readonly CanvasRect[]): CanvasRect | null {
  if (rects.length === 0) {
    return null;
  }
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const r of rects) {
    left = Math.min(left, r.x);
    top = Math.min(top, r.y);
    right = Math.max(right, r.x + r.width);
    bottom = Math.max(bottom, r.y + r.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The box two points span, whichever way round. */
export function rectFrom(a: CanvasPoint, b: CanvasPoint): CanvasRect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) };
}

export function rectsTouch(a: CanvasRect, b: CanvasRect): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}

export function rectContains(outer: CanvasRect, inner: CanvasRect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

export function pointInRect(p: CanvasPoint, r: CanvasRect, slack = 0): boolean {
  return p.x >= r.x - slack && p.x <= r.x + r.width + slack && p.y >= r.y - slack && p.y <= r.y + r.height + slack;
}

// ---------------------------------------------------------------------------
// Snapping
// ---------------------------------------------------------------------------

/** A line drawn across the canvas where something lined up: `x` is upright, `y` level. */
export interface SnapGuide {
  readonly axis: 'x' | 'y';
  readonly at: number;
}

/**
 * Where a point or a move snapped, and why: `point` is where the mark
 * goes, `kind` what it snapped to (`'end'`, `'centre'`, `'edge'`,
 * `'grid'`, or an application's own, `'tangent'`), and `guides` the lines
 * that show what lined up.
 */
export interface SnapHit {
  readonly point: CanvasPoint;
  readonly kind: string;
  readonly guides: readonly SnapGuide[];
  /**
   * The words the overlay writes beside the snap mark, in the person's
   * language: `end`, `center`, `tangent`, `on the line`, `grid`. No
   * words when left out.
   */
  readonly label?: string;
}

/** A point another can snap to, and what kind of point it is. */
export interface SnapTarget extends CanvasPoint {
  readonly kind?: string;
  /** What a hit on it says beside the mark: `end`, `center`. */
  readonly label?: string;
}

/** A hit on a target, with the target's label when it has one. */
function targetHit(target: SnapTarget): SnapHit {
  const point = { x: target.x, y: target.y };
  const hit = { point, kind: target.kind ?? 'point', guides: [] };
  return target.label === undefined ? hit : { ...hit, label: target.label };
}

/**
 * The snapped place of a point: the nearest target within `reach`,
 * else the point lined up with targets on either axis (a guide each),
 * else the grid, else the point as it was (`hit` null).
 */
export function snapPoint(
  p: CanvasPoint,
  targets: readonly SnapTarget[],
  options: { readonly reach: number; readonly grid?: number; readonly gridOrigin?: CanvasPoint }
): { point: CanvasPoint; hit: SnapHit | null } {
  const ox = options.gridOrigin?.x ?? 0;
  const oy = options.gridOrigin?.y ?? 0;
  let best: SnapTarget | null = null;
  let bestDistance = options.reach;
  for (const target of targets) {
    const distance = Math.hypot(target.x - p.x, target.y - p.y);
    if (distance <= bestDistance) {
      best = target;
      bestDistance = distance;
    }
  }
  if (best !== null) {
    const hit = targetHit(best);
    return { point: hit.point, hit };
  }
  const lineX = nearestOn(
    p.x,
    targets.map(t => t.x),
    options.reach
  );
  const lineY = nearestOn(
    p.y,
    targets.map(t => t.y),
    options.reach
  );
  if (lineX !== null || lineY !== null) {
    const point = {
      x: lineX ?? onGrid(p.x, options.grid, ox),
      y: lineY ?? onGrid(p.y, options.grid, oy)
    };
    const guides: SnapGuide[] = [];
    if (lineX !== null) guides.push({ axis: 'x', at: lineX });
    if (lineY !== null) guides.push({ axis: 'y', at: lineY });
    return { point, hit: { point, kind: 'aligned', guides } };
  }
  if (options.grid !== undefined && options.grid > 0) {
    const point = { x: onGrid(p.x, options.grid, ox), y: onGrid(p.y, options.grid, oy) };
    return { point, hit: { point, kind: 'grid', guides: [] } };
  }
  return { point: p, hit: null };
}

/** One number for a cell, for cells within a million of the origin each way. */
const cellKey = (x: number, y: number): number => (x + 1_048_576) * 2_097_152 + (y + 1_048_576);

/** Each list of targets in cells, kept while the list is: a drag snaps to the same list on every move. */
const cellCache = new WeakMap<
  readonly SnapTarget[],
  { readonly reach: number; readonly cells: Map<number, number[]> }
>();

function cellsOf(targets: readonly SnapTarget[], reach: number): Map<number, number[]> {
  const kept = cellCache.get(targets);
  if (kept !== undefined && kept.reach === reach) return kept.cells;
  const cells = new Map<number, number[]>();
  targets.forEach((t, ti) => {
    const key = cellKey(Math.floor(t.x / reach), Math.floor(t.y / reach));
    const cell = cells.get(key);
    if (cell === undefined) cells.set(key, [ti]);
    else cell.push(ti);
  });
  cellCache.set(targets, { reach, cells });
  return cells;
}

/**
 * The closest pair of a moving point and a target within `reach`, and the
 * shift that lays one on the other; the first such pair in the lists'
 * order when two are as close. Every pair is tried while there are few;
 * past that the targets go in square cells `reach` wide and each point
 * looks in the nine cells round its own, since a target any further is
 * out of reach. A drag of hundreds of shapes has thousands of points over
 * thousands of targets, and trying each against each took a frame's
 * budget many times over on every move.
 */
function nearestPair(
  points: readonly CanvasPoint[],
  targets: readonly SnapTarget[],
  reach: number
): { dx: number; dy: number; at: SnapTarget; d: number } | null {
  let best: { dx: number; dy: number; at: SnapTarget; d: number; p: number; t: number } | null = null;
  const consider = (pi: number, ti: number): void => {
    const p = points[pi]!;
    const t = targets[ti]!;
    const d = Math.hypot(t.x - p.x, t.y - p.y);
    if (d > reach) return;
    if (best === null || d < best.d || (d === best.d && (pi < best.p || (pi === best.p && ti < best.t)))) {
      best = { dx: t.x - p.x, dy: t.y - p.y, at: t, d, p: pi, t: ti };
    }
  };
  if (points.length * targets.length <= 4096 || !(reach > 0)) {
    for (let pi = 0; pi < points.length; pi++) {
      for (let ti = 0; ti < targets.length; ti++) consider(pi, ti);
    }
  } else {
    const cells = cellsOf(targets, reach);
    for (let pi = 0; pi < points.length; pi++) {
      const cx = Math.floor(points[pi]!.x / reach);
      const cy = Math.floor(points[pi]!.y / reach);
      for (let x = cx - 1; x <= cx + 1; x++) {
        for (let y = cy - 1; y <= cy + 1; y++) {
          const cell = cells.get(cellKey(x, y));
          if (cell !== undefined) for (const ti of cell) consider(pi, ti);
        }
      }
    }
  }
  const found = best as { dx: number; dy: number; at: SnapTarget; d: number } | null;
  return found === null ? null : { dx: found.dx, dy: found.dy, at: found.at, d: found.d };
}

/**
 * How far to shift a moving box so it lines up with others: its left,
 * centre and right against theirs, and its top, middle and bottom. Each
 * axis snaps on its own, within `reach`; what lined up comes back as
 * guides. Points (`moving` and `targets` points) are tried first: a
 * corner dropped on a corner is the snap a drawing wants most.
 */
export function snapMove(
  box: CanvasRect,
  others: readonly CanvasRect[],
  options: {
    readonly reach: number;
    readonly grid?: number;
    /** Where the grid's lines cross, in canvas pixels: an application's own origin. 0, 0 when left out. */
    readonly gridOrigin?: CanvasPoint;
    /**
     * The point the grid snaps, where it is now (moved): a corner or an
     * end of what moves, so its numbers stay round. The box's top left
     * when left out.
     */
    readonly anchor?: CanvasPoint;
    readonly points?: readonly SnapTarget[];
    readonly targets?: readonly SnapTarget[];
  }
): { dx: number; dy: number; hit: SnapHit | null } {
  const gx = options.gridOrigin?.x ?? 0;
  const gy = options.gridOrigin?.y ?? 0;
  const ax = options.anchor?.x ?? box.x;
  const ay = options.anchor?.y ?? box.y;
  const points = options.points ?? [];
  const targets = options.targets ?? [];
  const pointBest = nearestPair(points, targets, options.reach);
  if (pointBest !== null) {
    return { dx: pointBest.dx, dy: pointBest.dy, hit: targetHit(pointBest.at) };
  }
  const xs = [box.x, box.x + box.width / 2, box.x + box.width];
  const ys = [box.y, box.y + box.height / 2, box.y + box.height];
  const ox: number[] = [];
  const oy: number[] = [];
  for (const o of others) {
    ox.push(o.x, o.x + o.width / 2, o.x + o.width);
    oy.push(o.y, o.y + o.height / 2, o.y + o.height);
  }
  const sx = bestShift(xs, ox, options.reach);
  const sy = bestShift(ys, oy, options.reach);
  const guides: SnapGuide[] = [];
  let dx = 0;
  let dy = 0;
  if (sx !== null) {
    dx = sx.shift;
    guides.push({ axis: 'x', at: sx.at });
  } else if (options.grid !== undefined && options.grid > 0) {
    dx = onGrid(ax, options.grid, gx) - ax;
  }
  if (sy !== null) {
    dy = sy.shift;
    guides.push({ axis: 'y', at: sy.at });
  } else if (options.grid !== undefined && options.grid > 0) {
    dy = onGrid(ay, options.grid, gy) - ay;
  }
  if (guides.length === 0) {
    const gridded = options.grid !== undefined && options.grid > 0;
    return { dx, dy, hit: gridded ? { point: { x: ax + dx, y: ay + dy }, kind: 'grid', guides } : null };
  }
  const point = { x: sx?.at ?? box.x + dx, y: sy?.at ?? box.y + dy };
  return { dx, dy, hit: { point, kind: 'edge', guides } };
}

/** A point held to the nearest `step` degrees round `from`, at the distance it was: Shift on a line. */
export function holdAngle(from: CanvasPoint, to: CanvasPoint, step = 45): CanvasPoint {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length === 0) {
    return to;
  }
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const unit = (step * Math.PI) / 180;
  const held = Math.round(angle / unit) * unit;
  return { x: from.x + length * Math.cos(held), y: from.y + length * Math.sin(held) };
}

function onGrid(value: number, grid: number | undefined, origin = 0): number {
  return grid === undefined || grid <= 0 ? value : origin + Math.round((value - origin) / grid) * grid;
}

function nearestOn(value: number, candidates: readonly number[], reach: number): number | null {
  let best: number | null = null;
  let distance = reach;
  for (const c of candidates) {
    const d = Math.abs(c - value);
    if (d <= distance) {
      best = c;
      distance = d;
    }
  }
  return best;
}

function bestShift(
  mine: readonly number[],
  theirs: readonly number[],
  reach: number
): { shift: number; at: number } | null {
  let best: { shift: number; at: number } | null = null;
  for (const m of mine) {
    for (const t of theirs) {
      const shift = t - m;
      if (Math.abs(shift) <= reach && (best === null || Math.abs(shift) < Math.abs(best.shift))) {
        best = { shift, at: t };
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Readout
// ---------------------------------------------------------------------------

/** A number as a readout says it: about three significant figures, a true minus sign. */
export function readoutNumber(n: number): string {
  if (!Number.isFinite(n)) {
    return '';
  }
  const abs = Math.abs(n);
  const places = abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  const text = String(Number(n.toFixed(places)));
  return text.startsWith('-') ? `−${text.slice(1)}` : text;
}

/**
 * What the readout beside the pointer says for a gesture, in the
 * canvas's pixels or, given `scale` (pixels per unit) and `unit`, in the
 * application's units: a length and an angle for a line, a width and a
 * height for a box, a distance for a move.
 */
export function readoutText(
  kind: 'length' | 'box' | 'move',
  from: CanvasPoint,
  to: CanvasPoint,
  options: { readonly scale?: number; readonly unit?: string; readonly yUp?: boolean } = {}
): string {
  const scale = options.scale ?? 1;
  const unit = options.unit === undefined || options.unit === '' ? '' : ` ${options.unit}`;
  const dx = (to.x - from.x) / scale;
  const dy = ((to.y - from.y) / scale) * (options.yUp === true ? -1 : 1);
  switch (kind) {
    case 'length': {
      const angle = (Math.atan2(options.yUp === true ? dy : -dy, dx) * 180) / Math.PI;
      return `${readoutNumber(Math.hypot(dx, dy))}${unit} at ${readoutNumber(Math.round(angle))}°`;
    }
    case 'box':
      return `${readoutNumber(Math.abs(dx))} × ${readoutNumber(Math.abs(dy))}${unit}`;
    default:
      return `Δx ${readoutNumber(dx)}  Δy ${readoutNumber(dy)}${unit}`;
  }
}
