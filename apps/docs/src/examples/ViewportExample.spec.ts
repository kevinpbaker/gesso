import { afterEach, describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { FloorPlan } from './ViewportExample';

let ui: Rendered;
afterEach(() => ui?.unmount());

const board = () => ui.getByRole('group', { name: 'Studio floor plan' });
const zoom = () => ui.getSemantics(board()).description;

async function mount() {
  ui = renderTest(createComponent(FloorPlan, {}), { width: 720, height: 460 });
  await ui.settle();
}

async function press(key: string) {
  ui.fireEvent.press(key);
  await ui.settle();
}

/**
 * The Viewport page claims the plan starts fitted, the keys and the
 * controls zoom and fit, and a wheel is a button a press reaches
 * through the camera.
 */
describe('the docs viewport example', () => {
  it('starts with the whole board in view', async () => {
    await mount();
    expect(zoom()).toMatch(/^Zoom \d+%$/);
    expect(Number(/\d+/.exec(zoom() ?? '')![0])).toBeLessThan(100);
  });

  it('zooms to 100% with 0 and back to the fit with 1', async () => {
    await mount();
    const fitted = zoom();
    ui.fireEvent.focus(board());
    await press('0');
    expect(zoom()).toBe('Zoom 100%');
    await press('1');
    expect(zoom()).toBe(fitted);
  });

  it('zooms in from the controls', async () => {
    await mount();
    const fitted = zoom();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Zoom in' }));
    await ui.settle();
    expect(zoom()).not.toBe(fitted);
  });

  it('passes a press on a wheel to the wheel', async () => {
    await mount();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Wheel 8' }));
    await ui.settle();
    const marker = ui.getAllByText('Next student');
    expect(marker).toHaveLength(1);
    expect(ui.getLayout(marker[0]).x).toBe(ui.getLayout(ui.getByRole('button', { name: 'Wheel 8' })).x);
  });
});
