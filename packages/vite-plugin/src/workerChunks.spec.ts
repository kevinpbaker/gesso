import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { build, type Rolldown } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';

import { gesso } from './index.ts';
import {
  sharedWithLazyChunks,
  splitsItself,
  WORKER_SHARED_CHUNK,
  workerSharedChunk,
  type ChunkedModule,
  type ChunkingGraph
} from './workerChunks.ts';

/** A module graph from `id: [static imports, dynamic imports]`, the first module the entry. */
function graphOf(edges: Record<string, [string[], string[]?]>): ChunkingGraph {
  const ids = Object.keys(edges);
  const infos = new Map<string, ChunkedModule>();
  for (const id of ids) {
    const [importedIds, dynamicallyImportedIds = []] = edges[id]!;
    infos.set(id, {
      isEntry: id === ids[0],
      importedIds,
      dynamicallyImportedIds,
      importers: ids.filter(other => edges[other]![0].includes(id)),
      dynamicImporters: ids.filter(other => (edges[other]![1] ?? []).includes(id))
    });
  }
  return { getModuleInfo: id => infos.get(id) ?? null };
}

describe('the modules a worker shares with its lazy chunks', () => {
  it('are those it imports at start that a lazy chunk imports too', () => {
    const graph = graphOf({
      entry: [['app', 'core'], ['lazy']],
      app: [['core', 'startOnly']],
      core: [['util']],
      util: [[]],
      startOnly: [[]],
      lazy: [['core', 'lazyOnly']],
      lazyOnly: [[]]
    });
    expect([...sharedWithLazyChunks('entry', graph)].sort()).toEqual(['core', 'util']);
  });

  it('take in a module loaded lazily that the start imports as well', () => {
    // `import('./core')` of a module the entry chunk holds imports the entry chunk.
    const graph = graphOf({ entry: [['core'], ['core']], core: [[]] });
    expect([...sharedWithLazyChunks('entry', graph)]).toEqual(['core']);
  });

  it('leave out what only lazy chunks share, which would otherwise load at start', () => {
    const graph = graphOf({
      entry: [['app'], ['a', 'b']],
      app: [[]],
      a: [['both']],
      b: [['both']],
      both: [[]]
    });
    expect(sharedWithLazyChunks('entry', graph).size).toBe(0);
  });

  it('are none for a worker that loads nothing later', () => {
    expect(sharedWithLazyChunks('entry', graphOf({ entry: [['app']], app: [[]] })).size).toBe(0);
  });

  it('are worked out again for the next worker bundled with the same options', () => {
    const name = workerSharedChunk();
    const first = graphOf({ entry: [['core'], ['lazy']], core: [[]], lazy: [['core']] });
    expect(name('core', first)).toBe(WORKER_SHARED_CHUNK);
    expect(name('lazy', first)).toBeNull();
    // Another worker, another pass: its modules are other objects, though an id is the same.
    const second = graphOf({ entry: [['core']], core: [[]] });
    expect(name('core', second)).toBeNull();
  });
});

describe('whether an application splits its workers itself', () => {
  it('is said by a chunking option of its own', () => {
    expect(splitsItself({ worker: { rolldownOptions: { output: { codeSplitting: false } } } })).toBe(true);
    expect(splitsItself({ worker: { rollupOptions: { output: [{ manualChunks: {} }] } } })).toBe(true);
    expect(splitsItself({ worker: { rolldownOptions: { output: { entryFileNames: '[name].js' } } } })).toBe(false);
    expect(splitsItself({})).toBe(false);
  });
});

describe("a worker's bundle", () => {
  let dir: string | null = null;
  afterEach(() => {
    if (dir !== null) {
      rmSync(dir, { recursive: true, force: true });
      dir = null;
    }
  });

  /** The built worker's chunks, by file name, with what each imports. */
  async function builtWorker(): Promise<{ entry: string; chunks: Map<string, string> }> {
    dir = mkdtempSync(join(tmpdir(), 'gesso-worker-chunks-'));
    writeFileSync(join(dir, 'index.html'), '<script type="module" src="./main.ts"></script>\n');
    writeFileSync(join(dir, 'main.ts'), "new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });\n");
    writeFileSync(
      join(dir, 'worker.ts'),
      "import { shared } from './shared.ts';\nself.onmessage = async () => postMessage(shared() + (await import('./lazy.ts')).later());\n"
    );
    writeFileSync(
      join(dir, 'lazy.ts'),
      "import { shared } from './shared.ts';\nexport function later() { return shared() * 2; }\n"
    );
    writeFileSync(join(dir, 'shared.ts'), 'export function shared() { return 1; }\n');
    const output = (await build({
      root: dir,
      configFile: false,
      logLevel: 'silent',
      plugins: [gesso({ agent: false, catalog: false, channelSchemas: false })],
      build: { write: false, minify: false }
    })) as Rolldown.RolldownOutput;
    const chunks = new Map<string, string>();
    for (const item of output.output) {
      const code = item.type === 'chunk' ? item.code : typeof item.source === 'string' ? item.source : '';
      if (item.fileName.endsWith('.js')) {
        chunks.set(item.fileName.replace(/^assets\//, ''), code);
      }
    }
    const entry = [...chunks.keys()].find(name => name.startsWith('worker-') && !name.startsWith(WORKER_SHARED_CHUNK));
    expect(entry).toBeDefined();
    return { entry: entry!, chunks };
  }

  it('has no chunk that imports its entry, which WebKit would run a second time', async () => {
    // Calcwright's desktop app on Linux drew its first frame and nothing
    // after: the chunk the render worker loads after that frame imported
    // the entry chunk, WebKitGTK ran it again, and the second
    // `renderRoot` took every message from the one drawing.
    const { entry, chunks } = await builtWorker();
    const importers = [...chunks].filter(([name, code]) => name !== entry && code.includes(`./${entry}`));
    expect(importers.map(([name]) => name)).toEqual([]);
    expect(chunks.get(entry)).toContain(WORKER_SHARED_CHUNK);
    const lazy = [...chunks].find(([name]) => name.startsWith('lazy-'));
    expect(lazy?.[1]).toContain(WORKER_SHARED_CHUNK);
  });
});
