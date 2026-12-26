import { describe, expect, it } from 'vitest';

import type { BunFfi } from './awake';
import { liftOnLinux } from './frameRateLinux';

const FEATURE = 'PreferPageRenderingUpdatesNear60FPS';

/** A widget: a window or a box when it has children, a web view when it has settings. */
interface Widget {
  children?: Widget[];
  settings?: { on: boolean };
}

/**
 * GLib, GTK and WebKitGTK, faked with a GTK thread that comes round after
 * `lateMs`, slept for by its caller. Every GTK and WebKit call checks that the thread is waiting on
 * the queue, which is the only time JavaScript may make one.
 */
function fakeGtk(
  windows: Widget[],
  options: { loaded?: boolean; features?: string[]; keepsOn?: boolean; lateMs?: number } = {}
) {
  const objects = new Map<bigint, unknown>();
  const ids = new Map<unknown, bigint>();
  let next = 0x5500_0000_0000n;
  const id = (o: unknown): bigint => {
    let n = ids.get(o);
    if (n === undefined) {
      n = next += 16n;
      ids.set(o, n);
      objects.set(n, o);
    }
    return n;
  };
  const at = <T>(n: unknown) => objects.get(n as bigint) as T;
  const text = (b: unknown) => new TextDecoder().decode(b as Uint8Array).replace(/\0$/, '');
  const features = (options.features ?? ['CanvasFilters', FEATURE]).map(name => ({ name }));
  const queue: bigint[] = [];
  let waiters = 0;
  /** For each wait the GTK thread has been asked for, how long until it comes round to it. */
  let lateUs: number[] = [];
  const lists = new Set<bigint>();
  const calls = { set: 0, parks: 0, released: [] as bigint[], most: 0 };
  const list = (held: unknown[]) => {
    const n = id([...held]);
    lists.add(n);
    return n;
  };
  const onGtk =
    <A extends unknown[], R>(call: (...args: A) => R) =>
    (...args: A): R => {
      if (waiters !== 1) throw new Error('called with the GTK thread running');
      return call(...args);
    };
  const settle = () => {
    while (waiters > 0 && queue.length > 0) {
      waiters--;
      calls.released.push(queue.shift()!);
    }
  };
  const symbols: Record<string, (...args: never[]) => unknown> = {
    dlopen: (name: Uint8Array) => (text(name).includes('webkit') && options.loaded === false ? 0n : 1n),
    dlsym: (_library: bigint, name: Uint8Array) => (text(name) === 'g_async_queue_pop' ? 99n : 0n),
    g_async_queue_new: () => 7n,
    g_async_queue_length: () => queue.length - waiters,
    g_async_queue_push: (_queue: bigint, item: bigint) => {
      queue.push(item);
      settle();
    },
    g_idle_add: (call: bigint) => {
      expect(call).toBe(99n);
      lateUs.push((options.lateMs ?? 0) * 1_000);
      return 1;
    },
    g_usleep: (us: bigint) => {
      lateUs = lateUs.map(left => left - Number(us));
      while (lateUs.some(left => left <= 0)) {
        lateUs.splice(
          lateUs.findIndex(left => left <= 0),
          1
        );
        waiters++;
        calls.parks++;
        calls.most = Math.max(calls.most, waiters);
        settle();
      }
    },
    g_list_length: (l: bigint) => at<unknown[]>(l).length,
    g_list_nth_data: (l: bigint, index: number) => id(at<unknown[]>(l)[index]),
    g_list_free: (l: bigint) => void lists.delete(l),
    g_type_check_instance_is_a: onGtk((widget: bigint, type: bigint) =>
      Number(type === 1n ? at<Widget>(widget).settings !== undefined : at<Widget>(widget).children !== undefined)
    ) as never,
    gtk_window_list_toplevels: onGtk(() => list(windows)),
    gtk_container_get_type: () => 2n,
    gtk_container_get_children: onGtk((widget: bigint) => list(at<Widget>(widget).children!)) as never,
    webkit_web_view_get_type: () => 1n,
    webkit_web_view_get_settings: onGtk((view: bigint) => id(at<Widget>(view).settings)) as never,
    webkit_settings_get_all_features: onGtk(() => list(features)),
    webkit_feature_list_get_length: () => BigInt(features.length),
    webkit_feature_list_get: (_list: bigint, index: bigint) => id(features[Number(index)]),
    webkit_feature_list_unref: (l: bigint) => void lists.delete(l),
    webkit_feature_get_identifier: (feature: bigint) => at<{ name: string }>(feature).name,
    webkit_settings_set_feature_enabled: onGtk((settings: bigint, feature: bigint, on: number) => {
      expect(at<{ name: string }>(feature).name).toBe(FEATURE);
      calls.set++;
      if (options.keepsOn !== true) at<{ on: boolean }>(settings).on = on !== 0;
    }) as never,
    webkit_settings_get_feature_enabled: onGtk((settings: bigint) => Number(at<{ on: boolean }>(settings).on)) as never
  };
  const ffi = {
    FFIType: {},
    dlopen: (_path: string, asked: Record<string, unknown>) => ({
      symbols: Object.fromEntries(Object.keys(asked).map(name => [name, symbols[name]!]))
    })
  };
  return { ffi: ffi as unknown as BunFfi, symbols, calls, lists, waiters: () => waiters };
}

