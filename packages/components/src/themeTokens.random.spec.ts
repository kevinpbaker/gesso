import { BehaviorSubject, combineLatest, distinctUntilChanged, map, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  Box,
  Column,
  Text,
  darkTheme,
  fr,
  interactive,
  lightTheme,
  withThemeExtension,
  type UiChild,
  type UiNode,
  type UiTheme
} from 'gesso-core';
import { UiGraph } from 'gesso-core/internal';
import { renderTest, type Rendered } from 'gesso-testing';
import { createComponent, ThemeTokenCell, themeTokenCell, type Inputs } from 'gesso-framework';

import { Button } from './Button';
import { Checkbox } from './Checkbox';
import { Chip } from './Chip';
import { CommandPalette } from './CommandPalette';
import { DataGrid } from './DataGrid';
import { DataTable } from './DataTable';
import { Dialog } from './Dialog';
import { UnitField } from './Inspector';
import { LazyList } from './LazyList';
import { Link } from './Link';
import { NativeInput } from './NativeInput';
import { NumberInput } from './NumberInput';
import { Pagination } from './Pagination';
import { Popover } from './Popover';
import { RadioGroup } from './Radio';
import { SegmentedControl } from './SegmentedControl';
import { TextArea, TextInput } from './TextInput';
import { controlTokens, type ControlTokens } from './tokens';
import { Tour } from './Tour';
import { Tree } from './Tree';

/**
 * Every component that reads its measures and colours from the theme,
 * against itself wired as it once was: each token followed through two
 * RxJS operators on the cell and a subscriber of its own, and what a
 * control derives through RxJS's `map` and `combineLatest`.
 *
 * Both are driven through the same random life: the theme above them
 * and one nested in it change, inputs change, the pointer comes, presses
 * and goes, focus moves, keys are pressed, controls mount and go, some of
 * them in the frame a theme changes in, and a value moves, owned by the
 * parent, given with nobody to own it or only a start, sometimes in that
 * frame too. Every value written to a node is compared,
 * in the order it was written, and so is every property at each step.
 */

/** Whether the controls are wired with RxJS's operators, as they once were, in place of `mapped` and `combined`. */
const wiring = vi.hoisted(() => ({ old: false }));

vi.mock('./derived', async original => {
  const { mapped, combined } = await original<typeof import('./derived')>();
  return {
    mapped: (source: Observable<unknown>, project: (value: unknown) => unknown) =>
      wiring.old ? source.pipe(map(value => project(value))) : mapped(source, project),
    combined: (sources: readonly Observable<unknown>[], project: (values: readonly unknown[]) => unknown) =>
      wiring.old ? combineLatest(sources).pipe(map(values => project(values))) : combined(sources, project)
  };
});

/** What the two sides are told, as streams where they change. */
interface Cells {
  readonly disabled: BehaviorSubject<boolean>;
  readonly text: BehaviorSubject<string>;
  readonly flag: BehaviorSubject<boolean>;
  readonly count: BehaviorSubject<number>;
  /** A choice of `a`, `b` and `c`. */
  readonly choice: BehaviorSubject<string>;
}

/**
 * A value in one of its three forms, chosen at random: owned by the
 * parent, which takes every change back into its cell; given with
 * nobody to own it, so where the control starts; or only a start.
 */
function owned<T>(name: string, cell: BehaviorSubject<T>, pick: (limit: number) => number): Record<string, unknown> {
  const start = `default${name.charAt(0).toUpperCase()}${name.slice(1)}`;
  const form = pick(3);
  return form === 0
    ? { [name]: cell, onChange: (next: T) => cell.next(next) }
    : form === 1
      ? { [name]: cell }
      : { [start]: cell };
}

const CHOICES = ['a', 'b', 'c'] as const;

/** Three options, the middle one sometimes not to be picked. */
function choices(pick: (limit: number) => number): { value: string; label: string; disabled?: boolean }[] {
  const off = pick(2) === 0;
  return CHOICES.map(value => ({
    value,
    label: value.toUpperCase(),
    ...(off && value === 'b' ? { disabled: true } : {})
  }));
}

const VARIANTS = ['filled', 'tonal', 'outlined', 'plain'] as const;
const TONES = ['neutral', 'accent', 'danger'] as const;
const SIZES = ['small', 'medium', 'large'] as const;

