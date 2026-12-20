import { describe, expect, it } from 'vitest';

import { fade, motion, slideUp } from 'gesso-core';
import { computed } from '../computed';
import { internalState } from '../InternalState';
import type { SurfaceRuntimeUpdate } from '../surfaces/SurfaceProtocol';
import { mountRuntime } from './RuntimeTestUtils';

/**
 * A node that fades in from nothing is lifted to the page on the frame it
 * is mounted, at opacity 0, not on the next: a worker busy before the next
 * frame held it unseen until it was free, as the motion-lift check saw on
 * CI's slower runner.
 */
describe('GessoRuntime lifts on a fade’s first frame', () => {
  function mount() {
    const shown = internalState(0);
    const root = (
      <box width={800} height={600}>
        <box position="absolute" left={40} top={40} width={120} height={70}>
          {computed(() => [
            <box
              key={`tag${shown.value}`}
              width={120}
              height={70}
              backgroundColor="#7a3fb3"
              modifiers={[motion({ initial: [fade, slideUp(30)], duration: 1200 })]}
            />
          ])}
        </box>
      </box>
    );
    const updates: SurfaceRuntimeUpdate[] = [];
    const mounted = mountRuntime(root, { onCreate: runtime => runtime.onSurfaces(update => updates.push(update)) });
    const lifted = () => updates.flatMap(update => update.lifts ?? []);
    return { ...mounted, shown, updates, lifted };
  }

  it('lifts it on the frame it comes in, though nothing of it shows yet', () => {
    const { runtime, frame, shown, updates, lifted } = mount();
    for (let i = 0; i < 100; i++) {
      frame();
    }
    updates.length = 0;
    shown.value = 1;
    frame();
    expect(lifted().map(lift => lift.box.width)).toEqual([120]);
    runtime.dispose();
  });
});
