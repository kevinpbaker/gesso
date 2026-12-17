import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import * as ts from 'typescript/unstable/sync';

import {
  ContractReader,
  declaresChannel,
  describeCalls,
  describedModule,
  type ComponentReading,
  type ContractReading
} from './contracts.ts';

/**
 * The real checker against a project held in memory: a directory that
 * exists only in `files`, with a tsconfig that maps `gesso-framework`
 * onto this workspace's source, so the token types are the ones an
 * application gets. Everything outside the directory falls through to
 * the disk.
 */
const framework = new URL('../../framework/src/index.ts', import.meta.url).pathname;
const core = new URL('../../core/src/index.ts', import.meta.url).pathname;
const dir = new URL('./__contracts__', import.meta.url).pathname;
const files = new Map<string, string>();

const memory: ts.APIOptions['fs'] = {
  directoryExists: path => (path === dir ? true : undefined),
  fileExists: path => (path.startsWith(`${dir}/`) ? files.has(path) : undefined),
  getAccessibleEntries: path =>
    path === dir ? { files: [...files.keys()].map(file => file.slice(dir.length + 1)), directories: [] } : undefined,
  readFile: path => (path.startsWith(`${dir}/`) ? (files.get(path) ?? null) : undefined),
  realpath: path => (path.startsWith(dir) ? path : undefined)
};

const CATALOG = `
import { defineChannel } from 'gesso-framework';
import type { ProductRow } from './rows';

type Status = 'loading' | 'ready' | 'error';

/**
 * The shop's catalogue.
 * @scope shop
 */
export const Catalog = defineChannel('catalog', {
  view: {
    /** Every product, in shelf order. */
    products: [] as readonly ProductRow[],
    status: 'loading' as Status,
    open: null as string | null,
    filters: {} as Record<string, boolean>,
    forgotten: [],
    when: null as Date | null,
    text: null as SharedArrayBuffer | null
  },
  commands: {} as {
    /**
     * Puts a product in the basket.
     * @param id The product's id.
     * @param quantity How many; one if left out.
     * @destructive
     * @confirm
     */
    addToCart(id: string, quantity?: number): void;
    /** @idempotent */
    select(...ids: string[]): void;
    /**
     * Empties the basket.
     * @confirm Empty the basket of {count} things?
     * @scope basket-admin
     */
    empty(count: number): void;
    /** @hidden */
    debugReset(): void;
    /** A picture of the product, as the file it came from. */
    attach(file: { name: string; bytes: Uint8Array }, thumbnail: ArrayBuffer | null): void;
  },
  queries: {} as {
    /**
     * Products whose name holds the text, without moving the shelf.
     * @param text What to look for.
     * @returns The products, best match first.
     */
    search(text: string, limit?: number): readonly ProductRow[];
    /** How many are in stock. */
    stock(id: string): Promise<number>;
    /** @hidden */
    debugDump(): string;
    restocked(id: string): Date;
  }
});

export const NOT_A_CHANNEL = 3;
`;

const ROWS = `
export interface ProductRow {
  /** The SKU. */
  readonly id: string;
  readonly name: string;
  readonly price?: number;
  readonly pair: readonly [number, string];
  readonly children: readonly ProductRow[];
}
`;

const LEGACY = `
import { channel } from 'gesso-framework';

export interface CounterView {
  /** The application's whole state. */
  count: number;
  dark: boolean;
  /**
   * Where each digit is drawn, for the page.
   * @hidden
   */
  layout: readonly number[];
}

export interface CounterCommands {
  /** @param by How far to count. */
  increment: (by: number) => void;
}

export const Counter = channel<CounterView, CounterCommands>('counter', { count: 0, dark: true, layout: [] });

/**
 * The barrier between the page's threads, for its own components.
 * @hidden
 */
export const Plumbing = channel<{ memory: number }, { poke(): void }>('plumbing', { memory: 0 });

/**
 * Kept from agents, with a value that cannot cross a thread.
 * @hidden
 */
export const Stamps = channel<{ at: Date }, {}>('stamps', { at: new Date(0) });
`;

