/**
 * How long a wheel step or a drag takes to reach the screen, hop by hop,
 * in a real browser with real input.
 *
 * Gesso draws the interface in a render worker; the page forwards input
 * to it, and a board's camera surface is panned on the page itself
 * (`SurfaceHost`). Every hop between a finger and a frame costs something:
 * the engine dispatching the event to the page, the page posting it to the
 * worker, the worker waiting for the next refresh's tick, drawing, the
 * OffscreenCanvas commit reaching the page's frame, and whatever a pan
 * holds back on purpose to move evenly (`PanResampler`, the wheel
 * controller's fitted line). `InputLatency` reports only the middle of
 * that, from the worker's side. This measures all of it, from the event's
 * own time to the refresh whose pixels show it, read back off the canvas
 * (see `latency-probe/main.ts`).
 *
 * The total is measured the one way that holds whatever smoothing sits in
 * between: the input moves steadily, and each refresh's content is
 * matched to the moment the input had moved that far. A refresh that shows
 * the content 24 px along a 1.2 px/ms flick shows the input as it was
 * 20 ms before... whenever the input passed 24 px. Then, per hop:
 *
 *   - dispatch: event time to the page's first listener.
 *   - wait:     the page's listener to the start of the frame that drew it
 *               (the worker's, or the page's refresh for a surface).
 *   - draw:     the worker's frame.
 *   - commit:   a worker frame's tick to the refresh it reaches the screen
 *               with (see `workerDisplays`).
 *   - present:  that refresh to the screen: one refresh.
 *   - held:     what the total leaves over: a pan's resampling delay, a
 *               fitted line read behind the frame.
 *
 * The total runs to the screen, estimated: a refresh's frame is taken to
 * reach it one refresh after the refresh's `requestAnimationFrame` time, in
 * both engines and on every path. The compositor's own pipeline past that
 * is the same for every path and nothing in Gesso can change it.
 *
 * Two engines: Chromium (headed, so it runs at the display's rate) through
 * the DevTools protocol, and WebKitGTK, the engine Electrobun's Linux
 * build uses, through `lib/webkitgtk.py`, which gives the web view real
 * GDK events. In Chromium the worker's OffscreenCanvas goes to the
 * compositor without the page, so its `commit` here (when the page can read
 * it) is an upper bound; in WebKit the page applies each commit itself,
 * and it is the real hop.
 *
 *   node scripts/check-input-latency.ts
 *   node scripts/check-input-latency.ts --engine webkit --runs 5
 *   node scripts/check-input-latency.ts --case board-wheel --out /tmp/latency.json
 *   node scripts/check-input-latency.ts --budget   # fails past each case's budget
 *   node scripts/check-input-latency.ts --raw /tmp/runs   # each run's samples, one file a run
 *
 * On Hyprland the windows open on a headless output made for the run
 * (`lib/hyprland.ts`), out of sight; Hyprland paces it at 60 Hz. With
 * `--onscreen`, and elsewhere, they open on the focused display, at its
 * rate: leave them in front.
 *
 * Measured 2026-12-10 with `--onscreen` on a 165 Hz display (WebKitGTK's
 * frames run at 60 Hz there), input to screen, p50 / p95 ms:
 *
 *   case           Chromium   WebKitGTK
 *   scroll-wheel   18 / 18    28 / 29
 *   drag           11 / 14    18 / 23
 *   board-wheel    20 / 23    19 / 22    before the pan's lead: 30 / 31, 28 / 30
 *   board-drag      6 /  8    17 / 19    before the pan's lead: 15 / 16, 24 / 26
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';

import { findChrome, openPage, waitFor, type DevTools } from './lib/devtools.ts';
import { hiddenOutput } from './lib/hyprland.ts';

const PORT = 5207;
const DEVTOOLS_PORT = 9379;
const ROOT = join(import.meta.dirname, 'latency-probe');

type Engine = 'chromium' | 'webkit';

/** One steady gesture, as the driver sends it. */
interface Gesture {
  readonly kind: 'wheel' | 'drag';
  /** The gaps between events, cycled, ms. */
  readonly intervals: readonly number[];
  /** px per ms. */
  readonly speed: number;
  readonly duration: number;
  /** Recording before the first event, ms, so the first refreshes show where the content started. */
  readonly lead: number;
  /** Recording after the last, ms. */
  readonly tail: number;
}

