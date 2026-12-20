import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { DAYS, dayName, OrdersByDay } from './ComponentContextExample';

function mount(): Rendered {
  const ui = renderTest(createComponent(OrdersByDay, {}), { width: 360, height: 320 });
  ui.frame();
  return ui;
}

/**
 * The page's claims: `bounds()` turns a pointer position into a place
 * on the bars, and `effect` acts on the chosen day by scrolling the list
 * to it, which no binding could do.
 */
describe('the docs component context example', () => {
  it('chooses the day under the pointer, from the strip’s bounds', () => {
    const ui = mount();
    const strip = ui.getLayout(ui.getByRole('image', { name: 'Orders per day, last 14 days' }));
    const oldest = ui.getByRole('listitem', { name: dayName(DAYS[0].day) });
    const list = ui.getLayout(ui.getByRole('list', { name: 'Days' }));

    expect(ui.getVisibleBox(oldest).y).toBeGreaterThanOrEqual(list.y + list.height);

    ui.fireEvent.pointerDown(strip.x + 2, strip.y + strip.height - 2);
    ui.fireEvent.pointerUp(strip.x + 2, strip.y + strip.height - 2);
    ui.frame();
    ui.frame();

    const shown = ui.getVisibleBox(oldest);
    expect(shown.y).toBeGreaterThanOrEqual(list.y);
    expect(shown.y + shown.height).toBeLessThanOrEqual(list.y + list.height + 0.5);
  });

  it('chooses the day in the middle of the strip', () => {
    const ui = mount();
    const strip = ui.getLayout(ui.getByRole('image', { name: 'Orders per day, last 14 days' }));
    const middle = DAYS[Math.floor(DAYS.length / 2)];

    ui.fireEvent.pointerDown(strip.x + strip.width / 2 + 2, strip.y + strip.height - 2);
    ui.fireEvent.pointerUp(strip.x + strip.width / 2 + 2, strip.y + strip.height - 2);
    ui.frame();
    ui.frame();

    const list = ui.getLayout(ui.getByRole('list', { name: 'Days' }));
    const shown = ui.getVisibleBox(ui.getByRole('listitem', { name: dayName(middle.day) }));
    expect(shown.y).toBeGreaterThanOrEqual(list.y);
    expect(shown.y + shown.height).toBeLessThanOrEqual(list.y + list.height + 0.5);
  });
});
