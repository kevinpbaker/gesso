import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { DragOut, lowStock, ORDER_LINE } from './DragOutExample';

/** What a browser makes of a drag is `dragOut.pw.ts`'s to say. This is the data the page promises. */
describe('the docs drag-out example', () => {
  it('has the three things to drag, and says it is waiting for one', () => {
    const ui = renderTest(createComponent(DragOut, {}), { width: 380, height: 280 });
    expect(ui.getByText('Drag one into another window')).toBeTruthy();
    for (const name of ['Order #4800', 'Low stock', 'Shelf label']) {
      expect(ui.getByRole('group', { name })).toBeTruthy();
    }
  });

  it('carries a line about the order, and a file a spreadsheet opens', async () => {
    expect(ORDER_LINE).toMatch(/^Order #4800 for .+, \$158\.00$/);
    const lines = (await lowStock().text()).trimEnd().split('\n');
    expect(lines[0]).toBe('Product,In stock');
    expect(lines).toContain('Moss mug,4');
  });
});
