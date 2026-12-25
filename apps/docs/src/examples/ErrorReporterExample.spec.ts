import { concat, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { defineModifier } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { jsx } from 'gesso-framework/jsx-runtime';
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

  it('receives a binding that failed and a modifier that threw, as `build`', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const sent: ErrorReport[] = [];
    const report = createErrorReporter(next => sent.push(next), '2.4.1');
    const till = concat(
      of('$64.00'),
      throwError(() => new Error('The till is offline.'))
    );
    const broken = defineModifier({
      name: 'glow',
      attach() {
        throw new Error('No glow.');
      }
    });
    const Total = () =>
      jsx('column', {
        modifiers: [broken({})],
        children: jsx('text', { text: till })
      });
    const ui = renderTest(createComponent(Total, {}), {
      width: 200,
      height: 80,
      onCreate: runtime => runtime.onBuildError((message, stack) => report(message, stack, 'build'))
    });
    await ui.settle();

    expect(ui.getByText('$64.00')).toBeDefined();
    expect(sent.map(({ message, source }) => [message, source])).toEqual(
      expect.arrayContaining([
        ['The till is offline. (binding: text on text root:0:0:0)', 'build'],
        [expect.stringContaining('No glow. (modifier: glow, in attach on'), 'build']
      ])
    );
    vi.restoreAllMocks();
  });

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
