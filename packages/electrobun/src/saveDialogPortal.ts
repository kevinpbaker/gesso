import type { BunFfi } from './awake';
import type { SaveDialogOptions } from './saveDialog';

/** `bun:ffi`, as far as a dialog uses it. */
export interface DialogFfi {
  dlopen(
    path: string,
    symbols: Record<string, { args: readonly unknown[]; returns: unknown }>
  ): { symbols: Record<string, (...args: unknown[]) => unknown> };
  FFIType: Record<'u64' | 'i64' | 'u32' | 'i32' | 'cstring' | 'bool' | 'void' | 'ptr', unknown>;
  ptr(view: ArrayBufferView): number;
  JSCallback: new (
    callback: (...args: bigint[]) => void,
    options: { args: readonly unknown[]; returns: unknown }
  ) => { readonly ptr: unknown; close(): void };
}

/** How often an open dialog is looked at. */
export const DIALOG_POLL_MS = 50;

export const pause = (): Promise<void> => new Promise(resolve => setTimeout(resolve, DIALOG_POLL_MS));

const PORTAL = 'org.freedesktop.portal.Desktop';
const SESSION_BUS = 2;

/**
 * The desktop portal's save dialog (`org.freedesktop.portal.FileChooser`):
 * the path chosen, null when it was cancelled, or undefined when no
 * portal answered and something else should be tried.
 *
 * It goes through GIO, which WebKitGTK has already loaded, and not
 * through `gdbus` as `systemColorScheme` does: the portal answers the
 * connection that asked and closes the dialog when that connection goes,
 * and `gdbus call` goes as soon as it has asked.
 *
 * GIO delivers a signal to the main context that was the thread's
 * default when it was subscribed to. The process's own belongs to GTK's
 * thread, where calling back into this one is not allowed, so the
 * subscription gets a context of its own, and this thread turns it.
 */
export async function showPortalSave(options: SaveDialogOptions, ffi: BunFfi): Promise<string | null | undefined> {
  const { dlopen, FFIType, JSCallback } = ffi as unknown as DialogFfi;
  const { u64, u32, i32, cstring, ptr } = FFIType;
  const nothing = FFIType.void;
  let glib: Record<string, (...args: unknown[]) => unknown>;
  let gio: typeof glib;
  try {
    glib = dlopen('libglib-2.0.so.0', {
      g_main_context_new: { args: [], returns: u64 },
      g_main_context_unref: { args: [u64], returns: nothing },
      g_main_context_push_thread_default: { args: [u64], returns: nothing },
      g_main_context_pop_thread_default: { args: [u64], returns: nothing },
      g_main_context_iteration: { args: [u64, i32], returns: i32 },
      g_variant_parse: { args: [u64, cstring, u64, u64, u64], returns: u64 },
      g_variant_get_child_value: { args: [u64, u64], returns: u64 },
      g_variant_lookup_value: { args: [u64, cstring, u64], returns: u64 },
      g_variant_n_children: { args: [u64], returns: u64 },
      g_variant_get_uint32: { args: [u64], returns: u32 },
      g_variant_get_string: { args: [u64, u64], returns: cstring },
      g_variant_unref: { args: [u64], returns: nothing }
    }).symbols;
    gio = dlopen('libgio-2.0.so.0', {
      g_bus_get_sync: { args: [i32, u64, u64], returns: u64 },
      g_dbus_connection_get_unique_name: { args: [u64], returns: cstring },
      g_dbus_connection_signal_subscribe: {
        args: [u64, cstring, cstring, cstring, cstring, u64, i32, ptr, u64, u64],
        returns: u32
      },
      g_dbus_connection_signal_unsubscribe: { args: [u64, u32], returns: nothing },
      g_dbus_connection_call: {
        args: [u64, cstring, cstring, cstring, cstring, u64, u64, i32, i32, u64, ptr, u64],
        returns: nothing
      },
      g_dbus_connection_call_finish: { args: [u64, u64, u64], returns: u64 },
      g_object_unref: { args: [u64], returns: nothing }
    }).symbols;
  } catch {
    // No GIO to ask through.
    return undefined;
  }
  const call = (name: string, ...args: unknown[]): bigint => BigInt((glib[name] ?? gio[name])!(...args) as bigint);
  const free = (variant: bigint): void => {
    if (variant !== 0n) glib.g_variant_unref!(variant);
  };

  const bus = call('g_bus_get_sync', SESSION_BUS, 0n, 0n);
  if (bus === 0n) {
    return undefined;
  }
  // The portal says which object will answer: its caller's name on the bus, and a token the caller picks.
  const token = `gesso${Math.random().toString(36).slice(2)}`;
  const sender = String(gio.g_dbus_connection_get_unique_name!(bus)).slice(1).replaceAll('.', '_');
  const request = `/org/freedesktop/portal/desktop/request/${sender}/${token}`;

  let answer: string | null | Error | undefined;
  let refused = false;
  const taken = new JSCallback(
    (_bus, result) => {
      const reply = call('g_dbus_connection_call_finish', bus, result, 0n);
      refused = reply === 0n;
      free(reply);
    },
    { args: [u64, u64, u64], returns: nothing }
  );
  const heard = new JSCallback(
    (_bus, _sender, _path, _interface, _signal, parameters) => {
      const response = call('g_variant_get_child_value', parameters, 0n);
      const code = Number(glib.g_variant_get_uint32!(response));
      free(response);
      if (code !== 0) {
        // 1 is its Cancel button. 2 is every other end, which is what GTK's
        // portal calls Escape and the dialog's own close button.
        answer = null;
        return;
      }
      const results = call('g_variant_get_child_value', parameters, 1n);
      const uris = call('g_variant_lookup_value', results, text('uris'), 0n);
      if (uris !== 0n && call('g_variant_n_children', uris) > 0n) {
        const first = call('g_variant_get_child_value', uris, 0n);
        answer = pathOf(String(glib.g_variant_get_string!(first, 0n)));
        free(first);
      } else {
        answer = new Error('The desktop answered its save dialog with no file.');
      }
      free(uris);
      free(results);
    },
    { args: [u64, u64, u64, u64, u64, u64, u64], returns: nothing }
  );
  const context = call('g_main_context_new');
  glib.g_main_context_push_thread_default!(context);
  const subscription = gio.g_dbus_connection_signal_subscribe!(
    bus,
    text(PORTAL),
    text('org.freedesktop.portal.Request'),
    text('Response'),
    text(request),
    0n,
    0,
    heard.ptr,
    0n,
    0n
  );
  const turn = (): void => {
    while (Number(glib.g_main_context_iteration!(context, 0)) !== 0) {
      // Until nothing is waiting.
    }
  };
  const asked = call(
    'g_variant_parse',
    0n,
    text(saveRequest(options, token, parentWindow(options.nativeWindow, dlopen, FFIType))),
    0n,
    0n,
    0n
  );
  if (asked !== 0n) {
    gio.g_dbus_connection_call!(
      bus,
      text(PORTAL),
      text('/org/freedesktop/portal/desktop'),
      text('org.freedesktop.portal.FileChooser'),
      text('SaveFile'),
      asked,
      0n,
      0,
      -1,
      0n,
      taken.ptr,
      0n
    );
    free(asked);
  }
  glib.g_main_context_pop_thread_default!(context);
  try {
    for (turn(); answer === undefined && !refused && asked !== 0n; turn()) {
      await pause();
    }
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  } finally {
    gio.g_dbus_connection_signal_unsubscribe!(bus, subscription);
    // What the unsubscribing left to do is done in the context too.
    turn();
    glib.g_main_context_unref!(context);
    gio.g_object_unref!(bus);
    heard.close();
    taken.close();
  }
}

