import { Column, isUiElement, Text, type UiDevice, type UiElement, type UiPointer, type UiTheme } from 'gesso-core';

import type { ChannelRegistry } from '../channel/ChannelRegistry';
import type { ColorScheme } from '../app/colorScheme';
import { ShellService } from '../app/ShellService';
import type { ServiceRegistry } from '../service/ServiceRegistry';
import { createComponent } from '../createComponent';
import type { ComponentType } from '../FunctionComponent';
import { renderFrame, type RenderFrameOptions } from '../app/renderFrame';
import type { AgentToolResult } from './AgentSurface';
import { designedTheme, type AgentThemeName, type DesignThemes } from './designedTheme';
import { RENDER_MAX_PIXELS, RENDER_MAX_PIXELS_LIMIT } from './renderLimits';

/**
 * `render_frame`: a module of the project, drawn to a PNG an agent can
 * look at.
 *
 * An agent that writes a screen and cannot see it is designing blind;
 * the outline `ui_snapshot` gives says what is there, not how it looks.
 * So this draws one: a mock, or a component with inputs, at the width
 * asked for, in the theme the agent is designing in by default (see
 * `designedTheme`), through the same runtime the application draws with
 * (see `renderFrame`).
 *
 * The module is loaded by path from where the application is served,
 * which in development is the dev server: the same file the agent just
 * wrote, as Vite serves it.
 */

/**
 * Said under every picture. A model that cannot see pictures is given a
 * note from its client in the picture's place ("this model does not
 * support images"), and small ones were seen to act on that note as if
 * it were the tool's answer: giving up, or telling the person the frame
 * is broken.
 */
export const BLIND =
  ' A model that cannot see pictures gets a note from its client in the picture’s place: that note says nothing about the frame. Read the screen as text with the app’s own tools instead.';

export interface RenderRequest {
  /** The module, from the project root, with or without its extension: `src/mocks/Settings`. */
  readonly module: string;
  /** The export to draw. By default the module's default export, else its only component. */
  readonly export?: string;
  /** Inputs for a component, by name. */
  readonly inputs?: Readonly<Record<string, unknown>>;
  readonly width: number;
  readonly height?: number;
  readonly scale?: number;
  /** The most device pixels the picture may have (default `RENDER_MAX_PIXELS`); see `RenderFrameOptions.maxPixels`. */
  readonly maxPixels?: number;
  /** The theme to draw in; see `designedTheme` for what each means and which is the default. */
  readonly theme?: AgentThemeName;
  /** What the person points with. By default `coarse` for a phone or tablet `device`, else the runtime's own. */
  readonly pointer?: UiPointer;
  /** The device the frame stands for; by default the machine it is drawn on. */
  readonly device?: UiDevice;
}

export { RENDER_MAX_PIXELS, RENDER_MAX_PIXELS_LIMIT } from './renderLimits';

export interface RenderDependencies {
  /** Loads a module by its URL path, `/src/mocks/Settings.tsx`: `import()` where it is served. */
  load(path: string): Promise<Record<string, unknown>>;
  /** The theme the running application is drawn in. */
  appTheme(): UiTheme | undefined;
  /** The running application's channels, so a component that replicates one shows its data. */
  readonly channels?: ChannelRegistry;
  /** The running application's services, so a component that injects one finds it. */
  readonly services?: ServiceRegistry;
  /** The themes the application designs in, if it has any; see `designedTheme`. */
  readonly themes?: () => DesignThemes;
  /** Passed to `renderFrame`, for a test that has no `OffscreenCanvas`. */
  readonly frame?: Pick<RenderFrameOptions, 'createCanvas' | 'settleMs'>;
}

/** The extensions tried, in order, for a module named without one. */
const EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts'];

