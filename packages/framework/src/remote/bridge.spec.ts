/**
 * The bridge end to end, in one process.
 *
 * A channel is served the way an application serves one in the main
 * process, a replica is built the way the render worker builds one,
 * and between them are the two pumps joined by a fake RPC pair that
 * does what Electrobun's does: carries a frame, in order, one way.
 *
 * Nothing here mocks the channel layer. If `provide` or the handshake
 * changes shape, this fails, which is the point.
 */
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ChannelReplica } from '../channel/ChannelReplica';
import type { ChannelPort } from '../channel/ChannelProtocol';
import { channel } from '../channel/ChannelToken';
import type { ServedChannel } from '../channel/serveChannels';
import { portHandle } from '../worker/WorkerPorts';

import type { GessoFrame } from './frames';
import { createRemoteBridge, type RemoteBridge } from './bridge';
import { serveRemoteChannels, type RemoteChannelHost } from './host';

interface CatalogueView {
  title: string;
  items: string[];
}

interface CatalogueCommands {
  add: (item: string) => void;
  /** Answers when the test lets it, so a connection can go while it is out. */
  find: (item: string) => Promise<{ item: string; bytes: Uint8Array }>;
}

const Catalogue = channel<CatalogueView, CatalogueCommands>('catalogue', { title: '', items: [] });

/**
 * A record of what crossed, in order.
 *
 * Delivery itself is synchronous in the `send` callbacks below, which
 * is stricter than the real transport rather than looser: a frame is
 * handed over the moment it is produced, so nothing here can pass by
 * relying on a queue settling.
 */
function rpcPair(): { toWindow: GessoFrame[]; toMain: GessoFrame[] } {
  return { toWindow: [], toMain: [] };
}

