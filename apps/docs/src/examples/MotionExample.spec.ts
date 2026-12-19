import { describe, expect, it } from 'vitest';

import type { UiNode } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { OPEN_ORDER, PackingScreen, TO_SHIP } from './MotionExample';

/** The translation `animateLayout` writes. */
function offsetY(node: UiNode): number {
  const transform = node.properties.get('transform') as { translateY?: number } | undefined;
  return transform?.translateY ?? 0;
}

const heightOf = (node: UiNode) => node.properties.get('height') as number;

/** Runs frames while anything still asks for one, and counts them. */
function drain(ui: Rendered, limit = 400): number {
  let frames = 0;
  while (ui.clock.isPending && frames < limit) {
    frames++;
    ui.frame();
  }
  return frames;
}

const mount = () => renderTest(createComponent(PackingScreen, {}), { width: 360, height: 400 });

/** The row of an order in the queue. */
const rowOf = (ui: Rendered, order: (typeof TO_SHIP)[number]) => ui.getByText(order.id).parent!;

/**
 * The Motion page claims: a property with a `transition` passes through
 * values nobody wrote on its way to the new one, and `animateLayout`
 * draws a row that changed places back where it was and lets it go,
 * while a row that did not change places is not animated.
 */
describe('the docs motion example', () => {
  it('moves a transitioned height and opacity through values between', () => {
    const ui = mount();
    const card = ui.getByText(`Order ${OPEN_ORDER.id}`).parent!.parent!.parent!;
    const details = ui.getByText(/^Ships to /).parent!;
    const closed = heightOf(card);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Details' }));
    ui.frame();
    ui.frame();

    expect(heightOf(card)).toBeGreaterThan(closed);
    expect(heightOf(card)).toBeLessThan(128);
    expect(details.properties.get('opacity') as number).toBeGreaterThan(0);
    expect(details.properties.get('opacity') as number).toBeLessThan(1);

    expect(drain(ui)).toBeGreaterThan(4);
    expect(heightOf(card)).toBe(128);
    expect(details.properties.get('opacity')).toBe(1);
  });

  it('draws a row that changed places back where it was, then lets it go', () => {
    const ui = mount();
    const sorted = [...TO_SHIP].sort((x, y) => y.totalCents - x.totalCents);
    const moving = sorted.find((order, index) => TO_SHIP.indexOf(order) !== index)!;
    const row = rowOf(ui, moving);
    const before = ui.getLayout(row).y;

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Largest' }));
    ui.frame();

    // Layout has moved the box; the modifier draws it back where it was.
    const after = ui.getLayout(row).y;
    expect(after).not.toBe(before);
    expect(offsetY(row)).toBeCloseTo(before - after, 0);

    expect(drain(ui)).toBeGreaterThan(4);
    expect(row.properties.has('transform')).toBe(false);
  });

  it('does not animate the rows when the card above them grows', () => {
    const ui = mount();
    const row = rowOf(ui, TO_SHIP[0]!);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Details' }));
    ui.frame();
    expect(offsetY(row)).toBe(0);
    drain(ui);
    expect(offsetY(row)).toBe(0);
  });
});
