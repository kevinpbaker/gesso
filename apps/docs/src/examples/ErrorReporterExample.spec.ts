import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { createErrorReporter, PrintSlip, type ErrorReport } from './ErrorReporterExample';

/** Mounts the desk with the reporter where `createApp` would call `onError` for a listener. */
function mount() {
  const sent: ErrorReport[] = [];
  const report = createErrorReporter(next => sent.push(next), '2.4.1');
  const ui = renderTest(createComponent(PrintSlip, {}), {
    width: 320,
    height: 120,
    onCreate: runtime => runtime.onListenerError((message, stack) => report(message, stack, 'listener'))
  });
  return { ui, sent, report };
}

describe('the docs error reporter example', () => {
  // #region receives
  it('receives the message, the stack and the source, and sends them once', () => {
    const { ui, sent } = mount();

    // The same press twice: one failure, so one report.
    for (let press = 0; press < 2; press++) {
      ui.fireEvent.click(ui.getByRole('button', { name: 'Print slip' }));
    }
    ui.frame();

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ source: 'listener', release: '2.4.1', urgent: false });
    expect(sent[0].message).toContain('No label printer is connected.');
    expect(sent[0].stack).toContain('No label printer is connected.');
  });
  // #endregion receives

  it('marks a renderer failure as urgent', () => {
    const sent: ErrorReport[] = [];
    const report = createErrorReporter(next => sent.push(next), '2.4.1');

    report('The GPU device was lost.', undefined, 'renderer');

    expect(sent).toEqual([
      { message: 'The GPU device was lost.', stack: undefined, source: 'renderer', release: '2.4.1', urgent: true }
    ]);
  });

  it('never throws, even when the error service does', () => {
    const report = createErrorReporter(() => {
      throw new Error('Offline');
    }, '2.4.1');

    expect(() => report('One frame failed.', undefined, 'frame')).not.toThrow();
  });
});
