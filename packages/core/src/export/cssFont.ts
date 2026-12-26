import type { VectorTextStyle } from './VectorScene';

export type ParsedFont = Pick<
  VectorTextStyle,
  'family' | 'size' | 'weight' | 'slant' | 'smallCaps' | 'tabular' | 'font'
>;

/**
 * A canvas font string, back in the parts `buildFontString` made it of:
 * slant, variant, weight, size, families.
 *
 * Two names in the family list are the runtime's own and mean nothing in
 * a file (`FontStacks.ts`): the family that exists nowhere, which makes a
 * string new once a face has loaded, and a family's twin with tabular
 * figures on, which a file asks for by the feature.
 */
export function parseFont(font: string): ParsedFont {
  const known = parsed.get(font);
  if (known !== undefined) {
    return known;
  }
  const match = /^(.*?)([\d.]+)px\s+(.*)$/.exec(font);
  const before = (match?.[1] ?? '').trim().split(/\s+/).filter(Boolean);
  const families = splitFamilies(match?.[3] ?? 'sans-serif');
  const weights = before.filter(word => /^(\d+|bold|bolder|lighter|normal)$/.test(word));
  const result: ParsedFont = {
    font,
    size: Number(match?.[2] ?? 10),
    slant: before.find(word => word === 'italic' || word === 'oblique') ?? 'normal',
    smallCaps: before.includes('small-caps'),
    weight: weights.at(-1) ?? 'normal',
    tabular: families.some(isTwin),
    family: families.filter(name => !isTwin(name) && !/^gesso-reload-\d+$/.test(name)).join(', ')
  };
  if (parsed.size > 1024) {
    parsed.clear();
  }
  parsed.set(font, result);
  return result;
}

const parsed = new Map<string, ParsedFont>();

const isTwin = (name: string): boolean => /gesso-tnum["']?$/.test(name);

/** A CSS family list, at the commas outside its quotes. */
export function splitFamilies(list: string): string[] {
  return (list.match(/(?:"[^"]*"|'[^']*'|[^,"'])+/g) ?? []).map(name => name.trim()).filter(name => name.length > 0);
}
