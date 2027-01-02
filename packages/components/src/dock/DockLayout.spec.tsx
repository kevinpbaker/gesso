import { afterEach, describe, expect, it } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { FocusService, type ComponentContext, type Inputs } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';
import { lightTheme, type UiChild, type UiNode } from 'gesso-core';
import { normalizeColor } from 'gesso-core/internal';

import { TextInput } from '../TextInput';
import { DockLayout, type DockPanel } from './DockLayout';
import { dockColumn, dockRow, dockTabs, openDockPanels, showDockPanel, type DockNode } from './dockTree';

let ui: Rendered;
afterEach(() => ui?.unmount());

/** How often each panel's body ran: more than once is content that was lost. */
let built: Record<string, number> = {};
function Body(inputs: Inputs<{ name: string }>, _ctx: ComponentContext): UiChild {
  const name = inputs.name.value;
  built[name] = (built[name] ?? 0) + 1;
  return (
    <column gap={4} padding={8}>
      <text text={`The ${name}`} />
      <TextInput label={`Note on ${name}`} />
    </column>
  );
}
const panel = (key: string, more: Partial<DockPanel> = {}): DockPanel => ({
  key,
  title: key[0]!.toUpperCase() + key.slice(1),
  content: <Body name={key} />,
  ...more
});

const DESK = [panel('orders'), panel('chart'), panel('log', { closable: true }), panel('notes')];
const START = dockRow([dockTabs(['orders', 'notes']), dockColumn(['chart', 'log'], [3, 1])], [1, 3]);

/** A desk of 800 by 600, whose owner takes every change. */
function mount(start: DockNode | null = START, panels: readonly DockPanel[] = DESK) {
  built = {};
  const layout = new BehaviorSubject<DockNode | null>(start);
  const list = new BehaviorSubject(panels);
  const changes: (DockNode | null)[] = [];
  ui = renderTest(
    <box width={800} height={600}>
      <DockLayout
        panels={list}
        layout={layout}
        onLayoutChange={next => {
          changes.push(next);
          layout.next(next);
        }}
      />
    </box>,
    { width: 800, height: 600 }
  );
  ui.frame();
  return { layout, list, changes };
}

