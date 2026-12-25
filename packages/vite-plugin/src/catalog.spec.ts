import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import * as ts from 'typescript/unstable/sync';

import { ComponentCatalog, mayDeclareComponent } from './catalog.ts';
import { ContractReader } from './contracts.ts';
import { wholePath } from './paths.ts';

/**
 * The catalog against a project held in memory, as `contracts.spec.ts`
 * holds one: a designer's own components, a screen that uses one, a
 * helper that only looks like a component and a spec, with a tsconfig
 * that maps the framework onto this workspace's source.
 */
const framework = new URL('../../framework/src/index.ts', import.meta.url).pathname;
const core = new URL('../../core/src/index.ts', import.meta.url).pathname;
const dir = new URL('./__catalog__', import.meta.url).pathname;
const files = new Map<string, string>();

const memory: ts.APIOptions['fs'] = {
  directoryExists: path => (path === dir ? true : undefined),
  fileExists: path => (path.startsWith(`${dir}/`) ? files.has(path) : undefined),
  getAccessibleEntries: path =>
    path === dir ? { files: [...files.keys()].map(file => file.slice(dir.length + 1)), directories: [] } : undefined,
  readFile: path => (path.startsWith(`${dir}/`) ? (files.get(path) ?? null) : undefined),
  realpath: path => (path.startsWith(dir) ? path : undefined)
};

const PILL = `
import type { ComponentContext, Inputs } from 'gesso-framework';
import type { UiChild } from 'gesso-core';

export interface LayoutProps {
  width?: number;
  height?: number;
}

export interface StatusPillProps extends LayoutProps {
  /** The word on it. */
  label: string;
  /** @default 'quiet' */
  tone?: 'quiet' | 'loud';
}

/** A status pill: one word on a coloured ground, for the state of a record. */
export function StatusPill(inputs: Inputs<StatusPillProps>, _ctx: ComponentContext): UiChild {
  return inputs as unknown as UiChild;
}

/** Not a component: it takes a component's inputs and gives back a number. */
export function widthOf(inputs: Inputs<LayoutProps>): number {
  return inputs.width.value ?? 0;
}
`;

const HEADER = `
import type { Inputs } from 'gesso-framework';
import type { UiChild } from 'gesso-core';

/** The bar across the top of every screen, with its title. */
export function PageHeader(inputs: Inputs<{ title: string }>): UiChild {
  return inputs as unknown as UiChild;
}
`;

const SCREEN = `
import { StatusPill } from './StatusPill';

export const screen = <column><StatusPill label="Open" /></column>;
`;

const SPEC = `
import { StatusPill } from './StatusPill';
import type { Inputs } from 'gesso-framework';
export const used = <StatusPill label="In a spec" />;
`;

let reader: ContractReader;
let catalog: ComponentCatalog;

const text = async (name: string, args: Record<string, unknown> = {}) => {
  const result = await catalog.call(name, args);
  return { error: result.isError, text: result.content[0]!.text, data: result.structuredContent };
};

beforeAll(() => {
  files.set(
    `${dir}/tsconfig.json`,
    JSON.stringify({
      compilerOptions: {
        strict: true,
        target: 'es2022',
        module: 'esnext',
        moduleResolution: 'bundler',
        jsx: 'preserve',
        noEmit: true,
        skipLibCheck: true,
        paths: { 'gesso-framework': [framework], 'gesso-core': [core] }
      },
      include: ['*.ts', '*.tsx']
    })
  );
  files.set(`${dir}/StatusPill.ts`, PILL);
  files.set(`${dir}/PageHeader.ts`, HEADER);
  files.set(`${dir}/Settings.tsx`, SCREEN);
  files.set(`${dir}/StatusPill.spec.tsx`, SPEC);
  reader = new ContractReader(ts, dir, memory);
  catalog = new ComponentCatalog(async () => reader, dir, { tsconfig: `${dir}/tsconfig.json` });
});

