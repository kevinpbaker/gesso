import { describe, expect, it, vi } from 'vitest';

import { createComponent, type NativeRequest, type NativeResult, type ShellRequest } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { PackOrder, SLIP_ORDER } from './PackingSlipExample';
import { findProduct } from './sample';

type NativeAsk = Extract<ShellRequest, { type: 'native' }>;

/** Presses a button and hands back what the window was asked for, once the pages are made. */
async function press(name: string) {
  const requests: ShellRequest[] = [];
  const ui = renderTest(createComponent(PackOrder, {}), {
    width: 420,
    height: 340,
    onCreate: runtime => runtime.onShellRequest(request => requests.push(request))
  });
  ui.fireEvent.click(ui.getByRole('button', { name }));
  const ask = await vi.waitFor(() => {
    const found = requests.find((request): request is NativeAsk => request.type === 'native');
    expect(found).toBeDefined();
    return found!;
  }, 10_000);
  return { ui, ask };
}

/** The page claims one component is the slip on the screen, in the PDF file and on the printer's paper. */
describe('the docs packing slip example', () => {
  it('saves the slip as a PDF file of one page', async () => {
    const { ask } = await press('Save as PDF');
    const request = ask.request as Extract<NativeRequest, { op: 'save' }>;
    expect(request).toMatchObject({ op: 'save', name: 'packing-slip.pdf' });
    const file = new TextDecoder('latin1').decode(request.bytes);
    expect(file.startsWith('%PDF-')).toBe(true);
    expect(file).toContain('/Count 1');
  }, 15_000);

  it('prints the slip on A5 with the page counted at its foot', async () => {
    const { ask } = await press('Print');
    const request = ask.request as Extract<NativeRequest, { op: 'print' }>;
    expect(request.op).toBe('print');
    expect([Math.round(request.width), Math.round(request.height)]).toEqual([559, 794]);
    expect(request.pages).toHaveLength(1);
    const [page] = request.pages;
    for (const line of SLIP_ORDER.lines) {
      expect(page).toContain(`>${findProduct(line.productId)!.name}</text>`);
    }
    expect(page).toContain('>Juniper Ceramics, page 1 of 1</text>');
    expect(page).not.toContain('Save as PDF');
  }, 15_000);

  it('points to the PDF where the window cannot print', async () => {
    const { ui, ask } = await press('Print');
    ui.runtime.settleNative(ask.id, { outcome: 'unsupported', files: [] } as unknown as NativeResult);
    await ui.findByText('Cannot print from here. Save the PDF instead.');
  }, 15_000);
});
