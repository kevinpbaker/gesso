import { describe, expect, it } from 'vitest';

import { Column, Paint, ScrollView, type PaintSurface, type UiNode } from 'gesso-core';
import { paintPictures } from 'gesso-core/internal';
import type { BackgroundWorkHost } from './BackgroundWork';
import { mountRuntime } from './RuntimeTestUtils';

/**
 * The background queue's thread, run by hand: its tasks and timers wait
 * until `drain` runs them, on the real clock, which the renderer's
 * deadlines are on. Waited for with a real 40 ms timer instead, a slice
 * a busy machine had not yet run left the pictures unmade.
 */
function heldHost() {
  const waiting: (() => void)[] = [];
  const timers = new Map<number, () => void>();
  let ids = 0;
  const host: BackgroundWorkHost = {
    now: () => performance.now(),
    framePending: () => false,
    yieldTo: run => void waiting.push(run),
    setTimer: run => {
      const id = ++ids;
      timers.set(id, run);
      return id;
    },
    clearTimer: id => void timers.delete(id as number)
  };
  /** Runs every slice the queue asks for, timers included, until it asks for none. */
  const drain = () => {
    for (let turns = 0; turns < 1000; turns++) {
      const next = waiting.shift() ?? timers.values().next().value;
      if (next === undefined) {
        return;
      }
      for (const [id, run] of timers) {
        if (run === next) timers.delete(id);
      }
      next();
    }
    throw new Error('The background queue never ran dry.');
  };
  return { host, drain };
}

/**
 * After a frame, in the gap before the next, the runtime has the
 * renderer make the pictures of painted nodes about to scroll into view
 * (`Canvas2DRenderer.prepareAhead`), so the frame one arrives in runs no
 * painter.
 */
describe('pictures made ahead of a scroll', () => {
  it('makes the picture of a painted node just below the view between frames', () => {
    const painted: string[] = [];
    const nodes: UiNode[] = [];
    const row = (name: string) =>
      Paint({
        height: 200,
        flexShrink: 0,
        ref: (node: UiNode | null) => void (node !== null && nodes.push(node)),
        paint: {
          draw(surface: PaintSurface, box) {
            painted.push(name);
            surface.beginPath();
            surface.rect(0, 0, box.width, box.height);
            surface.fillColor('#336699');
            surface.fill();
          },
          inputs: [name]
        }
      });
    const background = heldHost();
    const { frame } = mountRuntime(
      ScrollView(
        { width: 400, height: 300 },
        Column({}, row('top'), row('next'), row('below'), row('far'), row('farther'))
      ),
      { width: 400, height: 300, backgroundHost: background.host }
    );
    frame(0);
    expect(painted).toEqual(['top', 'next']);

    // The background queue's slices after the frame, run to the end.
    background.drain();
    expect(painted).toEqual(['top', 'next', 'below', 'far']);
    expect(nodes.map(node => paintPictures.hasPicture(node))).toEqual([true, true, true, true, false]);
  });
});
