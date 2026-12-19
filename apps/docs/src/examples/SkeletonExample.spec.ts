import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { TeamList } from './SkeletonExample';

/**
 * The Skeleton page claims: a stand-in row has the real row's box, so
 * nothing under the list moves when the team arrives; the list says it
 * is loading once, not once per bar; and reloading brings the
 * stand-ins back.
 *
 * Fake timers, because the arrival is a `setTimeout`.
 */
const mount = () => renderTest(createComponent(TeamList, {}), { width: 340, height: 480 });

/** Every grey stand-in in the tree. */
const greyBlocks = (ui: ReturnType<typeof mount>) =>
  ui.allNodes().filter(node => node.properties.get('backgroundColor') === 'placeholder');

const arrive = (ui: ReturnType<typeof mount>) => {
  vi.advanceTimersByTime(2400);
  ui.frame(2400);
};

describe('the docs skeleton example', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps what is under the list in place when the team arrives', () => {
    const ui = mount();
    const waiting = ui.getLayout(ui.getByRole('button', { name: 'Invite a teammate' }));

    arrive(ui);

    expect(ui.getByText('Marisol Vega')).toBeTruthy();
    const arrived = ui.getLayout(ui.getByRole('button', { name: 'Invite a teammate' }));
    expect(arrived.y).toBe(waiting.y);
    expect(arrived.height).toBe(waiting.height);
  });

  it('says it is loading once for the list, not once per bar', () => {
    const ui = mount();

    expect(greyBlocks(ui).length).toBeGreaterThan(6);
    expect(ui.getAllByRole('status')).toHaveLength(1);
    expect(ui.getByRole('status')).toHaveSemantics({ name: 'Loading the team', states: ['busy'] });
  });

  it('drops the status and the stand-ins once the team is there', () => {
    const ui = mount();
    const waiting = greyBlocks(ui).length;

    arrive(ui);

    expect(ui.queryByRole('status')).toBeNull();
    // An initials avatar shares the stand-ins' ground, so the count
    // falls to one avatar per row rather than to zero.
    expect(greyBlocks(ui).length).toBeLessThan(waiting);
    expect(ui.getByText('Luca Bianchi')).toBeTruthy();
  });

  it('goes back to the stand-ins on reload', () => {
    const ui = mount();
    arrive(ui);
    const loaded = greyBlocks(ui).length;

    ui.fireEvent.click(ui.getByRole('button', { name: 'Reload' }));
    ui.frame();

    expect(greyBlocks(ui).length).toBeGreaterThan(loaded);
    expect(ui.getByRole('status')).toHaveSemantics({ name: 'Loading the team' });
    expect(ui.queryByText('Kenji Arai')).toBeNull();
  });
});
