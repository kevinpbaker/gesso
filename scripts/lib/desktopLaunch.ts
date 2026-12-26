/**
 * Opens a scaffolded Electrobun project's window and watches it work.
 *
 * `check-scaffold.ts --template electrobun` stops at a build, because
 * nothing headless can open a window. A macOS or Windows runner has a
 * desktop session, and a Linux one has Xvfb, so there the window can be
 * opened, and this is what does it: the engine table in `apps/docs/structure/gesso-on-electrobun.md`
 * had a column of "not run" for WebView2 and most of one for WKWebView,
 * and each row it fills here is a row that was a claim and is now a run.
 *
 * Nothing outside the page can see into a native webview the way the
 * DevTools protocol sees into Chrome, so the page reports on itself. A
 * small probe is written into the scaffolded project (a temporary copy:
 * the template is never touched) and imported first by
 * `src/view/main.ts`. It posts what it sees to a server this check runs
 * on 127.0.0.1, several times a second, and the server's answer can ask
 * it to press a control or send a picture of its canvas. The rest is
 * driven from outside, the way an AI agent would drive it: the scaffold
 * serves its counter over MCP, so a command can be sent to the main
 * process and its state read back without touching the window.
 *
 * What is checked, in order, against the rows of the engine table:
 *
 *   - The window's page loads and a module worker is constructed
 *     (a module worker loads from `views://`).
 *   - The accessibility mirror fills with the screen's controls, which
 *     only the render worker can have produced, and the canvas is drawn
 *     by the worker rather than the page (`OffscreenCanvas` transfers
 *     and the render worker paints). The canvas has to hold more than
 *     one colour.
 *   - The devtools' key opens their panel in the window, beside the
 *     application, with the application's own tree in it, and puts the
 *     window back when it is pressed again.
 *   - The MCP server refuses a request that carries no token.
 *   - `counter_increment` over MCP changes the picture (a channel
 *     replicates from the main process).
 *   - A press on **Count**, dispatched to the canvas at the box the
 *     mirror reports, moves the count the main process holds and
 *     changes the picture (a press crosses to the main process and the
 *     window repaints).
 *   - A press on **New window** brings a second page that reaches the
 *     same state and paints (a second window opens). Whether the two
 *     pictures are identical is printed, not judged.
 *   - `counter_setDark`, to the opposite of what the main process
 *     holds, over MCP changes both pictures (the
 *     appearance is pushed to every window).
 *   - Window 2, closed natively rather than through its handle, as a
 *     person's click on its title bar closes it, leaves window 1 saying
 *     it is the only one.
 *
 *   - `NativeService`'s save request, sent from the page over the bridge
 *     as a screen's `saveFile` is, shows the system's own save dialog;
 *     pressed Save from outside the application, it leaves the file on
 *     disk with the bytes the page sent.
 *   - Window 1's page, its process killed from outside, is loaded again:
 *     at the route it was at, drawing the picture it drew before.
 *   - The main process killed too, the application launched again opens
 *     window 1 where it was put, to the pixel, at that route and with the
 *     count it had.
 *
 *   - A global shortcut, pressed from outside the application, reaches the
 *     main process.
 *   - An item chosen from the tray's menu does too; and with its only
 *     window closed the application goes on, and the tray's Open brings a
 *     window back. Its Quit quits, and leaves nothing to restore.
 *
 * Two rows are only reported: what `prefers-color-scheme` says and
 * whether there is a `navigator.gpu`. Neither has a right answer the
 * check could know. A resize by hand is not attempted; the main process
 * resizes window 1, and what the page does about it is not looked at.
 *
 * The presses are synthetic pointer events, as they were on the Linux
 * run the table already records. The path from a real pointer to the
 * canvas is the platform's, and it is not what this checks.
 */
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { waitFor } from './devtools.ts';

/** What one page says about itself on each report. */
interface PageState {
  id: string;
  href: string;
  worker: string;
  errors: string[];
  mirror: { text: string; controls: string[] } | null;
  ownership: string | null;
  picture: {
    hash: string;
    colours: number;
    width: number;
    height: number;
  } | null;
  gpu: boolean;
  scheme: string;
  agent: string;
  presses: { press: string; result: string }[];
  saved: { outcome: string; path: string | null; error: string | null } | null;
  /** Frames a second, once counted. */
  rate: number | null;
  /** The devtools' panel while it is open: how tall it is, and what it says. */
  devtools: { height: number; text: string } | null;
  /** How tall the canvas is on the page. */
  tall: number;
}

/** A window's place, as Electrobun's `getFrame` says it. */
interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What window 1 says from the main process: where it is, and which run of the application this is. */
interface Said extends Frame {
  run: number;
  pid: number;
  /** How many web views follow their display, or why that cannot be said. */
  following: number | string;
  /** The file the scaffold keeps what a crash is to restore in. */
  session: string;
}

/** An instruction for a page, sent back as the answer to its next report. */
type Order =
  | { press: string }
  | { key: { key: string; code: string; altKey: boolean; shiftKey: boolean } }
  | { shot: string }
  | { mark: string }
  | { compare: string }
  | { squeeze: string }
  | { route: string }
  | { save: { name: string; startIn: string; text: string } };

/** The controls the scaffold's screen has to offer before anything is pressed. */
const CONTROLS = ['button:Count', 'button:New window', 'switch:Dark'];

const PROBE_TAG = '[gesso-launch-probe]';

/**
 * The probe, as source, with the report address in it.
 *
 * `// @ts-nocheck` because it is instrumentation and not the template:
 * `hutch run typecheck` has already checked the project as it ships,
 * before this file was written into it.
 */