export async function renderModule(request: RenderRequest, deps: RenderDependencies): Promise<AgentToolResult> {
  const module = await loadModule(request.module, deps.load);
  if (typeof module === 'string') {
    return failure(module);
  }
  const chosen = chooseExport(module.exports, request.export, module.path);
  if (typeof chosen === 'string') {
    return failure(chosen);
  }
  const root = isUiElement(chosen.value)
    ? chosen.value
    : createComponent(chosen.value as ComponentType, (request.inputs ?? {}) as never);
  const { theme, name: themeName, scheme } = designedTheme(request.theme, deps.themes?.() ?? {}, deps.appTheme);
  const asked = Math.min(3, Math.max(1, request.scale ?? 1));
  const maxPixels = Math.min(RENDER_MAX_PIXELS_LIMIT, Math.max(1, request.maxPixels ?? RENDER_MAX_PIXELS));
  const colorScheme = frameScheme(scheme, deps.services);
  const pointer =
    request.pointer ??
    (request.device === undefined ? undefined : request.device.formFactor === 'desktop' ? 'fine' : 'coarse');
  let frame;
  try {
    frame = await renderFrame(root, {
      width: request.width,
      ...(request.height === undefined ? {} : { height: request.height }),
      scale: asked,
      maxPixels,
      theme,
      ...(pointer === undefined ? {} : { pointer }),
      ...(request.device === undefined ? {} : { device: request.device }),
      ...(deps.channels === undefined ? {} : { channels: deps.channels }),
      ...(deps.services === undefined ? {} : { services: deps.services }),
      ...(colorScheme === undefined ? {} : { colorScheme }),
      // Its own when the stack runs through the module drawn.
      claims: error => error instanceof Error && (error.stack ?? '').includes(`/${module.path}`),
      ...deps.frame
    });
  } catch (error) {
    return failure(
      `${chosen.name} from ${module.path} could not be drawn: ${String((error as Error).message ?? error)}`
    );
  }
  const data = base64(frame.png);
  const scale = frame.scale;
  const lowered =
    scale < asked
      ? ` Drawn at ${scale}x, not ${asked}x, to stay under ${maxPixels.toLocaleString('en-US')} device pixels; ` +
        `pass a larger maxPixels (up to ${RENDER_MAX_PIXELS_LIMIT.toLocaleString('en-US')}) for more, or draw a part.`
      : '';
  const device =
    request.device === undefined && pointer === undefined
      ? ''
      : ` For ${[
          request.device === undefined ? undefined : `${request.device.os} ${request.device.formFactor}`,
          pointer === undefined ? undefined : pointer === 'coarse' ? 'touch' : 'a mouse'
        ]
          .filter(Boolean)
          .join(', with ')}.`;
  const thrown =
    frame.errors.length === 0
      ? ''
      : ` While it was drawn, this was thrown: ${frame.errors.join('; ')}. It is likely the frame's own: check the ` +
        'inputs it was given against library_get.';
  const note = frame.empty
    ? ' It drew nothing: it has no height of its own. A popup or dialog may be closed until an input opens it, or ' +
      'it may fill its parent; give inputs that show it, or a height.'
    : frame.blank
      ? ' It drew nothing but the background. A popup or dialog may be closed until an input opens it, or it may ' +
        'need data a channel has not sent; give inputs that show it, or draw a part of it.'
      : frame.clipped
        ? ` It is taller than that and is cut off; give a height, or draw a part of it.`
        : request.height === undefined
          ? ' As tall as its content; give a height to draw a whole screen that fills the window.'
          : '';
  return {
    content: [
      { type: 'image', data, mimeType: 'image/png' },
      {
        type: 'text',
        text: `${chosen.name} from ${module.path}, ${frame.width}×${frame.height} at ${scale}x, in the ${themeName} theme.${device}${lowered}${note}${thrown}${BLIND}`
      }
    ],
    structuredContent: {
      module: module.path,
      export: chosen.name,
      width: frame.width,
      height: frame.height,
      scale,
      ...(pointer === undefined ? {} : { pointer }),
      ...(request.device === undefined ? {} : { device: request.device }),
      clipped: frame.clipped,
      empty: frame.empty,
      blank: frame.blank,
      errors: frame.errors,
      // The picture is the image block above, once: a second copy here in base64 doubled the answer, and at
      // scale 2 or 3 went over what some clients take.
      mimeType: 'image/png',
      bytes: frame.png.byteLength
    },
    isError: false
  };
}

/**
 * The colour scheme a frame reports to what it draws through
 * `ShellService`: the one asked for, or for `app` the one the running
 * application is in. An application's root picks its theme from the
 * shell's colour scheme, as every new project's does, and that binding
 * is inside the module drawn, below the theme the frame provides; the
 * frame's runtime has a shell of its own, which reported light. So a
 * root that follows the shell drew light whatever was asked, while the
 * answer said it was dark.
 */
function frameScheme(theme: 'light' | 'dark' | 'app', services: ServiceRegistry | undefined): ColorScheme | undefined {
  if (theme !== 'app') return theme;
  return services?.has(ShellService) === true ? services.get(ShellService).colorScheme.value : undefined;
}

