import { fade, motion, percent, slideUp, transform, type UiChild } from 'gesso-core';
import {
  computed,
  InspectionService,
  internalState,
  Presence,
  renderRoot,
  type ComponentContext
} from 'gesso-framework';

import { PUSH_MS, STALL_AFTER_MS, STALL_MS } from './timing';

/**
 * The render worker behind `scripts/check-motion-lifts.ts`: Mockz's Play
 * stage, cut down to what its transitions touch. A stage the page
 * scrolls (\`pageScroll\`) holds a device drawn at a fractional scale,
 * rounded and clipped, whose screens a \`Presence\` pushes one over the
 * other, a card in each fading in as it comes (one motion inside
 * another). Pressing "Push" in the corner shows the other screen, then
 * holds this worker busy (\`STALL_MS\`) from a moment after: what moves
 * while it is busy, the page moves.
 *
 * The scale is the one Play's Fit drew a 1920 by 1080 frame at in a
 * 1512 by 982 window, so the device's edges fall between device
 * pixels, where a renderer that draws them two ways shows it.
 */
const SCALE = 0.61;
/**
 * The stage the page scrolls, as Play's is, or one this worker draws
 * (\`?stage=worker\`), which is drawn through a scroll layer once it has
 * scrolled for a few frames: the layer that held Play's screens.
 */
const PAGE_SCROLL = !self.name.includes(':worker');
/**
 * The device marked \`rasterize\` (\`?stage=page-kept\`, \`worker-kept\`): kept
 * pixels with the screens in them, which give way to the screens' lifts.
 */
const KEPT = self.name.endsWith('-kept');
const WIDTH = 1000;
const HEIGHT = 640;

function stall(): void {
  const end = performance.now() + STALL_MS;
  while (performance.now() < end) {
    // Busy, as a worker running a long job is.
  }
}

/** The turned tag, in CSS pixels; \`check-motion-lifts\` reads the screen around it. */
const TAG = { left: 24, top: 150, width: 120, height: 70, rotation: 0.3 } as const;

function screen(index: number): UiChild {
  const ground = index === 0 ? '#2f6fb3' : '#b3562f';
  return (
    <column
      key={`screen${index}`}
      width={percent(100)}
      height={percent(100)}
      padding={40}
      gap={24}
      backgroundColor={ground}>
      <text text={index === 0 ? 'First screen' : 'Second screen'} textStyle="title" color="#ffffff" />
      <row gap={24}>
        <box width={260} height={160} borderRadius={16} backgroundColor="#ffffff" />
        <box width={260} height={160} borderRadius={16} backgroundColor="#1d1d1d" />
        {/* Moving inside the screen as it is pushed: the page moves it with the screen, then plays its own. */}
        <box
          width={260}
          height={160}
          borderRadius={80}
          backgroundColor="#f4d35e"
          modifiers={[motion({ initial: [fade, slideUp(40)], duration: PUSH_MS, easing: 'linear' })]}
        />
      </row>
      <box width={percent(100)} height={120} borderRadius={12} backgroundColor="#00000055" />
    </column>
  );
}

function Probe(_inputs: unknown, ctx: ComponentContext): UiChild {
  // For the check, which reads it in this worker: what was drawn here that the page should have played.
  const inspection = ctx.inject(InspectionService);
  const shown = internalState(0);
  const scrolled = internalState(0);
  (globalThis as { liftProbe?: unknown }).liftProbe = {
    takeLiftRefusals: () => inspection.takeLiftRefusals(),
    scrollTo: (y: number) => {
      scrolled.value = y;
    }
  };
  return (
    <box width={percent(100)} height={percent(100)} backgroundColor="#f5f1ea">
      <scrollview
        pageScroll={PAGE_SCROLL}
        scrollY={scrolled}
        position="absolute"
        left={0}
        top={0}
        width={percent(100)}
        height={percent(100)}>
        <column minWidth={percent(100)} x="center" paddingTop={96.3} paddingBottom={800}>
          <box
            width={WIDTH * SCALE}
            height={HEIGHT * SCALE}
            flexShrink={0}
            borderRadius={12}
            backgroundColor="#ffffff"
            rasterize={KEPT}>
            <box
              width={WIDTH}
              height={HEIGHT}
              flexShrink={0}
              transform={transform({ scaleX: SCALE, scaleY: SCALE })}
              overflow="hidden"
              borderRadius={12}
              backgroundColor="#ffffff">
              <Presence
                initial={false}
                enter={{ x: WIDTH }}
                exit={{ x: -WIDTH }}
                leaving="under"
                timing={{ duration: PUSH_MS, easing: 'linear' }}>
                {computed(() => [screen(shown.value)])}
              </Presence>
            </box>
          </box>
        </column>
      </scrollview>
      <box
        position="absolute"
        left={16}
        top={16}
        width={120}
        height={44}
        borderRadius={8}
        backgroundColor="#1d1d1d"
        x="center"
        y="center"
        role="button"
        label="Push"
        onClick={() => {
          shown.value = 1 - shown.value;
          // One scroll of the stage from this thread a push, as Play's stage had: counted across pushes, three of
          // them built a layer that drew the screens here rather than lift them to the page.
          scrolled.value = 1 - scrolled.value;
          setTimeout(stall, STALL_AFTER_MS);
        }}>
        <text text="Push" color="#ffffff" />
      </box>
      {/* Turned on the page, beside the device, and in again at each push: a lift under a turned ancestor. */}
      <box
        position="absolute"
        left={TAG.left}
        top={TAG.top}
        width={TAG.width}
        height={TAG.height}
        transform={transform({ x: TAG.width / 2, y: TAG.height / 2, rotation: TAG.rotation })}>
        {computed(() => [
          <box
            key={`tag${shown.value}`}
            width={TAG.width}
            height={TAG.height}
            borderRadius={14}
            backgroundColor="#7a3fb3"
            modifiers={[motion({ initial: [fade, slideUp(30)], duration: PUSH_MS, easing: 'linear' })]}
          />
        ])}
      </box>
    </box>
  );
}

renderRoot(Probe);
