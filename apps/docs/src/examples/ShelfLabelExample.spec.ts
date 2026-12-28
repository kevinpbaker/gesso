import { describe, expect, it, vi } from 'vitest';

import { createComponent, type NativeRequest, type NativeResult, type ShellRequest } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { formatMoney } from './sample';
import { LABELLED, PrintLabel } from './ShelfLabelExample';

type NativeAsk = Extract<ShellRequest, { type: 'native' }>;
type Save = Extract<NativeRequest, { op: 'save' }>;

/** Presses the button and hands back what the window was asked to save, once the drawing is made. */
async function saved() {
  const requests: ShellRequest[] = [];
  const ui = renderTest(createComponent(PrintLabel, {}), {
    width: 420,
    height: 220,
    onCreate: runtime => runtime.onShellRequest(request => requests.push(request))
  });
  ui.fireEvent.click(ui.getByRole('button', { name: 'Save as SVG' }));
  const ask = await vi.waitFor(() => {
    const found = requests.find((request): request is NativeAsk => request.type === 'native');
    expect(found).toBeDefined();
    return found!;
  }, 10_000);
  return { ui, ask, request: ask.request as Save };
}

/**
 * The page claims the file is the component's own drawing, with its words
 * as words and its painter's shapes as shapes.
 */
describe('the docs shelf label example', () => {
  it('saves the label as shapes and text', async () => {
    const { request } = await saved();
    expect(request).toMatchObject({ op: 'save', name: 'fog-bowl.svg' });
    const svg = new TextDecoder().decode(request.bytes);
    expect(svg).toMatch(/^<svg [^>]*width="320"/);
    expect(svg).toContain('<title>Fog bowl shelf label</title>');
    expect(svg).toContain(`>${LABELLED.name}</text>`);
    expect(svg).toContain(`>${formatMoney(LABELLED.priceCents)}</text>`);
    // The bowl, as a curve filled with its glaze.
    expect(svg).toContain('<linearGradient');
    expect(svg).toMatch(/<path d="M[^"]*C/);
    // The label alone, not the button beside it.
    expect(svg).not.toContain('Save as SVG');
  }, 15_000);

  it('says how the save went', async () => {
    const { ui, ask } = await saved();
    ui.runtime.settleNative(ask.id, { outcome: 'ok', files: [] } as unknown as NativeResult);
    await ui.findByText('Saved');
  }, 15_000);
});
