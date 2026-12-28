import { describe, expect, it, vi } from 'vitest';

import { UiNodeType, type UiPaint } from 'gesso-core';
import { PaintRecorder } from 'gesso-core/internal';
import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { PackingBench } from './ProgressBarExample';

const mount = () => renderTest(createComponent(PackingBench, {}), { width: 340, height: 300 });

/**
 * The ProgressBar page claims: a bar with a value reports it against
 * its own range and follows it; a bar with no value reports `busy` and
 * no value at all; and the sweep is a fraction of the track, so it
 * follows the bar when the bar is resized.
 */
describe('the docs progress bar example', () => {
  it('reports the value against its own range', () => {
    const ui = mount();
    const bar = ui.getByRole('progressbar', { name: 'Orders packed' });

    expect(bar).toHaveSemantics({ role: 'progressbar', name: 'Orders packed' });
    // The count as it stands, not a fraction the caller worked out.
    expect(ui.getSemantics(bar)).toMatchObject({ valueNow: 2, valueMin: 0, valueMax: 6 });
  });

  it('follows the value as orders are packed, and the button stops at the end', () => {
    const ui = mount();
    const bar = ui.getByRole('progressbar', { name: 'Orders packed' });

    for (let press = 0; press < 4; press++) {
      ui.fireEvent.click(ui.getByRole('button', { name: 'Pack next order' }));
      ui.frame();
    }

    expect(ui.getSemantics(bar).valueNow).toBe(6);
    expect(ui.getByText('6 of 6 packed')).toBeDefined();
    expect(ui.getByRole('button', { name: 'Pack next order' })).toHaveSemantics({ disabled: true });

    ui.fireEvent.click(ui.getByRole('button', { name: 'Start again' }));
    ui.frame();
    expect(ui.getSemantics(bar).valueNow).toBe(0);
  });

  it('says busy and no value at all while it is indeterminate', () => {
    const ui = mount();
    const bar = ui.getByRole('progressbar', { name: 'Reading the stock file' });

    // ARIA omits the value rather than reporting zero: zero is a
    // stronger and different claim than unknown.
    expect(bar).toHaveSemantics({ role: 'progressbar', name: 'Reading the stock file', states: ['busy'] });
    expect(ui.getSemantics(bar).valueNow).toBeUndefined();
    expect(ui.getSemantics(bar).valueMin).toBeUndefined();
    expect(ui.getSemantics(bar).valueMax).toBeUndefined();
  });

  it('sweeps the indeterminate sliver across the track as a percentage of it', async () => {
    vi.useFakeTimers();
    try {
      const ui = mount();
      await vi.advanceTimersByTimeAsync(0);
      const track = ui.getByRole('progressbar', { name: 'Reading the stock file' });
      // Under the fragment `show` leaves where the sliver goes, since the
      // bar swaps sliver and fill as its value comes and goes.
      let sliver = track.firstChild;
      while (sliver !== null && sliver.type === UiNodeType.Fragment) {
        sliver = sliver.firstChild;
      }
      if (sliver === null) {
        throw new Error('The indeterminate bar has no sliver.');
      }

      // Painted at a fraction of a box the track's size, so a step of
      // the sweep is a new picture rather than a layout change.
      const at = (width: number): number => {
        const recorder = new PaintRecorder();
        (sliver!.properties.get('paint') as UiPaint).draw(recorder, {
          width,
          height: 6,
          paddingTop: 0,
          paddingRight: 0,
          paddingBottom: 0,
          paddingLeft: 0,
          scale: 1
        });
        const shape = recorder.finish().ops.find(op => op.op === 'roundRect');
        return shape !== undefined && shape.op === 'roundRect' ? shape.x : Number.NaN;
      };
      const first = at(240);
      // A step is 90 ms, and the runtime waits it out with a timer
      // rather than taking a frame it would draw nothing on.
      await vi.advanceTimersByTimeAsync(200);
      ui.frame(200);

      const later = at(240);
      expect(later).not.toEqual(first);
      // A fraction of the track, so the sweep follows the bar when the
      // bar is resized.
      expect(later).toBeGreaterThan(0);
      expect(at(480)).toBeCloseTo(later * 2);
    } finally {
      vi.useRealTimers();
    }
  });
});