/** A component of an application: a token that moves in a transition, one combined with an input and with a state, one under a hover. */
function Own(inputs: Inputs<{ on?: boolean }>): UiChild {
  const tokens = themeTokenCell(controlTokens);
  const dim = tokens.select(t => t.button.hoveredOpacity);
  return Box(
    {
      modifiers: [tokens.modifier, interactive({ hover: true, press: false, hovered: { opacity: dim } })],
      transition: { paddingX: 60, opacity: 40, backgroundColor: 50 },
      paddingX: tokens.select(t => t.button.sizes.medium.paddingX),
      opacity: tokens.select(t => t.button.pressedOpacity),
      backgroundColor: tokens.select(t => t.button.paint.filled.accent.background),
      minHeight: combineLatest([inputs.on, tokens.select(t => t.field.minHeight)]).pipe(
        map(([on, least]) => (on === true ? least * 2 : least))
      )
    },
    Text({ text: 'own', color: tokens.select(t => t.button.paint.filled.accent.foreground) })
  );
}

const SCREENS: Readonly<Record<string, (cells: Cells, pick: (limit: number) => number) => UiChild>> = {
  Button: (cells, pick) =>
    createComponent(Button, {
      label: cells.text,
      disabled: cells.disabled,
      busy: cells.flag,
      variant: VARIANTS[pick(4)],
      tone: TONES[pick(3)],
      size: SIZES[pick(3)]
    }),
  Own: cells => createComponent(Own, { on: cells.flag }),
  TextInput: cells => createComponent(TextInput, { label: 'Name', disabled: cells.disabled, multiline: cells.flag }),
  TextArea: cells => createComponent(TextArea, { label: cells.text, error: 'No' }),
  NumberInput: cells => createComponent(NumberInput, { label: cells.text, disabled: cells.disabled }),
  NativeInput: (cells, pick) =>
    createComponent(NativeInput, {
      label: cells.text,
      disabled: cells.disabled,
      readOnly: cells.flag,
      required: pick(2) === 0,
      error: cells.text.pipe(map(text => (text === 'Two' ? 'Wrong' : ''))),
      placeholder: 'Type',
      type: pick(2) === 0 ? 'password' : 'text',
      maxLength: cells.count,
      ...owned('value', cells.text, pick)
    }),
  UnitField: cells => createComponent(UnitField, { label: 'W', unit: 'mm', value: cells.count }),
  Checkbox: cells => createComponent(Checkbox, { label: cells.text, disabled: cells.disabled }),
  SegmentedControl: (cells, pick) =>
    createComponent(SegmentedControl, {
      label: 'View',
      size: SIZES[pick(3)],
      disabled: cells.disabled,
      options: choices(pick),
      ...owned('value', cells.choice, pick)
    }),
  RadioGroup: (cells, pick) =>
    createComponent(RadioGroup, {
      label: cells.text,
      disabled: cells.disabled,
      invalid: cells.flag,
      error: cells.text.pipe(map(text => (text === '' ? 'Pick one' : ''))),
      required: pick(2) === 0,
      direction: pick(2) === 0 ? 'row' : 'column',
      options: choices(pick),
      ...owned('value', cells.choice, pick)
    }),
  Pagination: (cells, pick) =>
    createComponent(Pagination, {
      pageCount: cells.count.pipe(map(count => 3 + count)),
      siblings: pick(3),
      boundaries: pick(2) === 0,
      size: SIZES[pick(3)],
      disabled: cells.disabled,
      ...owned('page', cells.count, pick)
    }),
  Chip: (cells, pick) => {
    const form = pick(3);
    return createComponent(Chip, {
      label: cells.text,
      disabled: cells.disabled,
      ...(pick(2) === 0 ? { count: cells.count } : {}),
      variant: (['filled', 'outlined'] as const)[pick(2)],
      ...(form === 0
        ? { selected: cells.flag, onPress: (next: boolean) => cells.flag.next(next) }
        : form === 1
          ? { defaultSelected: cells.flag }
          : {})
    });
  },
  Link: (cells, pick) =>
    createComponent(Link, {
      label: cells.text,
      href: '#',
      disabled: cells.disabled,
      underline: (['always', 'hover', 'none'] as const)[pick(3)]
    }),
  Popover: cells =>
    createComponent(Popover, {
      anchor: new BehaviorSubject<UiNode | null>(null),
      open: cells.flag,
      label: 'More',
      onOpenChange: () => {},
      content: createComponent(Button, { label: 'In it' })
    }),
  Dialog: cells =>
    createComponent(Dialog, {
      open: cells.flag,
      title: 'Rename',
      onClose: () => {},
      content: createComponent(TextInput, { label: cells.text })
    }),
  CommandPalette: cells =>
    createComponent(CommandPalette, {
      open: cells.flag,
      onOpenChange: () => {},
      items: [{ value: 'one', label: 'One' }]
    }),
  DataTable: () =>
    createComponent(DataTable, {
      label: 'Rows',
      columns: [{ key: 'name', header: 'Name', width: fr(1), cell: (row: unknown) => Text({ text: String(row) }) }],
      rows: ['a', 'b'],
      height: 90
    }),
  DataGrid: cells =>
    createComponent(DataGrid, {
      label: 'Cells',
      columns: [{ key: 'a', header: 'A', width: 80 }],
      rowCount: 3,
      getValue: (row: number) => `r${row}`,
      disabled: cells.disabled,
      width: 160,
      height: 90
    }),
  Tree: () => createComponent(Tree, { nodes: [{ key: 'a', label: 'A' }], height: 60 }),
  LazyList: () =>
    createComponent(LazyList, { count: 4, item: (index: number) => Text({ text: `row ${index}` }), height: 60 }),
  Tour: cells =>
    createComponent(Tour, {
      steps: [{ title: 'That is all' }],
      step: cells.flag.pipe(map(on => (on ? 0 : null))),
      onStepChange: () => {}
    })
};

