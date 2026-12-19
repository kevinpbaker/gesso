import { describe, expect, it } from 'vitest';

import { createComponent, createShellHistory, RouterService } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { RECENT_ORDERS, SHOP_ROUTES, ShopRouting } from './RoutingExample';

function mount(): Rendered {
  const ui = renderTest(createComponent(ShopRouting, {}), { width: 640, height: 380, routes: SHOP_ROUTES });
  // The shell's half of routing, played by the test: a memory history,
  // the same kind the docs site gives the running example.
  const router = ui.runtime.services.get(RouterService);
  const history = createShellHistory({ mode: 'memory' });
  router.setHistory(history);
  history.onChange(url => router.applyUrl(url));
  return ui;
}

function url(ui: Rendered): string {
  return ui.runtime.services.get(RouterService).url.value;
}

function press(ui: Rendered, name: string | RegExp): void {
  ui.fireEvent.click(ui.getByRole('button', { name }));
  ui.frame();
}

function follow(ui: Rendered, order: { id: string }): void {
  ui.fireEvent.click(ui.getByRole('link', { name: new RegExp(`^${order.id} `) }));
  ui.frame();
}

function toggle(ui: Rendered, name: string): void {
  ui.fireEvent.click(ui.getByRole('switch', { name }));
  ui.frame();
}

const [newest, second] = RECENT_ORDERS;

describe('the docs routing example', () => {
  it('replaces the tree below the outlet, and moves the url with it', () => {
    const ui = mount();
    expect(url(ui)).toBe('/');
    expect(ui.getByText('Good morning, Marisol')).toBeDefined();

    press(ui, 'Orders');

    expect(url(ui)).toBe(`/orders/${newest.number}`);
    expect(ui.queryByText('Good morning, Marisol')).toBeNull();
    expect(ui.getByRole('switch', { name: 'Paid only' })).toBeDefined();
    expect(ui.getByText(`Order ${newest.id}`)).toBeDefined();
  });

  it('keeps the layout and the leaf mounted when only a param changes', () => {
    const ui = mount();
    press(ui, 'Orders');
    toggle(ui, 'Prices');
    expect(ui.getByRole('switch', { name: 'Prices' })).toHaveSemantics({ states: [] });

    follow(ui, second);

    expect(url(ui)).toBe(`/orders/${second.number}`);
    expect(ui.getByText(`Order ${second.id}`)).toBeDefined();
    // Same instance, so the switch it was holding is still off.
    expect(ui.getByRole('switch', { name: 'Prices' })).toHaveSemantics({ states: [] });
  });

  it('rebuilds the layout when the route chain changes and comes back', () => {
    const ui = mount();
    press(ui, 'Orders');
    toggle(ui, 'Paid only');
    expect(ui.getByRole('switch', { name: 'Paid only' })).toHaveSemantics({ states: ['checked'] });

    press(ui, 'Today');
    expect(ui.queryByRole('switch', { name: 'Paid only' })).toBeNull();
    press(ui, 'Orders');

    // Leaving the route released the screen; returning built a new one.
    expect(ui.getByRole('switch', { name: 'Paid only' })).toHaveSemantics({ states: [] });
  });

  it('walks back through the history the shell holds', () => {
    const ui = mount();
    press(ui, 'Orders');
    follow(ui, second);
    press(ui, 'Today');

    press(ui, 'Back');

    expect(url(ui)).toBe(`/orders/${second.number}`);
    expect(ui.getByText(`Order ${second.id}`)).toBeDefined();
  });

  it('shows the start screen for an address it does not describe, and keeps the address', () => {
    const ui = mount();
    ui.runtime.services.get(RouterService).applyUrl('/refunds');
    ui.frame();

    expect(url(ui)).toBe('/refunds');
    expect(ui.getByText('Good morning, Marisol')).toBeDefined();
  });
});
