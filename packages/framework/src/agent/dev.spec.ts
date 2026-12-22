import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { connectDevAgent, DEV_AGENT_EVENTS, type DevAgentHot } from './dev';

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

describe('a page and the development agent bridge', () => {
  const ports: MessagePort[] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('document', { title: 'Shop' });
    vi.stubGlobal('location', { href: 'http://localhost:5173/' });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    ports.splice(0).forEach(port => port.close());
  });

  it('says it is open only once its app is mounted: before, it has no tools to list', () => {
    let mounted = false;
    const app = {
      openRenderPort: () => {
        if (!mounted) {
          return undefined;
        }
        const { port1, port2 } = new MessageChannel();
        ports.push(port1, port2);
        return port1;
      }
    };
    const hot = hotConnection();
    connectDevAgent(app, hot);
    const ready = () => hot.sent.filter(each => each.event === DEV_AGENT_EVENTS.ready);

    // Loading: a server that connects then hears nothing of it, so it lists the tools the page last listed.
    hot.hear('vite:ws:connect');
    vi.advanceTimersByTime(1000);
    expect(ready()).toEqual([]);

    mounted = true;
    vi.advanceTimersByTime(100);
    expect(ready()).toEqual([
      { event: DEV_AGENT_EVENTS.ready, data: { title: 'Shop', url: 'http://localhost:5173/' } }
    ]);

    // A dev server started again hears of it again, without a reload.
    hot.hear('vite:ws:connect');
    expect(ready()).toHaveLength(2);
  });

  it('says it is open at once when its app is mounted already', () => {
    const { port1, port2 } = new MessageChannel();
    ports.push(port1, port2);
    const hot = hotConnection();
    connectDevAgent({ openRenderPort: () => port1 }, hot);
    expect(hot.sent.map(each => each.event)).toEqual([DEV_AGENT_EVENTS.ready]);
  });
  it('says it is open when it connects, when it loaded before its dev server could hear it', () => {
    const { port1, port2 } = new MessageChannel();
    ports.push(port1, port2);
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
    expect(() => connectDevAgent({ openRenderPort: () => port1 }, hot)).not.toThrow();
    expect(hot.sent).toEqual([]);

    connected = true;
    hot.hear('vite:ws:connect');
    expect(hot.sent.map(each => each.event)).toEqual([DEV_AGENT_EVENTS.ready]);
  });
});
