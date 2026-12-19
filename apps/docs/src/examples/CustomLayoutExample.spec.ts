import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { columnsFor, SupportBoard, THREADS } from './CustomLayoutExample';

function mount(width: number): Rendered {
  return renderTest(createComponent(SupportBoard, {}), { width, height: 360 });
}

/** Each card's box, in the order the board lays them out. */
function cards(ui: Rendered) {
  return THREADS.map(thread => ui.getLayout(ui.getByRole('group', { name: thread.subject })));
}

/**
 * The custom layouts page claims the masonry protocol makes as many
 * columns as fit, puts each card at the bottom of the shortest column,
 * and says so in the engine's explanation of the board and its cards.
 */
describe('the docs custom layout example', () => {
  it('makes as many columns as fit, and fewer when the board is narrow', () => {
    const wide = new Set(cards(mount(660)).map(card => card.x));
    const narrow = new Set(cards(mount(340)).map(card => card.x));

    expect(wide.size).toBe(columnsFor(660 - 32));
    expect(narrow.size).toBe(columnsFor(340 - 32));
    expect(narrow.size).toBeLessThan(wide.size);
  });

  it('lays the cards out in columns with no two overlapping', () => {
    const boxes = cards(mount(660));
    for (let index = 0; index < boxes.length; index++) {
      for (let other = 0; other < index; other++) {
        const a = boxes[index];
        const b = boxes[other];
        const overlaps = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
        expect(overlaps).toBe(false);
      }
    }
  });

  it('explains itself, and names itself on each card', () => {
    const ui = mount(660);

    expect(ui.explainText(ui.getByLabel('Board'))).toContain("layout 'masonry'");
    expect(ui.explainText(ui.getByLabel('Board'))).toContain('each in the shortest column');
    expect(ui.explainText(ui.getByRole('group', { name: THREADS[0].subject }))).toContain("'masonry' layout");
  });
});
