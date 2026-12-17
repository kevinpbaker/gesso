import {
  combineLatest,
  config,
  distinctUntilChanged,
  map,
  Subject,
  Subscriber,
  take,
  type Observable,
  type Subscription
} from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { defineThemeExtension } from 'gesso-core';

import { themeTokenCell, type ThemeTokenCell } from './themeTokenCell';

/**
 * A token as it was followed before the cell read its tokens itself:
 * two RxJS operators and a subscriber for each. What `select` gives has
 * to be told the same values in the same order, whatever is done to the
 * cell and whoever does it, so the specs here run both and compare.
 */
type Select = <R>(cell: ThemeTokenCell<Tokens>, pick: (tokens: Tokens) => R) => Observable<R>;

interface Tokens {
  readonly pad: number;
  readonly ink: string;
  /** Throws from a pick that reads it, when set. */
  readonly bad: boolean;
}

const extension = defineThemeExtension<Tokens>({
  name: 'spec.tokenCell',
  defaults: { pad: 4, ink: 'ink', bad: false }
});

const throughRx: Select = (cell, pick) => cell.pipe(map(pick), distinctUntilChanged());
const throughSelect: Select = (cell, pick) => cell.select(pick);

const given: Tokens = { pad: 4, ink: 'ink', bad: false };

/** What the cell holds on to, which nothing but a spec asks. */
function subscribersOf(cell: ThemeTokenCell<Tokens>): number {
  return cell.observers.length;
}

/** Errors nobody took, as RxJS hands them on after a turn. */
let unhandled: string[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  unhandled = [];
  config.onUnhandledError = error => unhandled.push(String((error as Error).message));
});

afterEach(() => {
  config.onUnhandledError = null;
  vi.useRealTimers();
});

describe('ThemeTokenCell.select', () => {
  it('keeps one subscription to the cell however many tokens are followed', () => {
    const cell = themeTokenCell(extension);
    const held: Subscription[] = [];
    for (let each = 0; each < 20; each++) {
      held.push(cell.select(t => t.pad + each).subscribe());
      expect(subscribersOf(cell)).toBe(1);
    }
    for (const subscription of held) {
      expect(subscribersOf(cell)).toBe(1);
      subscription.unsubscribe();
    }
    expect(subscribersOf(cell)).toBe(0);
    expect(cell.observed).toBe(false);
    // And it starts again for one followed after the last let go.
    const again = cell.select(t => t.pad).subscribe();
    expect(subscribersOf(cell)).toBe(1);
    // Letting go twice of one long gone does not part those that came since.
    held[0]!.unsubscribe();
    held[19]!.unsubscribe();
    const another = cell.select(t => t.ink).subscribe();
    expect(subscribersOf(cell)).toBe(1);
    again.unsubscribe();
    another.unsubscribe();
    expect(subscribersOf(cell)).toBe(0);
  });

  it('tells a follower its token at once, then only when that token changed', () => {
    const cell = themeTokenCell(extension);
    const pads: number[] = [];
    const inks: string[] = [];
    cell.select(t => t.pad).subscribe(value => pads.push(value));
    cell.select(t => t.ink).subscribe(value => inks.push(value));

    cell.next({ ...given, ink: 'danger' });
    cell.next({ ...given, ink: 'danger' });
    cell.next({ ...given, ink: 'danger', pad: 9 });

    expect(pads).toEqual([4, 9]);
    expect(inks).toEqual(['ink', 'danger']);
  });

  it('tells followers in the order they came, with whoever follows the cell itself in its place among them', () => {
    const order = (select: Select): string[] => {
      const told: string[] = [];
      const cell = themeTokenCell(extension);
      select(cell, t => t.pad).subscribe(value => told.push(`a${value}`));
      select(cell, t => t.ink).subscribe(value => told.push(`b${value}`));
      cell.subscribe(value => told.push(`cell${value.pad}`));
      select(cell, t => t.pad).subscribe(value => told.push(`c${value}`));
      told.length = 0;
      cell.next({ ...given, pad: 7, ink: 'danger' });
      return told;
    };
    expect(order(throughSelect)).toEqual(['a7', 'bdanger', 'cell7', 'c7']);
    expect(order(throughSelect)).toEqual(order(throughRx));
  });

  it('ends one follower on an error its pick throws, and leaves the others', () => {
    const cell = themeTokenCell(extension);
    const pads: number[] = [];
    const failures: string[] = [];
    const failing = cell
      .select(t => {
        if (t.bad) {
          throw new Error('no such token');
        }
        return t.ink;
      })
      .subscribe({ error: error => failures.push((error as Error).message) });
    cell.select(t => t.pad).subscribe(value => pads.push(value));

    cell.next({ ...given, bad: true, pad: 5 });
    expect(failures).toEqual(['no such token']);
    expect(failing.closed).toBe(true);
    cell.next({ ...given, bad: true, pad: 6 });
    expect(failures).toHaveLength(1);
    expect(pads).toEqual([4, 5, 6]);
  });

  it('is told how a cell that has ended did end', () => {
    const done = themeTokenCell(extension);
    done.complete();
    let completed = 0;
    const values: number[] = [];
    done.select(t => t.pad).subscribe({ next: value => values.push(value), complete: () => completed++ });
    expect([completed, values]).toEqual([1, []]);

    const broken = themeTokenCell(extension);
    broken.error(new Error('gone'));
    const failures: string[] = [];
    broken.select(t => t.pad).subscribe({ error: error => failures.push((error as Error).message) });
    expect(failures).toEqual(['gone']);
  });

  it('takes a Subscriber as RxJS does: gives it back, and ends it on an error of its own', () => {
    const life = (select: Select): unknown[] => {
      const log: unknown[] = [];
      class Breaking extends Subscriber<number> {
        protected override _next(value: number): void {
          log.push(value);
          if (value === 9) {
            throw new Error('in the subscriber');
          }
        }
      }
      const cell = themeTokenCell(extension);
      const breaking = new Breaking({
        error: (error: unknown) => log.push((error as Error).message)
      } as unknown as Subscriber<number>);
      log.push(select(cell, t => t.pad).subscribe(breaking) === breaking);
      cell.next({ ...given, pad: 9 });
      cell.next({ ...given, pad: 5 });
      log.push(breaking.closed, cell.observed);
      return log;
    };
    expect(life(throughSelect)).toEqual([4, true, 9, 'in the subscriber', true, false]);
    expect(life(throughSelect)).toEqual(life(throughRx));
  });

  it('says what the operators said, through random use of the cell', () => {
    for (let seed = 1; seed <= 1500; seed++) {
      const before = play(seed, throughRx);
      const after = play(seed, throughSelect);
      expect(after, `seed ${seed}`).toEqual(before);
    }
  });
});