describe('liftOnLinux', () => {
  it('turns the flag off for every web view, with the GTK thread held still', async () => {
    const views = [{ settings: { on: true } }, { settings: { on: true } }];
    const gtk = fakeGtk([{ children: [{}, { children: [views[0]!] }] }, { children: [views[1]!] }]);
    await expect(liftOnLinux(gtk.ffi)).resolves.toBe(2);
    expect(views.map(view => view.settings.on)).toEqual([false, false]);
    expect(gtk.waiters()).toBe(0);
    expect([...gtk.lists]).toEqual([]);
  });

  it('lets the GTK thread go with something whose low half is 0, so its idle source ends', async () => {
    const gtk = fakeGtk([]);
    await liftOnLinux(gtk.ffi);
    expect(gtk.calls.released).toHaveLength(1);
    expect(gtk.calls.released[0]).not.toBe(0n);
    expect(gtk.calls.released[0]! & 0xffff_ffffn).toBe(0n);
  });

  it('leaves a web view alone that has it off already', async () => {
    const gtk = fakeGtk([{ children: [{ settings: { on: false } }] }]);
    await expect(liftOnLinux(gtk.ffi)).resolves.toBe(1);
    expect(gtk.calls.set).toBe(0);
  });

  it('does nothing where WebKitGTK is not loaded', async () => {
    const gtk = fakeGtk([], { loaded: false });
    await expect(liftOnLinux(gtk.ffi)).resolves.toBe(0);
    expect(gtk.calls.parks).toBe(0);
  });

  it('takes turns when two windows open together', async () => {
    const gtk = fakeGtk([{ children: [{ settings: { on: true } }] }], { lateMs: 10 });
    await expect(Promise.all([liftOnLinux(gtk.ffi), liftOnLinux(gtk.ffi)])).resolves.toEqual([1, 1]);
    expect(gtk.calls).toMatchObject({ set: 1, parks: 2, most: 1 });
    expect(gtk.waiters()).toBe(0);
  });

  it('lets no other code run between asking the GTK thread to wait and letting it go', async () => {
    const gtk = fakeGtk([{ children: [{ settings: { on: true } }] }], { lateMs: 10 });
    const seen: string[] = [];
    const ask = gtk.symbols.g_idle_add!;
    const push = gtk.symbols.g_async_queue_push!;
    gtk.symbols.g_idle_add = (...args) => {
      seen.push('asked');
      // Such as setting a tray's menu, a call to Electrobun that waits for the GTK thread too.
      queueMicrotask(() => seen.push('other code'));
      setTimeout(() => seen.push('other code'), 0);
      return ask(...args);
    };
    gtk.symbols.g_async_queue_push = (...args) => {
      seen.push('let go');
      return push(...args);
    };
    await liftOnLinux(gtk.ffi);
    await new Promise(resolve => setTimeout(resolve, 5));
    expect(seen).toEqual(['asked', 'let go', 'other code', 'other code']);
  });

  it('says why it could not, and lets the GTK thread go all the same', async () => {
    const window = () => [{ children: [{ settings: { on: true } }] }];
    const none = fakeGtk(window(), { features: ['CanvasFilters'] });
    await expect(liftOnLinux(none.ffi)).rejects.toThrow(/has no PreferPage/);
    const kept = fakeGtk(window(), { keepsOn: true });
    await expect(liftOnLinux(kept.ffi)).rejects.toThrow(/kept PreferPage.* on/);
    for (const gtk of [none, kept]) {
      expect(gtk.waiters()).toBe(0);
      expect([...gtk.lists]).toEqual([]);
    }
  });
});
