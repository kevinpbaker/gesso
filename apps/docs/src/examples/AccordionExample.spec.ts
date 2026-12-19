import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { Accordion, type AccordionSection } from 'gesso-components';
import { Text } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ClassDetails } from './AccordionExample';

const SIZE = { width: 340, height: 520 };

const mount = () => renderTest(createComponent(ClassDetails, {}), SIZE);

/** The headers that report themselves as open. */
function expanded(ui: Rendered): string[] {
  return ui.getAllByRole('button', { states: ['expanded'] }).map(node => ui.getSemantics(node).label ?? '');
}

const SECTIONS: readonly AccordionSection[] = [
  { value: 'one', label: 'First', content: Text({ text: 'inside one' }) },
  { value: 'two', label: 'Second', content: Text({ text: 'inside two' }) },
  { value: 'three', label: 'Third', content: Text({ text: 'inside three' }), disabled: true }
];

const BRING = 'Clothes that can get muddy and short nails. Aprons and tools are at the studio.';
const FIRING = 'Pieces are fired and glazed over two weeks. We email you when they are ready.';

/**
 * The Accordion page claims each header is a button that says whether
 * it is open, that Space and Enter toggle it, that a closed section
 * leaves the tree, that a disabled section takes neither focus nor a
 * click, that `exclusive` closes the other one, and that a controlled
 * accordion shows what the application writes.
 */
describe('the docs accordion example', () => {
  it('announces every header, and which of them are open', () => {
    const ui = mount();

    expect(ui.getByRole('button', { name: 'What to bring' })).toHaveSemantics({
      role: 'button',
      name: 'What to bring'
    });
    expect(ui.getSemantics(ui.getByRole('button', { name: 'What to bring' })).states).toEqual(['expanded']);
    expect(ui.getSemantics(ui.getByRole('button', { name: 'Firing and pickup' })).states).toEqual(['collapsed']);
    expect(expanded(ui)).toEqual(['What to bring', 'When will my order arrive?']);
  });

  it('keeps a closed section out of the tree entirely', () => {
    const ui = mount();

    expect(ui.getByText(BRING)).toBeDefined();
    expect(ui.queryByText(FIRING)).toBeNull();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Firing and pickup' }));
    ui.frame();

    expect(ui.getByText(FIRING)).toBeDefined();
  });

  it('toggles with Space and with Enter', () => {
    const ui = mount();
    const header = ui.getByRole('button', { name: 'Firing and pickup' });

    ui.fireEvent.focus(header);
    ui.fireEvent.press(' ');
    ui.frame();
    expect(expanded(ui)).toContain('Firing and pickup');

    ui.fireEvent.press('Enter');
    ui.frame();
    expect(expanded(ui)).not.toContain('Firing and pickup');
  });

  it('makes every header its own tab stop', () => {
    const ui = mount();

    ui.fireEvent.focus(ui.getByRole('button', { name: 'Collapse all' }));
    ui.fireEvent.tab();
    expect(ui.runtime.input.focus.focusedNode).toBe(ui.getByRole('button', { name: 'What to bring' }));
    ui.fireEvent.tab();
    expect(ui.runtime.input.focus.focusedNode).toBe(ui.getByRole('button', { name: 'Firing and pickup' }));
  });

  it('opens and closes everything from a write the application makes', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Expand all' }));
    ui.frame();
    expect(expanded(ui)).toEqual([
      'What to bring',
      'Firing and pickup',
      'Cancelling a seat',
      'When will my order arrive?'
    ]);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Collapse all' }));
    ui.frame();
    expect(expanded(ui)).toEqual(['When will my order arrive?']);
  });

  it('closes the open one when the accordion is exclusive', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Can I return a piece?' }));
    ui.frame();

    expect(expanded(ui)).toEqual(['What to bring', 'Can I return a piece?']);
  });

  it('refuses a disabled section, by pointer and by focus', () => {
    const ui = renderTest(createComponent(Accordion, { sections: SECTIONS }), SIZE);
    const third = ui.getByRole('button', { name: 'Third' });

    expect(ui.getSemantics(third).disabled).toBe(true);
    expect(ui.fireEvent.focus(third)).toBe(false);

    ui.fireEvent.click(third);
    ui.frame();

    expect(ui.getSemantics(third).states).toEqual(['collapsed']);
    expect(ui.queryByText('inside three')).toBeNull();
  });

  it('starts a controlled accordion nothing hears where it was handed, and moves from there', () => {
    const open = new BehaviorSubject<readonly string[]>(['one']);
    const ui = renderTest(createComponent(Accordion, { sections: SECTIONS, open }), SIZE);

    // No `onOpenChange` at all, so nobody owns it but the accordion.
    ui.fireEvent.click(ui.getByRole('button', { name: 'Second' }));
    ui.frame();
    expect(expanded(ui)).toContain('Second');

    open.next(['two']);
    ui.frame();
    expect(expanded(ui)).toEqual(['Second']);
  });

  it('lets an uncontrolled accordion manage itself, and still reports', () => {
    const seen: string[][] = [];
    const ui = renderTest(
      createComponent(Accordion, {
        sections: SECTIONS,
        defaultOpen: ['one'],
        onOpenChange: (next: readonly string[]) => seen.push([...next])
      }),
      SIZE
    );

    ui.fireEvent.click(ui.getByRole('button', { name: 'Second' }));
    ui.frame();

    // Nothing wrote the value back, and it opened anyway.
    expect(seen).toEqual([['one', 'two']]);
    expect(expanded(ui)).toEqual(['First', 'Second']);
  });

  it('throws when it is handed both open and defaultOpen', () => {
    expect(() =>
      renderTest(createComponent(Accordion, { sections: SECTIONS, open: ['one'], defaultOpen: ['two'] }), SIZE)
    ).toThrow(/Accordion/);
  });
});
