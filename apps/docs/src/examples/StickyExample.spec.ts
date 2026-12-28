import { describe, expect, it } from 'vitest';

import type { LayoutBox, UiNode } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { Catalogue, HEADER_HEIGHT, ROW_HEIGHT, SHELVES } from './StickyExample';

const OFFSET = 100;

/**
 * Mounts the example and keeps every mirrored node's *visible* box.
 *
 * `getLayout` answers where a node sits in the flow, and a sticky shift
 * is deliberately not part of that: the shift is applied when the node
 * is painted and undone when it is hit tested. The accessibility mirror
 * is handed the visible rectangle for the same reason a screen reader
 * needs it, so a spec can read the projection the renderer and the hit
 * tester agree on without reaching into the engine.
 *
 * A row that only scrolled is not sent again: the mirror hears how far
 * the list is scrolled, which is the one thing here that scrolls.
 */
function mount(): { ui: Rendered; seen: (node: UiNode) => LayoutBox } {
  const places = new Map<string, LayoutBox>();
  let scrolledTo = 0;
  const ui = renderTest(createComponent(Catalogue, {}), {
    width: 480,
    height: 340,
    onCreate: runtime =>
      runtime.onSemantics(update => {
        for (const { id, box, scrolled } of update.boxes) {
          places.set(id, { ...box, y: box.y + (scrolled?.y ?? 0) });
        }
        scrolledTo = update.scrolls?.at(-1)?.y ?? scrolledTo;
      })
  });
  return {
    ui,
    seen: node => {
      const place = places.get(node.id);
      if (place === undefined) {
        throw new Error(`Nothing mirrored for '${node.id}'.\n\n${ui.debug()}`);
      }
      return { ...place, y: place.y - scrolledTo };
    }
  };
}

/** A wheel over the middle of the list, and the frames it asks for. */
function scrollList(ui: Rendered, deltaY: number): void {
  const box = ui.getLayout(ui.getByRole('list', { name: 'Catalogue' }));
  ui.fireEvent.wheel({ x: box.x + box.width / 2, y: box.y + box.height / 2, deltaY });
  ui.frame();
  ui.frame();
}

/**
 * The claim is that the header holds at the list's edge while its own
 * rows travel under it, and leaves when its group does. Both are
 * geometry, so both are measured: the visible box against the flow box
 * it keeps, and the pointer against the row the header is covering.
 */
describe('the docs sticky example', () => {
  const mugs = SHELVES[0];

  it('holds the header at the top of the list while the rows move under it', () => {
    const { ui, seen } = mount();
    const list = ui.getLayout(ui.getByRole('list', { name: 'Catalogue' }));
    const header = ui.getByRole('heading', { name: 'Mugs' });
    const first = ui.getByRole('listitem', { name: mugs.products[0].name });
    const flow = ui.getLayout(header);

    expect(seen(header).y).toBe(list.y);

    scrollList(ui, OFFSET);

    // Seen at the same place, laid out at the same place: the shift is
    // not a layout change, which is why nothing around it re-measured.
    expect(seen(header).y).toBeCloseTo(list.y, 6);
    expect(ui.getLayout(header)).toEqual(flow);
    // Its rows are not sticky, so they moved by the whole offset.
    expect(seen(first).y).toBe(ui.getLayout(first).y - OFFSET);
  });

  it('lets the header leave with its category, and hands the edge to the next one', () => {
    const { ui, seen } = mount();
    const list = ui.getLayout(ui.getByRole('list', { name: 'Catalogue' }));
    const header = ui.getByRole('heading', { name: 'Mugs' });
    const groupHeight = HEADER_HEIGHT + mugs.products.length * ROW_HEIGHT;
    const past = groupHeight + 40;

    scrollList(ui, past);

    const gone = seen(header);
    // It stopped on its category's bottom edge rather than staying at
    // the top of the list, and the next category's header took the edge.
    expect(gone.y).toBeLessThan(list.y);
    expect(gone.y + gone.height).toBeCloseTo(list.y + groupHeight - past, 6);
    expect(seen(ui.getByRole('heading', { name: 'Bowls' })).y).toBeCloseTo(list.y, 6);
  });
});
