import { afterEach, describe, expect, it } from 'vitest';

import { createComponent, OverlayService } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { AssignConversation } from './MenuSearchExample';

let ui: Rendered;
afterEach(() => ui?.unmount());

const isOpen = () => ui.runtime.services.get(OverlayService).entries.value.length > 0;
const names = () => ui.getAllByRole('menuitem').map(node => ui.getSemantics(node).label);

async function press(key: string) {
  ui.fireEvent.press(key);
  await ui.settle();
}

async function open() {
  ui = renderTest(createComponent(AssignConversation, {}), { width: 340, height: 400 });
  await ui.settle();
  const button = ui.getAllByRole('button').find(node => ui.getSemantics(node).states?.includes('collapsed'));
  ui.fireEvent.click(button!);
  await ui.settle();
}

async function type(text: string) {
  ui.fireEvent.type(text);
  await ui.settle();
}

/**
 * The page claims that typing narrows the team by name or by role, that
 * case and accents do not count, that Enter assigns, and that the
 * disabled owner is passed by.
 */
describe('the docs searchable menu example', () => {
  it('finds a person by name and assigns them with Enter', async () => {
    await open();
    await type('luca');
    expect(names()).toEqual(['Luca Bianchi']);
    await press('Enter');
    expect(isOpen()).toBe(false);
    expect(ui.getByRole('button', { name: 'Luca Bianchi' })).toBeDefined();
  });

  it('finds people by their role, which is a keyword', async () => {
    await open();
    await type('support');
    expect(names()).toEqual(expect.arrayContaining(['Sam Whitaker', 'Anika Sharma']));
    expect(names()).toHaveLength(2);
  });

  it('passes the disabled owner by', async () => {
    await open();
    await type('owner');
    expect(names()).toEqual(['Marisol Vega']);
    await press('Enter');
    expect(isOpen()).toBe(true);
  });
});
