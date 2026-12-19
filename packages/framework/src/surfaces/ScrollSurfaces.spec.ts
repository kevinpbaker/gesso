import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Box, Column, ScrollView, type UiNode } from 'gesso-core';

import { mountRuntime, type MountedRuntime } from '../app/RuntimeTestUtils';
import type { SurfaceCommand } from './SurfaceProtocol';
import { surfaces } from './SurfaceRegistry';

/**
 * A list the page scrolls: a scroll container that is a surface, its rows
 * in its `surfaceContent`. The page's camera and the list's offset stay
 * one, whichever of them moved.
 */
let ids = 0;
let commands: SurfaceCommand[];

beforeEach(() => {
  commands = [];
  surfaces.attach(command => commands.push(command));
});

afterEach(() => {
  surfaces.attach(null);
});

function list(rows: BehaviorSubject<number> = new BehaviorSubject(100)) {
  const id = `scroll-surface-${++ids}`;
  let scroller: UiNode | null = null;
  const scroll = ScrollView(
    { width: 800, height: 600, surface: id, ref: (node: UiNode | null) => (scroller = node) },
    Column({ width: 800, surfaceContent: true }, Box({ width: 800, height: rows }))
  );
  const mounted = mountRuntime(Box({ width: 800, height: 600 }, scroll));
  drain(mounted);
  return {
    id,
    mounted,
    scrollY: () => mounted.runtime['engine'].recordFor(scroller!)!.scrollY,
    report: (y: number) => surfaces.receive({ type: 'surfaceCamera', id, camera: { x: 0, y, scale: 1 }, moving: true })
  };
}

function drain(mounted: MountedRuntime, limit = 50): void {
  for (let frames = 0; mounted.clock.isPending && frames < limit; frames++) {
    mounted.frame();
  }
}

function of(id: string, kind: SurfaceCommand['kind']): SurfaceCommand[] {
  return commands.filter(command => command.id === id && command.kind === kind);
}

describe('ScrollSurfaces', () => {
  it('tells the page the list scrolls down only, as far as its content goes', () => {
    const { id } = list(new BehaviorSubject(10000));
    expect(of(id, 'configure').at(-1)).toMatchObject({
      gestures: 'camera',
      minScale: 1,
      maxScale: 1,
      axis: 'y',
      bounds: { width: 800, height: 10000 },
      scrollbars: true
    });
  });

  it('scrolls the list where the page puts the camera, and sends nothing back', () => {
    const { id, mounted, report, scrollY } = list(new BehaviorSubject(10000));
    const sets = of(id, 'set').length;
    report(-1234);
    drain(mounted);
    expect(scrollY()).toBe(1234);
    expect(of(id, 'set').length).toBe(sets);
  });

  it('moves the camera when the list scrolls here', () => {
    const { id, mounted, scrollY } = list(new BehaviorSubject(10000));
    mounted.runtime.wheel(400, 300, 0, 300);
    drain(mounted);
    expect(scrollY()).toBeGreaterThan(0);
    expect(of(id, 'set').at(-1)).toEqual({ kind: 'set', id, camera: { x: 0, y: -scrollY(), scale: 1 } });
  });

  it('tells the page the new size when the content grows', () => {
    const rows = new BehaviorSubject(10000);
    const { id, mounted } = list(rows);
    rows.next(12000);
    drain(mounted);
    expect(of(id, 'configure').at(-1)).toMatchObject({ bounds: { width: 800, height: 12000 } });
  });

  it('configures once while nothing changes', () => {
    const { id, mounted, report } = list(new BehaviorSubject(10000));
    const configured = of(id, 'configure').length;
    for (let y = -10; y > -500; y -= 10) {
      report(y);
      drain(mounted);
    }
    expect(of(id, 'configure').length).toBe(configured);
  });
});
