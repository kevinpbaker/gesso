import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ClassFeedback } from './KeyboardExample';

function mount() {
  return renderTest(createComponent(ClassFeedback, {}), { width: 420, height: 240 });
}

/** The name of the star the rating says is chosen. */
function checkedStar(ui: ReturnType<typeof mount>): string | undefined {
  const records = ui.getAllByRole('radio').map(star => ui.getSemantics(star));
  return records.find(record => record.states?.includes('checked'))?.label;
}

/**
 * The page's claim is that the form works with keys alone, so the spec
 * never sends a press: every step is a key, and every query is by role
 * and name, which is what an assistive technology has to go on.
 */
describe('the docs keyboard example', () => {
  // #region keys
  it('rates with the arrows and sends with Enter, without a pointer', () => {
    const ui = mount();

    // The first Tab lands on the rating: five stars, one stop.
    ui.fireEvent.tab();
    expect(ui.runtime.input.focus.focusedNode).toBe(ui.getByRole('radiogroup', { name: 'Rating' }));

    ui.fireEvent.press('ArrowRight');
    ui.frame();
    expect(checkedStar(ui)).toBe('4 stars');

    // The next Tab skips the other stars and reaches the button.
    ui.fireEvent.tab();
    expect(ui.runtime.input.focus.focusedNode).toBe(ui.getByRole('button', { name: 'Send feedback' }));

    // Enter on a focused button is a press, with no key bound.
    ui.fireEvent.press('Enter');
    ui.frame();
    expect(ui.getByText('Sent to Ruth Abebe')).toBeDefined();
  });
  // #endregion keys

  it('goes to the ends with Home and End, and stops there', () => {
    const ui = mount();
    ui.fireEvent.tab();

    ui.fireEvent.press('End');
    ui.fireEvent.press('ArrowRight');
    ui.frame();
    expect(checkedStar(ui)).toBe('5 stars');

    ui.fireEvent.press('Home');
    ui.fireEvent.press('ArrowLeft');
    ui.frame();
    expect(checkedStar(ui)).toBe('1 star');
  });

  it('presses the button with Space as well as Enter', () => {
    const ui = mount();
    ui.fireEvent.tab();
    ui.fireEvent.tab();

    ui.fireEvent.press(' ');
    ui.frame();

    expect(ui.getByText('Sent to Ruth Abebe')).toBeDefined();
  });

  it('says what each star is, and which one is chosen', () => {
    const ui = mount();

    const stars = ui.getAllByRole('radio');
    expect(stars.map(star => ui.getSemantics(star).label)).toEqual([
      '1 star',
      '2 stars',
      '3 stars',
      '4 stars',
      '5 stars'
    ]);
    expect(checkedStar(ui)).toBe('3 stars');
  });

  it('keeps the rating when a key it does not bind arrives', () => {
    const ui = mount();
    ui.fireEvent.tab();

    ui.fireEvent.press('a');
    ui.frame();

    expect(checkedStar(ui)).toBe('3 stars');
    expect(ui.runtime.input.focus.focusedNode).toBe(ui.getByRole('radiogroup', { name: 'Rating' }));
  });
});
