import { describe, expect, it } from 'vitest';

import {
  BOX_HANDLES,
  boxHandlePoint,
  boxHandlesAt,
  holdAngle,
  measureBetween,
  readoutText,
  resizeRect,
  snapMove,
  snapPoint,
  spacingShift,
  unionRect
} from './geometry';

const R = { x: 100, y: 100, width: 200, height: 100 };

describe('resizeRect', () => {
  it('moves only its own side from a side handle', () => {
    expect(resizeRect(R, 'e', 30, 50)).toEqual({ x: 100, y: 100, width: 230, height: 100 });
    expect(resizeRect(R, 'n', 30, -20)).toEqual({ x: 100, y: 80, width: 200, height: 120 });
    expect(resizeRect(R, 'w', 50, 0)).toEqual({ x: 150, y: 100, width: 150, height: 100 });
  });

  it('moves two sides from a corner, and keeps the proportions with Shift', () => {
    expect(resizeRect(R, 'se', 20, 10)).toEqual({ x: 100, y: 100, width: 220, height: 110 });
    const kept = resizeRect(R, 'se', 100, 0, true);
    expect(kept.width / kept.height).toBeCloseTo(2, 9);
    expect(kept.width).toBeCloseTo(300, 9);
    const nw = resizeRect(R, 'nw', -100, 0, true);
    expect(nw).toEqual({ x: 0, y: 50, width: 300, height: 150 });
  });

  it('turns over rather than going negative', () => {
    expect(resizeRect(R, 'e', -300, 0)).toEqual({ x: 0, y: 100, width: 100, height: 100 });
  });
});

describe('snapping', () => {
  it('snaps a point to the nearest target in reach, else lines it up, else the grid', () => {
    const targets = [
      { x: 50, y: 50, kind: 'end' },
      { x: 200, y: 10 }
    ];
    expect(snapPoint({ x: 54, y: 47 }, targets, { reach: 8 }).hit).toEqual({
      point: { x: 50, y: 50 },
      kind: 'end',
      guides: []
    });
    const lined = snapPoint({ x: 203, y: 120 }, targets, { reach: 8, grid: 10 });
    expect(lined.point).toEqual({ x: 200, y: 120 });
    // From the point to the target it lined up with, each marked.
    expect(lined.hit?.guides).toEqual([{ axis: 'x', at: 200, from: 10, to: 120, marks: [10, 120] }]);
    expect(snapPoint({ x: 123, y: 127 }, targets, { reach: 8, grid: 10 }).point).toEqual({ x: 120, y: 130 });
    expect(snapPoint({ x: 123, y: 127 }, [], { reach: 8 }).hit).toBeNull();
  });

  it('lines a moving box up with others by edges and centres, each axis on its own', () => {
    const other = { x: 400, y: 0, width: 100, height: 50 };
    const moved = snapMove({ x: 396, y: 300, width: 50, height: 50 }, [other], { reach: 6 });
    expect(moved.dx).toBe(4);
    expect(moved.dy).toBe(0);
    // From the other's top corner on the line to the moving box's bottom one, each corner marked.
    expect(moved.hit?.guides).toEqual([{ axis: 'x', at: 400, from: 0, to: 350, marks: [0, 50, 300, 350] }]);
  });

  it('marks a centre that lined up at its middle, not its corners', () => {
    const other = { x: 0, y: 0, width: 100, height: 40 };
    const moved = snapMove({ x: 27, y: 200, width: 50, height: 20 }, [other], { reach: 6 });
    expect(moved.dx).toBe(-2);
    expect(moved.hit?.guides).toEqual([{ axis: 'x', at: 50, from: 20, to: 210, marks: [20, 210] }]);
  });

  it('snaps a box midway between two level with it, and shows both gaps', () => {
    const left = { x: 0, y: 0, width: 100, height: 100 };
    const right = { x: 300, y: 20, width: 100, height: 100 };
    const moved = snapMove({ x: 147, y: 200 - 170, width: 100, height: 60 }, [left, right], { reach: 6 });
    expect(moved.dx).toBe(3);
    expect(moved.hit?.kind).toBe('spacing');
    expect(moved.hit?.spacings?.map(each => [each.from, each.to, each.text])).toEqual([
      [100, 150, '50'],
      [250, 300, '50']
    ]);
  });

  it('snaps a box on past a pair at the gap they keep, either way', () => {
    const a = { x: 0, y: 0, width: 50, height: 50 };
    const b = { x: 80, y: 0, width: 50, height: 50 };
    // 30 apart: after b, at 160.
    expect(spacingShift({ x: 163, y: 10, width: 40, height: 40 }, [a, b], 'x', 6)?.shift).toBe(-3);
    // Before a, at -70.
    expect(spacingShift({ x: -68, y: 10, width: 40, height: 40 }, [a, b], 'x', 6)?.shift).toBe(-2);
    // Down a column too.
    const c = { x: 0, y: 80, width: 50, height: 50 };
    expect(spacingShift({ x: 10, y: 158, width: 40, height: 40 }, [a, c], 'y', 6)?.shift).toBe(2);
    // Out of reach, or not level with them: none.
    expect(spacingShift({ x: 175, y: 10, width: 40, height: 40 }, [a, b], 'x', 6)).toBeNull();
    expect(spacingShift({ x: 163, y: 200, width: 40, height: 40 }, [a, b], 'x', 6)).toBeNull();
  });

  it('lines an edge up rather than a gap when the edge is nearer', () => {
    const left = { x: 0, y: 0, width: 100, height: 100 };
    const right = { x: 300, y: 0, width: 100, height: 100 };
    const above = { x: 141, y: -200, width: 10, height: 10 };
    const moved = snapMove({ x: 142, y: 10, width: 100, height: 60 }, [left, right, above], { reach: 6 });
    expect(moved.dx).toBe(-1);
    expect(moved.hit?.spacings).toBeUndefined();
  });
});

