/** What each system is told of a badge. That it is seen is `pnpm check:desktop`'s, where it can be. */
import { describe, expect, it } from 'vitest';

import type { BunFfi } from './awake';
import { showBadge } from './badge';
import { badgeText, drawBadge } from './badgeIcon';
import { launcherUpdate } from './badgeLinux';
import { iconBytes } from './badgeWindows';

/** A Windows with a taskbar, whose `ITaskbarList3` is a table of numbers this knows the methods of. */
function windows(answers: { create?: number; overlay?: number; dpi?: number } = {}) {
  const overlays: { window: bigint; icon: bigint; description: string | null }[] = [];
  const icons = new Map<bigint, number>();
  let made = 0;
  let next = 1n;
  const OBJECT = 0x1000;
  const TABLE = 0x2000;
  const symbols: Record<string, (...args: never[]) => unknown> = {
    CoInitializeEx: () => 1,
    CoCreateInstance: (_class: never, _outer: never, _context: never, _id: never, out: never) => {
      made++;
      if (answers.create !== undefined) return answers.create;
      (out as BigUint64Array)[0] = BigInt(OBJECT);
      return 0;
    },
    GetDpiForWindow: () => answers.dpi ?? 96,
    CreateIconFromResourceEx: (_bytes: never, _size: never, _icon: never, _version: never, width: never) => {
      icons.set(next, width);
      return next++;
    },
    DestroyIcon: (icon: never) => icons.delete(icon)
  };
  const ffi = {
    dlopen: () => ({ symbols }),
    FFIType: {},
    read: { ptr: (address: number, offset: number) => (address === OBJECT ? TABLE : address + offset) },
    CFunction: class {
      constructor({ ptr }: { ptr: number }) {
        const method = (ptr - TABLE) / 8;
        return ((...args: unknown[]) => {
          expect(args[0]).toBe(BigInt(OBJECT));
          if (method === 3) return 0;
          expect(method).toBe(18);
          const description = args[3] as Uint16Array | null;
          overlays.push({
            window: args[1] as bigint,
            icon: args[2] as bigint,
            description: description && String.fromCharCode(...description)
          });
          return answers.overlay ?? 0;
        }) as never;
      }
    }
  } as unknown as BunFfi;
  return { ffi, overlays, icons, made: () => made };
}

