import { describe, expect, it } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';
import type { UiNode, UiRole } from 'gesso-core';

import { SegmentedControl, type SegmentedOption } from './SegmentedControl';
import { controlTokens } from './tokens';

const VIEWS: readonly SegmentedOption[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month', disabled: true }
];

/**
 * `renderTest` at this tier's size, plus the two moves every control
 * test makes: focus the control, and read back what a screen reader
 * would say about it. The same helper `Controls.spec.ts` carries, for
 * the same reason.
 */
function mount(root: Parameters<typeof renderTest>[0]) {
  const ui = renderTest(root, { width: 480, height: 200 });
  return {
    ...ui,
    focusRole: (role: UiRole): UiNode => {
      const node = ui.getByRole(role);
      ui.fireEvent.focus(node);
      return node;
    },
    chosen: (): string | undefined =>
      ui
        .getAllByRole('radio')
        .map(node => ui.getSemantics(node))
        .find(record => record.states?.includes('checked'))?.label
  };
}

/** The segment drawing a given word, by the name a reader reaches it by. */
function segmentNamed(ui: Pick<Rendered, 'getByRole'>, name: string): UiNode {
  return ui.getByRole('radio', { name });
}

describe('SegmentedControl', () => {
  it('is a radio group of radios, not a tab list', () => {
    const ui = mount(createComponent(SegmentedControl, { label: 'View', options: VIEWS, defaultValue: 'week' }));

    // The whole argument of the component, asserted: a control that
    // picks a value declares `radiogroup`, and promises no panel.
    expect(ui.getByRole('radiogroup')).toHaveSemantics({ role: 'radiogroup', name: 'View' });
    expect(ui.queryByRole('tablist')).toBeNull();
    expect(ui.queryByRole('tabpanel')).toBeNull();

    const records = ui.getAllByRole('radio').map(node => ui.getSemantics(node));
    expect(records.map(record => record.label)).toEqual(['Day', 'Week', 'Month']);
    expect(records.map(record => record.states)).toEqual([undefined, ['checked'], undefined]);
  });

  it('is a single tab stop: the track takes focus and the segments do not', () => {
    const ui = mount(createComponent(SegmentedControl, { label: 'View', options: VIEWS, defaultValue: 'day' }));

    expect(ui.getByRole('radiogroup').properties.get('focusable')).toBe(true);
    for (const node of ui.getAllByRole('radio')) {
      expect(node.properties.get('focusable')).not.toBe(true);
    }
  });

  it('walks with the arrows, selecting as it goes and stepping over a disabled segment', () => {
    const changes: string[] = [];
    const ui = mount(
      createComponent(SegmentedControl, {
        label: 'View',
        options: VIEWS,
        defaultValue: 'day',
        onChange: next => changes.push(next)
      })
    );

    ui.focusRole('radiogroup');
    ui.fireEvent.keyDown('ArrowRight');
    ui.frame();
    // Walking selects: the choice moved with the arrow rather than a
    // highlight waiting for Space.
    expect(ui.chosen()).toBe('Week');
    // Month is disabled, so the next step wraps past it to Day.
    ui.fireEvent.keyDown('ArrowRight');
    ui.fireEvent.keyDown('ArrowLeft');

    expect(changes).toEqual(['week', 'day', 'week']);
  });

  it('answers both axes, as a radio group does', () => {
    const changes: string[] = [];
    const ui = mount(
      createComponent(SegmentedControl, {
        label: 'View',
        options: VIEWS,
        defaultValue: 'day',
        onChange: next => changes.push(next)
      })
    );

    ui.focusRole('radiogroup');
    ui.fireEvent.keyDown('ArrowDown');
    ui.fireEvent.keyDown('ArrowUp');

    expect(changes).toEqual(['week', 'day']);
  });

  it('Home and End reach the ends that can be chosen', () => {
    const changes: string[] = [];
    const ui = mount(
      createComponent(SegmentedControl, {
        label: 'View',
        options: VIEWS,
        defaultValue: 'week',
        onChange: next => changes.push(next)
      })
    );

    ui.focusRole('radiogroup');
    ui.fireEvent.keyDown('End');
    ui.fireEvent.keyDown('Home');

    // Month is disabled, so End stops at Week rather than landing on it.
    expect(changes).toEqual(['week', 'day']);
  });

  it('chooses on a click, and refuses one on a disabled segment', () => {
    const changes: string[] = [];
    const ui = mount(
      createComponent(SegmentedControl, {
        label: 'View',
        options: VIEWS,
        defaultValue: 'day',
        onChange: next => changes.push(next)
      })
    );

    ui.fireEvent.click(segmentNamed(ui, 'Week'));
    ui.frame();
    expect(ui.chosen()).toBe('Week');

    ui.fireEvent.click(segmentNamed(ui, 'Month'));
    ui.frame();
    expect(ui.chosen()).toBe('Week');
    expect(changes).toEqual(['week']);
  });

  it('refuses every key and every click while the whole control is disabled', () => {
    const changes: string[] = [];
    const ui = mount(
      createComponent(SegmentedControl, {
        label: 'View',
        options: VIEWS,
        defaultValue: 'day',
        disabled: true,
        onChange: next => changes.push(next)
      })
    );

    ui.focusRole('radiogroup');
    ui.fireEvent.keyDown('ArrowRight');
    ui.fireEvent.keyDown('End');
    ui.fireEvent.click(segmentNamed(ui, 'Week'));

    expect(changes).toEqual([]);
  });

  it('lets the application own the value, and refuse a choice', () => {
    const changes: string[] = [];
    const ui = mount(
      createComponent(SegmentedControl, {
        label: 'View',
        options: VIEWS,
        value: 'day',
        onChange: next => changes.push(next)
      })
    );

    ui.focusRole('radiogroup');
    ui.fireEvent.keyDown('ArrowRight');
    ui.frame();

    expect(changes).toEqual(['week']);
    // The application never wrote it back, so the track did not move.
    expect(ui.chosen()).toBe('Day');
  });

  it('follows the application when it does write the value back', () => {
    const view$ = new BehaviorSubject('day');
    const ui = mount(createComponent(SegmentedControl, { label: 'View', options: VIEWS, value: view$ }));

    view$.next('week');
    ui.frame();

    expect(ui.chosen()).toBe('Week');
  });

  it('refuses to be both controlled and self-managing', () => {
    expect(() =>
      mount(createComponent(SegmentedControl, { options: VIEWS, value: 'day', defaultValue: 'week' }))
    ).toThrow(/SegmentedControl/);
    expect(() =>
      mount(createComponent(SegmentedControl, { options: VIEWS, value: 'day', defaultValue: 'week' }))
    ).toThrow(/both 'value' and 'defaultValue'/);
  });

  it('rebuilds its segments when the options cell emits', () => {
    const options$ = new BehaviorSubject<readonly SegmentedOption[]>([
      { value: 'day', label: 'Day' },
      { value: 'week', label: 'Week' }
    ]);
    const ui = mount(createComponent(SegmentedControl, { label: 'View', options: options$, defaultValue: 'day' }));

    expect(ui.getAllByRole('radio').map(node => ui.getSemantics(node).label)).toEqual(['Day', 'Week']);

    options$.next([
      { value: 'day', label: 'Day' },
      { value: 'week', label: 'Week' },
      { value: 'year', label: 'Year' }
    ]);
    ui.frame();

    expect(ui.getAllByRole('radio').map(node => ui.getSemantics(node).label)).toEqual(['Day', 'Week', 'Year']);

    // And the keyboard walks what is drawn now, not what was drawn then.
    const changes: string[] = [];
    const walking = mount(
      createComponent(SegmentedControl, {
        label: 'View',
        options: options$,
        defaultValue: 'year',
        onChange: next => changes.push(next)
      })
    );
    walking.focusRole('radiogroup');
    walking.fireEvent.keyDown('ArrowRight');
    expect(changes).toEqual(['day']);
  });

  it('draws an empty track for empty options, and answers no key', () => {
    const changes: string[] = [];
    const ui = mount(
      createComponent(SegmentedControl, { label: 'View', options: [], onChange: next => changes.push(next) })
    );

    // The trough is still a control with a name, so nothing jumps when
    // the options arrive.
    expect(ui.getByRole('radiogroup')).toHaveSemantics({ role: 'radiogroup', name: 'View' });
    expect(ui.queryByRole('radio')).toBeNull();

    ui.focusRole('radiogroup');
    ui.fireEvent.keyDown('ArrowRight');
    ui.fireEvent.keyDown('Home');
    ui.fireEvent.keyDown('End');

    expect(changes).toEqual([]);
  });

  it('draws nothing as chosen for a value that is in no option, and an arrow recovers', () => {
    const changes: string[] = [];
    const ui = mount(
      createComponent(SegmentedControl, {
        label: 'View',
        options: VIEWS,
        // A preference saved before the options changed.
        defaultValue: 'quarter',
        onChange: next => changes.push(next)
      })
    );

    expect(ui.chosen()).toBeUndefined();

    ui.focusRole('radiogroup');
    ui.fireEvent.keyDown('ArrowRight');
    ui.frame();
    expect(ui.chosen()).toBe('Day');

    ui.fireEvent.keyDown('ArrowLeft');
    expect(changes).toEqual(['day', 'week']);
  });

  it('marks the chosen segment with a ring the others do not have', () => {
    const ui = mount(createComponent(SegmentedControl, { label: 'View', options: VIEWS, defaultValue: 'week' }));

    // The cue that survives greyscale: colour alone does not say which
    // segment is chosen.
    expect(segmentNamed(ui, 'Week').properties.get('borderWidth')).toBe(1);
    expect(segmentNamed(ui, 'Day').properties.get('borderWidth')).toBe(0);
    expect(segmentNamed(ui, 'Week').properties.get('backgroundColor')).toBe('selectionBackground');
    expect(segmentNamed(ui, 'Day').properties.get('backgroundColor')).toBe('transparent');
  });

  it('is one track with no slots: a trough with a ring and no gap between segments', () => {
    const ui = mount(createComponent(SegmentedControl, { label: 'View', options: VIEWS, defaultValue: 'day' }));
    const track = ui.getByRole('radiogroup');

    expect(track.properties.get('backgroundColor')).toBe('controlBackground');
    expect(track.properties.get('borderColor')).toBe('controlBorder');
    expect(track.properties.get('gap')).toBeFalsy();
  });

  it('takes its metrics from the button size tokens rather than from numbers of its own', () => {
    for (const size of ['small', 'medium', 'large'] as const) {
      const expected = controlTokens.defaults.button.sizes[size];
      const ui = mount(createComponent(SegmentedControl, { label: 'View', options: VIEWS, defaultValue: 'day', size }));
      const segment = segmentNamed(ui, 'Day');

      expect(segment.properties.get('paddingX')).toBe(expected.paddingX);
      expect(segment.properties.get('paddingY')).toBe(expected.paddingY);
      expect(segment.properties.get('borderRadius')).toBe(expected.radius);
      // Concentric: the track's curve is the segment's plus the inset.
      expect(ui.getByRole('radiogroup').properties.get('borderRadius')).toBe(expected.radius + 2);
    }
  });
});

