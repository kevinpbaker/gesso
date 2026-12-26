import { BehaviorSubject, combineLatest, distinctUntilChanged, filter, map, type Observable } from 'rxjs';

import { controlled, createComponent, FocusService, input, type ComponentContext, type Inputs } from 'gesso-framework';
import {
  Box,
  dragSessionFor,
  dropTarget,
  measure,
  percent,
  type LayoutBox,
  type UiChild,
  type UiElement,
  type UiKeyboardEvent,
  type UiNode,
  type UiPointerEvent
} from 'gesso-core';
import { CONTROL_FOCUS_RING, CONTROL_INTERACTION, layoutOf, modifiersOf, type ControlLayoutProps } from '../internals';
import { Menu, type MenuItem } from '../Menu';
import { wordNow, wordsFor } from '../messages';
import type { NavigationIcon } from '../NavigationRail';
import { TabBar, type TabBarTab } from '../TabBar';
import {
  closeDockPanel,
  directionOf,
  dockTabs,
  groupsOf,
  groupWith,
  leastAlong,
  moveDockPanel,
  planDock,
  resizeDock,
  seamKey,
  showDockPanel,
  tidyDock,
  type DockBox,
  type DockGroup,
  type DockNode,
  type DockPart,
  type DockPlace,
  type DockPlan,
  type DockSeam,
  type DockSide
} from './dockTree';

/** One panel of a `DockLayout`: a file tree, a chart, a log. */
export interface DockPanel {
  /** Unique among the panels: what the layout names it by. */
  readonly key: string;
  /** Its tab's label. */
  readonly title: string;
  readonly content: UiChild;
  /** A glyph before the title, as `TabBar` takes one. */
  readonly icon?: NavigationIcon;
  /** Unsaved: a dot on its tab. */
  readonly dirty?: boolean;
  /**
   * The person can close it, and the layout then names it nowhere. Give
   * them a way to open it again, with `showDockPanel`. A panel that is
   * not closable is always somewhere: one that the layout leaves out,
   * as a saved layout does a panel that is newer than it, is put with
   * the first group's tabs. Default false.
   */
  readonly closable?: boolean;
}

/**
 * Panels that the person arranges: dragged by their tabs beside one
 * another, stacked as tabs in one place, and resized, as an editor's or
 * a trading desk's are.
 *
 * `PanelGroup` is for an arrangement the application decides and the
 * person resizes. Here the arrangement is theirs, and it is a value: a
 * `DockNode`, plain data of keys and shares, to save and to give back.
 *
 * **Dragging.** A tab dropped on another group's tabs joins them, at
 * that place. Dropped near a side of a group it takes that half of it,
 * and dropped at the layout's own edge it takes the whole of that side.
 * What the drop would do is drawn while the tab is held over it, and
 * Escape puts the tab back.
 *
 * **A panel keeps what is in it.** Every panel is built once, the first
 * time it is shown, and is then only placed: moved to another group or
 * behind another tab, it keeps its text, its scroll and its state.
 *
 * **Operable from the keyboard.** Each group's tabs are a `TabBar`, so
 * the arrows choose a tab and Mod+Shift with them moves it. The menu key
 * or Shift+F10 opens a tab's menu, which can put it everywhere a drag
 * can. Each divider takes focus and moves with the arrows.
 */
export interface DockLayoutProps extends ControlLayoutProps {
  panels: readonly DockPanel[];
  /** Where the panels are, when the application owns it. */
  layout?: DockNode | null;
  /** Where they start, when the component owns it. Default: all in one group. */
  defaultLayout?: DockNode | null;
  /** Every change the person makes: a panel moved, resized, chosen or closed. */
  onLayoutChange?: (layout: DockNode | null) => void;
  /** What the groups of tabs are called to a screen reader. Default "Panels". */
  label?: string;
}

/** How tall a group's tabs are, in pixels. */
const BAR = 40;
/** How wide a divider is to the pointer. */
const SEAM = 6;
/** The least a group is resized to, in pixels. */
const LEAST = 80;
/** How near the layout's edge a tab is dropped to take the whole side. */
const RIM = 20;
/** How far into a group its sides reach, as a share of it. */
const SIDE_SHARE = 0.25;
const STEP = 10;
const BIG_STEP = 50;

const SIDES: readonly DockSide[] = ['left', 'right', 'top', 'bottom'];