const CONTROLS = `
import type { ComponentContext, Inputs } from 'gesso-framework';
import type { UiChild } from 'gesso-core';

export type Tone = 'neutral' | 'accent' | 'danger';

/** A length: points, or a share of the parent. */
export type Length = number | { readonly percent: number };

export interface LayoutProps {
  /** How wide. */
  width?: Length;
  height?: Length;
}

export interface PillProps extends LayoutProps {
  /** The word on it. */
  label: string;
  /**
   * Which ground it is painted on.
   * @default 'neutral'
   */
  tone?: Tone;
  /** @default 99 */
  max?: number;
  note?: string | null;
  onPress?: (count: number) => void;
  children?: UiChild;
  when?: Date;
}

/**
 * A pill: a word on a ground.
 *
 * The long note about pills.
 * @example <Pill label="Live" tone="accent" />
 */
export function Pill(inputs: Inputs<PillProps>, _ctx: ComponentContext): UiChild {
  return inputs.children.value!;
}

/** What a ticker shows. */
export interface TickerProps {
  readonly symbol: string;
}

/** @deprecated Use Pill. */
export function Ticker(inputs: Inputs<TickerProps>): UiChild {
  return inputs as unknown as UiChild;
}

export function formatCount(count: number): string {
  return String(count);
}

export const NOT_A_COMPONENT = 3;
`;

const COUNTER_VIEW = `
import { Component, input } from 'gesso-framework';
import type { UiChild } from 'gesso-core';

/** A count, with a label. */
export class CounterView extends Component {
  /** What it counts. */
  label = input('Count');
  step = input<number | undefined>(undefined);
  helper = 3;
  override render(): UiChild {
    return this as unknown as UiChild;
  }
}
`;

const LIBRARY = `
export { Pill, Ticker } from './controls';
export { CounterView } from './counterView';
export type { Tone } from './controls';
`;

let reader: ContractReader;
let catalog: ContractReading;
let legacy: ContractReading;
let library: ComponentReading;

beforeAll(() => {
  files.set(
    `${dir}/tsconfig.json`,
    JSON.stringify({
      compilerOptions: {
        strict: true,
        target: 'es2022',
        module: 'esnext',
        moduleResolution: 'bundler',
        noEmit: true,
        skipLibCheck: true,
        paths: { 'gesso-framework': [framework], 'gesso-core': [core] }
      },
      include: ['*.ts']
    })
  );
  files.set(`${dir}/catalog.ts`, CATALOG);
  files.set(`${dir}/rows.ts`, ROWS);
  files.set(`${dir}/counter.ts`, LEGACY);
  files.set(`${dir}/controls.ts`, CONTROLS);
  files.set(`${dir}/counterView.ts`, COUNTER_VIEW);
  files.set(`${dir}/library.ts`, LIBRARY);
  reader = new ContractReader(ts, dir, memory);
  catalog = reader.read(`${dir}/catalog.ts`);
  legacy = reader.read(`${dir}/counter.ts`);
  library = reader.readComponents(`${dir}/library.ts`);
});

afterAll(() => {
  reader.close();
});

describe('declaresChannel', () => {
  it('finds a channel declared with either function from gesso-framework', () => {
    expect(declaresChannel(CATALOG)).toBe(true);
    expect(declaresChannel(LEGACY)).toBe(true);
  });

  it('ignores a module that only imports a token, or a channel() from elsewhere', () => {
    expect(declaresChannel("import { Catalog } from './catalog';\nctx.channel(Catalog);")).toBe(false);
    expect(declaresChannel("import { channel } from './mine';\nchannel('x', {});")).toBe(false);
    expect(declaresChannel("// gesso-framework\nconst x = 'defineChannel(';")).toBe(false);
  });
});

