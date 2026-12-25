import {
  fade,
  motion,
  percent,
  rotateFrom,
  slideFrom,
  slideUp,
  transform,
  type MotionState,
  type UiChild
} from 'gesso-core';
import {
  computed,
  InspectionService,
  internalState,
  Presence,
  renderRoot,
  type ComponentContext
} from 'gesso-framework';

import { PUSH_MS, STALL_AFTER_MS, STALL_CHANNEL, STALL_MS, type Stall } from './timing';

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

/** What this worker has sent the page since the last press of "Push" (`performance.now()`). */
const sent = {
  /** Whether a lift's landing picture has gone. */
  landing: false,
  /** When a lift's picture or landing picture last went, and the frames since. */
  pictureAt: 0,
  framesSincePicture: 0,
  /** When the last frame went, or the press, and the longest wait for one. */
  frameAt: 0,
  slowestFrame: 0
};
{
  const post = self.postMessage.bind(self) as (message: unknown, transfer?: Transferable[]) => void;
  const liftsIn = (value: unknown, depth: number): readonly { bitmap?: unknown; landing?: unknown }[] => {
    if (value === null || typeof value !== 'object' || depth > 4) {
      return [];
    }
    const lifts = (value as { lifts?: unknown }).lifts;
    return Array.isArray(lifts) ? lifts : Object.values(value).flatMap(inner => liftsIn(inner, depth + 1));
  };
  (self as { postMessage: unknown }).postMessage = (message: unknown, transfer?: Transferable[]) => {
    const lifts = liftsIn(message, 0);
    if (lifts.some(lift => lift.landing !== undefined || lift.bitmap !== undefined)) {
      sent.landing ||= lifts.some(lift => lift.landing !== undefined);
      sent.pictureAt = performance.now();
      sent.framesSincePicture = 0;
    }
    // One a frame, after what the frame sent (`onFrame` in `main.ts`).
    if ((message as { type?: unknown } | null)?.type === 'frame') {
      sent.framesSincePicture++;
      sent.slowestFrame = Math.max(sent.slowestFrame, performance.now() - sent.frameAt);
      sent.frameAt = performance.now();
    }
    post(message, transfer);
  };
}

const stalls = new BroadcastChannel(STALL_CHANNEL);

/**
 * Holds this worker busy `STALL_AFTER_MS` after a push, once every picture of the push is on its way.
 *
 * A push's lifts go to the page on its first frame and their landing pictures on the next (`landingsDue` in
 * Canvas2DRenderer), and one lifted a frame after the others, as the arriving screen can be, has its landing a frame
 * after theirs. On a machine with a GPU all are drawn well inside `STALL_AFTER_MS` of the click. On a runner with
 * none a frame can take a second and more. Held busy from a timer, or from the first landing sent, the worker still
 * owed the page some: the turned lifts landed without theirs, up to 48 levels from the frame the worker then drew,
 * and once the screen did, 722 pixels up to 52 levels. So it is held once two frames have gone with no picture in
 * them. One that never sends a landing is still held busy once the push is over (`PUSH_MS`), and the check sees the
 * lifts land wrong.
 */
function stallAfterPush(): void {
  const clicked = performance.now();
  sent.landing = false;
  sent.framesSincePicture = 0;
  sent.frameAt = clicked;
  sent.slowestFrame = 0;
  const wait = (): void => {
    const now = performance.now();
    // Its own frame, and two after it; or a second with no frame at all, which leaves none to wait for.
    const allSent = sent.landing && (sent.framesSincePicture > 2 || now - sent.pictureAt > 1000);
    if (allSent || now - clicked > PUSH_MS) {
      const stall: Stall = {
        at: performance.timeOrigin + now,
        slowestFrame: Math.max(sent.slowestFrame, now - sent.frameAt)
      };
      stalls.postMessage(stall);
      holdBusy();
    } else {
      setTimeout(wait, 10);
    }
  };
  setTimeout(wait, STALL_AFTER_MS);
}

function holdBusy(): void {
  const end = performance.now() + STALL_MS;
  while (performance.now() < end) {
    // Busy, as a worker running a long job is.
  }
}