const say = (node: DockNode | null): string => {
  if (node === null) return 'nothing';
  if (node.kind === 'tabs') return node.panels.map(key => (key === node.active ? key.toUpperCase() : key)).join('|');
  const parts = node.children.map((child, index) => `${say(child)} ${Math.round(node.sizes![index]! * 100)}`);
  return node.direction === 'row' ? `[${parts.join(', ')}]` : `{${parts.join(', ')}}`;
};
const tab = (name: string): UiNode => ui.getByRole('tab', { name });
const body = (name: string): UiNode => ui.getByRole('tabpanel', { name });
const middle = (node: UiNode): { x: number; y: number } => {
  const box = ui.getVisibleBox(node);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
/** Carries a tab to a point, and holds it there. */
function carry(name: string, x: number, y: number): void {
  const from = middle(tab(name));
  ui.fireEvent.pointerDown(from.x, from.y);
  ui.fireEvent.pointerMove(from.x + 10, from.y + 10);
  ui.fireEvent.pointerMove(x, y);
  ui.frame();
}
function drop(name: string, x: number, y: number): void {
  carry(name, x, y);
  ui.fireEvent.pointerUp(x, y);
  ui.frame();
  ui.frame();
}
/** Presses a key with the keyboard on `node`. */
const key = (node: UiNode, name: string, modifiers: { shift?: boolean } = {}): void => {
  ui.runtime.services.get(FocusService).focus(node);
  ui.fireEvent.keyDown(name, modifiers);
  ui.frame();
};
/** The strip of tabs a tab is in. */
const stripOf = (name: string): UiNode => {
  let node: UiNode | null = tab(name);
  while (node !== null && !ui.getAllByRole('tablist').includes(node)) node = node.parent;
  return node!;
};

describe('DockLayout', () => {
  it('lays each group out where the layout says, with a tab for each panel and one shown', () => {
    mount();
    expect(ui.getLayout(body('Orders'))).toMatchObject({ x: 0, y: 0, width: 200, height: 600 });
    expect(ui.getLayout(body('Chart'))).toMatchObject({ x: 200, y: 0, width: 600, height: 450 });
    expect(ui.getLayout(body('Log'))).toMatchObject({ x: 200, y: 450, width: 600, height: 150 });
    expect(ui.getAllByRole('tab').length).toBe(4);
    expect(ui.queryByRole('tabpanel', { name: 'Notes' })).toBeNull();
  });

  it('builds a panel the first time it is shown, and keeps it from then on', () => {
    mount();
    expect(built).toEqual({ orders: 1, chart: 1, log: 1 });
    ui.fireEvent.click(tab('Notes'));
    ui.frame();
    expect(body('Notes')).toBeDefined();
    ui.fireEvent.click(tab('Orders'));
    ui.frame();
    expect(built).toEqual({ orders: 1, chart: 1, log: 1, notes: 1 });
  });

  it('starts with every panel in one group, and keeps its own layout', () => {
    ui = renderTest(<DockLayout panels={DESK} />, { width: 800, height: 600 });
    ui.frame();
    expect(ui.getAllByRole('tablist').length).toBe(1);
    ui.fireEvent.click(tab('Chart'));
    ui.frame();
    expect(body('Chart')).toBeDefined();
  });

  describe('dragging a tab', () => {
    it('onto another group’s tabs joins them there', () => {
      const { layout } = mount();
      const at = middle(tab('Chart'));
      drop('Notes', at.x, at.y);
      expect(say(layout.value)).toBe('[ORDERS 25, {NOTES|chart 75, LOG 25} 75]');
    });

    it('near a side of a group takes that half of it', () => {
      const { layout } = mount();
      drop('Notes', 760, 250);
      expect(say(layout.value)).toBe('[ORDERS 25, {[CHART 50, NOTES 50] 75, LOG 25} 75]');
      expect(ui.getLayout(body('Notes'))).toMatchObject({ x: 500, y: 0, width: 300, height: 450 });
    });

    it('into the middle of a group joins its tabs', () => {
      const { layout } = mount();
      drop('Log', 500, 240);
      expect(say(layout.value)).toBe('[ORDERS|notes 25, chart|LOG 75]');
    });

    it('to the edge of the layout takes the whole side', () => {
      const { layout } = mount();
      drop('Notes', 400, 595);
      expect(say(layout.value)).toBe('{[ORDERS 25, {CHART 75, LOG 25} 75] 75, NOTES 25}');
    });

    it('within its own tabs changes their order', () => {
      const { layout } = mount();
      const at = middle(tab('Orders'));
      drop('Notes', at.x, at.y);
      expect(say(layout.value)).toBe('[NOTES|orders 25, {CHART 75, LOG 25} 75]');
    });

    it('back over the group it is alone in does nothing', () => {
      const { changes } = mount();
      drop('Chart', 500, 240);
      drop('Chart', 500, 60);
      expect(changes).toEqual([]);
    });

    it('keeps what is in the panel: it is moved and not built again', () => {
      mount();
      const note = ui.getByRole('textbox', { name: 'Note on log' });
      ui.runtime.services.get(FocusService).focus(note);
      ui.fireEvent.type('late van');
      ui.frame();
      drop('Log', 500, 240);
      expect(ui.getByRole('textbox', { name: 'Note on log' })).toBe(note);
      expect(ui.getSemantics(note).valueText).toBe('late van');
      expect(built.log).toBe(1);
    });

    it('tints the room it would take, over all else', () => {
      mount();
      ui.clearDraws();
      carry('Notes', 760, 300);
      const fills = ui.draws.flatMap((call, at) => (call.name === 'set:fillStyle' ? [at] : []));
      const primary = JSON.stringify(lightTheme.colors.primary);
      const last = fills.findLast(at => JSON.stringify(normalizeColor(ui.draws[at]!.args[0])) === primary) ?? -1;
      expect(last).toBeGreaterThan(-1);
      // The frame draws only what changed, a part at a time, each cleared first: the tint is the last fill of its part.
      const next = ui.draws.findIndex((call, at) => at > last && call.name === 'clearRect');
      const tint = ui.draws.slice(last, next === -1 ? undefined : next);
      expect(tint.filter(call => call.name === 'set:fillStyle')).toHaveLength(1);
      expect(tint.filter(call => call.name === 'arcTo')[0]!.args.slice(0, 4)).toEqual([800, 0, 800, 450]);
      expect(tint.some(call => call.name === 'fill')).toBe(true);
    });

    it('is put back by Escape', () => {
      const { changes } = mount();
      carry('Notes', 760, 250);
      key(ui.getAllByRole('tablist')[0]!, 'Escape');
      ui.fireEvent.pointerUp(760, 250);
      ui.frame();
      expect(changes).toEqual([]);
    });
  });

  describe('dividers', () => {
    const divider = (name: string): UiNode => ui.getByRole('separator', { name });

    it('are named by what they resize, and drag it', () => {
      const { layout } = mount();
      const shown = tab('Notes');
      expect(ui.getAllByRole('separator').length).toBe(2);
      const from = middle(divider('Resize Orders'));
      expect(from.x).toBe(200);
      ui.fireEvent.pointerDown(from.x, from.y);
      ui.fireEvent.pointerMove(from.x + 20, from.y);
      ui.fireEvent.pointerMove(from.x + 200, from.y);
      ui.fireEvent.pointerUp(from.x + 200, from.y);
      ui.frame();
      expect(say(layout.value)).toMatch(/^\[ORDERS\|notes 5[0], /);
      expect(ui.getLayout(body('Orders')).width).toBeCloseTo(400, 0);
      expect(built).toEqual({ orders: 1, chart: 1, log: 1 });
      expect(tab('Notes')).toBe(shown);
    });

    it('that turn are drawn and moved the new way', () => {
      const { layout } = mount(dockRow(['orders', 'chart']));
      expect(ui.getLayout(divider('Resize Orders')).height).toBe(600);
      layout.next(dockColumn(['orders', 'chart']));
      ui.frame();
      const turned = divider('Resize Orders');
      expect(ui.getLayout(turned).width).toBe(800);
      expect(ui.getLayout(turned.firstChild!)).toMatchObject({ width: 800, height: 1 });
      key(turned, 'ArrowDown');
      expect(ui.getLayout(body('Orders')).height).toBeCloseTo(310, 1);
    });

    it('move with the arrows, ten pixels or fifty, and stop at the least', () => {
      mount();
      const node = divider('Resize Orders');
      key(node, 'ArrowRight');
      expect(ui.getLayout(body('Orders')).width).toBeCloseTo(210, 1);
      key(node, 'ArrowRight', { shift: true });
      expect(ui.getLayout(body('Orders')).width).toBeCloseTo(260, 1);
      key(node, 'Home');
      expect(ui.getLayout(body('Orders')).width).toBeCloseTo(80, 1);
      key(node, 'End');
      expect(ui.getLayout(body('Chart')).width).toBeCloseTo(80, 1);
      key(divider('Resize Chart'), 'ArrowUp');
      expect(ui.getLayout(body('Chart')).height).toBeCloseTo(440, 1);
    });
  });

  describe('from the keyboard', () => {
    /** Opens the menu of the tab shown in a group, and chooses from it. */
    function choose(name: string, ...path: string[]): void {
      key(stripOf(name), 'F10', { shift: true });
      for (const label of path) {
        ui.fireEvent.click(ui.getByRole('menuitem', { name: label }));
        ui.frame();
      }
    }

    it('a tab’s menu splits, moves to other tabs and to an edge, and focus goes along', async () => {
      const { layout } = mount();
      choose('Orders', 'Split', 'Down');
      await ui.settle();
      expect(say(layout.value)).toBe('[{NOTES 50, ORDERS 50} 25, {CHART 75, LOG 25} 75]');
      choose('Orders', 'Move to the tabs with', 'Chart');
      await ui.settle();
      expect(say(layout.value)).toBe('[NOTES 25, {chart|ORDERS 75, LOG 25} 75]');
      choose('Orders', 'Move to the edge', 'Left');
      await ui.settle();
      expect(say(layout.value)).toBe('[ORDERS 25, NOTES 19, {CHART 75, LOG 25} 56]');
      const focused = ui.runtime.services.get(FocusService).focused.value;
      expect(focused).toBe(stripOf('Orders'));
    });

    it('is driven by keys alone: the menu, its submenu and what it does', async () => {
      const { layout } = mount();
      key(stripOf('Orders'), 'F10', { shift: true });
      for (const name of ['ArrowRight', 'ArrowDown', 'Enter']) {
        ui.fireEvent.keyDown(name);
        ui.frame();
      }
      await ui.settle();
      expect(say(layout.value)).toBe('[NOTES 13, ORDERS 13, {CHART 75, LOG 25} 75]');
      expect(ui.queryByRole('menuitem')).toBeNull();
      // The keyboard went along, so the same keys act on the tab that moved.
      expect(ui.runtime.services.get(FocusService).focused.value).toBe(stripOf('Orders'));
    });

    it('closes a panel that can be closed, and only that', async () => {
      const { layout } = mount();
      key(stripOf('Log'), 'Delete');
      expect(say(layout.value)).toBe('[ORDERS|notes 25, CHART 75]');
      key(stripOf('Chart'), 'Delete');
      expect(say(layout.value)).toBe('[ORDERS|notes 25, CHART 75]');
      layout.next(showDockPanel(layout.value, 'log'));
      ui.frame();
      expect(body('Log')).toBeDefined();
    });
  });

  describe('panels and layouts that do not match', () => {
    it('leaves out a panel there is none of, and adds one that cannot be closed behind the first group’s tab', () => {
      const { layout } = mount(dockRow(['orders', 'gone', 'chart']));
      expect(ui.getAllByRole('tab').map(node => ui.getSemantics(node).label)).toEqual(['Orders', 'Notes', 'Chart']);
      expect(ui.getSemantics(tab('Orders')).states).toContain('selected');
      ui.fireEvent.click(tab('Notes'));
      expect([...openDockPanels(layout.value)]).toEqual(['orders', 'notes', 'chart']);
    });

    it('follows panels that come, go and are renamed', () => {
      const { list } = mount();
      list.next([panel('orders', { title: 'Sales' }), panel('chart'), panel('map')]);
      ui.frame();
      expect(ui.getAllByRole('tab').map(node => ui.getSemantics(node).label)).toEqual(['Sales', 'Map', 'Chart']);
      expect(built.orders).toBe(1);
    });

    it('draws nothing for no layout of panels that can all be closed', () => {
      mount(null, [panel('log', { closable: true })]);
      expect(ui.queryByRole('tab')).toBeNull();
    });
  });
});
