import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ShopSettings } from './SwitchExample';

const mount = () => renderTest(createComponent(ShopSettings, {}), { width: 340, height: 240 });

/**
 * The page claims a switch is announced as a `switch`, never a
 * checkbox; that a controlled switch follows the application's cell,
 * so one handler can move two; and that Space and Enter toggle an
 * uncontrolled one. Each is a test.
 */
describe('the docs switch example', () => {
  it('announces three switches, and not one checkbox', () => {
    const ui = mount();

    expect(ui.getAllByRole('switch')).toHaveLength(3);
    expect(ui.queryByRole('checkbox')).toBeNull();
    expect(ui.getByRole('switch', { name: 'Take new orders' })).toHaveSemantics({ states: ['checked'] });
  });

  it('moves the orders switch when holiday mode moves it, and disables it', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('switch', { name: 'Holiday mode' }));
    ui.frame();

    expect(ui.getByRole('switch', { name: 'Take new orders' })).toHaveSemantics({ states: [], disabled: true });
    expect(ui.getByText('Storefront: closed for the holidays')).toBeDefined();
  });

  it('lets the uncontrolled switch manage itself, from Space and from Enter', () => {
    const ui = mount();
    const emails = ui.getByRole('switch', { name: 'Email me each new order' });
    ui.fireEvent.focus(emails);

    ui.fireEvent.press(' ');
    ui.frame();
    expect(emails).toHaveSemantics({ states: [] });

    ui.fireEvent.press('Enter');
    ui.frame();
    expect(emails).toHaveSemantics({ states: ['checked'] });
  });
});
