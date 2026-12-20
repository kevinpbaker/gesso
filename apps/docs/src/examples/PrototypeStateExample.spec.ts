import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { PrototypeBoard } from './PrototypeStateExample';

function mount(): Rendered {
  return renderTest(createComponent(PrototypeBoard, {}), { width: 340, height: 460 });
}

/**
 * The prototype-state page claims three things of this board: a value
 * typed on one screen is the next screen's, `reset()` puts it back, and
 * a screen drawn alone under `StartingInputs` starts at that moment with
 * its shared values at their start.
 */
describe('the docs prototype board', () => {
  it('hands the email typed on Forgot password to Check email', () => {
    const ui = mount();

    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Email' }));
    ui.fireEvent.type('amara@example.com');
    ui.fireEvent.click(ui.getByRole('button', { name: 'Send link' }));
    ui.frame();

    expect(ui.queryByText('Forgot your password?')).toBeNull();
    expect(ui.getByText('We sent a reset link to amara@example.com.')).toBeDefined();
  });

  it('puts every shared value back at its start on Restart', () => {
    const ui = mount();

    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Email' }));
    ui.fireEvent.type('amara@example.com');
    ui.fireEvent.click(ui.getByRole('button', { name: 'Send link' }));
    ui.frame();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Restart' }));
    ui.frame();

    expect(ui.getByText('Forgot your password?')).toBeDefined();
    expect(ui.queryByText('We sent a reset link to amara@example.com.')).toBeNull();
  });

  it('draws Check email alone at the moment after Resend link', () => {
    const ui = mount();

    expect(ui.getByText('We sent a reset link to your email.')).toBeDefined();
    expect(ui.getByText('Sent again. It can take a minute to arrive.')).toBeDefined();
  });
});
