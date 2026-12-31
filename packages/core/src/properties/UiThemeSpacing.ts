import type { UiEnvironment } from '../environment/UiEnvironment';
import { UiEnvironmentKeys } from '../environment/UiEnvironmentKeys';
import { spacingEqual } from '../environment/UiSpacing';
import type { UiTheme } from '../environment/UiTheme';
import type { UiNode } from '../graph/UiNode';

/** The properties that take a step of the theme's spacing scale by its name. */
const SPACED = [
  'gap',
  'rowGap',
  'columnGap',
  'padding',
  'paddingX',
  'paddingY',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'paddingStart',
  'paddingEnd',
  'margin',
  'marginX',
  'marginY',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'marginStart',
  'marginEnd'
] as const;

/**
 * The pixels a space is: a number as it is, and a step's name
 * (`'medium'`) as the scale the node inherits has it. Undefined for
 * anything else; a margin's `auto` and percentages are the layout's.
 *
 * Decided against the scale the node actually has, as
 * `resolveBorderRadiusValue` does, so a step a theme added resolves too.
 * A name the scale does not carry is no space, with a warning once a
 * name.
 *
 * Unlike a radius, a space is read in the layout pass. A number costs
 * what it did, one `typeof`; only a name looks the theme up, and only a
 * node that names a step is laid out again when the scale changes
 * (`respacedBy`).
 */
export function resolveSpacingValue(node: UiNode, value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  return spacingIn(
    node.environment !== null ? node.environment.get(UiEnvironmentKeys.theme) : UiEnvironmentKeys.theme.defaultValue,
    value
  );
}

/** `resolveSpacingValue` against a theme already in hand. */
export function spacingIn(theme: UiTheme, value: unknown): number | undefined {
  if (typeof value !== 'string') {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  }
  const scale = theme.spacing as unknown as Readonly<Record<string, number | undefined>>;
  const named = Object.prototype.hasOwnProperty.call(scale, value) ? scale[value] : undefined;
  // A margin's `auto` is the layout's to work out, not a misspelled step.
  if (named === undefined && value !== 'auto') {
    warnUnknownStep(value);
  }
  return named;
}

/** Whether any of a node's spaces is a step's name, so its layout reads the theme. */
export function namesSpacing(props: ReadonlyMap<string, unknown>): boolean {
  for (const name of SPACED) {
    if (typeof props.get(name) === 'string') {
      return true;
    }
  }
  return false;
}

/** Whether two environments' themes have another spacing scale, so what names a step has to be laid out again. */
export function respacedBy(from: UiEnvironment, to: UiEnvironment): boolean {
  const before = from.get(UiEnvironmentKeys.theme);
  const after = to.get(UiEnvironmentKeys.theme);
  return before !== after && !spacingEqual(before.spacing, after.spacing);
}

const warned = new Set<string>();

function warnUnknownStep(name: string): void {
  if (warned.has(name)) {
    return;
  }
  warned.add(name);
  console.warn(`Gesso: the spacing '${name}' is not a step of the theme's spacing scale, so it takes no space.`);
}
