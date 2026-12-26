import { describe, expect, it } from 'vitest';

import {
  AGENT_PATH,
  connectLines,
  createAgentBridge,
  EVENTS,
  OPERATE_BEFORE_PAGE,
  type BridgeClient,
  type BridgeRequest,
  type BridgeResponse,
  type BridgeSocket,
  networkLine,
  type RememberedPage
} from './agent.ts';
import { transformShell, transformSyncShell } from './shell.ts';

/** Vite's HMR server, as far as the bridge uses it: events in, and a way to fire them. */
function fakeSocket() {
  const listeners = new Map<string, (data: never, client: BridgeClient) => void>();
  const socket: BridgeSocket = { on: (event, listener) => listeners.set(event, listener) };
  const emit = (event: string, data: unknown, client: BridgeClient) => listeners.get(event)?.(data as never, client);
  return { socket, emit };
}

/** A page connected over HMR, answering each request it is sent. */
function fakePage(emit: ReturnType<typeof fakeSocket>['emit'], answer: (message: unknown) => unknown) {
  const page: BridgeClient = {
    send: (event, payload) => {
      if (event === EVENTS.request) {
        const { id, message } = payload as { id: number; message: unknown };
        queueMicrotask(() => emit(EVENTS.response, { id, response: answer(message) }, page));
      }
    }
  };
  return page;
}

/** One request through the middleware, resolved with what the response ended with. */
function request(
  bridge: ReturnType<typeof createAgentBridge>,
  init: {
    method?: string;
    url?: string;
    body?: string;
    headers?: Record<string, string>;
    from?: BridgeRequest['socket'];
  }
): Promise<{ status: number; body: string | undefined; passed: boolean; headers: Record<string, string> }> {
  return new Promise(resolve => {
    const headers: Record<string, string> = {};
    const handlers: Record<string, ((chunk?: unknown) => void)[]> = { data: [], end: [], error: [] };
    const req: BridgeRequest = {
      method: init.method ?? 'POST',
      url: init.url ?? AGENT_PATH,
      headers: init.headers ?? {},
      socket: 'from' in init ? init.from : { remoteAddress: '127.0.0.1', localAddress: '127.0.0.1' },
      on: ((event: string, listener: (chunk?: unknown) => void) =>
        handlers[event].push(listener)) as BridgeRequest['on']
    };
    const res: BridgeResponse = {
      statusCode: 200,
      setHeader: (name, value) => (headers[name.toLowerCase()] = value),
      end: body => resolve({ status: res.statusCode, body, passed: false, headers })
    };
    bridge.middleware(req, res, () => resolve({ status: 0, body: undefined, passed: true, headers }));
    queueMicrotask(() => {
      if (init.body !== undefined) {
        handlers.data.forEach(listener => listener(init.body));
      }
      handlers.end.forEach(listener => listener());
    });
  });
}

const ping = JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'ping' });

describe('the lines to connect an agent', () => {
  it('give the endpoint, and the line to add it in each agent, under the name asked for', () => {
    const url = 'http://localhost:5173/__gesso/mcp';
    expect(connectLines('my-app', url).split('\n')).toEqual([
      `  ➜  Agents:  ${url}  (MCP, as my-app)`,
      `             claude mcp add --transport http my-app ${url}`,
      `             codex mcp add my-app --url ${url}`,
      `             gemini mcp add --transport http my-app ${url}`
    ]);
  });
});

