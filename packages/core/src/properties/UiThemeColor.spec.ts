import { describe, expect, it, vi } from 'vitest';

import { isColorName } from '../environment/UiColors';
import { darkTheme, lightTheme, withContrast } from '../environment/UiTheme';
import { UiGraph } from '../graph/UiGraph';
import { UiNodeType } from '../graph/UiNodeType';
import { UiProperties } from './UiProperty';
import { rgb8 } from './UiColor';
import type { UiThemeColorName } from './UiPropertyValues';
import { colorValuesEqual, resolveColor, resolveGradient, themeColor } from './UiThemeColor';
import { linearGradient } from './UiGradient';
import { createPaintState, resolvePaintState } from '../rendering/PaintState';

describe('theme color tokens', () => {
  function themedNode(theme: typeof lightTheme | undefined) {
    const graph = new UiGraph();
    const parent = graph.createNode('parent', UiNodeType.Box);
    if (theme !== undefined) {
      parent.setProperty('theme', theme);
    }
    graph.appendChild(graph.root, parent);
    const node = graph.createNode('node', UiNodeType.Text);
    graph.appendChild(parent, node);
    parent.environment = graph.buildNodeEnvironment(parent);
    node.environment = graph.buildNodeEnvironment(node);
    return node;
  }

  it('resolves a palette name against the inherited theme', () => {
    const node = themedNode(darkTheme);
    node.setProperty('color', 'primary');
    node.setProperty('backgroundColor', 'surface');
    expect(resolveColor(node, UiProperties.color)).toEqual(darkTheme.colors.primary);
    expect(resolveColor(node, UiProperties.backgroundColor)).toEqual(darkTheme.colors.surface);
  });

  it('resolves a name an application added (`UiColorExtensions`) in each palette, and raises it for high contrast', () => {
    // The name is cast rather than declared: a spec must not augment
    // the module for the whole project. `UiThemeExtensions.types.spec`
    // checks the declared form.
    const light = { ...lightTheme, colors: { ...lightTheme.colors, toastError: rgb8(242, 136, 114) } };
    const dark = { ...darkTheme, colors: { ...darkTheme.colors, toastError: rgb8(160, 70, 52) } };
    const toastError = (theme: typeof lightTheme) => (theme.colors as typeof light.colors).toastError;
    for (const theme of [light, dark, withContrast(light, 'high')]) {
      const node = themedNode(theme);
      node.setProperty('backgroundColor', 'toastError');
      expect(resolveColor(node, UiProperties.backgroundColor)).toEqual(toastError(theme));
      expect(themeColor(node, 'toastError' as UiThemeColorName)).toEqual(toastError(theme));
    }
    // Raised against the page, as every name a palette adds is.
    expect(toastError(withContrast(light, 'high'))).not.toEqual(toastError(light));
    expect(isColorName('toastError', light.colors)).toBe(true);
    expect(isColorName('toastError', lightTheme.colors)).toBe(false);
  });

  it('fades a gradient stop to nothing in its own colour, not through transparent black', () => {
    const node = themedNode(darkTheme);
    const resolved = resolveGradient(
      node,
      linearGradient(Math.PI, [{ color: 'background' }, { color: 'background', opacity: 0 }])
    );
    const [solid, gone] = resolved!.stops;
    expect(solid!.color).toEqual(darkTheme.colors.background);
    expect(gone!.color).toEqual({ ...darkTheme.colors.background, a: 0 });
  });

  it('says so once when a colour names nothing, rather than painting nothing in silence', () => {
    // Checked where it's painted, against the node's theme: a theme may
    // add tokens of its own, so no list fixed at build time can say.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const node = themedNode(darkTheme);
    node.setProperty('backgroundColor', 'surfaceRaisd');
    expect(resolveColor(node, UiProperties.backgroundColor)).toBeUndefined();
    expect(resolveColor(node, UiProperties.backgroundColor)).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/surfaceRaisd/);
    warn.mockRestore();
  });

  it('falls back to the default theme when nothing provides one', () => {
    const node = themedNode(undefined);
    node.setProperty('borderColor', 'border');
    expect(resolveColor(node, UiProperties.borderColor)).toEqual(lightTheme.colors.border);
  });

  it('still accepts hex, named CSS colors and UiColor objects', () => {
    const node = themedNode(darkTheme);
    node.setProperty('color', '#ff0000');
    expect(resolveColor(node, UiProperties.color)).toEqual({ r: 1, g: 0, b: 0, a: 1 });
    node.setProperty('color', 'blue');
    expect(resolveColor(node, UiProperties.color)).toEqual({ r: 0, g: 0, b: 1, a: 1 });
    node.setProperty('color', { r: 0.5, g: 0.5, b: 0.5, a: 1 });
    expect(resolveColor(node, UiProperties.color)).toEqual({ r: 0.5, g: 0.5, b: 0.5, a: 1 });
  });

  it("paints text that sets no colour in the theme's text", () => {
    // No `color` and no `textStyle` on it or above it: a key's label in
    // a dark dialog. It drew in the default style's near-black, the
    // light theme's text, on the dark theme's surface.
    const dark = themedNode(darkTheme);
    dark.setProperty('text', 'Ctrl+S');
    expect(resolvePaintState(dark, createPaintState()).textColor).toEqual(darkTheme.colors.text);

    const light = themedNode(lightTheme);
    light.setProperty('text', 'Ctrl+S');
    expect(resolvePaintState(light, createPaintState()).textColor).toEqual(lightTheme.colors.text);
  });

  it('reaches the paint state through resolvePaintState', () => {
    const node = themedNode(darkTheme);
    node.setProperty('text', 'hello');
    node.setProperty('color', 'text');
    node.setProperty('backgroundColor', 'background');
    const state = resolvePaintState(node, createPaintState());
    expect(state.textColor).toEqual(darkTheme.colors.text);
    expect(state.backgroundColor).toEqual(darkTheme.colors.background);
  });

  describe('colorValuesEqual', () => {
    it('compares literal colors by channel', () => {
      expect(colorValuesEqual('#ff0000', { r: 1, g: 0, b: 0, a: 1 })).toBe(true);
      expect(colorValuesEqual('#ff0000', '#00ff00')).toBe(false);
      expect(colorValuesEqual(undefined, undefined)).toBe(true);
      expect(colorValuesEqual(undefined, '#fff')).toBe(false);
    });

    it('treats two different palette names as a change', () => {
      // Before tokens existed both names normalized to undefined and
      // compared equal, so switching 'primary' → 'secondary' would not
      // have repainted.
      expect(colorValuesEqual('primary', 'secondary')).toBe(false);
      expect(colorValuesEqual('primary', 'primary')).toBe(true);
      expect(colorValuesEqual('primary', '#ff0000')).toBe(false);
    });
  });
});
