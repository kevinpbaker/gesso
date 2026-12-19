import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { Tabs, type TabDefinition } from 'gesso-components';
import { Text } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ORDER, OrderDetail } from './TabsExample';
import { findCustomer } from './sample';

const SIZE = { width: 460, height: 340 };

const mount = () => renderTest(createComponent(OrderDetail, {}), SIZE);
const LIST = `Order ${ORDER.id}`;

/** What the panel is named, which is the label of the tab that is showing. */
function panelName(ui: Rendered): string {
  return ui.getSemantics(ui.getByRole('tabpanel')).label ?? '';
}

/** The tabs that report themselves as chosen. */
function selected(ui: Rendered): string[] {
  return ui.getAllByRole('tab', { states: ['selected'] }).map(node => ui.getSemantics(node).label ?? '');
}

/**
 * What the Tabs page claims: the strip is one tab stop whose arrows move
 * the selection and wrap, Home and End go to the ends, a disabled tab is
 * stepped over and refuses a click, the panel the caller wrote follows
 * the selection, and the strip and its panel announce themselves.
 */
describe('the docs tabs example', () => {
  it('announces a tab list, its tabs and the panel under it', () => {
    const ui = mount();

    expect(ui.getByRole('tablist', { name: LIST })).toHaveSemantics({ role: 'tablist', name: LIST });
    expect(ui.getAllByRole('tab').map(node => ui.getSemantics(node).label)).toEqual(['Items', 'Customer', 'Tracking']);
    expect(selected(ui)).toEqual(['Items']);
    expect(panelName(ui)).toBe('Items');
    // The disabled tab is on the record as disabled rather than missing.
    expect(ui.getSemantics(ui.getByRole('tab', { name: 'Tracking' })).disabled).toBe(true);
  });

  it('moves the selection with the arrows, wrapping over the disabled tab', () => {
    const ui = mount();

    ui.fireEvent.focus(ui.getByRole('tablist'));
    ui.fireEvent.keyDown('ArrowRight');
    ui.frame();
    expect(selected(ui)).toEqual(['Customer']);
    expect(panelName(ui)).toBe('Customer');

    // Tracking is disabled, so the next step wraps back to Items.
    ui.fireEvent.keyDown('ArrowRight');
    ui.frame();
    expect(selected(ui)).toEqual(['Items']);

    ui.fireEvent.keyDown('ArrowLeft');
    ui.frame();
    expect(selected(ui)).toEqual(['Customer']);
  });

  it('answers Home and End with the first and last tab that can be chosen', () => {
    const ui = mount();

    ui.fireEvent.focus(ui.getByRole('tablist'));
    ui.fireEvent.keyDown('End');
    ui.frame();
    expect(selected(ui)).toEqual(['Customer']);

    ui.fireEvent.keyDown('Home');
    ui.frame();
    expect(selected(ui)).toEqual(['Items']);
  });

  it('refuses a click on a disabled tab', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('tab', { name: 'Tracking' }));
    ui.frame();

    expect(selected(ui)).toEqual(['Items']);
    expect(panelName(ui)).toBe('Items');
  });

  it('renders the panel the caller wrote, and swaps it with the selection', () => {
    const ui = mount();
    const customer = findCustomer(ORDER.customerId)!;

    expect(ui.getByText('Total')).toBeDefined();
    expect(ui.queryByText(customer.email)).toBeNull();

    ui.fireEvent.click(ui.getByRole('tab', { name: 'Customer' }));
    ui.frame();

    expect(ui.getByText(customer.email)).toBeDefined();
    expect(ui.queryByText('Total')).toBeNull();
  });

  it('starts a strip nothing hears at the tab it was handed, and moves from there', () => {
    const tabs: readonly TabDefinition[] = [
      { value: 'one', label: 'One' },
      { value: 'two', label: 'Two' }
    ];
    const view = new BehaviorSubject('one');
    const ui = renderTest(createComponent(Tabs, { tabs, value: view, children: Text({ text: 'panel' }) }), SIZE);
    const list = ui.getByRole('tablist');

    // No `onChange` at all: nobody owns it but the strip.
    ui.fireEvent.focus(list);
    ui.fireEvent.click(ui.getByRole('tab', { name: 'Two' }));
    ui.frame();
    expect(ui.getAllByRole('tab', { states: ['selected'] }).map(node => ui.getSemantics(node).label)).toEqual(['Two']);
    expect(ui.getSemantics(ui.getByRole('tabpanel')).label).toBe('Two');

    // A new value from the application starts it again.
    view.next('two');
    view.next('one');
    ui.frame();
    expect(ui.getAllByRole('tab', { states: ['selected'] }).map(node => ui.getSemantics(node).label)).toEqual(['One']);
  });

  it('lets an uncontrolled strip manage itself', () => {
    const tabs: readonly TabDefinition[] = [
      { value: 'one', label: 'One' },
      { value: 'two', label: 'Two' }
    ];
    const seen: string[] = [];
    const ui = renderTest(
      createComponent(Tabs, {
        tabs,
        defaultValue: 'one',
        onChange: (next: string) => seen.push(next),
        children: Text({ text: 'panel' })
      }),
      SIZE
    );

    ui.fireEvent.click(ui.getByRole('tab', { name: 'Two' }));
    ui.frame();

    // Nothing wrote the value back, and it moved anyway.
    expect(seen).toEqual(['two']);
    expect(ui.getAllByRole('tab', { states: ['selected'] }).map(node => ui.getSemantics(node).label)).toEqual(['Two']);
  });

  it('starts with nothing selected when it is given no value at all', () => {
    const tabs: readonly TabDefinition[] = [
      { value: 'one', label: 'One' },
      { value: 'two', label: 'Two' }
    ];
    const ui = renderTest(createComponent(Tabs, { tabs, children: Text({ text: 'panel' }) }), SIZE);

    expect(ui.getAllByRole('tab').filter(node => ui.getSemantics(node).states !== undefined)).toEqual([]);
    expect(ui.getSemantics(ui.getByRole('tabpanel')).label).toBe('');

    // With a value that matches no tab, either arrow lands on the
    // first tab that can be chosen rather than stepping from nowhere.
    ui.fireEvent.focus(ui.getByRole('tablist'));
    ui.fireEvent.keyDown('ArrowLeft');
    ui.frame();
    expect(ui.getAllByRole('tab', { states: ['selected'] }).map(node => ui.getSemantics(node).label)).toEqual(['One']);
  });

  it('says which tab is chosen with a state, and not with a number', () => {
    const ui = mount();
    const record = ui.getSemantics(ui.getByRole('tab', { name: 'Items' }));

    expect(record.states).toEqual(['selected']);
    expect(record.valueNow).toBeUndefined();
    // A tab does not carry its position in the strip, so nothing
    // announces "2 of 4".
    expect(record.posInSet).toBeUndefined();
    expect(record.setSize).toBeUndefined();

    // A tab's own text is claimed as its name rather than announced
    // twice, so the text inside a tab has no record of its own.
    expect(ui.querySemantics(ui.getByText('Items'))).toBeNull();
  });

  it('throws when it is handed both value and defaultValue', () => {
    const tabs: readonly TabDefinition[] = [{ value: 'one', label: 'One' }];
    expect(() =>
      renderTest(createComponent(Tabs, { tabs, value: 'one', defaultValue: 'one', children: Text({ text: '' }) }), SIZE)
    ).toThrow(/Tabs/);
  });
});
