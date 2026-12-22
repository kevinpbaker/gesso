import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { UiImage } from '../properties/UiImage';
import { FetchQueue, FetchTimeoutError } from './FetchQueue';
import { DefaultImageResolver } from './ImageResolver';

function fakeBitmap(): UiImage {
  return { width: 1, height: 1, close: vi.fn() } as unknown as UiImage;
}

/** A fetch per source that answers only when told to, and remembers its signal. */
function controlledFetch() {
  const calls = new Map<string, { signal: AbortSignal | undefined; answer: () => void }>();
  const fetch = (source: string, signal?: AbortSignal): Promise<Blob> =>
    new Promise<Blob>((done, fail) => {
      calls.set(source, { signal, answer: () => done(new Blob()) });
      signal?.addEventListener('abort', () => fail(signal.reason));
    });
  return { fetch, calls, started: () => [...calls.keys()] };
}

describe('DefaultImageResolver fetching', () => {
  it('aborts the fetch of a source whose last holder releases it before it lands', async () => {
    const control = controlledFetch();
    const resolver = new DefaultImageResolver({
      fetch: control.fetch,
      decode: () => Promise.resolve(fakeBitmap()),
      queue: new FetchQueue()
    });
    const result = resolver.resolve('/a.png');
    const caught = result.catch((error: unknown) => error);
    resolver.release('/a.png');
    expect(((await caught) as Error).name).toBe('AbortError');
    expect(control.calls.get('/a.png')!.signal!.aborted).toBe(true);
    expect(resolver.size).toBe(0);
  });

  it('does not start a queued source that was released, and gives its place to the next', async () => {
    const control = controlledFetch();
    const resolver = new DefaultImageResolver({
      fetch: control.fetch,
      decode: () => Promise.resolve(fakeBitmap()),
      queue: new FetchQueue({ concurrency: 1 })
    });
    resolver.resolve('/first.png').catch(() => {});
    resolver.resolve('/scrolled-past.png').catch(() => {});
    const wanted = resolver.resolve('/wanted.png');
    resolver.release('/scrolled-past.png');
    await Promise.resolve();
    control.calls.get('/first.png')!.answer();
    await vi.waitFor(() => expect(control.started()).toContain('/wanted.png'));
    expect(control.started()).not.toContain('/scrolled-past.png');
    control.calls.get('/wanted.png')!.answer();
    await expect(wanted).resolves.toBeDefined();
  });

  it('keeps the fetch when the source is asked for again in the same frame it was released', async () => {
    const control = controlledFetch();
    const resolver = new DefaultImageResolver({
      fetch: control.fetch,
      decode: () => Promise.resolve(fakeBitmap()),
      queue: new FetchQueue()
    });
    const first = resolver.resolve('/morph.png');
    first.catch(() => {});
    resolver.release('/morph.png');
    const second = resolver.resolve('/morph.png');
    await Promise.resolve();
    expect(control.calls.get('/morph.png')!.signal!.aborted).toBe(false);
    control.calls.get('/morph.png')!.answer();
    expect(await second).toBe(await first);
  });

  it('fetches a source a holder says is on screen before those nobody can see', async () => {
    const control = controlledFetch();
    const resolver = new DefaultImageResolver({
      fetch: control.fetch,
      decode: () => Promise.resolve(fakeBitmap()),
      queue: new FetchQueue({ concurrency: 1 })
    });
    for (const source of ['/busy.png', '/off-1.png', '/off-2.png', '/seen.png']) {
      resolver.resolve(source).catch(() => {});
    }
    resolver.prioritize('/seen.png', true);
    // Seen and then scrolled away again: back in line with the rest.
    resolver.prioritize('/off-1.png', true);
    resolver.prioritize('/off-1.png', false);
    control.calls.get('/busy.png')!.answer();
    await vi.waitFor(() => expect(control.started()).toHaveLength(2));
    expect(control.started()[1]).toBe('/seen.png');
  });

  it('rejects a source that times out with FetchTimeoutError and fetches it afresh when asked again', async () => {
    vi.useFakeTimers();
    try {
      const control = controlledFetch();
      const resolver = new DefaultImageResolver({
        fetch: control.fetch,
        decode: () => Promise.resolve(fakeBitmap()),
        queue: new FetchQueue({ timeoutMs: 1000 })
      });
      const caught = resolver.resolve('/slow.png').catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(1000);
      expect(await caught).toBeInstanceOf(FetchTimeoutError);
      expect(resolver.size).toBe(0);

      const again = resolver.resolve('/slow.png');
      control.calls.get('/slow.png')!.answer();
      await expect(again).resolves.toBeDefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads a data url in place, with no place in the queue', async () => {
    const queue = new FetchQueue({ concurrency: 1 });
    queue.add(() => new Promise(() => {}), { label: 'the stalled one' });
    const resolver = new DefaultImageResolver({
      fetch: () => Promise.resolve(new Blob()),
      decode: () => Promise.resolve(fakeBitmap()),
      queue
    });
    await expect(resolver.resolve('data:image/png;base64,AAAA')).resolves.toBeDefined();
  });
});

/**
 * The fault the Mockz agent editor met: a board of about 2000 pictures
 * against an image server that had stopped answering. Every new source
 * started its own request at once, so the open requests grew with the
 * board until Chrome refused every request of the page, the agent's own
 * included, with `net::ERR_INSUFFICIENT_RESOURCES`.
 *
 * A real server and the platform's own `fetch`, not a double: what is
 * counted is the requests that reach the server and stay open.
 */
describe('DefaultImageResolver against a server that never answers', () => {
  let server: Server | null = null;
  const hanging: ServerResponse[] = [];

  afterEach(async () => {
    hanging.forEach(response => response.destroy());
    hanging.length = 0;
    await new Promise<void>(done => (server === null ? done() : server.close(() => done())));
    server = null;
  });

  async function stalledServer(): Promise<{ origin: string; open: () => number }> {
    let open = 0;
    server = createServer((request: IncomingMessage, response: ServerResponse) => {
      open++;
      hanging.push(response);
      request.on('close', () => open--);
    });
    await new Promise<void>(done => server!.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    return { origin: `http://127.0.0.1:${port}`, open: () => open };
  }

  async function settle(open: () => number, expected: number): Promise<number> {
    // The requests reach the server over a real socket: wait until the
    // count stops moving, or reaches what the test expects.
    let last = -1;
    for (let round = 0; round < 100; round++) {
      await new Promise(resolve => setTimeout(resolve, 20));
      const now = open();
      if (now === expected || (now === last && now > 0)) {
        return now;
      }
      last = now;
    }
    return open();
  }

  it('keeps no more than its limit open however many sources are asked for', async () => {
    const { origin, open } = await stalledServer();
    const resolver = new DefaultImageResolver({ decode: () => Promise.reject(new Error('not reached')) });
    for (let index = 0; index < 200; index++) {
      resolver.resolve(`${origin}/picture-${index}.png`).catch(() => {});
    }
    // Unbounded, this was 200 open requests and climbing with the board.
    // All to one host, so the per-host limit (4) is what holds, leaving
    // the page connections of its own to that server.
    expect(await settle(open, 4)).toBe(4);
    resolver.dispose();
    // Disposing aborts the requests it had open.
    expect(await settle(open, 0)).toBe(0);
  });
});