/** A Mac trackpad's wheel, as measured on one (see `PanResampler`): 6, 6 and 12 ms apart. A brisk two-finger pan. */
const TRACKPAD: Gesture = { kind: 'wheel', intervals: [6, 6, 12], speed: 1.2, duration: 1500, lead: 300, tail: 600 };
/** A 125 Hz mouse dragged at 300 px/s. */
const MOUSE_DRAG: Gesture = { kind: 'drag', intervals: [8], speed: 0.3, duration: 1200, lead: 300, tail: 600 };

interface Case {
  readonly id: string;
  readonly label: string;
  readonly scene: 'scroll' | 'drag' | 'surface';
  readonly gesture: Gesture;
  /** Where the frame is drawn: the render worker's canvas, or the page's surface canvas. */
  readonly drawnBy: 'worker' | 'page';
  /** The most the median may be, input to frame, in refreshes, for `--budget`. */
  readonly budget: number;
}

const CASES: readonly Case[] = [
  { id: 'scroll-wheel', label: 'scroll pane, wheel', scene: 'scroll', gesture: TRACKPAD, drawnBy: 'worker', budget: 3 },
  { id: 'drag', label: 'dragged object', scene: 'drag', gesture: MOUSE_DRAG, drawnBy: 'worker', budget: 3 },
  { id: 'board-wheel', label: 'board pan, wheel', scene: 'surface', gesture: TRACKPAD, drawnBy: 'page', budget: 2 },
  { id: 'board-drag', label: 'board pan, drag', scene: 'surface', gesture: MOUSE_DRAG, drawnBy: 'page', budget: 2 }
];

interface Run {
  readonly scene: string;
  readonly userAgent: string;
  readonly inputs: readonly { t: number; handled: number; total: number }[];
  readonly frames: readonly {
    durationMs: number;
    inputLatencyMs: number | null;
    frame: number;
    at: number;
    time: number | null;
    scrollY: number | null;
  }[];
  readonly shown: readonly { t: number; r: number; offset: number | null }[];
  readonly moves: readonly { at: number; offset: number }[];
  /** A drag's press, when there was one while recording. */
  readonly pressedAt: number | null;
  /** Where the render worker's clock (its frames' `at` and `time`) starts on the shared one. */
  readonly workerOrigin: number | null;
}

/** The probe windows' class (Wayland app id), in both engines. */
const WINDOW_CLASS = 'gesso-latency';

const { values } = parseArgs({
  options: {
    engine: { type: 'string', default: 'chromium,webkit' },
    case: { type: 'string' },
    runs: { type: 'string', default: '3' },
    query: { type: 'string', default: '' },
    out: { type: 'string' },
    raw: { type: 'string' },
    onscreen: { type: 'boolean', default: false },
    budget: { type: 'boolean', default: false }
  }
});
const ENGINES = values.engine.split(',') as Engine[];
const RUNS = Number(values.runs);
const SELECTED = values.case === undefined ? CASES : CASES.filter(c => values.case!.split(',').includes(c.id));

// ---------------------------------------------------------------------------
// Driving
// ---------------------------------------------------------------------------

function url(scene: string, trackpad = false): string {
  return `http://localhost:${PORT}/?scene=${scene}${trackpad ? '&trackpad' : ''}${values.query === '' ? '' : `&${values.query}`}`;
}

/** Sends the gesture's events on its schedule; `send` gets each event's distance and is not awaited. */
async function pace(gesture: Gesture, send: (distance: number) => void): Promise<void> {
  const start = performance.now();
  let last = start;
  let due = start;
  for (let index = 0; due - start < gesture.duration; index++) {
    const now = performance.now();
    send(gesture.speed * (now - last));
    last = now;
    due += gesture.intervals[index % gesture.intervals.length]!;
    const wait = due - performance.now();
    if (wait > 0) await sleep(wait);
  }
}

