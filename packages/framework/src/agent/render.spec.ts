import { describe, expect, it } from 'vitest';

import {
  Box,
  Text,
  UiEnvironmentKeys,
  darkTheme,
  lightTheme,
  type UiChild,
  type UiContainerSize,
  type UiDevice
} from 'gesso-core';
import { platformDevice } from 'gesso-core/internal';
import type { ComponentContext, Inputs } from '../FunctionComponent';
import { ShellService } from '../app/ShellService';
import { mockCanvas } from '../app/RuntimeTestUtils';
import type { PictureCanvas } from '../app/renderFrame';
import { resultText } from './AgentSurface';
import { BLIND, renderModule, type RenderDependencies } from './render';

/**
 * `render_frame`'s rules, over the mock canvas: which export it draws,
 * how it is given inputs, where it looks for a module, and what it says
 * back. The pixels need a browser and are checked there.
 */

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function Pill(inputs: Inputs<{ label: string }>): UiChild {
  seen.push(inputs.label.value);
  return Box({ height: 32 }, Text({ text: inputs.label }));
}
let seen: string[] = [];

/** A project served from memory: module paths to their exports. */
function project(modules: Record<string, Record<string, unknown>>, theme = darkTheme) {
  const asked: string[] = [];
  const deps: RenderDependencies = {
    load: async path => {
      asked.push(path);
      const found = modules[path];
      if (found === undefined) {
        throw new TypeError(`Failed to fetch dynamically imported module: ${path}`);
      }
      return found;
    },
    appTheme: () => theme,
    frame: {
      settleMs: 100,
      createCanvas: (width, height) =>
        Object.assign(mockCanvas(width, height), {
          convertToBlob: async () => new Blob([PNG], { type: 'image/png' })
        }) as PictureCanvas
    }
  };
  return { deps, asked };
}

