import { describe, expect, it, vi } from 'vitest';

import { createComponent } from 'gesso-framework';
import { type UiNode, type UiVideoSurface } from 'gesso-core';
import { isVideoSurface } from 'gesso-core/internal';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ClipResolver, ProductClips } from './VideoExample';

const CLASS = 'Glazing class: dipping a bowl';
const MUG = 'Speckled mug, turning on the wheel';
const PLANTER = 'Moss planter, turning on the wheel';

// The decoder goes in through the `media` option, exactly as the
// page's worker entry declares it with `useMedia`: a `Video` asks for
// its playback the moment it is built.
const mount = () =>
  renderTest(createComponent(ProductClips, {}), {
    width: 340,
    height: 380,
    media: { videoResolver: new ClipResolver() }
  });

/** The surface a node is carrying, or a failure that says so. */
function surfaceOf(node: UiNode): UiVideoSurface {
  const value = node.properties.get('video');
  if (!isVideoSurface(value)) {
    throw new Error('The node is not carrying a video surface.');
  }
  return value;
}

/**
 * The Video page claims: a `Video` is an image named by `alt`, and
 * one with `controls` is a group holding a toolbar; a clip loops and
 * plays by default at its own frame rate; `autoplay={false}` shows one
 * frame and stops; and a clip that fails keeps the placeholder tint
 * and reports through `onState`, so the app can say so.
 */
describe('the docs video example', () => {
  it('names a bare clip as an image and a clip with controls as a group', async () => {
    const ui = mount();
    await ui.settle();

    expect(ui.getByRole('image', { name: MUG })).toHaveSemantics({ role: 'image', name: MUG });
    expect(ui.getByRole('group', { name: CLASS })).toBeDefined();
    expect(ui.getByRole('toolbar', { name: 'Video controls' })).toBeDefined();
    expect(ui.getByRole('button', { name: 'Play' })).toBeDefined();
    expect(ui.getByRole('slider', { name: 'Seek' })).toBeDefined();
  });

  it('keeps the placeholder tint on a clip that fails, and the app says so', async () => {
    const ui = mount();
    const planter = ui.getByRole('image', { name: PLANTER });
    const mug = ui.getByRole('image', { name: MUG });

    expect(mug.properties.get('backgroundColor')).toBe('controlBackground');
    expect(ui.queryByText('Clip unavailable')).toBeNull();

    await ui.settle();

    expect(mug.properties.get('backgroundColor')).toBeUndefined();
    expect(planter.properties.get('video')).toBeUndefined();
    expect(planter.properties.get('backgroundColor')).toBe('controlBackground');
    expect(ui.getByText('Clip unavailable')).toBeDefined();
  });

  it('moves the looping clip on at its own rate, and holds the paused one', async () => {
    // The clip's frames are due 100 ms apart, and the runtime waits
    // that out with a timer, so the timers are fake from the start.
    vi.useFakeTimers();
    try {
      const ui = mount();
      await vi.advanceTimersByTimeAsync(0);

      const playing = surfaceOf(ui.getByRole('image', { name: MUG }));
      const paused = surfaceOf(ui.getByRole('group', { name: CLASS }));
      // Both present a first frame as they resolve, playing or not.
      expect(playing.version).toBe(1);
      expect(paused.version).toBe(1);
      // The identity is the point: a texture cache keys on this object.
      expect(surfaceOf(ui.getByRole('image', { name: MUG }))).toBe(playing);

      for (let time = 100; time <= 500; time += 100) {
        await vi.advanceTimersByTimeAsync(100);
        ui.frame(time);
      }

      // One new picture per clip frame. Five rather than six: the tween
      // begins on the frame already showing.
      expect(playing.version).toBe(5);
      expect(paused.version).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
