import { afterEach, describe, expect, it, vi } from 'vitest';

import { Column, Text, type UiChild } from 'gesso-core';
import {
  computed,
  createComponent,
  createShellHistory,
  internalState,
  RouterService,
  ServiceRegistry
} from 'gesso-framework';
import { Fragment, jsx } from 'gesso-framework/jsx-runtime';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { customerOf, OrderDetail, Orders, ShippingApp, ShippingList, TO_SHIP } from './FromReactExample';

function mount(): Rendered {
  const services = new ServiceRegistry();
  services.register(ShippingList);
  const ui = renderTest(createComponent(ShippingApp, {}), {
    width: 340,
    height: 380,
    services,
    routes: { routes: [Orders, OrderDetail], notFound: Orders }
  });
  // The shell's half of routing: the memory history the site gives the running example.
  const router = ui.runtime.services.get(RouterService);
  const history = createShellHistory({ mode: 'memory' });
  router.setHistory(history);
  history.onChange(url => router.applyUrl(url));
  ui.frame();
  return ui;
}

const press = (ui: Rendered, role: 'link' | 'button', name: string) => {
  ui.fireEvent.click(ui.getByRole(role, { name }));
  ui.frame();
};

const [first, second] = TO_SHIP;

/** The page's claims: the two screens work as its text says, and the habits it warns about do what it says they do. */
describe('the docs guide for React developers', () => {
  it('has five orders, each for a customer of its own, so a name finds one', () => {
    expect(new Set(TO_SHIP.map(customerOf)).size).toBe(5);
    expect(TO_SHIP).toHaveLength(5);
  });

  it('narrows the list as the field changes, and says so when nothing matches', () => {
    const ui = mount();
    expect(ui.getAllByRole('link')).toHaveLength(5);

    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Find a customer' }));
    ui.fireEvent.type(customerOf(second).slice(0, 3).toUpperCase());
    ui.frame();
    expect(ui.getAllByRole('link')).toHaveLength(1);
    expect(ui.getByRole('link', { name: customerOf(second) })).toBeDefined();

    ui.fireEvent.type('zzz');
    ui.frame();
    expect(ui.queryByRole('link')).toBeNull();
    expect(ui.getByText('No customer matches.')).toBeDefined();
  });

  it('opens an order at its own url, and both screens see it shipped', () => {
    const ui = mount();
    expect(ui.queryByText('Shipped')).toBeNull();

    press(ui, 'link', customerOf(first));
    expect(ui.runtime.services.get(RouterService).url.value).toBe(`/orders/${first.number}`);

    press(ui, 'button', 'Mark as shipped');
    expect(ui.getSemantics(ui.getByRole('button', { name: 'Shipped' })).disabled).toBe(true);

    press(ui, 'link', 'All orders');
    expect(ui.getAllByText('Shipped')).toHaveLength(1);
    expect(ui.getAllByRole('link')).toHaveLength(5);
  });
});

describe('the habits the guide warns about', () => {
  afterEach(() => vi.restoreAllMocks());

  it('leaves a value read in the body as it was, and says nothing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const count = internalState(6);
    const Read = (): UiChild => Text({ text: `${count.value} read` });
    const Bound = (): UiChild => Text({ text: computed(() => `${count.value} bound`) });
    const ui = renderTest(Column({}, createComponent(Read, {}), createComponent(Bound, {})));

    count.value = 5;
    ui.frame();

    expect(ui.getByText('6 read')).toBeDefined();
    expect(ui.getByText('5 bound')).toBeDefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it('takes an early return once', () => {
    const loading = internalState(true);
    const Page = (): UiChild => (loading.value ? Text({ text: 'Loading' }) : Text({ text: 'Orders' }));
    const ui = renderTest(Column({}, createComponent(Page, {})));

    loading.value = false;
    ui.frame();

    expect(ui.getByText('Loading')).toBeDefined();
    expect(ui.queryByText('Orders')).toBeNull();
  });

  it('throws on a fragment and on a bare string, which both pass the type check', () => {
    expect(() => renderTest(jsx(Fragment, { children: [] }))).toThrow(/fragments are not supported/);
    expect(() => renderTest(jsx('column', { children: 'Orders' }))).toThrow(/only allowed inside <text> or <button>/);
  });
});