/** Any origin at all: what a path is resolved against, to see that it stays on it. */
const ORIGIN = 'http://project.invalid';

/**
 * A module's path from the project root, with one leading slash, or null
 * for a name that is not one. Written the way `import()` reads it, as a
 * URL, before its start is looked at.
 */
function projectPath(module: string): string | null {
  const plain = Array.from(module, character => (character < ' ' ? '' : character))
    .join('')
    .trim()
    .replace(/\\/g, '/');
  const path = `/${plain.replace(/^(?:\.?\/+)+/, '')}`;
  try {
    return new URL(path, ORIGIN).origin === ORIGIN ? path : null;
  } catch {
    return null;
  }
}

async function loadModule(
  module: string,
  load: RenderDependencies['load']
): Promise<{ path: string; exports: Record<string, unknown> } | string> {
  const path = projectPath(module);
  if (path === null) {
    return `${module} is not a module of this project. Name it by its path from the project root, as library_overview does.`;
  }
  const candidates = /\.[cm]?[jt]sx?$/.test(path) ? [path] : EXTENSIONS.map(extension => `${path}${extension}`);
  let last: unknown;
  for (const candidate of candidates) {
    try {
      return { path: candidate.slice(1), exports: await load(candidate) };
    } catch (error) {
      last = error;
    }
  }
  return (
    `No module loads from ${module}: tried ${candidates.map(candidate => candidate.slice(1)).join(', ')}. ` +
    `Name it from the project root, as library_overview does. (${String((last as Error)?.message ?? last)})`
  );
}

/** The export to draw, or why none can be chosen. */
function chooseExport(
  exports: Record<string, unknown>,
  wanted: string | undefined,
  module: string
): { name: string; value: unknown } | string {
  const drawable = (value: unknown) => typeof value === 'function' || isUiElement(value) || examplesOf(value) !== null;
  if (wanted !== undefined) {
    // `Button.Primary`: one of the examples an object of them holds.
    const [head, ...rest] = wanted.split('.');
    let value: unknown = exports[head!];
    for (const key of rest) {
      value = typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined;
    }
    if (!drawable(value)) {
      return `${module} has no component or element exported as ${wanted}. It exports ${list(exports, drawable)}.`;
    }
    const examples = examplesOf(value);
    return { name: wanted, value: examples === null ? value : examplesSheet(examples) };
  }
  const asDrawn = (value: unknown) => {
    const examples = examplesOf(value);
    return examples === null ? value : examplesSheet(examples);
  };
  if (drawable(exports.default)) {
    return { name: 'default', value: asDrawn(exports.default) };
  }
  // A component's name is capitalised, which a helper's usually is not.
  const candidates = Object.keys(exports).filter(name => /^[A-Z]/.test(name) && drawable(exports[name]));
  if (candidates.length === 1) {
    return { name: candidates[0]!, value: asDrawn(exports[candidates[0]!]) };
  }
  return candidates.length === 0
    ? `${module} exports nothing to draw: no component, and no element.`
    : `${module} exports ${candidates.join(', ')}; say which with export.`;
}

/**
 * An object of examples, as a component's states are kept for a design
 * tool (`export const Button = { Primary: <Button … />, … }`): each
 * element by its name, or null for anything else.
 */
function examplesOf(value: unknown): readonly [string, UiElement][] | null {
  if (typeof value !== 'object' || value === null || isUiElement(value) || Array.isArray(value)) {
    return null;
  }
  const entries = Object.entries(value as Record<string, unknown>).filter((entry): entry is [string, UiElement] =>
    isUiElement(entry[1])
  );
  return entries.length === 0 ? null : entries;
}

/** Every example, each under its name, down the frame. */
function examplesSheet(examples: readonly [string, UiElement][]): UiElement {
  return Column(
    { gap: 24, padding: 16 },
    ...examples.map(([name, element]) =>
      Column({ key: name, gap: 8 }, Text({ text: name, fontSize: 12, fontWeight: '600', color: 'textMuted' }), element)
    )
  );
}

function list(exports: Record<string, unknown>, keep: (value: unknown) => boolean): string {
  const names = Object.keys(exports).filter(name => keep(exports[name]));
  return names.length === 0 ? 'nothing that can be drawn' : names.join(', ');
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

function failure(text: string): AgentToolResult {
  return { content: [{ type: 'text', text }], isError: true };
}
