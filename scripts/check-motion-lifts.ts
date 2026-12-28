/**
 * Motion lifts, watched in Chrome with the render worker held busy.
 *
 * A node moving by `motion` or a `Presence` is lifted to the page
 * (`setMotionLift`): the worker draws it once and the page plays its
 * motion on its own frame, so a busy worker does not stall it. Every bug
 * the lifts have had was at a seam the specs cannot see, between the
 * worker's canvas and the page's: a screen left to the worker by a
 * scroll layer built mid-push (every third push in Mockz's Play), a
 * lift held over the screen it landed as, a landed frame a pixel off the
 * lift that played it, a resting edge cut by a processor canvas where
 * the frame blends it. This plays the transition those came from and
 * reads the screen.
 *
 * `scripts/lift-probe/` is Mockz's Play stage cut down: a stage holding
 * a device at a fractional scale, rounded and clipped, whose screens a
 * `Presence` pushes, a card in each fading in as it comes: a lift inside
 * a lift. Beside the device, each push brings in a card under a mirror, a
 * card under a rounded clip that is turned, and a card inside one that
 * fades and turns as it comes in, with a dot moving in inside the card;
 * under it, in the stage's content, a card
 * in a \`surfaceLive\` subtree. It runs twice, on a stage the page scrolls, as
 * Play's is, and on one the worker draws, which it draws through a
 * scroll layer once it has scrolled a few frames. Each press of "Push"
 * shows the other screen, scrolls the stage a pixel from the worker
 * (Play's stage took one such scroll a push, and three of them built a
 * layer that hid its screens from the page), and then holds the worker
 * busy past the push's end. For each of `PUSHES` pushes on each stage,
 * in the device's box:
 *
 *   - **moves while the worker is busy**: two screenshots `WATCHED_MS` apart
 *     in the middle of the push differ, so the page is playing it;
 *   - **lands where it was played**: the last frame the page played,
 *     with the worker still busy, matches the frame the worker draws
 *     once it is free and has put the screens back;
 *   - the same two for each card beside the device and under it, and the
 *     turned tag lands where it was played;
 *   - **rests as a fresh frame does**: the frame it rests at matches
 *     the one drawn after the window is resized, which draws everything
 *     again from nothing.
 *
 * Then, on the stages the worker scrolls, it scrolls the stage a few
 * pixels a frame, through a scroll layer, and the frame it stops on
 * must match the one drawn directly once it has rested: a layer drawn
 * on the processor smoothed every rounded edge differently from the
 * GPU frame, up to 84 levels on 370 pixels.
 *
 * Headed by default: a headless frame has no GPU, so the worker's frame
 * is smoothed as the processor smooths, and a lift drawn the wrong way
 * for where it lands would match it.
 *
 *   pnpm check:motion-lifts
 *   LIFT_CHECK_HEADLESS=1 pnpm check:motion-lifts
 *   LIFT_CHECK_KEEP=/some/folder pnpm check:motion-lifts   (each frame it read, as raw RGBA)
 *   LIFT_CHECK_KEEP_FAILED=/some/folder pnpm check:motion-lifts   (only a failed push's frames, as PNG; CI uploads them)
 *   LIFT_CHECK_STAGES=page,worker-kept pnpm check:motion-lifts   (only those stages)
 *   CHROME_BIN=/path/to/chrome pnpm check:motion-lifts
 *   LIFT_CHECK_ENGINE=webkit pnpm check:motion-lifts   (Playwright's WebKit, headless, at 2 device pixels a pixel)
 *   LIFT_CHECK_PORT=5212 LIFT_CHECK_DEVTOOLS_PORT=9372 pnpm check:motion-lifts   (beside another run)
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { findChrome, openPage, waitFor } from './lib/devtools.ts';
import { decodePng, encodePng, type Pixels } from './lib/png.ts';
import { PUSH_MS, STALL_CHANNEL, STALL_MS, type Stall } from './lift-probe/timing.ts';

const ROOT = 'scripts/lift-probe';
const PORT = Number(process.env.LIFT_CHECK_PORT ?? '5211');
const DEVTOOLS_PORT = Number(process.env.LIFT_CHECK_DEVTOOLS_PORT ?? '9371');
/** \`chrome\` (the default) or \`webkit\`. */
const ENGINE = process.env.LIFT_CHECK_ENGINE ?? 'chrome';
if (ENGINE !== 'chrome' && ENGINE !== 'webkit') {
  throw new Error(`LIFT_CHECK_ENGINE is chrome or webkit, not ${ENGINE}.`);
}
/**
 * The stage the page scrolls, as Play's is, and one the worker draws, which
 * it draws through a scroll layer once it has scrolled a few frames. Each
 * again with the device marked \`rasterize\`, whose kept pixels give way.
 */
