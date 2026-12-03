import { afterAll, describe, expect, it } from 'vitest';

import * as ts from 'typescript/unstable/sync';

/**
 * The extension interfaces, as an application merges into them.
 *
 * Checked by the real checker against a project held in memory rather
 * than in this file, because a `declare module 'gesso-core'` here would
 * augment the module for every file `pnpm typecheck` reads: the merge
 * is global, and a spec must not change what the rest of the project
 * compiles against just to name one colour. The project maps
 * `gesso-core` onto this workspace's source, so the types are the ones
 * an application gets.
 */
const core = new URL('../index.ts', import.meta.url).pathname;
const dir = new URL('./__extensions__', import.meta.url).pathname;
const files = new Map<string, string>();

const memory: ts.APIOptions['fs'] = {
  directoryExists: path => (path === dir ? true : undefined),
  fileExists: path => (path.startsWith(`${dir}/`) ? files.has(path) : undefined),
  getAccessibleEntries: path =>
    path === dir ? { files: [...files.keys()].map(file => file.slice(dir.length + 1)), directories: [] } : undefined,
  readFile: path => (path.startsWith(`${dir}/`) ? (files.get(path) ?? null) : undefined),
  realpath: path => (path.startsWith(dir) ? path : undefined)
};

files.set(
  `${dir}/tsconfig.json`,
  JSON.stringify({
    compilerOptions: {
      strict: true,
      target: 'es2023',
      lib: ['ES2023', 'DOM'],
      types: [],
      module: 'esnext',
      moduleResolution: 'bundler',
      allowImportingTsExtensions: true,
      noEmit: true,
      skipLibCheck: true,
      paths: { 'gesso-core': [core] }
    },
    include: ['*.ts']
  })
);

/**
 * A brand's theme: a colour, a type role and a radius of its own, each
 * declared once and then used as the stock names are. Every
 * `@ts-expect-error` is a compile error the types must keep producing.
 */
files.set(
  `${dir}/theme.ts`,
  `
import {
  Text,
  darkColors,
  darkTheme,
  defaultTypography,
  lightColors,
  lightTheme,
  rgb8,
  withContrast,
  type UiColorName,
  type UiTheme,
  type UiThemeColorName,
  type UiThemeTouch
} from 'gesso-core';

declare module 'gesso-core' {
  interface UiColorExtensions {
    readonly toastError: unknown;
  }
  interface UiTypographyExtensions {
    readonly input: unknown;
  }
  interface UiShapeExtensions {
    readonly control: unknown;
  }
}

export const light: UiTheme = {
  ...lightTheme,
  colors: { ...lightColors, toastError: rgb8(242, 136, 114) },
  typography: { ...defaultTypography, input: defaultTypography.body },
  shapes: { ...lightTheme.shapes, control: 10 },
  touch: { typography: { input: defaultTypography.bodyLarge, label: defaultTypography.body } }
};

export const dark: UiTheme = { ...darkTheme, colors: { ...darkColors, toastError: rgb8(160, 70, 52) } };

export const touch: UiThemeTouch = { typography: { input: defaultTypography.bodyLarge } };

export const named: UiThemeColorName = 'toastError';
export const alsoNamed: UiColorName = 'primary';
export const read = light.colors.toastError;
export const raised = withContrast(light, 'high').colors.toastError;

export const toast = Text({
  text: 'Could not sign in',
  color: 'toastError',
  backgroundColor: 'toastError',
  textStyle: 'input',
  borderRadius: 'control'
});

// @ts-expect-error a name nobody declared
export const misspelt: UiThemeColorName = 'toastEror';

export const wrongValue: UiTheme = {
  ...lightTheme,
  // @ts-expect-error a palette entry is a colour, not a radius
  colors: { ...lightColors, toastError: 10 }
};

export const wrongRole: UiThemeTouch = {
  // @ts-expect-error a role nobody declared
  typography: { inptu: defaultTypography.body }
};
`
);

/** The same names with nothing declared: the checker has to refuse them, or the spec above proves nothing. */
files.set(
  `${dir}/undeclared.ts`,
  `
import { defaultTypography, type UiThemeColorName, type UiThemeTouch } from 'gesso-core';

export const named: UiThemeColorName = 'brandMint';
export const touch: UiThemeTouch = { typography: { caption: defaultTypography.body } };
`
);

const api = new ts.API({ cwd: dir, fs: memory });

afterAll(() => {
  api.close();
});

describe('theme extensions, merged by an application', () => {
  it('type a declared colour, role and radius in the theme, its touch override and every element', () => {
    const snapshot = api.updateSnapshot({ openProjects: [`${dir}/tsconfig.json`] });
    const program = snapshot.getProject(`${dir}/tsconfig.json`)!.program;
    const errors = [
      ...program.getSyntacticDiagnostics(`${dir}/theme.ts`),
      ...program.getSemanticDiagnostics(`${dir}/theme.ts`)
    ].map(diagnostic => diagnostic.text);
    expect(errors).toEqual([]);
  });

  it('refuse a name nothing declared', () => {
    const snapshot = api.updateSnapshot({ openProjects: [`${dir}/tsconfig.json`] });
    const program = snapshot.getProject(`${dir}/tsconfig.json`)!.program;
    const errors = program.getSemanticDiagnostics(`${dir}/undeclared.ts`).map(diagnostic => diagnostic.text);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('brandMint');
    expect(errors[1]).toContain('caption');
  });
});