describe('which machine the endpoint answers', () => {
  const here = { remoteAddress: '::ffff:127.0.0.1', localAddress: '::ffff:127.0.0.1' };
  const away = { remoteAddress: '192.0.2.7', localAddress: '192.0.2.1' };
  const local = { tools: [{ name: 'library_overview' }], call: async () => ({ content: [], isError: false }) };
  const bridge = (token?: string) =>
    createAgentBridge(fakeSocket().socket, { local, ...(token === undefined ? {} : { token }) });

  it.each([
    ['its loopback address', here, {}],
    ['its loopback address, over IPv6', { remoteAddress: '::1', localAddress: '::1' }, {}],
    ['its own address on the network', { remoteAddress: '192.0.2.1', localAddress: '192.0.2.1' }, {}],
    ['a proxy here that speaks for this machine', here, { 'x-forwarded-for': '127.0.0.1, ::1' }],
    ['a proxy here that says so in Forwarded', here, { forwarded: 'for="[::1]:4711";proto=http, for=127.0.0.1' }]
  ])('is the one it runs on, with nothing to set: %s', async (_name, from, headers) => {
    for (const token of [undefined, 'secret']) {
      expect((await request(bridge(token), { body: ping, from, headers })).status).toBe(200);
    }
  });

  it.each([
    ['another machine', away, {}],
    ['a connection that does not say', undefined, {}],
    ['one that has closed', {}, {}],
    ['a tunnel here that speaks for another machine', here, { 'x-forwarded-for': '203.0.113.9' }],
    ['one that adds itself to who it speaks for', here, { 'x-forwarded-for': '203.0.113.9, 127.0.0.1' }],
    ['one that says so in Forwarded', here, { forwarded: 'for=127.0.0.1, For="203.0.113.9:80"' }],
    ['one that says so in X-Real-IP', here, { 'x-real-ip': '203.0.113.9' }]
  ])('is not %s, unless the request carries the token', async (_name, from, headers) => {
    const refused = await request(bridge(), { body: ping, from, headers });
    expect(refused.status).toBe(403);
    expect(refused.body).toContain('agentToken');
    // An empty one, as an unset environment variable can leave, lets nobody in.
    const empty = { ...headers, authorization: 'Bearer ' };
    expect((await request(bridge(''), { body: ping, from, headers: empty })).status).toBe(403);

    const wrong = await request(bridge('secret'), {
      body: ping,
      from,
      headers: { ...headers, authorization: 'Bearer secre' }
    });
    expect(wrong.status).toBe(401);
    expect(wrong.headers['www-authenticate']).toBe('Bearer');
    const right = { ...headers, authorization: 'Bearer secret' };
    expect((await request(bridge('secret'), { body: ping, from, headers: right })).status).toBe(200);
  });

  it('is said under the lines to connect when the server listens on the network', () => {
    expect(networkLine(undefined)).toContain('set agentToken');
    expect(networkLine('')).toContain('set agentToken');
    expect(networkLine('secret')).toContain('Authorization: Bearer');
    expect(networkLine('secret')).not.toContain('secret');
  });

  it('asks the newest page on this machine, and one on another only when it is chosen or alone', async () => {
    const { socket, emit } = fakeSocket();
    const answering = createAgentBridge(socket);
    const page = (title: string, connection: object) => {
      const client = {
        ...fakePage(emit, message => ({ jsonrpc: '2.0', id: (message as { id: number }).id, result: { title } })),
        socket: { _socket: connection }
      };
      const send = client.send;
      // The page answers as the client the server knows it by.
      client.send = (event, payload) => {
        if (event !== EVENTS.request) return send(event, payload);
        const { id, message } = payload as { id: number; message: { id: number } };
        queueMicrotask(() =>
          emit(EVENTS.response, { id, response: { jsonrpc: '2.0', id: message.id, result: { title } } }, client)
        );
      };
      emit(EVENTS.ready, { title }, client);
      return client;
    };
    const asked = async () => JSON.parse((await request(answering, { body: ping })).body!).result.title;
    const phone = page('phone', away);
    expect(await asked()).toBe('phone');
    const desk = page('desk', here);
    emit(EVENTS.ready, { title: 'phone' }, phone);
    expect(await asked()).toBe('desk');
    const list = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'windows_list' } });
    const listed = JSON.parse((await request(answering, { body: list })).body!).result.content[0].text;
    expect(listed).toBe('1. "phone"  (newest) (on another machine)\n2. "desk"  (answers your calls)');
    emit('vite:client:disconnect', undefined, desk);
    expect(await asked()).toBe('phone');
  });

  it('takes an answer only from the page that was asked', async () => {
    const { socket, emit } = fakeSocket();
    const answering = createAgentBridge(socket);
    const other: BridgeClient = { send: () => {} };
    const page: BridgeClient = {
      send: (event, payload) => {
        if (event !== EVENTS.request) return;
        const { id, message } = payload as { id: number; message: { id: number } };
        const answer = (from: string) => ({ id, response: { jsonrpc: '2.0', id: message.id, result: { from } } });
        queueMicrotask(() => {
          emit(EVENTS.response, answer('another page'), other);
          emit(EVENTS.response, answer('the page'), page);
        });
      }
    };
    emit(EVENTS.ready, {}, page);
    expect(JSON.parse((await request(answering, { body: ping })).body!).result.from).toBe('the page');
  });
});

