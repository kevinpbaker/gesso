import { describe, expect, it, vi } from 'vitest';

import { type UiNode, type UiVideoSurface } from 'gesso-core';
import { isVideoSurface } from 'gesso-core/internal';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { CLIP, FRAME_MS, MugWithCart, WheelClipResolver } from './MediaVideoExample';

/**
 * The Video on a canvas page claims: two elements on one source draw
 * one playback and one surface; the picture moves at the clip's own
 * frame rate, a frame per interval; and an element that leaves releases
 * its hold while the other plays on. Node has no `VideoDecoder` and no
 * `OffscreenCanvas`, so this measures everything above the decoder.
 */

function mount(resolver: WheelClipResolver): Rendered {
  return renderTest(createComponent(MugWithCart, {}), {
    width: 360,
    height: 300,
    media: { videoResolver: resolver }
  });
}

/** Every surface on screen, in tree order. */
function surfaces(ui: Rendered): UiVideoSurface[] {
  return ui
    .allNodes()
    .map((node: UiNode) => node.properties.get('video'))
    .filter(isVideoSurface);
}

describe('the docs video-on-a-canvas example', () => {
  it('gives both elements one playback and one surface', async () => {
    const resolver = new WheelClipResolver();
    const ui = mount(resolver);
    await ui.settle();

    expect(resolver.resolves).toBe(2);
    const [product, cart] = surfaces(ui);
    expect(product).toBeDefined();
    expect(cart).toBe(product);
  });

  it('presents one new picture per frame interval of the clip', async () => {
    vi.useFakeTimers();
    try {
      const resolver = new WheelClipResolver();
      const ui = mount(resolver);
      await vi.advanceTimersByTimeAsync(0);
      const surface = surfaces(ui)[0]!;
      const first = surface.version;

      for (let step = 1; step <= 4; step++) {
        await vi.advanceTimersByTimeAsync(FRAME_MS);
        ui.frame(step * FRAME_MS);
      }

      // One new picture for each interval after the first: the tween
      // starts on the frame that is already showing.
      expect(surface.version - first).toBe(3);
      expect(resolver.playbackFor(CLIP)!.positionMs).toBeCloseTo(3 * FRAME_MS, 5);
    } finally {
      vi.useRealTimers();
    }
  });

  it('releases the cart line’s hold when it is removed, and the product clip plays on', async () => {
    vi.useFakeTimers();
    try {
      const resolver = new WheelClipResolver();
      const ui = mount(resolver);
      await vi.advanceTimersByTimeAsync(0);
      expect(resolver.releases).toBe(0);

      ui.fireEvent.click(ui.getByRole('button', { name: 'Remove' }));
      ui.frame(FRAME_MS);

      expect(resolver.releases).toBe(1);
      expect(surfaces(ui)).toHaveLength(1);
      const surface = surfaces(ui)[0]!;
      const before = surface.version;
      for (let step = 2; step <= 5; step++) {
        await vi.advanceTimersByTimeAsync(FRAME_MS);
        ui.frame(step * FRAME_MS);
      }
      expect(surface.version).toBeGreaterThan(before);
    } finally {
      vi.useRealTimers();
    }
  });
});
