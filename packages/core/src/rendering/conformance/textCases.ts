/**
 * Where Chrome draws a line of text placed at a fraction of a pixel: the
 * cases `scripts/gen-baseline-fixtures.ts` draws in headless Chrome, and the
 * shape of what it records for each (`textExpected.json`).
 *
 * Chrome lays a line out at a fraction of a pixel and draws its glyphs
 * on a baseline on a whole device pixel, the nearest: the phone search
 * placeholder whose baseline layout put at 89.6 is drawn at 90. Each
 * case is a line of "H" in Arial, whose stems stand on the baseline.
 */
export interface TextCase {
  readonly name: string;
  readonly top: number;
  readonly fontSize: number;
  readonly lineHeight: number;
}

/** A line's top from 10 to 11 in tenths, at two sizes: every side of a half pixel, at device pixel ratios 1 and 2. */
export const textCases: readonly TextCase[] = [
  ...Array.from({ length: 11 }, (_, at) => ({ name: `16-${at}`, top: 10 + at / 10, fontSize: 16, lineHeight: 20 })),
  ...[0.13, 0.37, 0.62, 0.88].map((part, at) => ({ name: `13-${at}`, top: 40 + part, fontSize: 13, lineHeight: 18 })),
  // Other sizes, for how thick a decoration is and how far from the baseline: more sizes, one fraction each.
  ...[10, 12, 20, 24, 32, 48].map((fontSize, at) => ({
    name: `${fontSize}-x`,
    top: 70 + (at * 0.17 + 0.05),
    fontSize,
    lineHeight: Math.round(fontSize * 1.25)
  }))
];

/** Where Chrome draws a line of a decoration, at one ratio: its top device pixel row and its thickness in device pixels. */
export interface TextDecorationLine {
  readonly top: number;
  readonly thickness: number;
}

/** For one case at one ratio: the baseline as layout placed it, in CSS pixels, and the device pixel row the glyphs stand on. */
export interface TextBaseline {
  readonly baseline: number;
  readonly row: number;
  readonly underline: TextDecorationLine;
  readonly lineThrough: TextDecorationLine;
}

export interface TextFixtures {
  readonly chrome: string;
  readonly ratios: Readonly<Record<string, Readonly<Record<string, TextBaseline>>>>;
}
