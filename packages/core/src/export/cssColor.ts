import type { VectorColor } from './VectorScene';

const CLEAR: VectorColor = { kind: 'color', r: 0, g: 0, b: 0, a: 0 };

/**
 * A colour as the renderers write one: `#rgb`, `#rrggbb`, `#rrggbbaa`,
 * `rgb()` or `rgba()` (`colorToCss`, and the few literals in the
 * renderer). Anything else, `transparent` among it, draws nothing.
 */
export function parseCssColor(css: string): VectorColor {
  const known = parsed.get(css);
  if (known !== undefined) {
    return known;
  }
  const color = parse(css);
  if (parsed.size > 4096) {
    parsed.clear();
  }
  parsed.set(css, color);
  return color;
}

/** A drawing names the same dozen colours over and over. */
const parsed = new Map<string, VectorColor>();

function parse(css: string): VectorColor {
  const hex = /^#([0-9a-f]{3,8})$/i.exec(css.trim())?.[1];
  if (hex !== undefined) {
    const wide = hex.length <= 4 ? [...hex].map(digit => digit + digit).join('') : hex;
    const channel = (at: number): number => parseInt(wide.slice(at, at + 2), 16);
    return {
      kind: 'color',
      r: channel(0),
      g: channel(2),
      b: channel(4),
      a: wide.length === 8 ? channel(6) / 255 : 1
    };
  }
  const parts = /^rgba?\(([^)]*)\)$/i
    .exec(css.trim())?.[1]
    ?.split(/[\s,/]+/)
    .filter(Boolean);
  if (parts === undefined || parts.length < 3) {
    return CLEAR;
  }
  const [r, g, b, a = 1] = parts.map(Number) as [number, number, number, number?];
  return [r, g, b, a].every(Number.isFinite) ? { kind: 'color', r, g, b, a } : CLEAR;
}