/** The turned tag, in CSS pixels; \`check-motion-lifts\` reads the screen around it. */
const TAG = { left: 24, top: 150, width: 120, height: 70, rotation: 0.3 } as const;
/** Beside the device, on the right, each in again at each push: a lift under a mirror, in CSS pixels. */
const MIRROR = { left: 1000, top: 110, width: 220, height: 90 } as const;
/** A lift under a clip a turn puts askew: a rounded box turned, cutting what slides in from its right. */
const TURNED_CLIP = { left: 1010, top: 270, width: 200, height: 110, rotation: 0.25 } as const;
/** A lift inside one that fades and turns as it comes in. */
const NESTED = { left: 1010, top: 470, width: 200, height: 130 } as const;
/** Under the device, in the stage's content: a lift in a \`surfaceLive\` subtree, on the stage the page scrolls. */
const LIVE = { width: 300, height: 110, gap: 40 } as const;

/** One push's motion, as the device's card has it. */
const comeIn = (...from: MotionState[]) => motion({ initial: from, duration: PUSH_MS, easing: 'linear' });

/**
 * The four kinds of motion the worker once kept to itself, each played by
 * the page now (\`check-motion-lifts\` reads each).
 */
function more(shown: number): UiChild[] {
  return [
    // Mirrored by its holder: its picture is drawn unmirrored and the page mirrors it.
    <box
      key="mirror"
      position="absolute"
      left={MIRROR.left}
      top={MIRROR.top}
      width={MIRROR.width}
      height={MIRROR.height}
      transform={transform({ x: MIRROR.width / 2, y: MIRROR.height / 2, scaleX: -1 })}>
      <row
        key={`mirror${shown}`}
        width={percent(100)}
        height={percent(100)}
        padding={12}
        gap={12}
        borderRadius={14}
        backgroundColor="#2f8f5b"
        modifiers={[comeIn(fade, slideUp(30))]}>
        <box width={60} height={66} borderRadius={8} backgroundColor="#f4d35e" />
        <text text="Mirrored" color="#ffffff" />
      </row>
    </box>,
    // Cut by a rounded clip that is turned: the page cuts it along the clip's own edges.
    <box
      key="turnedClip"
      position="absolute"
      left={TURNED_CLIP.left}
      top={TURNED_CLIP.top}
      width={TURNED_CLIP.width}
      height={TURNED_CLIP.height}
      overflow="hidden"
      borderRadius={18}
      backgroundColor="#e8e2d6"
      transform={transform({ x: TURNED_CLIP.width / 2, y: TURNED_CLIP.height / 2, rotation: TURNED_CLIP.rotation })}>
      <box
        key={`turnedClip${shown}`}
        width={TURNED_CLIP.width}
        height={TURNED_CLIP.height}
        borderRadius={18}
        backgroundColor="#3a8f8a"
        modifiers={[comeIn(fade, slideFrom('right', 140))]}
      />
    </box>,
    // Fading and turning as it comes in, with a card sliding in inside it, and a dot rising in inside that: the page
    // moves each with the ones it lies in, and fades the three as one.
    <box
      key={`nested${shown}`}
      position="absolute"
      left={NESTED.left}
      top={NESTED.top}
      width={NESTED.width}
      height={NESTED.height}
      padding={16}
      borderRadius={16}
      backgroundColor="#b3562f"
      modifiers={[comeIn(fade, rotateFrom(0.35))]}>
      <box
        width={120}
        height={60}
        padding={12}
        borderRadius={10}
        backgroundColor="#ffffff"
        modifiers={[comeIn(slideFrom('left', 40))]}>
        <box
          width={36}
          height={36}
          borderRadius={18}
          backgroundColor="#2a7a5a"
          modifiers={[comeIn(fade, slideUp(20))]}
        />
      </box>
    </box>
  ];
}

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
          {/* Painted in its own lists on the page's stage, which the frame passes over but for the way to its lift. */}
          <box surfaceLive width={LIVE.width} height={LIVE.height} marginTop={LIVE.gap} flexShrink={0}>
            {computed(() => [
              <row
                key={`live${shown.value}`}
                width={percent(100)}
                height={percent(100)}
                padding={14}
                gap={14}
                borderRadius={14}
                backgroundColor="#1d1d1d"
                modifiers={[comeIn(fade, slideUp(30))]}>
                <box width={80} height={82} borderRadius={10} backgroundColor="#7a3fb3" />
                <text text="Live" color="#ffffff" />
              </row>
            ])}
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
          stallAfterPush();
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
      {computed(() => more(shown.value))}
    </box>
  );
}

renderRoot(Probe);
