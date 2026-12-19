import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ORDER, Translating } from './TranslatingExample';

/**
 * The Translating page claims that a language switch re-formats every
 * bound string where it stands, plurals, money and dates included, and
 * rebuilds nothing.
 */
describe('the docs translating example', () => {
  it('re-formats every string in the new language, on the same nodes', async () => {
    const ui = renderTest(createComponent(Translating, {}), { width: 460, height: 320 });
    const title = ui.getByText(`Order ${ORDER.id}`);

    expect(ui.getByText(/^Placed on /)).toBeDefined();
    expect(ui.getByText(/^Total: \$/)).toBeDefined();

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Français' }));
    await ui.settle();

    expect(ui.getByText(`Commande ${ORDER.id}`)).toBe(title);
    expect(ui.getByText(/^Passée le /)).toBeDefined();
    expect(ui.getByText(/^Total : .*\$/)).toBeDefined();
    expect(ui.getByText(/articles?$/)).toBeDefined();
  });
});