afterAll(() => {
  reader.close();
});

describe('a Windows project on another drive than its tsconfig', () => {
  it('lists its components, each from the project', async () => {
    const project = 'D:/Designs/Shop';
    const settings = 'C:/Users/sam/.mockz/tsconfig.json';
    const held = new Map([
      [settings, files.get(`${dir}/tsconfig.json`)!.replace('["*.ts","*.tsx"]', JSON.stringify([`${project}/**/*`]))],
      [`${project}/StatusPill.ts`, PILL],
      [`${project}/Settings.tsx`, SCREEN]
    ]);
    const windows = /^[A-Za-z]:/;
    const drives = new ContractReader(ts, project, {
      directoryExists: path =>
        windows.test(path) ? [...held.keys()].some(file => file.startsWith(`${path.replace(/\/$/, '')}/`)) : undefined,
      fileExists: path => (windows.test(path) ? held.has(path) : undefined),
      getAccessibleEntries: path =>
        windows.test(path)
          ? {
              files: [...held.keys()].flatMap(file =>
                file.slice(0, file.lastIndexOf('/')) === path ? [file.slice(path.length + 1)] : []
              ),
              directories: []
            }
          : undefined,
      readFile: path => (windows.test(path) ? (held.get(path) ?? null) : undefined),
      realpath: path => (windows.test(path) ? path : undefined)
    });
    try {
      // As a person's own path on Windows is written, which the plugin and `openCatalog` are given.
      const root = 'D:\\Designs\\Shop';
      const shop = new ComponentCatalog(async () => drives, root, {
        tsconfig: wholePath(root, settings.replaceAll('/', '\\'))
      });
      const overview = await shop.call('library_overview', {});
      const pill = await shop.call('library_get', { name: 'StatusPill' });

      expect(overview.content[0]!.text).toContain('1 component in this project');
      expect(pill.content[0]!.text).toContain('StatusPill, from StatusPill');
      expect((pill.structuredContent as { usedIn: string[] }).usedIn).toEqual(['Settings.tsx']);
    } finally {
      drives.close();
    }
  }, 30_000);
});

