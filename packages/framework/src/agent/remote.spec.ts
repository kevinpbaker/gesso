import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it } from 'vitest';

import { describeChannel } from '../channel/ChannelSchema';
import { defineChannel } from '../channel/ChannelToken';
import { serve } from '../channel/serveChannels';
import { agentSurface, resultText, type AgentConfirmation } from './AgentSurface';
import { combineSurfaces, remoteSurface, serveAgentPort } from './remote';
import { agentText, toolSurface } from './tools';

const Counter = defineChannel('counter', { view: { count: 0 }, commands: {} as { add(by: number): void } });
const Clock = defineChannel('clock', { view: { now: 0 }, commands: {} });
describeChannel(Counter, {
  view: { type: 'object', properties: { count: { type: 'number' } } },
  commands: { add: { parameters: ['by'], input: { type: 'object', properties: { by: { type: 'number' } } } } }
});

const open: MessagePort[] = [];
afterEach(() => {
  for (const port of open.splice(0)) {
    port.close();
  }
});

/** A surface served at one end of a real MessageChannel and used from the other. */
function across(
  channels: Parameters<typeof agentSurface>[0],
  timeoutMs?: number,
  answer?: (request: AgentConfirmation) => boolean
) {
  const pair = new MessageChannel();
  open.push(pair.port1, pair.port2);
  serveAgentPort(pair.port2, confirm => agentSurface(channels, { quietMs: 1, settleMs: 50, confirm }));
  return remoteSurface(pair.port1, { timeoutMs, confirm: answer });
}

function counter() {
  const count = new BehaviorSubject(0);
  return serve(Counter, { view: { count }, commands: { add: (by: number) => count.next(count.value + by) } });
}

describe('a surface across a port', () => {
  it('lists, calls and reads exactly as it would in its own thread', async () => {
    const remote = across([counter()]);
    expect((await remote.tools()).map(tool => tool.name)).toEqual(['counter_view', 'counter_add']);
    expect((await remote.call('counter_add', { by: 4 })).structuredContent).toEqual({ count: 4 });
    expect(await remote.read('gesso://counter/view')).toEqual({ count: 4 });
    expect(await remote.read('gesso://nothing/view')).toBeUndefined();
    expect((await remote.resources()).map(resource => resource.uri)).toEqual(['gesso://counter/view']);
  });

  it('gives a call of a tool that waits on purpose as long as it said, and any other its own limit', async () => {
    const pair = new MessageChannel();
    open.push(pair.port1, pair.port2);
    const slowly = (name: string, waitsUpToMs?: number) => ({
      name,
      description: 'Answers after a moment.',
      inputSchema: { type: 'object', properties: {} },
      ...(waitsUpToMs === undefined ? {} : { waitsUpToMs }),
      run: () => new Promise<ReturnType<typeof agentText>>(done => setTimeout(() => done(agentText('here')), 60))
    });
    serveAgentPort(pair.port2, () => toolSurface(() => [slowly('wait_for_task', 500), slowly('measure')]));
    const remote = remoteSurface(pair.port1, { timeoutMs: 10, callTimeoutMs: 20 });
    expect((await remote.tools()).find(tool => tool.name === 'wait_for_task')?._meta).toEqual({
      'gesso/scope': 'app:write',
      'gesso/waitsUpToMs': 500
    });
    expect(resultText(await remote.call('wait_for_task', {}))).toBe('here');
    expect(resultText(await remote.call('measure', {}))).toBe('measure did not answer in time.');
  });

  it('takes a thread that never answers as one with nothing to offer', async () => {
    const pair = new MessageChannel();
    open.push(pair.port1, pair.port2);
    const silent = remoteSurface(pair.port1, { timeoutMs: 20 });
    expect(await silent.tools()).toEqual([]);
    expect(await silent.read('gesso://counter/view')).toBeUndefined();
  });

  it('gives a thread that says it is loading as long as a call, and one that has loaded its usual limit', async () => {
    const pair = new MessageChannel();
    open.push(pair.port1, pair.port2);
    const remote = remoteSurface(pair.port1, { timeoutMs: 20, callTimeoutMs: 400 });
    const settled: string[] = [];
    const before = Promise.resolve(remote.tools()).then(() => settled.push('asked before it said so'));
    pair.port2.postMessage({ starting: true });
    await new Promise(resolve => setTimeout(resolve, 5));
    const during = Promise.resolve(remote.tools()).then(() => settled.push('asked as it loads'));
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(settled).toEqual([]);

    // Loaded, and still silent: both are given up on after the usual limit, as is one asked now.
    pair.port2.postMessage({ starting: false });
    const started = performance.now();
    await Promise.all([before, during]);
    await remote.tools();
    expect(performance.now() - started).toBeLessThan(300);
  });

  it('never gives a thread that is loading less than it gives one that is not', async () => {
    const pair = new MessageChannel();
    open.push(pair.port1, pair.port2);
    const remote = remoteSurface(pair.port1, { timeoutMs: 200, callTimeoutMs: 10 });
    pair.port2.postMessage({ starting: true });
    const started = performance.now();
    await remote.tools();
    expect(performance.now() - started).toBeGreaterThan(150);
  });

  it('gives up at last on a thread that never finishes loading', async () => {
    const pair = new MessageChannel();
    open.push(pair.port1, pair.port2);
    const remote = remoteSurface(pair.port1, { timeoutMs: 10, callTimeoutMs: 60 });
    pair.port2.postMessage({ starting: true });
    expect(await remote.tools()).toEqual([]);
  });
});

