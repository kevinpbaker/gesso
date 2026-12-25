/**
 * How a worker's bundle is split, so that no chunk it loads on demand
 * imports the worker's entry chunk.
 *
 * Rolldown puts a module that the entry imports and a lazy chunk also
 * imports in the entry chunk, which the lazy chunk then imports. In
 * WebKit that runs the entry a second time: a worker's top-level module
 * is not in the module map an import looks in, so `import
 * './render.worker-<hash>.js'` from a lazy chunk fetches and evaluates
 * it as a new module. Chromium and Firefox find the one already
 * running.
 *
 * In a render worker the second run is a second application: `renderRoot`
 * sets `onmessage` again, to an app that never had `init`, and every
 * message from then on reaches it and not the one drawing. Calcwright's
 * desktop app on Linux (WebKitGTK) drew its first frame and nothing after
 * it, from the moment `Canvas2DAfterFirstFrame` loaded: no click, key or
 * resize got through, and a resized window showed that first frame
 * stretched to the new size. The lazy chunk also got its own copy of
 * every class the entry chunk defines, and of every module's state.
 *
 * So the modules a worker needs at start and a lazy chunk needs too go
 * into a chunk of their own, `worker-shared`. The entry chunk keeps only
 * what nothing loaded later imports, and imports the shared chunk, which
 * WebKit keeps in its module map as it does any imported module. A
 * worker that loads nothing on demand is not split: none of its modules
 * is shared.
 */

/** The chunk the modules a worker's start and its lazy chunks share go into. */
export const WORKER_SHARED_CHUNK = 'worker-shared';

/** What chunking reads of a module: Rolldown's `ModuleInfo`, as far as it is used here. */
export interface ChunkedModule {
  readonly isEntry: boolean;
  readonly importedIds: readonly string[];
  readonly dynamicallyImportedIds: readonly string[];
  readonly importers: readonly string[];
  readonly dynamicImporters: readonly string[];
}

/** What chunking passes a group's `name`: Rolldown's `ChunkingContext`. */
export interface ChunkingGraph {
  getModuleInfo(id: string): ChunkedModule | null;
}

/** The entry and the modules it shares with its lazy chunks, for one chunking pass. */
interface Pass {
  readonly entry: string;
  /** The entry's module as this pass gave it: the next pass gives another object. */
  readonly info: ChunkedModule;
  readonly shared: ReadonlySet<string>;
}

/**
 * The `name` of the group that collects them, for
 * `worker.rolldownOptions.output.codeSplitting`: the shared chunk's name
 * for a module the entry and a lazy chunk both import, null for the rest.
 *
 * Rolldown asks it once a module, so the modules are worked out on the
 * first question of a pass and kept for the rest of it. A worker build
 * bundles each worker apart with the same options, so the next pass is
 * another worker's: its entry's `ModuleInfo` is a different object, which
 * is how a pass is told from the last one.
 */
export function workerSharedChunk(): (id: string, graph: ChunkingGraph) => string | null {
  let pass: Pass | null = null;
  return (id, graph) => {
    if (pass === null || graph.getModuleInfo(pass.entry) !== pass.info) {
      const entry = entryOf(id, graph);
      const info = entry === null ? null : graph.getModuleInfo(entry);
      if (entry === null || info === null) {
        return null;
      }
      pass = { entry, info, shared: sharedWithLazyChunks(entry, graph) };
    }
    return pass.shared.has(id) ? WORKER_SHARED_CHUNK : null;
  };
}

/** The entry `id` is reached from, by its importers, static and dynamic; null when none is found. */
function entryOf(id: string, graph: ChunkingGraph): string | null {
  const seen = new Set<string>([id]);
  const queue = [id];
  for (let at = 0; at < queue.length; at++) {
    const info = graph.getModuleInfo(queue[at]!);
    if (info === null) {
      continue;
    }
    if (info.isEntry) {
      return queue[at]!;
    }
    for (const next of [...info.importers, ...info.dynamicImporters]) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return null;
}

/**
 * The modules the entry imports, directly or not, that a lazy chunk
 * imports as well: those a module loaded with `import()` imports
 * statically, itself among them.
 */
export function sharedWithLazyChunks(entry: string, graph: ChunkingGraph): ReadonlySet<string> {
  const atStart = staticClosure([entry], graph);
  const lazyHeads = new Set<string>();
  // Every module the entry can come to load, to find each `import()` in them.
  for (const id of staticAndDynamicClosure(entry, graph)) {
    for (const head of graph.getModuleInfo(id)?.dynamicallyImportedIds ?? []) {
      lazyHeads.add(head);
    }
  }
  const shared = new Set<string>();
  for (const id of staticClosure([...lazyHeads], graph)) {
    if (atStart.has(id) && id !== entry) {
      shared.add(id);
    }
  }
  return shared;
}

/** The modules `from` import statically, directly or not, `from` among them. */
function staticClosure(from: readonly string[], graph: ChunkingGraph): Set<string> {
  const seen = new Set<string>(from);
  const queue = [...from];
  for (let at = 0; at < queue.length; at++) {
    for (const next of graph.getModuleInfo(queue[at]!)?.importedIds ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

/** Every module reachable from `entry` by imports of either kind. */
function staticAndDynamicClosure(entry: string, graph: ChunkingGraph): Set<string> {
  const seen = new Set<string>([entry]);
  const queue = [entry];
  for (let at = 0; at < queue.length; at++) {
    const info = graph.getModuleInfo(queue[at]!);
    for (const next of [...(info?.importedIds ?? []), ...(info?.dynamicallyImportedIds ?? [])]) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}

/** The worker bundles' `codeSplitting`: the shared chunk, and Rolldown's own splitting for the rest. */
export function workerCodeSplitting(): { groups: { name: (id: string, graph: ChunkingGraph) => string | null }[] } {
  return { groups: [{ name: workerSharedChunk() }] };
}

/** Whether the application splits its workers' bundles itself, which the plugin then leaves alone. */
export function splitsItself(config: {
  readonly worker?: { readonly rolldownOptions?: unknown; readonly rollupOptions?: unknown };
}): boolean {
  return [config.worker?.rolldownOptions, config.worker?.rollupOptions].some(options => {
    const output = (options as { output?: unknown } | undefined)?.output;
    if (output === undefined) {
      return false;
    }
    return (Array.isArray(output) ? output : [output]).some(
      each =>
        typeof each === 'object' &&
        each !== null &&
        ('codeSplitting' in each || 'advancedChunks' in each || 'manualChunks' in each)
    );
  });
}
