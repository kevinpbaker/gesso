import { describe, expect, it } from 'vitest';

import { createComponent, ShellService, type ShellRequest } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { DRAFT, ReplyComposer } from './WorkersExample';

/** The screen, plus every request it made of the shell. */
function screen(): { ui: Rendered; requests: ShellRequest[] } {
  const requests: ShellRequest[] = [];
  const ui = renderTest(createComponent(ReplyComposer, {}), {
    width: 520,
    height: 340,
    onCreate: runtime => runtime.onShellRequest(request => requests.push(request))
  });
  return { ui, requests };
}

/**
 * The Workers page claims a division of labour: the component runs with
 * no document at all, typed text reaches it through the editing path a
 * shell forwards, and the clipboard is a request the shell answers.
 */
describe('the docs workers example', () => {
  it('runs where there is no document, as the render worker does', () => {
    expect(typeof document).toBe('undefined');
    const { ui } = screen();
    expect(ui.getByRole('textbox')).toBeDefined();
  });

  it('takes typed text through the editing path a shell forwards', () => {
    const { ui } = screen();
    const field = ui.getByRole('textbox');

    ui.fireEvent.focus(field);
    ui.fireEvent.press('End');
    ui.fireEvent.type(' Your bowl is on its way.');
    ui.frame();

    expect(ui.getSemantics(field).valueText).toBe(`${DRAFT} Your bowl is on its way.`);
  });

  it('asks the shell for the clipboard instead of writing it', async () => {
    const { ui, requests } = screen();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Copy reply' }));
    ui.frame();

    expect(requests).toEqual([{ type: 'clipboard', id: 1, text: DRAFT }]);

    // The shell answers that it wrote the text.
    ui.runtime.services.get(ShellService).settleClipboard(1, true);
    await ui.settle();
    expect(ui.getByRole('button', { name: 'Copied' })).toBeDefined();
  });
});
