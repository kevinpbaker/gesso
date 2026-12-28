import { BehaviorSubject, defer, Subject } from 'rxjs';
import { afterEach, expect, it, vi } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';

import { StudioDashboard } from './ErrorBoundaryExample';

afterEach(() => {
  vi.restoreAllMocks();
});

// #region retry-spec
it('keeps the other tile up, reports the failure, and connects again on Try again', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const reported: string[] = [];
  const takings = new BehaviorSubject('$212.00');
  let queue = new Subject<string>();
  const waiting = defer(() => (queue = new Subject<string>()));

  const ui = renderTest(createComponent(StudioDashboard, { feeds: { takings, waiting } }), {
    width: 480,
    height: 160,
    onCreate: runtime => runtime.onBuildError(message => reported.push(message))
  });
  queue.next('3 orders');
  ui.frame();
  expect(ui.getByText('3 orders')).toBeDefined();

  queue.error(new Error('The shipping queue closed the connection.'));
  takings.next('$248.00');
  ui.frame();
  expect(ui.getByText("We can't reach this service.")).toBeDefined();
  expect(ui.queryByText('3 orders')).toBeNull();
  expect(ui.getByText('$248.00')).toBeDefined();
  expect(reported).toHaveLength(1);

  ui.fireEvent.click(ui.getByRole('button', { name: 'Try again' }));
  queue.next('5 orders');
  ui.frame();
  expect(ui.getByText('5 orders')).toBeDefined();
});
// #endregion retry-spec
