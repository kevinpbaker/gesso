/**
 * The keyboard and the accessibility mirror in WebKitGTK, the engine an
 * Electrobun window runs a Gesso app in on Linux.
 *
 * `check-a11y-tree.ts` reads Chrome's tree. This reads WebKitGTK's, with
 * real GDK key events and a real window resize, because the first native
 * window on Linux reported two things Chrome never had: Tab and Space did
 * not reach a button, and after a resize the mirror's boxes still
 * described the old layout. It asserts, in the probe of
 * `webkitgtk-a11y-probe/` (the Electrobun scaffold's shell, without
 * Electrobun):
 *
 *   - Tab from a page nothing has focused lands on the first button, and
 *     DOM focus follows it to that button's mirror element.
 *   - Space presses it; Tab then Enter press the second; Shift+Tab goes back.
 *   - After the window is dragged narrower and then wider, each button's
 *     mirror element is where the button is drawn: the pair stays
 *     centred in the window, as the layout puts it.
 *   - AT-SPI, which Orca reads, reports the same rectangles as the page.
 *   - Asked over AT-SPI to show something out of sight, the app scrolls to
 *     it: a button far down a column, and one row after another of a lazy
 *     list, each bringing rows that weren't there. Focus stays where it is.
 *
 * What it cannot say: anything about Electrobun's own window around the
 * web view (which widget has the keyboard, how it is resized), or what a
 * screen reader then announces. Those need a person, or a native window
 * driven on a desktop; `docs/screen-reader-test-plan.md` has the steps.
 *
 *   node scripts/check-webkitgtk-a11y.ts
 *
 * Needs PyGObject, WebKit2GTK 4.1 and a display. With no `DISPLAY` and
 * no `WAYLAND_DISPLAY` it starts `Xvfb` and a session bus of its own, so
 * it runs on a CI machine with `xvfb`, `dbus` and `at-spi2-core`
 * installed. On Hyprland its window opens on a headless output, out of
 * sight (`lib/hyprland.ts`).
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createServer } from 'vite';

import { hiddenOutput } from './lib/hyprland.ts';

const PORT = 5211;
const ROOT = join(import.meta.dirname, 'webkitgtk-a11y-probe');
const WINDOW_CLASS = 'gesso-a11y-check';
/** How far a reported box may be from where it belongs, px: the mirror rounds to whole pixels. */
const SLACK = 2;

interface Box {
  readonly name: string | null;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Reading {
  readonly count: string | null;
  readonly focused: string | null;
  readonly width: number;
  readonly height: number;
  readonly buttons: readonly Box[];
}

async function main(): Promise<void> {
  const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: PORT, strictPort: true } });
  await server.listen();
  const hidden = hiddenOutput(WINDOW_CLASS);
  const display = await ensureDisplay();
  try {
    const steps = await drive(`http://localhost:${PORT}/`, display.env);
    const failures = judge(steps);
    for (const [name, value] of steps) {
      console.log(`  ${name.padEnd(16)} ${JSON.stringify(value)}`);
    }
    if (failures.length > 0) {
      console.error(`\nWebKitGTK accessibility check failed:\n${failures.map(line => `  - ${line}`).join('\n')}`);
      process.exitCode = 1;
    } else {
      console.log(
        '\nWebKitGTK accessibility check ok: Tab, Space, Enter and Shift+Tab reach the buttons, the mirror follows a resize, and what a reader asks for scrolls into view.'
      );
    }
  } finally {
    hidden?.close();
    display.close();
    await server.close();
  }
}

/** The steps' readings, in order, from the driver. */
async function drive(url: string, env: NodeJS.ProcessEnv): Promise<Map<string, unknown>> {
  const child = spawn('python3', [join(import.meta.dirname, 'lib', 'webkitgtk_a11y.py'), url], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env
  });
  let out = '';
  let said = '';
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => (out += chunk));
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
    said = (said + chunk).slice(-20000);
    if (process.env['GESSO_DEBUG'] !== undefined) process.stderr.write(chunk);
  });
  await new Promise<void>(resolve => child.on('exit', () => resolve()));
  const lines = out.split('\n');
  const error = lines.find(line => line.startsWith('ERROR '));
  if (error !== undefined || !lines.includes('DONE')) {
    throw new Error(`WebKitGTK: ${error ?? 'the driver stopped early'}\n${said.trim()}`);
  }
  // What the AT-SPI reader had to say, which is the only clue when it finds nothing.
  for (const line of new Set(said.split('\n').filter(text => text.startsWith('ATSPI ')))) {
    console.warn(line);
  }
  const steps = new Map<string, unknown>();
  for (const line of lines) {
    const match = /^STEP (\S+) (.*)$/.exec(line);
    if (match !== null) {
      steps.set(match[1]!, JSON.parse(match[2]!));
    }
  }
  return steps;
}