describe('a contract, read by the checker', () => {
  it('describes exported tokens and nothing else', () => {
    expect([...catalog.channels.keys()]).toEqual(['Catalog']);
    expect(catalog.channels.get('Catalog')!.description).toBe("The shop's catalogue.");
    expect(catalog.channels.get('Catalog')!.scope).toBe('shop');
  });

  it('describes the view from types it had to resolve across files and aliases', () => {
    const view = catalog.channels.get('Catalog')!.view as {
      properties: Record<string, Record<string, unknown>>;
      required: string[];
      $defs: Record<string, { properties: Record<string, unknown>; required: string[] }>;
    };
    expect(view.properties.status).toEqual({ enum: ['error', 'loading', 'ready'] });
    expect(view.properties.open).toEqual({ anyOf: [{ type: 'string' }, { type: 'null' }] });
    // Shared memory is allowed in a view, and not a warning.
    expect(view.properties.text).toEqual({
      anyOf: [
        { type: 'string', description: 'Shared memory, shown as its size.', 'x-gesso-shared': true },
        { type: 'null' }
      ]
    });
    expect(view.properties.filters).toEqual({
      type: 'object',
      properties: {},
      additionalProperties: { type: 'boolean' }
    });
    expect(view.properties.products).toEqual({
      type: 'array',
      items: { $ref: '#/$defs/ProductRow' },
      description: 'Every product, in shelf order.'
    });
    // ProductRow contains itself, so it is described once and referred to.
    const row = view.$defs.ProductRow;
    expect(row.required).toEqual(['id', 'name', 'pair', 'children']);
    expect(row.properties.id).toEqual({ type: 'string', description: 'The SKU.' });
    expect(row.properties.pair).toEqual({
      type: 'array',
      prefixItems: [{ type: 'number' }, { type: 'string' }],
      items: false,
      minItems: 2
    });
    expect(row.properties.children).toEqual({ type: 'array', items: { $ref: '#/$defs/ProductRow' } });
  });

  it('describes each command by parameter name, with its annotations', () => {
    const { addToCart, select, debugReset } = catalog.channels.get('Catalog')!.commands;
    expect(addToCart).toEqual({
      description: 'Puts a product in the basket.',
      parameters: ['id', 'quantity'],
      input: {
        type: 'object',
        properties: {
          id: { type: 'string', description: "The product's id." },
          quantity: { type: 'number', description: 'How many; one if left out.' }
        },
        additionalProperties: false,
        required: ['id']
      },
      destructive: true,
      confirm: true
    });
    expect(select.rest).toBe(true);
    expect(select.idempotent).toBe(true);
    expect(select.input.properties).toEqual({ ids: { type: 'array', items: { type: 'string' } } });
    expect(debugReset).toMatchObject({ parameters: [], hidden: true });
    // A bare @confirm asks nothing in particular; with text, the text is the question.
    expect(addToCart.question).toBeUndefined();
    expect(catalog.channels.get('Catalog')!.commands.empty).toMatchObject({
      confirm: true,
      question: 'Empty the basket of {count} things?',
      scope: 'basket-admin'
    });
    expect(addToCart.scope).toBeUndefined();
  });

  it('lets a command carry bytes, described as base64 tagged with what they become', () => {
    const { attach } = catalog.channels.get('Catalog')!.commands;
    expect(attach.input.properties).toEqual({
      file: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          bytes: { type: 'string', contentEncoding: 'base64', 'x-gesso-binary': 'Uint8Array' }
        },
        required: ['name', 'bytes']
      },
      thumbnail: {
        anyOf: [{ type: 'string', contentEncoding: 'base64', 'x-gesso-binary': 'ArrayBuffer' }, { type: 'null' }]
      }
    });
    // Bytes in a command are not a warning; bytes in a view still are.
    expect(catalog.warnings.some(warning => warning.includes('attach'))).toBe(false);
  });

  it('describes each query as a command, with what it returns, and checks its answer is plain data', () => {
    const { search, stock, debugDump, restocked } = catalog.channels.get('Catalog')!.queries!;
    expect(search).toEqual({
      description: 'Products whose name holds the text, without moving the shelf.',
      returns: 'The products, best match first.',
      parameters: ['text', 'limit'],
      input: {
        type: 'object',
        properties: { text: { type: 'string', description: 'What to look for.' }, limit: { type: 'number' } },
        additionalProperties: false,
        required: ['text']
      }
    });
    // A query that waits is checked by what it waits for, and a promise is not a warning.
    expect(stock).toMatchObject({ description: 'How many are in stock.', parameters: ['id'] });
    expect(debugDump).toMatchObject({ hidden: true });
    expect(restocked.parameters).toEqual(['id']);
    // A token with no queries has none written.
    expect(legacy.channels.get('Counter')!.queries).toBeUndefined();
  });

  it('names what it could not describe, and where', () => {
    expect(catalog.warnings).toEqual([
      expect.stringContaining('Catalog.view.forgotten[] is never'),
      'Catalog.view.when is a Date, which is not plain data and cannot cross a channel.',
      'Catalog.queries.restocked() is a Date, which is not plain data and cannot cross a channel.'
    ]);
  });

  it('reads the older two-interface form, @param on a command written as a property, and a view key kept from agents', () => {
    const counter = legacy.channels.get('Counter')!;
    expect(counter.view).toEqual({
      type: 'object',
      properties: {
        count: { type: 'number', description: "The application's whole state." },
        dark: { type: 'boolean' },
        layout: { type: 'array', items: { type: 'number' }, description: 'Where each digit is drawn, for the page.' }
      },
      required: ['count', 'dark', 'layout']
    });
    expect(counter.hidden).toEqual(['layout']);
    expect(counter.internal).toBeUndefined();
    // Kept from agents whole: nothing reads its schema, so none is written.
    expect(legacy.channels.get('Plumbing')).toEqual({
      internal: true,
      description: "The barrier between the page's threads, for its own components.",
      view: { type: 'object' },
      commands: {}
    });
    expect(catalog.channels.get('Catalog')!.hidden).toBeUndefined();
    expect(counter.commands.increment.input.properties).toEqual({
      by: { type: 'number', description: 'How far to count.' }
    });
    // Its schema is not written, but its contract is still read for what cannot cross a thread.
    expect(legacy.channels.get('Stamps')!.view).toEqual({ type: 'object' });
    expect(legacy.warnings).toEqual(['Stamps.view.at is a Date, which is not plain data and cannot cross a channel.']);
  });

  it('closes the checker after its idle time, and the next read starts one that sees what changed meanwhile', () => {
    vi.useFakeTimers();
    let opened = 0;
    let closed = 0;
    class Counted extends ts.API {
      constructor(options: ts.APIOptions) {
        super(options);
        opened += 1;
      }
      override close(): void {
        closed += 1;
        super.close();
      }
    }
    const idle = new ContractReader({ ...ts, API: Counted } as typeof ts, dir, memory, 1000);
    try {
      const file = `${dir}/counter.ts`;
      files.set(file, LEGACY);
      expect(idle.read(file).channels.has('Counter')).toBe(true);
      vi.advanceTimersByTime(999);
      idle.read(file);
      vi.advanceTimersByTime(999);
      expect([opened, closed]).toEqual([1, 0]);
      vi.advanceTimersByTime(1);
      expect([opened, closed]).toEqual([1, 1]);

      files.set(file, LEGACY.replace('dark: boolean;', 'dark: boolean;\n  label: string;'));
      idle.invalidate(file);
      const view = idle.read(file).channels.get('Counter')!.view as { properties: Record<string, unknown> };
      expect(Object.keys(view.properties)).toContain('label');
      expect(opened).toBe(2);
    } finally {
      idle.close();
      vi.useRealTimers();
    }
  });

  it('keeps only the snapshot of the last read: the ones before are disposed', () => {
    const taken: ts.Snapshot[] = [];
    class Counted extends ts.API {
      override updateSnapshot(params?: Parameters<ts.API['updateSnapshot']>[0]): ts.Snapshot {
        const snapshot = super.updateSnapshot(params);
        taken.push(snapshot);
        return snapshot;
      }
    }
    const counted = new ContractReader({ ...ts, API: Counted } as typeof ts, dir, memory);
    try {
      const file = `${dir}/counter.ts`;
      files.set(file, LEGACY);
      for (let read = 0; read < 3; read++) {
        counted.invalidate(file);
        expect(counted.read(file).channels.has('Counter')).toBe(true);
        expect(counted.readComponents(`${dir}/library.ts`).components.has('Pill')).toBe(true);
      }
      expect(taken.length).toBeGreaterThan(3);
      expect(taken.filter(snapshot => !snapshot.isDisposed())).toEqual([taken.at(-1)]);
    } finally {
      counted.close();
    }
    expect(taken.every(snapshot => snapshot.isDisposed())).toBe(true);
  });

  it('reads components file after file on one program: a file it was not told changed is not read again', () => {
    // Told every file it opened had changed, the checker built its program again for each one: a catalog of
    // a hundred components spent a second on it, and over five under a loaded machine.
    const changes: unknown[] = [];
    class Counted extends ts.API {
      override updateSnapshot(params?: Parameters<ts.API['updateSnapshot']>[0]): ts.Snapshot {
        const files = params?.fileChanges as { changed?: string[]; created?: string[]; deleted?: string[] } | undefined;
        if (
          files !== undefined &&
          !Array.isArray(files) &&
          [...(files.changed ?? []), ...(files.created ?? []), ...(files.deleted ?? [])].length > 0
        ) {
          changes.push(files);
        }
        return super.updateSnapshot(params);
      }
    }
    const counted = new ContractReader({ ...ts, API: Counted } as typeof ts, dir, memory);
    try {
      for (const file of ['library.ts', 'controls.ts', 'counterView.ts', 'library.ts']) {
        counted.readComponents(`${dir}/${file}`);
      }
      expect(changes).toEqual([]);
      // Told, it reads the edit.
      files.set(
        `${dir}/controls.ts`,
        CONTROLS.replace(
          '  /** The word on it. */\n  label: string;',
          '  /** The word on it. */\n  label: string;\n  hint?: string;'
        )
      );
      counted.invalidate(`${dir}/controls.ts`);
      const pill = counted.readComponents(`${dir}/library.ts`).components.get('Pill')!.inputs as {
        properties: Record<string, unknown>;
      };
      expect(Object.keys(pill.properties)).toContain('hint');
      expect(changes).toHaveLength(1);
    } finally {
      files.set(`${dir}/controls.ts`, CONTROLS);
      counted.close();
    }
  });

  it('sees an edit once it is told the file changed', () => {
    const file = `${dir}/counter.ts`;
    files.set(file, LEGACY.replace('dark: boolean;', 'dark: boolean;\n  label: string;'));
    reader.invalidate(file);
    const view = reader.read(file).channels.get('Counter')!.view as { properties: Record<string, unknown> };
    expect(Object.keys(view.properties)).toEqual(['count', 'dark', 'label', 'layout']);
  });
});