const STAGES = ['page', 'worker', 'page-kept', 'worker-kept'] as const;
type Stage = (typeof STAGES)[number];
/** Enough pushes for a fault that comes every few to show: Play's came every third. */
const PUSHES = 6;
/** How far apart the two shots of a push moving are, in ms: long enough for the slowest slide to show. */
const WATCHED_MS = 0.15 * PUSH_MS;
/**
 * How much of a push must be left when the worker is held busy, in ms: the
 * two shots come 150 ms after that and `WATCHED_MS` later. With less, the
 * runner's frames took most of the push, and it is pressed again.
 */
const LEFT_TO_SEE_MS = WATCHED_MS + 450;
/** A frame slower than this, in ms, is the runner's doing and not the lifts': only then is a push pressed again. */
const SLOW_FRAME_MS = 500;
/** How often a stage's pushes are pressed again, together, before what one showed is taken as it is. */
const MAX_REPEATS = 6;
/** Where "Push" is, in CSS pixels. */
const PUSH_BUTTON = { x: 76, y: 38 } as const;
/** Around the turned tag beside the device (\`TAG\` in the probe's worker), in CSS pixels: a lift under a turn. */
const TAG_BOX: Box = { left: 0, top: 110, right: 190, bottom: 270 };
/**
 * Around each of the probe's other lifts beside the device, in CSS pixels, all its motion takes it:
 * \`MIRROR\`, \`TURNED_CLIP\` and \`NESTED\` in its worker.
 */
const ASIDE: readonly { readonly name: string; readonly box: Box }[] = [
  { name: 'the mirrored card', box: { left: 990, top: 100, right: 1230, bottom: 240 } },
  { name: 'the card under a turned clip', box: { left: 990, top: 237, right: 1232, bottom: 413 } },
  { name: 'the card in a fading, turning one', box: { left: 985, top: 430, right: 1240, bottom: 640 } }
];
/** Of the live card under the device (\`LIVE\` in the probe's worker): its width, how far below the device it is, and its height. */
const LIVE = { width: 300, gap: 40, height: 110, rise: 30 } as const;
/** The first screen's ground, which finds the device on the screen. */
const FIRST_GROUND = [0x2f, 0x6f, 0xb3] as const;
const GROUND_SLACK = 32;

/** At least this share of the device's pixels differ between two frames of a push that moves. */
const MIN_MOVED = 0.05;
/**
 * Up to this many levels apart is the same pixel, drawn twice.
 *
 * The page cuts a lift's rounded corners as the worker's tiles and kept
 * pixels do (\`drawRounded\` in LiftCanvas): through a rounded fill's
 * coverage, where the box falls. The worker's frame on the GPU clips
 * with its own arcs, which no 2D canvas on the page draws, so on the
 * worker's stage the corners' edge rows still come out up to 51 levels
 * apart, 14 pixels a push; on the page's stage 6 pixels of a glyph do. A
 * straight edge or a glyph drawn once on the GPU and once on the
 * processor came out up to 19 levels apart along its whole length, and
 * a lift drawn through a scale that came to one to one only within a
 * rounding was filtered over three pixels; both were fixed, and this
 * check is how they were found. A frame a pixel off, or a screen drawn
 * from the wrong moment, is thousands of pixels: the first run, before
 * the fix it found, put 75,000 pixels of the device 226 levels from the
 * frame the page had played.
 */