let docks = 0;

export function DockLayout(inputs: Inputs<DockLayoutProps>, ctx: ComponentContext): UiChild {
  const say = wordsFor(ctx);
  const now = wordNow(ctx);
  const focus = ctx.inject(FocusService);
  const label = input(inputs.label, 'Panels');
  const dragType = `gesso/dock-${docks++}`;
  const track = new BehaviorSubject<LayoutBox>({ x: 0, y: 0, width: 0, height: 0 });
  let root: UiNode | null = null;

  const owned = controlled<DockNode | null>({
    component: 'DockLayout',
    name: 'layout',
    source: inputs.layout,
    initial: inputs.defaultLayout,
    fallback: dockTabs(inputs.panels.value.map(panel => panel.key)),
    onChange: inputs.onLayoutChange
  });

  const panelNamed = (key: string): DockPanel | undefined => inputs.panels.getValue().find(panel => panel.key === key);

  /** The layout as it is drawn: only panels there are, and every one that cannot be closed. */
  const fitted = (layout: DockNode | null, panels: readonly DockPanel[]): DockPart | null => {
    const known = new Set(panels.map(panel => panel.key));
    let tree = tidyDock(layout, key => known.has(key));
    for (const panel of panels) {
      if (panel.closable === true || groupWith(tree, panel.key) !== undefined) continue;
      const first = groupsOf(tree)[0];
      const added = showDockPanel(tree, panel.key);
      // It joins the tabs without coming to their front.
      tree = tidyDock(first === undefined ? added : showDockPanel(added, first.active));
    }
    return tree;
  };
  const tree = new BehaviorSubject<DockPart | null>(null);
  const plan = new BehaviorSubject<DockPlan>(planDock(null));
  /** Panels that have been shown, whose content is built and kept. */
  const shown = new BehaviorSubject<ReadonlySet<string>>(new Set());
  ctx.effect(combineLatest([owned.value, inputs.panels]), ([layout, panels]) => {
    const next = fitted(layout, panels);
    const active = groupsOf(next).map(group => group.active);
    if (active.some(key => !shown.value.has(key))) shown.next(new Set([...shown.value, ...active]));
    tree.next(next);
    plan.next(planDock(next));
  });

  const change = (next: DockNode | null): void => {
    if (next !== tree.value) owned.change(next);
  };

  // ---------------------------------------------------------------------
  // Tabs
  // ---------------------------------------------------------------------

  /** Each group's strip of tabs, which is what a panel moved by the keyboard leaves focus on. */
  const strips = new Map<string, UiNode>();
  /** The panel a menu moved, whose tabs take focus once they are there and the menu has let go of it. */
  let following: string | null = null;
  const follow = (): void => {
    if (following === null) return;
    const strip = strips.get(groupWith(tree.value, following)?.id ?? '');
    if (strip === undefined) return;
    focus.focus(strip);
    // A menu that is still closing keeps focus to itself. It gives it back to a strip, or to nothing if that has gone,
    // and then it is asked for once more.
    if (focus.focused.value === strip) following = null;
  };
  const isStrip = (node: UiNode): boolean => [...strips.values()].includes(node);
  ctx.effect(focus.focused, node => {
    if (following === null || (node !== null && !isStrip(node))) return;
    queueMicrotask(() => {
      follow();
      following = null;
    });
  });

  const move = (panel: string, place: DockPlace, keyboard = false): void => {
    if (tree.value === null) return;
    if (keyboard) following = panel;
    change(moveDockPanel(tree.value, panel, place));
    follow();
  };

  const groupStream = <T>(
    id: string,
    read: (group: DockGroup) => T,
    same: (a: T, b: T) => boolean = Object.is
  ): Observable<T> =>
    tree.pipe(
      map(each => groupsOf(each).find(group => group.id === id)),
      // Gone from the layout, it is about to go from the tree of nodes.
      filter(group => group !== undefined),
      map(read),
      distinctUntilChanged(same)
    );
  const boxStream = (id: string): Observable<DockBox> =>
    plan.pipe(
      map(each => each.groups.find(({ group }) => group.id === id)?.box),
      filter(box => box !== undefined)
    );
  const placed = (box: Observable<DockBox>) => ({
    position: 'absolute' as const,
    left: share(box, each => each.x),
    top: share(box, each => each.y),
    width: share(box, each => each.width)
  });

  const menuOpen = new BehaviorSubject(false);
  /** The tab whose menu it is, kept as the menu closes: what it chose is about this one. */
  const asked = new BehaviorSubject<{
    readonly panel: string;
    readonly anchor: UiNode | null;
    readonly at?: { readonly x: number; readonly y: number };
  } | null>(null);

  const bars = new Map<string, UiElement>();
  const barOf = (id: string): UiElement => {
    const made = bars.get(id);
    if (made !== undefined) return made;
    const tabs = combineLatest([groupStream(id, group => group.panels, sameList), inputs.panels]).pipe(
      map(([keys, panels]): readonly TabBarTab[] =>
        keys.flatMap(key => {
          const panel = panels.find(each => each.key === key);
          return panel === undefined
            ? []
            : [
                {
                  value: key,
                  label: panel.title,
                  closable: panel.closable === true,
                  ...(panel.icon === undefined ? {} : { icon: panel.icon }),
                  ...(panel.dirty === undefined ? {} : { dirty: panel.dirty })
                }
              ];
        })
      )
    );
    const bar = Box(
      {
        key: `tabs ${id}`,
        ...placed(boxStream(id)),
        height: BAR,
        // Over the panel, whose box starts under it.
        zIndex: 1,
        paddingX: 4,
        y: 'center',
        backgroundColor: 'surface',
        overflow: 'hidden'
      },
      createComponent(TabBar, {
        width: percent(100),
        label,
        tabs,
        value: groupStream(id, group => group.active),
        dragType,
        ref: (node: UiNode | null) => {
          if (node === null) {
            strips.delete(id);
          } else {
            strips.set(id, node);
            // Not from inside the build that made it.
            queueMicrotask(follow);
          }
        },
        onChange: (key: string) => change(showDockPanel(tree.value, key)),
        onMove: (key: string, index: number) => move(key, { kind: 'tabs', group: id, index }),
        onDrop: (key: string, index: number) => move(key, { kind: 'tabs', group: id, index }),
        onClose: (key: string) => change(closeDockPanel(tree.value, key)),
        onContextMenu: (panel: string, at?: { readonly x: number; readonly y: number }) => {
          asked.next({
            panel,
            anchor: at === undefined ? (strips.get(id) ?? null) : null,
            ...(at === undefined ? {} : { at })
          });
          menuOpen.next(true);
        }
      })
    );
    bars.set(id, bar);
    return bar;
  };

  /** Everywhere a drag could put the panel, and nowhere it already is. */
  const menuItems = (panel: string): readonly MenuItem[] => {
    const own = groupWith(tree.value, panel);
    const groups = groupsOf(tree.value);
    if (own === undefined) return [];
    const sides = (kind: string, word: 'gesso.dock.split' | 'gesso.dock.edge'): readonly MenuItem[] =>
      SIDES.map(side => ({ value: `${kind} ${side}`, label: now(word, { side }) }));
    return [
      {
        value: 'split',
        label: now('gesso.dock.splitMenu'),
        disabled: own.panels.length === 1,
        items: sides('split', 'gesso.dock.split')
      },
      {
        value: 'join',
        label: now('gesso.dock.joinMenu'),
        disabled: groups.length === 1,
        items: groups
          .filter(group => group !== own)
          .map(group => ({
            value: `join ${group.id}`,
            label: group.panels.map(key => panelNamed(key)?.title ?? key).join(', ')
          }))
      },
      {
        value: 'edge',
        label: now('gesso.dock.edgeMenu'),
        disabled: groups.length === 1 && own.panels.length === 1,
        items: sides('edge', 'gesso.dock.edge')
      },
      ...(panelNamed(panel)?.closable === true ? [{ value: 'close', label: now('gesso.close'), separator: true }] : [])
    ];
  };
  const chooseFromMenu = (choice: string): void => {
    const panel = asked.value?.panel;
    const own = groupWith(tree.value, panel ?? '');
    if (panel === undefined || own === undefined) return;
    const [kind, rest = ''] = choice.split(/ (.*)/s);
    if (kind === 'split') move(panel, { kind: 'beside', group: own.id, side: rest as DockSide }, true);
    else if (kind === 'edge') move(panel, { kind: 'edge', side: rest as DockSide }, true);
    else if (kind === 'join') move(panel, { kind: 'tabs', group: rest }, true);
    else if (kind === 'close') change(closeDockPanel(tree.value, panel));
  };

  // ---------------------------------------------------------------------
  // Panels
  // ---------------------------------------------------------------------

  const bodies = new Map<string, UiElement>();
  /** A panel's place in the layout. Its element is made once, so wherever it goes its content stays built. */
  const bodyOf = (key: string): UiElement => {
    const made = bodies.get(key);
    if (made !== undefined) return made;
    const box = plan.pipe(
      map(each => each.groups.find(({ group }) => group.panels.includes(key))?.box),
      filter(each => each !== undefined)
    );
    const panel = inputs.panels.pipe(
      map(panels => panels.find(each => each.key === key)),
      filter(each => each !== undefined)
    );
    const content = combineLatest([
      panel.pipe(
        map(each => each.content),
        distinctUntilChanged()
      ),
      shown
    ]).pipe(
      map(([child, open]) => (open.has(key) ? child : null)),
      distinctUntilChanged()
    );
    const body = Box(
      {
        key: `panel ${key}`,
        ...placed(box),
        height: share(box, each => each.height),
        // Its tabs are drawn over this much of it.
        paddingTop: BAR,
        overflow: 'hidden',
        // Behind another tab it is hidden and not taken away: nothing drawn, pressed, focused or read.
        visible: tree.pipe(
          map(each => groupWith(each, key)?.active === key),
          distinctUntilChanged()
        ),
        role: 'tabpanel',
        label: panel.pipe(
          map(each => each.title),
          distinctUntilChanged()
        )
      },
      content as unknown as UiChild
    );
    bodies.set(key, body);
    return body;
  };

  // ---------------------------------------------------------------------
  // Dividers
  // ---------------------------------------------------------------------

  const seamAt = (key: string): DockSeam | undefined => plan.value.seams.find(seam => seamKey(seam) === key);
  const sharesOf = (seam: DockSeam): { before: number; both: number; least: number; most: number; pixels: number } => {
    const row = seam.direction === 'row';
    const extent = row ? track.value.width * seam.within.width : track.value.height * seam.within.height;
    const parent = partAt(tree.value, seam.path);
    const before = parent.sizes[seam.index]!;
    const both = before + parent.sizes[seam.index + 1]!;
    const room = (part: DockPart): number => (extent <= 0 ? 0 : (LEAST * leastAlong(part, seam.direction)) / extent);
    // In a window too small for both, neither is held to its least.
    const least = Math.min(room(seam.before), both / 2);
    const most = Math.max(both - room(seam.after), both / 2);
    return { before, both, least, most, pixels: extent };
  };
  const resize = (seam: DockSeam, wanted: number): void => {
    const { least, most, before } = sharesOf(seam);
    const next = Math.min(most, Math.max(least, wanted));
    if (Math.abs(next - before) > 1e-9) change(resizeDock(tree.value!, seam.path, seam.index, next));
  };

  let grab: { readonly at: number; readonly before: number } | null = null;
  const seams = new Map<string, UiElement>();
  const seamOf = (key: string): UiElement => {
    const made = seams.get(key);
    if (made !== undefined) return made;
    const row = seamAt(key)!.direction === 'row';
    const seam = plan.pipe(
      map(each => each.seams.find(one => seamKey(one) === key)),
      filter(each => each !== undefined)
    );
    const box = seam.pipe(map(each => each.box));
    const along = (event: UiPointerEvent): number => (row ? event.x : event.y);
    const start = (event: UiPointerEvent): void => {
      event.stopPropagation();
      grab = { at: along(event), before: sharesOf(seamAt(key)!).before };
    };
    const drag = (event: UiPointerEvent): void => {
      event.stopPropagation();
      if (grab === null) start(event);
      const { pixels } = sharesOf(seamAt(key)!);
      if (pixels > 0) resize(seamAt(key)!, grab!.before + (along(event) - grab!.at) / pixels);
    };
    const end = (): void => {
      grab = null;
    };
    const element = Box(
      {
        key: `divider ${key}`,
        focusable: true,
        modifiers: [CONTROL_INTERACTION, CONTROL_FOCUS_RING],
        ...placed(box),
        ...(row
          ? { width: SEAM, marginLeft: -SEAM / 2, height: share(box, each => each.height) }
          : { height: SEAM, marginTop: -SEAM / 2 }),
        // Over the panels either side, which reach the middle of it.
        zIndex: 2,
        x: 'center',
        y: 'center',
        backgroundColor: 'transparent',
        cursor: row ? 'col-resize' : 'row-resize',
        role: 'separator',
        label: combineLatest([seam, inputs.panels]).pipe(
          map(([each, panels]) => {
            const { active } = groupsOf(each.before)[0]!;
            return panels.find(panel => panel.key === active)?.title ?? active;
          }),
          distinctUntilChanged(),
          (title: Observable<string>) => say('gesso.panelGroup.resize', { panel: title })
        ),
        valueNow: seam.pipe(
          map(each => {
            const { before, both } = sharesOf(each);
            return Math.round((before / both) * 100);
          }),
          distinctUntilChanged()
        ),
        valueMin: 0,
        valueMax: 100,
        onPanStart: start,
        onPanMove: drag,
        onPanEnd: end,
        // A divider held still before it moves arrives as a Drag; see `Slider`.
        onDragStart: start,
        onDragMove: drag,
        onDragEnd: end,
        // Back to half each.
        onDoubleClick: () => resize(seamAt(key)!, sharesOf(seamAt(key)!).both / 2),
        onKeyDown: (event: UiKeyboardEvent) => {
          const { before, least, most, pixels } = sharesOf(seamAt(key)!);
          const step = (event.modifiers.shift ? BIG_STEP : STEP) / Math.max(1, pixels);
          if (event.key === (row ? 'ArrowRight' : 'ArrowDown')) resize(seamAt(key)!, before + step);
          else if (event.key === (row ? 'ArrowLeft' : 'ArrowUp')) resize(seamAt(key)!, before - step);
          else if (event.key === 'Home') resize(seamAt(key)!, least);
          else if (event.key === 'End') resize(seamAt(key)!, most);
          else return;
          event.preventDefault();
          event.stopPropagation();
        }
      },
      Box({ width: row ? 1 : percent(100), height: row ? percent(100) : 1, backgroundColor: 'border' })
    );
    seams.set(key, element);
    return element;
  };

  // ---------------------------------------------------------------------
  // Dropping
  // ---------------------------------------------------------------------

  /** Where a tab let go here would go, and the part of the layout it would take. */
  const landing = (panel: string, x: number, y: number): { place: DockPlace; box: DockBox } | null => {
    const whole = track.value;
    const own = groupWith(tree.value, panel);
    if (own === undefined || whole.width <= 0 || whole.height <= 0) return null;
    const at = { x: (x - whole.x) / whole.width, y: (y - whole.y) / whole.height };
    const alone = own.panels.length === 1;
    if (!(alone && plan.value.groups.length === 1)) {
      const away: readonly [DockSide, number][] = [
        ['left', x - whole.x],
        ['right', whole.x + whole.width - x],
        ['bottom', whole.y + whole.height - y]
      ];
      const rim = away.find(([, distance]) => distance < RIM)?.[0];
      if (rim !== undefined) return { place: { kind: 'edge', side: rim }, box: sideOf(WHOLE, rim, SIDE_SHARE) };
    }
    const over = plan.value.groups.find(
      ({ box }) => at.x >= box.x && at.x < box.x + box.width && at.y >= box.y && at.y < box.y + box.height
    );
    if (over === undefined) return null;
    const { group, box } = over;
    const bar = BAR / whole.height;
    const body: DockBox = { x: box.x, y: box.y + bar, width: box.width, height: Math.max(box.height - bar, 1e-6) };
    const u = (at.x - body.x) / body.width;
    const v = (at.y - body.y) / body.height;
    const near: readonly [DockSide, number][] = [
      ['left', u],
      ['right', 1 - u],
      ['top', v],
      ['bottom', 1 - v]
    ];
    const [side, distance] = near.reduce((best, each) => (each[1] < best[1] ? each : best));
    if (v >= 0 && distance < SIDE_SHARE) {
      return alone && group === own
        ? null
        : { place: { kind: 'beside', group: group.id, side }, box: sideOf(box, side, 0.5) };
    }
    return group === own ? null : { place: { kind: 'tabs', group: group.id }, box };
  };

  const landingBox = new BehaviorSubject<DockBox | null>(null);
  const dropZone = dropTarget({
    accepts: dragType,
    onOver: (payload, at) => landingBox.next(landing(payload.data as string, at.x, at.y)?.box ?? null),
    onLeave: () => landingBox.next(null),
    onDrop: (payload, at) => {
      const found = landing(payload.data as string, at.x, at.y);
      if (found === null) return 'none';
      move(payload.data as string, found.place);
      return 'move';
    }
  });
  const landingShown = landingBox.pipe(
    map(box => box !== null),
    distinctUntilChanged()
  );
  const lastLanding = landingBox.pipe(filter(box => box !== null));

  // ---------------------------------------------------------------------

  /** What there is to draw, in reading order. Changes when the arrangement does and not when a divider moves. */
  const parts = plan.pipe(
    map(({ order, groups }) =>
      order.flatMap(each => {
        if ('seam' in each) return [`seam ${each.seam}`];
        const { panels } = groups.find(({ group }) => group.id === each.group)!.group;
        return [`tabs ${each.group}`, ...panels.map(panel => `panel ${panel}`)];
      })
    ),
    distinctUntilChanged(sameList),
    map(names => {
      const present = new Set(names);
      const elements = names.map(name => {
        const [kind, key = ''] = name.split(/ (.*)/s);
        return kind === 'tabs' ? barOf(key) : kind === 'panel' ? bodyOf(key) : seamOf(key);
      });
      // What has gone is made anew if it comes back, with nothing held of it until then.
      for (const [made, kind] of [
        [bars, 'tabs'],
        [bodies, 'panel'],
        [seams, 'seam']
      ] as const) {
        for (const key of made.keys()) if (!present.has(`${kind} ${key}`)) made.delete(key);
      }
      return elements;
    })
  );

  return Box(
    {
      width: percent(100),
      height: percent(100),
      ...layoutOf(inputs),
      position: 'relative',
      ref: (node: UiNode | null) => (root = node),
      modifiers: modifiersOf(inputs, measure(track), dropZone),
      onKeyDown: (event: UiKeyboardEvent) => {
        // A tab being carried goes back where it was.
        if (event.key !== 'Escape' || root === null) return;
        const session = dragSessionFor(root);
        if (session.state?.payload.type !== dragType) return;
        session.cancel();
        event.preventDefault();
        event.stopPropagation();
      }
    },
    parts as unknown as UiChild,
    landingShown.pipe(
      map(on =>
        on
          ? [
              Box({
                key: 'landing',
                ...placed(lastLanding),
                height: share(lastLanding, each => each.height),
                zIndex: 3,
                hitTestable: false,
                backgroundColor: 'primary',
                opacity: 0.2,
                borderRadius: 6
              })
            ]
          : []
      )
    ) as unknown as UiChild,
    createComponent(Menu, {
      open: menuOpen,
      onOpenChange: (open: boolean) => menuOpen.next(open),
      anchor: asked.pipe(map(each => each?.anchor ?? null)),
      at: asked.pipe(
        map(each => each?.at),
        filter(at => at !== undefined)
      ),
      label: say('gesso.dock.menu'),
      items: asked.pipe(map(each => (each === null ? [] : menuItems(each.panel)))),
      onSelect: chooseFromMenu
    })
  );
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((each, index) => each === b[index]);

const WHOLE: DockBox = { x: 0, y: 0, width: 1, height: 1 };

/** The part of a box that something put along one of its sides takes. */
function sideOf(box: DockBox, side: DockSide, portion: number): DockBox {
  if (directionOf(side) === 'row') {
    const width = box.width * portion;
    return { ...box, width, x: side === 'left' ? box.x : box.x + box.width - width };
  }
  const height = box.height * portion;
  return { ...box, height, y: side === 'top' ? box.y : box.y + box.height - height };
}

/** One side of a box that follows the layout, as a length. */
function share(box: Observable<DockBox>, read: (box: DockBox) => number) {
  return box.pipe(
    map(read),
    distinctUntilChanged(),
    map(value => percent(value * 100))
  );
}

/** The split at a path. */
function partAt(tree: DockPart | null, path: string): Extract<DockPart, { kind: 'split' }> {
  let part = tree!;
  for (const step of path.split('/')) {
    if (step !== '' && part.kind === 'split') part = part.children[Number(step)]!;
  }
  return part as Extract<DockPart, { kind: 'split' }>;
}