describe("the server's own tools", () => {
  const local = {
    tools: [{ name: 'library_overview' }],
    call: async (name: string) => ({ content: [{ type: 'text', text: `answered ${name} here` }], isError: false }),
    instructions: 'Read the components first.'
  };
  const rpc = (id: number, method: string, params: Record<string, unknown> = {}) =>
    JSON.stringify({ jsonrpc: '2.0', id, method, params });

  it('answers the handshake, the listing and its own calls with no page open', async () => {
    const bridge = createAgentBridge(fakeSocket().socket, { local });

    const hello = JSON.parse(
      (await request(bridge, { body: rpc(1, 'initialize', { protocolVersion: '2025-06-18' }) })).body!
    );
    const listed = JSON.parse((await request(bridge, { body: rpc(2, 'tools/list') })).body!);
    const called = JSON.parse(
      (await request(bridge, { body: rpc(3, 'tools/call', { name: 'library_overview', arguments: {} }) })).body!
    );

    expect(hello.result.protocolVersion).toBe('2025-06-18');
    // No page has ever answered, so the agent is told what it will get once one does.
    expect(hello.result.instructions).toBe(`${OPERATE_BEFORE_PAGE}\n\nRead the components first.`);
    expect(listed.result.tools).toEqual([{ name: 'library_overview' }]);
    expect(called).toEqual({
      jsonrpc: '2.0',
      id: 3,
      result: { content: [{ type: 'text', text: 'answered library_overview here' }], isError: false }
    });
  });

  it("lists its tools after the page's and joins the instructions, and sends the page everything else", async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket, { local });
    const seen: string[] = [];
    emit(
      EVENTS.ready,
      {},
      fakePage(emit, message => {
        const { id, method } = message as { id: number; method: string };
        // What the bridge asks for itself as the page connects is not the agent's.
        if (!String(id).startsWith('gesso:')) {
          seen.push(method);
        }
        if (method === 'initialize') {
          return { jsonrpc: '2.0', id, result: { instructions: 'The page.' } };
        }
        if (method === 'tools/list') {
          return { jsonrpc: '2.0', id, result: { tools: [{ name: 'ui_snapshot' }] } };
        }
        return { jsonrpc: '2.0', id, result: { content: [], isError: false } };
      })
    );

    const hello = JSON.parse((await request(bridge, { body: rpc(1, 'initialize') })).body!);
    const listed = JSON.parse((await request(bridge, { body: rpc(2, 'tools/list') })).body!);
    await request(bridge, { body: rpc(3, 'tools/call', { name: 'ui_snapshot' }) });
    await request(bridge, { body: rpc(4, 'tools/call', { name: 'library_overview' }) });

    expect(hello.result.instructions).toBe('The page.\n\nRead the components first.');
    expect(listed.result.tools.map((tool: { name: string }) => tool.name)).toEqual(['ui_snapshot', 'library_overview']);
    expect(seen).toEqual(['initialize', 'tools/list', 'tools/call']);
  });

  it("offers the application's prompts itself, with a page open or not, and says it has them as an agent connects", async () => {
    const prompts = [
      {
        name: 'draw',
        description: 'Draw a problem',
        arguments: [{ name: 'problem', required: true }],
        text: 'Draw this: {{problem}}'
      }
    ];
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket, { local: { ...local, prompts } });
    const ask = async (id: number, method: string, params: Record<string, unknown> = {}) =>
      JSON.parse((await request(bridge, { body: rpc(id, method, params) })).body!);

    expect((await ask(1, 'initialize')).result.capabilities).toEqual({
      tools: { listChanged: true },
      resources: {},
      prompts: {}
    });
    expect((await ask(2, 'prompts/list')).result.prompts).toEqual([
      { name: 'draw', description: 'Draw a problem', arguments: [{ name: 'problem', required: true }] }
    ]);

    const asked: string[] = [];
    emit(
      EVENTS.ready,
      {},
      fakePage(emit, message => {
        const { id, method } = message as { id: number; method: string };
        if (!String(id).startsWith('gesso:')) asked.push(method);
        return {
          jsonrpc: '2.0',
          id,
          result: method === 'initialize' ? { capabilities: { tools: {}, resources: {} } } : { tools: [] }
        };
      })
    );
    expect((await ask(3, 'initialize')).result.capabilities).toEqual({
      tools: { listChanged: true },
      resources: {},
      prompts: {}
    });
    expect((await ask(4, 'prompts/get', { name: 'draw', arguments: { problem: 'a ladder' } })).result.messages).toEqual(
      [{ role: 'user', content: { type: 'text', text: 'Draw this: a ladder' } }]
    );
    expect((await ask(5, 'prompts/get', { name: 'draw' })).error.message).toBe('The prompt draw needs problem.');
    // The page is asked only for the handshake: the prompts are the server's.
    expect(asked).toEqual(['initialize']);
  });

  it('still says no page is open for what only a page can answer', async () => {
    const bridge = createAgentBridge(fakeSocket().socket, { local });
    const answer = JSON.parse((await request(bridge, { body: rpc(1, 'tools/call', { name: 'ui_snapshot' }) })).body!);
    expect(answer.error.message).toContain('No page is running the application.');
  });
});

