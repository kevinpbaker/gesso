import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { EDITED, ProductEditor } from './UsingComponentsExample';

function mount(): Rendered {
  return renderTest(createComponent(ProductEditor, {}), { width: 460, height: 420 });
}

/**
 * The Using components page claims that a library control arrives
 * announced and keyboard operable, and that `bind` is all a screen
 * writes to own its value. The spec reaches every control by role and
 * name, as an assistive technology does.
 */
describe('the docs product editor', () => {
  it('announces every control by role and name', () => {
    const ui = mount();

    expect(ui.getByRole('textbox')).toHaveSemantics({ role: 'textbox', name: 'Name' });
    expect(ui.getByRole('combobox')).toHaveSemantics({ role: 'combobox', name: 'Category' });
    expect(ui.getByRole('spinbutton')).toHaveSemantics({ role: 'spinbutton', name: 'In stock' });
    expect(ui.getByRole('switch')).toHaveSemantics({ role: 'switch', name: 'Show in the shop' });
    expect(ui.getByRole('checkbox')).toHaveSemantics({ role: 'checkbox', name: 'Feature on the home page' });
  });

  it('toggles the switch with Space, as the platform does', () => {
    const ui = mount();
    const listed = ui.getByRole('switch');
    expect(listed).toHaveSemantics({ states: ['checked'] });

    ui.fireEvent.focus(listed);
    ui.fireEvent.press(' ');
    ui.frame();

    expect(listed).toHaveSemantics({ states: [] });
  });

  it('enables Save once a bound value changes, and Discard puts it back', () => {
    const ui = mount();
    const save = ui.getByRole('button', { name: 'Save' });

    expect(ui.getSemantics(save).disabled).toBe(true);

    ui.fireEvent.focus(ui.getByRole('spinbutton'));
    ui.fireEvent.press('ArrowUp');
    ui.frame();
    expect(ui.getSemantics(save).disabled).toBeFalsy();
    expect(ui.getSemantics(ui.getByRole('spinbutton')).valueText).toBe(String(EDITED.stock + 1));

    ui.fireEvent.click(ui.getByRole('button', { name: 'Discard' }));
    ui.frame();
    expect(ui.getSemantics(save).disabled).toBe(true);
    expect(ui.getSemantics(ui.getByRole('spinbutton')).valueText).toBe(String(EDITED.stock));
  });
});
