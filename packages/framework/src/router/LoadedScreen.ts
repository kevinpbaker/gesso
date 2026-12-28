import { defer, from, map, of, startWith, type Observable } from 'rxjs';

import { UiNodeType, type UiChild, type UiElement } from 'gesso-core';

import { createComponent } from '../createComponent';
import { ErrorBoundary, type ErrorBoundaryFailure } from '../ErrorBoundary';
import type { ComponentType, Inputs } from '../FunctionComponent';
import type { OutletProps } from './RouteDefinition';

/** What a route's `load` promises: the screen, or a module whose default export is the screen. */
export type LoadedScreen = ComponentType | { readonly default: ComponentType };

export interface LoadedScreenOptions {
  /** The route's path, to name it by when its screen does not load. */
  readonly path: string;
  readonly load: () => Promise<LoadedScreen>;
  readonly pending?: ComponentType;
  readonly failed?: (failure: ErrorBoundaryFailure) => UiChild;
}

export interface LoadingScreen {
  /** Draws `pending` until the screen is here, then the screen. */
  readonly component: ComponentType;
  /** Fetches the screen unless it is here or on its way. Never rejects. */
  readonly preload: () => Promise<void>;
}

/**
 * The component of a route given `load` instead of `component`.
 *
 * It is an ordinary component to the outlet, so nesting, keys and
 * transitions know nothing of it. The screen is kept once loaded, for
 * every later visit, and is then built in the same frame as a screen
 * that was never apart: a shared element finds it there to morph to.
 *
 * A screen that fails to load fails the way one that throws does. It is
 * reported as a `build` error, and `failed` is the fallback of an
 * `ErrorBoundary` around it, so with no `failed` the nearest boundary
 * outside takes it. A failure is not kept: trying again, or coming back
 * to the route, calls `load` again.
 */
export function loadingScreen(options: LoadedScreenOptions): LoadingScreen {
  const { path, pending, failed } = options;
  let screen: ComponentType | null = null;
  let loading: Promise<ComponentType> | null = null;

  const load = (): Promise<ComponentType> =>
    (loading ??= new Promise<LoadedScreen>(resolve => resolve(options.load()))
      .then(loaded => {
        const found = typeof loaded === 'function' ? loaded : loaded?.default;
        if (typeof found !== 'function') {
          throw new Error(
            '`load` gave no component. Give the module a default export, or pick the screen: ' +
              "`load: () => import('./Orders').then(module => module.Orders)`."
          );
        }
        return (screen = found);
      })
      .catch((error: unknown) => {
        loading = null;
        throw new Error(
          `The screen of route '${path}' did not load: ${error instanceof Error ? error.message : String(error)}`,
          { cause: error }
        );
      }));

  function RouteScreen(inputs: Inputs<OutletProps>): UiChild {
    const draw = (component: ComponentType): UiChild =>
      createComponent(component as never, { outlet: inputs.outlet } as never, 'screen');
    // Asked again by each subscriber, which is what a boundary's retry is.
    const content: Observable<UiChild> = defer(() =>
      screen !== null
        ? of(draw(screen))
        : from(load()).pipe(
            map(draw),
            startWith(
              pending === undefined
                ? ([] as unknown as UiChild)
                : createComponent(pending as never, undefined as never, 'pending')
            )
          )
    );
    if (failed === undefined) {
      return content as unknown as UiChild;
    }
    return createComponent(ErrorBoundary, {
      fallback: failed,
      children: { type: UiNodeType.Fragment, props: {}, children: [content] } satisfies UiElement
    });
  }

  return {
    component: RouteScreen,
    preload: () =>
      load().then(
        () => {},
        () => {}
      )
  };
}
