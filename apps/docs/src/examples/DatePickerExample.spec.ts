import { afterEach, describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { HolidayClosure } from './DatePickerExample';

let ui: Rendered;
afterEach(() => ui?.unmount());

const shows = (name: string) => ui.getSemantics(ui.getByRole('combobox', { name })).valueText ?? '';

async function mount() {
  ui = renderTest(createComponent(HolidayClosure, {}), { width: 340, height: 520 });
  await ui.settle();
}

async function press(key: string) {
  ui.fireEvent.press(key);
  await ui.settle();
}

/**
 * The page claims each date bounds the other, that the calendar is
 * walked from the keyboard, and that the cursor stops at a bound. Each
 * is a test.
 */
describe('the docs date picker example', () => {
  it('reads each date out in full', async () => {
    await mount();
    expect(shows('Closed from')).toContain('December 23, 2026');
    expect(shows('Reopens on')).toContain('January 4, 2027');
  });

  it('moves the reopening a week later from the keyboard', async () => {
    await mount();
    ui.fireEvent.focus(ui.getByRole('combobox', { name: 'Reopens on' }));
    await press('Enter');
    expect(ui.getByRole('grid')).toBeDefined();
    await press('ArrowDown');
    await press('Enter');
    expect(shows('Reopens on')).toContain('January 11, 2027');
  });

  it('stops the closure at the day the shop reopens', async () => {
    await mount();
    ui.fireEvent.focus(ui.getByRole('combobox', { name: 'Closed from' }));
    await press('Enter');
    // A month on is past the reopening, so the cursor stops on it.
    await press('PageDown');
    await press('Enter');
    expect(shows('Closed from')).toContain('January 4, 2027');
  });
});
