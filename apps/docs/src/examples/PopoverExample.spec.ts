import { describe, expect, it } from 'vitest';

import { AnimationService, OverlayService, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { LOW, ProductFilters } from './PopoverExample';
import { juniper } from './sample';

const SIZE = { width: 460, height: 340 };

const mount = (): Rendered => {
  const ui = renderTest(createComponent(ProductFilters, {}), SIZE);
  // A close here is about focus and state, not motion: under reduced motion a panel goes at once.
  ui.runtime.services.get(AnimationService).applyReducedMotion(true);
  return ui;
};

const entries = (ui: Rendered) => ui.runtime.services.get(OverlayService).entries.value;

/** A press and release at the middle of a node, through hit testing, as a pointer makes one. */
function pressOn(ui: Rendered, name: string): void {
  const box = ui.getLayout(ui.getByRole('button', { name }));
  ui.fireEvent.pointerDown(box.x + box.width / 2, box.y + box.height / 2);
  ui.fireEvent.pointerUp(box.x + box.width / 2, box.y + box.height / 2);
  ui.frame();
}

const button = (ui: Rendered, name: string) => ui.getByRole('button', { name });

/**
 * The Popover page claims a popover draws nothing until its trigger is
 * pressed, opens with the caret where `initialFocus` says, that the
 * trigger announces it, that the application closes it from Apply with
 * the keyboard back on the trigger, that Escape and a press outside
 * close it without a backdrop, and that Tab leaves it. Each is a test.
 */
describe('the docs popover example', () => {
  it('draws nothing until its trigger is pressed', () => {
    const ui = mount();
    expect(ui.queryByRole('dialog')).toBeNull();
    expect(entries(ui)).toHaveLength(0);
    expect(ui.getSemantics(button(ui, 'Filters')).states).toEqual(['collapsed']);
    expect(ui.getByText(`${juniper.products.length} products`)).toBeDefined();

    pressOn(ui, 'Filters');

    expect(ui.getByRole('dialog', { name: 'Filter products' })).toBeDefined();
    expect(ui.getByRole('textbox', { name: 'Name contains' })).toHaveFocus();
  });

  it('says on the trigger that it is expanded, and which panel it controls', () => {
    const ui = mount();
    pressOn(ui, 'Filters');
    const trigger = ui.getSemantics(button(ui, 'Filters'));
    const panel = ui.getSemantics(ui.getByRole('dialog', { name: 'Filter products' }));
    expect(trigger.states).toEqual(['expanded']);
    expect(trigger.controls).toBe(panel.id);
  });

  it('is closed by the application from Apply, and hands the keyboard back', () => {
    const ui = mount();
    pressOn(ui, 'Filters');
    ui.fireEvent.type('mug');
    ui.frame();
    pressOn(ui, 'Apply');

    const mugs = juniper.products.filter(product => product.name.includes('mug'));
    expect(entries(ui)).toHaveLength(0);
    expect(ui.getByText(`${mugs.length} products`)).toBeDefined();
    expect(button(ui, 'Filters')).toHaveFocus();
    expect(ui.getSemantics(button(ui, 'Filters')).states).toEqual(['collapsed']);
  });

  it('filters to low stock', () => {
    const ui = mount();
    pressOn(ui, 'Filters');
    ui.fireEvent.click(ui.getByRole('checkbox', { name: 'Low stock only' }));
    pressOn(ui, 'Apply');
    const low = juniper.products.filter(product => product.stock < LOW);
    expect(ui.getByText(`${low.length} products`)).toBeDefined();
  });

  it('closes on Escape, back to the trigger, and changes nothing', () => {
    const ui = mount();
    pressOn(ui, 'Filters');
    ui.fireEvent.type('mug');
    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
    expect(button(ui, 'Filters')).toHaveFocus();
    expect(ui.getByText(`${juniper.products.length} products`)).toBeDefined();
  });

  it('closes on a press outside, which still reaches what was pressed', () => {
    const ui = mount();
    pressOn(ui, 'Filters');
    // With no backdrop the press is the other trigger's, so it opens the note as the filters close.
    pressOn(ui, 'About stock');
    expect(ui.queryByRole('dialog', { name: 'Filter products' })).toBeNull();
    expect(ui.getByRole('dialog', { name: 'About stock' })).toBeDefined();
  });

  it('walks its fields with Tab and leaves after the last, closing', () => {
    const ui = mount();
    pressOn(ui, 'Filters');
    ui.fireEvent.keyDown('Tab');
    expect(ui.getByRole('checkbox', { name: 'Low stock only' })).toHaveFocus();
    ui.fireEvent.keyDown('Tab');
    expect(button(ui, 'Apply')).toHaveFocus();
    ui.fireEvent.keyDown('Tab');
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
  });

  it('opens the note under its trigger, and closes it on a second press', () => {
    const ui = mount();
    pressOn(ui, 'About stock');
    const trigger = ui.getLayout(button(ui, 'About stock'));
    const note = ui.getLayout(ui.getByRole('dialog', { name: 'About stock' }));
    expect(note.y).toBe(trigger.y + trigger.height + 6);
    pressOn(ui, 'About stock');
    expect(entries(ui)).toHaveLength(0);
  });
});