describe('a command that needs a person, across a port', () => {
  const Lists = defineChannel('lists', { view: { size: 3 }, commands: {} as { clear(): void } });
  const lists = () => {
    const size = new BehaviorSubject(3);
    const served = serve(Lists, { view: { size }, commands: { clear: () => size.next(0) } });
    describeChannel(Lists, {
      view: { type: 'object', properties: { size: { type: 'number' } } },
      commands: {
        clear: { parameters: [], input: { type: 'object', properties: {} }, confirm: true, destructive: true }
      }
    });
    return { served, size };
  };

  it('asks the far end of the port, and sends the command only when the person there agrees', async () => {
    const asked: string[] = [];
    let answer = false;
    const app = lists();
    const remote = across([app.served], undefined, request => {
      asked.push(`${request.channel}.${request.command}`);
      return answer;
    });

    expect((await remote.call('lists_clear', {})).isError).toBe(true);
    expect(app.size.value).toBe(3);
    answer = true;
    expect((await remote.call('lists_clear', {})).structuredContent).toEqual({ size: 0 });
    expect(asked).toEqual(['lists.clear', 'lists.clear']);
  });

  it('takes no way to ask as nobody asked, which is not a no', async () => {
    const app = lists();
    const result = await across([app.served]).call('lists_clear', {});
    expect(resultText(result)).toContain(
      'Nobody could be asked to approve lists.clear: this application has no way to ask the person here. The person did not decline it.'
    );
    expect(app.size.value).toBe(3);
  });
});

describe('combined surfaces', () => {
  it('lists every thread together, and sends each call to the thread that listed it', async () => {
    const now = new BehaviorSubject(1000);
    const combined = combineSurfaces([across([counter()]), across([serve(Clock, { view: { now } })])]);

    expect((await combined.tools()).map(tool => tool.name)).toEqual(['counter_view', 'counter_add', 'clock_view']);
    expect((await combined.call('clock_view', {})).structuredContent).toEqual({ now: 1000 });
    expect((await combined.call('counter_add', { by: 2 })).structuredContent).toEqual({ count: 2 });
    expect(await combined.read('gesso://clock/view')).toEqual({ now: 1000 });
  });

  it('finds a tool it was never asked to list', async () => {
    const combined = combineSurfaces([across([counter()])]);
    expect((await combined.call('counter_add', { by: 1 })).isError).toBe(false);
  });

  it('keeps the first of two tools with one name, and names a tool that is nowhere', async () => {
    const combined = combineSurfaces([across([counter()]), across([counter()])]);
    expect((await combined.tools()).map(tool => tool.name)).toEqual(['counter_view', 'counter_add']);
    expect(resultText(await combined.call('counter_fly', {}))).toBe(
      'There is no tool called counter_fly. The tools are counter_view, counter_add.'
    );
  });

  it('says the app is still starting when it offers no tools at all', async () => {
    const combined = combineSurfaces([across([])]);
    expect(resultText(await combined.call('counter_add', {}))).toBe(
      'There is no tool called counter_add yet: the app offers no tools until its window has loaded. Try again in a moment.'
    );
  });
});
