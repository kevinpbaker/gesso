import { afterEach, describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ShopLooks } from './RestylingExample';

let ui: Rendered;
afterEach(() => ui?.unmount());

const radius = (node: ReturnType<Rendered['getByRole']>) => node.properties.get('borderRadius');

async function choose(look: string) {
  ui.fireEvent.click(ui.getByRole('radio', { name: look }));
  await ui.settle();
}

/**
 * The page claims that a theme change restyles every control under the
 * provider at once, with no control named, and that the controls keep
 * their names and roles whatever they look like. Each is a test.
 */
describe('the docs restyling example', () => {
  it('restyles every control under the provider when the look changes', async () => {
    ui = renderTest(createComponent(ShopLooks, {}), { width: 340, height: 460 });
    await ui.settle();
    const fields = () => [
      ui.getByRole('textbox', { name: 'Note for the packer' }),
      ui.getByRole('spinbutton', { name: 'Quantity' })
    ];
    const save = () => ui.getByRole('button', { name: 'Save order' });
    expect(fields().map(radius)).toEqual([6, 6]);
    expect(radius(save())).toBe(8);
    await choose('Square');
    expect(fields().map(radius)).toEqual([0, 0]);
    expect(radius(save())).toBe(0);
    await choose('Round');
    expect(fields().map(radius)).toEqual([18, 18]);
    expect(radius(save())).toBe(18);
  });

  it('keeps each control’s value and semantics across a change of look', async () => {
    ui = renderTest(createComponent(ShopLooks, {}), { width: 340, height: 460 });
    await ui.settle();
    await choose('Square');
    expect(ui.getByRole('checkbox', { name: 'Gift wrap' })).toHaveSemantics({
      role: 'checkbox',
      name: 'Gift wrap',
      states: ['checked']
    });
    expect(ui.getSemantics(ui.getByRole('spinbutton', { name: 'Quantity' })).valueNow).toBe(2);
  });
});