const text = (value: string): Uint8Array => new TextEncoder().encode(`${value}\0`);

/** A `file://` url's path. */
function pathOf(uri: string): string | Error {
  try {
    return decodeURIComponent(new URL(uri).pathname);
  } catch {
    return new Error(`The desktop answered with something other than a file: ${uri}`);
  }
}

/** `SaveFile`'s arguments, in GVariant's text format. */
export function saveRequest(options: SaveDialogOptions, token: string, parent = ''): string {
  const string = (value: string): string => `'${value.replace(/[\\']/g, '\\$&').replace(/\p{Cc}/gu, ' ')}'`;
  const entries = [`'handle_token': <${string(token)}>`, `'current_name': <${string(options.name)}>`];
  if (options.startIn !== undefined) {
    // A path is bytes, not text: every byte that could mean something to the format is written in octal.
    const bytes = [...new TextEncoder().encode(options.startIn)].map(byte =>
      /[\w/. -]/.test(String.fromCharCode(byte)) ? String.fromCharCode(byte) : `\\${byte.toString(8).padStart(3, '0')}`
    );
    entries.push(`'current_folder': <b'${bytes.join('')}'>`);
  }
  const filters = (options.accept ?? [])
    .filter(filter => filter.extensions.length > 0)
    .map(filter => {
      const globs = filter.extensions.map(extension => `*${extension}`);
      return `(${string(filter.description ?? globs.join(', '))}, [${globs.map(glob => `(uint32 0, ${string(glob)})`).join(', ')}])`;
    });
  if (filters.length > 0) {
    entries.push(`'filters': <[${filters.join(', ')}]>`);
  }
  return `(${string(parent)}, 'Save', {${entries.join(', ')}})`;
}

/** What the portal calls the window its dialog belongs to. Electrobun's are X11's, on Wayland too. */
function parentWindow(
  window: number | bigint | null | undefined,
  dlopen: DialogFfi['dlopen'],
  { u64 }: DialogFfi['FFIType']
): string {
  if (window === undefined || window === null || BigInt(window) === 0n) {
    return '';
  }
  try {
    const gtk = dlopen('libgtk-3.so.0', { gtk_widget_get_window: { args: [u64], returns: u64 } }).symbols;
    const gdk = dlopen('libgdk-3.so.0', { gdk_x11_window_get_xid: { args: [u64], returns: u64 } }).symbols;
    const surface = BigInt(gtk.gtk_widget_get_window!(BigInt(window)) as bigint);
    return surface === 0n ? '' : `x11:${BigInt(gdk.gdk_x11_window_get_xid!(surface) as bigint).toString(16)}`;
  } catch {
    return '';
  }
}
