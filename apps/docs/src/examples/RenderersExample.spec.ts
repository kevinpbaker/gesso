import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { AppDetails } from './RenderersExample';

function mount() {
  return renderTest(createComponent(AppDetails, {}), { width: 380, height: 160 });
}

describe('the docs renderers example', () => {
  it('names the backend the last frame was drawn with', () => {
    const ui = mount();
    ui.frame();

    // A runtime given no `renderer` draws with Canvas2D, and the frame says so.
    expect(ui.frames.at(-1)?.renderer).toBe('canvas2d');
    expect(ui.getByText('Canvas2D')).toBeDefined();
  });

  it('says whether the thread offers WebGPU at all', () => {
    const ui = mount();
    const offered = typeof navigator !== 'undefined' && (navigator as { gpu?: unknown }).gpu !== undefined;

    expect(ui.getByText(offered ? 'Offered' : 'Not offered')).toBeDefined();
  });
});
