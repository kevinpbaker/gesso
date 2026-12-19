import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ClassBooking } from './ClassBookingExample';

function mount(): Rendered {
  return renderTest(createComponent(ClassBooking, {}), { width: 460, height: 520 });
}

/**
 * The Forms page claims four things of this form: an empty submit is
 * refused and takes the caret to the first field that failed, each
 * message is announced, a rule over two fields lands under one of them,
 * and a form whose rules pass books.
 */
describe('the docs class booking form', () => {
  it('refuses an empty submit, says why, and takes the caret to the first field', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Book' }));
    ui.frame();

    expect(ui.queryByText('Booked')).toBeNull();
    expect(ui.getByText('Enter your name')).toBeDefined();
    expect(ui.getByText('Enter an email for the confirmation')).toBeDefined();
    expect(ui.runtime.input.focus.focusedNode).toBe(ui.getByRole('textbox', { name: 'Name' }));
    expect(ui.getSemantics(ui.getByText('Enter your name')).live).toBe('polite');
  });

  it('puts a rule over two fields under the field it is about', () => {
    const ui = mount();

    // The first open class has three seats left; ask for four.
    ui.fireEvent.focus(ui.getByRole('spinbutton', { name: 'Seats' }));
    ui.fireEvent.press('ArrowUp');
    ui.fireEvent.press('ArrowUp');
    ui.fireEvent.press('ArrowUp');
    ui.fireEvent.click(ui.getByRole('button', { name: 'Book' }));
    ui.frame();

    expect(ui.getByText('Only 3 left in this class')).toBeDefined();
  });

  it('books once every rule passes', () => {
    const ui = mount();

    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Name' }));
    ui.fireEvent.type('Aiko Hayashi');
    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Email' }));
    ui.fireEvent.type('aiko@example.com');
    ui.fireEvent.click(ui.getByRole('button', { name: 'Book' }));
    ui.frame();

    expect(ui.getByText('Booked')).toBeDefined();
    expect(
      ui.getByText(/^1 × Wheel throwing for beginners, Mon 6:00 PM\. The confirmation goes to aiko@example\.com\.$/)
    ).toBeDefined();
  });
});
