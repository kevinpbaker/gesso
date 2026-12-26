import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { defineChannel, describeChannel, serve } from 'gesso-framework';
import { OPERATE_INSTRUCTIONS } from 'gesso-framework/agent';

import { messageBoxConfirm, serveDesktopAgent, type DesktopServe, type ShowMessageBox } from './agent';

const Counter = defineChannel('counter', {
  view: { count: 0 },
  commands: {} as { add(by: number): void; reset(): void }
});
describeChannel(Counter, {
  view: { type: 'object', properties: { count: { type: 'number' } } },
  commands: {
    add: { parameters: ['by'], input: { type: 'object', properties: { by: { type: 'number' } }, required: ['by'] } },
    reset: { parameters: [], input: { type: 'object', properties: {} }, confirm: true, destructive: true }
  }
});

function counter() {
  const count = new BehaviorSubject(3);
  return {
    count,
    served: serve(Counter, {
      view: { count },
      commands: { add: (by: number) => count.next(count.value + by), reset: () => count.next(0) }
    })
  };
}

/** A `Bun.serve` that keeps the handler, with some ports already taken. */
function fakeServe(taken: readonly number[] = []) {
  const started: { port: number; fetch: (request: Request) => Promise<Response> }[] = [];
  const stopped: number[] = [];
  const serve: DesktopServe = ({ port, fetch }) => {
    if (taken.includes(port)) {
      throw Object.assign(new Error(`Failed to start server. Is port ${port} in use?`), { code: 'EADDRINUSE' });
    }
    started.push({ port, fetch });
    return { stop: () => stopped.push(port) };
  };
  return { serve, started, stopped };
}

const call = (name: string, args: object) =>
  new Request('http://127.0.0.1:7310/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
  });

describe('serveDesktopAgent', () => {
  it('serves the channels over MCP on this machine, at a URL it reports', async () => {
    const app = counter();
    const server = fakeServe();
    const agent = serveDesktopAgent([app.served], { serve: server.serve, name: 'my-app' });

    expect(agent.url).toBe('http://127.0.0.1:7310/mcp');
    const response = await server.started[0].fetch(call('counter_add', { by: 2 }));
    expect(((await response.json()) as { result: { structuredContent: unknown } }).result.structuredContent).toEqual({
      count: 5
    });
    expect(app.count.value).toBe(5);
  });

  it('takes the next free port when its own is taken', () => {
    const server = fakeServe([7310, 7311]);
    const agent = serveDesktopAgent([counter().served], { serve: server.serve });
    expect(agent.url).toBe('http://127.0.0.1:7312/mcp');
  });

  it('says so when every port it tries is taken, and rethrows anything else', () => {
    const busy = fakeServe(Array.from({ length: 10 }, (_, i) => 7400 + i));
    expect(() => serveDesktopAgent([counter().served], { serve: busy.serve, port: 7400 })).toThrow(
      'Ports 7400 to 7409 are all in use'
    );
    const broken: DesktopServe = () => {
      throw new Error('no network');
    };
    expect(() => serveDesktopAgent([counter().served], { serve: broken })).toThrow('no network');
  });

  it('refuses a request from a browser page', async () => {
    const server = fakeServe();
    serveDesktopAgent([counter().served], { serve: server.serve });
    const fromPage = new Request('http://127.0.0.1:7310/mcp', {
      method: 'POST',
      headers: { origin: 'https://example.com' },
      body: '{}'
    });
    expect((await server.started[0].fetch(fromPage)).status).toBe(403);
  });

  it('asks the person through confirm, and stops serving when told', async () => {
    const app = counter();
    const server = fakeServe();
    const confirm = vi.fn(() => false);
    const agent = serveDesktopAgent([app.served], { serve: server.serve, confirm });

    await server.started[0].fetch(call('counter_reset', {}));
    expect(confirm).toHaveBeenCalledOnce();
    expect(app.count.value).toBe(3);

    agent.stop();
    expect(server.stopped).toEqual([7310]);
  });
});

