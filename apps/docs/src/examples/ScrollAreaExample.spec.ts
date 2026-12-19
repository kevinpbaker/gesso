import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';

import { RecentOrders, SupportThread, THREAD } from './ScrollAreaExample';

function settle(ui: Rendered): void {
  for (let i = 0; i < 40; i++) {
    ui.frame((i + 1) * 16);
  }
}

/** The two fades, top then bottom, as the area draws them. */
function fades(ui: Rendered) {
  return ui.allNodes().filter(node => node.properties.get('backgroundGradient') !== undefined);
}

/**
 * The ScrollArea page claims: the bottom fades while there is more
 * below, the top once scrolled, a back-to-top button appears past
 * `backToTopAfter`, and `startAt="end"` opens a thread on its newest
 * message.
 */
describe('the docs scroll area example', () => {
  it('fades the bottom at first, and offers the way back once scrolled far', () => {
    const ui = renderTest(createComponent(RecentOrders, {}), { width: 340, height: 220 });
    settle(ui);
    const [top, bottom] = fades(ui);
    expect(top.properties.get('opacity')).toBe(0);
    expect(bottom.properties.get('opacity') ?? 1).toBe(1);

    ui.fireEvent.wheel({ x: 170, y: 110, deltaY: 400 });
    settle(ui);
    expect(top.properties.get('opacity') ?? 1).toBe(1);
    expect(ui.getByRole('button', { name: 'Back to top' })).toBeDefined();
  });

  it('opens a thread at its newest message', () => {
    const ui = renderTest(createComponent(SupportThread, {}), { width: 340, height: 130 });
    settle(ui);
    const [top, bottom] = fades(ui);

    expect(top.properties.get('opacity') ?? 1).toBe(1);
    expect(bottom.properties.get('opacity')).toBe(0);
    const last = THREAD.messages[THREAD.messages.length - 1];
    expect(ui.getByText(last.body)).toBeDefined();
  });
});
