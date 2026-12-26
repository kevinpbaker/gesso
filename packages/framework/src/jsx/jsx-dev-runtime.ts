import { type UiSourceLocation } from 'gesso-core';
import { watchSlowTasksInDevelopment } from 'gesso-core/internal';
import { jsxDEV as elementWithSource, type JSX } from './jsx-runtime';

/**
 * Vite and esbuild import `jsxDEV` from `<source>/jsx-dev-runtime` in
 * development. It is the same runtime.
 */
export { jsx, jsxs, Fragment, type JSX } from './jsx-runtime';

let development = false;

/**
 * `jsx`, with where the element was written. Calling it is also how
 * Gesso knows it runs a development build: a production build compiles
 * against `jsx-runtime` and never calls it. So the first call is where
 * the render worker starts naming the tasks that run long
 * (`watchSlowTasks`), which a production build pays nothing for. In the
 * function and not at module scope, because the package says it has no
 * side effects and a bundler may skip a module whose exports it can
 * take from another.
 */
export function jsxDEV(
  type: JSX.ElementType,
  props: Parameters<typeof elementWithSource>[1],
  key?: string | number,
  isStaticChildren?: boolean,
  source?: UiSourceLocation
): JSX.Element {
  if (!development) {
    development = true;
    watchSlowTasksInDevelopment();
  }
  return elementWithSource(type, props, key, isStaticChildren, source);
}