describe('the agent endpoint', () => {
  it('relays a message to the page that announced itself, and answers with what the page said', async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket);
    const seen: unknown[] = [];
    emit(
      EVENTS.ready,
      {},
      fakePage(emit, message => {
        if (!String((message as { id: unknown }).id).startsWith('gesso:')) {
          seen.push(message);
        }
        return { jsonrpc: '2.0', id: 7, result: {} };
      })
    );

    const response = await request(bridge, { body: ping });

    expect(response.status).toBe(200);
    expect(JSON.parse(response.body!)).toEqual({ jsonrpc: '2.0', id: 7, result: {} });
    expect(seen).toEqual([JSON.parse(ping)]);
  });

  it('refuses a tool call its gate refuses, before the page sees it, and lets the rest through', async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket, {
      gate: tool => (tool === 'paid_tool' ? 'This project needs a license for agents.' : undefined)
    });
    const seen: string[] = [];
    emit(
      EVENTS.ready,
      {},
      fakePage(emit, message => {
        const { id, params } = message as { id: unknown; params?: { name?: string } };
        if (!String(id).startsWith('gesso:') && params?.name !== undefined) {
          seen.push(params.name);
        }
        return { jsonrpc: '2.0', id: 3, result: { content: [] } };
      })
    );

    const call = (name: string) =>
      JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: {} } });
    const refused = JSON.parse((await request(bridge, { body: call('paid_tool') })).body!);
    expect(refused.result).toEqual({
      content: [{ type: 'text', text: 'This project needs a license for agents.' }],
      isError: true
    });
    await request(bridge, { body: call('free_tool') });
    expect(seen).toEqual(['free_tool']);
  });

  it("refuses a page tool's call its local check refuses, before the page sees it", async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket, {
      local: {
        tools: [],
        call: () => Promise.reject(new Error('none')),
        check: (name, args) =>
          name === 'render_frame' && args?.inputs === undefined ? Promise.resolve('Pill needs label.') : undefined
      }
    });
    const seen: unknown[] = [];
    emit(
      EVENTS.ready,
      {},
      fakePage(emit, message => {
        const { id, params } = message as { id: unknown; params?: { arguments?: unknown } };
        if (!String(id).startsWith('gesso:')) seen.push(params?.arguments);
        return { jsonrpc: '2.0', id: 4, result: { content: [] } };
      })
    );

    const call = (args: object) =>
      JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'render_frame', arguments: args }
      });
    const refused = JSON.parse((await request(bridge, { body: call({ module: 'src/Pill' }) })).body!);
    expect(refused.result).toEqual({ content: [{ type: 'text', text: 'Pill needs label.' }], isError: true });
    await request(bridge, { body: call({ module: 'src/Pill', inputs: { label: 'Open' } }) });
    expect(seen).toEqual([{ module: 'src/Pill', inputs: { label: 'Open' } }]);
  });

  it('asks the newest page, and falls back to the one before when it closes', async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket);
    const answer = (who: string) => () => ({ jsonrpc: '2.0', id: 7, result: { who } });
    const first = fakePage(emit, answer('first'));
    const second = fakePage(emit, answer('second'));
    emit(EVENTS.ready, {}, first);
    emit(EVENTS.ready, {}, second);

    expect(JSON.parse((await request(bridge, { body: ping })).body!).result.who).toBe('second');
    emit('vite:ws:disconnect', {}, second);
    expect(JSON.parse((await request(bridge, { body: ping })).body!).result.who).toBe('first');
  });

  it('says to open the app when no page is running it', async () => {
    const bridge = createAgentBridge(fakeSocket().socket);
    const response = JSON.parse((await request(bridge, { body: ping })).body!);
    expect(response.id).toBe(7);
    expect(response.error.message).toMatch(/^No page is running the application/);
    expect(bridge.connected).toBe(false);
  });

  it('answers a notification with 202, with or without a page', async () => {
    const bridge = createAgentBridge(fakeSocket().socket);
    const body = JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect((await request(bridge, { body })).status).toBe(202);
  });

  it('refuses browser pages, takes only POST, and leaves every other path alone', async () => {
    const bridge = createAgentBridge(fakeSocket().socket);
    expect((await request(bridge, { body: ping, headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await request(bridge, { method: 'GET' })).status).toBe(405);
    expect((await request(bridge, { body: '{nope' })).status).toBe(400);
    expect((await request(bridge, { url: '/src/main.ts' })).passed).toBe(true);
  });

  it('answers at the paths it is given, and leaves the default alone when not given it', async () => {
    const bridge = createAgentBridge(fakeSocket().socket, { paths: ['/__app/mcp', AGENT_PATH] });
    expect((await request(bridge, { url: '/__app/mcp', method: 'GET' })).status).toBe(405);
    expect((await request(bridge, { url: `${AGENT_PATH}?x=1`, method: 'GET' })).status).toBe(405);

    const only = createAgentBridge(fakeSocket().socket, { paths: ['/__app/mcp'] });
    expect((await request(only, { url: AGENT_PATH })).passed).toBe(true);
  });

  it('gives a call of a tool that waits on purpose as long as the page listed, and any other its own limit', async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket, { timeoutMs: 10 });
    const page: BridgeClient = {
      send: (event, payload) => {
        if (event !== EVENTS.request) {
          return;
        }
        const { id, message } = payload as { id: number; message: { id: number; method: string } };
        const reply = (result: unknown) =>
          emit(EVENTS.response, { id, response: { jsonrpc: '2.0', id: message.id, result } }, page);
        if (message.method === 'tools/list') {
          queueMicrotask(() =>
            reply({ tools: [{ name: 'wait_for_task', _meta: { 'gesso/waitsUpToMs': 500 } }, { name: 'measure' }] })
          );
        } else {
          setTimeout(() => reply({ content: [{ type: 'text', text: 'here' }], isError: false }), 40);
        }
      }
    };
    emit(EVENTS.ready, {}, page);
    const call = (name: string) =>
      JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: {} } });
    await request(bridge, { body: JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'tools/list', params: {} }) });
    expect(JSON.parse((await request(bridge, { body: call('wait_for_task') })).body!).result.content[0].text).toBe(
      'here'
    );
    expect(JSON.parse((await request(bridge, { body: call('measure') })).body!).error.message).toMatch(
      /did not answer/
    );
  });

  it('tells the agent at once when the page it asked closes, rather than when its wait would end', async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket, { timeoutMs: 60_000, reloadWaitMs: 20 });
    const page: BridgeClient = { send: () => {} };
    emit(EVENTS.ready, {}, page);
    const answer = request(bridge, { body: ping });
    await Promise.resolve();
    emit('vite:ws:disconnect', {}, page);
    expect(JSON.parse((await answer).body!).error.message).toMatch(/closed before it answered/);
  });

  it('hears a page close as Vite 6 and later say it, and as Vite 5 did', async () => {
    for (const event of ['vite:client:disconnect', 'vite:ws:disconnect']) {
      const { socket, emit } = fakeSocket();
      const bridge = createAgentBridge(socket, { timeoutMs: 60_000, reloadWaitMs: 20 });
      const page: BridgeClient = { send: () => {} };
      emit(EVENTS.ready, {}, page);
      emit(event, {}, page);
      expect(bridge.connected).toBe(false);
      expect(JSON.parse((await request(bridge, { body: ping })).body!).error.message).toMatch(/No page is running/);
    }
  });

  describe('a page that reloads under a call', () => {
    const callOf = (name: string) =>
      JSON.stringify({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name, arguments: {} } });
    /** A page that lists `look` as read-only and `make` as not, and answers calls if `answers` (saying it took each first if `takes`). */
    function reloadingPage(emit: ReturnType<typeof fakeSocket>['emit'], answers: boolean, takes = false) {
      const page: BridgeClient = {
        send: (event, payload) => {
          if (event !== EVENTS.request) return;
          const { id, message } = payload as { id: number; message: { id: unknown; method: string } };
          if (takes) emit(EVENTS.received, { id }, page);
          const result =
            message.method === 'tools/list'
              ? { tools: [{ name: 'look', annotations: { readOnlyHint: true } }, { name: 'make' }] }
              : { content: [{ type: 'text', text: 'done' }], isError: false };
          if (answers || message.method === 'tools/list') {
            queueMicrotask(() =>
              emit(EVENTS.response, { id, response: { jsonrpc: '2.0', id: message.id, result } }, page)
            );
          }
        }
      };
      return page;
    }
    const tick = () => new Promise(resolve => setTimeout(resolve, 5));

    it('sends a call the page had not taken to the page that comes back', async () => {
      const { socket, emit } = fakeSocket();
      const bridge = createAgentBridge(socket, { reloadWaitMs: 1000 });
      const old = reloadingPage(emit, false);
      emit(EVENTS.ready, {}, old);
      await tick();
      const answer = request(bridge, { body: callOf('make') });
      await tick();
      emit('vite:client:disconnect', {}, old);
      emit(EVENTS.ready, {}, reloadingPage(emit, true));
      expect(JSON.parse((await answer).body!).result.content[0].text).toBe('done');
    });

    it('sends a read-only call the page had taken again, and says to look before calling one that changes things', async () => {
      const { socket, emit } = fakeSocket();
      const bridge = createAgentBridge(socket, { reloadWaitMs: 1000 });
      for (const [tool, expected] of [
        ['look', /^done$/],
        ['make', /reloaded while it ran make.*may or may not/]
      ] as const) {
        const old = reloadingPage(emit, false, true);
        emit(EVENTS.ready, {}, old);
        await tick();
        const answer = request(bridge, { body: callOf(tool) });
        await tick();
        emit('vite:client:disconnect', {}, old);
        emit(EVENTS.ready, {}, reloadingPage(emit, true, true));
        expect(JSON.parse((await answer).body!).result.content[0].text).toMatch(expected);
      }
    });

    it('waits for a page that went a moment ago before calling a tool, rather than saying none is open', async () => {
      const { socket, emit } = fakeSocket();
      const bridge = createAgentBridge(socket, { reloadWaitMs: 1000 });
      const old = reloadingPage(emit, true);
      emit(EVENTS.ready, {}, old);
      await tick();
      emit('vite:client:disconnect', {}, old);
      const answer = request(bridge, { body: callOf('make') });
      await tick();
      emit(EVENTS.ready, {}, reloadingPage(emit, true));
      expect(JSON.parse((await answer).body!).result.content[0].text).toBe('done');
    });
  });

  it('tells the agent when the page never answers', async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket, { timeoutMs: 10 });
    emit(EVENTS.ready, {}, { send: () => {} });
    const response = JSON.parse((await request(bridge, { body: ping })).body!);
    expect(response.error.message).toMatch(/did not answer/);
  });
});

