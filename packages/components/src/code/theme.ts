import { defineThemeExtension, type UiThemeExtension } from 'gesso-core';

import type { CodeTokenKind } from './language';

/**
 * How a code editor is drawn: its font, and the colour of each kind of
 * run, for a light ground and a dark one.
 *
 * Both sets are chosen, not one flipped into the other, and each colour
 * reads at 4.5:1 or better on Gesso's own `controlBackground`. On a theme
 * of an application's own the editor raises whichever does not reach that
 * there, or 7:1 at high contrast, so a palette cannot make code
 * unreadable. The rest (the text, the ground, the selection, the line
 * numbers) are palette names, and follow the theme as everything does.
 */
export interface CodeTokens {
  readonly fontFamily: string;
  readonly fontSize: number;
  /** A row's height over the font size. */
  readonly lineHeight: number;
  readonly light: Readonly<Record<CodeTokenKind, string>>;
  readonly dark: Readonly<Record<CodeTokenKind, string>>;
}

export const codeTokens: UiThemeExtension<CodeTokens> = defineThemeExtension<CodeTokens>({
  name: 'gesso.code',
  defaults: {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
    fontSize: 13,
    lineHeight: 1.55,
    light: {
      keyword: '#8b2fb8',
      string: '#1f6f3d',
      number: '#0f5fb0',
      comment: '#64707d',
      type: '#93520a',
      function: '#2356c5',
      property: '#0c6470',
      constant: '#0f5fb0',
      tag: '#b02a4a',
      punctuation: '#57606a',
      invalid: '#c0221f'
    },
    dark: {
      keyword: '#cfa5ff',
      string: '#93d3a2',
      number: '#8cc8ff',
      comment: '#94a0ad',
      type: '#f0bb78',
      function: '#8fb6ff',
      property: '#7fd6df',
      constant: '#8cc8ff',
      tag: '#ff9eb0',
      punctuation: '#aab4bf',
      invalid: '#ff8f88'
    }
  },
  equals: (a, b) =>
    a === b ||
    (a.fontFamily === b.fontFamily &&
      a.fontSize === b.fontSize &&
      a.lineHeight === b.lineHeight &&
      sameColours(a.light, b.light) &&
      sameColours(a.dark, b.dark))
});

function sameColours(a: CodeTokens['light'], b: CodeTokens['light']): boolean {
  return a === b || (Object.keys(a) as CodeTokenKind[]).every(kind => a[kind] === b[kind]);
}
