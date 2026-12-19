import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { OrderTour } from './TourExample';

const mount = (): Rendered => {
  const ui = renderTest(createComponent(OrderTour, {}), { width: 480, height: 320 });
  ui.frame();
  return ui;
};

const press = (ui: Rendered, name: string): void => {
  ui.fireEvent.click(ui.getByRole('button', { name }));
  ui.frame();
};

/**
 * The Tour page says the tour is shown from the start, walks its three
 * steps with Next and Back, ends with Done or Escape, and starts again
 * from the button. Each is a test.
 */
describe('the docs tour example', () => {
  it('opens on its first step, the summary named with tourAnchor', () => {
    const ui = mount();
    const card = ui.getByRole('dialog', { name: 'The order at a glance' });
    expect(ui.getSemantics(card).states).toContain('modal');
  });

  it('walks forward and back with Next and Back', () => {
    const ui = mount();
    press(ui, 'Next');
    expect(ui.getByRole('dialog', { name: 'Pack it' })).toBeDefined();
    press(ui, 'Next');
    expect(ui.getByRole('dialog', { name: 'Print the label' })).toBeDefined();
    press(ui, 'Back');
    expect(ui.getByRole('dialog', { name: 'Pack it' })).toBeDefined();
  });

  it('ends with Done, and starts again from the button', () => {
    const ui = mount();
    for (const next of ['Next', 'Next', 'Done']) press(ui, next);
    expect(ui.queryByRole('dialog')).toBeNull();

    press(ui, 'Take the tour');
    expect(ui.getByRole('dialog', { name: 'The order at a glance' })).toBeDefined();
  });

  it('ends on Escape', () => {
    const ui = mount();
    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(ui.queryByRole('dialog')).toBeNull();
  });
});
