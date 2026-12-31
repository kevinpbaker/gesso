import { describe, expect, it } from 'vitest';

import {
  Button,
  Column,
  colorToHex,
  darkColors,
  darkTheme,
  defineMotion,
  lightTheme,
  rgb8,
  type UiTheme
} from 'gesso-core';
import { mountRuntime } from '../app/RuntimeTestUtils';
import { resultText } from './AgentSurface';
import type { DesignThemes } from './designedTheme';
import { findTokens, motionTokens, type ThemeTokens } from './tokens';
import { uiSurface, type UiHost } from './ui';

/**
 * `tokens_view` on a real runtime: the theme the screen is drawn with,
 * read where the application set it and where a part of the screen
 * set its own.
 */

const orange = rgb8(255, 85, 0);
const brand: UiTheme = {
  ...lightTheme,
  colors: { ...lightTheme.colors, primary: orange }
};

function screen(withTheme = true, designThemes?: () => DesignThemes) {
  // The application's theme sits on a wrapper below the runtime's own
  // root, as an application's usually does, and one panel is dark.
  const mounted = mountRuntime(
    Column(
      { theme: brand },
      Column(Button({ text: 'Save' }), Column({ theme: darkTheme }, Button({ text: 'In the dark' })))
    )
  );
  mounted.frame(0);
  const host: UiHost = {
    semanticsTree: () => mounted.runtime.semanticsTree(),
    focusedNodeId: () => mounted.runtime.focusedNodeId(),
    applySemanticsAction: action => mounted.runtime.applySemanticsAction(action),
    key: () => {},
    flush: () => mounted.frame(),
    ...(withTheme
      ? {
          theme: (at?: string) => mounted.runtime.themeAt(at),
          motion: (at?: string) => mounted.runtime.motionAt(at)
        }
      : {}),
    ...(designThemes === undefined ? {} : { designThemes })
  };
  return uiSurface(() => host, { quietMs: 1, settleMs: 100 });
}

describe('tokens_view', () => {
  it('refuses a theme it has no such name for, rather than draw another and say it drew that name', async () => {
    const result = await screen().call('tokens_view', { theme: '1280' });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe(
      'tokens_view takes theme "light", "dark" or "app", not "1280". Leave it out for the one being designed in.'
    );
  });

  it('refuses a find that is text, rather than pass it over and give the whole theme', async () => {
    const result = await screen().call('tokens_view', { find: '#2C4058' });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe(
      'tokens_view: input.find must be an object, not string "#2C4058". ' +
        'Its fields are fontFamily, fontSize, fontWeight, lineHeight, color, spacing, radius, duration. Say what the value is: ' +
        '{"find": {"color": "#e53935"}}, {"find": {"fontSize": 14}}, {"find": {"radius": 8}}.'
    );
    // JSON written as text is read as what it says, as every tool's arguments are.
    expect((await screen().call('tokens_view', { find: '{"radius": 8}' })).structuredContent).toEqual({
      found: ['borderRadius 8: "medium".']
    });
  });

  it('answers a call over MCP in words alone', async () => {
    const result = await screen().call('tokens_view', {}, { data: false });
    expect(result.structuredContent).toBeUndefined();
    expect(resultText(result)).toContain('typography:');
  });

  it("reads the theme the application's content is drawn with, by name and value", async () => {
    const result = await screen().call('tokens_view', {});
    const tokens = result.structuredContent as unknown as ThemeTokens;

    expect(result.isError).toBe(false);
    expect(tokens.colors.primary).toBe(colorToHex(orange));
    expect(tokens.typography.title?.fontSize).toBe(lightTheme.typography.title.fontSize);
    expect(tokens.shapes.medium).toBe(8);
    expect(resultText(result)).toContain("The theme in force at the application's outermost content.");
    expect(resultText(result)).toContain(`  primary ${colorToHex(orange)}`);
    expect(resultText(result)).toContain('borderRadius takes the name');
    expect(tokens.units).toEqual({ pixelsPerInch: 96, rootFontSize: 16 });
    expect(resultText(result)).toContain('1in = 96px, 1pt = 1.333px, 1mm = 3.78px, 1rem = 16px');
  });

  it('reads the theme where a control is, when part of the screen has its own', async () => {
    const result = await screen().call('tokens_view', {
      role: 'button',
      name: 'In the dark'
    });
    const tokens = result.structuredContent as unknown as ThemeTokens;

    expect(result.isError).toBe(false);
    expect(tokens.colors.background).toBe(colorToHex(darkColors.background));
    expect(resultText(result)).toContain('The theme in force at button "In the dark".');
  });

  it('reads the theme being designed in, where the application designs in themes of its own', async () => {
    // A design editor: drawn in its own theme, designing a project in another.
    const project: UiTheme = {
      ...lightTheme,
      colors: { ...lightTheme.colors, primary: rgb8(0, 128, 96) }
    };
    const projectDark: UiTheme = {
      ...darkTheme,
      colors: { ...darkTheme.colors, primary: rgb8(0, 200, 150) }
    };
    const surface = screen(true, () => ({ light: project, dark: projectDark }));

    const light = await surface.call('tokens_view', {});
    const dark = await surface.call('tokens_view', { theme: 'dark' });
    const own = await surface.call('tokens_view', { theme: 'app' });

    expect((light.structuredContent as unknown as ThemeTokens).colors.primary).toBe(colorToHex(rgb8(0, 128, 96)));
    expect(resultText(light)).toContain('The light theme being designed in. Write these names');
    expect((dark.structuredContent as unknown as ThemeTokens).colors.primary).toBe(colorToHex(rgb8(0, 200, 150)));
    expect((own.structuredContent as unknown as ThemeTokens).colors.primary).toBe(colorToHex(orange));
  });

  it('reads the motion: durations, curves as CSS, and each spring with how long it takes to settle', async () => {
    const result = await screen().call('tokens_view', {});
    const { motion } = result.structuredContent as unknown as ThemeTokens;

    expect(motion?.durations.normal).toBe(200);
    expect(motion?.easings.standard).toBe('cubic-bezier(0.2, 0, 0, 1)');
    expect(motion?.springs.snappy).toMatchObject({
      stiffness: 220,
      damping: 24,
      mass: 1
    });
    expect(motion?.springs.snappy?.settleMs).toBeGreaterThan(200);
    expect(motion?.springs.snappy?.css).toMatch(/^linear\(0, .*, 1\)$/);
    expect(resultText(result)).toContain('motion: motion(), transition and animateLayout take the names');
    expect(resultText(result)).toMatch(/ {4}snappy 220\/24\/1, \d+ ms/);
  });

  it('reads the motion being designed in, where the application designs in a vocabulary of its own', async () => {
    const motion = defineMotion({ durations: { fast: 140 } });
    const result = await screen(true, () => ({
      light: lightTheme,
      motion
    })).call('tokens_view', {});
    expect((result.structuredContent as unknown as ThemeTokens).motion?.durations.fast).toBe(140);
  });

  it('says so when the control named is not on the screen', async () => {
    const result = await screen().call('tokens_view', {
      role: 'button',
      name: 'Nowhere'
    });
    expect(result.isError).toBe(true);
  });

  it('says so when the host cannot report a theme', async () => {
    const result = await screen(false).call('tokens_view', {});
    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('This application does not report its theme to agents.');
  });
});