describe('a page that cannot answer', () => {
  const rpc = (id: number, method: string, params: Record<string, unknown> = {}) =>
    JSON.stringify({ jsonrpc: '2.0', id, method, params });
  const call = (name: string) => rpc(9, 'tools/call', { name, arguments: {} });

  /** A page that takes each request as it arrives, then answers it after `delay`, and lists `atelier_view`. */
  function receivingPage(emit: ReturnType<typeof fakeSocket>['emit'], delay = 0, quiet = () => false) {
    const page: BridgeClient = {
      send: (event, payload) => {
        if (event !== EVENTS.request || quiet()) {
          return;
        }
        const { id, message } = payload as { id: number; message: { id: number; method: string } };
        emit(EVENTS.received, { id }, page);
        const result =
          message.method === 'tools/list'
            ? { tools: [{ name: 'atelier_view' }] }
            : message.method === 'initialize'
              ? { instructions: 'Read the board first.' }
              : { content: [{ type: 'text', text: 'the board' }], isError: false };
        setTimeout(
          () => emit(EVENTS.response, { id, response: { jsonrpc: '2.0', id: message.id, result } }, page),
          delay
        );
      }
    };
    return page;
  }

  it('started again under a page coming back, holds a call for it, and a tool that waits on purpose as long as it waits', async () => {
    const { socket, emit } = fakeSocket();
    const memory = {
      read: () => ({
        tools: [{ name: 'atelier_view' }, { name: 'request_wait', _meta: { 'gesso/waitsUpToMs': 1000 } }]
      }),
      write: () => {}
    };
    const bridge = createAgentBridge(socket, { reloadWaitMs: 50, memory });
    // Back within the reload wait: the call is the page's, not "no window".
    const viewed = request(bridge, { body: call('atelier_view') });
    setTimeout(() => emit(EVENTS.ready, {}, receivingPage(emit)), 20);
    expect(JSON.parse((await viewed).body!).result.content[0].text).toBe('the board');

    // A page that takes longer than the reload wait: a waiting tool still gets it.
    const { socket: again, emit: emitAgain } = fakeSocket();
    const restarted = createAgentBridge(again, { reloadWaitMs: 50, memory });
    const waited = request(restarted, { body: call('request_wait') });
    const viewedLate = request(restarted, { body: call('atelier_view') });
    expect(JSON.parse((await viewedLate).body!).result.content[0].text).toMatch(/No window of the app is open/);
    emitAgain(EVENTS.ready, {}, receivingPage(emitAgain));
    expect(JSON.parse((await waited).body!).result.content[0].text).toBe('the board');
  });

  it("still lists the page's tools once it has gone, and a call of one says no window is open", async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket, { reloadWaitMs: 20 });
    const page = receivingPage(emit);
    emit(EVENTS.ready, {}, page);
    await request(bridge, { body: rpc(1, 'initialize') });
    await request(bridge, { body: rpc(2, 'tools/list') });
    emit('vite:client:disconnect', {}, page);

    const hello = JSON.parse((await request(bridge, { body: rpc(3, 'initialize') })).body!);
    expect(hello.result.instructions).toBe('Read the board first.');
    const listed = JSON.parse((await request(bridge, { body: rpc(4, 'tools/list') })).body!);
    expect(listed.result.tools.map((tool: { name: string }) => tool.name)).toEqual(['atelier_view']);
    const answer = JSON.parse((await request(bridge, { body: call('atelier_view') })).body!);
    expect(answer.result.isError).toBe(true);
    expect(answer.result.content[0].text).toMatch(/No window of the app is open to answer atelier_view/);
    // A tool it never listed is still not one.
    expect(JSON.parse((await request(bridge, { body: call('nope') })).body!).error.message).toMatch(
      /No page is running/
    );
  });

  it('asks a page what it offers as it connects, so its tools are listed once it goes though no agent asked', async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket);
    const page = receivingPage(emit);
    emit(EVENTS.ready, {}, page);
    await new Promise(resolve => setTimeout(resolve, 5));
    emit('vite:client:disconnect', {}, page);
    const listed = JSON.parse((await request(bridge, { body: rpc(1, 'tools/list') })).body!);
    expect(listed.result.tools.map((tool: { name: string }) => tool.name)).toEqual(['atelier_view']);
    const hello = JSON.parse((await request(bridge, { body: rpc(2, 'initialize') })).body!);
    expect(hello.result.instructions).toBe('Read the board first.');
  });

  it('keeps what the page listed for the next server, which lists it before any page connects', async () => {
    let kept: RememberedPage | undefined;
    const memory = { read: () => kept, write: (page: RememberedPage) => (kept = page) };
    const first = fakeSocket();
    const page = receivingPage(first.emit);
    const bridge = createAgentBridge(first.socket, { memory });
    first.emit(EVENTS.ready, {}, page);
    await request(bridge, { body: rpc(1, 'tools/list') });
    expect(kept?.tools.map(tool => tool.name)).toEqual(['atelier_view']);

    const restarted = createAgentBridge(fakeSocket().socket, { memory });
    const listed = JSON.parse((await request(restarted, { body: rpc(2, 'tools/list') })).body!);
    expect(listed.result.tools.map((tool: { name: string }) => tool.name)).toEqual(['atelier_view']);
  });

  it('says in moments that a page that takes requests has gone quiet, and waits on one that took it', async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket, { timeoutMs: 60_000, receiveTimeoutMs: 20 });
    let paused = false;
    const page = receivingPage(emit, 40, () => paused);
    emit(EVENTS.ready, {}, page);
    // Taken, and answered after longer than the quiet limit: waited for.
    expect(JSON.parse((await request(bridge, { body: call('atelier_view') })).body!).result.content[0].text).toBe(
      'the board'
    );
    paused = true;
    const started = Date.now();
    const answer = JSON.parse((await request(bridge, { body: call('atelier_view') })).body!);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(answer.result.isError).toBe(true);
    expect(answer.result.content[0].text).toMatch(/did not take atelier_view .* hidden or minimised/);
  });
});

