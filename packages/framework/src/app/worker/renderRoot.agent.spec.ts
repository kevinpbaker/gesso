import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { Box, Button, Column, Text, type CanvasHost } from 'gesso-core';
import { createComponent } from '../../createComponent';
import { describeChannel } from '../../channel/ChannelSchema';
import { defineChannel } from '../../channel/ChannelToken';
import { serveChannels, serve } from '../../channel/serveChannels';
import { resultText } from '../../agent/AgentSurface';
import { AGENT_PORT, remoteSurface, type AgentPortRequest } from '../../agent/remote';
import { portHandle } from '../../worker/WorkerPorts';
import { serveApplicationAgent } from '../../agent/app';
import * as agentTools from './agentTools';
import { RenderWorkerApp } from './renderRoot';
import type { ShellToRuntimeMessage } from './RenderWorkerProtocol';

function mockCanvas(): CanvasHost {
  const ctx = new Proxy({ measureText: (text: string) => ({ width: text.length * 7 }) } as Record<string, unknown>, {
    get: (target, key) => target[key as string] ?? vi.fn()
  });
  return { width: 400, height: 300, getContext: () => ctx as unknown as CanvasRenderingContext2D };
}

/** The worker global, as far as the render worker and the port handshake use it. */
function fakeGlobal() {
  const host = {
    onmessage: null as ((event: { data: unknown; ports?: readonly MessagePort[] }) => void) | null,
    postMessage: () => {},
    addEventListener: () => {}
  };
  return {
    host,
    send: (message: ShellToRuntimeMessage) => host.onmessage?.({ data: message }),
    /** What `portHandle(worker).open(key)` does from the shell, delivered to the fake global. */
    open: (key: string) =>
      portHandle({
        postMessage: (message, transfer) => host.onmessage?.({ data: message, ports: transfer as MessagePort[] })
      }).open(key)
  };
}

const Counter = defineChannel('counter', { view: { count: 0 }, commands: {} as { add(by: number): void } });
const Clock = defineChannel('clock', { view: { now: 0 }, commands: {} });
describeChannel(Counter, {
  view: { type: 'object', properties: { count: { type: 'number' } } },
  commands: { add: { parameters: ['by'], input: { type: 'object', properties: { by: { type: 'number' } } } } }
});

describe('the render worker, asked by an agent', () => {
  it('answers with the channels it feeds and the ones its application worker serves', async () => {
    const { host, send, open } = fakeGlobal();
    const count = new BehaviorSubject(0);

    // The application worker, as a port the shell hands over in `init`:
    // its global is the far end of a MessageChannel, serving `clock`.
    const appLink = new MessageChannel();
    const appGlobal = appLink.port2 as unknown as Parameters<typeof serveChannels>[1];
    serveChannels([serve(Clock, { view: { now: new BehaviorSubject(1234) } })], appGlobal);
    appLink.port2.start();

    new RenderWorkerApp(
      createComponent(() => Box({ width: 10, height: 10 })),
      host as never
    )
      .useChannel(Counter, {
        source: { view: { count }, commands: { add: (by: number) => count.next(count.value + by) } }
      })
      .useChannel(Clock);
    send({
      type: 'init',
      canvas: mockCanvas() as unknown as OffscreenCanvas,
      width: 400,
      height: 300,
      dpr: 1,
      appPort: appLink.port1
    });

    const agent = remoteSurface(open(AGENT_PORT));
    expect((await agent.tools()).map(tool => tool.name)).toEqual([
      'counter_view',
      'counter_add',
      'clock_view',
      'ui_snapshot',
      'ui_press',
      'ui_type',
      'ui_focus',
      'ui_key',
      'tokens_view',
      'ui_screenshot',
      'render_frame'
    ]);
    expect((await agent.call('counter_add', { by: 3 })).structuredContent).toEqual({ count: 3 });
    expect(count.value).toBe(3);
    expect((await agent.call('clock_view', {})).structuredContent).toEqual({ now: 1234 });

    // And the screen, read through the same port.
    const screen = await agent.call('ui_snapshot', {});
    expect(screen.isError).toBe(false);

    appLink.port1.close();
    appLink.port2.close();
  });

  it('ends each answer with the errors the app hit since the last call', async () => {
    const { host, send, open } = fakeGlobal();
    const app = new RenderWorkerApp(
      createComponent(() => Box({ width: 10, height: 10 })),
      host as never
    );
    send({ type: 'init', canvas: mockCanvas() as unknown as OffscreenCanvas, width: 400, height: 300, dpr: 1 });
    const agent = remoteSurface(open(AGENT_PORT));
    await agent.call('ui_snapshot', {});
    (app as unknown as { reportError(message: string, stack: string | undefined, source: string): void }).reportError(
      'Broke.',
      undefined,
      'uncaught'
    );
    const answer = await agent.call('ui_snapshot', {});
    expect(answer.content.at(-1)).toEqual({
      type: 'text',
      text: '(1 new error in the app since your last call: Broke.)'
    });
  });
});