describe('tokens_view find', () => {
  const tokens: ThemeTokens = {
    colors: { danger: '#e53935', text: '#111111', surface: '#ffffff' },
    typography: {
      body: {
        fontFamily: 'Poppins, sans-serif',
        fontSize: 14,
        fontWeight: 400,
        lineHeight: 21,
        letterSpacing: 0
      },
      caption: {
        fontFamily: 'Poppins',
        fontSize: 12,
        fontWeight: '400',
        lineHeight: 14.4,
        letterSpacing: 0
      },
      label: {
        fontFamily: 'Poppins',
        fontSize: 12,
        fontWeight: 600,
        lineHeight: 16,
        letterSpacing: 0
      }
    },
    spacing: { small: 8, medium: 16 },
    shapes: { medium: 8, large: 12, pill: { kind: 'capsule' } },
    shadows: {},
    density: 'comfortable',
    contrast: 'normal',
    units: { pixelsPerInch: 96, rootFontSize: 16 },
    extensions: {}
  };

  it('names the text style that is a CSS font, a line height given as a multiple', () => {
    expect(
      findTokens(tokens, {
        fontFamily: "'Poppins'",
        fontSize: 12,
        fontWeight: 400,
        lineHeight: 1.2
      })[0]
    ).toBe('Type: textStyle="caption".');
  });

  it('names the nearest styles and what differs when none is the font', () => {
    const found = findTokens(tokens, {
      fontFamily: 'Poppins',
      fontSize: 12,
      fontWeight: 500
    });
    expect(found[0]).toBe('Type: no text style is all of that. The nearest:');
    expect(found[1]).toBe('  caption Poppins 12/14.4 400: weight 400');
  });

  it('names a colour, a spacing and a radius, or the nearest', () => {
    expect(findTokens(tokens, { color: '#E53935' })).toEqual(['Colour: "danger" #e53935.']);
    expect(findTokens(tokens, { color: '#e53936' })[0]).toMatch(
      /^Colour: no theme colour is #e53936\. The nearest: danger #e53935/
    );
    expect(findTokens({ ...tokens, motion: motionTokens(defineMotion({})) }, { duration: 250 })).toEqual([
      'duration 250: not on the scale. The nearest: normal 200, slow 320, fast 120.'
    ]);
    expect(findTokens(tokens, { spacing: 16, radius: 10 })).toEqual([
      'spacing 16: "medium".',
      'borderRadius 10: not on the scale. The nearest: medium 8, large 12.'
    ]);
  });
});
