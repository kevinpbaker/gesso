import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { connectDevAgent, DEV_AGENT_EVENTS, type DevAgentHot } from './dev';
import { serveAgentPort } from './remote';
import type { AgentTool } from './AgentSurface';

/** A page's HMR connection, as the bridge uses it: what it sent, and a way to say what the server sends. */
function hotConnection(): DevAgentHot & {
  sent: { event: string; data?: unknown }[];
  hear(event: string, data?: unknown): void;
} {
  const listeners = new Map<string, ((data: never) => void)[]>();
  const sent: { event: string; data?: unknown }[] = [];
  return {
    sent,
    send: (event, data) => void sent.push({ event, data }),
    on: (event, listener) => void listeners.set(event, [...(listeners.get(event) ?? []), listener]),
    hear: (event, data) => listeners.get(event)?.forEach(listener => listener(data as never))
  };
}

const VIEW: AgentTool = {
  name: 'shop_view',
  description: 'The shop.',
  inputSchema: { type: 'object' },
  annotations: { readOnlyHint: true, openWorldHint: false }
};

describe('a page and the development agent bridge', () => {
  const closing: (() => void)[] = [];
  beforeEach(() => {
    vi.stubGlobal('document', { title: 'Shop' });
    vi.stubGlobal('location', { href: 'http://localhost:5173/' });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    closing.splice(0).forEach(close => close());
  });

  /** An app whose render worker is started by `mount`, and lists `tools` as its surface has them. */
  function app() {
    const state = { mounted: false, tools: [] as AgentTool[] };
    return {
      state,
      openRenderPort: () => {
        if (!state.mounted) {
          return undefined;
        }
        const { port1, port2 } = new MessageChannel();
        closing.push(() => (port1.close(), port2.close()));
        serveAgentPort(port2, () => ({
          tools: () => state.tools,
          call: async () => ({ content: [], isError: false }),
          resources: () => [],
          read: async () => undefined
        }));
        return port1;
      }
    };
  }
  const ready = (hot: ReturnType<typeof hotConnection>) =>
    hot.sent.filter(each => each.event === DEV_AGENT_EVENTS.ready);

  it('says it is open only once its app lists its tools: before, there were none to list', async () => {
    const shop = app();
    const hot = hotConnection();
    connectDevAgent(shop, hot);

    // Loading, then mounted with its tools not set up: a server that connects hears nothing of it.
    hot.hear('vite:ws:connect');
    await new Promise(done => setTimeout(done, 300));
    shop.state.mounted = true;
    await new Promise(done => setTimeout(done, 300));
    expect(ready(hot)).toEqual([]);

    shop.state.tools = [VIEW];
    await vi.waitFor(() =>
      expect(ready(hot)).toEqual([
        { event: DEV_AGENT_EVENTS.ready, data: { title: 'Shop', url: 'http://localhost:5173/' } }
      ])
    );

    // A dev server started again hears of it again, without a reload.
    hot.hear('vite:ws:connect');
    expect(ready(hot)).toHaveLength(2);
  });

  it('says it is open when it connects, when it loaded before its dev server could hear it', async () => {
    const shop = app();
    shop.state.mounted = true;
    shop.state.tools = [VIEW];
    const hot = hotConnection();
    let connected = false;
    // As Vite's client does: a page reloaded as its server came back sends before it connects, and is refused.
    const send = hot.send;
    hot.send = (event, data) => {
      if (!connected) {
        throw new Error('send was called before connect');
      }
      send(event, data);
    };
    expect(() => connectDevAgent(shop, hot)).not.toThrow();
    await new Promise(done => setTimeout(done, 300));
    expect(hot.sent).toEqual([]);

    connected = true;
    hot.hear('vite:ws:connect');
    expect(hot.sent.map(each => each.event)).toEqual([DEV_AGENT_EVENTS.ready]);
  });
});