describe('measureBetween', () => {
  it('measures the gaps to a box apart, on each axis it is apart on', () => {
    const from = { x: 0, y: 0, width: 100, height: 50 };
    expect(measureBetween(from, { x: 130, y: 10, width: 20, height: 20 })).toEqual([
      { axis: 'x', from: 100, to: 130, at: 25, text: '30' }
    ]);
    expect(measureBetween(from, { x: 150, y: 80, width: 20, height: 20 }).map(each => [each.axis, each.text])).toEqual([
      ['x', '50'],
      ['y', '30']
    ]);
  });

  it('measures each side to the side round it when one holds the other', () => {
    const inner = { x: 10, y: 20, width: 50, height: 30 };
    const outer = { x: 0, y: 0, width: 100, height: 100 };
    expect(measureBetween(inner, outer).map(each => each.text)).toEqual(['10', '40', '20', '50']);
  });
});

describe('snap marks', () => {
  it('drops a point on a point before lining edges up', () => {
    const moved = snapMove({ x: 0, y: 0, width: 10, height: 10 }, [], {
      reach: 6,
      points: [{ x: 10, y: 10 }],
      targets: [{ x: 13, y: 12, kind: 'end' }]
    });
    expect([moved.dx, moved.dy]).toEqual([3, 2]);
    expect(moved.hit?.kind).toBe('end');
  });

  it('drops the closest of many points on its target, as trying every pair would', () => {
    // 100 by 100 of each: past what is tried pair by pair.
    const points = Array.from({ length: 100 }, (_, i) => ({ x: (i % 10) * 97.3, y: Math.floor(i / 10) * 61.1 }));
    const targets = Array.from({ length: 100 }, (_, i) => ({
      x: (i % 10) * 101.7 + 2,
      y: Math.floor(i / 10) * 59.9 - 3,
      kind: `t${i}`
    }));
    const moved = snapMove({ x: 0, y: 0, width: 10, height: 10 }, [], { reach: 6, points, targets });
    let best = { d: Infinity, dx: 0, dy: 0, kind: '' };
    for (const p of points) {
      for (const t of targets) {
        const d = Math.hypot(t.x - p.x, t.y - p.y);
        if (d <= 6 && d < best.d) best = { d, dx: t.x - p.x, dy: t.y - p.y, kind: t.kind };
      }
    }
    expect(best.kind).not.toBe('');
    expect([moved.dx, moved.dy, moved.hit?.kind]).toEqual([best.dx, best.dy, best.kind]);
    // Across a cell's edge too: the target is in the next cell over.
    const far = Array.from({ length: 80 }, (_, i) => ({ x: -10000 - i * 50, y: -10000 }));
    const across = snapMove({ x: 0, y: 0, width: 1, height: 1 }, [], {
      reach: 6,
      points: [...far, { x: 5999, y: 5999 }],
      targets: [...far.map(p => ({ x: p.x, y: p.y + 500 })), { x: 6001, y: 6001, kind: 'over' }]
    });
    expect([across.dx, across.dy, across.hit?.kind]).toEqual([2, 2, 'over']);
  });

  it('snaps a move to the grid by its anchor, from the grid’s own origin', () => {
    // A grid of 10 crossing at 3, 7: the anchor at 21, 30 goes to 23, 27.
    const moved = snapMove({ x: 0, y: 0, width: 50, height: 50 }, [], {
      reach: 1,
      grid: 10,
      gridOrigin: { x: 3, y: 7 },
      anchor: { x: 21, y: 30 }
    });
    expect([moved.dx, moved.dy]).toEqual([2, -3]);
    expect(snapPoint({ x: 21, y: 30 }, [], { reach: 1, grid: 10, gridOrigin: { x: 3, y: 7 } }).point).toEqual({
      x: 23,
      y: 27
    });
  });

  it('holds a line to 45° steps at its length', () => {
    const held = holdAngle({ x: 0, y: 0 }, { x: 100, y: 10 });
    expect(held.x).toBeCloseTo(Math.hypot(100, 10), 9);
    expect(held.y).toBeCloseTo(0, 9);
  });
});

