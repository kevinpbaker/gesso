import { BehaviorSubject, map, of, switchMap } from 'rxjs';

import { UiNodeType, type UiChild, type UiElement, type UiNode } from 'gesso-core';
import { onBuildFailure, type UiBuildFailure } from 'gesso-core/internal';

import { createComponent } from './createComponent';
import type { Inputs } from './FunctionComponent';

/** What broke inside an `ErrorBoundary`, and the way to try again. */
export interface ErrorBoundaryFailure {
  /** What was thrown, or what the stream failed with. */
  readonly error: unknown;
  /**
   * Builds the children again from nothing: component bodies run anew,
   * and streams are subscribed to again. Does nothing once the boundary
   * has tried again or left the tree.
   */
  readonly retry: () => void;
}

export interface ErrorBoundaryProps {
  /** What to draw while nothing in it has failed. */
  children?: UiChild;
  /** What to draw in place of the children once something in them fails to build. */
  fallback: (failure: ErrorBoundaryFailure) => UiChild;
}

/** Takes a failure in what a boundary holds, or leaves it to the boundary outside. */
type Take = (failure: UiBuildFailure) => boolean;

/** Each boundary in this thread's trees, by its node. */
const boundaries = new WeakMap<UiNode, Take>();
let listening = false;

/**
 * Draws a fallback in place of its children when something in them fails
 * to build, and leaves the rest of the screen as it was.
 *
 *   <ErrorBoundary fallback={({ retry }) => <Button label="Try again" onClick={retry} />}>
 *     <Orders />
 *   </ErrorBoundary>
 *
 * It takes what is reported as a `build` error under it: a component
 * whose body throws, a stream of children that throws or fails, and a
 * stream bound to a property, or handed to a component, that fails.
 * `onError` hears each as it would without a boundary. A modifier that
 * throws is taken off its node, which is still drawn, so it is reported
 * and nothing is replaced. An event listener that throws leaves the tree
 * whole, and is not a failure to build.
 *
 * The nearest boundary around a failure takes it. A fallback that fails
 * itself is left to the boundary outside.
 *
 * It adds nothing layout sees: the children, or the fallback, are laid
 * out by the parent as if they were written in the boundary's place.
 */
export function ErrorBoundary(inputs: Inputs<ErrorBoundaryProps>): UiChild {
  if (!listening) {
    listening = true;
    onBuildFailure(hear);
  }

  let node: UiNode | null = null;
  /** Which try at the children is on; in each key, so a try reuses nothing of the one before. */
  let attempt = 0;
  /** The fallback of this try, once something in it failed. */
  let fallback: UiChild | null = null;
  /** Whether the fallback has begun to build: what fails from then on is the fallback's. */
  let falling = false;
  /** What is drawn in place of the children, or null for the children. */
  const instead = new BehaviorSubject<readonly UiChild[] | null>(null);

  const retryOf = (from: number) => (): void => {
    if (from === attempt && node !== null) {
      attempt++;
      fallback = null;
      falling = false;
      instead.next(null);
    }
  };

  const take: Take = ({ error, node: at, building = [] }) => {
    if (falling) {
      if (at === node) {
        // It was not drawn, and half of it may be there: nothing is better.
        instead.next([]);
      }
      return false;
    }
    const failure: ErrorBoundaryFailure = { error, retry: retryOf(attempt) };
    const wanted = (fallback ??= createComponent(
      Fallback,
      {
        draw: () => {
          falling = true;
          return inputs.fallback.getValue()(failure);
        }
      },
      `fallback${attempt}`
    ));
    const show = (): void => {
      if (fallback === wanted && node !== null) {
        instead.next([wanted]);
      }
    };
    // The children's own pass failed and is over, or is still running and
    // the builder puts the fallback off until it ends. A pass deeper in
    // them must not have its nodes taken from under it: that one first.
    if (at === node || building.length === 0 || building.includes(node!.firstChild!)) {
      show();
    } else {
      queueMicrotask(show);
    }
    return true;
  };

  return {
    type: UiNodeType.Fragment,
    props: {
      ref: (at: UiNode | null) => {
        if (node !== null) {
          boundaries.delete(node);
        }
        node = at;
        if (at !== null) {
          boundaries.set(at, take);
        }
      }
    },
    children: [
      instead.pipe(
        switchMap(list =>
          list === null ? inputs.children.pipe(map(child => [held(child, `children${attempt}`)])) : of(list)
        )
      )
    ]
  } satisfies UiElement;
}

/** The fallback, as a component of its own: its body runs only once the builder has come to it. */
function Fallback(inputs: Inputs<{ draw: () => UiChild }>): UiChild {
  return inputs.draw.getValue()();
}

/** The children under a `key` of this try, so that nothing of one try is taken for a part of the next. */
function held(child: UiChild | undefined, key: string): UiElement {
  return { type: UiNodeType.Fragment, props: { key }, children: child === undefined ? [] : [child] };
}

/** Hands a failure to the nearest boundary around it that takes it. */
function hear(failure: UiBuildFailure): void {
  if (failure.part.startsWith('modifier')) {
    return;
  }
  const building = failure.building ?? [];
  let at = building.length;
  let node = failure.node;
  while (node !== undefined) {
    if (boundaries.get(node)?.(failure) === true) {
      return;
    }
    if (node.parent !== null) {
      node = node.parent;
    } else if (node.type === UiNodeType.Root) {
      return;
    } else {
      // Not linked to its parent yet: that is the node being built around it.
      const index = building.lastIndexOf(node);
      at = (index === -1 ? at : index) - 1;
      node = building[at];
    }
  }
}
