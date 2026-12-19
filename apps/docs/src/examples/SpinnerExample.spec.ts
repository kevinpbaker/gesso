import { describe, expect, it, vi } from 'vitest';

import { Spinner } from 'gesso-components';
import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { StudioWaits } from './SpinnerExample';

const mount = (reduced = false) =>
  renderTest(createComponent(StudioWaits, {}), {
    width: 340,
    height: 260,
    onCreate: runtime => runtime.setReducedMotion(reduced)
  });

/**
 * The Spinner page claims: it is a busy `status` named by `label`, or
 * "Loading" with none; it turns about its own middle; and it keeps
 * turning when the reader has asked for reduced motion.
 */
describe('the docs spinner example', () => {
  it('announces each wait as busy, by the name of its work', () => {
    const ui = mount();

    expect(ui.getAllByRole('status')).toHaveLength(3);
    expect(ui.getByRole('status', { name: 'Syncing stock' })).toHaveSemantics({
      role: 'status',
      name: 'Syncing stock',
      states: ['busy']
    });
    // A spinner has no value to report: it cannot say how much is left.
    expect(ui.getSemantics(ui.getByRole('status', { name: 'Syncing stock' })).valueNow).toBeUndefined();
  });

  it('is still announced with no label, as Loading', () => {
    const ui = renderTest(createComponent(Spinner, {}), { width: 40, height: 40 });

    expect(ui.getByRole('status', { name: 'Loading' })).toHaveSemantics({ states: ['busy'] });
  });

  it('turns about its own middle rather than its corner', () => {
    const ui = mount();
    const spinner = ui.getByRole('status', { name: 'Syncing stock' });

    // The pivot is half the side, which is what makes this a turn on
    // the spot instead of a swing across the row.
    expect(spinner.properties.get('transform')).toMatchObject({ x: 10, y: 10 });
  });

  it('turns from the frame clock, and keeps turning under reduced motion', async () => {
    for (const reduced of [false, true]) {
      // A step is 110 ms and the runtime waits it out with a timer, so
      // the timers are fake from the start: one armed under the real
      // ones would never fire here.
      vi.useFakeTimers();
      try {
        const ui = mount(reduced);
        await vi.advanceTimersByTimeAsync(0);
        const spinner = ui.getByRole('status', { name: 'Syncing stock' });
        const first = spinner.properties.get('transform');

        await vi.advanceTimersByTimeAsync(150);
        ui.frame(150);

        expect(spinner.properties.get('transform')).not.toEqual(first);
        // Still the same pivot: only the rotation moved.
        expect(spinner.properties.get('transform')).toMatchObject({ x: 10, y: 10 });
      } finally {
        vi.useRealTimers();
      }
    }
  });
});
