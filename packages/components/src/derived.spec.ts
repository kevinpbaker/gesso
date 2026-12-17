import { BehaviorSubject, combineLatest, config, map, Observable, Subject, take, type Subscription } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { combined, mapped } from './derived';

/**
 * `mapped` and `combined` stand in for `map` and `combineLatest` inside
 * the controls, so they have to say what those say: the same values in
 * the same order, the same end and the same errors, whatever is done to
 * their sources and from wherever.
 */
interface Operators {
  readonly one: <T, R>(source: Observable<T>, project: (value: T) => R) => Observable<R>;
  readonly many: <R>(
    sources: readonly Observable<unknown>[],
    project: (values: readonly unknown[]) => R
  ) => Observable<R>;
}

const rx: Operators = {
  one: (source, project) => source.pipe(map(value => project(value))),
  many: (sources, project) => combineLatest(sources).pipe(map(values => project(values)))
};
const ours: Operators = { one: mapped, many: combined };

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

describe('derived streams', () => {
  it('follow each source once and let go of it', () => {
    const a = new BehaviorSubject(1);
    const b = new BehaviorSubject(2);
    const sums: number[] = [];
    const sum = combined([mapped(a, value => value * 10), b], ([left, right]) => left + right);
    expect([a.observed, b.observed]).toEqual([false, false]);
    const held = sum.subscribe(value => sums.push(value));
    expect([a.observers.length, b.observers.length]).toEqual([1, 1]);
    a.next(3);
    b.next(4);
    expect(sums).toEqual([12, 32, 34]);
    held.unsubscribe();
    expect([a.observed, b.observed]).toEqual([false, false]);
  });

  it('wait for every source to speak, and end when the last one has', () => {
    const a = new Subject<string>();
    const b = new Subject<string>();
    const said: string[] = [];
    combined([a, b], ([left, right]) => `${left}${right}`).subscribe({
      next: value => said.push(value),
      complete: () => said.push('done')
    });
    a.next('a');
    a.next('A');
    expect(said).toEqual([]);
    b.next('b');
    a.complete();
    b.next('B');
    b.complete();
    expect(said).toEqual(['Ab', 'AB', 'done']);
  });

  it('say what the RxJS operators say, through random use', () => {
    for (let seed = 1; seed <= 2000; seed++) {
      expect(play(seed, ours), `seed ${seed}`).toEqual(play(seed, rx));
    }
  });
});

/**
 * One random life of a few sources and what follows them, written down.
 * What was let go of is compared step by step and not in the order it
 * was: the sources of one follower go in one call, and which is first
 * is nothing a control can tell.
 */
function play(seed: number, { one, many }: Operators): string[] {
  const random = randomFrom(seed);
  const below = (limit: number): number => Math.floor(random() * limit);
  const log: string[] = [];
  const sources: Subject<number>[] = Array.from({ length: 4 }, (_, index) =>
    index % 2 === 0 ? new BehaviorSubject(index) : new Subject<number>()
  );
  const letGo: string[] = [];
  /** The same, told of it when one lets go. */
  const watched = sources.map(
    (source, index) =>
      new Observable<number>(subscriber => {
        source.subscribe(subscriber);
        return () => letGo.push(`source ${index} let go`);
      })
  );
  const held: (Subscription | undefined)[] = [];
  let names = 0;
  let depth = 0;
  /** What may still be done from inside a follower's call, which otherwise multiplies without end. */
  let within = 40;

  const stream = (name: string, levels: number): Observable<unknown> => {
    const any = (): Observable<unknown> =>
      levels > 0 && below(2) === 0 ? stream(name, levels - 1) : (below(2) === 0 ? sources : watched)[below(4)]!;
    const bad = below(8) === 0 ? below(5) : -1;
    const check = (value: unknown): unknown => {
      if (value === bad) {
        throw new Error(`${name} project`);
      }
      return value;
    };
    return below(2) === 0
      ? one(any(), value => check(value))
      : many(
          Array.from({ length: 1 + below(3) }, () => any()),
          values => values.map(value => check(value)).join('+')
        );
  };

  const follow = (): void => {
    const name = `f${names++}`;
    const throws = below(10) === 0;
    const acts = below(4) === 0;
    const inside = (): void => {
      if (acts && depth < 3 && within-- > 0) {
        depth++;
        act();
        depth--;
      }
    };
    const observer = {
      next: (value: unknown) => {
        log.push(`${name} ${String(value)}`);
        inside();
        if (throws) {
          throw new Error(`${name} next`);
        }
      },
      error: (error: unknown) => {
        log.push(`${name} failed ${(error as Error).message}`);
        inside();
      },
      complete: () => {
        log.push(`${name} done`);
        inside();
      }
    };
    const kind = below(4);
    const followed = stream(name, 2);
    const place = held.push(undefined) - 1;
    const subscription =
      kind === 0
        ? followed.subscribe(observer.next)
        : kind === 1
          ? followed.pipe(take(1 + below(2))).subscribe(observer)
          : followed.subscribe(observer);
    subscription.add(() => log.push(`${name} let go`));
    held[place] = subscription;
  };

  const act = (): void => {
    const what = below(20);
    if (what < 6) {
      follow();
    } else if (what < 16) {
      sources[below(4)]!.next(below(5));
    } else if (what < 18) {
      held[below(Math.max(1, held.length))]?.unsubscribe();
    } else if (what === 18) {
      sources[below(4)]!.complete();
    } else {
      sources[below(4)]!.error(new Error('source'));
    }
  };

  for (let step = 0; step < 25; step++) {
    log.push(`- ${step}`);
    act();
    log.push(...letGo.splice(0).sort());
  }
  for (const subscription of held) {
    log.push(subscription!.closed ? 'closed' : 'open');
    subscription!.unsubscribe();
  }
  expect(sources.some(source => source.observed)).toBe(false);
  vi.runAllTimers();
  log.push(...letGo.sort(), ...unhandled);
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
