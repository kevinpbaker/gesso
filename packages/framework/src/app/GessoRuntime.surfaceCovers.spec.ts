import { describe, expect, it } from 'vitest';

import { Box, Column, UiManualFrameClock } from 'gesso-core';
import { OverlayService } from '../overlay/OverlayService';
import type { SurfaceRuntimeUpdate } from '../surfaces/SurfaceProtocol';
import { GessoRuntime } from './GessoRuntime';
import { mockCanvas } from './RuntimeTestUtils';

/**
 * What the overlay layer draws over a surface reaches the page with the
 * surfaces, as covers: the page pans a camera surface on the wheel
 * itself, and over a dialog that wheel is the dialog's, to scroll.
 */
describe('GessoRuntime surface covers', () => {
  function mount() {
    let clock!: UiManualFrameClock;
    const runtime = new GessoRuntime({
      root: Column({ width: 800, height: 600 }, Box({ flex: 1, surface: 'board', backgroundColor: '#ffffff' })),
      canvas: mockCanvas(800, 600),
      width: 800,
      height: 600,
      clock: callback => (clock = new UiManualFrameClock(callback))
    });
    const updates: SurfaceRuntimeUpdate[] = [];
    runtime.onSurfaces(update => updates.push(update));
    runtime.start();
    let now = 0;
    const settle = () => {
      for (let i = 0; i < 50 && clock.isPending; i++) {
        clock.tick((now += 16));
      }
    };
    settle();
    const overlays = runtime['services'].get(OverlayService) as OverlayService;
    const lastCovers = () => updates.filter(update => update.covers !== undefined).at(-1)?.covers;
    return { runtime, settle, overlays, updates, lastCovers };
  }

  it('sends a dialog’s box over the board, and none once it closes', () => {
    const { runtime, settle, overlays, updates, lastCovers } = mount();
    expect(updates.some(update => update.surfaces.some(box => box.id === 'board'))).toBe(true);
    expect(lastCovers() ?? []).toEqual([]);

    overlays.open({ id: 'notes', content: Box({ width: 620, height: 500 }), center: 'both' });
    settle();
    expect(lastCovers()).toEqual([{ x: 90, y: 50, width: 620, height: 500 }]);

    overlays.close('notes');
    settle();
    expect(lastCovers()).toEqual([]);
    runtime.dispose();
  });

  it('sends no covers before there is a surface', () => {
    let clock!: UiManualFrameClock;
    const runtime = new GessoRuntime({
      root: Column({ width: 800, height: 600 }),
      canvas: mockCanvas(800, 600),
      width: 800,
      height: 600,
      clock: callback => (clock = new UiManualFrameClock(callback))
    });
    const updates: SurfaceRuntimeUpdate[] = [];
    runtime.onSurfaces(update => updates.push(update));
    runtime.start();
    (runtime['services'].get(OverlayService) as OverlayService).open({
      id: 'menu',
      content: Box({ width: 100, height: 100 })
    });
    for (let i = 0; i < 50 && clock.isPending; i++) {
      clock.tick(16 * (i + 1));
    }
    expect(updates).toEqual([]);
    runtime.dispose();
  });
});
