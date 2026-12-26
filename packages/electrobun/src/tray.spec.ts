/** What each system's tray is given, and when it counts as shown. The icon itself is `pnpm check:desktop`'s. */
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import type { BunFfi } from './awake';
import { desktopTray, type DesktopTrayOptions, type ElectrobunTrayItem, type TrayMenuItem } from './tray';

/** A Windows with these menus in it, by the low half of their handles, which it takes only with FFFF over it. A null label is a divider. */
function windows(menus: Record<number, { labels: (string | null)[]; style: number }>): BunFfi {
  const at = (handle: unknown) => menus[Number(handle) - 0xffff_0000];
  const view = (bytes: unknown) => new DataView((bytes as Uint8Array).buffer);
  const symbols = {
    IsMenu: (menu: unknown) => (at(menu) ? 1 : 0),
    GetMenuItemCount: (menu: unknown) => at(menu)!.labels.length,
    GetMenuStringW: (menu: unknown, item: unknown, text: unknown) => {
      const label = at(menu)!.labels[item as number] ?? '';
      [...label].forEach((letter, i) => ((text as Uint16Array)[i] = letter.charCodeAt(0)));
      return label.length;
    },
    GetMenuInfo: (menu: unknown, info: unknown) => {
      view(info).setUint32(8, at(menu)!.style, true);
      return 1;
    },
    SetMenuInfo: (menu: unknown, info: unknown) => {
      at(menu)!.style = view(info).getUint32(8, true);
      return 1;
    }
  };
  return { dlopen: () => ({ symbols }), FFIType: {} };
}
const noMenus = windows({});

function stand(options: Partial<DesktopTrayOptions> = {}, visible = true) {
  const made: object[] = [];
  const menus: ElectrobunTrayItem[][] = [];
  const actions: string[] = [];
  const removed = vi.fn();
  let click: (event: unknown) => void = () => {};
  class Tray {
    visible = visible;
    constructor(given: object) {
      made.push(given);
    }
    setMenu = (menu: ElectrobunTrayItem[]) => menus.push(menu);
    on = (_name: string, handler: (event: unknown) => void) => (click = handler);
    remove = removed;
  }
  const tray = desktopTray({
    Tray,
    ffi: options.ffi ?? noMenus,
    title: 'Juniper Stock',
    image: 'views://assets/tray.png',
    icon: 'views://assets/tray.ico',
    menu: [{ label: 'Open', action: 'open' }],
    onAction: action => actions.push(action),
    platform: 'darwin',
    ...options
  });
  return { tray, made, menus, actions, removed, choose: (action: unknown) => click({ data: { id: 1, action } }) };
}

describe('desktopTray', () => {
  it('gives each system the image it can load, and the title where it is not written beside it', () => {
    const size = { width: 16, height: 16, template: true };
    expect(stand({ platform: 'darwin' }).made).toEqual([{ ...size, title: '', image: 'views://assets/tray.png' }]);
    expect(stand({ platform: 'win32' }).made).toEqual([
      { ...size, title: 'Juniper Stock', image: 'views://assets/tray.ico' }
    ]);
    expect(stand({ platform: 'linux' }).made).toEqual([
      { ...size, title: 'Juniper Stock', image: 'views://assets/tray.png' }
    ]);
    // Nothing else would be there to click.
    expect(stand({ platform: 'darwin', image: undefined }).made).toEqual([{ ...size, title: 'Juniper Stock' }]);
  });

  it('hands on the action of the item that was chosen, and not a click on the icon', () => {
    const { actions, choose } = stand();
    choose('open');
    choose('');
    choose(undefined);
    expect(actions).toEqual(['open']);
  });

  it('follows its menu, setting only one that changed', () => {
    const paused = new BehaviorSubject<readonly TrayMenuItem[]>([{ label: 'Pause', action: 'pause', checked: false }]);
    const { menus, tray } = stand({ menu: paused });
    paused.next([{ label: 'Pause', action: 'pause', checked: false }]);
    expect(menus).toHaveLength(1);
    paused.next([{ label: 'Pause', action: 'pause', checked: true }]);
    expect(menus[1]).toEqual([{ type: 'normal', label: 'Pause', action: 'pause', checked: true, enabled: true }]);
    tray.remove();
    paused.next([]);
    expect(menus).toHaveLength(2);
  });

  it('shows an item that does nothing as one that does nothing', () => {
    const { menus } = stand({
      menu: [
        { label: 'Synced at 4 PM' },
        { type: 'divider' },
        { label: 'More', submenu: [{ label: 'Off', action: 'off', enabled: false }] }
      ]
    });
    expect(menus[0]).toEqual([
      { type: 'normal', label: 'Synced at 4 PM', enabled: false },
      { type: 'divider' },
      {
        type: 'normal',
        label: 'More',
        enabled: true,
        submenu: [{ type: 'normal', label: 'Off', action: 'off', enabled: false }]
      }
    ]);
  });

  it('has Windows answer with the item that was chosen, in its own menu only', () => {
    const byPosition = 0x0800_0000;
    const menus = {
      7: { labels: ['Open', null, 'Quit'], style: byPosition },
      8: { labels: ['Open', null, 'Exit'], style: byPosition },
      9: { labels: ['Open'], style: byPosition }
    };
    const menu: TrayMenuItem[] = [
      { label: 'Open', action: 'open' },
      { type: 'divider' },
      { label: 'Quit', action: 'quit' }
    ];
    stand({ platform: 'win32', menu, ffi: windows(menus) });
    expect(Object.values(menus).map(({ style }) => style)).toEqual([0, byPosition, byPosition]);
    // Nothing of it is there to open anywhere else.
    stand({ platform: 'linux', menu, ffi: { dlopen: () => expect.unreachable(), FFIType: {} } });
  });

  it('is shown where the system gave it a place, until it is removed', () => {
    const { tray, removed, actions, choose } = stand({ platform: 'win32' });
    expect(tray.shown).toBe(true);
    tray.remove();
    tray.remove();
    choose('open');
    expect(tray.shown).toBe(false);
    expect(removed).toHaveBeenCalledTimes(1);
    expect(actions).toEqual([]);
    expect(stand({}, false).tray.shown).toBe(false);
  });

  it('asks a Linux desktop whether it shows any, each time', () => {
    const answers = ['(<false>,)\n', '(<true>,)\n'];
    const asked: string[] = [];
    const { tray } = stand({
      platform: 'linux',
      run: command => {
        asked.push(command[0]!);
        return answers.shift() ?? null;
      }
    });
    expect(tray.shown).toBe(false);
    expect(tray.shown).toBe(true);
    // Nothing answers to the name: no panel, or no `gdbus` to ask with.
    expect(tray.shown).toBe(false);
    expect(asked).toEqual(['gdbus', 'gdbus', 'gdbus', 'busctl']);
  });
});
