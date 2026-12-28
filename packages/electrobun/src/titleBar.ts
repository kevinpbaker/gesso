/**
 * `gesso-electrobun/title-bar`: a window's title bar, drawn by its page.
 *
 * It runs in the render worker, beside the rest of the screen.
 */
import {
  Box,
  Button,
  Row,
  Text,
  iconSource,
  interactive,
  percent,
  type UiChild,
  type UiColorValue,
  type UiModifier
} from 'gesso-core';
import {
  Island,
  MediaService,
  createComponent,
  input,
  show,
  type ComponentContext,
  type Inputs
} from 'gesso-framework';
import { combineLatest, distinctUntilChanged, map, of, type Observable } from 'rxjs';

import { DesktopWindows } from './desktop';
import { TITLE_BAR_HEIGHT } from './titleBarHeight';
import { WindowDrag } from './windowDrag';
import type { DesktopWindowState } from './windowState';

export { TITLE_BAR_HEIGHT } from './titleBarHeight';
export { WindowDrag, type WindowDragEvent } from './windowDrag';

/** What a screen reader calls the buttons. */
export interface WindowButtonLabels {
  readonly minimize: string;
  readonly maximize: string;
  /** The same button, once the window is maximized. */
  readonly restore: string;
  readonly close: string;
}

export interface WindowTitleBarProps {
  /** What the window is called, drawn in the bar. */
  title?: string;
  /** Default 36. Give `drawnTitleBar` the same, which puts a Mac's buttons in the middle of it. */
  height?: number;
  /** A palette name or a colour. Default `surface`. */
  backgroundColor?: UiColorValue;
  /** Drawn at the start, before the title: a menu bar, a sidebar's button. A press on it is its own. */
  leading?: UiChild;
  /** Drawn at the end, before the window's buttons: a search field, a share button. A press on it is its own. */
  children?: UiChild;
  /** Default English. */
  labels?: WindowButtonLabels;
}

/** The room a Mac's three buttons take, from the window's left edge. */
const MAC_BUTTONS = 78;
/** Windows' own size for one. */
const BUTTON_WIDTH = 46;
const LABELS: WindowButtonLabels = { minimize: 'Minimize', maximize: 'Maximize', restore: 'Restore', close: 'Close' };
const ICON_SIZE = 10;
/** Drawn on a grid of `ICON_SIZE`, a line to a pixel. */
const ICONS = {
  minimize: 'M0 5.5H10',
  maximize: 'M0.5 0.5H9.5V9.5H0.5Z',
  restore: 'M0.5 2.5H7.5V9.5H0.5ZM2.5 2.5V0.5H9.5V7.5H7.5',
  close: 'M0.5 0.5L9.5 9.5M9.5 0.5L0.5 9.5'
} as const;
/** Windows' own red for a Close under the pointer, and under a press. */
const CLOSE_HOVERED = '#c42b1c';
const CLOSE_PRESSED = '#b3271a';

/**
 * A title bar for a window made with `drawnTitleBar()`: it moves the
 * window when dragged, maximizes it when pressed twice, and on Windows
 * and Linux has the buttons to minimize, maximize and close it. A Mac
 * keeps its own three, and the bar leaves them room.
 *
 *   <column width={percent(100)} height={percent(100)}>
 *     <WindowTitleBar title="Juniper Stock">
 *       <Button label="Share" size="small" variant="plain" onClick={share} />
 *     </WindowTitleBar>
 *     <Screen />
 *   </column>
 *
 * The page registers `windowDragIsland`, the render worker uses the
 * `DesktopWindows` channel, and the main process gives each transport its
 * `window`. The bar is dragged by its title and the empty part around
 * it, and nowhere else, so what is put in it needs no telling apart.
 */
export function WindowTitleBar(inputs: Inputs<WindowTitleBarProps>, ctx: ComponentContext): UiChild {
  const { view, send } = ctx.channel(DesktopWindows);
  const { icons } = ctx.inject(MediaService);
  const title = input(inputs.title, '');
  const height = input(inputs.height, TITLE_BAR_HEIGHT);
  const labels = input(inputs.labels, LABELS);
  const is = <T>(read: (window: DesktopWindowState) => T): Observable<T> =>
    view.window.pipe(map(read), distinctUntilChanged());
  const ink = is(({ focused }): UiColorValue => (focused ? 'text' : 'textMuted'));
  const maximized = is(window => window.maximized);

  return Row(
    { width: percent(100), height, flexShrink: 0, backgroundColor: input(inputs.backgroundColor, 'surface') },
    // Full screen, a Mac puts its buttons away with its menu bar.
    show(
      is(({ platform, fullScreen }) => platform === 'macos' && !fullScreen),
      () => Box({ width: MAC_BUTTONS, height: percent(100), flexShrink: 0 }, drag())
    ),
    inputs.leading.pipe(map(leading => leading ?? [])),
    Box(
      { flex: 1, minWidth: 0, height: percent(100), position: 'relative' },
      Row(
        { width: percent(100), height: percent(100), y: 'center', paddingX: 12 },
        Text({ text: title, color: ink, fontSize: 13, maxLines: 1, selectable: false })
      ),
      Box({ position: 'absolute', inset: 0 }, drag())
    ),
    inputs.children.pipe(map(children => children ?? [])),
    show(
      is(({ platform }) => platform === 'windows' || platform === 'linux'),
      () =>
        Row(
          { height: percent(100), flexShrink: 0 },
          windowButton(labels.pipe(map(each => each.minimize)), of('minimize' as const), () => send.minimizeThis()),
          windowButton(
            combineLatest([labels, maximized]).pipe(map(([each, on]) => (on ? each.restore : each.maximize))),
            maximized.pipe(map(on => (on ? 'restore' : 'maximize'))),
            () => send.toggleMaximizeThis()
          ),
          windowButton(labels.pipe(map(each => each.close)), of('close' as const), () => send.closeThis(), CLOSE)
        )
    )
  );

  /** What moves the window, over what is drawn under it. */
  function drag(): UiChild {
    return createComponent(Island<Record<string, never>, 'doublePress'>, {
      of: WindowDrag,
      props: {},
      onEvent: () => send.toggleMaximizeThis(),
      focusable: false,
      width: percent(100),
      height: percent(100)
    });
  }

  /** One of the window's buttons. Not a tab stop, as no system's is: the keyboard has its own way to each. */
  function windowButton(
    label: Observable<string>,
    icon: Observable<keyof typeof ICONS>,
    onClick: () => void,
    pointed: UiModifier = BUTTON
  ): UiChild {
    const path = icon.pipe(map(name => ICONS[name]));
    return Button(
      {
        label,
        onClick,
        tabStop: false,
        width: BUTTON_WIDTH,
        height: percent(100),
        x: 'center',
        y: 'center',
        modifiers: [pointed]
      },
      Box({
        width: ICON_SIZE,
        height: ICON_SIZE,
        objectFit: 'fill',
        hitTestable: false,
        selectable: false,
        modifiers: [
          iconSource({
            rasterizer: icons,
            path,
            viewBox: ICON_SIZE,
            size: ICON_SIZE,
            color: ink,
            style: 'stroke',
            strokeWidth: 1
          })
        ]
      })
    );
  }
}

const BUTTON: UiModifier = interactive({
  hover: true,
  press: true,
  hovered: { backgroundColor: 'controlBackgroundHovered' },
  pressed: { backgroundColor: 'controlBackgroundPressed' }
});
const CLOSE: UiModifier = interactive({
  hover: true,
  press: true,
  hovered: { backgroundColor: CLOSE_HOVERED },
  pressed: { backgroundColor: CLOSE_PRESSED }
});
