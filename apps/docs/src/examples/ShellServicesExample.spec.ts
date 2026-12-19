import { describe, expect, it } from 'vitest';

import { createComponent, type ShellRequest } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ORDER_LINK, ShareOrder } from './ShellServicesExample';

function mount(requests: ShellRequest[]): Rendered {
  return renderTest(createComponent(ShareOrder, {}), {
    width: 460,
    height: 300,
    onCreate: runtime => runtime.onShellRequest(request => requests.push(request))
  });
}

/**
 * The page claims a clipboard write is a request the shell performs,
 * and that its answer reaches the component, refusals included.
 */
describe('the docs shell services example', () => {
  it('sends the link to the shell as a clipboard request', () => {
    const requests: ShellRequest[] = [];
    const ui = mount(requests);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Copy link' }));
    ui.frame();

    expect(requests).toEqual([{ type: 'clipboard', id: 1, text: ORDER_LINK }]);
  });

  it('says the link was copied once the shell reports it landed', async () => {
    const requests: ShellRequest[] = [];
    const ui = mount(requests);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Copy link' }));
    ui.frame();
    expect(ui.queryByText('Link copied')).toBeNull();
    ui.runtime.settleClipboard(1, true);

    await ui.findByText('Link copied');
  });

  it('says so when the browser refuses the write', async () => {
    const requests: ShellRequest[] = [];
    const ui = mount(requests);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Copy link' }));
    ui.frame();
    ui.runtime.settleClipboard(1, false);

    await ui.findByText('Could not copy. Select the link above instead.');
  });
});