describe("render_frame's modules", () => {
  it('loads a module the agent names the way the application said, with its path from the project root', async () => {
    const { host, send, open } = fakeGlobal();
    const asked: string[] = [];
    new RenderWorkerApp(
      createComponent(() => Box({ width: 10, height: 10 })),
      host as never
    ).loadModulesWith(async path => {
      asked.push(path);
      throw new Error('not served here');
    });
    send({ type: 'init', canvas: mockCanvas() as unknown as OffscreenCanvas, width: 400, height: 300, dpr: 1 });

    const agent = remoteSurface(open(AGENT_PORT));
    const result = await agent.call('render_frame', { module: 'mocks/Settings', width: 390 });

    expect(result.isError).toBe(true);
    expect(asked[0]).toBe('/mocks/Settings.tsx');
  });
});

describe('a question an agent has the person asked', () => {
  it('keeps the screen from every agent connected until it is answered, wherever it is shown', async () => {
    const { host, send, open } = fakeGlobal();
    const cleared = new BehaviorSubject(0);
    const pressed = new BehaviorSubject(0);
    const Notes = defineChannel('notes', { view: { cleared: 0 }, commands: {} as { clear(): void } });
    describeChannel(Notes, {
      view: { type: 'object', properties: { cleared: { type: 'number' } } },
      commands: { clear: { parameters: [], confirm: true, input: { type: 'object', properties: {} } } }
    });
    new RenderWorkerApp(
      createComponent(() => Column(Button({ text: 'Save', onClick: () => pressed.next(pressed.value + 1) }))),
      host as never
    ).useChannel(Notes, {
      source: { view: { cleared }, commands: { clear: () => cleared.next(cleared.value + 1) } }
    });
    send({ type: 'init', canvas: mockCanvas() as unknown as OffscreenCanvas, width: 400, height: 300, dpr: 1 });

    let answer: ((approved: boolean) => void) | undefined;
    const first = remoteSurface(open(AGENT_PORT), { confirm: () => new Promise(resolve => (answer = resolve)) });
    const second = remoteSurface(open(AGENT_PORT));
    const pending = first.call('notes_clear', {});
    await expect.poll(() => answer).toBeDefined();
    const press = () => second.call('ui_press', { role: 'button', name: 'Save' });
    expect(resultText(await press())).toContain('only the person can answer');
    expect(pressed.value).toBe(0);
    answer!(true);
    await pending;
    await press();
    expect([cleared.value, pressed.value]).toEqual([1, 1]);
  });
});

