import { Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Column, Text, type UiChild } from 'gesso-core';
import { createComponent, ThemeTokenCell } from 'gesso-framework';
import { renderTest } from 'gesso-testing';

import { Button } from './Button';
import { Checkbox } from './Checkbox';
import { Chip } from './Chip';
import { Link } from './Link';
import { NativeInput } from './NativeInput';
import { NumberInput } from './NumberInput';
import { Pagination } from './Pagination';
import { RadioGroup } from './Radio';
import { SegmentedControl } from './SegmentedControl';
import { Select } from './Select';
import { Switch } from './Switch';
import { TextInput } from './TextInput';

/**
 * Budgets for what one control follows.
 *
 * A control is wired with streams, and each of them is paid for when it
 * mounts, while it lives and when it goes: a page of sixty cards holds
 * thousands. Nothing on the screen shows one too many, so they are
 * counted here: how many subscriptions mounting one more of a control
 * opens, and how many of those are to the cell that holds its theme
 * tokens, which is one however many tokens it binds. Counts and not
 * timings, in the shape `LayoutEngine.budget.spec.ts` set.
 *
 * A limit is what the control takes today. Raise one when a control
 * gained something worth what it costs, and not for a stream of its own
 * for each token or `combineLatest` where `combined` would do. A `map` in
 * place of `mapped` is not seen here: it opens as many, and holds more.
 */
const CONTROLS: readonly { name: string; make: () => UiChild; subscriptions: number }[] = [
  { name: 'Button', make: () => createComponent(Button, { label: 'Save' }), subscriptions: 22 },
  { name: 'TextInput', make: () => createComponent(TextInput, { label: 'Name' }), subscriptions: 51 },
  { name: 'NumberInput', make: () => createComponent(NumberInput, { label: 'Count' }), subscriptions: 46 },
  {
    name: 'Select',
    make: () => createComponent(Select, { label: 'Pick', options: [{ value: 'a', label: 'A' }] }),
    subscriptions: 68
  },
  { name: 'Checkbox', make: () => createComponent(Checkbox, { label: 'Done' }), subscriptions: 34 },
  { name: 'Switch', make: () => createComponent(Switch, { label: 'On' }), subscriptions: 20 },
  {
    name: 'SegmentedControl',
    make: () =>
      createComponent(SegmentedControl, {
        label: 'Size',
        options: ['a', 'b', 'c'].map(value => ({ value, label: value }))
      }),
    subscriptions: 75
  },
  { name: 'Pagination', make: () => createComponent(Pagination, { page: 2, pageCount: 9 }), subscriptions: 441 },
  {
    name: 'RadioGroup',
    make: () =>
      createComponent(RadioGroup, {
        label: 'Size',
        options: ['a', 'b', 'c'].map(value => ({ value, label: value }))
      }),
    subscriptions: 86
  },
  { name: 'NativeInput', make: () => createComponent(NativeInput, { label: 'Name' }), subscriptions: 81 },
  { name: 'Chip', make: () => createComponent(Chip, { label: 'Metal', defaultSelected: true }), subscriptions: 52 },
  { name: 'Link', make: () => createComponent(Link, { label: 'Docs', href: '#' }), subscriptions: 16 }
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('control budgets', () => {
  for (const { name, make, subscriptions } of CONTROLS) {
    it(`${name} opens no more subscriptions than it did, and one to its theme tokens`, () => {
      const few = mount(make, 2);
      const more = mount(make, 12);

      expect((more.opened - few.opened) / 10).toBeLessThanOrEqual(subscriptions);
      for (const subscribers of more.perCell) {
        expect(subscribers).toBe(1);
      }
    });
  }
});

/** Mounts `count` of a control, and counts what that opened. */
function mount(make: () => UiChild, count: number): { opened: number; perCell: number[] } {
  const cells = new Set<ThemeTokenCell<object>>();
  const follow = ThemeTokenCell.prototype.subscribe;
  vi.spyOn(ThemeTokenCell.prototype, 'subscribe').mockImplementation(function (
    this: ThemeTokenCell<object>,
    ...args: Parameters<typeof follow>
  ) {
    cells.add(this);
    return follow.apply(this, args);
  });
  const opened = vi.spyOn(Observable.prototype, 'subscribe');
  const page = renderTest(Column({}, Text({ text: 'Controls' }), ...Array.from({ length: count }, () => make())));
  const calls = opened.mock.calls.length;
  const perCell = [...cells].map(cell => cell.observers.length);
  vi.restoreAllMocks();
  page.unmount();
  return { opened: calls, perCell };
}
