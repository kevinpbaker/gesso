/**
 * `NativeService` across a process boundary: the page bridge's
 * `native` and the host's `onNative`, joined by a fake RPC that carries
 * frames as Electrobun's does, as JSON.
 */
import { describe, expect, it } from 'vitest';

import { nativeResult, type NativeEvent, type NativeRequest } from '../app/native';

import { createRemoteBridge } from './bridge';
import type { GessoFrame } from './frames';
import { serveRemoteChannels } from './host';

/** Through JSON, because the real transport is. */
const wire = (frame: GessoFrame): GessoFrame => JSON.parse(JSON.stringify(frame)) as GessoFrame;

function joined(onNative?: (request: NativeRequest) => Promise<ReturnType<typeof nativeResult>>, chunkBytes?: number) {
  const ready: string[] = [];
  let bridge: ReturnType<typeof createRemoteBridge>;
  const host = serveRemoteChannels([], {
    send: frame => bridge.receive(wire(frame)),
    ...(onNative === undefined ? {} : { onNative }),
    onNativeReady: () => ready.push('ready'),
    ...(chunkBytes === undefined ? {} : { chunkBytes })
  });
  bridge = createRemoteBridge({
    send: frame => host.receive(wire(frame)),
    ...(chunkBytes === undefined ? {} : { chunkBytes })
  });
  return { bridge, host, ready };
}

describe('native requests over the bridge', () => {
  it("carries a request to the host and its answer back, a file's bytes included", async () => {
    const bytes = new Uint8Array(5000).map((_, at) => at % 251);
    const asked: NativeRequest[] = [];
    // Small frames, so the file is split and put back together.
    const { bridge } = joined(async request => {
      asked.push(request);
      return nativeResult('ok', { files: [{ name: 'a.bin', kind: 'file', path: '/tmp/a.bin', mediaType: '', bytes }] });
    }, 512);
    const result = await bridge.native.perform({
      op: 'pick',
      directory: false,
      multiple: false,
      accept: [],
      read: true
    });
    expect(asked).toEqual([{ op: 'pick', directory: false, multiple: false, accept: [], read: true }]);
    expect(result.outcome).toBe('ok');
    expect(result.files[0]?.bytes).toBeInstanceOf(Uint8Array);
    expect([...result.files[0]!.bytes]).toEqual([...bytes]);
  });

  it('answers unsupported when the host was given nothing to answer with', async () => {
    const { bridge } = joined();
    expect((await bridge.native.perform({ op: 'notify', notification: { title: 'Hi' } })).outcome).toBe('unsupported');
  });

  it('turns a host that throws into a failed answer, not a promise that never settles', async () => {
    const { bridge } = joined(() => Promise.reject(new Error('no dialog')));
    const result = await bridge.native.perform({ op: 'capabilities' });
    expect(result).toMatchObject({ outcome: 'failed', error: 'no dialog' });
  });

  it('delivers events only once the page is listening, and says so', () => {
    const { bridge, host, ready } = joined();
    const event: NativeEvent = { type: 'deepLink', url: 'notes://12' };
    expect(host.sendNativeEvent(event)).toBe(false);
    const heard: NativeEvent[] = [];
    bridge.native.listen(e => heard.push(e));
    expect(ready).toEqual(['ready']);
    expect(host.sendNativeEvent(event)).toBe(true);
    expect(heard).toEqual([event]);
  });

  it('settles what is still waiting when the bridge is disposed', async () => {
    const { bridge } = joined(() => new Promise(() => {}));
    const waiting = bridge.native.perform({ op: 'clipboardRead', kind: 'text' });
    bridge.dispose();
    expect((await waiting).outcome).toBe('failed');
  });
});