describe('renderModule', () => {
  it("tells a root that follows the shell the scheme it was asked to draw in, as a new project's root does", async () => {
    const schemes: string[] = [];
    function Root(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
      schemes.push(ctx.inject(ShellService).colorScheme.value);
      return Box({ height: 20 });
    }
    const { deps } = project({ '/src/App.tsx': { App: Root } });

    const dark = await renderModule({ module: 'src/App', width: 200, theme: 'dark' }, deps);
    await renderModule({ module: 'src/App', width: 200, theme: 'light' }, deps);

    expect(schemes).toEqual(['dark', 'light']);
    expect(resultText(dark)).toContain('in the dark theme');
  });

  it('draws the only component a module exports, with its inputs, and answers with the picture', async () => {
    seen = [];
    const { deps, asked } = project({ '/src/ui/Pill.tsx': { Pill, helper: () => 1 } });

    const result = await renderModule({ module: 'src/ui/Pill', inputs: { label: 'Open' }, width: 390 }, deps);

    expect(result.isError).toBe(false);
    expect(asked).toEqual(['/src/ui/Pill.tsx']);
    expect(seen).toEqual(['Open']);
    expect(result.content[0]).toEqual({
      type: 'image',
      data: btoa(String.fromCharCode(...PNG)),
      mimeType: 'image/png'
    });
    expect(resultText(result)).toBe(
      'Pill from src/ui/Pill.tsx, 390×32 at 1x, in the app theme. As tall as its content; give a height to draw a ' +
        'whole screen that fills the window.' +
        BLIND
    );
    expect(result.structuredContent).toMatchObject({ export: 'Pill', width: 390, height: 32, clipped: false });
    // The picture is sent once, as the image: the structured part says its size, not its bytes again.
    expect(result.structuredContent).not.toHaveProperty('data');
    expect(result.structuredContent).toMatchObject({ mimeType: 'image/png', bytes: PNG.length });
  });

  it('draws for the device and pointer asked for, with the frame as the viewport', async () => {
    const seen: { device: UiDevice; pointer: string; viewport: UiContainerSize; touch: boolean }[] = [];
    function Screen(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
      seen.push({
        device: ctx.environment(UiEnvironmentKeys.device),
        pointer: ctx.environment(UiEnvironmentKeys.pointer),
        viewport: ctx.environment(UiEnvironmentKeys.viewportSize),
        touch: ctx.environment(UiEnvironmentKeys.theme).pointer === 'coarse'
      });
      return Box({ height: 20 });
    }
    const { deps } = project({ '/src/mocks/Screen.tsx': { Screen } });
    const phone: UiDevice = { os: 'android', formFactor: 'phone' };

    const result = await renderModule({ module: 'src/mocks/Screen', width: 390, height: 844, device: phone }, deps);

    expect(resultText(result)).toContain('390×844 at 1x, in the app theme. For android phone, with touch.');
    expect(result.structuredContent).toMatchObject({ device: phone, pointer: 'coarse' });
    const last = seen.at(-1)!;
    expect(last.device).toEqual(phone);
    expect(last.pointer).toBe('coarse');
    expect(last.touch).toBe(true);
    expect(last.viewport.current).toEqual({ width: 390, height: 844 });

    seen.length = 0;
    await renderModule(
      { module: 'src/mocks/Screen', width: 1280, height: 800, device: { os: 'macos', formFactor: 'desktop' } },
      deps
    );
    expect(seen.at(-1)).toMatchObject({ pointer: 'fine', touch: false });
    seen.length = 0;
    await renderModule({ module: 'src/mocks/Screen', width: 390, pointer: 'coarse' }, deps);
    expect(seen.at(-1)).toMatchObject({ device: platformDevice(), pointer: 'coarse' });
  });

  it('keeps a picture above 1x under maxPixels by lowering its scale, and says so', async () => {
    const { deps } = project({ '/src/mocks/Board.tsx': { Board: Box({ height: 70 }) } });

    const phone = await renderModule({ module: 'src/mocks/Board', width: 390, height: 844, scale: 2 }, deps);
    expect(phone.structuredContent).toMatchObject({ scale: 1.5 });
    expect(resultText(phone)).toContain(
      'Drawn at 1.5x, not 2x, to stay under 1,000,000 device pixels; pass a larger maxPixels (up to 8,000,000) for ' +
        'more, or draw a part.'
    );
    const asked = await renderModule(
      { module: 'src/mocks/Board', width: 390, height: 844, scale: 2, maxPixels: 2_000_000 },
      deps
    );
    expect(asked.structuredContent).toMatchObject({ scale: 2 });
    expect(resultText(asked)).not.toContain('Drawn at');
    // As tall as its content: lowered for the height it came out, not the tallest it could have been.
    const part = await renderModule({ module: 'src/mocks/Board', width: 390, scale: 3 }, deps);
    expect(part.structuredContent).toMatchObject({ height: 70, scale: 3 });
    // 1x is never lowered.
    const desktop = await renderModule({ module: 'src/mocks/Board', width: 1280, height: 4000 }, deps);
    expect(desktop.structuredContent).toMatchObject({ scale: 1 });
  });

  it('draws an exported element, and the default export ahead of the rest', async () => {
    const screen = Box({ height: 50 });
    const { deps } = project({
      '/src/mocks/Settings.ts': { default: screen, Pill },
      '/src/mocks/Board.tsx': { Board: Box({ height: 70 }) }
    });

    const settings = await renderModule({ module: 'src/mocks/Settings.ts', width: 200 }, deps);
    const board = await renderModule({ module: 'src/mocks/Board', width: 200, height: 600 }, deps);

    expect(resultText(settings)).toContain('default from src/mocks/Settings.ts, 200×50');
    expect(resultText(board)).toBe(`Board from src/mocks/Board.tsx, 200×600 at 1x, in the app theme.${BLIND}`);
  });

  it('draws a component’s examples, every one under its name, or one by its name', async () => {
    const { deps } = project({
      '/src/components/Pill.examples.tsx': { Pill: { Short: Box({ height: 20 }), Long: Box({ height: 30 }) } }
    });

    const all = await renderModule({ module: 'src/components/Pill.examples', width: 200 }, deps);
    const one = await renderModule({ module: 'src/components/Pill.examples', export: 'Pill.Long', width: 200 }, deps);

    expect(all.isError).not.toBe(true);
    expect(resultText(all)).toContain('Pill from src/components/Pill.examples.tsx');
    expect(resultText(one)).toContain('Pill.Long from src/components/Pill.examples.tsx, 200×30');
  });

  it("draws light and dark in the application's own themes when it has them", async () => {
    const { deps } = project({ '/src/ui/Pill.tsx': { Pill } });
    let seen: unknown;
    const own = { ...darkTheme, density: 'compact' as const };
    const withThemes: RenderDependencies = {
      ...deps,
      themes: () => ({ dark: own }),
      frame: { ...deps.frame, settleMs: 100 }
    };
    const probe = async (theme: 'light' | 'dark') => {
      seen = undefined;
      function Probe(): UiChild {
        // Told null once the frame is drawn and taken down: only a node says the theme.
        return Box({
          height: 10,
          ref: node => node !== null && (seen = node.environment?.get(UiEnvironmentKeys.theme))
        });
      }
      withThemes.load = async () => ({ Probe });
      await renderModule({ module: 'src/Probe', width: 100, theme }, withThemes);
      return seen;
    };
    expect(await probe('dark')).toBe(own);
    expect(await probe('light')).toBe(lightTheme);
  });

  it('draws in the theme being designed in when asked for none, and in its own when asked for app', async () => {
    const designed = { ...lightTheme, density: 'compact' as const };
    const app = { ...darkTheme, density: 'spacious' as const };
    let seen: unknown;
    function Probe(): UiChild {
      // Told null once the frame is drawn and taken down: only a node says the theme.
      return Box({ height: 10, ref: node => node !== null && (seen = node.environment?.get(UiEnvironmentKeys.theme)) });
    }
    const { deps } = project({});
    const designing: RenderDependencies = {
      ...deps,
      load: async () => ({ Probe }),
      appTheme: () => app,
      themes: () => ({ light: designed })
    };

    const drawn = await renderModule({ module: 'src/Probe', width: 100 }, designing);
    expect(seen).toBe(designed);
    expect(resultText(drawn)).toContain('in the light theme.');
    // A model that cannot see the picture is told the note in its place is not about the frame.
    expect(resultText(drawn)).toContain('cannot see pictures');

    await renderModule({ module: 'src/Probe', width: 100, theme: 'app' }, designing);
    expect(seen).toBe(app);
  });

  it('looks for a module only where the project is served, however its path is written', async () => {
    const served = 'http://localhost:5173';
    for (const module of ['src/ui/Pill.tsx', './src/ui/Pill.tsx', '/src/ui/Pill.tsx', 'src\\ui\\Pill.tsx']) {
      const { deps, asked } = project({});
      await renderModule({ module, width: 200 }, deps);
      expect(asked).toEqual(['/src/ui/Pill.tsx']);
    }
    // Every start of up to four of the characters a path is punctuated with.
    const marks = ['.', '/', '\\', ' ', '\t', 'a', ':'];
    let starts = [''];
    const { deps, asked } = project({});
    for (let length = 0; length < 4; length++) {
      starts = starts.flatMap(start => marks.map(mark => start + mark));
      for (const start of starts) await renderModule({ module: `${start}host/Pill.tsx`, width: 200 }, deps);
    }
    expect(asked.length).toBeGreaterThan(1000);
    expect(asked.filter(path => new URL(path, `${served}/src/app.worker.ts`).origin !== served)).toEqual([]);
  });

  it('says which export to choose, and what loaded nothing', async () => {
    const { deps } = project({ '/src/ui/Two.tsx': { Pill, Other: Pill } });

    const two = await renderModule({ module: 'src/ui/Two', width: 200 }, deps);
    const wrong = await renderModule({ module: 'src/ui/Two', export: 'Missing', width: 200 }, deps);
    const none = await renderModule({ module: 'src/ui/Nowhere', width: 200 }, deps);

    expect(resultText(two)).toBe('src/ui/Two.tsx exports Pill, Other; say which with export.');
    expect(resultText(wrong)).toBe(
      'src/ui/Two.tsx has no component or element exported as Missing. It exports Pill, Other.'
    );
    expect(none.isError).toBe(true);
    expect(resultText(none)).toContain(
      'No module loads from src/ui/Nowhere: tried src/ui/Nowhere.tsx, src/ui/Nowhere.ts'
    );
  });
});