async function runChromium(devtools: DevTools, probe: Case): Promise<Run> {
  // The protocol's wheel carries a notch's legacy delta; the page makes it a trackpad's (see `main.ts`).
  await devtools.send('Page.navigate', { url: url(probe.scene, probe.gesture.kind === 'wheel') });
  await sleep(500);
  await waitFor(
    'the probe to draw',
    async () =>
      (await devtools.evaluate<boolean>("typeof latencyProbe !== 'undefined' && latencyProbe.ready()"))
        ? true
        : undefined,
    30_000
  );
  await sleep(300);
  const aim = await devtools.evaluate<{ x: number; y: number }>('latencyProbe.aim()');
  const x = aim.x;
  const y = probe.gesture.kind === 'drag' ? aim.y - 160 : aim.y;
  const fire = (params: Record<string, unknown>): void => {
    devtools.send('Input.dispatchMouseEvent', params).catch(() => {});
  };
  if (probe.gesture.kind === 'drag') {
    fire({ type: 'mouseMoved', x, y, buttons: 0 });
    await sleep(50);
  }
  await devtools.evaluate('latencyProbe.start()');
  if (probe.gesture.kind === 'drag') {
    fire({ type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  }
  await sleep(probe.gesture.lead);
  let moved = 0;
  await pace(probe.gesture, distance => {
    if (probe.gesture.kind === 'wheel') {
      fire({ type: 'mouseWheel', x, y, deltaX: 0, deltaY: distance });
    } else {
      moved += distance;
      fire({ type: 'mouseMoved', x, y: y + moved, button: 'left', buttons: 1 });
    }
  });
  if (probe.gesture.kind === 'drag') {
    fire({ type: 'mouseReleased', x, y: y + moved, button: 'left', buttons: 0, clickCount: 1 });
  }
  await sleep(probe.gesture.tail);
  return JSON.parse(await devtools.evaluate<string>('latencyProbe.finish()')) as Run;
}

async function runWebKit(probe: Case): Promise<Run> {
  const plan = { ...probe.gesture, start: probe.gesture.kind === 'drag' ? -160 : 0, appId: WINDOW_CLASS };
  const child = spawn(
    'python3',
    [join(import.meta.dirname, 'lib', 'webkitgtk.py'), url(probe.scene), JSON.stringify(plan)],
    {
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );
  let out = '';
  let said = '';
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => (out += chunk));
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (said = (said + chunk).slice(-2000)));
  await new Promise<void>(resolve => child.on('exit', () => resolve()));
  const line = out.split('\n').find(text => text.startsWith('RESULT ') || text.startsWith('ERROR '));
  if (line === undefined || line.startsWith('ERROR ')) {
    throw new Error(`WebKitGTK: ${line ?? 'no result'}\n${said.trim()}`);
  }
  return JSON.parse(line.slice('RESULT '.length)) as Run;
}

// ---------------------------------------------------------------------------
// Arithmetic
// ---------------------------------------------------------------------------

interface Hops {
  /** Input to the screen, per frame, ms: to the refresh that shows it, plus that refresh. */
  total: number[];
  dispatch: number[];
  wait: number[];
  draw: number[];
  commit: number[];
  /** The display's refresh interval, ms. */
  interval: number[];
  /** Refreshes in the steady part that read no change (stood still) out of those that did. */
  still: number;
  moving: number;
  /** Per run: how uneven the steps from refresh to refresh were (their SD over their mean). 0 is even. */
  stepCv: number[];
}

function emptyHops(): Hops {
  return { total: [], dispatch: [], wait: [], draw: [], commit: [], interval: [], still: 0, moving: 0, stepCv: [] };
}

function median(values: readonly number[]): number {
  return quantile(values, 0.5);
}

function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
}

/** Adds one run's hops to `hops`. */
/**
 * Adds a run's hops, and gives the longest the content stood still while
 * the input moved, in ms: a refresh or two in an uneven run, but the
 * length of the run when the window was covered or lost focus and its
 * frames stopped.
 */
/** A stand-still this long while the input moves is not the pipeline but a window that stopped drawing. */
const STALL_MS = 100;
/** Runs taken again in a case at most, for such stand-stills, before one counts anyway. */
const MAX_RETRIES = 3;

