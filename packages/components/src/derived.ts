import { Observable, Subscriber } from 'rxjs';

/**
 * What `source` says, read through `project`: `source.pipe(map(project))`
 * with one small object where RxJS has an operator, a subject and the
 * closures of both.
 *
 * For what a control builds once for each instance of itself: a card with
 * two buttons, a text input and a checkbox held 466 KB with the chains
 * and 387 without. Anywhere else `map` says the same and is what a reader knows.
 */
export function mapped<T, R>(source: Observable<T>, project: (value: T) => R): Observable<R> {
  return new Observable(subscriber => source.subscribe(new MappedSubscriber(subscriber, project)));
}

class MappedSubscriber<T, R> extends Subscriber<T> {
  constructor(
    private readonly to: Subscriber<R>,
    private readonly project: (value: T) => R
  ) {
    super(to);
  }

  protected override _next(value: T): void {
    try {
      this.to.next(this.project(value));
    } catch (error) {
      this.to.error(error);
    }
  }
}

type Values<S extends readonly Observable<unknown>[]> = {
  readonly [K in keyof S]: S[K] extends Observable<infer V> ? V : never;
};

/**
 * One value from the latest of each source, once each has spoken:
 * `combineLatest(sources).pipe(map(project))`, for the reason `mapped`
 * gives. `project` is handed the same array each time, to read and not
 * to keep.
 */
export function combined<const S extends readonly Observable<unknown>[], R>(
  sources: S,
  project: (values: Values<S>) => R
): Observable<R> {
  return new Observable(subscriber => {
    const combination: Combination<R> = {
      to: subscriber,
      project: project as unknown as (values: readonly unknown[]) => R,
      values: sources.map(() => undefined),
      silent: sources.length,
      open: sources.length
    };
    for (let index = 0; index < sources.length; index++) {
      sources[index]!.subscribe(new CombinedSubscriber(combination, index));
    }
  });
}

/** What the subscribers of one combination share. */
interface Combination<R> {
  readonly to: Subscriber<R>;
  readonly project: (values: readonly unknown[]) => R;
  readonly values: unknown[];
  /** How many sources have said nothing yet. */
  silent: number;
  /** How many have not completed. */
  open: number;
}

class CombinedSubscriber<R> extends Subscriber<unknown> {
  private spoke = false;

  constructor(
    private readonly combination: Combination<R>,
    private readonly index: number
  ) {
    super(combination.to);
  }

  protected override _next(value: unknown): void {
    const { combination } = this;
    combination.values[this.index] = value;
    if (!this.spoke) {
      this.spoke = true;
      combination.silent--;
    }
    if (combination.silent > 0) {
      return;
    }
    try {
      combination.to.next(combination.project(combination.values));
    } catch (error) {
      combination.to.error(error);
    }
  }

  protected override _complete(): void {
    if (--this.combination.open === 0) {
      this.combination.to.complete();
    }
    this.unsubscribe();
  }
}
