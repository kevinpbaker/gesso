/** What each system's tray is given, and when it counts as shown. The icon itself is `pnpm check:desktop`'s. */
import { BehaviorSubject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { desktopTray, type DesktopTrayOptions, type ElectrobunTrayItem, type TrayMenuItem } from './tray';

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
