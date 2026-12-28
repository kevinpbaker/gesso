import { BehaviorSubject } from 'rxjs';
import { map } from 'rxjs/operators';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Box, Button, Column, Text, type CanvasHost } from 'gesso-core';

import { describeChannel } from '../channel/ChannelSchema';
import { defineChannel } from '../channel/ChannelToken';
import { resultText } from '../agent/AgentSurface';
import { AGENT_PORT, remoteSurface } from '../agent/remote';
import { createComponent } from '../createComponent';
import type { ComponentContext } from '../FunctionComponent';
import { createSyncApp } from './createSyncApp';
import { FrameService } from './FrameService';
import type { ModelContextLike } from '../agent/webmcp';

/**
 * The single-thread configuration, asked by an agent.
 *
 * There is no render worker here: the page draws, so the page answers
 * the agent port. The frame clock is the browser's, and in a spec its
 * frames never come, which is the background tab exactly: an action's
 * effect reaches the screen only because the tools run the pending
 * frame themselves.
 */

function mockCanvas(): CanvasHost {
  const ctx = new Proxy(
    {
      measureText: (text: string) => ({ width: String(text).length * 7 }),
      // A matrix, as a real context always returns: the renderer reads
      // it to put box edges on device pixels.
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 })
    } as Record<string, unknown>,
    {
      get: (target, key) => target[key as string] ?? vi.fn()
    }
  );
  return { width: 400, height: 300, getContext: () => ctx as unknown as CanvasRenderingContext2D };
}

function mockHost(): HTMLElement {
  return { clientWidth: 400, clientHeight: 300, appendChild: vi.fn(), removeChild: vi.fn() } as unknown as HTMLElement;
}

const global = globalThis as { document?: unknown; requestAnimationFrame?: unknown; cancelAnimationFrame?: unknown };

beforeEach(() => {
  const canvas = mockCanvas();
  global.document = { createElement: () => canvas };
  // Frames are asked for and never delivered.
  global.requestAnimationFrame = () => 1;
  global.cancelAnimationFrame = () => {};
});

afterEach(() => {
  delete global.document;
  delete global.requestAnimationFrame;
  delete global.cancelAnimationFrame;
});

const Counter = defineChannel('counter', { view: { count: 0 }, commands: {} as { add(by: number): void } });
describeChannel(Counter, {
  view: { type: 'object', properties: { count: { type: 'number' } } },
  commands: { add: { parameters: ['by'], input: { type: 'object', properties: { by: { type: 'number' } } } } }
});

function counterApp() {
  const count = new BehaviorSubject(0);
  const builder = createSyncApp(
    Column(
      Text({ text: count.pipe(map(value => `Count ${value}`)) }),
      Button({
        text: 'Add one',
        onClick: () => count.next(count.value + 1)
      })
    )
  ).useChannel(Counter, {
    source: { view: { count }, commands: { add: (by: number) => count.next(count.value + by) } }
  });
  return { builder, count };
}

describe('a single-thread app, asked by an agent', () => {
  it('opens nothing before it is mounted', () => {
    expect(counterApp().builder.openRenderPort(AGENT_PORT)).toBeUndefined();
  });

  it('answers with its channels and its screen, from the page', async () => {
    const { builder, count } = counterApp();
    const unmount = builder.mountSync(mockHost());
    const agent = remoteSurface(builder.openRenderPort(AGENT_PORT)!);

    expect((await agent.tools()).map(tool => tool.name)).toEqual([
      'counter_view',
      'counter_add',
      'ui_snapshot',
      'ui_press',
      'ui_type',
      'ui_focus',
      'ui_key',
      'tokens_view',
      'ui_screenshot',
      'render_frame'
    ]);

    expect((await agent.call('counter_add', { by: 2 })).structuredContent).toEqual({ count: 2 });

    // No animation frame ever arrives, so this reads "Count 3" only
    // because the tool ran the pending frame itself.
    const pressed = await agent.call('ui_press', { role: 'button', name: 'Add one' });
    expect(count.value).toBe(3);
    expect(resultText(pressed)).toContain('text "Count 3"');

    unmount();
  });

  it('takes no action on the screen from any agent while one has the person asked', async () => {
    const { builder, count } = counterApp();
    const Undescribed = defineChannel('notes', { view: { n: 0 }, commands: {} as { clear(): void } });
    const clear = vi.fn();
    builder.useChannel(Undescribed, { source: { view: { n: new BehaviorSubject(0) }, commands: { clear } } });
    const unmount = builder.mountSync(mockHost());
    let answer: ((approved: boolean) => void) | undefined;
    const first = remoteSurface(builder.openRenderPort(AGENT_PORT)!, {
      confirm: () => new Promise(resolve => (answer = resolve))
    });
    const second = remoteSurface(builder.openRenderPort(AGENT_PORT)!);
    const pending = first.call('notes_clear', {});
    await expect.poll(() => answer).toBeDefined();
    const pressed = await second.call('ui_press', { role: 'button', name: 'Add one' });
    expect(resultText(pressed)).toContain('only the person can answer');
    expect(count.value).toBe(0);
    answer!(false);
    expect(resultText(await pending)).toContain('The person declined');
    expect(clear).not.toHaveBeenCalled();
    unmount();
  });

  it("draws a pending frame when a component asks: a design editor's own tools, in a background tab", () => {
    // A box, not words: the mock canvas draws no text.
    const color = new BehaviorSubject('#ffffff');
    let frames!: FrameService;
    const heard: number[] = [];
    function Watcher(_inputs: unknown, ctx: ComponentContext) {
      frames = ctx.inject(FrameService);
      frames.frames.subscribe(metrics => heard.push(metrics.frame));
      return Box({ width: 40, height: 40, backgroundColor: color });
    }
    const builder = createSyncApp(createComponent(Watcher));
    const unmount = builder.mountSync(mockHost());
    frames.flush();
    const drawn = heard.length;

    color.next('#000000');
    expect(heard.length).toBe(drawn);
    frames.flush();
    expect(heard.length).toBe(drawn + 1);
    // With nothing pending, nothing is drawn.
    frames.flush();
    expect(heard.length).toBe(drawn + 1);
    unmount();
  });

  it('opens only the agent port', () => {
    const { builder } = counterApp();
    const unmount = builder.mountSync(mockHost());
    expect(builder.openRenderPort('notes')).toBeUndefined();
    unmount();
  });

  it('says which element it is in, while it is in one', () => {
    const { builder } = counterApp();
    const host = mockHost();
    expect(builder.element).toBeUndefined();
    const unmount = builder.mountSync(host);
    expect(builder.element).toBe(host);
    unmount();
    expect(builder.element).toBeUndefined();
  });

  it('registers with WebMCP once mounted when asked, and removes it all on unmount', async () => {
    const tools = new Map<string, unknown>();
    const modelContext: ModelContextLike = {
      registerTool: async (tool, options) => {
        tools.set(tool.name, tool);
        options?.signal?.addEventListener('abort', () => tools.delete(tool.name));
      }
    };
    (global.document as { modelContext?: ModelContextLike }).modelContext = modelContext;

    const { builder } = counterApp();
    const unmount = builder.useWebMcp().mountSync(mockHost());
    await vi.waitFor(() => expect(tools.size).toBe(10));
    unmount();
    expect(tools.size).toBe(0);
  });
});
