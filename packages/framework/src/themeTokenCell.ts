import { distinctUntilChanged, map, Observable, Subscriber, Subscription, throwError, type Observer } from 'rxjs';

import { type UiModifier, type UiThemeExtension } from 'gesso-core';
import { themeTokens } from 'gesso-core/internal';
import { InternalState } from './InternalState';

/**
 * A theme extension's tokens, as a cell, with the modifier that fills
 * it.
 *
 * The same shape as `ctx.bounds()`, and for the same reason: the value
 * lives on a node and a component body has no node yet, so the cell is
 * the value and the modifier is how it gets filled.
 *
 *   const tokens = themeTokenCell(controlTokens);
 *   return Button(
 *     {
 *       modifiers: [tokens.modifier, ...],
 *       paddingX: tokens.select(t => t.button.medium.paddingX),
 *       borderRadius: tokens.select(t => t.button.medium.radius)
 *     },
 *     Text({ text: label, color: tokens.select(t => t.button.filled.foreground) })
 *   );
 *
 * It starts holding the extension's declared defaults, which is the
 * honest value for a node that is not in a tree: it is what
 * `themeExtension` would answer for a theme carrying nothing. The
 * modifier replaces it at attach, before the first frame is drawn, so
 * a component that is never restyled draws its defaults and never
 * flickers through them.
 *
 * Bind with `select`, not with `value`. The cell publishes a whole
 * group, so every binding taken straight off it would recompute when
 * any token in the group changed; `select` projects one token and
 * drops a repeat, which is what keeps a theme change that moved a
 * colour from re-writing every padding on the element.
 *
 * However many tokens are bound, the cell has one subscriber for all of
 * them (`TokenReaders`), which reads each in turn when the theme
 * changes. A button binds eight, and a chain of two operators for each
 * was a quarter of what it held.
 */
export class ThemeTokenCell<T extends object> extends InternalState<T> {
  /** Put this on the element whose inherited theme the cell should read. */
  readonly modifier: UiModifier;
  private readonly feed = new TokenFeed<T>(this);

  constructor(extension: UiThemeExtension<T>) {
    super(extension.defaults);
    this.modifier = themeTokens<T>({ extension, sink: this });
  }

  /** One token, as an Observable that drops a repeat. */
  select<R>(pick: (tokens: T) => R): Observable<R> {
    return new TokenSelection(this.feed, pick);
  }

  override next(value: T): void {
    this.feed.emitting++;
    super.next(value);
    this.feed.emitting--;
  }

  override subscribe(
    observerOrNext?: Partial<Observer<T>> | ((value: T) => void) | null,
    error?: ((error: unknown) => void) | null,
    complete?: (() => void) | null
  ): Subscription {
    // Told after the tokens followed so far and before any followed later.
    this.feed.last = null;
    return super.subscribe(observerOrNext as (value: T) => void, error, complete);
  }
}

/**
 * Puts the followers of a cell's tokens into as few lists as keep the
 * order they are told in: the order they came in, as RxJS tells the
 * subscribers of a subject. That is one list, unless something follows
 * the cell itself between two of them.
 */
class TokenFeed<T extends object> {
  /** The list a new follower joins, while nothing has followed the cell since it was made. */
  last: TokenReaders<T> | null = null;
  /** How many `next`s of the cell are running, one inside another. */
  emitting = 0;

  constructor(readonly cell: ThemeTokenCell<T>) {}

  join(reader: TokenReader<T, unknown>): void {
    // One that comes while the cell is telling its followers is not told
    // by that round, which may be handing on an older value than the one
    // the newcomer starts from. So it gets a list the round does not know.
    if (this.last === null || this.emitting > 0) {
      const readers = new TokenReaders(this);
      readers.source = this.cell.subscribe(readers);
      this.last = readers;
    }
    reader.readers = this.last;
    this.last.list.push(reader);
  }
}

/** Followers of a cell's tokens, told one after another under one subscription to the cell. */
class TokenReaders<T extends object> implements Observer<T> {
  list: TokenReader<T, unknown>[] = [];
  source: Subscription | null = null;

  constructor(readonly feed: TokenFeed<T>) {}

  next(tokens: T): void {
    for (const reader of this.list) {
      reader.read(tokens);
    }
  }

  error(error: unknown): void {
    for (const reader of this.list) {
      reader.fail(error);
    }
  }