/**
 * One random life of a cell, written down: followers of every kind come
 * and go, some of them from inside another's call, tokens change, picks
 * and followers throw, and in the end the cell ends or does not. How
 * often a pick runs is left out: RxJS runs one more whose value goes
 * nowhere, for a cell written from inside its follower's error handler.
 */
function play(seed: number, select: Select): string[] {
  const random = randomFrom(seed);
  const below = (limit: number): number => Math.floor(random() * limit);
  const log: string[] = [];
  const cell = themeTokenCell(extension);
  const other = new Subject<number>();
  const held: Subscription[] = [];
  let names = 0;
  let depth = 0;
  /** What may still be done from inside a follower's call, which otherwise multiplies without end. */
  let within = 60;

  const tokens = (): Tokens => ({
    pad: below(3) === 0 ? Number.NaN : below(3),
    ink: ['ink', 'danger'][below(2)]!,
    bad: below(12) === 0
  });

  const follow = (): void => {
    const name = `f${names++}`;
    const kind = below(8);
    const throws = below(10) === 0;
    const acts = below(4) === 0;
    const field = below(3);
    const throwsLast = below(6) === 0;
    /** What it does on being told that it ended. */
    const ended = (): void => {
      if (acts && depth < 3 && within-- > 0) {
        depth++;
        act();
        depth--;
      }
      if (throwsLast) {
        throw new Error(`${name} end`);
      }
    };
    const token = select(cell, t => {
      if (t.bad && field === 0) {
        throw new Error(`${name} pick`);
      }
      return field === 1 ? t.ink : t.pad;
    });
    const told = (value: unknown): void => {
      log.push(`${name} ${String(value)}`);
      if (acts && depth < 3 && within-- > 0) {
        depth++;
        act();
        depth--;
      }
      if (throws) {
        throw new Error(`${name} next`);
      }
    };
    const observer = {
      next: told,
      error: (error: unknown) => {
        log.push(`${name} failed ${(error as Error).message}`);
        ended();
      },
      complete: () => {
        log.push(`${name} done`);
        ended();
      }
    };
    const place = held.length;
    held.push(undefined!);
    const subscription =
      kind === 0
        ? token.subscribe(told)
        : kind === 1
          ? token.pipe(map(value => `mapped ${value}`)).subscribe(observer)
          : kind === 2
            ? token.pipe(take(1 + below(2))).subscribe(observer)
            : kind === 3
              ? combineLatest([token, other]).subscribe(observer)
              : kind === 4
                ? cell.subscribe({ ...observer, next: value => told(`cell ${value.ink}`) })
                : kind === 5
                  ? combineLatest([token, select(cell, t => t.ink)]).subscribe(observer)
                  : token.subscribe(observer);
    subscription.add(() => log.push(`${name} let go`));
    held[place] = subscription;
  };

  const act = (): void => {
    const what = depth > 0 ? below(12) : below(10);
    if (what === 10) {
      cell.complete();
    } else if (what === 11) {
      cell.error(new Error('cell'));
    } else if (what < 4) {
      follow();
    } else if (what < 7) {
      cell.next(tokens());
    } else if (what < 8) {
      other.next(below(5));
    } else if (held.length > 0) {
      held[below(held.length)]?.unsubscribe();
    }
  };

  for (let step = 0; step < 25; step++) {
    log.push(`- ${step}`);
    act();
  }
  const end = below(4);
  if (end === 0) {
    cell.complete();
  } else if (end === 1) {
    cell.error(new Error('cell'));
  }
  follow();
  for (const subscription of held) {
    log.push(subscription.closed ? 'closed' : 'open');
    subscription.unsubscribe();
  }
  expect(cell.observed).toBe(false);
  vi.runAllTimers();
  log.push(...unhandled);
  unhandled = [];
  return log;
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
