import { afterEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { createComponent, FocusService, OverlayService } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';
import {
  Box,
  defineModifier,
  lightTheme,
  UiEventType,
  withThemeExtension,
  type UiKeyboardEvent,
  type UiNode
} from 'gesso-core';
import { Menu, type MenuItem } from './Menu';
import { controlTokens } from './tokens';

const LABELS: readonly MenuItem[] = [
  { value: 'bug', label: 'Bug', checked: true },
  { value: 'feature', label: 'Feature request', checked: false },
  { value: 'perf', label: 'Performance', checked: false, keywords: ['slow', 'speed'] },
  { value: 'a11y', label: 'Accessibility', checked: false, disabled: true },
  { value: 'docs', label: 'Documentation', checked: false, separator: true },
  {
    value: 'more',
    label: 'More labels',
    items: [
      { value: 'design', label: 'Design' },
      { value: 'infra', label: 'Infrastructure' }
    ]
  }
];

let ui: Rendered;
afterEach(() => ui?.unmount());

function mount(props: Record<string, unknown> = {}) {
  const open = new BehaviorSubject(false);
  const chosen: string[] = [];
  ui = renderTest(
    createComponent(Menu, {
      open,
      at: { x: 20, y: 20 },
      label: 'Labels',
      items: LABELS,
      searchable: true,
      searchPlaceholder: 'Filter labels',
      onSelect: (value: string) => chosen.push(value),
      onOpenChange: (next: boolean) => open.next(next),
      ...props
    }),
    { width: 500, height: 500 }
  );
  open.next(true);
  ui.frame();
  return { open, chosen };
}

const isOpen = (): boolean => ui.runtime.services.get(OverlayService).entries.value.length > 0;
const focused = (): UiNode | null => ui.runtime.services.get(FocusService).focused.value;
const field = (): UiNode => ui.getByRole('searchbox', { name: 'Filter labels' });
/** The rows listed, by name, items with a check and plain ones alike. */
function rows(): string[] {
  const named = (role: 'menuitem' | 'menuitemcheckbox'): UiNode[] => {
    try {
      return ui.getAllByRole(role);
    } catch {
      return [];
    }
  };
  return [...named('menuitemcheckbox'), ...named('menuitem')]
    .sort((a, b) => ui.getLayout(a).y - ui.getLayout(b).y)
    .map(node => ui.getSemantics(node).label ?? '');
}
const highlighted = (): string | undefined => {
  const node = field().properties.get('activeDescendant') as UiNode | null | undefined;
  return node == null ? undefined : ui.getSemantics(node).label;
};

async function type(text: string): Promise<void> {
  ui.fireEvent.type(text);
  await ui.settle();
}

async function key(name: string): Promise<void> {
  ui.fireEvent.press(name);
  await ui.settle();
}

describe('a searchable Menu', () => {
  it('opens with its field focused, every item listed and the first highlighted', async () => {
    mount();
    await ui.settle();
    expect(focused()).toBe(field());
    expect(ui.getByRole('menu', { name: 'Labels' })).toBeDefined();
    expect(rows()).toEqual(['Bug', 'Feature request', 'Performance', 'Accessibility', 'Documentation', 'More labels']);
    expect(highlighted()).toBe('Bug');
    expect(ui.getAllByRole('separator')).toHaveLength(1);
  });

  it('narrows to what matches as it is typed, best first, and draws no rules', async () => {
    mount();
    await ui.settle();
    await type('ac');
    expect(rows()).toEqual(['Accessibility', 'Performance']);
    // Accessibility is disabled: the highlight starts on the first match that can be chosen.
    expect(highlighted()).toBe('Performance');
    expect(() => ui.getAllByRole('separator')).toThrow();
  });

  it('finds an item by a keyword, and by a subsequence', async () => {
    mount();
    await ui.settle();
    await type('slow');
    expect(rows()).toEqual(['Performance']);
    await key('Backspace');
    await key('Backspace');
    await key('Backspace');
    await key('Backspace');
    await type('ftr');
    expect(rows()).toEqual(['Feature request']);
  });

  it('chooses the highlighted match with Enter and closes', async () => {
    const { chosen } = mount();
    await ui.settle();
    await type('feat');
    await key('Enter');
    expect(chosen).toEqual(['feature']);
    expect(isOpen()).toBe(false);
  });

  it('takes Space as a space, not a choice', async () => {
    const { chosen } = mount();
    await ui.settle();
    await type('feature re');
    expect(chosen).toEqual([]);
    expect(rows()).toEqual(['Feature request']);
  });

  it('walks the matches with the arrows, passing a disabled one by', async () => {
    mount();
    await ui.settle();
    await key('ArrowDown');
    await key('ArrowDown');
    await key('ArrowDown');
    expect(highlighted()).toBe('Documentation');
    await key('ArrowUp');
    expect(highlighted()).toBe('Performance');
  });

  it('goes to the ends with Home and End only while the field is empty', async () => {
    mount();
    await ui.settle();
    await key('End');
    expect(highlighted()).toBe('More labels');
    await key('Home');
    expect(highlighted()).toBe('Bug');
    await type('e');
    const first = highlighted();
    await key('End');
    expect(highlighted()).toBe(first);
  });

  it('says when nothing matches, and Enter then chooses nothing', async () => {
    const { chosen } = mount({ emptyText: 'No such label' });
    await ui.settle();
    await type('zzz');
    expect(rows()).toEqual([]);
    expect(ui.getByText('No such label')).toBeDefined();
    await key('Enter');
    expect(chosen).toEqual([]);
    expect(isOpen()).toBe(true);
  });

  it('keeps its settings as checkboxes while it narrows', async () => {
    mount();
    await ui.settle();
    await type('bug');
    const bug = ui.getByRole('menuitemcheckbox', { name: 'Bug' });
    expect(ui.getSemantics(bug).states).toContain('checked');
  });

  it('opens a submenu with Right while the field is empty', async () => {
    const { chosen } = mount();
    await ui.settle();
    await key('End');
    await key('ArrowRight');
    expect(ui.getByRole('menu', { name: 'More labels' })).toBeDefined();
    await key('Enter');
    expect(chosen).toEqual(['design']);
  });

  it('starts with every item listed again at the next opening', async () => {
    const { open } = mount();
    await ui.settle();
    await type('perf');
    expect(ui.getSemantics(field()).valueText).toBe('perf');
    await key('Escape');
    expect(isOpen()).toBe(false);
    open.next(true);
    await ui.settle();
    expect(rows()).toHaveLength(6);
    expect(ui.getSemantics(field()).valueText ?? '').toBe('');
  });
});

describe('a Menu with an item at its foot', () => {
  const states = [
    ...Array.from({ length: 60 }, (_, at) => ({ value: `s${at}`, label: `State ${at}` })),
    { value: 'save', label: 'Save this one…', foot: true }
  ];
  const bottomOf = (node: UiNode): number => ui.getLayout(node).y + ui.getLayout(node).height;

  it('is no taller than it is let be, with the foot in sight under what scrolls', async () => {
    mount({ items: states, maxHeight: 300 });
    await ui.settle();
    const menu = ui.getByRole('menu', { name: 'Labels' });
    expect(ui.getLayout(menu).height).toBeLessThanOrEqual(300);
    const save = ui.getByRole('menuitem', { name: 'Save this one…' });
    expect(bottomOf(save)).toBeLessThanOrEqual(bottomOf(menu));
    expect(ui.getLayout(save).height).toBeGreaterThan(0);
  });

  it('keeps the foot through a search, and Enter with nothing found does not choose it', async () => {
    const { chosen } = mount({ items: states });
    await ui.settle();
    await type('State 41');
    expect(rows()).toEqual(['State 41', 'Save this one…']);
    expect(highlighted()).toBe('State 41');
    await type('zz');
    expect(rows()).toEqual(['Save this one…']);
    await key('Enter');
    expect(chosen).toEqual([]);
    await key('ArrowDown');
    await key('Enter');
    expect(chosen).toEqual(['save']);
  });
});

describe('a Menu that is not searchable', () => {
  it('has no field, and Space still chooses', async () => {
    const { chosen } = mount({ searchable: false });
    await ui.settle();
    expect(() => ui.getByRole('searchbox')).toThrow();
    await key(' ');
    expect(chosen).toEqual(['bug']);
  });
});

describe('a Menu with tags', () => {
  it('puts each tag at the row’s end, after any shortcut, so the tags stand in one column', () => {
    mount({
      searchable: false,
      items: [
        { value: 'export', label: 'Export', badge: 'Pro' },
        { value: 'package', label: 'Calc package with a cover', badge: 'Pro', shortcut: '⌘P' },
        { value: 'print', label: 'Print' }
      ]
    });
    const [short, long] = ui.getAllByText('Pro').map(tag => ui.getLayout(tag));
    expect(short!.x + short!.width).toBeCloseTo(long!.x + long!.width, 3);
    const shortcut = ui.getLayout(ui.getByText('⌘P'));
    expect(long!.x).toBeGreaterThan(shortcut.x + shortcut.width);
    expect(ui.getByRole('menuitem', { name: 'Export' })).toBeDefined();
  });
});

describe('what a menu is drawn on', () => {
  it('takes its ground and its shadow from the theme, and is surface with none otherwise', () => {
    mount({ searchable: false });
    const plain = ui.getByRole('menu', { name: 'Labels' });
    expect(plain.getProperty('backgroundColor')).toBe('surface');
    expect(plain.getProperty('boxShadows')).toEqual([]);
    ui.unmount();
    const theme = withThemeExtension(lightTheme, controlTokens, {
      ...controlTokens.defaults,
      menu: { background: 'background', shadow: 'medium' }
    });
    const open = new BehaviorSubject(false);
    ui = renderTest(
      Box({ theme }, createComponent(Menu, { open, at: { x: 20, y: 20 }, label: 'Labels', items: LABELS })),
      { width: 500, height: 500 }
    );
    open.next(true);
    ui.frame();
    const themed = ui.getByRole('menu', { name: 'Labels' });
    expect(themed.getProperty('backgroundColor')).toBe('background');
    expect(themed.getProperty('boxShadows')).toBe('medium');
  });

  it('writes a shortcut in the muted ink, and in the disabled one only on a row that is off', () => {
    mount({
      searchable: false,
      items: [
        { value: 'copy', label: 'Copy', shortcut: '⌘C' },
        { value: 'paste', label: 'Paste', shortcut: '⌘V', disabled: true }
      ]
    });
    expect(ui.getByText('⌘C').getProperty('color')).toBe('textMuted');
    expect(ui.getByText('⌘V').getProperty('color')).toBe('controlForegroundDisabled');
  });
});

describe('a submenu the pointer goes to', () => {
  const deep: readonly MenuItem[] = [
    { value: 'first', label: 'First' },
    {
      value: 'move',
      label: 'Move to',
      items: ['One', 'Two', 'Three', 'Four'].map(each => ({ value: each, label: each }))
    },
    { value: 'cover', label: 'Cover', items: [{ value: 'home', label: 'Home' }] },
    { value: 'copy', label: 'Copy' },
    { value: 'last', label: 'Last' }
  ];
  const middle = (name: string) => {
    const { x, y, width, height } = ui.getLayout(ui.getByRole('menuitem', { name }));
    return { x: x + width / 2, y: y + height / 2 };
  };
  const move = (to: { x: number; y: number }, steps = 1, from = to) => {
    for (let step = 1; step <= steps; step += 1) {
      void ui.runtime.input.pointer.pointerMove(
        from.x + ((to.x - from.x) * step) / steps,
        from.y + ((to.y - from.y) * step) / steps
      );
      ui.frame();
    }
  };
  const listed = () =>
    deep.flatMap(each => (each.items ?? []).map(item => item.label)).filter(name => ui.queryByText(name) !== null);

  it('stays while the pointer goes the straight way to one of its later items, over the rows below', async () => {
    mount({ searchable: false, items: deep, compact: true });
    await ui.settle();
    const start = middle('Move to');
    move(start);
    await ui.settle();
    const goal = middle('Four');
    const copy = middle('Copy');
    // Over Cover and Copy, whose own submenu or none would have taken its place.
    move({ x: goal.x, y: goal.y }, 24, start);
    expect(goal.y).toBeGreaterThan(copy.y - 1);
    expect(listed()).toContain('Four');
    expect(listed()).not.toContain('Home');
  });

  it('goes when the pointer turns away from it, straight down', async () => {
    mount({ searchable: false, items: deep, compact: true });
    await ui.settle();
    const start = middle('Move to');
    move(start);
    await ui.settle();
    const copy = middle('Copy');
    move(copy, 12, start);
    await ui.settle();
    expect(listed()).not.toContain('Four');
  });

  it('goes when the pointer rests on an item on the way', async () => {
    vi.useFakeTimers();
    try {
      mount({ searchable: false, items: deep, compact: true });
      const start = middle('Move to');
      move(start);
      const cover = middle('Cover');
      move({ x: start.x + 40, y: cover.y }, 5, start);
      expect(listed()).toContain('Four');
      vi.advanceTimersByTime(300);
      ui.frame();
      expect(listed()).toContain('Home');
      expect(listed()).not.toContain('Four');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a menu without a search field', () => {
  const items: readonly MenuItem[] = [
    { value: 'copy', label: 'Copy' },
    { value: 'cut', label: 'Cut', disabled: true },
    { value: 'paste', label: 'Paste' },
    { value: 'clear', label: 'Clear' }
  ];

  it('goes to the next item a typed letter starts, round to the first, past one that is off', async () => {
    const { chosen } = mount({ searchable: false, items });
    await ui.settle();
    await key('c');
    await key('Enter');
    expect(chosen).toEqual(['clear']);
    ui.unmount();
    const again = mount({ searchable: false, items });
    await ui.settle();
    await key('P');
    await key('c');
    await key('c');
    await key('Enter');
    expect(again.chosen).toEqual(['copy']);
  });

  it('keeps the plain keys it has no use for from the page behind it, and leaves those held with a modifier', async () => {
    const heard: string[] = [];
    const open = new BehaviorSubject(false);
    // Heard at the root, where an application's shortcuts are.
    const atRoot = defineModifier<null>({
      name: 'heardAtRoot',
      attach: host => {
        host.onRoot(
          UiEventType.KeyDown,
          event => {
            if (!event.defaultPrevented) heard.push((event as UiKeyboardEvent).key);
          },
          { capture: false }
        );
      }
    });
    const menu = createComponent(Menu, { open, at: { x: 20, y: 20 }, label: 'Edit', items });
    ui = renderTest(Box({ modifiers: [atRoot(null)] }, menu), { width: 500, height: 500 });
    open.next(true);
    ui.frame();
    await ui.settle();
    for (const each of ['Backspace', 'Delete', '5', 'm', '?']) await key(each);
    expect(heard).toEqual([]);
    ui.fireEvent.press('d', { meta: true });
    expect(heard).toEqual(['d']);
  });

  it('draws a disc before the label of an item known by its color, and keeps its room in the others', async () => {
    mount({
      searchable: false,
      items: [
        { value: 'ready', label: 'Ready', dot: '#16a34a' },
        { value: 'none', label: 'No status' }
      ]
    });
    await ui.settle();
    const [ready, none] = [ui.getByText('Ready'), ui.getByText('No status')];
    expect(ui.getLayout(ready).x).toBe(ui.getLayout(none).x);
    expect(ui.getLayout(ready).x - ui.getLayout(ready.previousSibling!).x).toBe(16);
    expect(none.previousSibling!.getProperty('backgroundColor')).toBe('transparent');
    expect(ready.previousSibling!.getProperty('backgroundColor')).toBe('#16a34a');
  });

  it('is closed by a right press beside it, which asks for the menu of what is there', async () => {
    const open = new BehaviorSubject(false);
    const asked: { x: number; y: number }[] = [];
    const menu = createComponent(Menu, {
      open,
      at: { x: 20, y: 20 },
      label: 'Edit',
      items,
      onOpenChange: next => open.next(next)
    });
    ui = renderTest(
      Box({ width: 500, height: 500, onContextMenu: event => void asked.push({ x: event.x, y: event.y }) }, menu),
      { width: 500, height: 500 }
    );
    open.next(true);
    ui.frame();
    await ui.settle();
    ui.runtime.input.pointer.pointerDown(400, 400, 2);
    ui.runtime.input.pointer.pointerUp(400, 400, 0);
    expect([open.value, asked]).toEqual([false, [{ x: 400, y: 400 }]]);
  });

  it('says it is leaving once it is asked to close, and open again when it turns round', async () => {
    const { open } = mount({ searchable: false, items });
    await ui.settle();
    const leaving = (): boolean =>
      ui.runtime.services.get(OverlayService).entries.value.every(entry => entry.leaving === true);
    expect(leaving()).toBe(false);
    open.next(false);
    expect(leaving()).toBe(true);
  });

  it('draws its rows as the theme says, and as before without', async () => {
    const theme = withThemeExtension(lightTheme, controlTokens, {
      ...controlTokens.defaults,
      menu: {
        ...controlTokens.defaults.menu,
        row: {
          height: 30,
          textStyle: 'label',
          fontWeight: 600,
          labelStart: 30,
          highlighted: 'selectionBackground',
          highlightedForeground: 'selectionForeground'
        }
      }
    });
    const open = new BehaviorSubject(false);
    const menu = createComponent(Menu, { open, at: { x: 20, y: 20 }, label: 'Edit', items, compact: true });
    ui = renderTest(Box({ theme }, menu), { width: 500, height: 500 });
    open.next(true);
    ui.frame();
    await ui.settle();
    const copy = ui.getByRole('menuitem', { name: 'Copy' });
    expect(ui.getLayout(copy).height).toBe(30);
    expect(ui.getLayout(ui.getByText('Copy')).x - ui.getLayout(copy).x).toBe(30);
    expect(copy.getProperty('backgroundColor')).toBe('selectionBackground');
    expect(ui.getByText('Copy').getProperty('color')).toBe('selectionForeground');
    expect(ui.getByText('Paste').getProperty('color')).toBe('controlForeground');
    expect(ui.getByText('Paste').getProperty('fontWeight')).toBe(600);
    ui.unmount();
    mount({ searchable: false, items, compact: true });
    await ui.settle();
    const plain = ui.getByRole('menuitem', { name: 'Copy' });
    expect(plain.getProperty('backgroundColor')).toBe('controlBackgroundHovered');
    expect(ui.getLayout(ui.getByText('Copy')).x - ui.getLayout(plain).x).toBe(8);
  });
});