describe('SegmentedControl, ref', () => {
  it('hands its ref the track, the node that is the control', () => {
    // Every other control takes a `ref`; this one did not, so a form
    // could not focus it after a failed validation or anchor to it.
    let held: UiNode | null = null;
    const ui = mount(
      createComponent(SegmentedControl, {
        label: 'View',
        options: VIEWS,
        defaultValue: 'day',
        ref: (node: UiNode | null) => {
          held = node;
        }
      })
    );

    expect(held).toBe(ui.getByRole('radiogroup'));
  });
});

describe('SegmentedControl, drawn from its inputs', () => {
  it('draws each segment as its value, focus, disabled and pointer say, through random changes', () => {
    const random = randomFrom(11);
    const pick = (limit: number): number => Math.floor(random() * limit);
    const list = (secondOff: boolean): SegmentedOption[] => [
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B', disabled: secondOff },
      { value: 'c', label: 'C' }
    ];
    const value = new BehaviorSubject('a');
    const choices = new BehaviorSubject(list(false));
    const disabled = new BehaviorSubject(false);
    const ui = renderTest(createComponent(SegmentedControl, { label: 'View', value, options: choices, disabled }), {
      width: 480,
      height: 200
    });

    for (let step = 0; step < 300; step++) {
      const kind = pick(5);
      if (kind === 0) {
        value.next(['a', 'b', 'c', ''][pick(4)]!);
      } else if (kind === 1) {
        choices.next(list(pick(2) === 0));
      } else if (kind === 2) {
        disabled.next(!disabled.value);
      } else if (kind === 3) {
        ui.fireEvent.focus(ui.getByRole('radiogroup'));
      } else {
        ui.fireEvent.blur();
      }
      ui.frame();
      // The pointer over one segment, or over none.
      const over = pick(4);
      const segments = ui.getAllByRole('radio');
      // Away first: a segment built again under a pointer that has not moved is not hovered until it moves.
      ui.fireEvent.pointerMove(479, 199);
      if (over < segments.length) {
        const box = ui.getVisibleBox(segments[over]!);
        ui.fireEvent.pointerMove(box.x + box.width / 2, box.y + box.height / 2);
      } else {
        ui.fireEvent.pointerMove(479, 199);
      }
      ui.frame();

      const focused = ui.runtime.input.focus.focusedNode === ui.getByRole('radiogroup');
      ui.getAllByRole('radio').forEach((segment, index) => {
        const option = choices.value[index]!;
        const on = value.value === option.value;
        const off = disabled.value || option.disabled === true;
        const ground = on ? 'selectionBackground' : off ? 'transparent' : 'controlBackgroundHovered';
        expect(
          [
            segment.properties.get('states'),
            segment.properties.get('backgroundColor'),
            segment.properties.get('borderWidth'),
            segment.properties.get('borderColor'),
            segment.firstChild!.properties.get('color')
          ],
          `step ${step}, segment ${option.value}`
        ).toEqual([
          on ? ['checked'] : [],
          // A disabled control answers no pointer.
          index === over && !disabled.value ? ground : on ? 'selectionBackground' : 'transparent',
          on ? 1 : 0,
          on && focused ? 'controlAccent' : 'controlBorder',
          off ? 'controlForegroundDisabled' : on ? 'selectionForeground' : 'textMuted'
        ]);
      });
    }
  });
});

function randomFrom(seed: number): () => number {
  let state = seed * 2654435761;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
