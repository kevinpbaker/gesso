import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { Select, type SelectOption } from 'gesso-components';
import { OverlayService, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { FulfilOrder } from './SelectExample';

const SIZE = { width: 340, height: 420 };

const mount = () => renderTest(createComponent(FulfilOrder, {}), SIZE);

const entries = (ui: Rendered) => ui.runtime.services.get(OverlayService).entries.value;

const trigger = (ui: Rendered, name: string) => ui.getByRole('combobox', { name });

/** What the trigger says it holds, which is what a screen reader reads. */
const shows = (ui: Rendered, name: string) => ui.getSemantics(trigger(ui, name)).valueText;

/** The option the highlight is painted on, read off its background colour. */
function highlighted(ui: Rendered): string[] {
  return ui
    .getAllByRole('option')
    .filter(node => node.properties.get('backgroundColor') === 'controlBackgroundHovered')
    .map(node => ui.getSemantics(node).label ?? '');
}

/** Focuses a trigger and opens its list, from the keyboard alone. */
function open(ui: Rendered, name: string, key = 'Enter') {
  ui.fireEvent.focus(trigger(ui, name));
  ui.fireEvent.keyDown(key);
  ui.frame();
}

/**
 * The page claims a select is operable from the keyboard alone, that a
 * printed character jumps to an option, that Escape closes without
 * choosing and returns the keyboard to the trigger, that a controlled
 * select moves only when the application writes the value back, and
 * that the whole thing announces itself as a combobox over a listbox of
 * options. Each is a test.
 */
describe('the docs select example', () => {
  it('says what it is, what it holds, and what it demands', () => {
    const ui = mount();
    expect(trigger(ui, 'Ship with')).toHaveSemantics({ role: 'combobox', name: 'Ship with' });
    expect(shows(ui, 'Ship with')).toBe('Tracked post');
    expect(ui.getSemantics(trigger(ui, 'Ship with')).states).toBeUndefined();
    expect(ui.getByText('3 to 5 days, $9.50')).toBeDefined();
    // The empty one is required and invalid, and shows its placeholder.
    expect(ui.getSemantics(trigger(ui, 'Packed by')).states).toEqual(['invalid', 'required']);
    expect(shows(ui, 'Packed by')).toBe('');
    expect(ui.getByText('Choose someone')).toBeDefined();
  });

  it('opens, walks and chooses from the keyboard alone', () => {
    const ui = mount();
    open(ui, 'Packed by');
    expect(entries(ui)).toHaveLength(1);
    expect(ui.getSemantics(trigger(ui, 'Packed by')).states).toEqual(['expanded', 'invalid', 'required']);
    // Nothing is chosen, so the highlight opens on the first option.
    expect(highlighted(ui)).toEqual(['Marisol Vega']);
    ui.fireEvent.keyDown('ArrowDown');
    ui.frame();
    expect(highlighted(ui)).toEqual(['Kenji Arai']);
    ui.fireEvent.keyDown('Enter');
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
    expect(shows(ui, 'Packed by')).toBe('Kenji Arai');
    expect(ui.getSemantics(trigger(ui, 'Packed by')).states).toEqual(['required']);
  });

  it('opens on Space, Down and Up as well as Enter', () => {
    for (const key of [' ', 'ArrowDown', 'ArrowUp']) {
      const ui = mount();
      open(ui, 'Packed by', key);
      expect(entries(ui)).toHaveLength(1);
    }
  });

  it('walks past a disabled option, and wraps', () => {
    const ui = mount();
    open(ui, 'Ship with');
    // Tracked post is chosen, so the walk starts there.
    expect(highlighted(ui)).toEqual(['Tracked post']);
    ui.fireEvent.keyDown('End');
    ui.frame();
    // Same-day courier is last and disabled, so End stops on Next-day courier.
    expect(highlighted(ui)).toEqual(['Next-day courier']);
    ui.fireEvent.keyDown('ArrowDown');
    ui.frame();
    expect(highlighted(ui)).toEqual(['Standard post']);
    ui.fireEvent.keyDown('Home');
    ui.frame();
    expect(highlighted(ui)).toEqual(['Standard post']);
  });

  it('highlights the option Enter would choose, wherever the disabled one sits', () => {
    const seen: string[] = [];
    const options: readonly SelectOption[] = [
      { value: 'crypto', label: 'Crypto', disabled: true },
      { value: 'card', label: 'Card' },
      { value: 'invoice', label: 'Invoice' }
    ];
    const ui = renderTest(
      createComponent(Select, { label: 'Payment', options, onChange: (next: string) => seen.push(next) }),
      SIZE
    );

    ui.fireEvent.focus(ui.getByRole('combobox'));
    ui.fireEvent.keyDown('Enter');
    ui.frame();

    // Nothing is chosen and the first option cannot be, so the
    // highlight opens on Card.
    expect(highlighted(ui)).toEqual(['Card']);

    ui.fireEvent.keyDown('ArrowUp');
    ui.frame();
    // Up wraps past Crypto to the end of what can be chosen.
    expect(highlighted(ui)).toEqual(['Invoice']);

    ui.fireEvent.keyDown('Home');
    ui.frame();
    expect(highlighted(ui)).toEqual(['Card']);

    ui.fireEvent.keyDown('Enter');
    ui.frame();
    expect(seen).toEqual(['card']);
  });

  it('jumps to an option by its first letter, closed and open', () => {
    const ui = mount();
    // Closed, the letter chooses outright, with no list ever drawn.
    ui.fireEvent.focus(trigger(ui, 'Ship with'));
    ui.fireEvent.keyDown('n');
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
    expect(shows(ui, 'Ship with')).toBe('Next-day courier');
    // Open, it moves the highlight and Enter takes it. The match is
    // case-insensitive, wraps, and skips the disabled Same-day courier.
    ui.fireEvent.keyDown('Enter');
    ui.frame();
    ui.fireEvent.keyDown('S');
    ui.frame();
    expect(highlighted(ui)).toEqual(['Standard post']);
    ui.fireEvent.keyDown('Enter');
    ui.frame();
    expect(shows(ui, 'Ship with')).toBe('Standard post');
    expect(ui.getByText('5 to 7 days, $6.00')).toBeDefined();
  });

  it('closes on Escape without choosing, and gives the trigger back', () => {
    const ui = mount();
    const node = trigger(ui, 'Ship with');
    open(ui, 'Ship with');
    ui.fireEvent.keyDown('ArrowDown');
    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
    expect(shows(ui, 'Ship with')).toBe('Tracked post');
    expect(ui.runtime.input.focus.focusedNode).toBe(node);
    expect(ui.runtime.input.focus.trapped).toBe(false);
  });

  it('shows what the app writes back, and the app reads it', () => {
    const ui = mount();
    open(ui, 'Ship with');
    ui.fireEvent.click(ui.getByRole('option', { name: 'Next-day courier' }));
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
    expect(shows(ui, 'Ship with')).toBe('Next-day courier');
    expect(ui.getByText('Tomorrow, $18.00')).toBeDefined();
  });

  it('sits beside its trigger, so the engine can flip it at the edge', () => {
    const ui = mount();
    open(ui, 'Ship with');

    const entry = entries(ui)[0];
    expect(entry.anchor).toBe(trigger(ui, 'Ship with'));
    expect(entry.placement).toBe('bottom-start');
    expect(entry.offset).toBe(4);
    expect(entry.dismissOnOutsidePress).toBe(true);
    // No explicit environment: the anchor is in the tree that opened
    // the list, and the layer falls back to it for the theme.
    expect(entry.environment).toBeUndefined();
  });

  it('announces a listbox of options, with the chosen one selected', () => {
    const ui = mount();
    open(ui, 'Ship with');

    expect(ui.getByRole('listbox')).toHaveSemantics({ role: 'listbox', name: 'Ship with' });

    const records = ui.getAllByRole('option').map(node => ui.getSemantics(node));
    expect(records.map(record => [record.label, record.states, record.posInSet, record.setSize])).toEqual([
      ['Standard post', undefined, 1, 4],
      ['Tracked post', ['selected'], 2, 4],
      ['Next-day courier', undefined, 3, 4],
      ['Same-day courier', undefined, 4, 4]
    ]);

    // A disabled option is on the record as disabled rather than missing.
    expect(records[3].disabled).toBe(true);

    // Position and size are both counted over the whole list, disabled
    // options included, which is what lets something announce "1 of 4".
    // Which option is chosen is a state, not a number.
    expect(records[1].valueNow).toBeUndefined();

    // An option's own text is claimed as its name rather than
    // announced beside it.
    expect(ui.querySemantics(ui.getByText('Standard post'))).toBeNull();
  });

  it('closes the list when the trigger is clicked again', () => {
    const ui = mount();
    open(ui, 'Ship with');

    ui.fireEvent.click(trigger(ui, 'Ship with'));
    ui.frame();

    expect(entries(ui)).toHaveLength(0);
  });

  it('lets an uncontrolled select manage itself, and still reports', () => {
    const seen: string[] = [];
    const options: readonly SelectOption[] = [
      { value: 'one', label: 'One' },
      { value: 'two', label: 'Two' }
    ];
    const ui = renderTest(
      createComponent(Select, {
        label: 'Count',
        options,
        defaultValue: 'one',
        onChange: (next: string) => seen.push(next)
      }),
      SIZE
    );

    ui.fireEvent.focus(ui.getByRole('combobox'));
    ui.fireEvent.keyDown('Enter');
    ui.frame();
    ui.fireEvent.click(ui.getByRole('option', { name: 'Two' }));
    ui.frame();

    // Nothing wrote the value back, and it moved anyway.
    expect(seen).toEqual(['two']);
    expect(ui.getSemantics(ui.getByRole('combobox')).valueText).toBe('Two');
  });

  it('refuses to open while it is disabled', () => {
    const options: readonly SelectOption[] = [{ value: 'one', label: 'One' }];
    const ui = renderTest(
      createComponent(Select, { label: 'Count', options, defaultValue: 'one', disabled: true }),
      SIZE
    );

    ui.fireEvent.focus(ui.getByRole('combobox'));
    ui.fireEvent.keyDown('Enter');
    ui.frame();

    expect(ui.runtime.services.get(OverlayService).entries.value).toHaveLength(0);
  });

  it('shows nothing at all for a value that matches no option', () => {
    const options: readonly SelectOption[] = [{ value: 'one', label: 'One' }];
    const ui = renderTest(
      createComponent(Select, { label: 'Count', options, value: new BehaviorSubject('nine'), placeholder: 'Pick' }),
      SIZE
    );

    // Blank rather than the placeholder, which is for the empty
    // string, and no throw.
    expect(ui.getSemantics(ui.getByRole('combobox')).valueText).toBe('');
    expect(ui.queryByText('Pick')).toBeNull();
  });

  it('throws when it is handed both value and defaultValue', () => {
    const options: readonly SelectOption[] = [{ value: 'one', label: 'One' }];
    expect(() =>
      renderTest(createComponent(Select, { options, value: new BehaviorSubject('one'), defaultValue: 'one' }), SIZE)
    ).toThrow(/Select/);
  });
});
