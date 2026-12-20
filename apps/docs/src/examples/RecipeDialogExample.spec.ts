import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { UiNode } from 'gesso-core';
import { AnimationService, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { MUGS, MugList } from './RecipeDialogExample';
import { formatMoney } from './sample';

const SIZE = { width: 460, height: 380 };

/** Mounts the list. Under reduced motion a dialog closes at once; with motion it fades out over frames. */
const mount = (reducedMotion = true): Rendered => {
  const ui = renderTest(createComponent(MugList, {}), SIZE);
  ui.runtime.services.get(AnimationService).applyReducedMotion(reducedMotion);
  ui.frame();
  return ui;
};

/** Runs enough frames for any motion to finish. */
const runFrames = (ui: Rendered, count = 40): void => {
  for (let index = 0; index < count; index++) {
    ui.frame();
  }
};

/** The accessible name of whatever holds the keyboard. */
const focused = (ui: Rendered): string =>
  String(ui.runtime.input.focus.focusedNode?.properties.get('label') ?? 'nothing');

/** A row's name: the text it draws, the product and its price. */
const row = (mug: (typeof MUGS)[number]) => `${mug.name} ${formatMoney(mug.priceCents)}`;

/** The rows in the list, in order. */
const names = (ui: Rendered): string[] =>
  ui.getAllByRole('listitem').map(node => String(ui.getSemantics(node).label ?? ''));

/** Tabs to the first row's Delete button and presses Enter on it. */
function askToDelete(ui: Rendered): UiNode {
  ui.fireEvent.tab();
  const opener = ui.runtime.input.focus.focusedNode as UiNode;
  ui.fireEvent.keyDown('Enter');
  ui.frame();
  return opener;
}

/** Opens the dialog for the first mug, tabs to Delete and presses Enter. */
function deleteFirst(ui: Rendered): void {
  askToDelete(ui);
  ui.fireEvent.keyDown('Tab');
  ui.fireEvent.keyDown('Enter');
  runFrames(ui);
}

/**
 * The page claims a flow driven by the keyboard alone: no click in this
 * file. Opening asks, the trap holds, cancelling gives the keyboard back
 * to the row, confirming moves it to Undo, and the toast leaving makes
 * the deletion stay.
 */
describe('the docs dialog flow recipe', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lists the mugs, and names each Delete by its product', () => {
    const ui = mount();

    expect(names(ui)).toEqual(MUGS.map(row));
    expect(ui.getByRole('button', { name: `Delete ${MUGS[0].name}` })).toBeDefined();
    expect(ui.queryByRole('dialog')).toBeNull();
  });

  it('opens the dialog from the row, and keeps the keyboard in it', () => {
    const ui = mount();
    const opener = askToDelete(ui);

    expect(String(opener.properties.get('label'))).toBe(`Delete ${MUGS[0].name}`);
    expect(ui.getByRole('dialog')).toHaveSemantics({ role: 'dialog', name: `Delete ${MUGS[0].name}?` });
    expect(ui.runtime.input.focus.trapped).toBe(true);

    const seen = [focused(ui)];
    ui.fireEvent.keyDown('Tab');
    seen.push(focused(ui));
    ui.fireEvent.keyDown('Tab');
    seen.push(focused(ui));
    expect(seen).toEqual(['Keep it', 'Delete', 'Keep it']);
  });

  it('gives the keyboard back to the row on Keep it and on Escape', () => {
    const ui = mount();
    const opener = askToDelete(ui);

    ui.fireEvent.keyDown('Enter');
    ui.frame();
    expect(ui.queryByRole('dialog')).toBeNull();
    expect(ui.runtime.input.focus.focusedNode).toBe(opener);

    ui.fireEvent.keyDown('Enter');
    ui.frame();
    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(ui.queryByRole('dialog')).toBeNull();
    expect(ui.runtime.input.focus.focusedNode).toBe(opener);
    expect(names(ui)).toHaveLength(MUGS.length);
    expect(ui.queryByRole('status')).toBeNull();
  });

  it('deletes on confirm, announces it, and puts the keyboard on Undo', () => {
    const ui = mount();
    deleteFirst(ui);

    expect(ui.queryByRole('dialog')).toBeNull();
    expect(names(ui)).toEqual(MUGS.slice(1).map(row));
    expect(ui.getByRole('status')).toHaveSemantics({ role: 'status', name: `Deleted ${MUGS[0].name}` });
    expect(ui.runtime.input.focus.trapped).toBe(false);
    expect(focused(ui)).toBe(`Undo deleting ${MUGS[0].name}`);
  });

  it('puts the keyboard on Undo when the dialog fades out too', () => {
    const ui = mount(false);
    deleteFirst(ui);

    expect(ui.queryByRole('dialog')).toBeNull();
    expect(focused(ui)).toBe(`Undo deleting ${MUGS[0].name}`);
  });

  it('undoes with the key the reader just pressed, back in its place', () => {
    const ui = mount();
    deleteFirst(ui);

    ui.fireEvent.keyDown('Enter');
    runFrames(ui);

    expect(names(ui)).toEqual(MUGS.map(row));
    expect(ui.queryByRole('button', { name: `Undo deleting ${MUGS[0].name}` })).toBeNull();
  });

  it('keeps the deletion once the toast has gone', () => {
    const ui = mount();
    deleteFirst(ui);

    vi.advanceTimersByTime(5000);
    runFrames(ui);

    expect(ui.queryByRole('status')).toBeNull();
    expect(ui.queryByRole('button', { name: `Undo deleting ${MUGS[0].name}` })).toBeNull();
    expect(names(ui)).toEqual(MUGS.slice(1).map(row));
  });
});