describe('components, read by the checker', () => {
  type Inputs = {
    properties: Record<string, Record<string, unknown>>;
    required?: string[];
    $defs?: Record<string, unknown>;
  };
  const inputsOf = (name: string) => library.components.get(name)!.inputs as Inputs;

  it('finds the components a library re-exports, and nothing else it exports', () => {
    expect([...library.components.keys()]).toEqual(['Pill', 'Ticker', 'CounterView']);
    expect(library.warnings).toEqual([]);
  });

  it('says what a component is for, from its JSDoc, with its examples', () => {
    const pill = library.components.get('Pill')!;
    expect(pill.summary).toBe('A pill: a word on a ground.');
    expect(pill.description).toContain('The long note about pills.');
    expect(pill.examples).toEqual(['<Pill label="Live" tone="accent" />']);
  });

  it("falls back to the props type's JSDoc, and says when a component is deprecated", () => {
    const ticker = library.components.get('Ticker')!;
    expect(ticker.summary).toBe('What a ticker shows.');
    expect(ticker.deprecated).toBe('Use Pill.');
  });

  it('describes each input with its type as TypeScript writes it, its JSDoc and its default', () => {
    const inputs = inputsOf('Pill');
    expect(inputs.required).toEqual(['label']);
    expect(inputs.properties.label).toEqual({
      type: 'string',
      'x-gesso-type': 'string',
      description: 'The word on it.'
    });
    expect(inputs.properties.tone).toEqual({
      enum: ['accent', 'danger', 'neutral'],
      'x-gesso-type': 'Tone',
      description: 'Which ground it is painted on.',
      default: 'neutral'
    });
    expect(inputs.properties.max).toEqual({ type: 'number', 'x-gesso-type': 'number', default: 99 });
    expect(inputs.properties.note).toEqual({
      anyOf: [{ type: 'string' }, { type: 'null' }],
      'x-gesso-type': 'string | null'
    });
  });

  it('names callbacks, children and what only code can make, rather than rejecting them', () => {
    const { properties } = inputsOf('Pill');
    expect(properties.onPress).toEqual({ 'x-gesso-callback': true, 'x-gesso-type': '(count: number) => void' });
    expect(properties.children).toEqual({ 'x-gesso-child': true, 'x-gesso-type': 'UiChild' });
    expect(properties.when).toEqual({ 'x-gesso-type': 'Date' });
  });

  it('describes a shared type once, and says which props type an inherited input came from', () => {
    const inputs = inputsOf('Pill');
    expect(inputs.properties.width).toEqual({
      $ref: '#/$defs/Length',
      'x-gesso-type': 'Length',
      description: 'How wide.',
      'x-gesso-from': 'LayoutProps'
    });
    expect(inputs.properties.height!.$ref).toBe('#/$defs/Length');
    expect(Object.keys(inputs.$defs!)).toEqual(['Length']);
  });

  it("reads a class component's input cells as its inputs, all of them optional", () => {
    const counter = library.components.get('CounterView')!;
    const inputs = counter.inputs as Inputs;
    expect(counter.summary).toBe('A count, with a label.');
    expect(Object.keys(inputs.properties)).toEqual(['label', 'step']);
    expect(inputs.properties.label).toEqual({
      type: 'string',
      'x-gesso-type': 'string',
      description: 'What it counts.'
    });
    expect(inputs.required).toBeUndefined();
  });
});

