import { describe, expect, it } from 'vitest';

import type { UiNode } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { BOWLS, BowlShelf } from './PointerExample';

function shelf(): Rendered {
  return renderTest(createComponent(BowlShelf, {}), { width: 380, height: 300 });
}

function centreOf(ui: Rendered, node: UiNode): { x: number; y: number } {
  const box = ui.getLayout(node);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A whole press at a point, through the hit tester. */
function pressAt(ui: Rendered, point: { x: number; y: number }): void {
  ui.fireEvent.pointerDown(point.x, point.y);
  ui.fireEvent.pointerUp(point.x, point.y);
  ui.frame();
}

/** The line under the list that names the chosen bowl's glaze and stock. */
function detailOf(bowl: (typeof BOWLS)[number]): string {
  return `${bowl.glaze} glaze, ${bowl.stock} on the shelf`;
}

function isStarred(ui: Rendered, bowl: (typeof BOWLS)[number]): boolean {
  const star = ui.getByRole('button', { name: `Star ${bowl.name}` });
  return ui.getSemantics(star).states?.includes('pressed') ?? false;
}

/**
 * Every press here goes through the hit tester at a coordinate and
 * every key through the keyboard controller, so a handler that answers
 * while its node is unreachable fails the spec.
 */
describe('the docs bowl shelf', () => {
  it('chooses a row when its text is pressed, because the press bubbles to the row', () => {
    const ui = shelf();

    pressAt(ui, centreOf(ui, ui.getByText(BOWLS[2].name)));

    expect(ui.getByText(detailOf(BOWLS[2]))).toBeDefined();
  });

  it('stars a bowl without choosing it, because the star stops its press', () => {
    const ui = shelf();

    pressAt(ui, centreOf(ui, ui.getByRole('button', { name: `Star ${BOWLS[3].name}` })));

    expect(isStarred(ui, BOWLS[3])).toBe(true);
    expect(ui.getByText(detailOf(BOWLS[0]))).toBeDefined();
  });

  it('takes a press just outside the star, inside its hit slop', () => {
    const ui = shelf();
    const star = ui.getByRole('button', { name: `Star ${BOWLS[1].name}` });
    const box = ui.getLayout(star);

    // Eight pixels left of the star's box: outside it, inside the slop.
    pressAt(ui, { x: box.x - 8, y: box.y + box.height / 2 });

    expect(isStarred(ui, BOWLS[1])).toBe(true);
    expect(ui.getByText(detailOf(BOWLS[0]))).toBeDefined();
  });

  it('lights the row under the pointer and clears it when the pointer leaves', () => {
    const ui = shelf();
    const name = ui.getByText(BOWLS[2].name);
    const row = name.parent!;

    const point = centreOf(ui, name);
    ui.fireEvent.pointerMove(point.x, point.y);
    ui.frame();
    expect(row.getProperty('backgroundColor')).toBe('controlBackgroundHovered');

    ui.fireEvent.pointerMove(2, 2);
    ui.frame();
    expect(row.getProperty('backgroundColor')).toBe('surface');
  });

  it('focuses the list on a press, so the arrow keys move the choice', () => {
    const ui = shelf();

    pressAt(ui, centreOf(ui, ui.getByText(BOWLS[1].name)));
    expect(ui.runtime.input.focus.focusedNode?.getProperty('label')).toBe('Bowls');

    ui.fireEvent.press('ArrowDown');
    ui.frame();
    expect(ui.getByText(detailOf(BOWLS[2]))).toBeDefined();

    ui.fireEvent.press('ArrowUp');
    ui.fireEvent.press('ArrowUp');
    ui.frame();
    expect(ui.getByText(detailOf(BOWLS[0]))).toBeDefined();
  });
});