function mergeHops(into: Hops, from: Hops): void {
  for (const key of ['total', 'dispatch', 'wait', 'draw', 'commit', 'interval', 'stepCv'] as const) {
    into[key].push(...from[key]);
  }
  into.still += from.still;
  into.moving += from.moving;
}

function analyse(run: Run, probe: Case, hops: Hops): number {
  const inputs = [...run.inputs].sort((a, b) => a.t - b.t);
  const shown = run.shown.filter(record => record.offset !== null) as { t: number; r: number; offset: number }[];
  if (inputs.length < 10 || shown.length < 10) {
    throw new Error(`${probe.id}: too little recorded (${inputs.length} inputs, ${shown.length} readable refreshes)`);
  }
  const gaps = shown.slice(1).map((record, index) => record.t - shown[index]!.t);
  const interval = median(gaps);
  hops.interval.push(interval);

  // The input's path, as distance along it at each event's time; a drag's starts at 0 at the press.
  const sign = Math.sign(inputs[inputs.length - 1]!.total) || 1;
  const path = inputs.map(input => ({ t: input.t, d: input.total * sign }));
  if (probe.gesture.kind === 'drag') {
    path.unshift({ t: path[0]!.t - probe.gesture.intervals[0]!, d: 0 });
  }
  const first = path[0]!;
  const last = path[path.length - 1]!;
  /** When the input had first moved `d` along, interpolated between its events. */
  const timeAt = (d: number): number | null => {
    for (let index = 1; index < path.length; index++) {
      const before = path[index - 1]!;
      const after = path[index]!;
      if (after.d >= d && after.d > before.d) {
        return before.t + ((d - before.d) / (after.d - before.d)) * (after.t - before.t);
      }
    }
    return null;
  };
  const origin = shown.find(record => record.t <= first.t)?.offset ?? shown[0]!.offset;
  // The steady part: past the gesture's first 200 ms (a pan starting up) and before its end.
  const steadyFrom = first.t + 200;
  const steady = (t: number): boolean => t >= steadyFrom && t <= last.t;

  const steadyInputs = inputs.filter(input => steady(input.t));
  for (const input of steadyInputs) {
    hops.dispatch.push(input.handled - input.t);
  }

  /** What each refresh showed: where the content was, from the refresh's time on. */
  let displays: { t: number; offset: number }[];
  if (probe.drawnBy === 'page') {
    // The page draws the surface in a refresh's callbacks, so the read at its end is that refresh's.
    displays = shown.map(record => ({ t: record.t, offset: record.offset }));
    // It steps the pan in the first refresh whose callbacks ran after its listener: the same refresh
    // for input an engine dispatches at the start of one, as Chromium does.
    for (const input of steadyInputs) {
      const refresh = run.shown.find(record => record.r >= input.handled);
      if (refresh !== undefined) hops.wait.push(Math.max(0, refresh.t - input.handled));
    }
  } else {
    displays = workerDisplays(run, interval, steadyInputs, hops);
  }

  let previous: number | null = null;
  let stillFrom: number | null = null;
  let stalled = 0;
  const steps: number[] = [];
  for (const display of displays) {
    if (steady(display.t)) {
      const at = timeAt((display.offset - origin) * sign);
      // A refresh's frame is on the screen a refresh after its time, on every path in both engines.
      if (at !== null) hops.total.push(display.t + interval - at);
    }
  }
  // Smoothness: how far the content moved at each refresh, whatever drew it.
  for (const record of shown) {
    let offset: number | null = null;
    for (const display of displays) {
      if (display.t > record.t) break;
      offset = display.offset;
    }
    if (offset === null) continue;
    if (previous !== null && steady(record.t)) {
      const step = Math.abs(offset - previous);
      steps.push(step);
      if (step < 0.5) {
        hops.still++;
        stillFrom ??= record.t;
        stalled = Math.max(stalled, record.t - stillFrom);
      } else {
        hops.moving++;
        stillFrom = null;
      }
    }
    previous = offset;
  }
  if (steps.length > 2) {
    const mean = steps.reduce((sum, step) => sum + step, 0) / steps.length;
    const deviation = Math.sqrt(steps.reduce((sum, step) => sum + (step - mean) ** 2, 0) / steps.length);
    hops.stepCv.push(deviation / mean);
  }
  return stalled;
}