const NOISE = 16;
/**
 * At most this many pixels more than \`NOISE\` apart where the page hands a push back to the worker. Was 80, when
 * the corners were cut on whole pixels and a surface's kept pixels hard: 35 to 48 a push on every stage in CI.
 */
const MAX_HANDOVER_DIFFERING = Number(process.env.LIFT_CHECK_MAX_DIFFERING ?? '40');
/** At most this many levels apart between a resting frame and a fresh one: both are the worker's. */
const MAX_REST_DIFFERENCE = 4;
/** At most this many pixels more than \`NOISE\` apart between a frame copied from a scroll layer and one drawn directly. */
const MAX_LAYER_DIFFERING = 8;
/** Where a scroll through a layer stops, in CSS pixels down the stage. */
const LAYER_STOPS = [7, 33, 64, 99] as const;

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

interface Apart {
  /** The largest difference in any channel of any pixel, 0 to 255. */
  readonly max: number;
  /** Pixels with a channel more than `NOISE` levels apart. */
  readonly differing: number;
  readonly share: number;
}

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/** The device's box: the first screen's ground, and the rounded edge around it. */
function deviceBox(pixels: Pixels): Box | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (let y = 0; y < pixels.height; y++) {
    for (let x = 0; x < pixels.width; x++) {
      const at = 4 * (y * pixels.width + x);
      // Near it, not on it: a headed window's screenshot is in the display's colours.
      if (
        Math.abs(pixels.data[at]! - FIRST_GROUND[0]) <= GROUND_SLACK &&
        Math.abs(pixels.data[at + 1]! - FIRST_GROUND[1]) <= GROUND_SLACK &&
        Math.abs(pixels.data[at + 2]! - FIRST_GROUND[2]) <= GROUND_SLACK
      ) {
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x + 1);
        bottom = Math.max(bottom, y + 1);
      }
    }
  }
  // Out to the edge pixels, which blend the ground with the stage.
  return left === Infinity ? null : { left: left - 3, top: top - 3, right: right + 3, bottom: bottom + 3 };
}

function apart(one: Pixels, other: Pixels, box: Box): Apart {
  let max = 0;
  let differing = 0;
  for (let y = box.top; y < box.bottom; y++) {
    for (let x = box.left; x < box.right; x++) {
      const at = 4 * (y * one.width + x);
      let most = 0;
      for (let channel = 0; channel < 3; channel++) {
        most = Math.max(most, Math.abs(one.data[at + channel]! - other.data[at + channel]!));
      }
      max = Math.max(max, most);
      if (most > NOISE) {
        differing++;
      }
    }
  }
  return { max, differing, share: differing / ((box.right - box.left) * (box.bottom - box.top)) };
}

/**
 * The page's frame once it has stopped moving: two shots in a row the same
 * on the device, and when the first was taken, in ms after \`started\`; \`at\` null when it still
 * moved \`until\` ms after it: a push a loaded runner starts late is not
 * taken mid-flight. (CI's 223,071 pixels on a page push were not that: the
 * arriving screen, culled past the device's edge, was lifted a frame late,
 * and the worker was busy by then.)
 */
/**
 * Run in the page before it loads: notes each lift update a worker sends,
 * without its pictures, in \`globalThis.liftLog\` (read after each push),
 * and when the worker is held busy, in \`globalThis.stallLog\`.
 */
