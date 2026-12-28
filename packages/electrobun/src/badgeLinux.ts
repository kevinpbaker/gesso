import type { BunFfi } from './awake';
import type { DialogFfi } from './saveDialogPortal';

const SESSION_BUS = 2;

/**
 * The connection the counts are said over, kept for as long as the
 * application runs: a panel takes the count off when whoever said it
 * leaves the bus, so `gdbus emit`, which leaves at once, shows nothing.
 */
const buses = new WeakMap<BunFfi, bigint>();

/**
 * The count a Linux panel shows on an application's icon, by the signal
 * Unity had for it, `com.canonical.Unity.LauncherEntry`. KDE's task
 * manager, Ubuntu's dock, Dash to Dock and Plank all follow it. Nothing
 * answers it, so there is no saying whether anybody did.
 *
 * @returns null once it was said, else why it was not.
 */
export function showLauncherCount(
  count: number,
  desktopFile: string | undefined,
  ffi: BunFfi,
  run: (command: readonly string[]) => string | null
): string | null {
  const entry = desktopFile ?? findDesktopFile(run);
  if (entry === null) {
    return 'No desktop entry starts this application, so no panel knows it. An installed one has it, or pass `desktopFile`.';
  }
  const { dlopen, FFIType } = ffi as unknown as DialogFfi;
  const { u64, i32, cstring } = FFIType;
  const nothing = FFIType.void;
  let glib: Record<string, (...args: unknown[]) => unknown>;
  let gio: typeof glib;
  try {
    glib = dlopen('libglib-2.0.so.0', {
      g_variant_parse: { args: [u64, cstring, u64, u64, u64], returns: u64 },
      g_variant_unref: { args: [u64], returns: nothing }
    }).symbols;
    gio = dlopen('libgio-2.0.so.0', {
      g_bus_get_sync: { args: [i32, u64, u64], returns: u64 },
      g_dbus_connection_emit_signal: { args: [u64, u64, cstring, cstring, cstring, u64, u64], returns: i32 }
    }).symbols;
  } catch {
    return 'This system has no GIO to reach its session bus with.';
  }
  const bus = buses.get(ffi) ?? BigInt(gio.g_bus_get_sync!(SESSION_BUS, 0n, 0n) as bigint);
  if (bus === 0n) return 'There is no session bus.';
  buses.set(ffi, bus);
  const said = BigInt(glib.g_variant_parse!(0n, text(launcherUpdate(entry, count)), 0n, 0n, 0n) as bigint);
  if (said === 0n) return `Not the name of a desktop entry: ${entry}`;
  const sent = gio.g_dbus_connection_emit_signal!(
    bus,
    0n,
    text('/com/canonical/unity/launcherentry/1'),
    text('com.canonical.Unity.LauncherEntry'),
    text('Update'),
    said,
    0n
  );
  glib.g_variant_unref!(said);
  return Number(sent) === 0 ? 'The session bus took no signal.' : null;
}

/** The signal's arguments, in GVariant's text format. */
export function launcherUpdate(desktopFile: string, count: number): string {
  const uri = `application://${desktopFile}`.replace(/[\\']/g, '\\$&');
  return `('${uri}', {'count': <int64 ${count}>, 'count-visible': <${count > 0}>})`;
}

/**
 * The entry in the person's own applications whose `Exec` is the launcher
 * this process was started by. Electrobun's installer writes one there; a
 * development build has none.
 */
function findDesktopFile(run: (command: readonly string[]) => string | null): string | null {
  const { env, execPath } =
    (globalThis as { process?: { env?: Record<string, string | undefined>; execPath?: string } }).process ?? {};
  const bin = execPath?.slice(0, execPath.lastIndexOf('/'));
  const data = env?.XDG_DATA_HOME || `${env?.HOME ?? ''}/.local/share`;
  if (!bin) return null;
  const files = run([
    ...['grep', '--fixed-strings', '--files-with-matches', '--recursive', '--include=*.desktop'],
    ...['--', `${bin}/launcher`, `${data}/applications`]
  ]);
  const first = files?.split('\n')[0];
  return first ? first.slice(first.lastIndexOf('/') + 1) : null;
}

const text = (value: string): Uint8Array => new TextEncoder().encode(`${value}\0`);
