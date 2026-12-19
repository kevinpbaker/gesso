import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { Box, Column, ScrollView, type UiHoldState, type UiNode, type UiTransform } from 'gesso-core';

import { mountRuntime, type MountedRuntime } from './RuntimeTestUtils';

/**
 * `holdUnseen` under a list that scrolls: a page of flows, each step a held
 * picture, a hundred of them under one list. A frame that only scrolled
 * judges only the pictures it may have carried across an edge; what each is
 * told stays what judging them all would tell it.
 */
const ROWS = 100;
const ROW = 100;
const MARGIN = 50;

function list(options: { transform?: Partial<UiTransform>; tall?: BehaviorSubject<number> } = {}) {
  const states: (UiHoldState | undefined)[] = Array.from({ length: ROWS }, () => undefined);
  let scroller: UiNode | null = null;
  const rows = Array.from({ length: ROWS }, (_, at) =>
    Box({
      width: 200,
      height: at === 3 && options.tall !== undefined ? options.tall : ROW,
      holdUnseen: { margin: MARGIN, hold: false, onChange: state => (states[at] = state) }
    })
  );
  const scroll = ScrollView(
    { width: 800, height: 600, ref: (node: UiNode | null) => (scroller = node) },
    Column({ width: 800 }, ...rows)
  );
  const mounted = mountRuntime(
    options.transform === undefined ? scroll : Box({ width: 800, height: 600, transform: options.transform }, scroll)
  );
  drain(mounted);
  const scrollY = () => mounted.runtime['engine'].recordFor(scroller!)!.scrollY;
  return { mounted, states, scrollY };
}

function drain(mounted: MountedRuntime, limit = 50): void {
  for (let frames = 0; mounted.clock.isPending && frames < limit; frames++) {
    mounted.frame();
  }
}

/** Where each row stands at this scroll, as judging them all decides: rows `ROW` tall, one under another. */
function expected(scrollY: number, scale = 1, heights: (at: number) => number = () => ROW): UiHoldState[] {
  let top = 0;
  return Array.from({ length: ROWS }, (_, at) => {
    const y = (top - scrollY) * scale;
    const height = heights(at) * scale;
    top += heights(at);
    return y + height > -MARGIN && y < 600 + MARGIN ? 'seen' : 'away';
  });
}

describe('holdUnseen under a list that scrolls', () => {
  it('tells each row where it stands at every step, down and back up', () => {
    const { mounted, states, scrollY } = list();
    expect(states).toEqual(expected(0));
    for (const step of [...Array.from({ length: 120 }, () => 37), ...Array.from({ length: 100 }, () => -41)]) {
      mounted.runtime.wheel(400, 300, 0, step);
      drain(mounted);
      expect(states).toEqual(expected(scrollY()));
    }
    expect(scrollY()).toBeGreaterThan(0);
  });

  it('walks only the rows near an edge to the screen on a frame that only scrolled', () => {
    const { mounted, scrollY } = list();
    const walked = vi.spyOn(mounted.runtime['engine'], 'screenBoxVia');
    let frames = 0;
    for (let step = 0; step < 60; step++) {
      mounted.runtime.wheel(400, 300, 0, 23);
      const before = mounted.frames.length;
      drain(mounted);
      frames += mounted.frames.length - before;
    }
    expect(scrollY()).toBe(60 * 23);
    expect(frames).toBeGreaterThan(0);
    // Judging them all is a hundred a frame; a step of 23 carries one or two rows across each edge.
    expect(walked.mock.calls.length).toBeLessThan(frames * 10);
  });

  it('judges them all again when a row is laid out anew', () => {
    const tall = new BehaviorSubject(ROW);
    const { mounted, states, scrollY } = list({ tall });
    mounted.runtime.wheel(400, 300, 0, 300);
    drain(mounted);
    // Row 3 grows, and every row under it moves down with no scroll at all.
    tall.next(900);
    drain(mounted);
    const heights = (at: number) => (at === 3 ? 900 : ROW);
    expect(states).toEqual(expected(scrollY(), 1, heights));
    for (let step = 0; step < 30; step++) {
      mounted.runtime.wheel(400, 300, 0, 29);
      drain(mounted);
      expect(states).toEqual(expected(scrollY(), 1, heights));
    }
  });

  it('judges them all on each scroll of a list under a transform, which scales what it moves', () => {
    const { mounted, states, scrollY } = list({ transform: { scaleX: 3, scaleY: 3, x: 0, y: 0 } });
    expect(states).toEqual(expected(0, 3));
    for (let step = 0; step < 40; step++) {
      mounted.runtime.wheel(100, 100, 0, 19);
      drain(mounted);
      expect(states).toEqual(expected(scrollY(), 3));
    }
    expect(scrollY()).toBeGreaterThan(0);
  });
});