const oldSelect = function <R>(this: ThemeTokenCell<ControlTokens>, pick: (tokens: ControlTokens) => R): Observable<R> {
  return this.pipe(map(pick), distinctUntilChanged());
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a component drawn from theme tokens', () => {
  for (const name of Object.keys(SCREENS)) {
    it(`${name} is written the same values in the same order as when wired with RxJS operators`, () => {
      let wroteForATheme = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const before = live(name, seed, true);
        const after = live(name, seed, false);
        expect(after.log, `seed ${seed}`).toEqual(before.log);
        wroteForATheme += after.wroteForATheme;
      }
      // The comparison means nothing for a component the themes never reached.
      expect(wroteForATheme).toBeGreaterThan(0);
    });
  }
});

function live(name: string, seed: number, old: boolean): { log: string[]; wroteForATheme: number } {
  wiring.old = old;
  // Every stamp and timeout the same on both sides.
  vi.useFakeTimers({ now: 0 });
  const random = randomFrom(seed);
  const pick = (limit: number): number => Math.floor(random() * limit);
  const cellsFollowed = new Set<ThemeTokenCell<ControlTokens>>();
  const select = ThemeTokenCell.prototype.select;
  vi.spyOn(ThemeTokenCell.prototype, 'select').mockImplementation(function (
    this: ThemeTokenCell<ControlTokens>,
    read: (tokens: ControlTokens) => unknown
  ) {
    cellsFollowed.add(this);
    return (old ? oldSelect : select).call(this, read as never);
  } as never);

  const log: string[] = [];
  const apply = UiGraph.prototype.applyResolvedProperty;
  let writes = 0;
  vi.spyOn(UiGraph.prototype, 'applyResolvedProperty').mockImplementation(function (this: UiGraph, ...args) {
    writes++;
    log.push(`${idOf(args[0])}.${args[1]} = ${args[2] ? print(args[3]) : 'nothing'}`);
    return apply.apply(this, args);
  });

  const outer = new BehaviorSubject<UiTheme>(lightTheme);
  const inner = new BehaviorSubject<UiTheme | undefined>(undefined);
  const cells: Cells = {
    disabled: new BehaviorSubject(false),
    text: new BehaviorSubject('One'),
    flag: new BehaviorSubject(true),
    count: new BehaviorSubject(2),
    choice: new BehaviorSubject('a')
  };
  const make = SCREENS[name]!;
  let made = 0;
  const one = (): UiChild => Box({ key: `c${made++}` }, make(cells, pick));
  const here = new BehaviorSubject<UiChild[]>([one()]);
  const nested = new BehaviorSubject<UiChild[]>([one()]);
  const ui = renderTest(
    Box(
      { theme: outer, width: 640, height: 480 },
      Column({}, here),
      Box({ theme: inner as Observable<UiTheme> }, Column({}, nested))
    ),
    { width: 640, height: 480 }
  );

  let wroteForATheme = 0;
  let theme: UiTheme = lightTheme;
  const another = (): UiTheme => (pick(4) === 0 ? theme : (theme = someTheme(pick)));
  for (let step = 0; step < 24; step++) {
    const kind = pick(12);
    log.push(`- step ${step}: ${kind}`);
    writes = 0;
    if (kind < 3) {
      outer.next(another());
      if (pick(3) === 0) {
        // A value set in the frame the theme changes in.
        cells.choice.next(CHOICES[pick(3)]!);
        cells.count.next(1 + pick(9));
      }
    } else if (kind === 3) {
      inner.next(pick(3) === 0 ? undefined : another());
    } else if (kind === 4) {
      // Mounted, and one let go, in the frame the theme changes in.
      outer.next(another());
      const into = pick(2) === 0 ? here : nested;
      into.next(pick(2) === 0 ? [...into.value, one()] : [one()]);
    } else if (kind === 5) {
      const from = pick(2) === 0 ? here : nested;
      from.next(from.value.slice(1));
    } else if (kind === 6) {
      cells.disabled.next(!cells.disabled.value);
    } else if (kind === 7) {
      cells.flag.next(!cells.flag.value);
      cells.text.next(['One', 'Two', ''][pick(3)]!);
      cells.count.next(1 + pick(9));
      cells.choice.next(CHOICES[pick(3)]!);
    } else {
      point(ui, pick);
    }
    const frames = 1 + pick(4);
    for (let frame = 0; frame < frames; frame++) {
      vi.advanceTimersByTime(16);
      ui.frame();
    }
    if (kind < 5) {
      wroteForATheme += writes;
    }
    log.push(...drawn(ui));
  }
  ui.unmount();
  for (const cell of cellsFollowed) {
    expect(cell.observed, 'a token is still followed after its component has gone').toBe(false);
  }
  vi.restoreAllMocks();
  vi.useRealTimers();
  return { log, wroteForATheme };
}

