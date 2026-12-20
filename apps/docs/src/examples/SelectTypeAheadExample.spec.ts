import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OverlayService, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { TypeAhead } from './SelectTypeAheadExample';

const mount = () => renderTest(createComponent(TypeAhead, {}), { width: 340, height: 300 });

const trigger = (ui: Rendered, name: string) => ui.getByRole('combobox', { name });

/** What the trigger says it holds, which is what a screen reader reads. */
const shows = (ui: Rendered, name: string) => ui.getSemantics(trigger(ui, name)).valueText;

const isOpen = (ui: Rendered) => ui.runtime.services.get(OverlayService).entries.value.length > 0;

/** Focuses a select and presses `keys` in quick succession, one frame apart. */
function typeInto(ui: Rendered, name: string, ...keys: string[]) {
  ui.fireEvent.focus(trigger(ui, name));
  ui.frame();
  for (const key of keys) {
    ui.fireEvent.press(key);
    ui.frame();
  }
}

/**
 * The type-ahead page walks through this example's two lists. Each
 * step it describes, closed, is a test here.
 */
describe('the docs type-ahead example', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts on Celadon with no product chosen', () => {
    const ui = mount();
    expect(shows(ui, 'Glaze')).toBe('Celadon');
    expect(shows(ui, 'Product')).toBe('');
  });

  it('lands on Shino from Celadon, and the same letter again walks on', () => {
    const ui = mount();
    typeInto(ui, 'Glaze', 's');
    expect(shows(ui, 'Glaze')).toBe('Shino');
    expect(isOpen(ui)).toBe(false);
    vi.advanceTimersByTime(600);
    typeInto(ui, 'Glaze', 's');
    expect(shows(ui, 'Glaze')).toBe('Speckled oat');
    vi.advanceTimersByTime(600);
    typeInto(ui, 'Glaze', 's');
    expect(shows(ui, 'Glaze')).toBe('Shino');
  });

  it('stays on Shino for `sh` and goes on to Speckled oat for `sp`', () => {
    const ui = mount();
    typeInto(ui, 'Glaze', 's', 'h');
    expect(shows(ui, 'Glaze')).toBe('Shino');
    vi.advanceTimersByTime(600);
    typeInto(ui, 'Glaze', 'c');
    expect(shows(ui, 'Glaze')).toBe('Celadon');
    vi.advanceTimersByTime(600);
    typeInto(ui, 'Glaze', 's', 'p');
    expect(shows(ui, 'Glaze')).toBe('Speckled oat');
  });

  it('walks on to Speckled oat for `ss`, which no label starts with', () => {
    const ui = mount();
    typeInto(ui, 'Glaze', 's', 's');
    expect(shows(ui, 'Glaze')).toBe('Speckled oat');
  });

  it('reads a space mid-search as part of it, so `tall p` reaches Tall planter', () => {
    const ui = mount();
    typeInto(ui, 'Product', 't', 'a', 'l', 'l', ' ', 'p');
    expect(shows(ui, 'Product')).toBe('Tall planter');
    expect(isOpen(ui)).toBe(false);
  });
});