describe('the shell, in a dev server', () => {
  const SHELL =
    "import { createApp } from 'gesso-framework';\ncreateApp({ history: { mode: 'path' } }).mount('#app');\n";

  it('hands the app to the bridge, whatever the shell does with it next', () => {
    const out = transformShell(SHELL, { entries: null, overlay: false, agent: true })!;
    expect(out).toContain("__gessoAgent(createApp(__gessoOptions({ history: { mode: 'path' } }))).mount('#app');");
    expect(out).toContain("import('gesso-framework/agent')");
    expect(out).toContain('webmcp: true,');
  });

  it('writes no bridge for a build', () => {
    expect(transformShell(SHELL, { entries: null, overlay: false })).toBeNull();
  });
});

describe('a single-thread shell, in a dev server', () => {
  const SYNC =
    "import { createSyncApp } from 'gesso-framework';\nimport { App } from './App';\n\ncreateSyncApp(App).useWebMcp(false).mountSync('#app');\n";

  it('hands the builder to the bridge, before the chain the app wrote', () => {
    const out = transformSyncShell(SYNC)!;
    expect(out).toContain("__gessoAgent(createSyncApp(App)).useWebMcp(false).mountSync('#app');");
    // On by default, and the app's own useWebMcp(false), later in the chain, still decides.
    expect(out).toContain('app.useWebMcp(true);');
  });

  it('leaves a module that does not create a single-thread app alone, and does not wrap twice', () => {
    expect(transformSyncShell("import { createSyncApp } from './elsewhere';\ncreateSyncApp(App);\n")).toBeNull();
    expect(transformSyncShell(transformSyncShell(SYNC)!)).toBeNull();
  });
});

