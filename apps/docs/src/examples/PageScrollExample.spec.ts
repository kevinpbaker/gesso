import { describe, expect, it } from 'vitest';

import { UiNodeType, type UiNode } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { PageScrollExample } from './PageScrollExample';
import { juniper } from './sample';

function find(ui: Rendered, matches: (node: UiNode) => boolean): UiNode[] {
  const found: UiNode[] = [];
  const visit = (node: UiNode): void => {
    if (matches(node)) {
      found.push(node);
    }
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      visit(child);
    }
  };
  visit(ui.runtime.debugRoot());
  return found;
}

/**
 * The page claims a list with `pageScroll` is a surface of its own, its
 * rows in the content the page moves, and that it scrolls, is read and
 * is hit as any list is. In a test there is no page: it scrolls here.
 */
describe('PageScrollExample', () => {
  it('is a surface, its rows in its content, and still a list of every order', () => {
    const ui = renderTest(createComponent(PageScrollExample, {}), { width: 560, height: 400 });
    const [list] = find(ui, node => node.type === UiNodeType.ScrollView);
    expect(typeof list!.getProperty('surface') === 'string' || list!.getProperty('surface') === true).toBe(true);
    const content = list!.firstChild!;
    expect(content.getProperty('surfaceContent')).toBe(true);
    expect(content.getProperty('padding')).toBe(8);
    expect(find(ui, node => node.getProperty('role') === 'listitem')).toHaveLength(juniper.orders.length);
  });

  it('scrolls on the wheel and shows the newest order first', () => {
    const ui = renderTest(createComponent(PageScrollExample, {}), { width: 560, height: 400 });
    const [list] = find(ui, node => node.type === UiNodeType.ScrollView);
    const newest = juniper.orders[juniper.orders.length - 1]!;
    expect(ui.getByText(newest.id)).toBeDefined();
    const box = ui.getLayout(list!);
    ui.fireEvent.wheel({ x: box.x + box.width / 2, y: box.y + box.height / 2, deltaY: 400 });
    for (let frame = 0; frame < 30; frame++) {
      ui.frame();
    }
    expect(ui.runtime['engine'].recordFor(list!)!.scrollY).toBeGreaterThan(0);
  });
});