const KEYS = ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter', ' ', 'Tab'] as const;

/** The pointer over, down on, up from and off some node, the keyboard's focus on one, or a key. */
function point(ui: Rendered, pick: (limit: number) => number): void {
  const nodes = ui.allNodes();
  const node = nodes[pick(nodes.length)]!;
  const box = ui.getVisibleBox(node);
  const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
  const kind = pick(7);
  if (kind >= 5) {
    const key = KEYS[pick(KEYS.length)]!;
    const shift = pick(4) === 0;
    ui.fireEvent.keyDown(key, { shift });
    ui.fireEvent.keyUp(key, { shift });
    return;
  }
  if (kind === 0) {
    ui.fireEvent.pointerMove(...at);
  } else if (kind === 1) {
    ui.fireEvent.pointerMove(...at);
    ui.fireEvent.pointerDown(...at);
  } else if (kind === 2) {
    ui.fireEvent.pointerUp(...at);
  } else if (kind === 3) {
    ui.fireEvent.pointerMove(639, 479);
  } else {
    ui.fireEvent.focus(node);
  }
}

/** The stock tokens with a few of them moved, light or dark. */
function someTheme(pick: (limit: number) => number): UiTheme {
  const base = controlTokens.defaults;
  const size = SIZES[pick(3)]!;
  const variant = VARIANTS[pick(4)]!;
  const tone = TONES[pick(3)]!;
  const ink = ['primary', 'danger', 'controlAccent', 'secondary'];
  return withThemeExtension(pick(2) === 0 ? lightTheme : darkTheme, controlTokens, {
    radius: { ...base.radius, field: pick(4), checkbox: pick(4), scroller: pick(4), sheet: pick(20) },
    field: { minHeight: 30 + pick(5) },
    menu: base.menu,
    button: {
      ...base.button,
      hoveredOpacity: 0.5 + pick(4) / 10,
      pressedOpacity: 0.3 + pick(4) / 10,
      sizes: { ...base.button.sizes, [size]: { ...base.button.sizes[size], paddingX: pick(30), radius: pick(9) } },
      paint: {
        ...base.button.paint,
        [variant]: {
          ...base.button.paint[variant],
          [tone]: { background: ink[pick(4)]!, foreground: ink[pick(4)]!, border: pick(2) === 0 ? undefined : 'border' }
        }
      }
    }
  });
}

/** A node's id, with an overlay's number, which is counted over the whole file, left out. */
function idOf(node: UiNode): string {
  return node.id.replace(/-\d+/g, '');
}

/** Every property of every node, as text. */
function drawn(ui: Rendered): string[] {
  return ui
    .allNodes()
    .map(node => `${idOf(node)} ${[...node.properties].map(([name, value]) => `${name}:${print(value)}`).join(' ')}`);
}

function print(value: unknown): string {
  const seen = new Set<unknown>();
  return (
    JSON.stringify(value, (_key, each: unknown) => {
      if (typeof each === 'function') {
        return 'a function';
      }
      if (each instanceof Set) {
        return [...each];
      }
      if (typeof each === 'object' && each !== null) {
        if (seen.has(each) || (!Array.isArray(each) && Object.getPrototypeOf(each) !== Object.prototype)) {
          return 'an object';
        }
        seen.add(each);
      }
      return each;
    }) ?? String(value)
  );
}

function randomFrom(seed: number): () => number {
  let state = seed * 2654435761;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