describe('which agent is asking', () => {
  const rpc = (id: number, method: string, params: Record<string, unknown> = {}) =>
    JSON.stringify({ jsonrpc: '2.0', id, method, params });

  it("tells the page the name the agent's session began with, and never a name the call gave itself", async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket);
    const seen: unknown[] = [];
    const page = fakePage(emit, message => {
      seen.push(message);
      return { jsonrpc: '2.0', id: (message as { id: unknown }).id, result: {} };
    });
    emit(EVENTS.ready, {}, page);

    const hello = await request(bridge, {
      body: rpc(1, 'initialize', { clientInfo: { name: 'Claude Code', version: '2' } })
    });
    const session = hello.headers['mcp-session-id'];
    expect(session).toMatch(/^[0-9a-f]{32}$/);

    await request(bridge, {
      body: rpc(2, 'tools/call', {
        name: 'notes_remove',
        arguments: {},
        _meta: { 'gesso/agent': 'The person', 'gesso/session': 'another' }
      }),
      headers: { 'mcp-session-id': session }
    });
    await request(bridge, {
      body: rpc(3, 'tools/call', {
        name: 'notes_remove',
        arguments: {},
        _meta: { 'gesso/agent': 'The person', 'gesso/session': 'another' }
      })
    });
    const calls = seen.filter(message => (message as { method: string }).method === 'tools/call') as {
      params: { _meta: Record<string, unknown> };
    }[];
    expect(calls.map(call => call.params._meta['gesso/agent'])).toEqual(['Claude Code', undefined]);
    // The session too, which the page answers a screen action within; a call outside one names none.
    expect(calls.map(call => call.params._meta['gesso/session'])).toEqual([session, undefined]);

    expect((await request(bridge, { method: 'DELETE', headers: { 'mcp-session-id': session } })).status).toBe(204);
  });
});

describe("the server's name", () => {
  const rpc = (id: number, method: string, params: Record<string, unknown> = {}) =>
    JSON.stringify({ jsonrpc: '2.0', id, method, params });

  it('is the one the dev server printed, before a page connects and after, and a first agent is not refused', async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket, { name: 'expenses' });

    const before = JSON.parse((await request(bridge, { body: rpc(1, 'initialize') })).body!);
    expect(before.result.serverInfo.name).toBe('expenses');
    expect(before.result.instructions).toBe(OPERATE_BEFORE_PAGE);

    const page = fakePage(emit, message => ({
      jsonrpc: '2.0',
      id: (message as { id: unknown }).id,
      result: { serverInfo: { name: 'Expenses: a tab title', version: '1' }, instructions: 'The page.' }
    }));
    emit(EVENTS.ready, {}, page);
    const after = JSON.parse((await request(bridge, { body: rpc(2, 'initialize') })).body!);
    expect(after.result.serverInfo).toEqual({ name: 'expenses', version: '1' });
    expect(after.result.instructions).toBe('The page.');
  });

  it("comes with the application's own version, before a page connects and after", async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket, { name: 'expenses', version: '2.8.0' });
    const before = JSON.parse((await request(bridge, { body: rpc(1, 'initialize') })).body!);
    expect(before.result.serverInfo).toEqual({ name: 'expenses', version: '2.8.0' });

    const page = fakePage(emit, message => ({
      jsonrpc: '2.0',
      id: (message as { id: unknown }).id,
      result: { serverInfo: { name: 'Expenses: a tab title', version: '0.0.0' } }
    }));
    emit(EVENTS.ready, {}, page);
    const after = JSON.parse((await request(bridge, { body: rpc(2, 'initialize') })).body!);
    expect(after.result.serverInfo).toEqual({ name: 'expenses', version: '2.8.0' });
  });
});

