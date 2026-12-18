import { describe, expect, it } from 'vitest';

import { darkTheme, lightTheme, type UiTheme } from 'gesso-core';

import { designedTheme, designedThemeProblem, type DesignThemes } from './designedTheme';

const tinted = (theme: UiTheme, name: string): UiTheme => ({ ...theme, name }) as UiTheme;
const paper = tinted(lightTheme, 'paper');
const paperDark = tinted(darkTheme, 'paperDark');
const ink = tinted(lightTheme, 'ink');
const themes: DesignThemes = {
  light: paper,
  dark: paperDark,
  drawn: 'Paper',
  named: { Paper: { light: paper, dark: paperDark }, Ink: { light: ink } }
};
const app = () => lightTheme;

describe('a design theme asked for by name', () => {
  it('draws a named theme on its light side, or the side asked, in any case', () => {
    expect(designedTheme('Ink', themes, app)).toEqual({
      theme: ink,
      name: 'Ink light',
      scheme: 'light'
    });
    expect(designedTheme('paper dark', themes, app)).toEqual({
      theme: paperDark,
      name: 'Paper dark',
      scheme: 'dark'
    });
  });

  it("draws Gesso's dark for a named theme with no dark side", () => {
    expect(designedTheme('Ink dark', themes, app).theme).toBe(darkTheme);
  });

  it('says light and dark with the name of the theme they belong to', () => {
    expect(designedTheme(undefined, themes, app)).toEqual({
      theme: paper,
      name: 'Paper light',
      scheme: 'light'
    });
    expect(designedTheme('dark', themes, app).name).toBe('Paper dark');
    expect(designedTheme('app', themes, app)).toEqual({
      theme: lightTheme,
      name: 'app',
      scheme: 'app'
    });
  });

  it('names the themes there are when asked for one there is not', () => {
    expect(designedThemeProblem('Ocean', themes)).toContain('"Paper", "Ink"');
    expect(designedThemeProblem('Ink dark', themes)).toBeNull();
    expect(designedThemeProblem('Ocean', {})).toContain('"light", "dark" or "app"');
    expect(designedThemeProblem(undefined, {})).toBeNull();
  });
});