describe('describeCalls', () => {
  it('appends one call per channel, importing describeChannel under a name nobody uses', () => {
    const code = describeCalls(new Map([['Catalog', { view: {}, commands: {} }]]));
    expect(code).toContain("import { describeChannel as __gessoDescribeChannel } from 'gesso-framework';");
    expect(code).toContain('__gessoDescribeChannel(Catalog, {"view":{},"commands":{}});');
  });
});

describe('describedModule', () => {
  const schema = { view: {}, commands: {} };

  it('imports each token from its contract, relative to where the module goes, and describes it', () => {
    const module = describedModule(
      [
        { file: '/app/src/shared/Counter.ts', channels: new Map([['Counter', schema]]) },
        {
          file: '/app/src/notes/notes.contract.ts',
          channels: new Map([
            ['Notes', schema],
            ['Tags', schema]
          ])
        },
        { file: '/app/src/shared/empty.ts', channels: new Map() }
      ],
      '/app/src/shared/channels.described.ts'
    );
    expect(module).toContain("import { describeChannel } from 'gesso-framework';");
    expect(module).toContain("import { Counter } from './Counter';");
    expect(module).toContain("import { Notes, Tags } from '../notes/notes.contract';");
    expect(module).not.toContain('empty');
    expect(module).toContain('describeChannel(Counter, {');
    expect(module.match(/describeChannel\(/g)).toHaveLength(3);
  });

  it('writes imports with / from Windows paths, as on POSIX', () => {
    const module = describedModule(
      [
        { file: 'D:\\app\\src\\shared\\Counter.ts', channels: new Map([['Counter', schema]]) },
        { file: 'D:\\app\\src\\notes\\notes.contract.ts', channels: new Map([['Notes', schema]]) }
      ],
      'D:\\app\\src\\shared\\channels.described.ts'
    );
    expect(module).toContain("import { Counter } from './Counter';");
    expect(module).toContain("import { Notes } from '../notes/notes.contract';");
    expect(module).not.toContain('\\');
  });
});
