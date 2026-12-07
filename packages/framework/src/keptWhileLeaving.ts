import { BehaviorSubject, type Observable } from 'rxjs';

import { UiEnvironmentKeys, type UiChild, type UiElement } from 'gesso-core';
import { AnimationService } from './app/AnimationService';
import type { ComponentContext } from './FunctionComponent';

/**
 * The keyed bookkeeping behind `Presence` and `AnimatedList`: which
 * children are on screen, which of them are leaving, and when one that
 * has left may go.
 *
 * Shared rather than written twice because it is the subtle part, and
 * it is the same for both: a child that stops appearing is kept, as a
 * definition, until its exit reports that it is done or its fallback
 * runs out; one that comes back mid-exit keeps its node. What differs is
 * where the one leaving is kept, which is `place`, and how each is
 * drawn, which is the caller's.
 */
export interface KeptEntry {
  readonly key: string;
  child: UiChild;
  leaving: boolean;
  /** Bumped when a child comes back before it finished leaving. */
  generation: number;
}

export interface KeptWhileLeavingOptions {
  readonly children: Observable<UiChild | readonly UiChild[] | undefined>;
  /** Whether a child that goes is kept to leave; read each time the children change. */
  readonly hasExit: () => boolean;
  /** `wait` holds arrivals back until every departure is over. */
  readonly mode?: () => 'together' | 'wait' | undefined;
  /** The fallback, in milliseconds on the clock, after which a leaving child goes anyway. */
  readonly exitTimeout: () => number | undefined;
  /**
   * Where a leaving child is kept among the rest.
   *
   * `first`: ahead of everything, as a stack draws what leaves under
   * what arrives. `inPlace`: where it was, so a list row holds its slot
   * until its exit is over.
   */
  readonly place: 'first' | 'inPlace';
}

export interface KeptWhileLeaving {
  /** What is on screen, in order. */
  readonly entries: Observable<readonly KeptEntry[]>;
  /** A child has finished leaving, so it may finally be dropped. */
  readonly settle: (entry: KeptEntry) => void;
}

const DEFAULT_EXIT_TIMEOUT_MS = 2000;

export function keptWhileLeaving(ctx: ComponentContext, options: KeptWhileLeavingOptions): KeptWhileLeaving {
  /** What is on screen. */
  let entries: KeptEntry[] = [];
  /** In `wait` mode, the children held back until the screen is clear. */
  let held: KeptEntry[] | null = null;
  /** Each exit's fallback, called off by the function kept here. */
  const timers = new Map<string, () => void>();
  const animations = ctx.inject(AnimationService);
  // On the clock where it is drawn: a slowed or paused exit is not cut
  // short by a fallback counting real time.
  const clock = ctx.environment(UiEnvironmentKeys.clock);
  const output = new BehaviorSubject<readonly KeptEntry[]>([]);
  let disposed = false;

  const clearTimer = (key: string): void => {
    const timer = timers.get(key);
    if (timer !== undefined) {
      timer();
      timers.delete(key);
    }
  };

  const emit = (): void => {
    if (!disposed) {
      output.next([...entries]);
    }
  };

  const settle = (entry: KeptEntry): void => {
    const index = entries.indexOf(entry);
    if (!entry.leaving || index === -1) {
      return;
    }
    clearTimer(entry.key);
    entries.splice(index, 1);
    releaseHeld();
    emit();
  };

  /**
   * `wait` mode lets its arrivals in once the last departure is over,
   * which is the only moment they can be built without overlapping
   * what they replace.
   */
  const releaseHeld = (): void => {
    if (held === null || entries.some(entry => entry.leaving)) {
      return;
    }
    entries.push(...held);
    held = null;
  };

  const armTimeout = (entry: KeptEntry): void => {
    clearTimer(entry.key);
    timers.set(
      entry.key,
      animations.after(
        options.exitTimeout() ?? DEFAULT_EXIT_TIMEOUT_MS,
        () => {
          timers.delete(entry.key);
          settle(entry);
        },
        { clock, fallback: true }
      )
    );
  };

  const apply = (children: UiChild | readonly UiChild[] | undefined): void => {
    const next = normalize(children);
    const wanted = new Set(next.map(child => child.key));
    // Anything still wanted is refreshed in place, so a child that came
    // back mid-exit keeps its node — and its scroll position, and its
    // component's state — rather than being rebuilt from nothing.
    const staying: KeptEntry[] = [];
    for (const { key, child } of next) {
      const existing = entries.find(entry => entry.key === key) ?? held?.find(entry => entry.key === key);
      if (existing === undefined) {
        staying.push({ key, child, leaving: false, generation: 0 });
        continue;
      }
      if (existing.leaving) {
        clearTimer(key);
        existing.leaving = false;
        existing.generation++;
      }
      existing.child = child;
      staying.push(existing);
    }
    const leaving = options.hasExit() ? entries.filter(entry => entry.leaving || !wanted.has(entry.key)) : [];
    for (const entry of leaving) {
      if (!entry.leaving) {
        entry.leaving = true;
        armTimeout(entry);
      }
    }
    for (const entry of entries) {
      if (!wanted.has(entry.key) && !leaving.includes(entry)) {
        clearTimer(entry.key);
      }
    }
    if (options.mode?.() === 'wait' && leaving.length > 0) {
      entries = leaving;
      held = staying;
    } else {
      entries = options.place === 'inPlace' ? inPlace(entries, staying, leaving) : [...leaving, ...staying];
      held = null;
    }
    emit();
  };

  const subscription = options.children.subscribe(children => apply(children));

  ctx.onUnmount(() => {
    disposed = true;
    subscription.unsubscribe();
    for (const key of timers.keys()) {
      clearTimer(key);
    }
    output.complete();
  });

  return { entries: output, settle };
}

/**
 * The new order with each leaving entry put back after whatever stood
 * before it, so a row on its way out holds its slot.
 */
function inPlace(
  previous: readonly KeptEntry[],
  staying: readonly KeptEntry[],
  leaving: readonly KeptEntry[]
): KeptEntry[] {
  const result = [...staying];
  for (const [index, entry] of previous.entries()) {
    if (!leaving.includes(entry)) {
      continue;
    }
    let at = 0;
    for (let before = index - 1; before >= 0; before--) {
      const found = result.indexOf(previous[before]!);
      if (found !== -1) {
        at = found + 1;
        break;
      }
    }
    result.splice(at, 0, entry);
  }
  return result;
}

/** A child list flattened and keyed, with the empties dropped. */
function normalize(children: UiChild | readonly UiChild[] | undefined): readonly { key: string; child: UiChild }[] {
  if (children === undefined || children === null) {
    return [];
  }
  const list = Array.isArray(children) ? (children as readonly UiChild[]) : [children as UiChild];
  const keyed: { key: string; child: UiChild }[] = [];
  for (const [index, child] of list.entries()) {
    if (child === undefined || child === null) {
      continue;
    }
    keyed.push({ key: keyOf(child, index), child });
  }
  return keyed;
}

/**
 * A child's identity: its own `key` when it has one, its position
 * otherwise.
 *
 * Both shapes are read because both appear here — a plain element
 * carries its key in `props`, and a component element carries it
 * beside them.
 */
function keyOf(child: UiChild, index: number): string {
  const element = child as Partial<UiElement> & { key?: unknown };
  const declared = (element.props as { key?: unknown } | undefined)?.key ?? element.key;
  return declared === undefined || declared === null ? `#${index}` : String(declared);
}