const LIFT_LOG = `
globalThis.liftLog = [];
globalThis.stallLog = [];
new BroadcastChannel('${STALL_CHANNEL}').addEventListener('message', event => globalThis.stallLog.push(event.data));
const Original = globalThis.Worker;
globalThis.Worker = class extends Original {
  constructor(...args) {
    super(...args);
    this.addEventListener('message', event => {
      const seen = new Set();
      const walk = (value, depth) => {
        if (value === null || typeof value !== 'object' || depth > 4 || seen.has(value)) return;
        seen.add(value);
        if (Array.isArray(value.lifts) || Array.isArray(value.liftsGone)) {
          globalThis.liftLog.push({
            at: Math.round(performance.timeOrigin + performance.now()),
            lifts: (value.lifts ?? []).map(({ bitmap, landing, ...rest }) => ({
              ...rest,
              bitmap: bitmap !== undefined,
              landing: landing !== undefined
            })),
            gone: value.liftsGone
          });
          return;
        }
        for (const key of Object.keys(value)) walk(value[key], depth + 1);
      };
      walk(event.data, 0);
    });
  }
};
`;

async function settled(
  driver: Driver,
  box: Box,
  started: number,
  until: number
): Promise<{ readonly pixels: Pixels; readonly at: number | null }> {
  let previous = await driver.shot();
  let previousAt = performance.now() - started;
  for (;;) {
    await sleep(100);
    const next = await driver.shot();
    if (apart(previous, next, box).max === 0) {
      return { pixels: next, at: previousAt };
    }
    previous = next;
    previousAt = performance.now() - started;
    if (previousAt > until) {
      return { pixels: next, at: null };
    }
  }
}

function describe(seen: Apart): string {
  return `up to ${seen.max} levels, ${seen.differing} pixels more than ${NOISE} apart`;
}

