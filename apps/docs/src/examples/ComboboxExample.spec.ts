import { afterEach, describe, expect, it } from 'vitest';

import { createComponent, OverlayService } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { NewOrder } from './ComboboxExample';

let ui: Rendered;
afterEach(() => ui?.unmount());

const field = (name: string) => ui.getByRole('combobox', { name });
const shows = (name: string) => ui.getSemantics(field(name)).valueText;
const isOpen = () => ui.runtime.services.get(OverlayService).entries.value.length > 0;
const options = () => ui.getAllByRole('option').map(option => ui.getSemantics(option).label ?? '');
const chosenTags = () =>
  ui.getAllByRole('button').filter(button => (ui.getSemantics(button).label ?? '').startsWith('Remove '));

async function mount() {
  ui = renderTest(createComponent(NewOrder, {}), { width: 340, height: 420 });
  await ui.settle();
}

async function press(key: string) {
  ui.fireEvent.press(key);
  await ui.settle();
}

/**
 * The page claims typing filters by name or keyword, ranked best
 * first, that Escape closes and then restores, and that the tags field
 * toggles several values, skips a disabled one, and takes the last off
 * with Backspace. Each is a test.
 */
describe('the docs combobox example', () => {
  it('finds a customer by country and chooses them with Enter', async () => {
    await mount();
    expect(shows('Customer')).toBe('Rafael Ortega');
    ui.fireEvent.focus(field('Customer'));
    ui.fireEvent.type('ghana');
    await ui.settle();
    expect(options()).toEqual(['Kwame Asante']);
    await press('Enter');
    expect(shows('Customer')).toBe('Kwame Asante');
    expect(isOpen()).toBe(false);
  });

  it('closes on Escape, then puts back the chosen name', async () => {
    await mount();
    ui.fireEvent.focus(field('Customer'));
    ui.fireEvent.type('zz');
    await ui.settle();
    await press('Escape');
    expect(isOpen()).toBe(false);
    await press('Escape');
    expect(shows('Customer')).toBe('Rafael Ortega');
  });

  it('adds tags one after another and takes the last off with Backspace', async () => {
    await mount();
    expect(chosenTags()).toHaveLength(1);
    ui.fireEvent.focus(field('Tags'));
    ui.fireEvent.type('trade');
    await ui.settle();
    await press('Enter');
    expect(chosenTags()).toHaveLength(2);
    expect(isOpen()).toBe(true);
    await press('Backspace');
    expect(chosenTags()).toHaveLength(1);
  });

  it('lists a disabled tag but cannot choose it', async () => {
    await mount();
    ui.fireEvent.focus(field('Tags'));
    ui.fireEvent.type('arch');
    await ui.settle();
    expect(options()).toEqual(['Archived']);
    await press('Enter');
    expect(chosenTags()).toHaveLength(1);
  });
});