describe('an application whose code throws as it loads', () => {
  const init = { type: 'init', canvas: mockCanvas() as unknown as OffscreenCanvas, width: 400, height: 300, dpr: 1 };
  const text = (result: { content: readonly { type: string; text?: string }[] }) =>
    result.content.map(part => part.text ?? '').join('');

  it('tells an agent what it threw, not that it has not started, until it starts', async () => {
    const { host, send, open } = fakeGlobal();
    let broken = true;
    new RenderWorkerApp(
      createComponent(() => {
        if (broken) throw new ReferenceError('Each is not defined');
        return Box({ width: 10, height: 10 });
      }),
      host as never
    );
    send(init as ShellToRuntimeMessage);

    const agent = remoteSurface(open(AGENT_PORT));
    const failed = await agent.call('ui_snapshot', {});
    expect(failed.isError).toBe(true);
    expect(text(failed)).toMatch(
      /^The application threw as it started, so there is no screen: ReferenceError: Each is not defined\nat /
    );
    expect(text(failed)).toMatch(/Fix the code, save, and try again\.$/);

    broken = false;
    send(init as ShellToRuntimeMessage);
    const started = await agent.call('ui_snapshot', {});
    expect(started.isError).toBe(false);
    expect(text(started)).not.toContain('threw');
  });

  it('starts when a change fixes the code, the way the dev server swaps in a saved file', async () => {
    const { host, send, open } = fakeGlobal();
    const app = new RenderWorkerApp(
      createComponent(() => {
        throw new ReferenceError('Each is not defined');
      }),
      host as never
    );
    send(init as ShellToRuntimeMessage);
    const agent = remoteSurface(open(AGENT_PORT));
    expect(text(await agent.call('ui_snapshot', {}))).toContain('Each is not defined');

    app.reload(() => Column(Text({ text: 'Expenses' })));
    const started = await agent.call('ui_snapshot', {});
    expect(started.isError).toBe(false);
    expect(text(started)).toContain('Expenses');
  });

  it('says the screen is from before a change that threw, and stops once a change loads', async () => {
    const { host, send, open } = fakeGlobal();
    const app = new RenderWorkerApp(
      createComponent(() => Box({ width: 10, height: 10 })),
      host as never
    );
    send(init as ShellToRuntimeMessage);
    const agent = remoteSurface(open(AGENT_PORT));

    expect(() =>
      app.reload(() => {
        throw new TypeError('rows.map is not a function');
      })
    ).toThrow('rows.map is not a function');
    expect(text(await agent.call('ui_snapshot', {}))).toMatch(
      /^The last change to the code threw as it loaded, so this is the screen from before it: TypeError: rows\.map is not a function/
    );

    app.reload(() => Box({ width: 20, height: 10 }));
    expect(text(await agent.call('ui_snapshot', {}))).not.toContain('threw');
  });
});

/** A small seeded random: the same runs every time. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

/** How `RenderWorkerApp` gets its agent code, which a spec replaces to load slowly or not at all. */
interface AgentLoading {
  loadAgentTools: () => Promise<typeof import('./agentTools')>;
  agentParts(tools: typeof import('./agentTools')): Parameters<typeof serveApplicationAgent>[1];
}