describe('the bridge, end to end', () => {
  let items: BehaviorSubject<string[]>;
  let title: BehaviorSubject<string>;
  let added: string[];
  let served: ServedChannel[];

  beforeEach(() => {
    items = new BehaviorSubject<string[]>(['first']);
    title = new BehaviorSubject<string>('Catalogue');
    added = [];
    served = [
      {
        token: Catalogue,
        source: {
          view: { title, items },
          commands: {
            add: (item: string) => {
              added.push(item);
              items.next([...items.value, item]);
            },
            find: async (item: string) => {
              if (item === 'never') {
                await new Promise(() => {});
              }
              if (!items.value.includes(item)) {
                throw new RangeError(`There is no ${item}.`);
              }
              return { item, bytes: new Uint8Array([1, 2, 3]) };
            }
          }
        }
      }
    ];
  });

  /**
   * Stands the whole thing up: a host in "the main process", a bridge
   * in "the window", the shell's hub handshake, and a replica in "the
   * render worker".
   */
  async function stand(chunkBytes?: number): Promise<{
    replica: ChannelReplica<CatalogueView, CatalogueCommands>;
    settle: () => Promise<void>;
    frames: { toWindow: GessoFrame[]; toMain: GessoFrame[] };
    host: RemoteChannelHost;
    bridge: RemoteBridge;
  }> {
    const pair = rpcPair();
    let host!: RemoteChannelHost;
    let bridge!: RemoteBridge;
    bridge = createRemoteBridge({
      send: frame => {
        pair.toMain.push(frame);
        host.receive(frame);
      },
      chunkBytes
    });
    host = serveRemoteChannels(served, {
      send: frame => {
        pair.toWindow.push(frame);
        bridge.receive(frame);
      },
      chunkBytes
    });

    // The shell's half: it posts the hub handshake to whatever it was
    // given as an application layer, exactly as `WorkerApp` does.
    const hub = new MessageChannel();
    bridge.endpoint.postMessage({ type: 'gesso:hub' }, [hub.port2]);

    // The render worker's half: it opens a named port on the hub and
    // builds a replica over it.
    const handle = portHandle(hub.port1);
    // The same cast `createChannelRegistry` makes: a `MessagePort` is a
    // `ChannelPort`, and only the DOM's `this`-typed `onmessage` says otherwise.
    const replica = new ChannelReplica(Catalogue, handle.open(Catalogue.name) as unknown as ChannelPort);

    const settle = async (): Promise<void> => {
      for (let turn = 0; turn < 20; turn++) {
        await Promise.resolve();
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    };
    await settle();
    return { replica, settle, frames: pair, host, bridge };
  }

  it('replicates a channel from the main process into the window', async () => {
    const { replica, settle } = await stand();
    expect(replica.view.title.value).toBe('Catalogue');
    expect(replica.view.items.value).toEqual(['first']);

    title.next('Everything');
    await settle();
    expect(replica.view.title.value).toBe('Everything');
  });

  it('carries a command back the other way', async () => {
    const { replica, settle } = await stand();
    replica.send.add('second');
    await settle();
    expect(added).toEqual(['second']);
    expect(replica.view.items.value).toEqual(['first', 'second']);
  });

  it('carries what a request answered back across, bytes and failures included', async () => {
    const { replica } = await stand();
    expect(await replica.request.find('first')).toEqual({ item: 'first', bytes: new Uint8Array([1, 2, 3]) });
    await expect(replica.request.find('ninth')).rejects.toMatchObject({
      name: 'RangeError',
      message: 'There is no ninth.'
    });
  });

  it.each(['bridge', 'host'] as const)('rejects a request in the air when the %s goes', async end => {
    const stood = await stand();
    const find = stood.replica.request.find('never');
    await stood.settle();
    stood[end].dispose();
    await expect(find).rejects.toThrow(/Channel 'catalogue' closed/);
    // A save pressed after the connection went is told at once.
    await expect(stood.replica.request.add('late')).rejects.toThrow(/Channel 'catalogue' closed/);
  });

  it('opens one stream per channel, named by the channel', async () => {
    const { frames } = await stand();
    const opens = frames.toMain.filter(frame => frame.kind === 'open');
    expect(opens).toEqual([{ kind: 'open', stream: 1, name: 'catalogue' }]);
  });

  it('splits a patch too large for the transport and puts it back together', async () => {
    const { replica, settle, frames } = await stand(256);
    const many = Array.from({ length: 400 }, (_, index) => `row ${index}`);
    items.next(many);
    await settle();

    const split = frames.toWindow.filter(frame => frame.kind === 'data' && frame.parts !== undefined);
    expect(split.length).toBeGreaterThan(1);
    expect(replica.view.items.value).toEqual(many);
  });

  it('serves two windows from one source, each keeping its own record', async () => {
    const first = await stand();
    const second = await stand();
    title.next('Both');
    await first.settle();
    await second.settle();
    expect(first.replica.view.title.value).toBe('Both');
    expect(second.replica.view.title.value).toBe('Both');
  });

  it('answers a channel nothing serves, through the synthetic port', async () => {
    // The shim reuses `servePorts` rather than answering handshakes
    // itself, so a misspelled channel name is as loud here as it is in
    // a worker. That answer has to come back over a stream.
    const sent: GessoFrame[] = [];
    const host = serveRemoteChannels(served, { send: frame => sent.push(frame) });
    host.receive({ kind: 'open', stream: 9, name: 'catalog' });

    const answers = sent.filter(frame => frame.kind === 'data' && frame.stream === 9);
    expect(answers).toHaveLength(1);
    const message = JSON.parse((answers[0] as { body: string }).body) as { type: string; message: string };
    expect(message.type).toBe('port:error');
    expect(message.message).toContain("Nothing is served under 'catalog'");
    expect(message.message).toContain('catalogue');
    host.dispose();
  });

  it('stops pumping once disposed', async () => {
    const { host, bridge, settle, frames } = await stand();
    host.dispose();
    bridge.dispose();
    const before = frames.toWindow.length + frames.toMain.length;
    title.next('After the window closed');
    await settle();
    expect(frames.toWindow.length + frames.toMain.length).toBe(before);
  });
});

describe('the appearance the page is asked for', () => {
  // What `createDesktopApp` draws a window's title bar in.
  function pair() {
    const preferences: string[] = [];
    let host: RemoteChannelHost | undefined;
    const bridge: RemoteBridge = createRemoteBridge({ send: frame => host!.receive(frame) });
    host = serveRemoteChannels([], {
      send: frame => bridge.receive(frame),
      onColorSchemePreference: preference => preferences.push(preference)
    });
    return { bridge, host, preferences };
  }

  it('crosses from the page to the other process, auto included', () => {
    const { bridge, preferences } = pair();
    bridge.endpoint.colorSchemePreference!('light');
    bridge.endpoint.colorSchemePreference!('auto');
    expect(preferences).toEqual(['light', 'auto']);
  });

  it('is not sent once the bridge is disposed', () => {
    const { bridge, preferences } = pair();
    bridge.dispose();
    bridge.endpoint.colorSchemePreference!('dark');
    expect(preferences).toEqual([]);
  });

  it('is ignored when it is not one the host knows', () => {
    const { host, preferences } = pair();
    host.receive({ kind: 'control', name: 'colorSchemePreference', body: JSON.stringify({ preference: 'sepia' }) });
    expect(preferences).toEqual([]);
  });
});

describe('a page that is loaded again over the same transport', () => {
  // What a webview is after its process died: a new page, whose bridge
  // numbers its streams from 1 as the old one did, and a host that never
  // heard the old one go.
  function pair() {
    const title = new BehaviorSubject('one');
    const heard: string[] = [];
    let bridge!: RemoteBridge;
    const toPage: GessoFrame[] = [];
    const host = serveRemoteChannels(
      [{ token: Catalogue, source: { view: { title, items: new BehaviorSubject([]) } } }],
      {
        send: frame => {
          toPage.push(frame);
          bridge.receive(frame);
        },
        onReload: () => heard.push('reload'),
        onRoute: url => heard.push(url),
        onAlive: page => heard.push(page.printing ? 'printing' : page.hidden ? 'hidden' : 'alive'),
        onNative: async () => ({ outcome: 'ok' }) as never
      }
    );
    const load = (): ChannelReplica<CatalogueView, object> => {
      bridge = createRemoteBridge({ send: frame => host.receive(frame) });
      const hub = new MessageChannel();
      bridge.endpoint.postMessage({ type: 'gesso:hub' }, [hub.port2]);
      return new ChannelReplica(Catalogue, portHandle(hub.port1).open(Catalogue.name) as unknown as ChannelPort);
    };
    const settle = () => new Promise(resolve => setTimeout(resolve, 20));
    return { host, load, title, toPage, heard, settle, bridge: () => bridge };
  }

  it('serves the new page, and only that one', async () => {
    const { load, title, toPage, heard, settle } = pair();
    load();
    await settle();
    expect(heard).toEqual([]);

    const replica = load();
    await settle();
    expect(heard).toEqual(['reload']);
    expect(replica.view.title.value).toBe('one');

    // The old page's connection would patch the new one's stream a second time.
    toPage.length = 0;
    title.next('two');
    await settle();
    expect(replica.view.title.value).toBe('two');
    expect(toPage.filter(frame => frame.kind === 'data')).toHaveLength(1);
  });

  it('is not told that the streams of the page before it closed', async () => {
    const { load, toPage, settle } = pair();
    load();
    await settle();
    load();
    await settle();
    expect(toPage.filter(frame => frame.kind === 'close')).toEqual([]);
  });

  it('has a native stream of its own', async () => {
    const { load, bridge, host, settle } = pair();
    load();
    bridge().native.listen(() => {});
    await settle();
    load();
    await settle();
    expect(host.sendNativeEvent({ type: 'menu', action: 'open' })).toBe(false);
    await expect(bridge().native.perform({ op: 'capabilities' })).resolves.toEqual({ outcome: 'ok' });
  });

  it('answers whether it is running, and says where it is', () => {
    const { load, bridge, host, heard } = pair();
    load();
    host.ping();
    bridge().endpoint.routeChanged!('/orders/7');
    expect(heard).toEqual(['alive', '/orders/7']);
    bridge().dispose();
    bridge().endpoint.routeChanged!('/orders/8');
    host.ping();
    expect(heard).toEqual(['alive', '/orders/7']);
  });

  it('says so as it is hidden, shown or held by a print dialog, once it has been asked', () => {
    const view = new EventTarget();
    const page = Object.assign(new EventTarget(), { hidden: false, defaultView: view });
    vi.stubGlobal('document', page);
    const { load, bridge, host, heard } = pair();
    load();
    page.dispatchEvent(new Event('visibilitychange'));
    expect(heard).toEqual([]);

    host.ping();
    host.ping();
    page.hidden = true;
    page.dispatchEvent(new Event('visibilitychange'));
    page.hidden = false;
    page.dispatchEvent(new Event('visibilitychange'));
    view.dispatchEvent(new Event('beforeprint'));
    view.dispatchEvent(new Event('afterprint'));
    expect(heard).toEqual(['alive', 'alive', 'hidden', 'alive', 'printing', 'alive']);

    bridge().dispose();
    page.dispatchEvent(new Event('visibilitychange'));
    expect(heard).toHaveLength(6);
    vi.unstubAllGlobals();
  });

  it('says that it is printing before the dialog of its own pages can hold it, and until that is over', async () => {
    // Its own frame prints, so the window hears no `beforeprint`.
    const { load, bridge, host, heard } = pair();
    let close!: () => void;
    const dialog = new Promise<void>(resolve => (close = resolve));
    const printPages = vi.fn(() => (heard.push('dialog'), dialog.then(() => ({ outcome: 'ok' as const }))));
    vi.doMock('../app/printPages', () => ({ printPages }));
    vi.stubGlobal('window', {});
    load();
    const printed = bridge().native.perform({ op: 'print', pages: ['<svg/>'], width: 816, height: 1056 });
    await vi.waitFor(() => expect(printPages).toHaveBeenCalled());
    host.ping();
    close();
    await expect(printed).resolves.toEqual({ outcome: 'ok' });
    expect(heard).toEqual(['printing', 'dialog', 'printing', 'alive']);
    vi.doUnmock('../app/printPages');
    vi.unstubAllGlobals();
  });
});