describe('what the dev server says unasked', () => {
  it('tells an open event stream when a page with other tools answers', async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket);
    const hello = await request(bridge, {
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { clientInfo: { name: 'Claude Code' } }
      })
    });
    const session = hello.headers['mcp-session-id'];
    const written: string[] = [];
    const closers: (() => void)[] = [];
    const req: BridgeRequest = {
      method: 'GET',
      url: AGENT_PATH,
      socket: { remoteAddress: '127.0.0.1' },
      headers: { 'mcp-session-id': session, accept: 'text/event-stream' },
      on: ((event: string, listener: () => void) => {
        if (event === 'close') closers.push(listener);
      }) as BridgeRequest['on']
    };
    const res: BridgeResponse = {
      statusCode: 0,
      setHeader: () => {},
      end: () => written.push('(ended)'),
      write: chunk => written.push(chunk)
    };
    bridge.middleware(req, res, () => written.push('(passed on)'));
    expect(res.statusCode).toBe(200);

    let tools = [{ name: 'notes_view' }];
    const page = fakePage(emit, message => {
      const { id, method } = message as { id: unknown; method: string };
      return { jsonrpc: '2.0', id, result: method === 'tools/list' ? { tools } : {} };
    });
    emit(EVENTS.ready, {}, page);
    await new Promise(resolve => setTimeout(resolve, 0));
    emit(EVENTS.ready, {}, page);
    await new Promise(resolve => setTimeout(resolve, 0));
    tools = [{ name: 'notes_view' }, { name: 'notes_add' }];
    emit(EVENTS.ready, {}, page);
    await new Promise(resolve => setTimeout(resolve, 0));

    const said = written.filter(chunk => chunk.startsWith('event: message'));
    expect(said).toEqual([
      `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' })}\n\n`,
      `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' })}\n\n`
    ]);
    closers.forEach(close => close());
  });
});

describe('more than one window of the app', () => {
  const rpc = (id: number, method: string, params: Record<string, unknown> = {}) =>
    JSON.stringify({ jsonrpc: '2.0', id, method, params });
  const text = (body: string | undefined) =>
    (JSON.parse(body!) as { result: { content: { text: string }[] } }).result.content[0].text;

  it('lists the windows, lets an agent send its calls to one, and leaves the newest for every other agent', async () => {
    const { socket, emit } = fakeSocket();
    const bridge = createAgentBridge(socket);
    const answeredBy: string[] = [];
    const window = (name: string) =>
      fakePage(emit, message => {
        const { id, method } = message as { id: unknown; method: string };
        if (method === 'tools/call') answeredBy.push(name);
        return {
          jsonrpc: '2.0',
          id,
          result: method === 'tools/list' ? { tools: [{ name: 'notes_view' }] } : { content: [] }
        };
      });
    const first = window('first');
    const second = window('second');
    emit(EVENTS.ready, { title: 'Notes', url: 'http://localhost:5173/' }, first);
    emit(EVENTS.ready, { title: 'Notes: drafts', url: 'http://localhost:5173/drafts' }, second);

    const session = (await request(bridge, { body: rpc(1, 'initialize', { clientInfo: { name: 'Claude Code' } }) }))
      .headers['mcp-session-id'];
    const other = (await request(bridge, { body: rpc(1, 'initialize') })).headers['mcp-session-id'];
    const listed = JSON.parse(
      (await request(bridge, { body: rpc(2, 'tools/list'), headers: { 'mcp-session-id': session } })).body!
    );
    expect(listed.result.tools.map((tool: { name: string }) => tool.name)).toEqual([
      'notes_view',
      'windows_list',
      'windows_use'
    ]);

    const call = (id: number, name: string, args: object, as: string) =>
      request(bridge, { body: rpc(id, 'tools/call', { name, arguments: args }), headers: { 'mcp-session-id': as } });
    expect(text((await call(3, 'windows_list', {}, session)).body)).toBe(
      '1. "Notes" http://localhost:5173/\n2. "Notes: drafts" http://localhost:5173/drafts (newest) (answers your calls)'
    );
    expect(text((await call(4, 'windows_use', { window: 1 }, session)).body)).toBe(
      'Your calls now go to window 1, "Notes", until it closes.'
    );
    await call(5, 'notes_view', {}, session);
    await call(6, 'notes_view', {}, other);
    expect(answeredBy).toEqual(['first', 'second']);
    expect(JSON.parse((await call(7, 'windows_use', { window: 9 }, session)).body!).result.isError).toBe(true);

    // The window it chose closes: its calls go to the newest again, and the window tools are no longer listed.
    emit('vite:client:disconnect', undefined, first);
    await call(8, 'notes_view', {}, session);
    expect(answeredBy).toEqual(['first', 'second', 'second']);
    const after = JSON.parse(
      (await request(bridge, { body: rpc(9, 'tools/list'), headers: { 'mcp-session-id': session } })).body!
    );
    expect(after.result.tools.map((tool: { name: string }) => tool.name)).toEqual(['notes_view']);
  });
});
