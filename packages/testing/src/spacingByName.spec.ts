import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Box, Column, darkTheme, lightTheme, Row, type UiSpacingValue, type UiTheme } from 'gesso-core';
import { renderTest } from './renderTest';

/** A theme with some steps of its spacing at other sizes, one of its own included. */
const spaced = (steps: Record<string, number>, theme: UiTheme = lightTheme): UiTheme => ({
  ...theme,
  spacing: { ...theme.spacing, ...steps } as UiTheme['spacing']
});

afterEach(() => vi.restoreAllMocks());

describe('spaces named by a step of the theme', () => {
  const page = (theme: BehaviorSubject<UiTheme>) =>
    Column(
      { theme, x: 'start' },
      Row(
        { label: 'row', role: 'group', gap: 'medium', paddingX: 'large', paddingTop: 'small' },
        Box({ width: 10, height: 10, role: 'image', label: 'first' }),
        Box({ width: 10, height: 10, role: 'image', label: 'second', marginStart: 'extraSmall' })
      ),
      Row({ label: 'plain', role: 'group', gap: 12 }, Box({ width: 10, height: 10 }), Box({ width: 10, height: 10 }))
    );

  it('are as many pixels as the scale says, and follow it', () => {
    const theme = new BehaviorSubject(lightTheme);
    const ui = renderTest(page(theme), { width: 400, height: 300 });
    ui.frame();
    const box = (name: string) => ui.getLayout(ui.getByRole('image', { name }));
    const row = () => ui.getLayout(ui.getByRole('group', { name: 'row' }));
    expect(box('first')).toMatchObject({ x: 16, y: 8 });
    expect(box('second').x).toBe(16 + 10 + 12 + 4);
    expect(row()).toMatchObject({ width: 16 + 10 + 12 + 4 + 10 + 16, height: 18 });

    theme.next(spaced({ medium: 60, large: 20 }));
    ui.frame();
    expect(box('first').x).toBe(20);
    expect(box('second').x).toBe(20 + 10 + 60 + 4);
    expect(row().width).toBe(20 + 10 + 60 + 4 + 10 + 20);

    theme.next(lightTheme);
    ui.frame();
    expect(box('second').x).toBe(16 + 10 + 12 + 4);
  });

  it('lay out nothing again when the theme changes and its spacing does not', () => {
    const theme = new BehaviorSubject(lightTheme);
    const ui = renderTest(page(theme), { width: 400, height: 300 });
    ui.frame();
    theme.next({ ...darkTheme, typography: lightTheme.typography });
    ui.frame();
    expect(ui.frames.at(-1)!.measured).toBe(0);
  });

  it('take the scale of a theme nearer than the page', () => {
    const ui = renderTest(
      Column(
        { theme: lightTheme, x: 'start' },
        Column(
          { theme: spaced({ gutter: 30 }), padding: 'gutter' as UiSpacingValue },
          Box({ width: 10, height: 10, role: 'image', label: 'inner' })
        )
      ),
      { width: 400, height: 300 }
    );
    ui.frame();
    expect(ui.getLayout(ui.getByRole('image', { name: 'inner' }))).toMatchObject({ x: 30, y: 30 });
  });

  it('take no space for a name the scale has not, and say so once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ui = renderTest(
      Row(
        { gap: 'mediun' as UiSpacingValue, padding: 'mediun' as UiSpacingValue },
        Box({ width: 10, height: 10 }),
        Box({ width: 10, height: 10, role: 'image', label: 'second' })
      ),
      { width: 400, height: 300 }
    );
    ui.frame();
    expect(ui.getLayout(ui.getByRole('image', { name: 'second' }))).toMatchObject({ x: 10, y: 0 });
    expect(warn.mock.calls.filter(([said]) => String(said).includes("'mediun'"))).toHaveLength(1);
  });

  it("say nothing of an auto margin, which is the layout's", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ui = renderTest(
      Column(
        { width: 200, x: 'start' },
        Box({ width: 10, height: 10, margin: 'auto', role: 'image', label: 'centered' })
      ),
      { width: 400, height: 300 }
    );
    ui.frame();
    expect(ui.getLayout(ui.getByRole('image', { name: 'centered' })).x).toBe(95);
    expect(warn).not.toHaveBeenCalled();
  });

  it('refuse a margin that is neither a length nor a name', () => {
    expect(() => renderTest(Box({ margin: '10px' as never }), { width: 100, height: 100 })).toThrow('margin');
  });
});