describe('readoutText', () => {
  it('says a length and an angle, a box, and a move, in the app’s units', () => {
    expect(readoutText('length', { x: 0, y: 0 }, { x: 300, y: -400 }, { scale: 2, unit: 'mm' })).toBe('250 mm at 53°');
    expect(readoutText('box', { x: 0, y: 0 }, { x: 300, y: 200 })).toBe('300 × 200');
    expect(readoutText('move', { x: 0, y: 0 }, { x: 20, y: 10 }, { yUp: true })).toBe('Δx 20  Δy −10');
  });
});

describe('boxes', () => {
  it('puts the eight handles on corners and side middles, and unites boxes', () => {
    expect(boxHandlePoint(R, 'n')).toEqual({ x: 200, y: 100 });
    expect(boxHandlePoint(R, 'se')).toEqual({ x: 300, y: 200 });
    expect(unionRect([R, { x: 0, y: 0, width: 10, height: 10 }])).toEqual({ x: 0, y: 0, width: 300, height: 200 });
  });
});

describe('snap labels', () => {
  it('carries a target’s label to the hit, for a point and for a move', () => {
    const targets = [{ x: 50, y: 50, kind: 'centre', label: 'center' }];
    expect(snapPoint({ x: 52, y: 49 }, targets, { reach: 8 }).hit?.label).toBe('center');
    const moved = snapMove({ x: 0, y: 0, width: 10, height: 10 }, [], {
      reach: 8,
      points: [{ x: 47, y: 47 }],
      targets
    });
    expect(moved.hit?.label).toBe('center');
    expect(snapPoint({ x: 52, y: 49 }, [{ x: 50, y: 50 }], { reach: 8 }).hit?.label).toBeUndefined();
  });
});

describe('boxHandlesAt', () => {
  it('shows all eight on a box with room, and only the corners on a short one', () => {
    expect(boxHandlesAt({ x: 0, y: 0, width: 200, height: 100 }, 1, 28)).toEqual(BOX_HANDLES);
    // A line of text 14 tall, drawn at 57%: 8 on screen.
    expect(boxHandlesAt({ x: 0, y: 0, width: 120, height: 14 }, 0.57, 28)).toEqual(['nw', 'ne', 'se', 'sw']);
    expect(boxHandlesAt({ x: 0, y: 0, width: 120, height: 14 }, 4, 28)).toEqual(BOX_HANDLES);
  });
});