function probeSource(port: number): string {
  return `// @ts-nocheck
// Written by scripts/check-scaffold.ts --launch into a scaffold it will
// delete. It is not part of the template.
import { measureFrameRate } from 'gesso-electrobun/view';
const REPORT = 'http://127.0.0.1:${port}';
const id = Math.random().toString(36).slice(2, 10);
const errors = [];
const presses = [];
let saved = null;
let rate = null;
measureFrameRate().then(counted => (rate = counted));
let worker = 'not constructed';

// Imported before main.ts runs, so the render worker is constructed
// through this and a failure to load it is seen.
const NativeWorker = globalThis.Worker;
globalThis.Worker = class extends NativeWorker {
  constructor(url, options) {
    super(url, options);
    worker = (options && options.type) === 'module' ? 'module' : 'classic';
    this.addEventListener('error', event => {
      worker = 'failed';
      errors.push('worker: ' + (event.message || 'did not load'));
    });
  }
};
const nativeError = console.error.bind(console);
console.error = (...args) => {
  errors.push(args.map(String).join(' '));
  nativeError(...args);
};
addEventListener('error', event => errors.push('error: ' + event.message));
addEventListener('unhandledrejection', event => errors.push('unhandled: ' + String(event.reason)));

const canvas = () => document.querySelector('#app canvas');

function mirror() {
  const root = document.querySelector('[data-gesso-semantics]');
  if (!root || root.children.length === 0) return null;
  return {
    text: root.textContent,
    controls: Array.from(root.querySelectorAll('[role]')).map(el => el.getAttribute('role') + ':' + el.getAttribute('aria-label'))
  };
}

// Only asked once the screen is up: before then a 2D context asked for
// here would be created, and the app's own would be refused.
function ownership(target) {
  if (!target) return 'no canvas';
  try {
    if (target.getContext('2d') !== null) return 'main thread';
    return target.getContext('bitmaprenderer') !== null ? 'worker' : 'no context';
  } catch (error) {
    return String(error.message).includes('transferred') ? 'worker' : 'threw: ' + error.message;
  }
}

// With Canvas2D the page shows each frame the worker sends through a
// bitmaprenderer context, and drawing that canvas elsewhere is cut to
// its 300 by 150 attributes. So each frame is copied as it is shown,
// at its own size; a canvas handed to the worker whole (WebGPU) is
// drawn as it is.
const shown = document.createElement('canvas');
let framed = false;
if (typeof ImageBitmapRenderingContext === 'function') {
  const transfer = ImageBitmapRenderingContext.prototype.transferFromImageBitmap;
  ImageBitmapRenderingContext.prototype.transferFromImageBitmap = function (bitmap) {
    if (bitmap) {
      shown.width = bitmap.width;
      shown.height = bitmap.height;
      shown.getContext('2d').drawImage(bitmap, 0, 0);
      framed = true;
    }
    return transfer.call(this, bitmap);
  };
}

const scratch = document.createElement('canvas');
function picture(target) {
  const source = framed ? shown : target;
  if (!source || source.width === 0 || source.height === 0) return null;
  scratch.width = source.width;
  scratch.height = source.height;
  const g = scratch.getContext('2d', { willReadFrequently: true });
  g.clearRect(0, 0, scratch.width, scratch.height);
  g.drawImage(source, 0, 0);
  const data = g.getImageData(0, 0, scratch.width, scratch.height).data;
  let hash = 2166136261;
  const seen = new Set();
  for (let i = 0; i < data.length; i += 4) {
    const pixel = ((data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | data[i + 3]) >>> 0;
    hash = Math.imul(hash ^ pixel, 16777619);
    if (seen.size < 8) seen.add(pixel);
  }
  return { hash: (hash >>> 0).toString(16), colours: seen.size, width: scratch.width, height: scratch.height };
}

function press(name) {
  const target = canvas();
  const control = Array.from(document.querySelectorAll('[data-gesso-semantics] [role]')).find(
    el => el.getAttribute('aria-label') === name
  );
  if (!target || !control) return 'not found';
  const box = control.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return 'not laid out';
  const at = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
  const base = { bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  target.dispatchEvent(new PointerEvent('pointermove', { ...base, ...at, button: -1, buttons: 0 }));
  target.dispatchEvent(new PointerEvent('pointerdown', { ...base, ...at, button: 0, buttons: 1 }));
  target.dispatchEvent(new PointerEvent('pointerup', { ...base, ...at, button: 0, buttons: 0 }));
  // Parked in the corner, so hover is not what changes the picture.
  target.dispatchEvent(new PointerEvent('pointermove', { ...base, clientX: 1, clientY: 1, button: -1, buttons: 0 }));
  return 'pressed at ' + Math.round(at.clientX) + ',' + Math.round(at.clientY);
}

function devtools() {
  const dock = document.querySelector('.gesso-devtools-dock');
  const panel = dock?.shadowRoot.querySelector('.gesso-devtools');
  if (!panel) return null;
  return { height: dock.getBoundingClientRect().height, text: panel.shadowRoot.querySelector('.tree').textContent };
}

// TEMPORARY: what a canvas made smaller and then given its room back draws, against what it drew before.
const marks = {};
const grab = () => {
  picture(canvas());
  return scratch.getContext('2d').getImageData(0, 0, scratch.width, scratch.height);
};
function compare(name) {
  const was = marks[name];
  const now = grab();
  if (was.width !== now.width || was.height !== now.height) return name + ': sizes ' + was.width + 'x' + was.height + ' ' + now.width + 'x' + now.height;
  let count = 0, most = 0, left = 1e9, top = 1e9, right = -1, bottom = -1;
  const rows = {};
  for (let i = 0; i < now.data.length; i += 4) {
    const by = Math.max(...[0, 1, 2, 3].map(c => Math.abs(now.data[i + c] - was.data[i + c])));
    if (by === 0) continue;
    const x = (i >> 2) % now.width, y = Math.floor((i >> 2) / now.width);
    count++; most = Math.max(most, by);
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    rows[y] = Math.max(rows[y] ?? 0, by);
  }
  return name + ': ' + count + ' pixels, by up to ' + most + ', x ' + left + '-' + right + ', y ' + top + '-' + bottom + ' rows ' + JSON.stringify(rows);
}

let said = '';
async function report() {
  const screen = mirror();
  const up = screen !== null && screen.controls.length > 0;
  const state = {
    id,
    href: location.href,
    worker,
    errors,
    mirror: screen,
    ownership: up ? ownership(canvas()) : null,
    picture: up ? picture(canvas()) : null,
    gpu: 'gpu' in navigator,
    scheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    agent: navigator.userAgent,
    presses,
    saved,
    rate,
    devtools: devtools(),
    tall: canvas()?.getBoundingClientRect().height ?? 0
  };
  // Also to the console, which a development build prints from the main
  // process, so a page that cannot reach the check still says why.
  const line = JSON.stringify({ id, worker, up, ownership: state.ownership, picture: state.picture, errors: errors.length });
  if (line !== said) {
    said = line;
    console.log('${PROBE_TAG} ' + line);
  }
  try {
    const answer = await fetch(REPORT + '/report', { method: 'POST', body: JSON.stringify(state) });
    for (const order of await answer.json()) {
      if (order.press) presses.push({ press: order.press, result: press(order.press) });
      if (order.key) window.dispatchEvent(new KeyboardEvent('keydown', { ...order.key, bubbles: true, cancelable: true }));
      if (order.mark) marks[order.mark] = grab();
      if (order.compare) console.log('COMPARE ' + compare(order.compare));
      if (order.squeeze !== undefined) document.querySelector('#app').style.maxHeight = order.squeeze;
      if (order.route) globalThis.gessoLaunchBridge.endpoint.routeChanged(order.route);
      if (order.save) {
        const { name, startIn, text } = order.save;
        // Not waited for: the page goes on reporting while the dialog is open.
        globalThis.gessoLaunchBridge.native
          .perform({ op: 'save', name, startIn, accept: [{ description: 'Text', extensions: ['.txt'] }], bytes: new TextEncoder().encode(text) })
          .then(result => (saved = { outcome: result.outcome, path: result.files[0]?.path ?? null, error: result.error }));
      }
      if (order.shot && state.picture) {
        await fetch(REPORT + '/shot', { method: 'POST', body: JSON.stringify({ id, name: order.shot, png: scratch.toDataURL('image/png') }) });
      }
    }
  } catch (error) {
    if (!errors.some(e => e.startsWith('report: '))) errors.push('report: ' + error.message);
  }
  setTimeout(report, 250);
}
setTimeout(report, 0);
`;
}

