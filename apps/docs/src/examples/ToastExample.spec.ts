import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Toast } from 'gesso-components';
import { createComponent, OverlayService } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ORDER, PackOrder } from './ToastExample';

const SIZE = { width: 420, height: 260 };

function mount() {
  const ui = renderTest(createComponent(PackOrder, {}), SIZE);
  return {
    ...ui,
    /** What the overlay layer is holding, which is where a toast is drawn. */
    entries: () => ui.runtime.services.get(OverlayService).entries.value,
    raise: (name: string) => {
      ui.fireEvent.click(ui.getByRole('button', { name }));
      ui.frame();
    }
  };
}

/**
 * The Toast page claims that a toast is controlled, that it announces itself
 * through a role rather than by taking focus, that `info` waits its
 * turn and `error` interrupts, that a duration dismisses it and 0
 * keeps it up, and that the dismiss button closes it. Each is a test.
 */
describe('the docs toast example', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows nothing until the application opens one', () => {
    const ui = mount();

    expect(ui.entries()).toHaveLength(0);
    expect(ui.queryByRole('status')).toBeNull();
    expect(ui.queryByRole('alert')).toBeNull();
  });

  it('announces an ordinary notice as a status, named by its message', () => {
    const ui = mount();
    ui.raise('Mark as packed');

    expect(ui.entries()).toHaveLength(1);
    expect(ui.getByRole('status')).toHaveSemantics({ role: 'status', name: `Order ${ORDER.id} marked as packed` });
    // It waits its turn rather than interrupting, so there is no alert.
    expect(ui.queryByRole('alert')).toBeNull();
  });

  it('announces an error as an alert, which interrupts', () => {
    const ui = mount();
    ui.raise('Print label');

    expect(ui.getByRole('alert')).toHaveSemantics({ role: 'alert', name: 'The label printer is offline' });
    expect(ui.queryByRole('status')).toBeNull();
  });

  it('never takes the focus away from what raised it', () => {
    const ui = mount();
    const button = ui.getByRole('button', { name: 'Print label' });
    ui.fireEvent.focus(button);
    ui.raise('Print label');

    expect(ui.runtime.input.focus.focusedNode).toBe(button);
  });

  it('dismisses itself after its duration, and writes the cell back', () => {
    const ui = mount();
    ui.raise('Mark as packed');

    vi.advanceTimersByTime(4999);
    expect(ui.entries()).toHaveLength(1);

    vi.advanceTimersByTime(1);
    ui.frame();

    // `onClose` ran, and the timer is not the action: the order stays packed.
    expect(ui.entries()).toHaveLength(0);
    expect(ui.queryByRole('status')).toBeNull();
    expect(ui.getByText(/, Packed$/)).toBeDefined();
  });

  it('undoes from its action, and closes', () => {
    const ui = mount();
    ui.raise('Mark as packed');
    expect(ui.getByText(/, Packed$/)).toBeDefined();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Undo' }));
    ui.frame();

    expect(ui.entries()).toHaveLength(0);
    expect(ui.getByText(new RegExp(`, ${ORDER.status}$`))).toBeDefined();
    ui.raise('Mark as packed');
    expect(ui.entries()).toHaveLength(1);
  });

  it('stays up for as long as it takes when the duration is 0', () => {
    const ui = mount();
    ui.raise('Print label');

    vi.advanceTimersByTime(60_000);
    ui.frame();

    expect(ui.getByRole('alert')).toBeDefined();
  });

  it('closes from the dismiss button', () => {
    const ui = mount();
    ui.raise('Print label');

    const dismiss = ui.getByRole('button', { name: 'Dismiss' });
    ui.fireEvent.click(dismiss);
    ui.frame();

    expect(ui.entries()).toHaveLength(0);
    expect(ui.queryByRole('alert')).toBeNull();
  });

  it('does not answer Escape, so the key reaches whatever else wants it', () => {
    const ui = mount();
    ui.raise('Print label');

    ui.fireEvent.keyDown('Escape');
    ui.frame();

    expect(ui.entries()).toHaveLength(1);
  });

  it('puts the dismiss button in the tab order, after the app that raised it', () => {
    const ui = mount();
    ui.raise('Print label');
    ui.fireEvent.focus(ui.getByRole('button', { name: 'Mark as packed' }));

    const reached: (string | undefined)[] = [];
    for (let step = 0; step < 3; step++) {
      ui.fireEvent.tab();
      ui.frame();
      const node = ui.runtime.input.focus.focusedNode;
      reached.push(node === null ? undefined : ui.querySemantics(node)?.label);
    }

    // The overlay layer is mounted above the app root, so the toast's
    // own control comes after the screen's and the order wraps.
    expect(reached).toEqual(['Print label', 'Dismiss', 'Mark as packed']);
  });

  it('keeps its accessible name to the message it shows', () => {
    const open = new BehaviorSubject(true);
    const message = new BehaviorSubject('Order #4999 marked as packed');
    const ui = renderTest(createComponent(Toast, { open, message, duration: 0 }), SIZE);
    ui.frame();
    expect(ui.getByRole('status')).toHaveSemantics({ name: 'Order #4999 marked as packed' });

    message.next('Order #4999 marked as shipped');
    ui.frame();

    // The name is bound like the text drawn, so a screen reader hears
    // the message the toast shows, not the one it opened with.
    expect(ui.getByText('Order #4999 marked as shipped')).toBeDefined();
    expect(ui.getByRole('status')).toHaveSemantics({ name: 'Order #4999 marked as shipped' });
  });

  it('is pinned to the bottom start corner rather than placed in the layout', () => {
    const ui = mount();
    ui.raise('Mark as packed');

    // The start corner, which the overlay layer turns into the left one
    // in this left-to-right page and the right one in a right-to-left one.
    const entry = ui.entries()[0];
    expect(entry.bottom).toBe(24);
    expect(entry.start).toBe(24);
    expect(entry.anchor).toBeUndefined();
    // The placeholder left where the component was declared is what
    // the overlay's content inherits its theme from.
    expect(entry.environment).not.toBeNull();
  });

  it('replaces one notice with the other, because only one is open at a time', () => {
    const ui = mount();
    ui.raise('Mark as packed');
    expect(ui.getByRole('status')).toBeDefined();

    ui.raise('Print label');

    expect(ui.entries()).toHaveLength(1);
    expect(ui.queryByRole('status')).toBeNull();
    expect(ui.getByRole('alert')).toBeDefined();
  });
});
