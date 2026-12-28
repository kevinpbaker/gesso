/** The title bar each system gets, and what its parts ask of the window. Dragging one for real is `pnpm check:desktop`'s. */
import { afterEach, describe, expect, it } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { Column, Text } from 'gesso-core';
import { createComponent, type IslandMount, type IslandPlacement } from 'gesso-framework';
import { renderTest, serveForTest, type Rendered, type ServedForTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { DesktopWindows, type DesktopWindowState } from './desktop';
import { WindowTitleBar } from './titleBar';

let ui: Rendered;
let served: ServedForTest;
afterEach(() => {
  ui?.unmount();
  served?.dispose();
});

async function mount(platform: DesktopWindowState['platform'], props: Record<string, unknown> = {}) {
  const window = new BehaviorSubject<DesktopWindowState>({
    platform,
    maximized: false,
    fullScreen: false,
    focused: true
  });
  const asked: string[] = [];
  const ask = (what: string) => () => void asked.push(what);
  served = serveForTest([
    {
      token: DesktopWindows,
      source: {
        view: { count: new BehaviorSubject(1), id: new BehaviorSubject(1), window },
        commands: {
          open: ask('open'),
          closeThis: ask('close'),
          minimizeThis: ask('minimize'),
          toggleMaximizeThis: ask('maximize')
        }
      }
    }
  ]);
  const mounts = new Map<string, IslandMount>();
  const places = new Map<string, IslandPlacement>();
  ui = renderTest(
    createComponent(
      () => Column({ width: 600, height: 200 }, createComponent(WindowTitleBar, { title: 'Juniper Stock', ...props })),
      {}
    ),
    {
      width: 600,
      height: 200,
      channels: served.registry,
      onCreate: runtime =>
        runtime.onIslands(update => {
          update.unmounts?.forEach(id => (mounts.delete(id), places.delete(id)));
          update.mounts?.forEach(each => mounts.set(each.id, each));
          update.places?.forEach(each => places.set(each.id, each));
        })
    }
  );
  const settle = async () => {
    await served.settle();
    ui.frame();
    await served.settle();
    ui.frame();
  };
  served.get(DesktopWindows).view.window.subscribe(() => {});
  await settle();
  const drags = () => [...places.values()].map(({ box }) => [box.x, box.width]).sort((a, b) => a[0]! - b[0]!);
  return { window, asked, settle, mounts, drags };
}

describe('WindowTitleBar', () => {
  it('has the buttons Windows and Linux leave a window without, and moves it by the rest', async () => {
    for (const platform of ['windows', 'linux'] as const) {
      const { asked, settle, drags } = await mount(platform);
      for (const name of ['Minimize', 'Maximize', 'Close']) {
        ui.fireEvent.click(ui.getByRole('button', { name }));
      }
      await settle();
      expect(asked).toEqual(['minimize', 'maximize', 'close']);
      expect(drags()).toEqual([[0, 600 - 3 * 46]]);
      ui.unmount();
    }
  });

  it('draws Restore while the window is maximized, by the names it is given', async () => {
    const labels = { minimize: 'Réduire', maximize: 'Agrandir', restore: 'Restaurer', close: 'Fermer' };
    const { window, settle } = await mount('windows', { labels });
    expect(ui.queryByRole('button', { name: 'Agrandir' })).not.toBeNull();
    window.next({ ...window.value, maximized: true });
    await settle();
    expect(ui.queryByRole('button', { name: 'Agrandir' })).toBeNull();
    expect(ui.queryByRole('button', { name: 'Restaurer' })).not.toBeNull();
  });

  it("leaves room for a Mac's own buttons, until the window is full screen", async () => {
    const { window, settle, drags } = await mount('macos');
    expect(ui.queryByRole('button')).toBeNull();
    expect(drags()).toEqual([
      [0, 78],
      [78, 522]
    ]);
    window.next({ ...window.value, fullScreen: true });
    await settle();
    expect(drags()).toEqual([[0, 600]]);
  });

  it('is a bar with a title and no buttons where there is no window, as in a browser tab', async () => {
    await mount('');
    expect(ui.queryByRole('button')).toBeNull();
    expect(ui.getByText('Juniper Stock')).toBeDefined();
  });

  it('is not dragged by what the application puts in it', async () => {
    const { drags } = await mount('windows', {
      leading: Column({ width: 40 }, Text({ text: 'File' })),
      children: Column({ width: 100 }, Text({ text: 'Find' }))
    });
    expect(drags()).toEqual([[40, 600 - 40 - 100 - 3 * 46]]);
  });

  it('maximizes on the second press the page says it had', async () => {
    const { mounts, asked, settle } = await mount('linux');
    const [island] = [...mounts.values()];
    ui.runtime.applyIslandMessage({ type: 'islandEvent', id: island!.id, event: 'doublePress', seq: 1 });
    ui.frame();
    await settle();
    expect(asked).toEqual(['maximize']);
  });
});
