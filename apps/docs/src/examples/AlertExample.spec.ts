import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ClassBookings } from './AlertExample';

const mount = () => renderTest(createComponent(ClassBookings, {}), { width: 340, height: 480 });

/**
 * The Alert page claims: `live={false}` is a named region with nothing
 * to announce; `danger` is an assertive `alert` and any other live tone
 * a polite `status`; the prose and the controls inside a banner stay
 * readable and reachable; Dismiss is a real button that calls
 * `onDismiss` and leaves removing the banner to the app.
 */
describe('the docs alert example', () => {
  it('leaves the standing banner as a named region with no live region', () => {
    const ui = mount();
    const record = ui.getSemantics(ui.getByRole('region'));

    expect(record.label).toBe('Kiln maintenance on Friday');
    expect(record.live).toBeUndefined();
  });

  it('interrupts for the declined card and waits its turn for the sync', () => {
    const ui = mount();
    const failure = ui.getSemantics(ui.getByRole('alert'));
    expect(failure.label).toBe('Card declined');
    expect(failure.live).toBe('assertive');

    ui.fireEvent.click(ui.getByRole('button', { name: 'Sync seats' }));
    ui.frame();

    const sync = ui.getSemantics(ui.getByRole('status'));
    expect(sync.label).toBe('Syncing class seats');
    expect(sync.live).toBe('polite');
  });

  it('keeps the prose and the action inside a banner readable and reachable', () => {
    const ui = mount();

    expect(ui.getByText("Friday's glazing class moves to Saturday at the same time.")).toBeDefined();
    expect(ui.getByRole('button', { name: 'Email Aiko' })).toBeDefined();
  });

  it('dismisses by the app removing the banner', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Dismiss' }));
    ui.frame();

    expect(ui.queryByRole('alert')).toBeNull();
    expect(ui.getByRole('region')).toBeDefined();
  });

  it('only draws a dismiss control on the banner that was given one', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Sync seats' }));
    ui.frame();

    expect(ui.getAllByRole('button', { name: 'Dismiss' })).toHaveLength(1);
  });
});
