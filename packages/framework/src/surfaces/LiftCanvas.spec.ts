import { describe, expect, it } from 'vitest';
import { composeLift, type SurfaceLiftUpdate } from 'gesso-core/internal';

import {
  atRest,
  bandsAround,
  carried,
  cornerPatches,
  deviceClip,
  DeviceClips,
  exactClip,
  gpuSplit,
  liftGroups,
  liftMatrix,
  placeWithin,
  wholePixelSpot
} from './LiftCanvas';

type Matrix = [number, number, number, number, number, number];

/** `m · n`, canvas matrices. */
function times(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5]
  ];
}
const move = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
const scale = (x: number, y: number): Matrix => [x, 0, 0, y, 0, 0];
const turn = (r: number): Matrix => [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];

const update = (motion: SurfaceLiftUpdate['motion']): SurfaceLiftUpdate => ({
  id: 'menu',
  base: { a: 2, d: 2, e: 30, f: 40 },
  opacity: 0.5,
  box: { x: 100, y: 60, width: 200, height: 120 },
  extent: { x: 90, y: 50, width: 220, height: 140 },
  motion
});

describe('a lift on the page', () => {
  it('is placed as the canvas places a node it moves, turns and scales about its pivot', () => {
    const lift = update({ pivotX: 100, pivotY: 60, layers: [] });
    const pose = { opacity: 1, x: 4, y: -6, scaleX: 0.96, scaleY: 0.9, rotate: 0.3, moving: false };
    // `applyTransformTo`, under the base: translate, to the pivot, turn, scale, back.
    const expected = [
      move(30, 40),
      scale(2, 2),
      move(4, -6),
      move(200, 120),
      turn(0.3),
      scale(0.96, 0.9),
      move(-200, -120)
    ].reduce(times);
    liftMatrix(lift, pose).forEach((value, index) => expect(value).toBeCloseTo(expected[index]!, 9));
  });

  it('composes its layers as the worker does, and plays their tracks on the wall clock', () => {
    const track = {
      kind: 'tween',
      startedAt: 1000,
      delay: 0,
      from: 0,
      to: 1,
      duration: 100,
      easing: 'linear',
      repeat: false
    } as const;
    const pose = composeLift(
      {
        pivotX: 0,
        pivotY: 0,
        layers: [
          { opacity: track, x: 10, y: 0, scaleX: 0.5, scaleY: 1, rotate: 0 },
          { opacity: 0.5, x: 5, y: 2, scaleX: 2, scaleY: 1, rotate: 0.1 }
        ]
      },
      1050
    );
    expect(pose).toEqual({ opacity: 0.25, x: 15, y: 2, scaleX: 1, scaleY: 1, rotate: 0.1, moving: true });
    expect(
      composeLift(
        { pivotX: 0, pivotY: 0, layers: [{ opacity: track, x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0 }] },
        1200
      ).moving
    ).toBe(false);
  });

  it('carries what lies inside it as it moves and scales, from where both rest', () => {
    const outer = update({ pivotX: 100, pivotY: 60, layers: [] });
    const still = { opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0, moving: false };
    // At rest it moves nothing.
    expect(carried(outer, still)).toEqual([1, 0, 0, 1, 0, 0]);
    // Moved 10 of its parent's layout pixels: 20 CSS pixels at its base's scale of 2.
    expect(carried(outer, { ...still, x: 10 })).toEqual([1, 0, 0, 1, 20, 0]);
    // Halved about its pivot: the pivot's place on the page stays, the rest closes in on it.
    const [a, b, c, d, e, f] = carried(outer, { ...still, scaleX: 0.5, scaleY: 0.5 });
    const pivot = { x: 2 * (100 + 100) + 30, y: 2 * (60 + 60) + 40 };
    expect(a * pivot.x + c * pivot.y + e).toBeCloseTo(pivot.x);
    expect(b * pivot.x + d * pivot.y + f).toBeCloseTo(pivot.y);
    expect([a, d]).toEqual([0.5, 0.5]);
  });

  it('carries what lies inside one lying inside it, with both, and cuts it by the clips each lies under', () => {
    const still = { opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0, moving: false };
    const square = (x: number) => ({
      x,
      y: 0,
      width: 10,
      height: 10,
      radius: [0, 0, 0, 0] as [number, number, number, number]
    });
    const lift = (id: string, within?: string, clip?: number): SurfaceLiftUpdate => ({
      ...update({ pivotX: 0, pivotY: 0, layers: [] }),
      id,
      base: { a: 1, d: 1, e: 5, f: 5 },
      ...(within === undefined ? {} : { within }),
      ...(clip === undefined ? {} : { clipsWithin: [square(clip)] })
    });
    const lifts = new Map(
      [lift('dialog'), lift('card', 'dialog', 1), lift('dot', 'card', 2)].map(each => [each.id, each])
    );
    const poses = new Map([
      ['dialog', { ...still, x: 10 }],
      ['card', { ...still, y: 7 }],
      ['dot', { ...still, x: 100 }]
    ]);
    const placed = placeWithin(
      lifts.get('dot')!,
      id => lifts.get(id),
      each => poses.get(each.id)!,
      move(3, 4)
    )!;
    // Moved by the card, then by the dialog the card moves with; its own motion is its own matrix's.
    expect(placed.place).toEqual(move(13, 11));
    expect(placed.clips).toEqual([
      // The clip around the card in the dialog moves with the dialog; the one around it in the card, with both.
      { clip: square(1), place: move(13, 4) },
      { clip: square(2), place: move(13, 11) }
    ]);
    expect(
      placeWithin(
        lifts.get('dialog')!,
        id => lifts.get(id),
        each => poses.get(each.id)!,
        move(3, 4)
      )
    ).toEqual({
      place: move(3, 4),
      clips: []
    });
    // One whose outer the page does not have is not drawn.
    lifts.delete('dialog');
    expect(
      placeWithin(
        lifts.get('dot')!,
        id => lifts.get(id),
        each => poses.get(each.id)!,
        move(3, 4)
      )
    ).toBeNull();
  });

  it('shows its landing picture only once its motion has ended where it rests', () => {
    const still = { opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0, moving: false };
    expect(atRest(still)).toBe(true);
    // Faded is still at rest: the page fades the landing picture as it would the other.
    expect(atRest({ ...still, opacity: 0.5 })).toBe(true);
    expect(atRest({ ...still, moving: true })).toBe(false);
    expect(atRest({ ...still, x: -453.6 })).toBe(false);
    expect(atRest({ ...still, scaleX: 0.96 })).toBe(false);
    expect(atRest({ ...still, rotate: 0.1 })).toBe(false);
  });

  it('is copied onto whole device pixels at rest, and drawn through its map anywhere else', () => {
    // Play's device at Fit: a scale of 0.61, the picture's extent in layout pixels from \`liftToPage\`.
    const extent = { x: 449.360655737705, y: 94.16885245901639, width: 1003.2786885245902, height: 644.2622950819672 };
    const picture = { width: 612, height: 393 };
    expect(wholePixelSpot([0.61, 0, 0, 0.61, 175.89, 37.557], extent, picture)).toEqual({ x: 450, y: 95 });
    // Half way through a slide, and drawn at twice the scale: both through the map.
    expect(wholePixelSpot([0.61, 0, 0, 0.61, 175.39, 37.557], extent, picture)).toBeNull();
    expect(wholePixelSpot([1.22, 0, 0, 1.22, 175.89, 37.557], extent, picture)).toBeNull();
  });

  it('is clipped on whole device pixels, as the worker clips: a fraction off would soften an edge it draws hard', () => {
    const clip = {
      x: 10.2,
      y: 20.3,
      width: 100.4,
      height: 50.1,
      radius: [4, 4, 0, 0] as [number, number, number, number]
    };
    // A surface's camera half a device pixel off the grid, at 2 device pixels a CSS pixel.
    expect(deviceClip(clip, [2, 0, 0, 2, 0.5, 0.25])).toEqual({
      x: 21,
      y: 41,
      width: 201,
      height: 100,
      radius: [8, 8, 0, 0]
    });
  });

  it('cuts its corners where the rounded box falls, off the grid, as the worker blends them', () => {
    const clip = {
      x: 10.2,
      y: 20.3,
      width: 100.4,
      height: 50.1,
      radius: [4, 4, 0, 0] as [number, number, number, number]
    };
    const exact = exactClip(clip, [2, 0, 0, 2, 0.5, 0.25]);
    expect(exact.x).toBeCloseTo(20.9);
    expect(exact.y).toBeCloseTo(40.85);
    expect(exact.width).toBeCloseTo(200.8);
    expect(exact.height).toBeCloseTo(100.2);
    expect(exact.radius).toEqual([8, 8, 0, 0]);
  });

  it('cuts along its own edges a clip a turn puts askew, and on whole pixels one none does', () => {
    const clips = new DeviceClips();
    const box = { x: 0, y: 0, width: 300, height: 200, radius: [12, 12, 12, 12] as [number, number, number, number] };
    // Turned by its own node (\`SurfaceClip.map\`), at 2 device pixels a CSS pixel.
    const map = times(move(150, 100), times(turn(0.5), move(-150, -100)));
    clips.add({ ...box, map }, scale(2, 2));
    // Square, though sent through a map that moves and scales it.
    clips.add({ ...box, map: [0.5, 0, 0, 0.5, 10.3, 0] }, scale(2, 2));
    // Square, and moved inside a lift that turns: askew on the page.
    clips.add(box, turn(0.2));
    expect(clips.square).toEqual([{ x: 21, y: 0, width: 300, height: 200, radius: [12, 12, 12, 12] }]);
    expect(clips.corners).toHaveLength(1);
    expect(clips.askew).toHaveLength(2);
    const expected = times(scale(2, 2), map);
    clips.askew[0]!.map.forEach((value, index) => expect(value).toBeCloseTo(expected[index]!, 9));
    expect(clips.askew[0]!.clip).toMatchObject(box);
    expect(clips.askew[1]!.map).toEqual(turn(0.2));
  });

  it('cuts along its own edges a clip a mirror puts askew', () => {
    const clips = new DeviceClips();
    clips.add({ x: 0, y: 0, width: 10, height: 10, radius: [0, 0, 0, 0], map: [-1, 0, 0, 1, 20, 0] }, scale(2, 2));
    expect(clips.square).toEqual([]);
    expect(clips.askew[0]!.map).toEqual([-2, 0, 0, 2, 40, 0]);
  });

  it('draws a faded lift and the lifts inside it as one, faded once', () => {
    const still = { opacity: 1, x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0, moving: true };
    const lift = (id: string, within?: string): SurfaceLiftUpdate => ({
      ...update({ pivotX: 0, pivotY: 0, layers: [] }),
      id,
      opacity: 1,
      ...(within === undefined ? {} : { within })
    });
    const updates = [lift('dialog'), lift('card', 'dialog'), lift('badge', 'dialog'), lift('toast'), lift('alone')];
    const fading = [{ ...still, opacity: 0.4 }, still, { ...still, opacity: 0.5 }, still, { ...still, opacity: 0.3 }];
    expect(liftGroups(updates, fading)).toEqual([
      // The dialog fading: it and the two inside it drawn as one, then faded by its opacity.
      { from: 0, to: 3, alpha: 0.4 },
      { from: 3, to: 4, alpha: null },
      // Faded, but holding none: drawn alone, at its own opacity.
      { from: 4, to: 5, alpha: null }
    ]);
    // Unfaded: each alone, as before.
    expect(
      liftGroups(
        updates,
        updates.map(() => still)
      ).every(group => group.alpha === null)
    ).toBe(true);
    // One inside one inside it is in its group too, and the one between them groups again inside it.
    const deep = [lift('dialog'), lift('card', 'dialog'), lift('dot', 'card'), lift('badge', 'dialog'), lift('toast')];
    const deepFading = [{ ...still, opacity: 0.4 }, { ...still, opacity: 0.5 }, still, still, still];
    expect(liftGroups(deep, deepFading)).toEqual([
      { from: 0, to: 4, alpha: 0.4 },
      { from: 4, to: 5, alpha: null }
    ]);
    expect(liftGroups(deep, deepFading, 1, 4)).toEqual([
      { from: 1, to: 3, alpha: 0.5 },
      { from: 3, to: 4, alpha: null }
    ]);
    // Faded by what it lies in (its base opacity) as well.
    expect(liftGroups([{ ...lift('dialog'), opacity: 0.5 }, lift('card', 'dialog')], [still, still])).toEqual([
      { from: 0, to: 2, alpha: 0.5 }
    ]);
  });

  it('cuts on the processor only the squares of the rounded corners, out to whole pixels, inside the box', () => {
    const box = { left: 0, top: 0, right: 400, bottom: 300 };
    const frame = {
      x: 10.5,
      y: 20.25,
      width: 300,
      height: 200,
      radius: [12, 12, 0, 6] as [number, number, number, number]
    };
    expect(cornerPatches(box, [frame])).toEqual([
      { left: 10, top: 20, right: 23, bottom: 33 },
      { left: 298, top: 20, right: 311, bottom: 33 },
      { left: 10, top: 214, right: 17, bottom: 221 }
    ]);
    // Cut off by the box, and left out where the box leaves none of it.
    expect(cornerPatches({ left: 15, top: 25, right: 290, bottom: 300 }, [frame])).toEqual([
      { left: 15, top: 25, right: 23, bottom: 33 },
      { left: 15, top: 214, right: 17, bottom: 221 }
    ]);
  });

  it('makes one patch of corners whose squares overlap', () => {
    const box = { left: 0, top: 0, right: 400, bottom: 300 };
    const outer = { x: 10, y: 10, width: 300, height: 200, radius: [20, 0, 0, 0] as [number, number, number, number] };
    const inner = { x: 25, y: 25, width: 100, height: 100, radius: [10, 0, 0, 0] as [number, number, number, number] };
    expect(cornerPatches(box, [outer, inner])).toEqual([{ left: 10, top: 10, right: 35, bottom: 35 }]);
  });

  it('covers a box less its holes once, with boxes that do not overlap', () => {
    const box = { left: 0, top: 0, right: 100, bottom: 80 };
    const holes = [
      { left: 0, top: 0, right: 10, bottom: 10 },
      { left: 90, top: 0, right: 100, bottom: 10 },
      { left: 40, top: 70, right: 50, bottom: 80 }
    ];
    const bands = bandsAround(box, holes);
    const covered = new Map<string, number>();
    for (const band of bands) {
      for (let y = band.top; y < band.bottom; y++) {
        for (let x = band.left; x < band.right; x++) {
          covered.set(`${x},${y}`, (covered.get(`${x},${y}`) ?? 0) + 1);
        }
      }
    }
    for (let y = 0; y < 80; y++) {
      for (let x = 0; x < 100; x++) {
        const inHole = holes.some(hole => x >= hole.left && x < hole.right && y >= hole.top && y < hole.bottom);
        expect(covered.get(`${x},${y}`) ?? 0).toBe(inHole ? 0 : 1);
      }
    }
    expect(bandsAround(box, [])).toEqual([box]);
  });
});

describe('gpuSplit', () => {
  it('gives the GPU every lift when none is drawn from a display list', () => {
    expect(gpuSplit([false, false, false])).toBe(3);
    expect(gpuSplit([])).toBe(0);
  });

  it('gives the GPU the pictures under the lists, and the 2D canvas over it the lists', () => {
    expect(gpuSplit([false, false, true, true])).toBe(2);
    expect(gpuSplit([true])).toBe(0);
  });

  it('gives the 2D canvas every lift when a picture comes after a list, which it must cover', () => {
    expect(gpuSplit([false, true, false])).toBeNull();
    expect(gpuSplit([true, false])).toBeNull();
  });
});