describe("the project's components, as tools", () => {
  it("lists the project's own components, one line each, and nothing that only looks like one", async () => {
    const { error, text: overview } = await text('library_overview');

    expect(error).toBe(false);
    expect(overview).toContain('2 components in this project.');
    expect(overview).toContain(
      '  StatusPill: A status pill: one word on a coloured ground, for the state of a record. (used in 1)'
    );
    expect(overview).toContain('  PageHeader: The bar across the top of every screen, with its title.');
    expect(overview).not.toContain('widthOf');
  });

  it('refuses to draw a component without an input it requires, and lets everything else through', async () => {
    expect(await catalog.checkRender({ module: 'StatusPill', width: 200 })).toBe(
      'StatusPill needs label (string) in inputs, and was not given it. library_get StatusPill lists every input it takes.'
    );
    expect(
      await catalog.checkRender({ module: './StatusPill.ts', inputs: { label: 'Open' }, width: 200 })
    ).toBeUndefined();
    expect(await catalog.checkRender({ module: 'PageHeader', width: 200 })).toBe(
      'PageHeader needs title (string) in inputs, and was not given it. library_get PageHeader lists every input it takes.'
    );
    expect(await catalog.checkRender({ module: 'src/Unknown', width: 200 })).toBeUndefined();
  });

  it('gives one in full: its inputs, the shared ones folded, and the files that use it, specs left out', async () => {
    const { text: entry, data } = await text('library_get', { name: 'StatusPill' });

    expect(entry.split('\n')[0]).toBe('StatusPill, from StatusPill');
    expect(entry).toContain('  label* string\n      The word on it.');
    expect(entry).toContain('  tone "loud" | "quiet" = "quiet"');
    expect(entry).toContain('Also takes the inputs of LayoutProps: width, height.');
    expect(entry).toContain('Used in: Settings.tsx');
    expect(entry).not.toContain('StatusPill.spec');
    expect((data as { usedIn: string[] }).usedIn).toEqual(['Settings.tsx']);
  });

  it('leaves out the folders it is told to: generated code naming the same components is not a use', async () => {
    files.set(
      `${dir}/tsconfig.all.json`,
      files.get(`${dir}/tsconfig.json`)!.replace('["*.ts","*.tsx"]', '["**/*.ts","**/*.tsx"]')
    );
    files.set(`${dir}/handoff/Settings.tsx`, SCREEN.replace("'./StatusPill'", "'../StatusPill'"));
    const everything = new ComponentCatalog(async () => reader, dir, { tsconfig: `${dir}/tsconfig.all.json` });
    const excluding = new ComponentCatalog(async () => reader, dir, {
      tsconfig: `${dir}/tsconfig.all.json`,
      exclude: ['handoff']
    });
    const usedIn = async (from: ComponentCatalog) =>
      ((await from.call('library_get', { name: 'StatusPill' })).structuredContent as { usedIn: string[] }).usedIn;

    expect(await usedIn(everything)).toEqual(['Settings.tsx', 'handoff/Settings.tsx']);
    expect(await usedIn(excluding)).toEqual(['Settings.tsx']);
  });

  /** budsense-mockz: two LocationPickerModals, one each in dashboard/ and high-guide/, shared their uses by name. */
  it('counts a use for the component the file imports, under a namespace or an alias too', async () => {
    files.set(
      `${dir}/tsconfig.uses.json`,
      files.get(`${dir}/tsconfig.json`)!.replace('["*.ts","*.tsx"]', '["**/*.ts","**/*.tsx"]')
    );
    files.set(`${dir}/one/StatusPill.ts`, PILL);
    files.set(
      `${dir}/one/Uses.tsx`,
      'import { StatusPill } from \'./StatusPill\';\nexport const a = <StatusPill label="One" />;\n'
    );
    files.set(
      `${dir}/Examples.tsx`,
      'import * as C from \'./StatusPill\';\nexport const b = <C.StatusPill label="Two" />;\n'
    );
    files.set(
      `${dir}/Aliased.tsx`,
      'import { StatusPill as Pill } from \'./StatusPill\';\nexport const c = <Pill label="Three" />;\n'
    );
    try {
      const catalog = new ComponentCatalog(async () => reader, dir, { tsconfig: `${dir}/tsconfig.uses.json` });
      const usedIn = async (from: string) =>
        ((await catalog.call('library_get', { name: 'StatusPill', from })).structuredContent as { usedIn: string[] })
          .usedIn;

      expect(await usedIn('StatusPill')).toEqual(
        expect.arrayContaining(['Settings.tsx', 'Examples.tsx', 'Aliased.tsx'])
      );
      expect(await usedIn('StatusPill')).not.toContain('one/Uses.tsx');
      expect(await usedIn('one/StatusPill')).toEqual(['one/Uses.tsx']);
    } finally {
      for (const file of ['tsconfig.uses.json', 'one/StatusPill.ts', 'one/Uses.tsx', 'Examples.tsx', 'Aliased.tsx'])
        files.delete(`${dir}/${file}`);
    }
  });

  it('gives each component of a name two share, in full, when it is not told which', async () => {
    files.set(
      `${dir}/tsconfig.two.json`,
      files.get(`${dir}/tsconfig.json`)!.replace('["*.ts","*.tsx"]', '["**/*.ts","**/*.tsx"]')
    );
    files.set(`${dir}/one/StatusPill.ts`, PILL);
    try {
      const catalog = new ComponentCatalog(async () => reader, dir, { tsconfig: `${dir}/tsconfig.two.json` });
      const both = await catalog.call('library_get', { name: 'StatusPill' });
      expect(both.isError).not.toBe(true);
      const said = (both.content[0] as { text: string }).text;
      expect(said.split('\n')[0]).toBe('2 components are called StatusPill, so each follows; from reads one alone.');
      expect(said).toContain('StatusPill, from StatusPill');
      expect(said).toContain('StatusPill, from one/StatusPill');
      const listed = (both.structuredContent as { components: { from: string }[] }).components.map(each => each.from);
      expect(listed.sort()).toEqual(['StatusPill', 'one/StatusPill']);
      const one = await catalog.call('library_get', { name: 'StatusPill', from: 'one/StatusPill' });
      expect((one.content[0] as { text: string }).text.split('\n')[0]).toBe('StatusPill, from one/StatusPill');
    } finally {
      for (const file of ['tsconfig.two.json', 'one/StatusPill.ts']) files.delete(`${dir}/${file}`);
    }
  });

  it('counts the file a component is declared in where that file draws it, and not for declaring it', async () => {
    files.set(
      `${dir}/tsconfig.own.json`,
      files.get(`${dir}/tsconfig.json`)!.replace('["*.ts","*.tsx"]', '["**/*.ts","**/*.tsx"]')
    );
    // A part drawn by the page beside it, as budsense-mockz's P2SectionHeader is drawn by P2Menu in P2Menu.tsx.
    files.set(
      `${dir}/own/Page.tsx`,
      `import type { Inputs } from 'gesso-framework';
import type { UiChild } from 'gesso-core';
/** A heading the page draws. */
export function PageTitle(inputs: Inputs<{ title: string }>): UiChild {
  return inputs as unknown as UiChild;
}
/** A page with its title. */
export function Page(_inputs: Inputs<{ name: string }>): UiChild {
  return <column><PageTitle title="Home" /></column>;
}
`
    );
    try {
      const catalog = new ComponentCatalog(async () => reader, dir, { tsconfig: `${dir}/tsconfig.own.json` });
      const usedIn = async (name: string) =>
        ((await catalog.call('library_get', { name, from: 'own/Page' })).structuredContent as { usedIn: string[] })
          .usedIn;

      expect(await usedIn('PageTitle')).toEqual(['own/Page.tsx']);
      expect(await usedIn('Page')).toEqual([]);
    } finally {
      for (const file of ['tsconfig.own.json', 'own/Page.tsx']) files.delete(`${dir}/${file}`);
    }
  });

  it('finds components by what they are for, and suggests the near ones for a wrong name', async () => {
    const found = await text('library_search', { query: 'top bar' });
    const wrong = await text('library_get', { name: 'StatusBadge' });

    expect(found.text.split('\n')[2]).toContain('PageHeader');
    expect(wrong.error).toBe(true);
    expect(wrong.text).toBe('There is no component called StatusBadge. Did you mean StatusPill?');
  });

  it('takes in a component made in a new file once it is told the file was created', async () => {
    files.set(
      `${dir}/EmptyState.ts`,
      `
import type { Inputs } from 'gesso-framework';
import type { UiChild } from 'gesso-core';

/** What a list says when there is nothing in it. */
export function EmptyState(inputs: Inputs<{ message: string }>): UiChild {
  return inputs as unknown as UiChild;
}
`
    );
    reader.invalidate(`${dir}/EmptyState.ts`, 'create');
    catalog.invalidate();

    const { text: overview } = await text('library_overview');

    expect(overview).toContain('3 components in this project.');
    expect(overview).toContain('  EmptyState: What a list says when there is nothing in it.');
  });
});

describe('mayDeclareComponent', () => {
  it('passes a module that imports from the framework and names Inputs or Component, and nothing else', () => {
    expect(mayDeclareComponent(HEADER)).toBe(true);
    expect(mayDeclareComponent(SCREEN)).toBe(false);
    expect(mayDeclareComponent("import { Inputs } from './mine';")).toBe(false);
  });
});
