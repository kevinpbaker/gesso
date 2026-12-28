import { PathStep, type VectorPath } from './VectorScene';

/**
 * The edge of a shape drawn on a canvas, as closed curves.
 *
 * Two steps. The edge is walked where coverage crosses a half (marching
 * squares), placed between two pixels by how much of each is covered, so
 * it is known to about a tenth of a pixel. Then each stretch between two
 * corners is fitted with cubic curves (Schneider, "An Algorithm for
 * Automatically Fitting Digitized Curves", 1990), which is what turns a
 * few hundred points round a letter into the dozen it was drawn with.
 */

type Point = readonly [number, number];

/** How far, in pixels, a curve may lie from the edge it stands for. */
const TOLERANCE = 0.3;
/** How many points either way a corner is looked for over. */
const CORNER_REACH = 5;
/** How many points either way of a corner are left out of the curves that meet there. */
const CORNER_SPARE = 2;
/** The cosine of the turn past which it is a corner, and curves stop there: about 35 degrees. */
const CORNER_TURN = 0.82;

/** `alpha` is `width` by `height` bytes of coverage. Holes run the other way round from what they are cut in. */
export function traceContours(alpha: Uint8Array, width: number, height: number): VectorPath {
  const path: number[] = [];
  for (const loop of loops(alpha, width, height)) {
    if (Math.abs(area(loop)) < 0.5) {
      continue;
    }
    path.push(PathStep.Move);
    appendCurves(path, loop);
    path.push(PathStep.Close);
  }
  return path;
}

/**
 * Every closed line where coverage crosses a half. Cells are between
 * pixel centres, and each crossing is on the side of a cell, so a side
 * has one crossing at most and names it: `y * width + x`, twice, for the
 * sides across and the sides down.
 */
function loops(alpha: Uint8Array, width: number, height: number): Point[][] {
  const HALF = 127.5;
  // The outermost pixels are taken as empty, so a shape that reaches the edge still closes.
  const inside = (x: number, y: number): boolean =>
    x > 0 && y > 0 && x + 1 < width && y + 1 < height && alpha[y * width + x]! > HALF;
  const next = new Map<number, number>();
  const across = (x: number, y: number): number => (y * width + x) * 2;
  const down = (x: number, y: number): number => (y * width + x) * 2 + 1;
  for (let y = 0; y + 1 < height; y++) {
    for (let x = 0; x + 1 < width; x++) {
      const a = inside(x, y);
      const b = inside(x + 1, y);
      const c = inside(x + 1, y + 1);
      const d = inside(x, y + 1);
      const kind = (a ? 8 : 0) | (b ? 4 : 0) | (c ? 2 : 0) | (d ? 1 : 0);
      if (kind === 0 || kind === 15) {
        continue;
      }
      const top = across(x, y);
      const bottom = across(x, y + 1);
      const left = down(x, y);
      const right = down(x + 1, y);
      // Each line keeps the inside on its left as it goes, so a hole's goes the other way.
      switch (kind) {
        case 8:
          next.set(left, top);
          break;
        case 4:
          next.set(top, right);
          break;
        case 2:
          next.set(right, bottom);
          break;
        case 1:
          next.set(bottom, left);
          break;
        case 12:
          next.set(left, right);
          break;
        case 6:
          next.set(top, bottom);
          break;
        case 3:
          next.set(right, left);
          break;
        case 9:
          next.set(bottom, top);
          break;
        case 14:
          next.set(left, bottom);
          break;
        case 13:
          next.set(bottom, right);
          break;
        case 11:
          next.set(right, top);
          break;
        case 7:
          next.set(top, left);
          break;
        // Two corners across from each other: taken as apart, as two strokes that nearly touch are.
        case 10:
          next.set(left, top);
          next.set(right, bottom);
          break;
        case 5:
          next.set(top, right);
          next.set(bottom, left);
          break;
      }
    }
  }
  const at = (side: number): Point => {
    const cell = side >> 1;
    const x = cell % width;
    const y = (cell - x) / width;
    const from = alpha[cell]!;
    const isDown = (side & 1) === 1;
    const to = alpha[isDown ? cell + width : cell + 1]!;
    const along = to === from ? 0.5 : Math.max(0, Math.min(1, (HALF - from) / (to - from)));
    return isDown ? [x + 0.5, y + 0.5 + along] : [x + 0.5 + along, y + 0.5];
  };
  const found: Point[][] = [];
  for (const first of next.keys()) {
    const loop: Point[] = [];
    let side: number | undefined = first;
    while (side !== undefined && next.has(side)) {
      loop.push(at(side));
      const following: number = next.get(side)!;
      next.delete(side);
      side = following;
    }
    if (loop.length > 2) {
      found.push(loop);
    }
  }
  return found;
}

function area(loop: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < loop.length; i++) {
    const [x0, y0] = loop[i]!;
    const [x1, y1] = loop[(i + 1) % loop.length]!;
    sum += x0 * y1 - x1 * y0;
  }
  return sum / 2;
}