/**
 * What is added to the main process once it has a window. Each window
 * asks the check whether to close, and closes itself when told to, past
 * the adapter. `requestClose` is what a title bar's button does; `close`
 * stands in where the SDK has none. Window 1 says where it is, and goes
 * where it is told. It also says how many web views follow their
 * display, asking on every tick, so a mistake in reaching them has every
 * chance to show.
 */
function windowProbeSource(port: number): string {
  return `
    if (handle.id === 1) {
      let put = '';
      const run = Math.random();
      setInterval(async () => {
        // Collected on every tick, so memory the system was handed and
        // nothing here holds on to fails this check every time. The save
        // dialog on Windows had some, and crashed one run in three.
        globalThis.Bun?.gc?.(true);
        const following = await followDisplayRate(ffi).catch(String);
        const frame = { run, following, pid: process.pid, session: join(Utils.paths.userData, 'session.json'), ...window.getFrame() };
        const answer = await fetch('http://127.0.0.1:${port}/frame', { method: 'POST', body: JSON.stringify(frame) }).then(reply => reply.json(), () => null);
        if (answer === null || JSON.stringify(answer) === put) return;
        put = JSON.stringify(answer);
        window.setFrame(answer.x, answer.y, answer.width, answer.height);
      }, 250);
    }
    const native = window as unknown as { requestClose?: () => void; close: () => void };
    const asking = setInterval(async () => {
      const answer = await fetch('http://127.0.0.1:${port}/close').then(reply => reply.json(), () => null);
      if (answer !== handle.id) return;
      clearInterval(asking);
      if (native.requestClose) native.requestClose();
      else native.close();
    }, 250);
`;
}

/** What the application is given a shortcut for, as `pressShortcut` presses it. */
const SHORTCUT = 'Control+Alt+Shift+G';
/** The tray's menu, in order, by which Windows is asked where an item is. */
const TRAY = ['Add ten', 'Open', 'Quit'] as const;
const TRAY_TAG = '[gesso-launch-tray]';

/**
 * What is added to the end of the main process: a shortcut and a tray,
 * which the scaffold has neither of. The shortcut adds a hundred to the
 * count and the tray ten, so the count says which was heard.
 */
function trayProbeSource(): string {
  return `
import { GlobalShortcut, Tray } from 'electrobun/main';
import { desktopTray, globalShortcuts } from 'gesso-electrobun/desktop';
import { map as mapCount } from 'rxjs';
const refused = globalShortcuts({ GlobalShortcut }).set('add', '${SHORTCUT}', () => count.next(count.value + 100));
if (refused !== null) console.error('The shortcut was refused:', refused);
const tray = desktopTray({
  Tray,
  ffi,
  title: 'Gesso check',
  menu: count.pipe(mapCount(now => [${TRAY.map(label => `{ label: '${label}', action: '${label}' }`).join(', ')}, { label: 'The count is ' + now }])),
  onAction: action => {
    if (action === 'Add ten') count.next(count.value + 10);
    if (action === 'Open') app.show();
    if (action === 'Quit') process.exit(0);
  }
});
console.log('${TRAY_TAG} ' + JSON.stringify({ pid: process.pid, shown: tray.shown }));
`;
}

/** The pages that have reported, in the order they first did. */
class Pages {
  readonly order: string[] = [];
  readonly latest = new Map<string, PageState>();
  readonly orders = new Map<string, Order[]>();
  readonly shots: { id: string; name: string; png: Buffer }[] = [];
  /** The window that is to close itself; see `windowProbeSource`. */
  closing: number | null = null;
  /** Where window 1 last said it is, and where it is to go. */
  frame: Said | undefined;
  /** The launch that has been stopped, whose window may still have something to say. */
  stopped: number | undefined;
  putFirst: Frame | null = null;

  update(state: PageState): Order[] {
    if (!this.latest.has(state.id)) {
      this.order.push(state.id);
      console.log(`  window ${this.order.length} reported from ${state.href}`);
    }
    this.latest.set(state.id, state);
    const pending = this.orders.get(state.id) ?? [];
    this.orders.set(state.id, []);
    return pending;
  }

  window(n: number): PageState | undefined {
    const id = this.order[n - 1];
    return id === undefined ? undefined : this.latest.get(id);
  }

  send(n: number, order: Order): void {
    const id = this.order[n - 1]!;
    this.orders.set(id, [...(this.orders.get(id) ?? []), order]);
  }
}

function startServer(pages: Pages): Promise<Server> {
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', chunk => (body += chunk));
    request.on('end', () => {
      // From a `views://` page, so cross-origin. A text/plain POST is a
      // simple request, so there is no preflight to answer, only this.
      response.setHeader('access-control-allow-origin', '*');
      response.setHeader('content-type', 'application/json');
      try {
        if (request.url === '/report') {
          response.end(JSON.stringify(pages.update(JSON.parse(body) as PageState)));
        } else if (request.url === '/shot') {
          const shot = JSON.parse(body) as {
            id: string;
            name: string;
            png: string;
          };
          pages.shots.push({
            ...shot,
            png: Buffer.from(shot.png.replace(/^data:image\/png;base64,/, ''), 'base64')
          });
          response.end('[]');
        } else if (request.url === '/frame') {
          const frame = JSON.parse(body) as Said;
          if (frame.run !== pages.stopped) pages.frame = frame;
          response.end(JSON.stringify(pages.putFirst));
        } else if (request.url === '/close') {
          response.end(JSON.stringify(pages.closing));
        } else {
          response.statusCode = 404;
          response.end('[]');
        }
      } catch {
        response.statusCode = 400;
        response.end('[]');
      }
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** The scaffold's MCP server, as the line it prints says to connect to it. */
interface AgentServer {
  readonly url: string;
  readonly token: string;
}

/** One JSON-RPC call to the scaffold's MCP server, returning `structuredContent`. */
async function callTool({ url, token }: AgentServer, name: string, args: object): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args }
    })
  });
  const reply = (await response.json()) as {
    result?: {
      structuredContent?: Record<string, unknown>;
      isError?: boolean;
      content?: unknown;
    };
    error?: { message: string };
  };
  if (reply.error !== undefined || reply.result === undefined || reply.result.isError === true) {
    throw new Error(`${name} failed over MCP: ${JSON.stringify(reply.error ?? reply.result)}`);
  }
  return reply.result.structuredContent ?? {};
}

