import {
  colorToHex,
  springCurve,
  type UiBoxShadow,
  type UiColor,
  type UiMotion,
  type UiSpringSpec,
  type UiTheme
} from 'gesso-core';
import { easingCss } from 'gesso-core/internal';

/**
 * A theme, as the design tokens an agent designs with.
 *
 * An agent writing a screen should say `backgroundColor="surface"` and
 * `borderRadius="medium"`, not `#f9fafb` and `8`: the names follow the
 * theme into dark mode, high contrast and a rebrand, and the numbers do
 * not. It can only say the names if it is told what they are, and a
 * theme's palette and scales are values in the running application,
 * which no reading of the source can give. So the page tells it.
 *
 * Colours are hex, because that is what a designer reads and what an
 * agent writes when it has to. The text names the props each group
 * feeds, so the agent learns the spelling along with the values.
 */

/** The theme as plain data: what `tokens_view` returns as structured content. */
export interface ThemeTokens {
  readonly colors: Readonly<Record<string, string>>;
  readonly typography: Readonly<Record<string, TextStyleToken>>;
  readonly spacing: Readonly<Record<string, number>>;
  readonly shapes: Readonly<Record<string, unknown>>;
  readonly shadows: Readonly<Record<string, string>>;
  readonly density: string;
  readonly contrast: string;
  /** What an inch and a rem are worth in pixels: every other length here is pixels. */
  readonly units: { readonly pixelsPerInch: number; readonly rootFontSize: number };
  /** Token groups the application or a library added, by the name each was declared with. */
  readonly extensions: Readonly<Record<string, unknown>>;
  /** The motion vocabulary, when the host reports it. */
  readonly motion?: MotionTokens;
}

/** The motion's names and what each is: what `motion()`, `transition` and `animateLayout` take. */
export interface MotionTokens {
  /** Milliseconds. */
  readonly durations: Readonly<Record<string, number>>;
  /** As CSS: `cubic-bezier(0.2, 0, 0, 1)`; `custom` for a curve CSS cannot name. */
  readonly easings: Readonly<Record<string, string>>;
  /** The spring, how long it takes to come to rest, and that move as a CSS `linear()` curve. */
  readonly springs: Readonly<Record<string, UiSpringSpec & { readonly settleMs: number; readonly css: string }>>;
}

export function motionTokens(motion: UiMotion): MotionTokens {
  const springs: Record<string, MotionTokens['springs'][string]> = {};
  for (const [name, spec] of Object.entries(motion.springs) as [string, UiSpringSpec][]) {
    const curve = springCurve(spec);
    springs[name] = { ...spec, settleMs: curve.durationMs, css: curve.css };
  }
  return {
    durations: { ...motion.durations },
    easings: Object.fromEntries(
      Object.entries(motion.easings).map(([name, easing]) => [name, easingCss(easing) ?? 'custom'])
    ),
    springs
  };
}

export interface TextStyleToken {
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly fontWeight: string | number;
  readonly lineHeight: number;
  readonly letterSpacing: number;
}

export function themeTokens(theme: UiTheme): ThemeTokens {
  const typography: Record<string, TextStyleToken> = {};
  for (const [role, style] of Object.entries(theme.typography)) {
    typography[role] = {
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      lineHeight: style.lineHeight,
      letterSpacing: style.letterSpacing
    };
  }
  const shadows: Record<string, string> = {};
  for (const [name, layers] of Object.entries(theme.shadows)) {
    shadows[name] = (layers as readonly UiBoxShadow[]).map(formatShadow).join(', ') || 'none';
  }
  const extensions: Record<string, unknown> = {};
  for (const [key, group] of theme.extensions ?? []) {
    extensions[key.description ?? 'extension'] = plain(group);
  }
  return {
    colors: Object.fromEntries(Object.entries(theme.colors).map(([name, color]) => [name, hex(color)])),
    typography,
    spacing: { ...theme.spacing },
    shapes: plain(theme.shapes) as Record<string, unknown>,
    shadows,
    density: theme.density,
    contrast: theme.contrast,
    units: { pixelsPerInch: theme.units.pixelsPerInch, rootFontSize: theme.units.rootFontSize },
    extensions
  };
}

/**
 * The tokens as text, a few lines per group, for an agent to read.
 * `which` says which theme they are: "The theme in force at the
 * application's outermost content".
 */