/** A closed loop as lines and curves, from its first point back to it. */
function appendCurves(path: number[], loop: Point[]): void {
  const corners = cornersOf(loop);
  const n = loop.length;
  if (corners.length === 0) {
    // An o: cut anywhere, its two ends meeting in one direction.
    const out = direction(loop[n - 2]!, loop[2]!);
    path.push(loop[0]![0], loop[0]![1]);
    fit(path, [...loop, loop[0]!], out, [-out[0], -out[1]], 0);
    return;
  }
  const points = corners.map(at => sharpened(loop, at));
  path.push(points[0]![0], points[0]![1]);
  for (let i = 0; i < corners.length; i++) {
    const from = corners[i]!;
    const last = i + 1 === corners.length;
    const to = last ? corners[0]! + n : corners[i + 1]!;
    const stretch: Point[] = [points[i]!];
    // Without the few either side of a corner, which the half-covered pixels there round off.
    for (let at = from + CORNER_SPARE; at <= to - CORNER_SPARE; at++) {
      stretch.push(loop[at % n]!);
    }
    stretch.push(last ? points[0]! : points[i + 1]!);
    fit(
      path,
      stretch,
      direction(stretch[0]!, ahead(stretch, 0, 1)),
      direction(stretch.at(-1)!, ahead(stretch, stretch.length - 1, -1)),
      0
    );
  }
}

/** Where the edges either side of a corner would meet, which is where the corner was drawn. */
function sharpened(loop: readonly Point[], at: number): Point {
  const n = loop.length;
  const near = (offset: number): Point => loop[(at + offset + n) % n]!;
  const corner = loop[at]!;
  const [a, b, c, d] = [near(-CORNER_REACH - 1), near(-CORNER_SPARE), near(CORNER_REACH + 1), near(CORNER_SPARE)];
  const before = direction(a, b);
  const after = direction(c, d);
  const cross = before[0] * after[1] - before[1] * after[0];
  if (Math.abs(cross) < 0.2) {
    return corner;
  }
  const along = ((d[0] - b[0]) * after[1] - (d[1] - b[1]) * after[0]) / cross;
  const meet: Point = [b[0] + before[0] * along, b[1] + before[1] * along];
  return Math.hypot(meet[0] - corner[0], meet[1] - corner[1]) < 2 ? meet : corner;
}

/** A point a few along, for the direction a stretch leaves its end in: the first alone says only which pixel is next. */
function ahead(points: readonly Point[], from: number, way: 1 | -1): Point {
  return points[Math.max(0, Math.min(points.length - 1, from + 3 * way))]!;
}

/**
 * Where a loop turns sharply: the sharpest point of each stretch whose
 * directions a few points before and after differ by more than a curve's
 * would.
 */
function cornersOf(loop: readonly Point[]): number[] {
  const n = loop.length;
  if (n < CORNER_REACH * 2) {
    return [];
  }
  const cosine = (i: number): number => {
    const before = direction(loop[(i - CORNER_REACH + n) % n]!, loop[i]!);
    const after = direction(loop[i]!, loop[(i + CORNER_REACH) % n]!);
    return before[0] * after[0] + before[1] * after[1];
  };
  const turns = loop.map((_, i) => cosine(i));
  const corners: number[] = [];
  for (let i = 0; i < n; i++) {
    if (turns[i]! >= CORNER_TURN) {
      continue;
    }
    let sharpest = true;
    for (let k = -CORNER_REACH; k <= CORNER_REACH && sharpest; k++) {
      const other = turns[(i + k + n) % n]!;
      sharpest = k === 0 || other > turns[i]! || (other === turns[i]! && k > 0);
    }
    if (sharpest) {
      corners.push(i);
    }
  }
  return corners;
}

function direction(from: Point, to: Point): Point {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy) || 1;
  return [dx / length, dy / length];
}

