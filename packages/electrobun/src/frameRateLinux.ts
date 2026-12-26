import type { BunFfi } from './awake';
import type { DialogFfi } from './saveDialogPortal';

/** WebKitGTK's name for the flag `frameRate.ts` turns off on macOS. */
const FEATURE = 'PreferPageRenderingUpdatesNear60FPS';
/** The WebKitGTK Electrobun links, which is GTK 3's. */
const WEBKIT = 'libwebkit2gtk-4.1.so.0';
const GLIB = 'libglib-2.0.so.0';
const RTLD_LAZY = 1;
const RTLD_NOLOAD = 4;
/**
 * What the GTK thread is handed when it may go on. The queue takes any
 * pointer but null, and what comes out is what the idle source answers:
 * its low half, 0, is GLib's "do not call again".
 */
const GO_ON = 0x1_0000_0000n;
/** How long the GTK thread may take to come round. Starting up, it can be busy for a second or two. */
const PATIENCE_MS = 10_000;

/** The queue the GTK thread waits on. One for good: the thread may still be leaving it when a lift is over. */
let gate = 0n;
/** Lifts take turns: two at once would each take the other's wait for its own. */
let turn: Promise<unknown> = Promise.resolve();

/**
 * Turns WebKitGTK's 60-a-second flag off for every web view the process
 * has: `webkit_settings_set_feature_enabled`, which has been public since
 * WebKitGTK 2.42.
 *
 * GTK runs on a thread of its own in Electrobun, and the application's
 * JavaScript is not on it. GLib will call a function there
 * (`g_idle_add`), but one taking a single pointer, and Bun cannot run
 * JavaScript on a thread it does not own. So the GTK thread is held
 * still instead, for the millisecond this takes: it is asked to wait on
 * an empty queue, a queue's length goes below zero while a thread waits
 * on it, and everything between that and `GO_ON` runs with GTK stopped.
 *
 * Nothing here awaits once it has asked, the wait for GTK included. Any
 * call to Electrobun waits for the GTK thread, with no limit, so one made
 * from other code while GTK waits on the queue would never return, nor
 * would this, and the application would freeze for good. It did, as a
 * tray's menu was set. WebKit sends its page the changed preference
 * from the GTK thread afterwards, by its own hand
 * (`AuxiliaryProcessProxy::sendMessage` in 2.52).
 *
 * It cannot help where WebKit has no display to follow: with NVIDIA's
 * own driver, or on a virtual display, it counts to 60 by itself.
 */
export function liftOnLinux(ffi: BunFfi): Promise<number> {
  const mine = turn.then(() => lift(ffi as unknown as DialogFfi));
  turn = mine.catch(() => undefined);
  return mine;
}