/** Pushes \`PUSHES\` times on one stage of the probe, adding what goes wrong to \`failures\`. */
async function checkStage(driver: Driver, stage: Stage, keep: string | undefined, failures: string[]): Promise<void> {
  // Twice the same, so it is the device at rest and not a frame of it arriving.
  let previous: Box | null = null;
  const box = await waitFor(
    'the probe to draw its device',
    async () => {
      const found = deviceBox(await driver.shot());
      const same = found !== null && previous !== null && JSON.stringify(found) === JSON.stringify(previous);
      previous = found;
      return same ? found : undefined;
    },
    45_000
  );
  console.log(`  ${stage} stage: the device is at ${box.left}-${box.right} across, ${box.top}-${box.bottom} down`);
  const [width, height] = await driver.evaluate<[number, number]>('[innerWidth, innerHeight]');
  // The screen's pixels to a CSS pixel, as the screenshot has them.
  const ratio = (await driver.shot()).width / width;
  const inPixels = (each: Box): Box => ({
    left: Math.floor(each.left * ratio),
    top: Math.floor(each.top * ratio),
    right: Math.ceil(each.right * ratio),
    bottom: Math.ceil(each.bottom * ratio)
  });
  // The live card, centred under the device, a stage scroll's pixel either way.
  const middle = (box.left + box.right) / 2;
  const liveTop = box.bottom - 3 + LIVE.gap * ratio;
  const lifts = [
    ...ASIDE.map(each => ({ name: each.name, box: inPixels(each.box) })),
    {
      name: 'the live card',
      box: {
        left: Math.floor(middle - ((LIVE.width + 20) / 2) * ratio),
        top: Math.floor(liveTop - 10 * ratio),
        right: Math.ceil(middle + ((LIVE.width + 20) / 2) * ratio),
        bottom: Math.ceil(liveTop + (LIVE.height + LIVE.rise + 10) * ratio)
      }
    }
  ];
  // Once at rest before the first push: whatever started the page has settled.
  await sleep(1000);
  const takeRefusals = (): Promise<Record<string, number>> =>
    driver.inWorker<Record<string, number>>(`lift-probe:${stage}`, 'globalThis.liftProbe.takeLiftRefusals()');
  await takeRefusals();
  let repeats = 0;
  for (let push = 1; push <= PUSHES; push++) {
    const started = performance.now();
    const at = (ms: number): Promise<void> => sleep(Math.max(0, started + ms - performance.now()));
    const clickedAt = await driver.evaluate<number>('performance.timeOrigin + performance.now()');
    await driver.click(PUSH_BUTTON.x, PUSH_BUTTON.y);
    // When the worker is held busy, as it says itself: once the push's pictures are sent, \`STALL_AFTER_MS\` after the
    // click on a machine with a GPU, and up to seconds after it on a runner without one (\`stallAfterPush\`). Timed
    // from the click, or from the first lift sent, the shots below were taken before the page had what it plays.
    let stall: Stall | null = null;
    while (stall === null) {
      stall = await driver.evaluate<Stall | null>(
        `globalThis.stallLog.find(entry => entry.at >= ${Math.floor(clickedAt)}) ?? null`
      );
      if (stall === null && performance.now() - started > PUSH_MS + 15_000) {
        throw new Error(`The worker was not held busy after ${stage} push ${push}: the press did not reach it.`);
      }
      await sleep(20);
    }
    const busy = stall.at - clickedAt;
    if (busy > 400) {
      console.log(
        `  ${stage} push ${push}: the worker was held busy ${Math.round(busy)} ms after the click, its slowest frame ` +
          `${Math.round(stall.slowestFrame)} ms`
      );
    }
    if (busy > PUSH_MS - LEFT_TO_SEE_MS && stall.slowestFrame > SLOW_FRAME_MS && repeats < MAX_REPEATS) {
      // Too little of it left to see. Pressed again once the worker is free and has drawn where this one landed.
      repeats++;
      console.log(`  ${stage} push ${push}: over before it could be watched, pressed again`);
      await at(busy + STALL_MS + 900);
      await settled(driver, box, started, busy + STALL_MS + 5000);
      await driver.evaluate('void globalThis.liftLog.splice(0)');
      await takeRefusals();
      push--;
      continue;
    }
    await at(busy + 150);
    const early = await driver.shot();
    // From when that one came back. A runner's first shots can take most of `WATCHED_MS` by themselves, and the
    // second, timed from the click, then came straight after the first and showed next to no motion between them.
    const watchedAt = Math.max(busy + 150, performance.now() - started) + WATCHED_MS;
    await at(watchedAt);
    const later = await driver.shot();
    // Past the push's end, the worker still busy: the page's last frame of it.
    await at(Math.max(PUSH_MS, watchedAt) + 250);
    const { pixels: played, at: playedAt } = await settled(driver, box, started, busy + STALL_MS - 100);
    if (playedAt === null) {
      failures.push(
        `${stage} stage, push ${push}: the page was still moving ${Math.round(busy + STALL_MS - 100)} ms after the push, ` +
          `${Math.round(busy + STALL_MS - 100 - PUSH_MS)} ms past its end, with the worker busy`
      );
    } else if (playedAt > PUSH_MS + 400) {
      console.log(`  ${stage} push ${push}: the page came to rest ${Math.round(playedAt)} ms after the click, late`);
    }
    // The worker free again, the screens put back and drawn by it, and past any rest.
    await at(busy + STALL_MS + 900);
    const landed = await driver.shot();
    const refused = await takeRefusals();
    await driver.redrawWhole(width, height);
    const fresh = await driver.shot();
    if (keep !== undefined) {
      for (const [name, pixels] of Object.entries({ early, later, played, landed, fresh })) {
        writeFileSync(join(keep, `${stage}-push${push}-${name}.rgba`), pixels.data);
      }
    }
    const failedBefore = failures.length;

    const moved = apart(early, later, box);
    const handed = apart(played, landed, box);
    const rested = apart(landed, fresh, box);
    const tagHanded = apart(played, landed, inPixels(TAG_BOX));
    console.log(
      `  ${stage} push ${push}: moved ${(100 * moved.share).toFixed(1)}% while busy; ` +
        `landed ${describe(handed)} from what was played; rests ${describe(rested)} from a fresh frame; ` +
        `the turned tag landed ${describe(tagHanded)}; ` +
        `refused ${JSON.stringify(refused)}`
    );
    for (const lift of lifts) {
      const liftMoved = apart(early, later, lift.box);
      const liftHanded = apart(played, landed, lift.box);
      console.log(
        `    ${lift.name}: moved ${(100 * liftMoved.share).toFixed(1)}% while busy; landed ${describe(liftHanded)}`
      );
      if (liftMoved.share < MIN_MOVED) {
        failures.push(
          `${stage} stage, push ${push}: only ${(100 * liftMoved.share).toFixed(1)}% of ${lift.name} changed in ${WATCHED_MS} ms ` +
            `with the worker busy (at least ${100 * MIN_MOVED}%): the worker drew it rather than lift it to the page`
        );
      }
      if (liftHanded.differing > MAX_HANDOVER_DIFFERING) {
        failures.push(
          `${stage} stage, push ${push}: ${lift.name} landed ${describe(liftHanded)} from the last frame the page ` +
            `played (at most ${MAX_HANDOVER_DIFFERING} pixels)`
        );
      }
    }
    if (Object.keys(refused).length > 0) {
      failures.push(
        `${stage} stage, push ${push}: the worker drew what the page should have played, ${JSON.stringify(refused)} ` +
          '(MotionLiftRefusal says why)'
      );
    }
    if (moved.share < MIN_MOVED) {
      failures.push(
        `${stage} stage, push ${push}: only ${(100 * moved.share).toFixed(1)}% of the device changed in ${WATCHED_MS} ms with the worker busy ` +
          `(at least ${100 * MIN_MOVED}%): the worker drew the screens rather than lift them to the page`
      );
    }
    if (handed.differing > MAX_HANDOVER_DIFFERING) {
      failures.push(
        `${stage} stage, push ${push}: the landed frame is ${describe(handed)} from the last frame the page played ` +
          `(at most ${MAX_HANDOVER_DIFFERING} pixels)`
      );
    }
    if (tagHanded.differing > MAX_HANDOVER_DIFFERING) {
      failures.push(
        `${stage} stage, push ${push}: the turned tag landed ${describe(tagHanded)} from the last frame the page ` +
          `played (at most ${MAX_HANDOVER_DIFFERING} pixels)`
      );
    }
    if (rested.max > MAX_REST_DIFFERENCE) {
      failures.push(`${stage} stage, push ${push}: the resting frame is ${describe(rested)} from one drawn fresh`);
    }
    // A runner's frames, and what the worker sent of its lifts, for a failure that shows nowhere else (CI
    // uploads the folder).
    const keepFailed = process.env.LIFT_CHECK_KEEP_FAILED;
    const sent = await driver.evaluate<string>('JSON.stringify(globalThis.liftLog.splice(0))');
    if (keepFailed !== undefined && failures.length > failedBefore) {
      mkdirSync(keepFailed, { recursive: true });
      for (const [name, pixels] of Object.entries({ early, later, played, landed, fresh })) {
        writeFileSync(join(keepFailed, `${stage}-push${push}-${name}.png`), encodePng(pixels));
      }
      writeFileSync(join(keepFailed, `${stage}-push${push}-lifts.json`), sent);
    }
    if (keep !== undefined) {
      writeFileSync(join(keep, `${stage}-push${push}-lifts.json`), sent);
    }
  }
}

