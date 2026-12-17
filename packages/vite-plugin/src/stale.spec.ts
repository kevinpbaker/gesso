import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import * as ts from 'typescript/unstable/sync';

import { ComponentCatalog } from './catalog.ts';
import { ContractReader } from './contracts.ts';
import { importsIn } from './stale.ts';

/**
 * The catalog kept across changes, against one read afresh: after every
 * kind of change the two say the same, and only what the change reaches
 * was described again.
 */
const framework = new URL('../../framework/src/index.ts', import.meta.url).pathname;
const core = new URL('../../core/src/index.ts', import.meta.url).pathname;
const dir = new URL('./__stale__', import.meta.url).pathname;
const files = new Map<string, string>();

const memory: ts.APIOptions['fs'] = {
  directoryExists: path => (path === dir ? true : undefined),
  fileExists: path => (path.startsWith(`${dir}/`) ? files.has(path) : undefined),
  getAccessibleEntries: path =>
    path === dir ? { files: [...files.keys()].map(file => file.slice(dir.length + 1)), directories: [] } : undefined,
  readFile: path => (path.startsWith(`${dir}/`) ? (files.get(path) ?? null) : undefined),
  realpath: path => (path.startsWith(dir) ? path : undefined)
};

const component = (name: string, imports: string, inputs: string) => `
import type { Inputs } from 'gesso-framework';
import type { UiChild } from 'gesso-core';
${imports}
export function ${name}(inputs: Inputs<${inputs}>): UiChild {
  return inputs as unknown as UiChild;
}
`;

const tsconfig = (options: object = {}) =>
  JSON.stringify({
    compilerOptions: {
      strict: true,
      target: 'es2022',
      module: 'esnext',
      moduleResolution: 'bundler',
      jsx: 'preserve',
      noEmit: true,
      skipLibCheck: true,
      types: [],
      paths: {
        'gesso-framework': [framework],
        'gesso-core': [core],
        '@tones': [`${dir}/tones.ts`],
        '@sizes': [`${dir}/sizes.ts`]
      },
      ...options
    },
    include: ['*.ts', '*.tsx']
  });

const START: Record<string, string> = {
  'tsconfig.json': tsconfig(),
  'tones.ts': `export type Tone = 'quiet' | 'loud';\n`,
  'shared.ts': `export type { Tone } from './tones';\n// what it takes from 'now' on is not an import\n`,
  // Through a file that only passes the type on.
  'Pill.ts': component('Pill', `import type { Tone } from './shared';`, '{ tone: Tone }'),
  // Through an alias.
  'Badge.ts': component('Badge', `import type { Tone } from '@tones';`, '{ tone: Tone }'),
  // In the type itself, with no import statement.
  'Chip.ts': component('Chip', '', `{ tone: import('@tones').Tone }`),
  'Header.ts': component('Header', '', '{ title: string }'),
  'Screen.tsx': `import { Pill } from './Pill';\nexport const screen = <column><Pill tone="quiet" /></column>;\n`
};

const opened: ContractReader[] = [];
const open = () => {
  const reader = new ContractReader(ts, dir, memory);
  opened.push(reader);
  return { reader, catalog: new ComponentCatalog(async () => reader, dir, { tsconfig: `${dir}/tsconfig.json` }) };
};

let reader: ContractReader;
let catalog: ComponentCatalog;

/** Makes the change, and gives the files described again for it. */
async function after(changes: Record<string, string | null>): Promise<string[]> {
  for (const [name, text] of Object.entries(changes)) {
    const file = `${dir}/${name}`;
    const event = text === null ? 'delete' : files.has(file) ? 'update' : 'create';
    if (text === null) {
      files.delete(file);
    } else {
      files.set(file, text);
    }
    reader.invalidate(file, event);
    catalog.invalidate(file);
  }
  const read = vi.spyOn(reader, 'readComponents');
  const kept = await catalog.entries();
  const again = read.mock.calls.map(([file]) => file.slice(dir.length + 1)).sort();
  read.mockRestore();
  const fresh = open();
  expect(kept).toEqual(await fresh.catalog.entries());
  fresh.reader.close();
  return again;
}

const toneOf = async (name: string) => {
  const entry = (await catalog.entries()).find(each => each.name === name);
  return (entry?.schema.inputs.properties as Record<string, Record<string, unknown>> | undefined)?.tone?.enum as
    | string[]
    | undefined;
};
const tones = async (name: string) => [...((await toneOf(name)) ?? [])].sort();

beforeEach(async () => {
  opened.splice(0).forEach(each => each.close());
  files.clear();
  Object.entries(START).forEach(([name, text]) => files.set(`${dir}/${name}`, text));
  ({ reader, catalog } = open());
  expect((await catalog.entries()).map(entry => entry.name).sort()).toEqual(['Badge', 'Chip', 'Header', 'Pill']);
});