describe('serveDesktopAgent, with a window to operate', () => {
  it('takes no action in the window while the person is asked, and still reads it', async () => {
    const app = counter();
    const server = fakeServe();
    let answer: ((approved: boolean) => void) | undefined;
    const called: string[] = [];
    const screen = {
      tools: () =>
        ['ui_snapshot', 'ui_press', 'ui_key'].map(name => ({
          name,
          description: name,
          inputSchema: { type: 'object' },
          annotations: { readOnlyHint: name === 'ui_snapshot', openWorldHint: false as const }
        })),
      call: async (name: string) => {
        called.push(name);
        return { content: [], isError: false };
      },
      resources: () => [],
      read: () => undefined
    };
    serveDesktopAgent([app.served], {
      serve: server.serve,
      screen,
      confirm: () => new Promise<boolean>(resolve => (answer = resolve))
    });
    const { fetch } = server.started[0];
    const say = async (name: string) => (await (await fetch(call(name, {}))).json()).result;

    const pending = say('counter_reset');
    await expect.poll(() => answer).toBeDefined();
    for (const name of ['ui_press', 'ui_key']) {
      expect(await say(name)).toMatchObject({ isError: true });
    }
    await say('ui_snapshot');
    expect(called).toEqual(['ui_snapshot']);
    answer!(true);
    await pending;
    expect(app.count.value).toBe(0);
    await say('ui_press');
    expect(called).toEqual(['ui_snapshot', 'ui_press']);
  });
});

describe('serveDesktopAgent, with the catalog', () => {
  const rpc = (method: string, params: object = {}) =>
    new Request('http://127.0.0.1:7310/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    });
  /** What `openCatalog` gives, as far as the server can tell. */
  const catalog = {
    instructions: 'Read the components first.',
    tools: () => [
      {
        name: 'library_overview',
        description: 'Every component.',
        inputSchema: { type: 'object', properties: {} },
        annotations: { readOnlyHint: true, openWorldHint: false as const }
      }
    ],
    call: async (name: string) => ({ content: [{ type: 'text' as const, text: `${name}, answered` }], isError: false }),
    resources: () => [],
    read: () => undefined
  };

  it("offers the project's components after the channels, and tells the agent to read them", async () => {
    const server = fakeServe();
    serveDesktopAgent([counter().served], { serve: server.serve, instructions: 'A counter.', catalog });
    const { fetch } = server.started[0];

    const hello = (await (await fetch(rpc('initialize', { protocolVersion: '2025-06-18' }))).json()) as {
      result: { instructions: string };
    };
    const listed = (await (await fetch(rpc('tools/list'))).json()) as { result: { tools: { name: string }[] } };
    const answered = (await (await fetch(call('library_overview', {}))).json()) as {
      result: { content: { text: string }[] };
    };

    expect(hello.result.instructions).toBe(`A counter.\n\nRead the components first.\n\n${OPERATE_INSTRUCTIONS}`);
    expect(listed.result.tools.map(tool => tool.name)).toEqual([
      'counter_view',
      'counter_add',
      'counter_reset',
      'library_overview'
    ]);
    expect(answered.result.content[0]!.text).toBe('library_overview, answered');
  });
});

describe('messageBoxConfirm', () => {
  const request = {
    channel: 'notes',
    command: 'remove',
    description: 'Deletes a note for good.',
    arguments: { id: '7' },
    destructive: true,
    question: { title: 'Delete the note "Groceries"?', detail: 'It has 3 items.', action: 'Delete' },
    agent: 'Claude Code'
  };

  it('allows only on Allow, and makes Decline the first button, which macOS treats as the default', async () => {
    const shown: Parameters<ShowMessageBox>[0][] = [];
    let response = 0;
    const confirm = messageBoxConfirm(async options => {
      shown.push(options);
      return { response };
    });

    expect(await confirm(request)).toBe(false);
    response = 1;
    expect(await confirm(request)).toBe(true);
    expect(shown[0]).toMatchObject({ type: 'warning', buttons: ['Decline', 'Delete'], defaultId: 0, cancelId: 0 });
  });

  it("puts the application's question and which agent asks in the message, which every platform shows", async () => {
    const shown: Parameters<ShowMessageBox>[0][] = [];
    await messageBoxConfirm(async options => {
      shown.push(options);
      return { response: 0 };
    })(request);

    expect(shown[0].message).toBe(
      'Delete the note "Groceries"?\n\nIt has 3 items.\n\nAsked by Claude Code. This cannot be undone.'
    );
    expect(shown[0].title).toBe('Claude Code is asking');
  });
});