/**
 * Scrolls a stage the worker draws through a scroll layer, a few pixels a
 * frame, and compares the frame it stops on, copied from the layer, with
 * the one drawn directly once it rests (\`SCROLL_LAYER_REST_MS\`).
 */
async function checkScrollLayer(
  driver: Driver,
  stage: Stage,
  scrollTo: (y: number) => Promise<unknown>,
  failures: string[]
): Promise<void> {
  for (const stop of LAYER_STOPS) {
    // Frames a few apart, enough of them in a row to build a layer and copy it.
    for (let step = 4; step >= 0; step--) {
      await scrollTo(stop - step);
      await sleep(25);
    }
    await sleep(60);
    const copied = await driver.shot();
    await sleep(700);
    const direct = await driver.shot();
    // Below the button, which does not scroll.
    const seen = apart(copied, direct, { left: 0, top: 80, right: copied.width, bottom: copied.height });
    console.log(`  ${stage} scrolled to ${stop}: the copy is ${describe(seen)} from the direct frame`);
    if (seen.differing > MAX_LAYER_DIFFERING) {
      failures.push(
        `${stage} stage, scrolled to ${stop}: the frame copied from its scroll layer is ${describe(seen)} ` +
          `from the one drawn directly (at most ${MAX_LAYER_DIFFERING} pixels)`
      );
    }
  }
  await scrollTo(0);
}

