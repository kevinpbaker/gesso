import { afterEach, describe, expect, it, vi } from 'vitest';

import { noKeyModifiers, type UiNode, type UiPointerDevice } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { INBOX, PhoneInbox } from './GesturesExample';

const FINGER: UiPointerDevice = { id: 7, kind: 'touch' };

function inbox(): Rendered {
  return renderTest(createComponent(PhoneInbox, {}), { width: 360, height: 420 });
}

function centreOf(ui: Rendered, node: UiNode): { x: number; y: number } {
  const box = ui.getVisibleBox(node);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

function rowOf(ui: Rendered, index: number): UiNode {
  return ui.getByText(INBOX[index].subject).parent!.parent!;
}

afterEach(() => {
  vi.useRealTimers();
});

/**
 * The page claims a press is a tap, a pan or a long press and never
 * two of them, and that a finger scrolls a list where a mouse does not.
 */
describe('the docs phone inbox', () => {
  it('opens a conversation on a tap', () => {
    const ui = inbox();
    const point = centreOf(ui, ui.getByText(INBOX[1].subject));

    ui.fireEvent.pointerDown(point.x, point.y);
    ui.fireEvent.pointerUp(point.x, point.y);
    ui.frame();

    expect(rowOf(ui, 1).getProperty('backgroundColor')).toBe('controlBackgroundHovered');
    expect(ui.getByText('Inbox')).toBeDefined();
  });

  it('marks a conversation on a long press, and the release is not a tap', () => {
    vi.useFakeTimers();
    const ui = inbox();
    const point = centreOf(ui, ui.getByText(INBOX[0].subject));

    ui.fireEvent.pointerDown(point.x, point.y);
    vi.advanceTimersByTime(500);
    ui.fireEvent.pointerUp(point.x, point.y);
    ui.frame();

    expect(ui.getByText('1 marked')).toBeDefined();
    expect(rowOf(ui, 0).getProperty('backgroundColor')).toBe('selectionBackground');
  });

  it('scrolls the list under a finger, and does not open the row the pan started on', () => {
    const ui = inbox();
    const start = centreOf(ui, ui.getByText(INBOX[2].subject));
    const before = ui.getVisibleBox(rowOf(ui, 0)).y;

    ui.runtime.input.pointer.pointerDown(start.x, start.y, 1, noKeyModifiers(), FINGER);
    ui.runtime.input.pointer.pointerMove(start.x, start.y - 40, 1, noKeyModifiers(), FINGER);
    ui.runtime.input.pointer.pointerUp(start.x, start.y - 40, 0, noKeyModifiers(), FINGER);
    ui.frame();

    expect(ui.getVisibleBox(rowOf(ui, 0)).y).toBeLessThan(before);
    expect(rowOf(ui, 2).getProperty('backgroundColor')).toBe('surface');
  });

  it('leaves the list where it is when a mouse makes the same drag', () => {
    const ui = inbox();
    const start = centreOf(ui, ui.getByText(INBOX[2].subject));
    const before = ui.getVisibleBox(rowOf(ui, 0)).y;

    ui.fireEvent.pointerDown(start.x, start.y);
    ui.fireEvent.pointerMove(start.x, start.y - 40);
    ui.fireEvent.pointerUp(start.x, start.y - 40);
    ui.frame();

    expect(ui.getVisibleBox(rowOf(ui, 0)).y).toBe(before);
  });
});