  complete(): void {
    for (const reader of this.list) {
      reader.finish();
    }
  }

  remove(reader: TokenReader<T, unknown>): void {
    // A new list, as a call above may be going through this one.
    this.list = this.list.filter(each => each !== reader);
    if (this.list.length === 0) {
      this.source?.unsubscribe();
      // Whichever list is the last: a new one is right anywhere.
      this.feed.last = null;
    }
  }
}

/** What a reader has handed on before its first token, which no token is. */
const NOTHING: unique symbol = Symbol('gesso:no-token');

/**
 * One follower of one token. It does what `pipe(map(pick),
 * distinctUntilChanged())` and the subscriber at the end of it did, in
 * one object.
 */
class TokenReader<T extends object, R> extends Subscription {
  readers: TokenReaders<T> | null = null;
  private last: R | typeof NOTHING = NOTHING;
  /** Failed: told nothing more, though it may still be in its own error handler. */
  private stopped = false;

  constructor(
    private readonly pick: (tokens: T) => R,
    private readonly observer: Partial<Observer<R>>
  ) {
    super();
  }

  read(tokens: T): void {
    if (this.stopped || this.closed) {
      return;
    }
    let value: R;
    try {
      value = this.pick(tokens);
    } catch (error) {
      this.fail(error);
      return;
    }
    if (value === this.last) {
      return;
    }
    this.last = value;
    try {
      this.observer.next?.(value);
    } catch (error) {
      if (this.observer instanceof Subscriber) {
        this.fail(error);
      } else {
        reportUnhandled(error);
      }
    }
  }

  fail(error: unknown): void {
    if (this.stopped || this.closed) {
      return;
    }
    this.stopped = true;
    try {
      if (this.observer.error === undefined) {
        reportUnhandled(error);
      } else {
        this.observer.error(error);
      }
    } catch (thrown) {
      reportUnhandled(thrown);
    } finally {
      this.unsubscribe();
    }
  }

  finish(): void {
    if (this.stopped || this.closed) {
      return;
    }
    try {
      this.observer.complete?.();
    } catch (thrown) {
      reportUnhandled(thrown);
    } finally {
      this.unsubscribe();
    }
  }

  override unsubscribe(): void {
    // Once: a second call would take the list that followers join now for its own.
    if (!this.closed) {
      this.readers?.remove(this as TokenReader<T, unknown>);
      super.unsubscribe();
    }
  }
}

/** A token of a cell, for whoever follows it. */
class TokenSelection<T extends object, R> extends Observable<R> {
  constructor(
    private readonly feed: TokenFeed<T>,
    private readonly pick: (tokens: T) => R
  ) {
    super();
  }

  override subscribe(
    observerOrNext?: Partial<Observer<R>> | ((value: R) => void) | null,
    error?: ((error: unknown) => void) | null,
    complete?: (() => void) | null
  ): Subscription {
    const cell = this.feed.cell;
    if (cell.isStopped) {
      // Ended, so there is nothing to read again: RxJS says how it ended.
      return cell
        .pipe(map(this.pick), distinctUntilChanged())
        .subscribe(observerOrNext as (value: R) => void, error, complete);
    }
    const observer =
      typeof observerOrNext === 'object' && observerOrNext !== null
        ? observerOrNext
        : { next: observerOrNext ?? undefined, error: error ?? undefined, complete: complete ?? undefined };
    const reader = new TokenReader<T, R>(this.pick, observer);
    const downstream = observer instanceof Subscriber ? observer : null;
    // Before the first value, as a precaution: an operator that takes one
    // lets go during it, and is then let go of there and not after.
    downstream?.add(reader);
    if (!reader.closed) {
      this.feed.join(reader as TokenReader<T, unknown>);
      reader.read(cell.getValue());
    }
    return downstream ?? reader;
  }
}

/** Throws on a stack of its own, where RxJS sends what no observer takes. */
function reportUnhandled(error: unknown): void {
  throwError(() => error).subscribe();
}

/**
 * A token cell outside a component, for a class component or a test.
 * Inside a function component this is the same thing, and it completes
 * with the component.
 */
export function themeTokenCell<T extends object>(extension: UiThemeExtension<T>, label?: string): ThemeTokenCell<T> {
  const cell = new ThemeTokenCell(extension);
  if (label !== undefined) {
    cell.label = label;
  }
  return cell;
}
