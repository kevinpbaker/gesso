/**
 * Driving headless Chrome over the DevTools protocol.
 *
 * Extracted from `check-webgpu-parity.ts` when a second and a third
 * script needed the same launcher. The reason it is the DevTools
 * protocol and not a browser-automation library is the one that script
 * gives: `--dump-dom` serialises the page under a virtual time budget
 * that the GPU process's adapter request does not honour, and Node has
 * a `WebSocket` built in, so the dependency buys nothing.
 *
 * Set `CHROME_BIN` to choose the binary.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME_CANDIDATES = [
  'google-chrome-stable',
  'google-chrome',
  'chromium',
  'chromium-browser',
  'chrome',
  // macOS keeps its browsers in app bundles, off the PATH.
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium'
];

/** The flags that make WebGPU work without a display: Dawn on Vulkan on SwiftShader. */
export const WEBGPU_FLAGS = [
  '--enable-unsafe-webgpu',
  '--enable-features=Vulkan',
  '--use-angle=vulkan',
  '--use-vulkan=swiftshader',
  '--ignore-gpu-blocklist'
];

export function findChrome(): string {
  const candidates = process.env.CHROME_BIN ? [process.env.CHROME_BIN] : CHROME_CANDIDATES;
  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ['--version'], { stdio: 'ignore' });
      return candidate;
    } catch {
      // try the next name
    }
  }
  throw new Error(`No Chrome binary found. Tried: ${candidates.join(', ')}. Set CHROME_BIN.`);
}

export async function waitFor<T>(what: string, probe: () => Promise<T | undefined>, timeoutMs: number): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const result = await probe();
      if (result !== undefined) {
        return result;
      }
    } catch {
      // not yet
    }
    await sleep(250);
  }
  throw new Error(`Timed out after ${timeoutMs} ms waiting for ${what}.`);
}

/** A minimal DevTools client: send a command, await its reply. */
export class DevTools {
  private nextId = 1;
  private readonly pending = new Map<number, (result: unknown) => void>();
  private readonly socket: WebSocket;
  /** The page's workers, by session, once \`attachWorkers\` has asked for them. */
  private readonly workers: { sessionId: string; name: string }[] = [];

  constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener('message', event => {
      const message = JSON.parse(String(event.data)) as {
        id?: number;
        result?: unknown;
        error?: { message: string };
        method?: string;
        params?: { sessionId: string; targetInfo: { type: string; title: string } };
      };
      if (message.method === 'Target.attachedToTarget' && message.params?.targetInfo.type === 'worker') {
        this.workers.push({ sessionId: message.params.sessionId, name: message.params.targetInfo.title });
      }
      if (message.id !== undefined) {
        const resolve = this.pending.get(message.id);
        this.pending.delete(message.id);
        resolve?.(message.error !== undefined ? new Error(message.error.message) : message.result);
      }
    });
  }

  static async connect(url: string): Promise<DevTools> {
    const socket = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => resolve(), { once: true });
      socket.addEventListener('error', () => reject(new Error(`Could not connect to ${url}`)), { once: true });
    });
    return new DevTools(socket);
  }

  /**
   * Sends one command and awaits its reply.
   *
   * The timeout is not belt-and-braces: a `Runtime.evaluate` whose
   * execution context is torn down by a navigation mid-flight can go
   * unanswered forever, and without this the caller's own `waitFor`
   * never gets to time out either, because it is awaiting this promise.
   */
  send(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 15_000,
    /** A worker's session (\`attachWorkers\`), for a command to it rather than to the page. */
    sessionId?: string
  ): Promise<unknown> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`DevTools ${method} did not reply within ${timeoutMs} ms.`));
      }, timeoutMs);
      this.pending.set(id, result => {
        clearTimeout(timer);
        if (result instanceof Error) {
          reject(result);
        } else {
          resolve(result);
        }
      });
      this.socket.send(JSON.stringify({ id, method, params, ...(sessionId === undefined ? {} : { sessionId }) }));
    });
  }

  /**
   * Evaluates an expression and returns its value.
   *
   * `awaitPromise` matters for an async expression: without it the reply
   * carries the Promise itself and the value comes back undefined, which
   * reads exactly like a successful evaluation of nothing.
   */
  async evaluate<T>(expression: string, awaitPromise = false): Promise<T> {
    const reply = (await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise
    })) as {
      result: { value: T };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    };
    if (reply.exceptionDetails !== undefined) {
      const detail = reply.exceptionDetails;
      throw new Error(`Evaluation threw: ${detail.exception?.description ?? detail.text}`);
    }
    return reply.result.value;
  }

  /**
   * The session of the page's worker whose name is \`name\` (as \`new Worker\`
   * was given it), attached to on the first call; waits for it to start.
   */
  async workerSession(name: string, timeoutMs = 15_000): Promise<string> {
    if (this.workers.length === 0) {
      await this.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    }
    return await waitFor(
      `the worker ${name}`,
      async () => this.workers.findLast(worker => worker.name === name)?.sessionId,
      timeoutMs
    );
  }

  /** Evaluates an expression in a worker (\`workerSession\`) and returns its value. */
  async evaluateIn<T>(sessionId: string, expression: string): Promise<T> {
    const reply = (await this.send('Runtime.evaluate', { expression, returnByValue: true }, 15_000, sessionId)) as {
      result: { value: T };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    };
    if (reply.exceptionDetails !== undefined) {
      const detail = reply.exceptionDetails;
      throw new Error(`Evaluation threw: ${detail.exception?.description ?? detail.text}`);
    }
    return reply.result.value;
  }

  /** A base64 PNG of the viewport. */
  async screenshot(): Promise<string> {
    const reply = (await this.send('Page.captureScreenshot', { format: 'png', fromSurface: true })) as {
      data: string;
    };
    return reply.data;
  }

  /** One key, down then up, as a raw key event the platform adapter sees. */
  /** `modifiers` as the protocol counts them: Alt 1, Ctrl 2, Meta 4, Shift 8. */
  async pressKey(key: string, code: string, windowsVirtualKeyCode: number, modifiers = 0): Promise<void> {
    for (const type of ['keyDown', 'keyUp'] as const) {
      await this.send('Input.dispatchKeyEvent', {
        type,
        key,
        code,
        windowsVirtualKeyCode,
        nativeVirtualKeyCode: windowsVirtualKeyCode,
        modifiers
      });
    }
  }

  close(): void {
    this.socket.close();
  }
}

