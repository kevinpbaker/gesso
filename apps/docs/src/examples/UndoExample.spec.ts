import { describe, expect, it } from 'vitest';

import { createComponent, ServiceRegistry, UndoStack } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { SHELF, Stocktake } from './UndoExample';

function mount(): { ui: Rendered; undo: UndoStack } {
  const services = new ServiceRegistry();
  const undo = services.register(UndoStack);
  const ui = renderTest(createComponent(Stocktake, {}), { width: 640, height: 300, services });
  return { ui, undo };
}

function field(ui: Rendered, name: string) {
  return ui.getByRole('spinbutton', { name: `${name} on hand` });
}

function stepUp(ui: Rendered, name: string, times: number): void {
  ui.fireEvent.focus(field(ui, name));
  for (let i = 0; i < times; i++) {
    ui.fireEvent.press('ArrowUp');
    ui.frame();
  }
}

function press(ui: Rendered, name: string | RegExp): void {
  ui.fireEvent.click(ui.getByRole('button', { name }));
  ui.frame();
}

const [mug, bowl, planter] = SHELF;

/**
 * The page claims: a run of edits to one count is one entry, undo puts
 * the count back where the run started, redo puts it at the end, the
 * labels follow the stack, and Mod+Z outside a field drives it.
 */
describe('the docs undo example', () => {
  it('coalesces a run of edits to one count into one entry', () => {
    const { ui } = mount();
    stepUp(ui, mug!.name, 3);
    expect(field(ui, mug!.name)).toHaveSemantics({ value: mug!.stock + 3 });
    expect(ui.getByRole('button', { name: `Undo ${mug!.name} count` })).toBeDefined();

    press(ui, `Undo ${mug!.name} count`);

    // One press undoes the whole run, back to where it started.
    expect(field(ui, mug!.name)).toHaveSemantics({ value: mug!.stock });
    expect(ui.getByRole('button', { name: 'Undo' })).toHaveSemantics({ disabled: true });

    press(ui, `Redo ${mug!.name} count`);
    expect(field(ui, mug!.name)).toHaveSemantics({ value: mug!.stock + 3 });
  });

  it('gives an edit to another count its own entry', () => {
    const { ui, undo } = mount();
    stepUp(ui, mug!.name, 2);
    stepUp(ui, bowl!.name, 1);

    press(ui, `Undo ${bowl!.name} count`);
    expect(field(ui, bowl!.name)).toHaveSemantics({ value: bowl!.stock });
    expect(field(ui, mug!.name)).toHaveSemantics({ value: mug!.stock + 2 });
    expect(undo.undoLabel.value).toBe(`${mug!.name} count`);
  });

  it('puts a removed product back at its place', () => {
    const { ui } = mount();
    ui.fireEvent.click(ui.getAllByRole('button', { name: 'Remove' })[1]!);
    ui.frame();
    expect(ui.queryByText(bowl!.name)).toBeNull();

    press(ui, `Undo Remove ${bowl!.name}`);

    const top = (name: string) => ui.getLayout(ui.getByText(name)).y;
    expect(top(mug!.name)).toBeLessThan(top(bowl!.name));
    expect(top(bowl!.name)).toBeLessThan(top(planter!.name));
  });

  it('answers Mod+Z when focus is not in a field', () => {
    const { ui } = mount();
    ui.fireEvent.click(ui.getAllByRole('button', { name: 'Remove' })[0]!);
    ui.frame();
    expect(ui.queryByText(mug!.name)).toBeNull();

    ui.fireEvent.press('z', { ctrl: true });
    ui.frame();

    expect(ui.getByText(mug!.name)).toBeDefined();
  });

  it('leaves Mod+Z to the field while focus is in one', () => {
    const { ui, undo } = mount();
    stepUp(ui, mug!.name, 2);

    ui.fireEvent.press('z', { ctrl: true });
    ui.frame();

    // The app's stack was not touched: the key belonged to the field.
    expect(undo.undoLabel.value).toBe(`${mug!.name} count`);
  });
});