/**
 * When each of the render worker's frames reached the screen, and where it
 * showed the content.
 *
 * Not when this page could read it back: Chromium gives the compositor a
 * worker's frame without the page, and WebKit's page applies it between its
 * own frames, so the read can come a refresh after the screen. Recorded off
 * the screen itself (a 165 Hz capture of a page whose DOM, WebGL canvas and
 * worker canvas each drew the refresh's number), both engines put a worker
 * frame drawn on refresh N's tick on the screen with refresh N's DOM, and
 * one drawn between refreshes with the next refresh's, as anything else the
 * page draws. So a frame shows with its tick's refresh if it finished inside
 * it, and otherwise with the first refresh after it finished. Where it put
 * the content is what the worker says it drew.
 */
function workerDisplays(
  run: Run,
  interval: number,
  steadyInputs: readonly { t: number; handled: number }[],
  hops: Hops
): { t: number; offset: number }[] {
  // The worker's clock against the page's: the worker says where its clock starts. (Anchoring on the
  // first frame that answered input instead is off by the gap to the next input when the first
  // input, a press, changed nothing and drew no frame, as WebKit's sometimes does not.)
  const workerOrigin = run.workerOrigin;
  if (workerOrigin === null) return [];
  const frames = run.frames
    .map(frame => ({
      end: workerOrigin + frame.at,
      start: workerOrigin + frame.at - frame.durationMs,
      tick: frame.time === null ? null : workerOrigin + frame.time,
      durationMs: frame.durationMs,
      scrollY: frame.scrollY
    }))
    .sort((a, b) => a.start - b.start);
  for (const input of steadyInputs) {
    const frame = frames.find(candidate => candidate.start >= input.handled - 0.1);
    if (frame === undefined) continue;
    hops.wait.push(frame.start - input.handled);
    hops.draw.push(frame.durationMs);
  }
  const displays: { t: number; offset: number }[] = [];
  for (const frame of frames) {
    // Where the frame put the content, as the worker says: where it left the scroll, or the drag's
    // last move before the frame ended.
    let offset: number | null = frame.scrollY;
    if (run.scene === 'drag') {
      offset = null;
      for (const move of run.moves) {
        if (move.at > frame.end) break;
        offset = move.offset;
      }
    }
    if (offset === null || (displays.length > 0 && displays[displays.length - 1]!.offset === offset)) continue;
    const inItsRefresh = frame.tick !== null && frame.end <= frame.tick + interval - 1;
    const t = inItsRefresh ? frame.tick! : (run.shown.find(record => record.t >= frame.end)?.t ?? frame.end);
    if (frame.tick !== null) hops.commit.push(Math.max(0, t - frame.tick));
    displays.push({ t, offset });
  }
  return displays;
}

// ---------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------

interface Row {
  engine: Engine;
  case: Case;
  userAgent: string;
  hops: Hops;
}

