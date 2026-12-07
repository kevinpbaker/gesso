import { map, type Observable } from 'rxjs';

import {
  Box,
  Column,
  Row,
  animateLayout,
  motion,
  stagger,
  type AnimateLayoutOptions,
  type MotionStagger,
  type MotionStateInput,
  type MotionTiming,
  type UiChild,
  type UiLength
} from 'gesso-core';
import type { ComponentContext, Inputs } from './FunctionComponent';
import { collapseSlot } from './collapseSlot';
import { keptWhileLeaving, type KeptEntry } from './keptWhileLeaving';

/**
 * A list whose rows enter and leave in place.
 *
 * `Presence` keeps a leaving child by stacking it, so it holds no space
 * and nothing waits for it: right for a screen, wrong for a row, whose
 * neighbours must stay put while it goes and then close the gap. This is
 * the same keyed bookkeeping (`keptWhileLeaving`) laid out in the flow
 * instead. A row that stops appearing keeps its slot, where it was, for
 * as long as its `exit` runs; then its slot closes on the clock and the
 * rows after it follow it up (`collapseSlot`), so a scrubbed timeline
 * shows the gap close. A row that arrives pushes its neighbours aside by
 * `animateLayout`, as a movement rather than a jump.
 *
 * Each row is two boxes around what it is given: the outer one moves
 * with the layout and the inner one enters and leaves. Both are
 * transforms, and one box cannot hold two modifiers writing the same
 * transform without one of them losing.
 */
export interface AnimatedListProps {
  /**
   * The rows, keyed. A row that stops appearing is animated out in its
   * slot, then the rows after it move up. Rows must be keyed, as a list
   * must be anywhere in this framework; without a key a row is its
   * position, and a removal reads as the last row leaving.
   */
  children?: UiChild | readonly UiChild[];
  /** Where a row starts when it appears. Omitted means it just appears. */
  enter?: MotionStateInput;
  /** Where a row goes as it leaves, in its slot. Omitted means it goes at once and the gap closes. */
  exit?: MotionStateInput;
  /** How the enter and the exit are timed. One timing serves both. */
  timing?: MotionTiming;
  /**
   * Rows that arrive together enter one after another, `each` apart, in
   * their order in the list: the first rows of a list as it opens, or a
   * page of results as it lands. A row that arrives alone waits only
   * `start`. It takes the place of `timing.delay` for an entrance; an
   * exit keeps `timing.delay`.
   */
  stagger?: Omit<MotionStagger, 'index'>;
  /**
   * How the rows move to their new places and a left slot closes, or
   * `false` for not at all: the gap closes at once. A spring by default,
   * as `animateLayout`'s is.
   */
  layout?: AnimateLayoutOptions | false;
  /** Down the page (the default) or across it. */
  direction?: 'column' | 'row';
  /** Space between rows. */
  gap?: number;
  width?: UiLength | number;
  height?: UiLength | number;
  /** A ceiling on how long a row may take to leave, in milliseconds; see `Presence`. */
  exitTimeout?: number;
}

export function AnimatedList(inputs: Inputs<AnimatedListProps>, ctx: ComponentContext): UiChild {
  const kept = keptWhileLeaving(ctx, {
    children: inputs.children,
    hasExit: () => inputs.exit.value !== undefined,
    exitTimeout: () => inputs.exitTimeout.value,
    place: 'inPlace'
  });

  // Each row's place among the rows that arrived with it, kept from
  // the change that brought it: its turn does not move as others come
  // and go after it has entered.
  const turns = new WeakMap<KeptEntry, number>();
  const takeTurns = (entries: readonly KeptEntry[]): void => {
    let arriving = 0;
    for (const entry of entries) {
      if (!turns.has(entry)) {
        turns.set(entry, arriving++);
      }
    }
  };

  const delayFor = (entry: KeptEntry): MotionTiming['delay'] => {
    const each = inputs.stagger.value;
    return each === undefined || entry.leaving ? inputs.timing.value?.delay : stagger(turns.get(entry) ?? 0, each);
  };

  const rowFor = (entry: KeptEntry): UiChild => {
    const layout = inputs.layout.value;
    const exit = inputs.exit.value;
    // With a layout to move by, a row that has left closes its slot on
    // the clock (see `collapseSlot`) and goes once it has; without one,
    // it goes as its exit ends and the gap closes at once.
    const closes = layout !== false && exit !== undefined;
    return Box(
      {
        key: entry.key,
        flexShrink: 0,
        modifiers:
          layout === false
            ? []
            : [
                animateLayout(layout),
                ...(closes
                  ? [
                      collapseSlot({
                        leaving: entry.leaving,
                        direction: inputs.direction.value ?? 'column',
                        gap: inputs.gap.value ?? 0,
                        exit,
                        timing: inputs.timing.value,
                        layout,
                        onClosed: () => kept.settle(entry)
                      })
                    ]
                  : [])
              ]
      },
      Box(
        {
          // A row on its way out is scenery: a press on it was aimed at
          // what is about to take its place.
          pointerEvents: entry.leaving ? 'none' : undefined,
          modifiers: [
            motion({
              ...inputs.timing.value,
              delay: delayFor(entry),
              initial: inputs.enter.value,
              state: entry.leaving ? (inputs.exit.value ?? null) : null,
              onSettled: entry.leaving && layout === false ? () => kept.settle(entry) : undefined
            })
          ]
        },
        entry.child
      )
    );
  };

  const rows = kept.entries.pipe(
    map(entries => {
      takeTurns(entries);
      return entries.map(rowFor);
    })
  );

  return (inputs.direction.value === 'row' ? Row : Column)(
    {
      gap: inputs.gap.value,
      width: inputs.width.value,
      height: inputs.height.value
    },
    rows as Observable<readonly UiChild[]>
  );
}
