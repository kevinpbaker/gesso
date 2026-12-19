import { describe, expect, it } from 'vitest';

import type { UiNode } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { MorningPage } from './ScrollInputExample';

function mount(): Rendered {
  return renderTest(createComponent(MorningPage, {}), { width: 400, height: 320 });
}

function offset(ui: Rendered, node: UiNode): number {
  return ui.explain(node).scroll?.scrollY ?? 0;
}

function wheelOver(ui: Rendered, node: UiNode, deltaY: number): void {
  const box = ui.getVisibleBox(node);
  ui.fireEvent.wheel({ x: box.x + box.width / 2, y: box.y + box.height / 2, deltaY });
  ui.frame();
  ui.frame();
}

/**
 * The scrolling-input page claims a wheel goes to the innermost scroll
 * container with room to move, and that `overscrollBehavior: 'contain'`
 * keeps what a container cannot use from chaining to the one around it.
 */
describe('the docs scroll input example', () => {
  it('scrolls the panel under the pointer, not the page', () => {
    const ui = mount();
    const page = ui.getByRole('region', { name: 'Morning' });
    const panel = ui.getByRole('list', { name: 'Latest orders' });

    wheelOver(ui, panel, 60);

    expect(offset(ui, panel)).toBeGreaterThan(0);
    expect(offset(ui, page)).toBe(0);
  });

  it('keeps a wheel past the panel end inside the panel', () => {
    const ui = mount();
    const page = ui.getByRole('region', { name: 'Morning' });
    const panel = ui.getByRole('list', { name: 'Latest orders' });

    for (let notch = 0; notch < 12; notch++) {
      wheelOver(ui, panel, 120);
    }

    const scroll = ui.explain(panel).scroll!;
    expect(scroll.scrollY).toBe(scroll.contentHeight - ui.getLayout(panel).height);
    expect(offset(ui, page)).toBe(0);
  });

  it('scrolls the page from outside the panel', () => {
    const ui = mount();
    const page = ui.getByRole('region', { name: 'Morning' });

    wheelOver(ui, ui.getByText('Running low'), 120);

    expect(offset(ui, page)).toBeGreaterThan(0);
  });
});
