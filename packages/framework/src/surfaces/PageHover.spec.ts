import { describe, expect, it } from 'vitest';

import { PageHover, PROVISIONAL_MS } from './PageHover';

const UNCLIPPED = [-Infinity, -Infinity, Infinity, Infinity];

/** A page hover holding one subtree on surface 'board': box 0 at 0..50, box 1 at 100..150, squares. */
function hoverWithBoxes(): PageHover {
  const hover = new PageHover();
  hover.apply([
    {
      surface: 'board',
      roots: [7],
      changed: [
        {
          root: 7,
          boxes: new Float64Array([0, 0, 50, 50, ...UNCLIPPED, 100, 100, 150, 150, ...UNCLIPPED]),
          color: '#00f',
          width: 1
        }
      ]
    }
  ]);
  return hover;
}

const always = (): boolean => true;
const never = (): boolean => false;

describe('PageHover', () => {
  it('outlines the box under the pointer on the move, and hides the worker hover until it catches up', () => {
    const hover = hoverWithBoxes();
    expect(hover.move('board', 10, 10, 0)).toBe(true);
    expect(hover.outlineOn('board')).toEqual({ x0: 0, y0: 0, x1: 50, y1: 50, color: '#00f', width: 1 });
    expect(hover.outlineOn('other')).toBeNull();
    expect(hover.hidesWorkerHover()).toBe(true);
    // The move goes to the worker, and it draws a frame after it.
    hover.moveSent(1);
    expect(hover.ack(1, new Set(['board']), always)).toBe(true);
    expect(hover.outlineOn('board')).toBeNull();
    expect(hover.hidesWorkerHover()).toBe(false);
  });

  it('draws nothing of its own while the pointer stays on what the worker drew', () => {
    const hover = hoverWithBoxes();
    hover.move('board', 10, 10, 0);
    hover.moveSent(1);
    hover.ack(1, new Set(['board']), always);
    expect(hover.move('board', 20, 20, 10)).toBe(false);
    expect(hover.outlineOn('board')).toBeNull();
  });

  it('keeps its outline through a frame drawn before the move reached the worker', () => {
    const hover = hoverWithBoxes();
    hover.moveSent(1);
    hover.move('board', 110, 110, 0);
    expect(hover.ack(1, new Set(['board']), always)).toBe(false);
    expect(hover.outlineOn('board')?.x0).toBe(100);
    // A frame with no new list says nothing of the hover.
    hover.moveSent(2);
    expect(hover.ack(2, new Set(), always)).toBe(false);
    expect(hover.outlineOn('board')?.x0).toBe(100);
  });

  it('hides the worker hover at once when the pointer leaves every box', () => {
    const hover = hoverWithBoxes();
    hover.move('board', 10, 10, 0);
    hover.moveSent(1);
    hover.ack(1, new Set(['board']), always);
    expect(hover.move('board', 70, 70, 10)).toBe(true);
    expect(hover.hidesWorkerHover()).toBe(true);
    expect(hover.outlineOn('board')).toBeNull();
    expect(hover.move(null, 0, 0, 20)).toBe(false);
  });

  it('gives way when the worker does not catch up in time', () => {
    const hover = hoverWithBoxes();
    hover.move('board', 10, 10, 0);
    expect(hover.expire(PROVISIONAL_MS - 1)).toBe(false);
    expect(hover.expire(PROVISIONAL_MS)).toBe(true);
    expect(hover.outlineOn('board')).toBeNull();
    // What it gave way to counts as drawn: the same box is not outlined again, and the next one still is.
    expect(hover.move('board', 20, 20, 200)).toBe(false);
    expect(hover.move('board', 110, 110, 210)).toBe(true);
  });

  it('draws no hover while the worker draws none where the page found one, until it draws one again', () => {
    const hover = hoverWithBoxes();
    hover.move('board', 10, 10, 0);
    hover.moveSent(1);
    hover.ack(1, new Set(['board']), never);
    expect(hover.move('board', 110, 110, 10)).toBe(false);
    expect(hover.outlineOn('board')).toBeNull();
    hover.ack(1, new Set(['board']), always);
    hover.move('board', 70, 70, 20);
    expect(hover.move('board', 110, 110, 30)).toBe(true);
    expect(hover.outlineOn('board')?.x0).toBe(100);
  });

  it('finds the topmost box across subtrees, by the roots order, and forgets a subtree left out', () => {
    const hover = hoverWithBoxes();
    hover.apply([
      {
        surface: 'board',
        roots: [7, 9],
        changed: [{ root: 9, boxes: new Float64Array([0, 0, 30, 30, ...UNCLIPPED]), color: '#f00', width: 2 }]
      }
    ]);
    hover.move('board', 10, 10, 0);
    expect(hover.outlineOn('board')?.color).toBe('#f00');
    hover.apply([{ surface: 'board', roots: [7], changed: [] }]);
    hover.move('board', 11, 11, 1);
    expect(hover.outlineOn('board')?.color).toBe('#00f');
  });
});
