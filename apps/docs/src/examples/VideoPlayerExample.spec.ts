import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ClassRecording, ClipResolver } from './VideoPlayerExample';

const mount = () =>
  renderTest(createComponent(ClassRecording, {}), {
    width: 340,
    height: 280,
    media: { videoResolver: new ClipResolver() }
  });

/**
 * The VideoPlayer page claims: the player is a group named by `alt`
 * with an ordinary toolbar in it, it starts paused, the seek slider
 * runs over the clip's length in seconds, and the caption due at the
 * position is drawn under the picture.
 */
describe('the docs video player example', () => {
  it('is a group holding a toolbar of ordinary controls', async () => {
    const ui = mount();
    await ui.settle();

    expect(ui.getByRole('group', { name: 'Glazing class: dipping a bowl' })).toBeDefined();
    expect(ui.getByRole('toolbar', { name: 'Video controls' })).toBeDefined();
    expect(ui.getByRole('button', { name: 'Play' })).toBeDefined();
    expect(ui.getByRole('slider', { name: 'Seek' })).toBeDefined();
  });

  it('starts paused, and plays when it is pressed', async () => {
    const ui = mount();
    await ui.settle();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Play' }));
    await ui.settle();

    expect(ui.getByRole('button', { name: 'Pause' })).toBeDefined();
  });

  it('seeks over the clip length in seconds', async () => {
    const ui = mount();
    await ui.settle();

    const semantics = ui.getSemantics(ui.getByRole('slider', { name: 'Seek' }));
    // The generated clip is 24 frames at 100 ms.
    expect(semantics.valueMax).toBeCloseTo(2.4, 1);
    expect(semantics.valueMin).toBe(0);
  });

  it('shows the caption that is due at the start of the clip', async () => {
    const ui = mount();
    await ui.settle();

    expect(ui.getByText('Hold the bowl by its foot.')).toBeDefined();
  });
});
