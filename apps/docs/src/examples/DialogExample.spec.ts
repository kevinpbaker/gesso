import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { Button } from 'gesso-core';
import { Dialog } from 'gesso-components';
import { AnimationService, OverlayService, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ORDER, OrderRefund } from './DialogExample';
import { findCustomer, formatMoney } from './sample';

const SIZE = { width: 460, height: 340 };

const mount = (): Rendered => {
  const ui = renderTest(createComponent(OrderRefund, {}), SIZE);
  // A close here is about focus and state, not motion: under reduced motion a panel goes at once.
  ui.runtime.services.get(AnimationService).applyReducedMotion(true);
  return ui;
};

/** The overlay entries that are open, which is what a dialog is. */
const entries = (ui: Rendered) => ui.runtime.services.get(OverlayService).entries.value;

/** The accessible name of whatever has the keyboard. */
const focusedName = (ui: Rendered) => {
  const node = ui.runtime.input.focus.focusedNode;
  return node === null ? undefined : ui.getSemantics(node).label;
};

/** Opens a dialog the way a reader does: focus the button, then click it. */
function openWith(ui: Rendered, name: string) {
  const opener = ui.getByRole('button', { name });
  ui.fireEvent.focus(opener);
  ui.fireEvent.click(opener);
  ui.frame();
  return opener;
}

/**
 * The Dialog page claims a dialog draws nothing where it is written, traps
 * the keyboard and hands it back to its opener, closes on Escape when
 * it is dismissible and ignores Escape when it is not, opens centred,
 * and announces itself as a modal dialog with a name and a
 * description. Each is a test.
 */
describe('the docs dialog example', () => {
  it('renders nothing where it is declared until it is opened', () => {
    const ui = mount();

    expect(ui.queryByRole('dialog')).toBeNull();
    expect(entries(ui)).toHaveLength(0);

    openWith(ui, 'Refund');

    expect(entries(ui)).toHaveLength(1);
    expect(ui.getByRole('dialog')).toBeDefined();
    // The content the caller wrote is in the overlay layer, not in the
    // column the component was declared in.
    expect(ui.getByRole('button', { name: 'Cancel' })).toBeDefined();
  });

  it('says what it is, what it is called, and that it is modal', () => {
    const ui = mount();
    openWith(ui, 'Refund');

    const customer = findCustomer(ORDER.customerId)!;
    expect(ui.getByRole('dialog')).toHaveSemantics({ role: 'dialog', name: `Refund order ${ORDER.id}?` });
    const record = ui.getSemantics(ui.getByRole('dialog'));
    expect(record.description).toBe(
      `${customer.name} gets ${formatMoney(ORDER.totalCents)} back. You can't undo a refund.`
    );
    expect(record.states).toEqual(['modal']);
  });

  it('opens centred in the canvas, pinned to no edge but a margin on each', () => {
    const ui = mount();
    openWith(ui, 'Refund');

    const entry = entries(ui)[0];
    expect(entry.center).toBe('both');
    expect([entry.top, entry.right, entry.bottom, entry.left]).toEqual([16, 16, 16, 16]);
    expect(entry.anchor ?? null).toBeNull();
  });

  it('traps the keyboard inside, and hands it back to the opener', () => {
    const ui = mount();
    const opener = openWith(ui, 'Refund');

    expect(ui.runtime.input.focus.trapped).toBe(true);

    // Tab walks the two buttons inside the dialog and wraps, so it
    // never reaches the openers underneath.
    const visited = [focusedName(ui)];
    ui.fireEvent.keyDown('Tab');
    visited.push(focusedName(ui));
    ui.fireEvent.keyDown('Tab');
    visited.push(focusedName(ui));
    expect(visited).toEqual(['Cancel', 'Refund', 'Cancel']);

    // Shift+Tab walks the same ring backwards.
    ui.fireEvent.keyDown('Tab', { shift: true });
    expect(focusedName(ui)).toBe('Refund');

    ui.fireEvent.click(ui.getAllByRole('button', { name: 'Cancel' })[0]);
    ui.frame();

    expect(entries(ui)).toHaveLength(0);
    expect(ui.runtime.input.focus.trapped).toBe(false);
    expect(ui.runtime.input.focus.focusedNode).toBe(opener);
    expect(ui.getByText(/, Paid$/)).toBeDefined();
  });

  it('refunds the order from the dialog, and then refuses a second refund', () => {
    const ui = mount();
    openWith(ui, 'Refund');

    const buttons = ui.getAllByRole('button', { name: 'Refund' });
    ui.fireEvent.click(buttons[buttons.length - 1]);
    ui.frame();

    expect(entries(ui)).toHaveLength(0);
    expect(ui.getByText(/, Refunded$/)).toBeDefined();
    expect(ui.getByRole('button', { name: 'Refund', disabled: true })).toBeDefined();
  });

  it('closes on Escape when it is dismissible', () => {
    const ui = mount();
    const opener = openWith(ui, 'Refund');

    ui.fireEvent.keyDown('Escape');
    ui.frame();

    expect(entries(ui)).toHaveLength(0);
    expect(ui.queryByRole('dialog')).toBeNull();
    expect(ui.runtime.input.focus.focusedNode).toBe(opener);
  });

  it('ignores Escape, and a press outside, when dismissible is false', () => {
    const ui = mount();
    openWith(ui, 'Print labels');

    // A backdrop all the same, so the page takes no press, but one that
    // closes nothing.
    expect(entries(ui)[0].dismissOnOutsidePress).toBe(false);
    expect(entries(ui)[0].modal).toBe(true);

    ui.fireEvent.keyDown('Escape');
    ui.frame();

    expect(entries(ui)).toHaveLength(1);
    expect(ui.runtime.input.focus.trapped).toBe(true);

    // The button inside is the only way out.
    ui.fireEvent.click(ui.getByRole('button', { name: 'Stop printing' }));
    ui.frame();
    expect(entries(ui)).toHaveLength(0);
  });

  it('asks for a backdrop when it is dismissible', () => {
    const ui = mount();
    openWith(ui, 'Refund');

    expect(entries(ui)[0].dismissOnOutsidePress).toBe(true);
  });

  it('reports a close exactly once, whatever closed it', () => {
    const open = new BehaviorSubject(false);
    let calls = 0;
    const ui = renderTest(
      createComponent(Dialog, {
        open,
        title: 'Delete',
        content: Button({ text: 'Cancel', label: 'Cancel' }),
        onClose: () => {
          calls += 1;
          open.next(false);
        }
      }),
      SIZE
    );
    // A close here is about focus and state, not motion: under reduced motion a panel goes at once.
    ui.runtime.services.get(AnimationService).applyReducedMotion(true);

    open.next(true);
    ui.frame();
    ui.fireEvent.keyDown('Escape');
    ui.frame();

    // One close, one call: the overlay entry reports it, and the
    // component does not report it a second time.
    expect(calls).toBe(1);
    expect(open.value).toBe(false);

    // The same on a programmatic close, where nothing in the dialog
    // ran a handler at all.
    open.next(true);
    ui.frame();
    open.next(false);
    ui.frame();

    expect(calls).toBe(2);
    expect(entries(ui)).toHaveLength(0);
  });

  it('carries the declaring tree environment across to the overlay layer', () => {
    const ui = mount();
    openWith(ui, 'Refund');

    // The placeholder the component left behind, so the content in the
    // layer inherits this tree's theme rather than the default one.
    expect(entries(ui)[0].environment ?? null).not.toBeNull();
  });
});
