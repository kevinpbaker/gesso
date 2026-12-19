import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { RETIRED, RetiredPlanters } from './HoldToConfirmExample';

function planters(): Rendered {
  const ui = renderTest(createComponent(RetiredPlanters, {}), { width: 400, height: 220 });
  ui.frame(1000);
  return ui;
}

/** The middle of the first "Hold to remove" tile. */
function firstTile(ui: Rendered): { x: number; y: number } {
  const box = ui.getLayout(ui.getAllByText('Hold to remove')[0].parent!);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Drives frames at 16 ms from `from` until the clock reads `until`. */
function holdUntil(ui: Rendered, from: number, until: number): void {
  for (let time = from + 16; time <= until; time += 16) {
    ui.frame(time);
  }
}

/**
 * The page claims a hold for the whole duration (600 ms by default)
 * confirms, and a hold let go early confirms nothing and leaves no
 * fill behind. Everything goes through the pointer and the clock.
 */
describe('the docs hold to confirm example', () => {
  it('removes a planter once the press has been held for the whole duration', () => {
    const ui = planters();
    const at = firstTile(ui);

    ui.fireEvent.pointerDown(at.x, at.y);
    holdUntil(ui, 1000, 1700);
    ui.frame();

    expect(ui.queryByText(RETIRED[0].name)).toBeNull();
    expect(ui.getByText(`${RETIRED[0].name} is no longer in the shop.`)).toBeDefined();
  });

  it('removes nothing when the press is let go early', () => {
    const ui = planters();
    const at = firstTile(ui);
    const tile = ui.getAllByText('Hold to remove')[0].parent!;

    ui.fireEvent.pointerDown(at.x, at.y);
    holdUntil(ui, 1000, 1200);
    expect(tile.decorations).not.toBeNull();

    ui.fireEvent.pointerUp(at.x, at.y);
    holdUntil(ui, 1200, 2000);

    expect(ui.getByText(RETIRED[0].name)).toBeDefined();
    expect(tile.decorations).toBeNull();
  });
});