async function lift({ dlopen, FFIType }: DialogFfi): Promise<number> {
  const { u64, u32, i32, cstring, void: nothing } = FFIType;
  const text = (s: string) => new TextEncoder().encode(`${s}\0`);
  const libc = dlopen('libc.so.6', {
    dlopen: { args: [cstring, i32], returns: u64 },
    dlsym: { args: [u64, cstring], returns: u64 }
  }).symbols;
  const loaded = (name: string) => BigInt(libc.dlopen!(text(name), RTLD_LAZY | RTLD_NOLOAD) as bigint);
  // Asked for without loading it: an application drawing with a bundled CEF has no WebKit, and needs none of this.
  if (loaded(WEBKIT) === 0n) return 0;

  const glib = dlopen(GLIB, {
    g_async_queue_new: { args: [], returns: u64 },
    g_async_queue_length: { args: [u64], returns: i32 },
    g_async_queue_push: { args: [u64, u64], returns: nothing },
    g_idle_add: { args: [u64, u64], returns: u32 },
    g_usleep: { args: [u64], returns: nothing },
    g_list_length: { args: [u64], returns: u32 },
    g_list_nth_data: { args: [u64, u32], returns: u64 },
    g_list_free: { args: [u64], returns: nothing }
  }).symbols;
  const gobject = dlopen('libgobject-2.0.so.0', {
    g_type_check_instance_is_a: { args: [u64, u64], returns: i32 }
  }).symbols;
  const gtk = dlopen('libgtk-3.so.0', {
    gtk_window_list_toplevels: { args: [], returns: u64 },
    gtk_container_get_type: { args: [], returns: u64 },
    gtk_container_get_children: { args: [u64], returns: u64 }
  }).symbols;
  const webkit = dlopen(WEBKIT, {
    webkit_web_view_get_type: { args: [], returns: u64 },
    webkit_web_view_get_settings: { args: [u64], returns: u64 },
    webkit_settings_get_all_features: { args: [], returns: u64 },
    webkit_feature_list_get_length: { args: [u64], returns: u64 },
    webkit_feature_list_get: { args: [u64, u64], returns: u64 },
    webkit_feature_list_unref: { args: [u64], returns: nothing },
    webkit_feature_get_identifier: { args: [u64], returns: cstring },
    webkit_settings_set_feature_enabled: { args: [u64, u64, i32], returns: nothing },
    webkit_settings_get_feature_enabled: { args: [u64, u64], returns: i32 }
  }).symbols;
  const pointer = (value: unknown) => BigInt(value as bigint);
  /** The items of a GList, which is freed; what it lists is not its own. */
  const items = (list: bigint): bigint[] => {
    const found = Array.from({ length: Number(glib.g_list_length!(list)) }, (_, index) =>
      pointer(glib.g_list_nth_data!(list, index))
    );
    glib.g_list_free!(list);
    return found;
  };

  const work = (): number => {
    const isA = (widget: bigint, type: bigint) => Number(gobject.g_type_check_instance_is_a!(widget, type)) !== 0;
    const webView = pointer(webkit.webkit_web_view_get_type!());
    const container = pointer(gtk.gtk_container_get_type!());
    const views: bigint[] = [];
    const walk = (widget: bigint): void => {
      if (isA(widget, webView)) views.push(widget);
      else if (isA(widget, container)) items(pointer(gtk.gtk_container_get_children!(widget))).forEach(walk);
    };
    items(pointer(gtk.gtk_window_list_toplevels!())).forEach(walk);
    if (views.length === 0) return 0;

    const features = pointer(webkit.webkit_settings_get_all_features!());
    try {
      const count = Number(webkit.webkit_feature_list_get_length!(features));
      let feature = 0n;
      for (let index = 0; index < count && feature === 0n; index++) {
        const candidate = pointer(webkit.webkit_feature_list_get!(features, BigInt(index)));
        if (String(webkit.webkit_feature_get_identifier!(candidate)) === FEATURE) feature = candidate;
      }
      if (feature === 0n) throw new Error(`This WebKitGTK has no ${FEATURE}.`);
      for (const view of views) {
        const settings = pointer(webkit.webkit_web_view_get_settings!(view));
        if (Number(webkit.webkit_settings_get_feature_enabled!(settings, feature)) === 0) continue;
        webkit.webkit_settings_set_feature_enabled!(settings, feature, 0);
        if (Number(webkit.webkit_settings_get_feature_enabled!(settings, feature)) !== 0)
          throw new Error(`WebKitGTK kept ${FEATURE} on.`);
      }
      return views.length;
    } finally {
      webkit.webkit_feature_list_unref!(features);
    }
  };

  const wait = pointer(libc.dlsym!(loaded(GLIB), text('g_async_queue_pop')));
  if (wait === 0n) throw new Error('GLib has no queue to hold the GTK thread on.');
  if (gate === 0n) gate = pointer(glib.g_async_queue_new!());
  const waiting = () => Number(glib.g_async_queue_length!(gate)) < 0;
  glib.g_idle_add!(wait, gate);
  const giveUp = Date.now() + PATIENCE_MS;
  while (!waiting() && Date.now() < giveUp) glib.g_usleep!(500n);
  try {
    if (!waiting()) throw new Error('The GTK thread did not come round.');
    return work();
  } finally {
    // Owed whatever happened: a GTK thread that comes round later finds it there, and goes on.
    glib.g_async_queue_push!(gate, GO_ON);
  }
}