/** Stops the launch and everything it started, on any platform. */
function stopTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) {
    return;
  }
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        stdio: 'ignore'
      });
    } else {
      process.kill(-child.pid, 'SIGTERM');
    }
  } catch {
    child.kill();
  }
}

/**
 * Presses Save in the save dialog on screen, from outside the
 * application, as a person's Return key would. It is called again until
 * the dialog has answered, so a dialog that is not up yet is no failure
 * here, and the last thing it said is there to report.
 */
function pressSave(): string {
  const run = (command: string, args: readonly string[]): string => {
    try {
      return execFileSync(command, args, {
        encoding: 'utf8',
        timeout: 15_000,
        stdio: ['ignore', 'pipe', 'pipe']
      }).trim();
    } catch (error) {
      const { stderr, message } = error as { stderr?: string; message: string };
      return `${command}: ${stderr?.trim() || message}`;
    }
  };
  if (process.platform === 'darwin') {
    return run('osascript', ['-e', 'tell application "System Events" to key code 36']);
  }
  if (process.platform === 'win32') {
    // The dialog's own Save button, by its number (IDOK), so nothing has to have the focus.
    const script = `
      Add-Type -Namespace Gesso -Name User -MemberDefinition @'
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowW(string kind, string title);
        [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr window, uint message, IntPtr wide, IntPtr low);
'@
      $dialog = [Gesso.User]::FindWindowW('#32770', 'Save As')
      if ($dialog -eq [IntPtr]::Zero) { 'no dialog is open' }
      else { 'pressed ' + [Gesso.User]::PostMessageW($dialog, 0x111, [IntPtr]1, [IntPtr]0) }`;
    return run('powershell', ['-NoProfile', '-NonInteractive', '-Command', script]);
  }
  // Xvfb has no window manager to give a new window the keyboard.
  return run('xdotool', ['search', '--onlyvisible', '--name', '^Save', 'windowfocus', '--sync', 'key', 'Return']);
}

/**
 * The processes the system's webview runs this person's pages in. A page
 * that is killed is one of those that were not here before the launch.
 */
function pageProcesses(): number[] {
  const list =
    process.platform === 'win32'
      ? execFileSync(
          'powershell',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            `Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object CommandLine -Match '--type=renderer' | ForEach-Object ProcessId`
          ],
          { encoding: 'utf8' }
        )
      : // Prints nothing, and fails, when there are none.
        execFileSync(
          'sh',
          ['-c', "ps -U $(id -u) -o pid= -o command= | grep -E '[W]ebKitWebProcess|[W]ebKit.WebContent' || true"],
          {
            encoding: 'utf8'
          }
        );
  return list
    .split(/\r?\n/)
    .map(line => Number.parseInt(line, 10))
    .filter(Number.isInteger);
}