function judge(steps: Map<string, unknown>): string[] {
  const failures: string[] = [];
  const read = (name: string): Reading => steps.get(name) as Reading;
  const expect = (name: string, field: 'count' | 'focused', want: string): void => {
    const got = read(name)[field];
    if (got !== want) {
      failures.push(`after ${name}, ${field} was ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
    }
  };
  expect('loaded', 'count', '0');
  expect('tab', 'focused', 'Count');
  expect('space', 'count', '1');
  expect('tab-enter', 'focused', 'Other');
  expect('tab-enter', 'count', '101');
  expect('shift-tab', 'focused', 'Count');

  for (const name of ['loaded', 'narrower', 'wider']) {
    const reading = read(name);
    const [first, second] = reading.buttons;
    if (first === undefined || second === undefined) {
      failures.push(`after ${name}, the mirror had ${reading.buttons.length} buttons, not 2`);
      continue;
    }
    // The row is centred, so the pair's middle is the window's.
    const middle = (first.x + second.x + second.width) / 2;
    if (Math.abs(middle - reading.width / 2) > SLACK) {
      failures.push(
        `after ${name}, the buttons' mirror elements were centred on x=${middle} in a window ${reading.width} wide: ` +
          'they describe another layout'
      );
    }
    const atspi = steps.get(`atspi-${name === 'loaded' ? 'before' : name}`) as Box[] | null | undefined;
    if (atspi === null || atspi === undefined) {
      continue;
    }
    for (const box of reading.buttons) {
      const platform = atspi.find(candidate => candidate.name === box.name);
      if (platform === undefined) {
        failures.push(`after ${name}, AT-SPI had no button named ${box.name}`);
      } else if (Math.abs(platform.x - box.x) > SLACK || Math.abs(platform.y - box.y) > SLACK) {
        failures.push(
          `after ${name}, AT-SPI put ${box.name} at ${platform.x},${platform.y}; the page has it at ${box.x},${box.y}`
        );
      }
    }
  }
  failures.push(...judgeScrolling(steps));
  if (steps.get('atspi-before') === null) {
    console.warn('AT-SPI was not reachable, so only the page side of the mirror was checked.');
  }
  return failures;
}

interface Acted {
  readonly farBefore: Box | null;
  readonly far: Box | null;
  /** The last row of the lazy list there was each time, before it was asked for. */
  readonly reached: readonly number[];
  readonly row: Box | null;
}

/** What came of asking for things out of sight, on the probe's second screen. */
function judgeScrolling(steps: Map<string, unknown>): string[] {
  const acted = steps.get('atspi-acted') as Acted | null | undefined;
  if (acted === null || acted === undefined) {
    return [];
  }
  const failures: string[] = [];
  const page = steps.get('scroll-after') as { focused: string | null; boxes: readonly Box[] };
  const within = (box: Box | null, holder: string): boolean => {
    const around = page.boxes.find(one => one.name === holder)!;
    return box !== null && box.y >= around.y - SLACK && box.y + box.height <= around.y + around.height + SLACK;
  };
  if (within(acted.farBefore, 'Lines')) {
    failures.push('the button asked for was in sight already, so the check says nothing');
  }
  if (!within(acted.far, 'Lines')) {
    failures.push(
      `asked to show Line 35, AT-SPI has it at ${JSON.stringify(acted.far)}, out of the box that scrolls it`
    );
  }
  if (acted.reached.length < 4 || acted.reached.some((row, index) => index > 0 && row <= acted.reached[index - 1]!)) {
    failures.push(`showing the last row there was brought no more of the list: ${acted.reached.join(', ')}`);
  }
  if (!within(acted.row, 'Orders')) {
    failures.push(`the list's last row asked for is at ${JSON.stringify(acted.row)}, out of the list`);
  }
  if (page.focused !== 'First') {
    failures.push(`being asked to show things moved focus to ${page.focused}`);
  }
  return failures;
}

/** The display to open the window on: the session's, or an `Xvfb` with a bus of its own. */
async function ensureDisplay(): Promise<{ env: NodeJS.ProcessEnv; close(): void }> {
  if (process.env['DISPLAY'] !== undefined || process.env['WAYLAND_DISPLAY'] !== undefined) {
    enableAccessibility(process.env);
    return { env: process.env, close: () => {} };
  }
  const number = `:${90 + (process.pid % 9)}`;
  const xvfb: ChildProcess = spawn('Xvfb', [number, '-screen', '0', '1280x1024x24'], { stdio: 'ignore' });
  await sleep(500);
  // A bus of its own, which the AT-SPI bus is started on as WebKit asks for it.
  const bus = spawn('dbus-daemon', ['--session', '--nofork', '--print-address'], {
    stdio: ['ignore', 'pipe', 'ignore']
  });
  const address = await new Promise<string>(resolve => {
    bus.stdout!.setEncoding('utf8').once('data', (chunk: string) => resolve(chunk.trim()));
  });
  const env = { ...process.env, DISPLAY: number, DBUS_SESSION_BUS_ADDRESS: address, GTK_A11Y: 'atspi' };
  // Accessibility turned on, as a running screen reader turns it on. Newer
  // AT-SPI (2.60, Ubuntu 26.04) leaves applications off the bus until it
  // is, and the AT-SPI readings came back empty; 2.52 registered them anyway.
  enableAccessibility(env);
  return {
    env,
    close: () => {
      bus.kill();
      xvfb.kill();
    }
  };
}

/** Sets `org.a11y.Status.IsEnabled` on the session bus, which starts the accessibility bus if it is not running. */
function enableAccessibility(env: NodeJS.ProcessEnv): void {
  const result = spawnSync(
    'dbus-send',
    [
      '--session',
      '--print-reply',
      '--dest=org.a11y.Bus',
      '/org/a11y/bus',
      'org.freedesktop.DBus.Properties.Set',
      'string:org.a11y.Status',
      'string:IsEnabled',
      'variant:boolean:true'
    ],
    { env, encoding: 'utf8' }
  );
  if (result.status !== 0) {
    console.warn(`Could not turn accessibility on: ${(result.stderr ?? '').trim() || 'dbus-send is missing'}`);
  }
}

await main();