afterAll(() => opened.forEach(each => each.close()));

// Every change here is checked against the catalog read again by a checker started afresh (`after`), on the real
// gesso-core and gesso-framework sources, as a project reads them: a program of some 600 files each time, about
// 250 ms alone and several times that with every core busy with the rest of the suite. That is the work these
// specs do, not a fault in what they check (a change itself updates the program in 25 to 40 ms).
describe('the catalog after a change', { timeout: 30_000 }, () => {
  it('describes nothing again for a screen, and counts its uses', async () => {
    expect(
      await after({ 'Screen.tsx': `import { Header } from './Header';\nexport const s = <Header title="a" />;\n` })
    ).toEqual([]);
    const used = Object.fromEntries((await catalog.entries()).map(entry => [entry.name, entry.usedIn]));
    expect(used).toMatchObject({ Header: ['Screen.tsx'], Pill: [] });
  });

  it('describes only the component that changed', async () => {
    expect(await after({ 'Header.ts': component('Header', '', '{ title: string; note?: string }') })).toEqual([
      'Header.ts'
    ]);
  });

  it('describes again, with any change, a component whose type the checker was not asked about', async () => {
    const sized = component('Sized', '', `{ tone: import('@sizes').Size }`);
    await after({ 'sizes.ts': `export type Size = 's' | 'm';\n`, 'Sized.ts': sized });
    expect(await after({ 'sizes.ts': `export type Size = 's' | 'm' | 'l';\n` })).toEqual(['Sized.ts']);
    expect(await tones('Sized')).toEqual(['l', 'm', 's']);
  });

  it('follows a type through the files between, an alias and an import in the type', async () => {
    expect(await tones('Pill')).toEqual(['loud', 'quiet']);
    expect(await after({ 'tones.ts': `export type Tone = 'quiet' | 'loud' | 'urgent';\n` })).toEqual([
      'Badge.ts',
      'Chip.ts',
      'Pill.ts'
    ]);
    for (const name of ['Pill', 'Badge', 'Chip']) {
      expect(await tones(name)).toEqual(['loud', 'quiet', 'urgent']);
    }
  });

  it('sees a file come where an import found none, and go', async () => {
    await after({ 'Late.ts': component('Late', `import type { Size } from './size';`, '{ tone: Size }') });
    expect(await after({ 'size.ts': `export type Size = 'small' | 'large';\n` })).toContain('Late.ts');
    expect(await tones('Late')).toEqual(['large', 'small']);
    expect(await after({ 'size.ts': null })).toContain('Late.ts');
    await after({ 'Late.ts': null });
    expect((await catalog.entries()).some(entry => entry.name === 'Late')).toBe(false);
  });

  it('describes everything again for what imports do not show', async () => {
    const all = ['Badge.ts', 'Chip.ts', 'Header.ts', 'Pill.ts'];
    expect(await after({ 'global.ts': `export {};\ndeclare global {\n  interface Window { a: 1 }\n}\n` })).toEqual(all);
    expect(await after({ 'ambient.d.ts': `declare const ambient: 1;\n` })).toEqual(all);
    expect(await after({ 'tsconfig.json': tsconfig({ strict: false }) })).toEqual(all);
    catalog.invalidate();
    expect(await after({})).toEqual(all);
    // Each of the four reads the project again whole, as well as against a checker started afresh: eight programs.
  });

  it('starts again when a change comes while it reads', async () => {
    catalog.invalidate();
    const read = reader.readComponents.bind(reader);
    let changed = false;
    const spy = vi.spyOn(reader, 'readComponents').mockImplementation((file, config) => {
      const reading = read(file, config);
      if (!changed) {
        changed = true;
        files.set(`${dir}/tones.ts`, `export type Tone = 'new';\n`);
        reader.invalidate(`${dir}/tones.ts`);
        catalog.invalidate(`${dir}/tones.ts`);
        // Long enough that the read rests before the next file.
        const until = performance.now() + 15;
        while (performance.now() < until);
      }
      return reading;
    });
    await catalog.entries();
    spy.mockRestore();
    expect(changed).toBe(true);
    // And nothing it read before the change is left over.
    expect(await after({})).toEqual([]);
  });
});

describe('importsIn', () => {
  it('finds every way a module names another', () => {
    expect(
      importsIn(
        `import a from './a';\nimport './b';\nexport * from "./c";\ntype D = import('./d').D;\nconst e = await import(\`./e\`);\n/// <reference path="f.d.ts" />`
      )
    ).toEqual(['./a', './b', './c', './d', './e', './f.d.ts']);
  });
});
