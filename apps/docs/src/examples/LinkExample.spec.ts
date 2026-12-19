import { describe, expect, it } from 'vitest';

import { createComponent, type ShellRequest } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ShopLinks, TRACKING_URL } from './LinkExample';

function mount() {
  const requests: ShellRequest[] = [];
  const ui = renderTest(createComponent(ShopLinks, {}), {
    width: 340,
    height: 300,
    onCreate: runtime => runtime.onShellRequest(request => requests.push(request))
  });
  return { ui, requests };
}

/**
 * The page claims that every one of these is announced as a link, that
 * an `href` is a request to the shell, that a link with only `onPress`
 * stays inside the app, that Enter follows a link, that a disabled one
 * refuses, and that `children` can differ from the name.
 */
describe('the docs link example', () => {
  it('announces every one of them as a link, and none as a button', () => {
    const { ui } = mount();

    for (const name of ['Orders', 'Customers', 'Products', 'Track parcel', 'Download invoice']) {
      expect(ui.getByRole('link', { name })).toBeTruthy();
    }
    expect(ui.getByRole('link', { name: 'Help centre, opens in a new tab' })).toBeTruthy();
    expect(ui.getByText('Help centre')).toBeTruthy();
    expect(ui.queryByRole('button')).toBeNull();
  });

  it('keeps the section links inside the app', () => {
    const { ui, requests } = mount();

    ui.fireEvent.click(ui.getByRole('link', { name: 'Customers' }));
    ui.frame();

    expect(ui.getByText('40 customers in 37 countries')).toBeTruthy();
    expect(requests).toEqual([]);
  });

  it('asks the shell to open an href, from a click or from Enter', () => {
    const { ui, requests } = mount();
    const track = ui.getByRole('link', { name: 'Track parcel' });

    ui.fireEvent.click(track);
    ui.frame();
    ui.fireEvent.focus(track);
    ui.fireEvent.press('Enter');
    ui.frame();

    expect(requests).toEqual([
      { type: 'openUrl', url: TRACKING_URL },
      { type: 'openUrl', url: TRACKING_URL }
    ]);
  });

  it('refuses a press on the disabled link', () => {
    const { ui, requests } = mount();
    const invoice = ui.getByRole('link', { name: 'Download invoice' });

    ui.fireEvent.click(invoice);
    ui.frame();

    expect(ui.getSemantics(invoice).disabled).toBe(true);
    expect(requests).toEqual([]);
  });
});
