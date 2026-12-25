import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { PackingRow, PaymentsTile, RawPaymentsTotal, TODAYS_PAYMENTS } from './ErrorPathsExample';
import { formatMoney, type Order } from './sample';

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * What the errors page asserts about a throwing application, asserted
 * here so the page cannot claim a route the runtime has stopped taking.
 * A handler that throws on purpose cannot run on the docs site, because
 * the site's embed replaces the canvas with any reported error; the
 * listener seam is shown by this spec instead.
 */
describe('what an application error reaches', () => {
  // #region listener-spec
  it('reports a throwing listener and lets the click carry on', () => {
    const reported: { message: string; stack?: string }[] = [];
    const ui = renderTest(createComponent(PackingRow, { order: TODAYS_PAYMENTS[0] }), {
      width: 360,
      height: 120,
      onCreate: runtime => runtime.onListenerError((message, stack) => reported.push({ message, stack }))
    });

    ui.fireEvent.click(ui.getByRole('button', { name: 'Print slip' }));
    ui.frame();

    // One report, naming the event type and where the node is, with the stack.
    expect(reported).toHaveLength(1);
    expect(reported[0]?.message).toContain('No label printer is connected.');
    expect(reported[0]?.message).toContain('listener: click');
    expect(reported[0]?.stack).toBeDefined();

    // The click still reached the row, so the order is selected.
    expect(ui.getByLabel(`Order ${TODAYS_PAYMENTS[0].id}`)).toHaveSemantics({ states: ['selected'] });
  });
  // #endregion listener-spec

  // #region binding-spec
  it('reports a failed binding and leaves the last value on screen', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reported: string[] = [];
    const totals = new Subject<string>();
    const ui = renderTest(createComponent(RawPaymentsTotal, { feed: { totals } }), {
      width: 360,
      height: 80,
      onCreate: runtime => runtime.onBuildError(message => reported.push(message))
    });

    totals.next('$212.00');
    ui.frame();
    totals.error(new Error('The payments API closed the stream.'));
    ui.frame();

    // One report, naming the property. The binding is gone with its stream.
    expect(reported).toHaveLength(1);
    expect(reported[0]).toContain('The payments API closed the stream. (binding: text on ');
    // The text keeps what arrived before the failure.
    expect(ui.getByText('$212.00')).toBeDefined();
  });
  // #endregion binding-spec

  it('shows the total so far and says when the payments feed stops', () => {
    const console_ = vi.spyOn(console, 'error').mockImplementation(() => {});
    const payments = new Subject<Order>();
    const ui = renderTest(createComponent(PaymentsTile, { feed: { payments } }), { width: 340, height: 200 });

    expect(ui.getByText('No payments yet')).toBeDefined();
    payments.next(TODAYS_PAYMENTS[0]);
    payments.next(TODAYS_PAYMENTS[1]);
    ui.frame();
    payments.error(new Error('The payments API closed the stream.'));
    ui.frame();

    const total = TODAYS_PAYMENTS[0].totalCents + TODAYS_PAYMENTS[1].totalCents;
    expect(ui.getByText(formatMoney(total))).toBeDefined();
    expect(ui.getByText(/^2 payments, the last at /)).toBeDefined();
    expect(
      ui.getByText('Payments stopped arriving: The payments API closed the stream. The total may be behind.')
    ).toBeDefined();
    // The failure became a value, so nothing was unbound.
    expect(console_).not.toHaveBeenCalled();
  });
});
