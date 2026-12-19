import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { UiNode } from 'gesso-core';
import { createComponent, OverlayService } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ORDER, OrderRow } from './TooltipExample';
import { findCustomer } from './sample';

const EMAIL = `Email ${findCustomer(ORDER.customerId)!.name}`;

const SIZE = { width: 420, height: 260 };

function mount() {
  const ui = renderTest(createComponent(OrderRow, {}), SIZE);
  const at = (node: UiNode): { x: number; y: number } => {
    const box = ui.getLayout(node);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  return {
    ...ui,
    /** What the overlay layer is holding, which is what a tooltip is. */
    entries: () => ui.runtime.services.get(OverlayService).entries.value,
    /** The text of the tooltip that is up, or nothing. */
    shown: (): string | undefined => {
      const node = ui.queryByRole('tooltip');
      return node === null ? undefined : ui.getSemantics(node).label;
    },
    at,
    /** Puts the pointer in the middle of a node, through the hit tester. */
    hover: (node: UiNode) => {
      const point = at(node);
      ui.fireEvent.pointerMove(point.x, point.y);
    },
    away: () => ui.fireEvent.pointerMove(SIZE.width - 1, SIZE.height - 1)
  };
}

/**
 * The Tooltip page claims that a tooltip opens on a hover after its delay and
 * not before, that focus opens one at once so a keyboard reaches it,
 * that it never takes focus, and that the modifier and the component
 * open the same box. Each is a test, and the pointer goes through the
 * hit tester rather than at the handler, because a tooltip that only
 * answers a synthesized event is a tooltip nobody can open.
 */
describe('the docs tooltip example', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens after the default delay of 400ms, and not before it', () => {
    const ui = mount();
    ui.hover(ui.getByRole('button', { name: 'Print shipping label' }));

    vi.advanceTimersByTime(399);
    expect(ui.entries()).toHaveLength(0);

    vi.advanceTimersByTime(1);
    ui.frame();
    expect(ui.shown()).toBe('Print shipping label');
  });

  it('cancels a pending tooltip when the pointer leaves before it opens', () => {
    const ui = mount();
    ui.hover(ui.getByRole('button', { name: 'Print shipping label' }));
    vi.advanceTimersByTime(200);

    ui.away();
    vi.advanceTimersByTime(400);
    ui.frame();

    expect(ui.entries()).toHaveLength(0);
  });

  it('carries the placement on its overlay entry', () => {
    const ui = mount();
    ui.hover(ui.getByRole('button', { name: 'Refund order' }));
    vi.advanceTimersByTime(400);
    ui.frame();
    expect(ui.shown()).toBe('Refund order');
    // The engine puts it beside the anchor and flips it at the edge of the viewport.
    expect(ui.entries()[0]?.placement).toBe('bottom');
  });

  it('anchors to the button the modifier is on', () => {
    const ui = mount();
    const email = ui.getByRole('button', { name: EMAIL });
    ui.hover(email);
    vi.advanceTimersByTime(400);
    ui.frame();

    expect(ui.entries()[0]?.anchor).toBe(email);
    expect(ui.shown()).toBe(EMAIL);
  });

  it('opens on focus and closes on blur, so a keyboard reaches it', () => {
    const ui = mount();
    const print = ui.getByRole('button', { name: 'Print shipping label' });

    ui.fireEvent.focus(print);
    ui.frame();
    expect(ui.shown()).toBe('Print shipping label');

    ui.fireEvent.blur();
    ui.frame();
    expect(ui.entries()).toHaveLength(0);
  });

  it('is never itself a tab stop', () => {
    const ui = mount();

    ui.fireEvent.focus(ui.getByRole('button', { name: 'Print shipping label' }));
    ui.frame();
    // The tooltip is up and the button still holds the keyboard.
    expect(ui.entries()).toHaveLength(1);
    expect(ui.runtime.input.focus.focusedNode).toBe(ui.getByRole('button', { name: 'Print shipping label' }));

    ui.fireEvent.tab();
    ui.frame();

    // Tab went to the next button rather than into the tooltip.
    expect(ui.runtime.input.focus.focusedNode).toBe(ui.getByRole('button', { name: EMAIL }));
  });

  it('closes on a press, and the focus a press gives does not open it again', () => {
    const ui = mount();
    const badge = ui.getByText(ORDER.status);
    ui.hover(badge);
    vi.advanceTimersByTime(400);
    ui.frame();
    expect(ui.shown()).toBe('Packed and waiting for its label');

    // The badge takes no focus, so the press is the end of it.
    const onBadge = ui.at(badge);
    ui.fireEvent.pointerDown(onBadge.x, onBadge.y);
    ui.frame();
    expect(ui.entries()).toHaveLength(0);
    ui.fireEvent.pointerUp(onBadge.x, onBadge.y);

    const print = ui.getByRole('button', { name: 'Print shipping label' });
    ui.hover(print);
    vi.advanceTimersByTime(400);
    ui.frame();
    const onPrint = ui.at(print);
    ui.fireEvent.pointerDown(onPrint.x, onPrint.y);
    ui.frame();

    // The press closed it, and the button took focus from the press:
    // focus the keyboard cannot see, so the tooltip stays closed rather
    // than sitting over whatever the press went on to open.
    expect(ui.runtime.input.focus.focusedNode).toBe(print);
    expect(ui.entries()).toHaveLength(0);

    // A key makes that focus visible, and the tooltip opens for it.
    ui.fireEvent.press('ArrowRight');
    ui.frame();
    expect(ui.shown()).toBe('Print shipping label');
  });

  it('opens the same box from the component that wraps its child', () => {
    const ui = mount();
    ui.hover(ui.getByText(ORDER.status));

    vi.advanceTimersByTime(400);
    ui.frame();

    expect(ui.shown()).toBe('Packed and waiting for its label');
    expect(ui.entries()[0]?.placement).toBe('bottom');
  });

  it('says what it is, and is never hit by the pointer it followed', () => {
    const ui = mount();
    ui.hover(ui.getByRole('button', { name: 'Print shipping label' }));
    vi.advanceTimersByTime(400);
    ui.frame();

    const tip = ui.getByRole('tooltip');
    expect(tip).toHaveSemantics({ role: 'tooltip', name: 'Print shipping label' });
    expect(tip.getProperty('pointerEvents')).toBe('none');
  });
});