export function formatThemeTokens(tokens: ThemeTokens, which: string): string {
  const lines = [
    `${which}. Write these names rather than their values, so a screen follows the theme ` +
      'into dark mode, high contrast and a rebrand.',
    '',
    'colors: any color prop takes the name (backgroundColor="surface", color="primary").'
  ];
  for (const [name, value] of Object.entries(tokens.colors)) {
    lines.push(`  ${name} ${value}`);
  }
  lines.push('', 'typography: the textStyle prop takes the role (textStyle="title"). family size/line-height weight');
  for (const [role, style] of Object.entries(tokens.typography)) {
    lines.push(`  ${role} ${style.fontFamily} ${style.fontSize}/${style.lineHeight} ${style.fontWeight}`);
  }
  lines.push(
    '',
    'shapes: borderRadius takes the name (borderRadius="medium").',
    `  ${inline(tokens.shapes)}`,
    '',
    'spacing: the scale, in pixels, for gap, padding and margin.',
    `  ${inline(tokens.spacing)}`,
    '',
    'shadows:'
  );
  for (const [name, value] of Object.entries(tokens.shadows)) {
    lines.push(`  ${name} ${value}`);
  }
  lines.push('', `density ${tokens.density}, contrast ${tokens.contrast}`);
  const { pixelsPerInch, rootFontSize } = tokens.units;
  lines.push(
    '',
    `units: every length above is pixels. 1in = ${pixelsPerInch}px, 1pt = ${round(pixelsPerInch / 72)}px, ` +
      `1mm = ${round(pixelsPerInch / 25.4)}px, 1rem = ${rootFontSize}px. To write one in these units, ` +
      "convert with the theme's: const { rem, inch, pt, mm } = lengths(theme.units) from gesso-core."
  );
  if (tokens.motion !== undefined) {
    const { durations, easings, springs } = tokens.motion;
    lines.push(
      '',
      "motion: motion(), transition and animateLayout take the names (duration: 'normal', easing: 'decelerate', " +
        "spring: 'snappy'). A spring has no duration of its own: it settles in about settleMs.",
      `  durations (ms): ${inline(durations)}`,
      '  easings:'
    );
    for (const [name, css] of Object.entries(easings)) {
      lines.push(`    ${name} ${css}`);
    }
    lines.push('  springs: stiffness/damping/mass, settles in');
    for (const [name, spring] of Object.entries(springs)) {
      lines.push(`    ${name} ${spring.stiffness}/${spring.damping}/${spring.mass}, ${spring.settleMs} ms`);
    }
  }
  const extensions = Object.entries(tokens.extensions);
  if (extensions.length > 0) {
    lines.push('', 'extensions: token groups the application added.');
    for (const [name, group] of extensions) {
      lines.push(`  ${name} ${JSON.stringify(group)}`);
    }
  }
  return lines.join('\n');
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function inline(record: Readonly<Record<string, unknown>>): string {
  return Object.entries(record)
    .map(([name, value]) => `${name} ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
    .join(', ');
}

function formatShadow(shadow: UiBoxShadow): string {
  const color = typeof shadow.color === 'string' ? shadow.color : hex(shadow.color);
  const parts = [shadow.offsetX, shadow.offsetY, shadow.blurRadius, shadow.spreadRadius].join(' ');
  return `${shadow.inset === true ? 'inset ' : ''}${parts} ${color}`;
}

function isColor(value: unknown): value is UiColor {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const color = value as Partial<UiColor>;
  return (
    Object.keys(value).length === 4 &&
    typeof color.r === 'number' &&
    typeof color.g === 'number' &&
    typeof color.b === 'number' &&
    typeof color.a === 'number'
  );
}

function hex(color: UiColor): string {
  return colorToHex(color);
}

/** A token group as JSON can hold it: colours as hex, and nothing that is not data. */
function plain(value: unknown): unknown {
  if (isColor(value)) {
    return hex(value);
  }
  if (Array.isArray(value)) {
    return value.map(plain);
  }
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (typeof entry !== 'function') {
        out[key] = plain(entry);
      }
    }
    return out;
  }
  return value;
}

/** What `tokens_view`'s `find` asks for: the token for a value read off the app or a CSS file. */
export interface TokenQuery {
  readonly fontFamily?: string;
  readonly fontSize?: number;
  readonly fontWeight?: string | number;
  /** Pixels, or a multiple of the size when under 4 (CSS's `line-height: 1.2`). */
  readonly lineHeight?: number;
  /** Any CSS hex: #e53935, #fff. */
  readonly color?: string;
  readonly spacing?: number;
  readonly radius?: number;
  /** Milliseconds, as a CSS `transition` or an animation library writes one: 250. */
  readonly duration?: number;
}

/** How many near tokens are named when none is the value. */
const NEAREST = 3;

/**
 * The theme's tokens for values, each exact when one is, else the
 * nearest few with what differs: nothing answered "Poppins 12/400 at
 * 1.2: which text style?", so styles were added by hand that the theme
 * already had.
 */
export function findTokens(tokens: ThemeTokens, query: TokenQuery): string[] {
  const lines: string[] = [];
  const typed = [query.fontFamily, query.fontSize, query.fontWeight, query.lineHeight].some(each => each !== undefined);
  if (typed) {
    lines.push(...findType(tokens, query));
  }
  if (query.color !== undefined) {
    lines.push(...findColor(tokens, query.color));
  }
  if (query.spacing !== undefined) {
    lines.push(...findNumber('spacing', tokens.spacing, query.spacing));
  }
  if (query.radius !== undefined) {
    const radii = Object.fromEntries(
      Object.entries(tokens.shapes).filter((entry): entry is [string, number] => typeof entry[1] === 'number')
    );
    lines.push(...findNumber('borderRadius', radii, query.radius));
  }
  if (query.duration !== undefined) {
    lines.push(
      ...(tokens.motion === undefined
        ? ['duration: this application does not report its motion.']
        : findNumber('duration', tokens.motion.durations, query.duration))
    );
  }
  return lines.length === 0
    ? ['Give a fontFamily, fontSize, fontWeight, lineHeight, color, spacing, radius or duration to find.']
    : lines;
}

function family(value: string): string {
  return (value.split(',')[0] ?? '')
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .toLowerCase();
}

function findType(tokens: ThemeTokens, query: TokenQuery): string[] {
  const scored = Object.entries(tokens.typography).map(([role, style]) => {
    const differs: string[] = [];
    if (query.fontFamily !== undefined && family(query.fontFamily) !== family(style.fontFamily)) {
      differs.push(`family ${style.fontFamily}`);
    }
    if (query.fontSize !== undefined && query.fontSize !== style.fontSize) {
      differs.push(`size ${style.fontSize}`);
    }
    if (query.fontWeight !== undefined && String(query.fontWeight) !== String(style.fontWeight)) {
      differs.push(`weight ${style.fontWeight}`);
    }
    if (query.lineHeight !== undefined) {
      const size = query.fontSize ?? style.fontSize;
      const wanted = query.lineHeight < 4 ? query.lineHeight * size : query.lineHeight;
      if (Math.abs(wanted - style.lineHeight) > 0.5) {
        differs.push(`line height ${style.lineHeight}, not ${round(wanted)}`);
      }
    }
    return { role, style, differs };
  });
  const said = (each: (typeof scored)[number]) =>
    `  ${each.role} ${each.style.fontFamily} ${each.style.fontSize}/${each.style.lineHeight} ${each.style.fontWeight}${each.differs.length === 0 ? '' : `: ${each.differs.join(', ')}`}`;
  const exact = scored.filter(each => each.differs.length === 0);
  if (exact.length > 0) {
    return [
      `Type: textStyle="${exact[0]!.role}"${
        exact.length > 1
          ? ` (also ${exact
              .slice(1)
              .map(each => each.role)
              .join(', ')})`
          : ''
      }.`,
      ...exact.map(said)
    ];
  }
  const nearest = [...scored].sort((a, b) => a.differs.length - b.differs.length).slice(0, NEAREST);
  return ['Type: no text style is all of that. The nearest:', ...nearest.map(said)];
}

function rgbOf(value: string): [number, number, number] | null {
  const digits = value.trim().replace(/^#/, '').toLowerCase();
  const full =
    digits.length === 3 || digits.length === 4
      ? digits
          .slice(0, 3)
          .split('')
          .map(each => each + each)
          .join('')
      : digits.slice(0, 6);
  return /^[0-9a-f]{6}$/.test(full)
    ? ([0, 2, 4].map(at => parseInt(full.slice(at, at + 2), 16)) as [number, number, number])
    : null;
}

function findColor(tokens: ThemeTokens, value: string): string[] {
  const wanted = rgbOf(value);
  if (wanted === null) {
    return [`Colour: ${value} is not a hex colour (#e53935).`];
  }
  const scored = Object.entries(tokens.colors)
    .map(([name, hexValue]) => {
      const rgb = rgbOf(hexValue);
      return {
        name,
        hexValue,
        off: rgb === null ? Infinity : Math.hypot(rgb[0] - wanted[0], rgb[1] - wanted[1], rgb[2] - wanted[2])
      };
    })
    .sort((a, b) => a.off - b.off);
  const exact = scored.filter(each => each.off < 1);
  if (exact.length > 0) {
    return [`Colour: ${exact.map(each => `"${each.name}"`).join(', ')} ${exact[0]!.hexValue}.`];
  }
  return [
    `Colour: no theme colour is ${value}. The nearest: ${scored
      .slice(0, NEAREST)
      .map(each => `${each.name} ${each.hexValue}`)
      .join(', ')}.`
  ];
}

function findNumber(prop: string, scale: Readonly<Record<string, number>>, value: number): string[] {
  const entries = Object.entries(scale).sort((a, b) => Math.abs(a[1] - value) - Math.abs(b[1] - value));
  const exact = entries.filter(([, each]) => each === value);
  if (exact.length > 0) {
    return [`${prop} ${value}: ${exact.map(([name]) => `"${name}"`).join(', ')}.`];
  }
  return [
    `${prop} ${value}: not on the scale. The nearest: ${entries
      .slice(0, NEAREST)
      .map(([name, each]) => `${name} ${each}`)
      .join(', ')}.`
  ];
}
