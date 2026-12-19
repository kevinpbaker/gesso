import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { PackingQueue, TO_PACK } from './PackingQueueExample';

function queue(): Rendered {
  return renderTest(createComponent(PackingQueue, {}), { width: 380, height: 280 });
}

/** The order ids top to bottom, read from the rows' own boxes. */
function shownOrder(ui: Rendered): string[] {
  return TO_PACK.map(order => ({ id: order.id, y: ui.getLayout(ui.getByText(order.id)).y }))
    .sort((a, b) => a.y - b.y)
    .map(entry => entry.id);
}

/**
 * The page claims the order commits as the carried row crosses each
 * row, and that the keyboard has its own way to move a row.
 */
describe('the docs packing queue', () => {
  it('reorders as a row is carried down past another', () => {
    const ui = queue();
    const first = ui.getLayout(ui.getByText(TO_PACK[0].id));
    const second = ui.getLayout(ui.getByText(TO_PACK[1].id));
    const x = first.x + 4;

    ui.fireEvent.pointerDown(x, first.y + first.height / 2);
    for (let y = first.y + first.height / 2; y <= second.y + second.height; y += 6) {
      ui.fireEvent.pointerMove(x, y);
      ui.frame();
    }

    // Still held: the list has already reordered under the carried row.
    expect(shownOrder(ui).slice(0, 2)).toEqual([TO_PACK[1].id, TO_PACK[0].id]);

    ui.fireEvent.pointerUp(x, second.y + second.height);
    ui.frame();
    expect(shownOrder(ui).slice(0, 2)).toEqual([TO_PACK[1].id, TO_PACK[0].id]);
  });

  it('moves the focused row with Alt and an arrow key', () => {
    const ui = queue();

    ui.fireEvent.tab();
    ui.fireEvent.press('ArrowDown', { alt: true });
    ui.frame();

    expect(shownOrder(ui).slice(0, 2)).toEqual([TO_PACK[1].id, TO_PACK[0].id]);
  });
});
