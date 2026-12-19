import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ContactSupport } from './TextInputExample';

const mount = () => renderTest(createComponent(ContactSupport, {}), { width: 340, height: 440 });

/**
 * What the page claims, in its order: the fields announce themselves, a
 * controlled field shows its error and drops it, an uncontrolled one
 * keeps its own text, Enter submits a single-line field and starts a
 * line in a TextArea, and the keys in the table edit as it says.
 */
describe('the docs text input example', () => {
  it('announces three fields by role and name', () => {
    const ui = mount();

    expect(ui.getAllByRole('textbox')).toHaveLength(3);
    expect(ui.getByRole('textbox', { name: 'Email' })).toHaveSemantics({ role: 'textbox', states: ['required'] });
    expect(ui.getSemantics(ui.getByRole('textbox', { name: 'Order number' })).valueText).toBe('#4987');
  });

  it('marks the email invalid and puts the message under it, then drops both', () => {
    const ui = mount();
    const email = ui.getByRole('textbox', { name: 'Email' });

    ui.fireEvent.focus(email);
    ui.fireEvent.type('amara');
    ui.frame();
    expect(ui.getSemantics(email).states).toEqual(['invalid', 'required']);
    expect(ui.getByText('An email address needs an @')).toBeDefined();

    ui.fireEvent.type('@example.com');
    ui.frame();
    expect(ui.getSemantics(email).states).toEqual(['required']);
    expect(ui.getByText('We reply within one working day.')).toBeDefined();
  });

  it('starts a line on Enter in the message, and sends on Enter in the email', () => {
    const ui = mount();
    const message = ui.getByRole('textbox', { name: 'Message' });

    ui.fireEvent.focus(message);
    ui.fireEvent.type('The rim');
    ui.fireEvent.press('Enter');
    ui.fireEvent.type('is chipped');
    ui.frame();
    expect(ui.getSemantics(message).valueText).toBe('The rim\nis chipped');
    expect(ui.queryByText('Sent. Look out for our reply.')).toBeNull();

    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Email' }));
    ui.fireEvent.type('amara@example.com');
    ui.fireEvent.press('Enter');
    ui.frame();
    expect(ui.getByText('Sent. Look out for our reply.')).toBeDefined();
  });

  it('moves the caret and deletes by the keys the table lists', () => {
    const ui = mount();
    const message = ui.getByRole('textbox', { name: 'Message' });

    ui.fireEvent.focus(message);
    ui.fireEvent.type('one two');
    ui.fireEvent.press('Backspace');
    ui.frame();
    expect(ui.getSemantics(message).valueText).toBe('one tw');

    ui.fireEvent.press('Home');
    ui.fireEvent.type('a ');
    ui.frame();
    expect(ui.getSemantics(message).valueText).toBe('a one tw');

    // The word modifier is Control off a Mac, and the test runs off one.
    ui.fireEvent.press('End');
    ui.fireEvent.press('Backspace', { ctrl: true });
    ui.frame();
    expect(ui.getSemantics(message).valueText).toBe('a one ');

    ui.fireEvent.press('a', { ctrl: true });
    ui.fireEvent.type('done');
    ui.frame();
    expect(ui.getSemantics(message).valueText).toBe('done');

    ui.fireEvent.press('z', { ctrl: true });
    ui.frame();
    expect(ui.getSemantics(message).valueText).toBe('a one ');
  });
});