describe('showBadge', () => {
  it("writes the count on macOS' Dock, and takes it off for nothing to count", () => {
    const labels: string[] = [];
    const Dock = { setBadge: (label: string) => labels.push(label) > 0 };
    for (const count of [3, 0, 12.7, -2, null, Number.NaN]) {
      expect(showBadge(count, [], { Dock, platform: 'darwin' })).toBeNull();
    }
    expect(labels).toEqual(['3', '', '12', '', '', '']);
    expect(showBadge(1, [], { platform: 'darwin' })).toContain('`Dock`');
    expect(showBadge(1, [], { Dock: { setBadge: () => false }, platform: 'darwin' })).toBe('The Dock took no badge.');
  });

  it("draws the count over every window's taskbar button on Windows, and keeps no icon", () => {
    const { ffi, overlays, icons, made } = windows({ dpi: 144 });
    expect(showBadge(5, [10, 11n], { ffi, platform: 'win32' })).toBeNull();
    expect(showBadge(null, [10], { ffi, platform: 'win32' })).toBeNull();
    expect(overlays).toEqual([
      { window: 10n, icon: 1n, description: '5\0' },
      { window: 11n, icon: 2n, description: '5\0' },
      { window: 10n, icon: 0n, description: null }
    ]);
    expect(icons.size).toBe(0);
    // One taskbar, reached once.
    expect(made()).toBe(1);
  });

  it('says why when Windows has no taskbar to reach, or it refuses', () => {
    expect(showBadge(1, [10], { ffi: windows({ create: -2147221164 }).ffi, platform: 'win32' })).toBe(
      'There is no taskbar to reach: 0x80040154.'
    );
    expect(showBadge(1, [10], { ffi: windows({ overlay: -2147467259 }).ffi, platform: 'win32' })).toBe(
      'The taskbar refused the badge: 0x80004005.'
    );
    expect(showBadge(1, [10], { platform: 'win32' })).toContain('`bun:ffi`');
  });

  it('says the count on the Linux session bus, over one connection it keeps', () => {
    const said: string[] = [];
    let connections = 0;
    let text = '';
    const read = (bytes: never) => new TextDecoder().decode(bytes).replace(/\0$/, '');
    const ffi = {
      dlopen: () => ({
        symbols: {
          g_variant_parse: (_type: never, bytes: never) => {
            text = read(bytes);
            return 7n;
          },
          g_variant_unref: () => {},
          g_bus_get_sync: () => BigInt(++connections),
          g_dbus_connection_emit_signal: (bus: never, _to: never, _path: never, _interface: never, signal: never) => {
            said.push(`${String(bus)} ${read(signal)} ${text}`);
            return 1;
          }
        }
      }),
      FFIType: {}
    } as unknown as BunFfi;
    const options = { ffi, platform: 'linux', run: () => '/home/k/.local/share/applications/juniper-stock.desktop\n' };
    expect(showBadge(4, [], options)).toBeNull();
    expect(showBadge(0, [], { ...options, desktopFile: 'other.desktop' })).toBeNull();
    expect(said).toEqual([
      "1 Update ('application://juniper-stock.desktop', {'count': <int64 4>, 'count-visible': <true>})",
      "1 Update ('application://other.desktop', {'count': <int64 0>, 'count-visible': <false>})"
    ]);
    expect(showBadge(4, [], { ...options, run: () => null })).toContain('No desktop entry');
  });

  it("quotes a desktop entry's name", () => {
    expect(launcherUpdate("k's.desktop", 1)).toContain("'application://k\\'s.desktop'");
  });
});

describe('the drawn badge', () => {
  const alpha = (rgba: Uint8Array, size: number, x: number, y: number) => rgba[(y * size + x) * 4 + 3];
  const isWhite = (rgba: Uint8Array, at: number) => rgba[at]! > 200 && rgba[at + 1]! > 200;
  const whites = (count: number, size: number) => {
    const rgba = drawBadge(count, size);
    return rgba.filter((_, at) => at % 4 === 0 && isWhite(rgba, at)).length;
  };

  it('is a disc with clear corners at every size a display asks for, and white on it', () => {
    for (const size of [16, 20, 24, 32, 48]) {
      const rgba = drawBadge(8, size);
      expect(alpha(rgba, size, 0, 0)).toBe(0);
      expect(alpha(rgba, size, size >> 1, size >> 1)).toBe(255);
      expect([...rgba.subarray((size >> 1) * 4, (size >> 1) * 4 + 3)]).toEqual([196, 43, 28]);
      expect(whites(8, size)).toBeGreaterThan(size / 2);
    }
  });

  it('tells one count from another, and stops counting at 99', () => {
    const drawn = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 42, 100].map(count => drawBadge(count, 32).join()));
    expect(drawn.size).toBe(12);
    expect([badgeText(99), badgeText(100)]).toEqual(['99', '99+']);
  });

  it('is laid out as Windows keeps an icon, from the bottom up, blue first', () => {
    const size = 2;
    const rgba = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    const bytes = iconBytes(rgba, size);
    const header = new DataView(bytes.buffer);
    expect([header.getUint32(0, true), header.getInt32(4, true), header.getInt32(8, true)]).toEqual([40, 2, 4]);
    expect(header.getUint16(14, true)).toBe(32);
    expect([...bytes.subarray(40, 56)]).toEqual([11, 10, 9, 12, 15, 14, 13, 16, 3, 2, 1, 4, 7, 6, 5, 8]);
    // A row of the mask takes whole words of 32 pixels.
    expect(bytes.byteLength).toBe(40 + 16 + 8);
  });
});
