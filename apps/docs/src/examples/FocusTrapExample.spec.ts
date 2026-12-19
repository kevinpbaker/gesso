import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { RefundOrder } from './FocusTrapExample';

function order(): Rendered {
  return renderTest(createComponent(RefundOrder, {}), { width: 420, height: 300 });
}

/**
 * A whole press on a button, through the hit tester, because focus on
 * press is what records the control a trap restores.
 */
function pressButton(ui: Rendered, name: string): void {
  const box = ui.getLayout(ui.getByRole('button', { name }));
  ui.fireEvent.pointerDown(box.x + box.width / 2, box.y + box.height / 2);
  ui.fireEvent.pointerUp(box.x + box.width / 2, box.y + box.height / 2);
  ui.frame();
}

function focusedLabel(ui: Rendered): unknown {
  return ui.runtime.input.focus.focusedNode?.getProperty('label');
}

/**
 * The page claims the trap keeps Tab inside the panel, refuses focus
 * outside it, `autoFocus()` puts the caret in the field, and closing
 * hands focus back to the control that opened it.
 */
describe('the docs refund panel', () => {
  it('puts the caret in the reason field when the panel opens', () => {
    const ui = order();
    pressButton(ui, 'Refund');
    ui.frame();

    expect(ui.getByRole('textbox', { name: 'Reason' })).toHaveFocus();
  });

  it('keeps Tab inside the panel and refuses focus outside it', () => {
    const ui = order();
    pressButton(ui, 'Refund');
    ui.frame();

    const stops: unknown[] = [];
    for (let step = 0; step < 4; step++) {
      ui.fireEvent.tab();
      ui.frame();
      stops.push(focusedLabel(ui));
    }
    expect(stops).toEqual(['Confirm refund', 'Cancel', 'Reason', 'Confirm refund']);

    ui.fireEvent.focus(ui.getByRole('button', { name: 'Print label' }));
    expect(focusedLabel(ui)).toBe('Confirm refund');
  });

  it('hands focus back to the opener when the panel closes', () => {
    const ui = order();
    pressButton(ui, 'Refund');
    ui.frame();
    pressButton(ui, 'Cancel');
    ui.frame();

    expect(ui.queryByRole('dialog')).toBeNull();
    expect(ui.getByRole('button', { name: 'Refund' })).toHaveFocus();
  });

  it('refunds the order', () => {
    const ui = order();
    pressButton(ui, 'Refund');
    ui.frame();
    ui.fireEvent.type('Cracked in the post');
    pressButton(ui, 'Confirm refund');
    ui.frame();

    expect(ui.getByText(/, Refunded$/)).toBeDefined();
  });
});