/** Runs a command to press something with, and says what it said. */
function press(command: string, args: readonly string[]): string {
  try {
    return execFileSync(command, args, { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (error) {
    const { stderr, message } = error as { stderr?: string; message: string };
    return `${command}: ${stderr?.trim() || message}`;
  }
}

/** Presses `SHORTCUT`, as keys for whatever application is in front. */
function pressShortcut(): string {
  if (process.platform === 'darwin') {
    const keys = 'key code 5 using {control down, option down, shift down}';
    return press('osascript', ['-e', `tell application "System Events" to ${keys}`]);
  }
  if (process.platform === 'win32') {
    const script = `
      Add-Type -Namespace Gesso -Name Keys -MemberDefinition @'
        [DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
'@
      $keys = 0x11, 0x12, 0x10, 0x47
      foreach ($key in $keys) { [Gesso.Keys]::keybd_event($key, 0, 0, [UIntPtr]::Zero) }
      [array]::Reverse($keys)
      foreach ($key in $keys) { [Gesso.Keys]::keybd_event($key, 0, 2, [UIntPtr]::Zero) }`;
    return press('powershell', ['-NoProfile', '-NonInteractive', '-Command', script]);
  }
  return press('xdotool', ['key', 'ctrl+alt+shift+g']);
}

/** Something to show the tray in: Linux has a panel for it, which Xvfb does not. */
interface TrayHost {
  /** Chooses an item of the tray's menu, as a person does. Says what came of it. */
  choose(label: (typeof TRAY)[number], pid: number): Promise<string>;
  stop(): void;
}

async function startTrayHost(): Promise<TrayHost> {
  if (process.platform === 'darwin') {
    return {
      // An application's status items are its second menu bar.
      choose: async (label, pid) =>
        press('osascript', [
          ...['-e', 'tell application "System Events"'],
          ...['-e', `tell menu bar item 1 of menu bar 2 of (first process whose unix id is ${pid})`],
          ...['-e', 'ignoring application responses', '-e', 'click', '-e', 'end ignoring', '-e', 'delay 1'],
          ...['-e', `click menu item "${label}" of menu 1`, '-e', 'end tell', '-e', 'end tell']
        ]),
      stop: () => {}
    };
  }
  if (process.platform === 'win32') {
    return {
      // The icon's click is a message to the window Electrobun keeps for it.
      // The menu that opens is clicked with the pointer, where it says its item is.
      choose: async label =>
        press('powershell', [
          ...['-NoProfile', '-NonInteractive', '-Command'],
          `
      Add-Type -TypeDefinition @'
        using System;
        using System.Runtime.InteropServices;
        public static class Tray {
          public struct Rect { public int Left, Top, Right, Bottom; }
          [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowExW(IntPtr parent, IntPtr after, string kind, string title);
          [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr window, uint message, IntPtr wide, IntPtr low);
          [DllImport("user32.dll")] public static extern IntPtr SendMessageW(IntPtr window, uint message, IntPtr wide, IntPtr low);
          [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
          [DllImport("user32.dll")] public static extern bool GetMenuItemRect(IntPtr window, IntPtr menu, uint item, out Rect rect);
          [DllImport("user32.dll")] public static extern bool GetMenuInfo(IntPtr menu, int[] info);
          [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
          [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint x, uint y, uint data, UIntPtr extra);
        }
'@
      $none = [IntPtr]::Zero
      $tray = [Tray]::FindWindowExW([IntPtr](-3), $none, 'TrayWindowClass', 'TrayWindow')
      if ($tray -eq $none) { 'there is no tray icon'; exit }
      [void][Tray]::SetCursorPos(500, 500)
      if (-not [Tray]::PostMessageW($tray, 0x464, [IntPtr]1, [IntPtr]0x205)) { 'the icon could not be clicked'; exit }
      for ($wait = 0; $wait -lt 50; $wait++) {
        Start-Sleep -Milliseconds 100
        $menu = [Tray]::FindWindowExW($none, $none, '#32768', $null)
        if ($menu -ne $none -and [Tray]::IsWindowVisible($menu)) { break }
      }
      if ($wait -eq 50) { 'no menu opened'; exit }
      Start-Sleep -Milliseconds 300
      $rect = New-Object Tray+Rect
      $items = [Tray]::SendMessageW($menu, 0x1E1, $none, $none)
      if (-not [Tray]::GetMenuItemRect($none, $items, ${TRAY.indexOf(label)}, [ref]$rect)) { "the menu $items does not say where its item is"; exit }
      $info = [int[]](40, 0x10, 0, 0, 0, 0, 0, 0, 0, 0)
      [void][Tray]::GetMenuInfo($items, $info)
      $x = [int](($rect.Left + $rect.Right) / 2)
      $y = [int](($rect.Top + $rect.Bottom) / 2)
      [void][Tray]::SetCursorPos($x, $y)
      Start-Sleep -Milliseconds 300
      [Tray]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 50
      [Tray]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 300
      $open = [Tray]::IsWindowVisible($menu)
      "clicked at $x, $y; the menu is still open: $open; its style is $($info[2])"`
        ]),
      stop: () => {}
    };
  }
  const host = spawn('python3', [join(import.meta.dirname, 'trayHost.py')], { stdio: ['pipe', 'pipe', 'inherit'] });
  const said: string[] = [];
  let hear = (): void => {};
  host.stdout.setEncoding('utf8').on('data', (text: string) => {
    said.push(...text.split('\n').filter(line => line !== ''));
    hear();
  });
  const next = async (): Promise<string> => {
    if (said.length === 0) {
      await Promise.race([
        new Promise<void>(resolve => (hear = resolve)),
        new Promise((_, reject) => setTimeout(() => reject(new Error('The tray host said nothing.')), 10_000))
      ]);
    }
    return said.shift()!;
  };
  if ((await next()) !== 'ready') {
    throw new Error('The tray host did not start.');
  }
  return {
    choose: label => {
      host.stdin.write(`choose ${label}\n`);
      return next();
    },
    stop: () => void host.kill()
  };
}

export interface LaunchOptions {
  /** Where to write each window's picture, at the end and on a failure. */
  shotsDir?: string;
}

/**
 * Writes the probe into a scaffolded project, rebuilds its window,
 * launches it with `hutch electrobun dev`, and runs the checks above.
 */
export async function checkDesktopLaunch(app: string, hutch: string, options: LaunchOptions = {}): Promise<void> {
  const pages = new Pages();
  const server = await startServer(pages);
  const port = (server.address() as AddressInfo).port;
  let launch: ChildProcess | undefined;
  let trayHost: TrayHost | undefined;
  let output = '';
  // By its real name, and compared by it: a Mac's temporary folder is reached through a link.
  const saves = realpathSync.native(mkdtempSync(join(tmpdir(), 'gesso-saves-')));
  const findings: string[] = [];

  const saveShots = async (when: string): Promise<void> => {
    if (options.shotsDir === undefined || pages.order.length === 0) {
      return;
    }
    const before = pages.shots.length;
    pages.order.forEach((_, i) => pages.send(i + 1, { shot: `${when}-window-${i + 1}` }));
    await waitFor(
      'the windows to send their pictures',
      async () => (pages.shots.length - before >= pages.order.length ? true : undefined),
      5_000
    ).catch(() => undefined);
    mkdirSync(options.shotsDir, { recursive: true });
    for (const shot of pages.shots.slice(before)) {
      writeFileSync(join(options.shotsDir, `${shot.name}.png`), shot.png);
    }
    console.log(`  ${pages.shots.length - before} picture(s) written to ${options.shotsDir}`);
  };

  try {
    console.log(`opening a window (the page reports to 127.0.0.1:${port})…`);
    writeFileSync(join(app, 'src', 'view', 'launchProbe.ts'), probeSource(port));
    const mainPath = join(app, 'src', 'view', 'main.ts');
    writeFileSync(
      mainPath,
      `import './launchProbe';\n${readFileSync(mainPath, 'utf8')}\nObject.assign(globalThis, { gessoLaunchBridge: bridge });\n`
    );
    const processPath = join(app, 'src', 'main', 'index.ts');
    const processSource = readFileSync(processPath, 'utf8');
    const made = /new BrowserWindow\(\{[\s\S]*?\n    \}\);\r?\n/.exec(processSource);
    if (made === null) {
      throw new Error(`${processPath} no longer makes its window where this check looks for it.`);
    }
    const after = made.index + made[0].length;
    const ending = 'process.exit(0);';
    if (!processSource.includes(ending)) {
      throw new Error(`${processPath} no longer ends with its last window where this check looks for it.`);
    }
    writeFileSync(
      processPath,
      "import { followDisplayRate } from 'gesso-electrobun/desktop';\n" +
        processSource.slice(0, after) +
        windowProbeSource(port) +
        // With a tray to come back from, it stays.
        processSource.slice(after).replace(ending, `if (!tray.shown) ${ending}`) +
        trayProbeSource()
    );
    const configPath = join(app, 'electrobun.config.ts');
    writeFileSync(
      configPath,
      readFileSync(configPath, 'utf8').replace(
        /export default \{/,
        'export default {\n  runtime: { exitOnLastWindowClosed: false },'
      )
    );
    // As `hutch run dev` builds it.
    execFileSync(hutch, ['pm', 'exec', '--', 'vite', 'build', '--mode', 'development', '--logLevel', 'warn'], {
      cwd: app,
      stdio: 'inherit'
    });

    const echo = (chunk: Buffer): void => {
      const text = chunk.toString();
      output += text;
      for (const line of text.split(/\r?\n/)) {
        if (line.trim() !== '') console.log(`  │ ${line}`);
      }
    };
    const others = new Set(pageProcesses());
    let exited: Promise<never>;
    const start = (): void => {
      // `hutch run start` without its first three steps, which have run.
      // Its own process group on POSIX, so the launcher and the app it
      // starts stop together; `taskkill /T` does the same on Windows.
      launch = spawn(hutch, ['electrobun', 'dev'], {
        cwd: app,
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32'
      });
      launch.stdout!.on('data', echo);
      launch.stderr!.on('data', echo);
      exited = new Promise<never>((_, reject) =>
        launch!.on('exit', code =>
          reject(new Error(`hutch electrobun dev exited with ${code} before the check ended.`))
        )
      );
      exited.catch(() => undefined);
    };
    trayHost = await startTrayHost();
    const race = <T>(promise: Promise<T>): Promise<T> => Promise.race([promise, exited]);
    start();

    // The first launch builds the native side and unpacks the runtime,
    // which on a fresh runner is most of a minute.
    const first = await race(
      waitFor(
        'the first window to show its controls',
        async () => {
          const page = pages.window(1);
          return page !== undefined && CONTROLS.every(c => page.mirror?.controls.includes(c)) ? page : undefined;
        },
        180_000
      )
    ).catch(error => {
      if (pages.order.length === 0 && output.includes(PROBE_TAG)) {
        throw new Error(
          'The page loaded and its probe ran, but it never reached the check over HTTP, so nothing below could be asked. ' +
            'Its own lines above say what it saw.'
        );
      }
      const page = pages.window(1);
      if (page !== undefined) {
        throw new Error(
          `The window reported, but its screen never offered ${CONTROLS.join(', ')}. ` +
            `Worker: ${page.worker}. Mirror: ${JSON.stringify(page.mirror)}. Errors: ${page.errors.join(' | ') || 'none'}.`
        );
      }
      throw error;
    });
    if (first.worker !== 'module') {
      throw new Error(`The render worker was ${first.worker}, not a module worker.`);
    }
    findings.push('a module worker loads from the page');
    console.log(`  window 1: ${first.agent}`);
    console.log(`  window 1 offers ${first.mirror!.controls.join(', ')}`);

    const painted = await race(
      waitFor(
        'window 1 to paint something',
        async () => {
          const page = pages.window(1)!;
          return page.picture !== null && page.picture.colours > 1 ? page : undefined;
        },
        15_000
      )
    ).catch(() => {
      const page = pages.window(1)!;
      throw new Error(
        `Window 1's canvas holds ${page.picture?.colours ?? 'no'} colour(s), so nothing was painted where a person would see it. ` +
          `Canvas ownership: ${page.ownership}.`
      );
    });
    if (painted.ownership !== 'worker') {
      throw new Error(`Window 1's canvas is drawn on the ${painted.ownership}, not by the render worker.`);
    }
    findings.push('the render worker owns the canvas and paints it');
    console.log(`  window 1 painted ${painted.picture!.width}×${painted.picture!.height}, drawn by the worker`);

    // The scaffold asks for nothing: `createDesktopApp` lets go of WebKit's limit by itself. The rate is reported and
    // not judged, since a runner's display is a virtual one at 60.
    const webKit = process.platform !== 'win32';
    await race(
      waitFor(
        'the window to follow its display',
        async () => (pages.window(1)!.rate !== null && pages.frame?.following === (webKit ? 1 : 0) ? true : undefined),
        20_000
      )
    ).catch(() => {
      throw new Error(`Asked how many web views follow their display, window 1 said ${pages.frame?.following}.`);
    });
    if (output.includes('Windows may draw at 60')) {
      throw new Error('The scaffold said its windows may not follow their display; the line is above.');
    }
    if (webKit) findings.push("WebKit's 60-a-second limit is off");
    console.log(`  window 1 draws ${pages.window(1)!.rate} frames a second`);

    // TEMPORARY
    const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));
    const dark0 = (await callTool(
      (() => {
        const line = /(http:\/\/127\.0\.0\.1:\d+\/mcp) --header "Authorization: Bearer ([\w-]+)"/.exec(output)!;
        return { url: line[1]!, token: line[2]! };
      })(),
      'counter_increment',
      { by: 0 }
    ).catch(error => ({ error: String(error) }))) as object;
    console.log('  COMPARE state', JSON.stringify(dark0));
    await pause(2_000);
    pages.send(1, { mark: 'start' });
    await pause(1_000);
    pages.send(1, { compare: 'start' });
    pages.send(1, { squeeze: '120px' });
    await pause(1_500);
    pages.send(1, { squeeze: '' });
    await pause(1_500);
    pages.send(1, { compare: 'start' });
    await pause(1_500);
    pages.send(1, { compare: 'start' });
    pages.send(1, { mark: 'squeezed' });
    await pause(1_000);
    const { tall } = pages.window(1)!;
    const devtoolsKey: Order = { key: { key: 'D', code: 'KeyD', altKey: true, shiftKey: true } };
    pages.send(1, devtoolsKey);
    const panel = await race(
      waitFor(
        'the devtools to open in window 1 with its tree',
        async () => {
          const { devtools, tall: left } = pages.window(1)!;
          // By its own name, which a minified build would not have. A pixel either way: a webview rounds the canvas's box.
          return devtools?.text.includes('<Switch>') === true && Math.abs(tall - devtools.height - left) < 1
            ? devtools
            : undefined;
        },
        15_000
      )
    ).catch(() => {
      const { devtools, tall: left, errors } = pages.window(1)!;
      throw new Error(
        `The devtools did not open beside the application. The canvas was ${tall} tall and is ${left}. ` +
          `The panel: ${JSON.stringify(devtools)}. Errors: ${errors.join(' | ') || 'none'}.`
      );
    });
    console.log(`  the devtools opened in window 1, ${panel.height} of its ${tall} pixels`);
    pages.send(1, devtoolsKey);
    await race(
      waitFor(
        'the devtools to close and give the room back',
        async () => {
          const page = pages.window(1)!;
          return page.devtools === null && Math.abs(page.tall - tall) < 1 ? true : undefined;
        },
        10_000
      )
    );
    // The canvas is drawn again at its size before anything below compares pictures.
    await new Promise(resolve => setTimeout(resolve, 1_000));
    findings.push('the devtools open in the window');
    pages.send(1, { compare: 'start' });
    pages.send(1, { compare: 'squeezed' });
    await pause(1_000);

    const line = /(http:\/\/127\.0\.0\.1:\d+\/mcp) --header "Authorization: Bearer ([\w-]+)"/.exec(output);
    if (line === null) {
      throw new Error('The main process never printed the line an agent connects with.');
    }
    const agent: AgentServer = { url: line[1]!, token: line[2]! };
    // Any program on the machine can reach the port, so one without the token gets nothing.
    const stranger = await fetch(agent.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })
    });
    if (stranger.status !== 401) {
      throw new Error(`The agent server answered a request with no token: ${stranger.status}.`);
    }
    findings.push('an agent without the token is refused');
    const changes = async (n: number, from: string, what: string): Promise<string> =>
      race(
        waitFor(
          what,
          async () => {
            const hash = pages.window(n)?.picture?.hash;
            return hash !== undefined && hash !== from ? hash : undefined;
          },
          10_000
        )
      );

    let hash = pages.window(1)!.picture!.hash;
    const incremented = await callTool(agent, 'counter_increment', {
      by: 1
    });
    hash = await changes(1, hash, 'window 1 to repaint after counter_increment over MCP');
    findings.push('a channel replicates from the main process');
    console.log(`  counter_increment over MCP answered ${JSON.stringify(incremented)} and window 1 repainted`);

    pages.send(1, { press: 'Count' });
    const counted = await race(
      waitFor(
        'a press on Count to reach the main process',
        async () => {
          const view = await callTool(agent, 'counter_view', {});
          return view.count === 2 ? view : undefined;
        },
        10_000
      )
    ).catch(() => {
      throw new Error(
        `A press on Count did not move the count. The press: ${JSON.stringify(pages.window(1)!.presses)}.`
      );
    });
    hash = await changes(1, hash, 'window 1 to repaint after the press');
    findings.push('a press crosses to the main process and the window repaints');
    console.log(`  a press on Count moved the main process to ${JSON.stringify(counted)} and window 1 repainted`);

    pages.send(1, { press: 'New window' });
    const second = await race(
      waitFor(
        'a second window to show its controls and paint',
        async () => {
          const page = pages.window(2);
          return page !== undefined &&
            CONTROLS.every(c => page.mirror?.controls.includes(c)) &&
            (page.picture?.colours ?? 0) > 1
            ? page
            : undefined;
        },
        30_000
      )
    );
    if (second.ownership !== 'worker') {
      throw new Error(`Window 2's canvas is drawn on the ${second.ownership}, not by the render worker.`);
    }
    findings.push('a second window opens and paints');
    // Window 1 repaints too ("2 windows, one source"); wait for it to
    // settle before comparing, and only report the comparison.
    hash = await changes(1, hash, 'window 1 to show the second window').catch(() => hash);
    await new Promise(resolve => setTimeout(resolve, 1_000));
    const same = pages.window(1)!.picture?.hash === pages.window(2)!.picture?.hash;
    console.log(
      `  a press on New window opened window 2; the two pictures are ${same ? 'identical' : 'not identical (reported, not judged)'}`
    );

    const hashes = [pages.window(1)!.picture!.hash, pages.window(2)!.picture!.hash];
    // The opposite of what it holds: the scaffold starts from the
    // desktop's own appearance, so on a light runner `false` changes nothing.
    const dark = (await callTool(agent, 'counter_view', {})).dark !== true;
    const flip = `counter_setDark(${dark})`;
    await callTool(agent, 'counter_setDark', { dark });
    await changes(1, hashes[0]!, `window 1 to repaint after ${flip}`);
    await changes(2, hashes[1]!, `window 2 to repaint after ${flip}`);
    findings.push('the appearance is pushed to every window');
    console.log(`  ${flip} over MCP repainted both windows`);

    const errors = pages.order.flatMap((id, i) => pages.latest.get(id)!.errors.map(e => `window ${i + 1}: ${e}`));
    if (errors.length > 0) {
      throw new Error(`The windows logged errors:\n    ${errors.join('\n    ')}`);
    }

    // Reported, not judged: nothing here knows what the runner's
    // appearance is, and a missing GPU on a virtual machine says
    // nothing about the engine.
    console.log(
      `  prefers-color-scheme in the webview: ${first.scheme}; navigator.gpu: ${first.gpu ? 'present' : 'absent'}`
    );
    await saveShots('passed');

    // A name with what a shell, a url and GVariant's text would each trip on.
    const save = { name: "Q3 – Ana's orders.txt", startIn: saves, text: 'saved from the page, é\n' };
    const target = join(saves, save.name);
    let pressed = '';
    pages.send(1, { save });
    const saved = await race(
      waitFor(
        'the save dialog to be answered',
        async () => {
          const answer = pages.window(1)!.saved;
          if (answer === null) {
            // A dialog takes a moment to be ready for a key, and one on its way needs none.
            await new Promise(resolve => setTimeout(resolve, 1_500));
            if (pages.window(1)!.saved === null) pressed = pressSave();
          }
          return answer ?? undefined;
        },
        60_000
      )
    ).catch(error => {
      throw new Error(`${(error as Error).message} The last press of Save said: ${pressed || 'nothing'}`);
    });
    const at = saved.path !== null && existsSync(saved.path) ? realpathSync.native(saved.path) : null;
    if (saved.outcome !== 'ok' || at !== target) {
      throw new Error(`Saving ${target} answered ${JSON.stringify(saved)}.`);
    }
    if (readFileSync(at, 'utf8') !== save.text) {
      throw new Error(`${target} does not hold what the page saved.`);
    }
    findings.push("a page saves a file through the system's save dialog");
    console.log(`  the save dialog wrote ${target}`);

    // Closed by itself, so the window is gone after it.
    if (pages.window(1)!.mirror?.text.includes('2 windows') !== true) {
      throw new Error(`Window 1 does not say there are two windows: ${pages.window(1)!.mirror?.text}`);
    }
    pages.closing = 2;
    await race(
      waitFor(
        'window 1 to say it is the only one, after window 2 was closed natively',
        async () => (pages.window(1)!.mirror?.text.includes('One window') === true ? true : undefined),
        15_000
      )
    );
    pages.closing = null;
    findings.push('a window closed natively is forgotten');
    console.log('  window 2 was closed natively, and window 1 says "One window"');

    // A page's process ended from outside, as the system ends one for its
    // memory. The next one has to be where this one was, and look the same.
    const route = '/left/here?at=1';
    const isBack = async (): Promise<PageState | undefined> => {
      const page = pages.latest.get(pages.order.at(-1)!)!;
      return page.id !== lost && page.picture?.hash === drawn && page.href.includes(encodeURIComponent(route))
        ? page
        : undefined;
    };
    const backAs = (): string => {
      const page = pages.latest.get(pages.order.at(-1)!)!;
      return page.id === lost
        ? 'No new page has reported.'
        : `The new page is at ${page.href}, and drew ${JSON.stringify(page.picture)} where ${drawn} was.`;
    };
    pages.send(1, { route });
    await new Promise(resolve => setTimeout(resolve, 1_000));
    let lost = pages.order[0]!;
    let drawn = pages.window(1)!.picture!.hash;
    const refused: string[] = [];
    const killed = pageProcesses()
      .filter(pid => !others.has(pid))
      .filter(pid => {
        try {
          return process.kill(pid, 'SIGKILL');
        } catch (error) {
          refused.push(`${pid}: ${(error as Error).message}`);
          return false;
        }
      });
    if (killed.length === 0) {
      throw new Error(`The window's page has no process this check could end. ${refused.join(', ')}`);
    }
    const back = await race(waitFor("window 1's page to be loaded again", isBack, 60_000)).catch(() => {
      throw new Error(`Window 1's page was killed, and did not come back as it was. ${backAs()}`);
    });
    findings.push('a page that dies is loaded again where it was');
    console.log(`  window 1's page was killed (${killed.join(', ')}); a new one drew the same at ${back.href}`);

    const put: Frame = { x: 140, y: 150, width: 520, height: 430 };
    const isPut = async (): Promise<true | undefined> =>
      JSON.stringify(pages.frame, ['x', 'y', 'width', 'height']) === JSON.stringify(put) ? true : undefined;
    const from = pages.frame;
    pages.putFirst = put;
    await race(waitFor('window 1 to move', isPut, 10_000)).catch(() => {
      throw new Error(`Window 1, put at ${JSON.stringify(put)}, says it is at ${JSON.stringify(pages.frame)}.`);
    });
    // The move is written down once the window has held still.
    await new Promise(resolve => setTimeout(resolve, 1_000));
    lost = pages.order.at(-1)!;
    drawn = pages.latest.get(lost)!.picture!.hash;
    const { pid } = pages.frame!;
    const crashed = new Promise(resolve => launch!.once('exit', resolve));
    process.kill(pid, 'SIGKILL');
    await crashed;
    pages.stopped = pages.frame!.run;
    pages.frame = undefined;
    pages.putFirst = null;
    console.log(
      `  window 1 was moved from ${JSON.stringify(from)} to ${JSON.stringify(put)}, and the main process (${pid}) killed; launching again…`
    );
    start();
    await race(waitFor('the window to open where it was left', isPut, 60_000)).catch(() => {
      throw new Error(`Left at ${JSON.stringify(put)}, the window opened at ${JSON.stringify(pages.frame)}.`);
    });
    findings.push('a window opens where it was left');
    console.log(`  launched again, window 1 opened at ${JSON.stringify(pages.frame)}`);
    // The appearance is the desktop's again, which the scaffold does not keep. The first call can go down the
    // connection to the run that was killed, and fail.
    await race(
      waitFor(
        'an agent to be answered after the crash',
        () => callTool(agent, 'counter_setDark', { dark }).catch(() => undefined),
        10_000
      )
    );
    await race(waitFor('the window to be restored after the crash', isBack, 30_000)).catch(() => {
      throw new Error(`The application was killed, and did not come back as it was. ${backAs()}`);
    });
    findings.push('an application that crashed comes back with its windows and its state');
    console.log('  and drew the same as before the crash, at the route it was at');

    const trayLines = output.split(/\r?\n/).filter(text => text.startsWith(TRAY_TAG));
    if (trayLines.length === 0) {
      throw new Error('The main process has no tray and no shortcut: see its own lines above.');
    }
    const tray = JSON.parse(trayLines.at(-1)!.slice(TRAY_TAG.length)) as { pid: number; shown: boolean };
    if (!tray.shown) {
      throw new Error('The tray says that nothing shows it.');
    }
    const reach = async (count: number, what: string, act: () => string | Promise<string>): Promise<void> => {
      const said = await act();
      await race(
        waitFor(
          what,
          async () => ((await callTool(agent, 'counter_view', {})).count === count ? true : undefined),
          10_000
        )
      ).catch(async () => {
        const { count: now } = await callTool(agent, 'counter_view', {});
        throw new Error(`Timed out waiting for ${what}. The count is ${now}, not ${count}. Pressing it said: ${said}`);
      });
    };
    const had = Number((await callTool(agent, 'counter_view', {})).count);
    await reach(had + 100, 'the shortcut to reach the main process', pressShortcut);
    findings.push('a global shortcut reaches the main process');
    console.log(`  ${SHORTCUT}, pressed from outside, reached the main process`);

    const host = trayHost!;
    await reach(had + 110, "the tray's Add ten to reach the main process", () => host.choose('Add ten', tray.pid));
    // Again, because the menu was replaced: its last item says the count.
    await reach(had + 120, "the new menu's Add ten to reach the main process", () => host.choose('Add ten', tray.pid));
    findings.push("an item of the tray's menu reaches the main process");
    console.log("  Add ten, chosen from the tray's menu, reached the main process twice");

    const before = pages.order.length;
    pages.closing = 1;
    await new Promise(resolve => setTimeout(resolve, 3_000));
    const alone = await race(callTool(agent, 'counter_view', {}));
    const opened = await host.choose('Open', tray.pid);
    await race(
      waitFor(
        "a window opened from the tray's menu",
        async () => (CONTROLS.every(c => pages.window(before + 1)?.mirror?.controls.includes(c)) ? true : undefined),
        30_000
      )
    ).catch(error => {
      throw new Error(`${(error as Error).message} Choosing Open said: ${opened}`);
    });
    findings.push('an application with no window left is opened again from its tray');
    console.log(`  with no window open it answered ${JSON.stringify(alone)}, and Open in the tray opened one`);

    const { session } = pages.frame!;
    const quit = new Promise<true>(resolve => launch!.once('exit', () => resolve(true)));
    await host.choose('Quit', tray.pid);
    await waitFor('the application to quit from its tray', () => Promise.race([quit, undefined]), 20_000);
    const left = readFileSync(session, 'utf8');
    if (left !== '{}') {
      throw new Error(`The application quit, and still left something to restore: ${left}`);
    }
    findings.push('one that quit leaves nothing to restore');
    console.log(`\ndesktop launch ok on ${process.platform}: ${findings.join('; ')}.`);
  } catch (error) {
    if (findings.length > 0) {
      console.log(`  before the failure: ${findings.join('; ')}`);
    }
    await saveShots('failed').catch(() => undefined);
    throw error;
  } finally {
    if (launch !== undefined) {
      stopTree(launch);
    }
    trayHost?.stop();
    server.close();
    rmSync(saves, { recursive: true, force: true });
  }
}