describe("the agent's code, loaded when one connects", () => {
  function counting() {
    const { host, send, open } = fakeGlobal();
    const posted: { type: string; message?: string }[] = [];
    host.postMessage = ((message: { type: string }) => posted.push(message)) as never;
    const count = new BehaviorSubject(0);
    /** What each command was sent with, in the order they ran. */
    const ran: number[] = [];
    const app = new RenderWorkerApp(
      createComponent(() => Box({ width: 10, height: 10 })),
      host as never
    ).useChannel(Counter, {
      source: {
        view: { count },
        commands: {
          add: (by: number) => {
            ran.push(by);
            count.next(count.value + by);
          }
        }
      }
    });
    const start = () =>
      send({ type: 'init', canvas: mockCanvas() as unknown as OffscreenCanvas, width: 400, height: 300, dpr: 1 });
    start();
    return { app: app as unknown as AgentLoading, start, open, posted, ran };
  }

  /**
   * Every answer a port gives to `requests`, by id, once all are
   * answered. By id, because two commands in flight at once are each
   * answered when the view goes quiet, and which of them sees that first
   * is down to their timers, loaded or not.
   */
  function answersOf(port: MessagePort, requests: readonly AgentPortRequest[], at: (index: number) => Promise<void>) {
    return new Promise<unknown[]>(resolve => {
      const answers: { id: number }[] = [];
      port.onmessage = event => {
        if (typeof event.data.id !== 'number') return;
        answers.push(event.data);
        if (answers.length === requests.length) resolve(answers.sort((a, b) => a.id - b.id));
      };
      void (async () => {
        for (const [index, request] of requests.entries()) {
          await at(index);
          port.postMessage(request);
        }
      })();
    });
  }

  const turn = () => new Promise<void>(resolve => setTimeout(resolve, 0));

  it('is not loaded until an agent connects, and then once for each port', () => {
    const { app, start, open } = counting();
    const load = vi.fn(app.loadAgentTools);
    app.loadAgentTools = load;
    start();
    open('something else').close();
    expect(load).not.toHaveBeenCalled();
    open(AGENT_PORT);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('runs what arrives as it loads, in order, and answers it as a worker that had it from the start does', async () => {
    const next = random(17);
    for (let run = 0; run < 40; run++) {
      const requests = Array.from({ length: 1 + Math.floor(next() * 8) }, (_, index): AgentPortRequest => {
        const id = index + 1;
        const pick = next();
        if (pick < 0.2) return { id, op: 'tools' };
        if (pick < 0.35) return { id, op: 'resources' };
        if (pick < 0.5) return { id, op: 'read', uri: 'gesso://counter/view' };
        if (pick < 0.6) return { id, op: 'call', name: 'counter_fly', args: {} };
        return { id, op: 'call', name: 'counter_add', args: { by: 1 + Math.floor(next() * 9) } };
      });
      // Some before the load ends, some after: the load lands between two of them, or before or after them all.
      const loadsAt = Math.floor(next() * (requests.length + 1));

      const late = counting();
      let loaded = () => {};
      late.app.loadAgentTools = () =>
        new Promise(resolve => {
          loaded = () => resolve(agentTools);
        });
      const lateAnswers = answersOf(late.open(AGENT_PORT), requests, async index => {
        if (index === loadsAt) loaded();
        if (index >= loadsAt) await turn();
      });
      if (loadsAt === requests.length) {
        await turn();
        loaded();
      }

      // As it was with the code in the worker: the port is answered from the moment it arrives.
      const eager = counting();
      const pair = new MessageChannel();
      serveApplicationAgent(pair.port2, eager.app.agentParts(agentTools));
      const eagerAnswers = answersOf(pair.port1, requests, async index => {
        if (index >= loadsAt) await turn();
      });

      const [got, expected] = await Promise.all([lateAnswers, eagerAnswers]);
      expect(got, `run ${run}`).toEqual(expected);
      const sent = requests.flatMap(request =>
        'args' in request ? (request.args?.by === undefined ? [] : [request.args.by as number]) : []
      );
      expect(late.ran).toEqual(sent);
      expect(eager.ran).toEqual(sent);
      pair.port1.close();
    }
  });

  it('is waited for, however long it takes, rather than taken for a thread with nothing to offer', async () => {
    const { app, open } = counting();
    app.loadAgentTools = () => new Promise(resolve => setTimeout(() => resolve(agentTools), 60));
    const agent = remoteSurface(open(AGENT_PORT), { timeoutMs: 20 });
    expect((await agent.tools()).map(tool => tool.name)).toContain('counter_add');
  });

  it('says it is loading as it takes the port, and that it has loaded before it answers', async () => {
    const { open } = counting();
    const port = open(AGENT_PORT);
    const heard: unknown[] = [];
    await new Promise<void>(resolve => {
      port.onmessage = event => {
        heard.push(typeof event.data.id === 'number' ? 'answer' : event.data);
        if (event.data.id === 1) resolve();
      };
      port.postMessage({ id: 1, op: 'resources' } satisfies AgentPortRequest);
    });
    expect(heard).toEqual([{ starting: true }, { starting: false }, 'answer']);
  });

  it('says what stopped it loading, to the shell and to everything the agent asks, and tries again for the next', async () => {
    const { app, open, posted } = counting();
    const load = app.loadAgentTools;
    app.loadAgentTools = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /a.js'));
    const why = 'The tools for AI agents could not load: Failed to fetch dynamically imported module: /a.js';
    const agent = remoteSurface(open(AGENT_PORT), { timeoutMs: 20 });
    const asked = [agent.tools(), agent.call('counter_add', { by: 1 })];
    await Promise.all(asked.map(answer => expect(answer).rejects.toThrow(why)));
    await expect(agent.read('gesso://counter/view')).rejects.toThrow(why);
    expect(posted.filter(message => message.type === 'error').map(message => message.message)).toEqual([why]);

    app.loadAgentTools = load;
    const again = remoteSurface(open(AGENT_PORT));
    expect((await again.call('counter_add', { by: 2 })).structuredContent).toEqual({ count: 2 });
  });

  it('tells a session of each error once, whichever port it asks on', async () => {
    const { app, open } = counting();
    const report = app as unknown as { reportError(message: string, stack: undefined, source: string): void };
    const context = { session: 'one' };
    report.reportError('Broke.', undefined, 'uncaught');
    const first = await remoteSurface(open(AGENT_PORT)).call('ui_snapshot', {}, context);
    expect(resultText(first)).toContain('Broke.');
    const second = await remoteSurface(open(AGENT_PORT)).call('ui_snapshot', {}, context);
    expect(resultText(second)).not.toContain('Broke.');
  });
});

/**
 * A board's frames are drawn by the page under the worker's canvas, so a
 * picture of the window read only the worker's canvas and showed every
 * board blank. The worker asks the page for those pixels.
 */
describe('the render worker, taking a picture of the window', () => {
  type Underlay = (
    box: { x: number; y: number; width: number; height: number },
    scale: number
  ) => Promise<{ bitmap: ImageBitmap | null; note?: string }>;

  function started() {
    const { host, send } = fakeGlobal();
    const posted: unknown[] = [];
    (host as { postMessage: (message: unknown) => void }).postMessage = message => void posted.push(message);
    const app = new RenderWorkerApp(
      createComponent(() => Box({ width: 10, height: 10 })),
      host as never
    );
    send({ type: 'init', canvas: mockCanvas() as unknown as OffscreenCanvas, width: 400, height: 300, dpr: 1 });
    const underlay = (app as unknown as { runtime: { underlayCapture: Underlay } }).runtime.underlayCapture;
    return { app, send, posted, underlay };
  }

  it('asks the page for what it draws under the canvas, and reads its answer', async () => {
    const { send, posted, underlay } = started();
    const answer = underlay({ x: 1, y: 2, width: 30, height: 40 }, 2);
    const asked = posted.find(message => (message as { type: string }).type === 'underlayCapture') as { id: number };
    expect(asked).toMatchObject({ type: 'underlayCapture', x: 1, y: 2, width: 30, height: 40, scale: 2 });
    send({ type: 'underlayCaptureResult', id: asked.id, bitmap: null, note: 'no WebGL' });
    await expect(answer).resolves.toEqual({ bitmap: null, note: 'no WebGL' });
  });

  it('takes the picture without it when the page does not answer in 5 s', async () => {
    vi.useFakeTimers();
    try {
      const { underlay } = started();
      const answer = underlay({ x: 0, y: 0, width: 10, height: 10 }, 1);
      vi.advanceTimersByTime(5000);
      await expect(answer).resolves.toEqual({ bitmap: null });
    } finally {
      vi.useRealTimers();
    }
  });

  it('hands the application its whole window, and says why when it cannot', async () => {
    const early = new RenderWorkerApp(
      createComponent(() => Box({})),
      fakeGlobal().host as never
    );
    await expect(early.capture()).resolves.toBe('The application has not started.');
    const { app } = started();
    const runtime = (app as unknown as { runtime: { capture: unknown } }).runtime;
    const taken = vi.fn(async () => ({ png: new Uint8Array([1]), x: 0, y: 0, width: 400, height: 300, scale: 2 }));
    runtime.capture = taken;
    await expect(app.capture()).resolves.toEqual({ png: new Uint8Array([1]), scale: 2 });
    expect(taken).toHaveBeenCalledWith(undefined, Number.POSITIVE_INFINITY);
    runtime.capture = async () => 'This canvas cannot be read back.';
    await expect(app.capture()).resolves.toBe('This canvas cannot be read back.');
  });
});