/** Fits points with a line where they are one, else a cubic, else the two halves of where it is worst. */
function fit(path: number[], points: readonly Point[], out: Point, back: Point, depth: number): void {
  const last = points.at(-1)!;
  if (points.length <= 2 || straight(points)) {
    path.push(PathStep.Line, last[0], last[1]);
    return;
  }
  // How far along the whole each point is, for the curve to be compared with it there.
  const u = [0];
  for (let i = 1; i < points.length; i++) {
    u.push(u[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
  }
  const length = u.at(-1)!;
  for (let i = 0; i < u.length; i++) {
    u[i] = u[i]! / length;
  }
  let curve = cubic(points, u, out, back, length);
  let worst = furthest(points, u, curve);
  for (let round = 0; round < 4 && worst.distance > TOLERANCE && worst.distance < TOLERANCE * 16; round++) {
    refine(points, u, curve);
    curve = cubic(points, u, out, back, length);
    worst = furthest(points, u, curve);
  }
  if (worst.distance <= TOLERANCE || depth > 12) {
    path.push(PathStep.Curve, ...curve[1], ...curve[2], last[0], last[1]);
    return;
  }
  const at = Math.max(1, Math.min(points.length - 2, worst.at));
  const through = direction(points[Math.max(0, at - 2)]!, points[Math.min(points.length - 1, at + 2)]!);
  fit(path, points.slice(0, at + 1), out, [-through[0], -through[1]], depth + 1);
  fit(path, points.slice(at), through, back, depth + 1);
}

/** Whether every point is on the line between the ends, near enough. Two ends in one place have no line. */
function straight(points: readonly Point[]): boolean {
  const [x0, y0] = points[0]!;
  const last = points.at(-1)!;
  const length = Math.hypot(last[0] - x0, last[1] - y0);
  const [dx, dy] = direction(points[0]!, last);
  return (
    length > 0.5 &&
    points.every(([x, y]) => {
      const along = (x - x0) * dx + (y - y0) * dy;
      return along > -1 && along < length + 1 && Math.abs((x - x0) * dy - (y - y0) * dx) <= TOLERANCE * 0.6;
    })
  );
}

type Cubic = readonly [Point, Point, Point, Point];

/** The cubic from the first point to the last, leaving each in the direction given, nearest the rest. */
function cubic(points: readonly Point[], u: readonly number[], out: Point, back: Point, length: number): Cubic {
  const p0 = points[0]!;
  const p3 = points.at(-1)!;
  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let x0 = 0;
  let x1 = 0;
  for (let i = 0; i < points.length; i++) {
    const t = u[i]!;
    const s = 1 - t;
    const b0 = s * s * s;
    const b1 = 3 * t * s * s;
    const b2 = 3 * t * t * s;
    const b3 = t * t * t;
    const a0: Point = [out[0] * b1, out[1] * b1];
    const a1: Point = [back[0] * b2, back[1] * b2];
    c00 += a0[0] * a0[0] + a0[1] * a0[1];
    c01 += a0[0] * a1[0] + a0[1] * a1[1];
    c11 += a1[0] * a1[0] + a1[1] * a1[1];
    const rx = points[i]![0] - (p0[0] * (b0 + b1) + p3[0] * (b2 + b3));
    const ry = points[i]![1] - (p0[1] * (b0 + b1) + p3[1] * (b2 + b3));
    x0 += a0[0] * rx + a0[1] * ry;
    x1 += a1[0] * rx + a1[1] * ry;
  }
  const det = c00 * c11 - c01 * c01;
  let reach0 = det === 0 ? 0 : (x0 * c11 - x1 * c01) / det;
  let reach1 = det === 0 ? 0 : (c00 * x1 - c01 * x0) / det;
  // Too short or backwards is a fit gone wrong; a third of the way each is always sane.
  if (!(reach0 > length * 0.01) || !(reach1 > length * 0.01) || reach0 > length * 2 || reach1 > length * 2) {
    reach0 = reach1 = length / 3;
  }
  return [
    p0,
    [p0[0] + out[0] * reach0, p0[1] + out[1] * reach0],
    [p3[0] + back[0] * reach1, p3[1] + back[1] * reach1],
    p3
  ];
}

function pointAt([p0, p1, p2, p3]: Cubic, t: number): Point {
  const s = 1 - t;
  const a = s * s * s;
  const b = 3 * s * s * t;
  const c = 3 * s * t * t;
  const d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}

function furthest(
  points: readonly Point[],
  u: readonly number[],
  curve: Cubic
): { readonly at: number; readonly distance: number } {
  let at = points.length >> 1;
  let distance = 0;
  for (let i = 1; i + 1 < points.length; i++) {
    const [x, y] = pointAt(curve, u[i]!);
    const off = Math.hypot(x - points[i]![0], y - points[i]![1]);
    if (off > distance) {
      distance = off;
      at = i;
    }
  }
  return { at, distance };
}

/** One step of Newton's method for each point: the place on the curve nearest it. */
function refine(points: readonly Point[], u: number[], curve: Cubic): void {
  const [p0, p1, p2, p3] = curve;
  for (let i = 1; i + 1 < points.length; i++) {
    const t = u[i]!;
    const s = 1 - t;
    const [x, y] = pointAt(curve, t);
    const first = (k: 0 | 1): number =>
      3 * (s * s * (p1[k] - p0[k]) + 2 * s * t * (p2[k] - p1[k]) + t * t * (p3[k] - p2[k]));
    const second = (k: 0 | 1): number => 6 * (s * (p2[k] - 2 * p1[k] + p0[k]) + t * (p3[k] - 2 * p2[k] + p1[k]));
    const ex = x - points[i]![0];
    const ey = y - points[i]![1];
    const slope = first(0) * first(0) + first(1) * first(1) + ex * second(0) + ey * second(1);
    if (Math.abs(slope) > 1e-9) {
      u[i] = Math.max(0, Math.min(1, t - (ex * first(0) + ey * first(1)) / slope));
    }
  }
}