export interface BrowserOptions {
  /** The page to open. */
  readonly url: string;
  readonly devtoolsPort: number;
  readonly windowSize: readonly [number, number];
  /** Extra flags; pass `WEBGPU_FLAGS` when the page needs an adapter. */
  readonly flags?: readonly string[];
  readonly profileDir: string;
  /**
   * Run with a window (default false). Headless Chrome paces its frames
   * at 60 Hz from a timer, with no display behind them; a check of what
   * reaches the screen when needs the real one.
   */
  readonly headed?: boolean;
}

/**
 * Starts Chrome on `url` and returns the process with a client attached to its page.
 *
 * A start that never opens its DevTools endpoint is tried once more with a
 * fresh process. On a shared CI runner one cold start can take longer than
 * any sensible limit while the next is quick (v0.6.1's release failed twice
 * that way with nothing wrong), and a gate that fails on a slow runner
 * trains people to rerun gates until they pass. A browser that exits or
 * fails the same way twice still fails, with what it said.
 */
export async function openPage(
  chrome: string,
  options: BrowserOptions
): Promise<{ browser: ChildProcess; devtools: DevTools }> {
  try {
    return await launch(chrome, options);
  } catch (error) {
    if (!(error instanceof SlowStart)) throw error;
    console.warn(`${error.message.split('\n')[0]} Starting Chrome again.`);
    await error.exited;
    return await launch(chrome, options);
  }
}

/** Chrome was still running but had not opened its endpoint in time. */
class SlowStart extends Error {
  /** Settles once the killed process is gone and its port is free. */
  readonly exited: Promise<void>;

  constructor(message: string, exited: Promise<void>) {
    super(message);
    this.exited = exited;
  }
}

async function launch(chrome: string, options: BrowserOptions): Promise<{ browser: ChildProcess; devtools: DevTools }> {
  const browser = spawn(
    chrome,
    [
      ...(options.headed === true ? [] : ['--headless=new']),
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--window-size=${options.windowSize[0]},${options.windowSize[1]}`,
      `--user-data-dir=${options.profileDir}`,
      `--remote-debugging-port=${options.devtoolsPort}`,
      ...(options.flags ?? []),
      options.url
    ],
    // Its error output is kept, the last few kilobytes of it: a browser
    // that cannot start says why there and nowhere else, and without it a
    // failed launch was a 15 s timeout with no reason attached.
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
  let said = '';
  browser.stderr?.setEncoding('utf8');
  browser.stderr?.on('data', (chunk: string) => {
    said = (said + chunk).slice(-4000);
  });
  let exited: string | undefined;
  const gone = new Promise<void>(resolve =>
    browser.on('exit', (code, signal) => {
      exited = signal === null ? `exited with code ${code}` : `was killed by ${signal}`;
      resolve();
    })
  );

  const origin = new URL(options.url).origin;
  let target: { webSocketDebuggerUrl: string };
  try {
    target = await waitFor(
      'the DevTools endpoint',
      async () => {
        const targets = (await (await fetch(`http://localhost:${options.devtoolsPort}/json`)).json()) as {
          type: string;
          url: string;
          webSocketDebuggerUrl: string;
        }[];
        return targets.find(t => t.type === 'page' && t.url.startsWith(origin));
      },
      // A cold Chrome on a busy CI runner has taken longer than 15 s to open
      // its endpoint without anything being wrong (v0.6.1's first release run).
      45_000
    );
  } catch (error) {
    const stillRunning = exited === undefined;
    browser.kill();
    const message =
      `${error instanceof Error ? error.message : String(error)}` +
      (exited === undefined ? '' : ` Chrome ${exited}.`) +
      (said.trim() === '' ? '' : `\nChrome said:\n${said.trim()}`);
    throw stillRunning ? new SlowStart(message, gone) : new Error(message);
  }
  return { browser, devtools: await DevTools.connect(target.webSocketDebuggerUrl) };
}
