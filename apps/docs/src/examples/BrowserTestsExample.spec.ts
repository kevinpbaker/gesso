import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { Waitlist } from './BrowserTestsExample';

/**
 * The half of the browser tests page that needs no browser. The other
 * half is `BrowserTestsExample.pw.ts`, which `pnpm check:playwright` runs.
 */
describe('the docs browser tests example', () => {
  it('waits for a name, then says where the person is in the queue', () => {
    const ui = renderTest(createComponent(Waitlist, {}), { width: 420, height: 260 });
    const join = ui.getByRole('button', { name: 'Join the waitlist' });
    expect(join).toHaveSemantics({ disabled: true });

    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Your name' }));
    ui.fireEvent.type('Mai Tran');
    ui.frame();
    ui.fireEvent.click(join);
    ui.frame();

    expect(ui.getByText('Mai Tran is number 4 on the waitlist.')).toBeDefined();
  });
});