/**
 * What the check asks of a browser: Chrome through its DevTools, or
 * WebKit through Playwright (\`LIFT_CHECK_ENGINE=webkit\`).
 */
interface Driver {
  open(url: string): Promise<void>;
  shot(): Promise<Pixels>;
  click(x: number, y: number): Promise<void>;
  /** Every pixel drawn again from nothing: a resize drops all that the renderer keeps. */
  redrawWhole(width: number, height: number): Promise<void>;
  evaluate<T>(expression: string): Promise<T>;
  /** Evaluates in the worker the probe names \`lift-probe:<stage>\`. */
  inWorker<T>(name: string, expression: string): Promise<T>;
  close(): Promise<void>;
}

/** Chrome, headed unless \`LIFT_CHECK_HEADLESS=1\`, driven through its DevTools. */
async function chromeDriver(profile: string): Promise<Driver> {
  const headed = process.env.LIFT_CHECK_HEADLESS !== '1';
  const { browser, devtools } = await openPage(findChrome(), {
    url: `http://localhost:${PORT}/`,
    devtoolsPort: DEVTOOLS_PORT,
    windowSize: [1280, 860],
    profileDir: profile,
    headed,
    // The page draws its surfaces with WebGL. On a runner with no GPU, Chrome makes no WebGL context unless it
    // may fall back to SwiftShader, and the page stage drew nothing: CI timed out waiting for the device.
    flags: headed ? [] : ['--enable-unsafe-swiftshader']
  });
  await devtools.send('Page.enable');
  await devtools.send('Page.addScriptToEvaluateOnNewDocument', { source: LIFT_LOG });
  const workers = new Map<string, string>();
  return {
    async open(url) {
      workers.clear();
      await devtools.send('Page.navigate', { url });
    },
    async shot() {
      return decodePng(Buffer.from(await devtools.screenshot(), 'base64'));
    },
    async click(x, y) {
      for (const type of ['mousePressed', 'mouseReleased'] as const) {
        await devtools.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      }
    },
    async redrawWhole(width, height) {
      await devtools.send('Emulation.setDeviceMetricsOverride', {
        width: width - 1,
        height,
        deviceScaleFactor: 0,
        mobile: false
      });
      await sleep(400);
      await devtools.send('Emulation.clearDeviceMetricsOverride');
      // Past the second the two sizes have a \`rasterize\` node drawn directly (\`RasterCache\`'s churn), so it is
      // kept again: kept pixels are drawn on the processor, the frame on the GPU, and smoothed a little differently.
      await sleep(1600);
    },
    evaluate: expression => devtools.evaluate(expression),
    async inWorker(name, expression) {
      let session = workers.get(name);
      if (session === undefined) {
        session = await devtools.workerSession(name);
        workers.set(name, session);
      }
      return devtools.evaluateIn(session, expression);
    },
    async close() {
      browser.kill();
    }
  };
}

