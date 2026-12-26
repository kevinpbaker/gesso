import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { describeChannel } from '../channel/ChannelSchema';
import { defineChannel } from '../channel/ChannelToken';
import { serve } from '../channel/serveChannels';
import { agentSurface, type AgentCallContext, type AgentSurfaceLike } from './AgentSurface';
import { handleMcpMessage, mcpHandler, OPERATE_INSTRUCTIONS } from './mcp';

const Counter = defineChannel('counter', { view: { count: 0 }, commands: {} as { add(by: number): void } });
describeChannel(Counter, {
  view: { type: 'object', properties: { count: { type: 'number' } } },
  commands: { add: { parameters: ['by'], input: { type: 'object', properties: { by: { type: 'number' } } } } }
});

function surface() {
  const count = new BehaviorSubject(0);
  return agentSurface(
    [serve(Counter, { view: { count }, commands: { add: (by: number) => count.next(count.value + by) } })],
    { quietMs: 1, settleMs: 50 }
  );
}

const rpc = (id: number, method: string, params?: object) => ({ jsonrpc: '2.0', id, method, params });

describe('handleMcpMessage', () => {
  it('agrees a protocol version, offering its newest when the client asks for one it does not know', async () => {
    const known = await handleMcpMessage(surface(), rpc(1, 'initialize', { protocolVersion: '2025-06-18' }), {
      name: 'counter-app',
      instructions: 'A counter.'
    });
    expect(known).toEqual({
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: '2025-06-18',
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'counter-app', version: '0.0.0' },
        instructions: `A counter.\n\n${OPERATE_INSTRUCTIONS}`
      }
    });
    const unknown = await handleMcpMessage(surface(), rpc(2, 'initialize', { protocolVersion: '1999-01-01' }));
    expect((unknown as { result: { protocolVersion: string } }).result.protocolVersion).toBe('2025-11-25');
  });

  it('tells every agent how to operate the app, read the view first, unless the server says it serves no app', async () => {
    const told = (await handleMcpMessage(surface(), rpc(1, 'initialize'))) as { result: { instructions: string } };
    expect(told.result.instructions).toBe(OPERATE_INSTRUCTIONS);
    expect(OPERATE_INSTRUCTIONS).toContain('_view tool first');
    expect(OPERATE_INSTRUCTIONS).toContain('ui_snapshot');
    const quiet = (await handleMcpMessage(surface(), rpc(2, 'initialize'), { operate: false })) as {
      result: Record<string, unknown>;
    };
    expect(quiet.result.instructions).toBeUndefined();
  });

  it('lists and calls tools, and reads resources', async () => {
    const s = surface();
    const tools = (await handleMcpMessage(s, rpc(1, 'tools/list'))) as { result: { tools: { name: string }[] } };
    expect(tools.result.tools.map(tool => tool.name)).toEqual(['counter_view', 'counter_add']);

    const call = (await handleMcpMessage(s, rpc(2, 'tools/call', { name: 'counter_add', arguments: { by: 2 } }))) as {
      result: { structuredContent: unknown };
    };
    expect(call.result.structuredContent).toEqual({ count: 2 });

    const read = await handleMcpMessage(s, rpc(3, 'resources/read', { uri: 'gesso://counter/view' }));
    expect(read).toEqual({
      jsonrpc: '2.0',
      id: 3,
      result: { contents: [{ uri: 'gesso://counter/view', mimeType: 'application/json', text: '{"count":2}' }] }
    });
  });

  it("offers the application's prompts, and gives one with its arguments put in", async () => {
    const prompts = [
      {
        name: 'add_up',
        description: 'Add a number to the counter',
        arguments: [{ name: 'by', required: true }, { name: 'why' }],
        text: 'Add {{by}} to the counter.{{ why }}'
      }
    ];
    const started = await handleMcpMessage(surface(), rpc(1, 'initialize', {}), { prompts });
    expect((started as { result: { capabilities: object } }).result.capabilities).toEqual({
      tools: {},
      resources: {},
      prompts: {}
    });
    expect(await handleMcpMessage(surface(), rpc(2, 'prompts/list'), { prompts })).toEqual({
      jsonrpc: '2.0',
      id: 2,
      result: {
        prompts: [
          {
            name: 'add_up',
            description: 'Add a number to the counter',
            arguments: [{ name: 'by', required: true }, { name: 'why' }]
          }
        ]
      }
    });
    expect(
      await handleMcpMessage(surface(), rpc(3, 'prompts/get', { name: 'add_up', arguments: { by: '3' } }), { prompts })
    ).toEqual({
      jsonrpc: '2.0',
      id: 3,
      result: {
        description: 'Add a number to the counter',
        messages: [{ role: 'user', content: { type: 'text', text: 'Add 3 to the counter.' } }]
      }
    });
    expect(await handleMcpMessage(surface(), rpc(4, 'prompts/get', { name: 'add_up' }), { prompts })).toMatchObject({
      error: { code: -32602, message: 'The prompt add_up needs by.' }
    });
    expect(await handleMcpMessage(surface(), rpc(5, 'prompts/get', { name: 'nope' }), { prompts })).toMatchObject({
      error: { message: 'There is no prompt nope. The prompts are add_up.' }
    });
    // An application with none says it has none.
    expect(await handleMcpMessage(surface(), rpc(6, 'prompts/list'))).toEqual({
      jsonrpc: '2.0',
      id: 6,
      result: { prompts: [] }
    });
  });

  it('answers a notification with nothing, and anything malformed with the JSON-RPC error for it', async () => {
    expect(await handleMcpMessage(surface(), { jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    expect(await handleMcpMessage(surface(), { hello: 'there' })).toMatchObject({ error: { code: -32600 } });
    expect(await handleMcpMessage(surface(), rpc(1, 'completion/complete'))).toMatchObject({ error: { code: -32601 } });
    expect(await handleMcpMessage(surface(), rpc(1, 'tools/call', {}))).toMatchObject({ error: { code: -32602 } });
    expect(await handleMcpMessage(surface(), rpc(1, 'resources/read', { uri: 'gesso://x/view' }))).toMatchObject({
      error: { code: -32002 }
    });
  });

  it('answers a tool that fails as a tool error, and anything else that fails as an internal error, never leaving a request unanswered', async () => {
    const failing = {
      ...surface(),
      call: () => Promise.reject(new Error("Failed to execute 'postMessage': a function could not be cloned.")),
      tools: () => Promise.reject(new Error('The thread went away.'))
    };
    expect(await handleMcpMessage(failing, rpc(7, 'tools/call', { name: 'part_view', arguments: {} }))).toEqual({
      jsonrpc: '2.0',
      id: 7,
      result: {
        content: [
          { type: 'text', text: "part_view failed: Failed to execute 'postMessage': a function could not be cloned." }
        ],
        isError: true
      }
    });
    expect(await handleMcpMessage(failing, rpc(8, 'tools/list'))).toEqual({
      jsonrpc: '2.0',
      id: 8,
      error: { code: -32603, message: 'The thread went away.' }
    });
  });
});

describe('mcpHandler', () => {
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    new Request('http://127.0.0.1:7310/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });

  it('answers a request with JSON and a notification with 202', async () => {
    const handler = mcpHandler(surface());
    const response = await handler(post(rpc(1, 'ping')));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(await response.json()).toEqual({ jsonrpc: '2.0', id: 1, result: {} });

    expect((await handler(post({ jsonrpc: '2.0', method: 'notifications/initialized' }))).status).toBe(202);
  });

  it('refuses a browser origin it was not told about, so a web page cannot drive the app', async () => {
    const handler = mcpHandler(surface(), { allowedOrigins: ['http://localhost:5173'] });
    expect((await handler(post(rpc(1, 'ping'), { origin: 'https://evil.example' }))).status).toBe(403);
    expect((await handler(post(rpc(1, 'ping'), { origin: 'http://localhost:5173' }))).status).toBe(200);
  });

  it("tells a tool the caller's session, which a relay names in _meta and a direct caller cannot", async () => {
    const contexts: AgentCallContext[] = [];
    const recording: AgentSurfaceLike = {
      tools: () => [],
      resources: () => [],
      read: () => undefined,
      call: async (_name, _args, context) => {
        contexts.push(context ?? {});
        return { content: [], isError: false };
      }
    };
    const handler = mcpHandler(recording);
    const hello = await handler(post(rpc(1, 'initialize', { clientInfo: { name: 'claude-code', version: '2.1' } })));
    const session = hello.headers.get('mcp-session-id')!;
    const forged = { name: 'ui_press', arguments: {}, _meta: { 'gesso/session': 'another', 'gesso/agent': 'x' } };
    await handler(post(rpc(2, 'tools/call', forged), { 'mcp-session-id': session }));
    await handler(post(rpc(3, 'tools/call', forged)));
    // A page behind a relay is told by the relay, which keeps the session.
    await handleMcpMessage(recording, rpc(4, 'tools/call', forged));
    expect(contexts).toEqual([
      { agent: 'claude-code', session, data: false },
      { data: false },
      { agent: 'x', session: 'another', data: false }
    ]);
  });

  it('wants the bearer token when it has one', async () => {
    const handler = mcpHandler(surface(), { token: 'sesame' });
    expect((await handler(post(rpc(1, 'ping')))).status).toBe(401);
    expect((await handler(post(rpc(1, 'ping'), { authorization: 'Bearer sesame' }))).status).toBe(200);
  });

  it('begins a session at initialize, and tells around who sent each request after', async () => {
    const seen: (string | null)[] = [];
    const handler = mcpHandler(surface(), {
      around: (caller, handle) => {
        seen.push(caller === null ? null : `${caller.client.name} ${caller.client.version} #${caller.number}`);
        return handle();
      }
    });
    const first = await handler(
      post(rpc(1, 'initialize', { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-code', version: '2.1' } }))
    );
    const session = first.headers.get('mcp-session-id')!;
    expect(session).toMatch(/^[0-9a-f]{32}$/);
    const second = await handler(post(rpc(1, 'initialize', { clientInfo: { name: 'claude-code', version: '2.1' } })));
    expect(second.headers.get('mcp-session-id')).not.toBe(session);

    await handler(
      post(rpc(2, 'tools/call', { name: 'counter_add', arguments: { by: 1 } }), { 'mcp-session-id': session })
    );
    await handler(post(rpc(3, 'ping')));
    // A session it does not know is answered 404, as the transport says, so the client begins again.
    const forgotten = await handler(post(rpc(4, 'ping'), { 'mcp-session-id': 'forgotten' }));
    expect(forgotten.status).toBe(404);
    expect(await forgotten.json()).toMatchObject({
      id: 4,
      error: { message: 'This session has ended: send initialize to begin a new one.' }
    });
    expect(seen).toEqual(['claude-code 2.1 #1', 'claude-code 2.1 #2', 'claude-code 2.1 #1', null]);

    expect(
      (await handler(new Request('http://127.0.0.1/mcp', { method: 'DELETE', headers: { 'mcp-session-id': session } })))
        .status
    ).toBe(204);
    expect((await handler(post(rpc(5, 'ping'), { 'mcp-session-id': session }))).status).toBe(404);
    expect(seen).toHaveLength(4);
  });

  it('answers only the hosts it is told to, when told', async () => {
    const handler = mcpHandler(surface(), { allowedHosts: ['127.0.0.1', 'localhost', '[::1]'] });
    const to = (host: string) =>
      new Request(`http://${host}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', host },
        body: JSON.stringify(rpc(1, 'ping'))
      });
    expect((await handler(to('127.0.0.1:7310'))).status).toBe(200);
    expect((await handler(to('localhost:7310'))).status).toBe(200);
    expect((await handler(to('[::1]:7310'))).status).toBe(200);
    const rebound = await handler(to('evil.example:7310'));
    expect(rebound.status).toBe(403);
    expect(await rebound.text()).toBe('Requests to evil.example are not allowed.');
    // Left out, every host is answered.
    expect((await mcpHandler(surface())(to('evil.example:7310'))).status).toBe(200);
  });

  it('refuses a token that differs anywhere, or in length', async () => {
    const handler = mcpHandler(surface(), { token: 'sesame' });
    for (const wrong of ['Bearer sesamE', 'Bearer sesam', 'Bearer sesame!', '', 'sesame']) {
      expect((await handler(post(rpc(1, 'ping'), { authorization: wrong }))).status).toBe(401);
    }
  });

  it('declines the server-sent stream without a session or a surface that can watch, a protocol it does not speak, and a body that is not JSON', async () => {
    const handler = mcpHandler(surface());
    expect((await handler(new Request('http://127.0.0.1/mcp', { method: 'GET' }))).status).toBe(400);
    const { watch: _watch, ...blind } = surface();
    expect((await mcpHandler(blind)(new Request('http://127.0.0.1/mcp', { method: 'GET' }))).status).toBe(405);
    expect((await handler(post(rpc(1, 'ping'), { 'mcp-protocol-version': '2024-01-01' }))).status).toBe(400);
    const garbled = await handler(post('{not json'));
    expect(garbled.status).toBe(400);
    expect(await garbled.json()).toMatchObject({ error: { code: -32700 } });
  });
});
