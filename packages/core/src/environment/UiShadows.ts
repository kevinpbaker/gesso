import type { UiBoxShadow } from '../properties/UiBoxShadow';
import { boxShadowArraysEqual } from '../properties/UiBoxShadow';

/**
 * A renderer-independent shadow scale.
 *
 * Each value is an array of shadows so layered shadows can be
 * expressed. Renderers translate these into native shadow drawing
 * operations.
 */
export interface UiShadows {
  readonly none: readonly UiBoxShadow[];
  readonly extraSmall: readonly UiBoxShadow[];
  readonly small: readonly UiBoxShadow[];
  readonly medium: readonly UiBoxShadow[];
  readonly large: readonly UiBoxShadow[];
  readonly extraLarge: readonly UiBoxShadow[];
}

export const defaultShadows: UiShadows = {
  none: [],
  extraSmall: [],
  small: [],
  medium: [],
  large: [],
  extraLarge: []
} as const;

/**
 * Shadows an application adds to the scale, declared by merging, as
 * `UiShapeExtensions` adds a radius:
 *
 *   declare module 'gesso-core' {
 *     interface UiShadowExtensions {
 *       readonly toast: unknown;
 *     }
 *   }
 *
 * The value type is not used, only the key. Declaring one makes
 * `boxShadows="toast"` legal and a misspelling a compile error.
 */
export interface UiShadowExtensions {}

/**
 * A shadow scale as a theme carries it: every stock size, and each
 * shadow an application declared through `UiShadowExtensions`,
 * optional for the reason `UiThemeTypography`'s roles are.
 */
export type UiThemeShadows = UiShadows & { readonly [K in keyof UiShadowExtensions]?: readonly UiBoxShadow[] };

/**
 * Compares two shadow scales for equality: every shadow either has, an
 * application's own included.
 */
export function shadowsEqual(a: UiShadows, b: UiShadows): boolean {
  if (a === b) {
    return true;
  }
  const left = a as unknown as Readonly<Record<string, readonly UiBoxShadow[]>>;
  const right = b as unknown as Readonly<Record<string, readonly UiBoxShadow[] | undefined>>;
  const names = Object.keys(left);
  return (
    names.length === Object.keys(right).length &&
    names.every(name => right[name] !== undefined && boxShadowArraysEqual(left[name]!, right[name]))
  );
}