/**
 * Playwright's WebKit, headless, at 2 device pixels a layout pixel as on a
 * Mac: the engine Safari draws with. Its build must be the one the
 * \`playwright-core\` here expects (\`npx playwright-core install webkit\`).
 */
async function webkitDriver(): Promise<Driver> {
  const { webkit } = await import('playwright-core');
  const browser = await webkit.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 773 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.addInitScript(LIFT_LOG);
  return {
    async open(url) {
      await page.goto(url);
    },
    async shot() {
      return decodePng(await page.screenshot({ type: 'png', animations: 'allow', caret: 'initial', scale: 'device' }));
    },
    async click(x, y) {
      await page.mouse.click(x, y);
    },
    async redrawWhole(width, height) {
      await page.setViewportSize({ width: width - 1, height });
      await sleep(400);
      await page.setViewportSize({ width, height });
      await sleep(1600);
    },
    evaluate: expression => page.evaluate(expression),
    async inWorker(name, expression) {
      const until = performance.now() + 15_000;
      for (;;) {
        for (const worker of page.workers()) {
          if ((await worker.evaluate('self.name')) === name) {
            return worker.evaluate(expression);
          }
        }
        if (performance.now() > until) {
          throw new Error(`No worker named ${name} in the page.`);
        }
        await sleep(100);
      }
    },
    async close() {
      await browser.close();
    }
  };
}

async function main(): Promise<void> {
  const profile = mkdtempSync(join(tmpdir(), 'gesso-motion-lifts-'));
  const keep = process.env.LIFT_CHECK_KEEP;
  let server: ChildProcess | undefined;
  let driver: Driver | undefined;
  const failures: string[] = [];
  try {
    // Taken, another checkout's probe would answer, and be checked in place of this one's.
    if (
      await fetch(`http://localhost:${PORT}/`).then(
        () => true,
        () => false
      )
    ) {
      throw new Error(`Something already serves port ${PORT}, another checkout's probe perhaps: set LIFT_CHECK_PORT.`);
    }
    // In a group of its own, so it is stopped with the Vite that \`npx\` starts under it, which a kill of \`npx\`
    // alone left serving the port.
    server = spawn('npx', ['vite', ROOT, '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true });
    await waitFor(
      'Vite to serve the probe',
      async () => ((await fetch(`http://localhost:${PORT}/`)).ok ? true : undefined),
      30_000
    );
    driver = ENGINE === 'webkit' ? await webkitDriver() : await chromeDriver(profile);
    const only = process.env.LIFT_CHECK_STAGES?.split(',');
    for (const stage of STAGES.filter(each => only === undefined || only.includes(each))) {
      await driver.open(`http://localhost:${PORT}/?stage=${stage}`);
      await checkStage(driver, stage, keep, failures);
      if (stage.startsWith('worker')) {
        const name = `lift-probe:${stage}`;
        const inWorker = driver.inWorker.bind(driver);
        await checkScrollLayer(driver, stage, y => inWorker(name, `globalThis.liftProbe.scrollTo(${y})`), failures);
      }
    }
    if (failures.length === 0) {
      console.log(
        `\nEvery push moved with the worker busy, landed where the page played it, and rested as a fresh frame ` +
          'draws; every scroll layer matched the direct frame.'
      );
    }
  } finally {
    await driver?.close();
    if (server?.pid !== undefined) {
      try {
        process.kill(-server.pid, 'SIGKILL');
      } catch {
        // Gone already.
      }
    }
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      // Chrome can still be letting go of its profile; the OS will.
    }
  }

  if (failures.length > 0) {
    console.error('\nMotion lift check failed:');
    for (const failure of failures) {
      console.error(`  ${failure}`);
    }
    process.exitCode = 1;
  }
}

await main();
