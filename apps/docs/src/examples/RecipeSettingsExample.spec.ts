import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { SupportSettings } from './RecipeSettingsExample';

const SIZE = { width: 480, height: 640 };

const screen = () => renderTest(createComponent(SupportSettings, {}), SIZE);

/** The group a control belongs to, as the semantics tree records it. */
const groupOf = (ui: Rendered, name: string, role: 'switch' | 'combobox' | 'slider' | 'textbox') =>
  ui.getSemantics(ui.getByRole(role, { name })).parent;

const groupId = (ui: Rendered, name: string) => ui.getSemantics(ui.getByRole('group', { name })).id;

/**
 * The page claims four things: each card is a named group, one control
 * disables another, every control writes one record, and Reset puts the
 * whole record back.
 */
describe('the docs settings recipe', () => {
  it('puts every control in a named group', () => {
    const ui = screen();

    expect(ui.getAllByRole('group')).toHaveLength(3);
    expect(groupOf(ui, 'Display name', 'textbox')).toBe(groupId(ui, 'Profile'));
    expect(groupOf(ui, 'Email digest', 'switch')).toBe(groupId(ui, 'Notifications'));
    expect(groupOf(ui, 'Digest frequency', 'combobox')).toBe(groupId(ui, 'Notifications'));
    expect(groupOf(ui, 'Close resolved after', 'slider')).toBe(groupId(ui, 'Inbox'));
    expect(groupOf(ui, 'Show the order beside a reply', 'switch')).toBe(groupId(ui, 'Inbox'));
  });

  it('starts on the defaults, with nothing to reset', () => {
    const ui = screen();

    expect(ui.getSemantics(ui.getByRole('textbox', { name: 'Display name' })).valueText).toBe('Sam');
    expect(ui.getByRole('switch', { name: 'Email digest' })).toHaveSemantics({
      role: 'switch',
      name: 'Email digest',
      states: ['checked']
    });
    expect(ui.getSemantics(ui.getByRole('slider', { name: 'Close resolved after' })).valueText).toBe('7 days');
    expect(ui.getByText('Every setting is at its default')).toBeDefined();
    expect(ui.getSemantics(ui.getByRole('button', { name: 'Reset to defaults' })).disabled).toBe(true);
  });

  it('disables the frequency while the digest is off', () => {
    const ui = screen();
    const digest = ui.getByRole('switch', { name: 'Email digest' });
    const frequency = ui.getByRole('combobox', { name: 'Digest frequency' });

    ui.fireEvent.click(digest);
    ui.frame();
    expect(ui.getSemantics(frequency).disabled).toBe(true);

    // Disabled declines the keyboard too, so there is no list to choose from.
    ui.fireEvent.focus(frequency);
    ui.fireEvent.keyDown('Enter');
    ui.frame();
    expect(ui.queryByRole('listbox')).toBeNull();

    ui.fireEvent.click(digest);
    ui.frame();
    expect(ui.getSemantics(frequency).disabled).toBeUndefined();
  });

  it('counts every control that differs from its default', () => {
    const ui = screen();

    const name = ui.getByRole('textbox', { name: 'Display name' });
    ui.fireEvent.focus(name);
    ui.fireEvent.press('End');
    ui.fireEvent.type(' W.');
    ui.frame();
    expect(ui.getSemantics(name).valueText).toBe('Sam W.');

    const days = ui.getByRole('slider', { name: 'Close resolved after' });
    ui.fireEvent.focus(days);
    ui.fireEvent.keyDown('ArrowRight');
    ui.fireEvent.keyDown('ArrowRight');
    ui.frame();
    expect(ui.getSemantics(days).valueText).toBe('9 days');

    ui.fireEvent.click(ui.getByRole('switch', { name: 'Show the order beside a reply' }));
    ui.frame();

    expect(ui.getByText('3 changed from the defaults')).toBeDefined();
    expect(ui.getSemantics(ui.getByRole('button', { name: 'Reset to defaults' })).disabled).toBeUndefined();
  });

  it('puts every field back with one write', () => {
    const ui = screen();

    ui.fireEvent.click(ui.getByRole('switch', { name: 'Email digest' }));
    const days = ui.getByRole('slider', { name: 'Close resolved after' });
    ui.fireEvent.focus(days);
    ui.fireEvent.keyDown('End');
    ui.frame();
    expect(ui.getByText('2 changed from the defaults')).toBeDefined();

    const reset = ui.getByRole('button', { name: 'Reset to defaults' });
    ui.fireEvent.focus(reset);
    ui.fireEvent.keyDown('Enter');
    ui.frame();

    expect(ui.getByText('Every setting is at its default')).toBeDefined();
    expect(ui.getSemantics(days).valueText).toBe('7 days');
    expect(ui.getSemantics(ui.getByRole('switch', { name: 'Email digest' })).states).toEqual(['checked']);
    expect(ui.getSemantics(ui.getByRole('combobox', { name: 'Digest frequency' })).disabled).toBeUndefined();
  });

  it('fits in the room the page gives it, and at 340 pixels wide', () => {
    for (const width of [SIZE.width, 340]) {
      const ui = renderTest(createComponent(SupportSettings, {}), { width, height: SIZE.height });
      ui.frame();
      const reset = ui.getLayout(ui.getByRole('button', { name: 'Reset to defaults' }));
      expect(reset.y + reset.height).toBeLessThanOrEqual(SIZE.height);
    }
  });
});