async function main(): Promise<void> {
  const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: PORT, strictPort: true } });
  await server.listen();
  const rows: Row[] = [];
  const failures: string[] = [];
  const hidden = values.onscreen ? null : hiddenOutput(WINDOW_CLASS);
  const interrupted = (): void => {
    hidden?.close();
    process.exit(130);
  };
  process.once('SIGINT', interrupted);
  process.once('SIGTERM', interrupted);
  console.log(
    hidden === null ? 'Windows open on the screen.' : `Windows open on ${hidden.name}, out of sight (60 Hz).`
  );
  try {
    for (const engine of ENGINES) {
      let devtools: DevTools | undefined;
      let close = async (): Promise<void> => {};
      if (engine === 'chromium') {
        const profile = mkdtempSync(join(tmpdir(), 'gesso-latency-'));
        const opened = await openPage(findChrome(), {
          url: url('scroll'),
          devtoolsPort: DEVTOOLS_PORT,
          windowSize: [700, 560],
          flags: [`--class=${WINDOW_CLASS}`],
          profileDir: profile,
          headed: true
        });
        devtools = opened.devtools;
        close = async () => {
          opened.devtools.close();
          const exited = new Promise(resolve => opened.browser.once('exit', resolve));
          opened.browser.kill();
          await exited;
          rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
        };
      }
      try {
        for (const probe of SELECTED) {
          const hops = emptyHops();
          let userAgent = '';
          for (let run = 0, attempt = 0; run < RUNS; attempt++) {
            const result = engine === 'chromium' ? await runChromium(devtools!, probe) : await runWebKit(probe);
            userAgent = result.userAgent;
            if (values.raw !== undefined) {
              mkdirSync(values.raw, { recursive: true });
              writeFileSync(join(values.raw, `${engine}-${probe.id}-${attempt}.json`), JSON.stringify(result));
            }
            const runHops = emptyHops();
            const stalled = analyse(result, probe, runHops);
            if (stalled > STALL_MS && attempt - run < MAX_RETRIES) {
              console.warn(
                `${engine} ${probe.id}: the content stood still ${Math.round(stalled)} ms while the input moved; running again`
              );
              continue;
            }
            mergeHops(hops, runHops);
            run++;
          }
          rows.push({ engine, case: probe, userAgent, hops });
          console.log(describe(rows[rows.length - 1]!));
        }
      } finally {
        await close();
      }
    }
  } finally {
    hidden?.close();
    await server.close();
  }

  console.log('');
  console.log(table(rows));
  if (values.out !== undefined) {
    writeFileSync(
      values.out,
      JSON.stringify(
        rows.map(row => ({ ...row, summary: summary(row) })),
        null,
        2
      )
    );
  }
  if (values.budget) {
    for (const row of rows) {
      const refreshes = median(row.hops.total) / median(row.hops.interval);
      if (refreshes > row.case.budget) {
        failures.push(
          `${row.engine} ${row.case.id}: input to frame is ${refreshes.toFixed(2)} refreshes, over ${row.case.budget}`
        );
      }
    }
  }
  if (failures.length > 0) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
}

function summary(row: Row): Record<string, number> {
  const h = row.hops;
  const round = (value: number): number => Math.round(value * 10) / 10;
  return {
    intervalMs: round(median(h.interval)),
    totalP50: round(median(h.total)),
    totalP95: round(quantile(h.total, 0.95)),
    dispatchP50: round(median(h.dispatch)),
    waitP50: round(median(h.wait)),
    drawP50: round(median(h.draw)),
    commitP50: round(median(h.commit)),
    stillPercent: round((100 * h.still) / Math.max(1, h.still + h.moving)),
    stepCv: Math.round(median(h.stepCv) * 100) / 100
  };
}

function describe(row: Row): string {
  const s = summary(row);
  return `${row.engine.padEnd(8)} ${row.case.id.padEnd(13)} input→frame p50 ${s.totalP50} ms, p95 ${s.totalP95} ms (refresh ${s.intervalMs} ms)`;
}

function table(rows: readonly Row[]): string {
  const header = [
    'engine',
    'case',
    'refresh',
    'p50',
    'p95',
    'dispatch',
    'wait',
    'draw',
    'commit',
    'present',
    'held',
    'still',
    'step cv'
  ];
  const lines = [header];
  for (const row of rows) {
    const s = summary(row);
    const accounted =
      s.dispatchP50 +
      s.waitP50 +
      (Number.isNaN(s.drawP50) ? 0 : s.drawP50) +
      (Number.isNaN(s.commitP50) ? 0 : s.commitP50) +
      s.intervalMs;
    const cell = (value: number): string => (Number.isNaN(value) ? '–' : value.toFixed(1));
    lines.push([
      row.engine,
      row.case.label,
      cell(s.intervalMs),
      cell(s.totalP50),
      cell(s.totalP95),
      cell(s.dispatchP50),
      cell(s.waitP50),
      cell(s.drawP50),
      cell(s.commitP50),
      cell(s.intervalMs),
      cell(s.totalP50 - accounted),
      `${s.stillPercent.toFixed(0)}%`,
      s.stepCv.toFixed(2)
    ]);
  }
  const widths = header.map((_, column) => Math.max(...lines.map(line => line[column]!.length)));
  return lines.map(line => line.map((cell, column) => cell.padEnd(widths[column]!)).join('  ')).join('\n');
}

await main();
