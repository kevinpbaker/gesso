import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  defaultClientConditions,
  type EnvironmentModuleGraph,
  type EnvironmentModuleNode,
  type Plugin,
  type UserConfig
} from 'vite';

import {
  AGENT_PATH,
  connectLines,
  createAgentBridge,
  networkLine,
  type BridgeRequest,
  type BridgeResponse,
  type BridgeSocket,
  type DevPrompt,
  type LocalTools,
  type PageMemory,
  type RememberedPage
} from './agent.ts';
import { CATALOG_INSTRUCTIONS, CATALOG_TOOLS, ComponentCatalog, type CatalogLibrary } from './catalog.ts';
import { ContractReader, declaresChannel, describeCalls, type TypeScriptApi } from './contracts.ts';
import { wholePath } from './paths.ts';
import { transformRenderWorker } from './render.ts';
import { agentReadiness } from './readiness.ts';
import {
  findShellCall,
  transformShell,
  transformSyncShell,
  type DevtoolsPluginOptions,
  type WorkerEntries
} from './shell.ts';
import { splitsItself, workerCodeSplitting } from './workerChunks.ts';

export {
  ContractReader,
  describedModule,
  type ComponentReading,
  type ComponentSchemaOut,
  type ContractReading
} from './contracts.ts';
export {
  ComponentCatalog,
  mayDeclareComponent,
  type CatalogEntry,
  type CatalogLibrary,
  type ComponentCatalogOptions
} from './catalog.ts';
export type { DevPrompt } from './agent.ts';
export { transformRenderWorker, type RenderWiring } from './render.ts';
export {
  findShellCall,
  transformShell,
  transformSyncShell,
  type DevtoolsPluginOptions,
  type ShellCall,
  type ShellTransformOptions,
  type WorkerEntries
} from './shell.ts';
export { blankLiterals, findCall, findCalls, firstArgumentName, importSources, type CallSite } from './source.ts';

/**
 * `gesso-vite-plugin` — the plumbing between saving a file and seeing
 * the result.
 *
 * A Gesso application is three files either side of a thread barrier
 *, and until now the barrier cost the author four
 * incantations: `new Worker(new URL('./RenderWorker.ts',
 * import.meta.url), { type: 'module' })` twice, because only a literal
 * gets a chunk; `import.meta.hot.accept` with the root module named by
 * hand; and `mountErrorOverlay` wired to `onError`, without which a
 * worker exception reaches a console nobody has selected. None of them
 * is a decision. All of them are written the same way in every
 * application, and getting one wrong fails silently.
 *
 * The three-file shape stays. What this removes is the incantations,
 * and what it adds is the one diagnostic that cannot be read off the
 * screen: a save that reloads the page rather than replacing a module,
 * which traces to the root module having a
 * main-thread importer and which otherwise looks like HMR simply not
 * working.
 *
 *   // vite.config.ts
 *   import { gesso } from 'gesso-vite-plugin';
 *   export default defineConfig({ plugins: [gesso()] });
 *
 *   // main.ts
 *   createApp({ history: { mode: 'path' } }).mount('#app');
 *
 * The literal construction stays supported and stays documented: the
 * plugin merges its factories *under* the options the author wrote, so
 * a hand-written `renderWorker` wins and an application that would
 * rather say it out loud can.
 */
export interface GessoPluginOptions {
  /**
   * The render worker entry, as a specifier the shell module could
   * import. By default the plugin tries the names below, in order, and
   * uses the first that resolves beside the shell.
   */
  readonly renderWorker?: string;
  /**
   * The application worker entry, or false for an application that has
   * none. By default the plugin looks for it and leaves it out when
   * there is nothing to find, which is the single-worker shape the
   * scaffold produces.
   */
  readonly appLogicWorker?: string | false;
  /**
   * Wire `gesso-devtools`'s error overlay into `onError` (default
   * true). Only ever in a dev server: a build carries no reference to
   * the package. An `onError` the app passes is called too, after the
   * overlay, so an app that keeps its own errors keeps them in
   * development as well.
   */
  readonly overlay?: boolean;
  /**
   * Put the devtools panel in the page, behind a button in the corner
   * and `Alt+Shift+D` (default true, when the project has
   * `gesso-devtools`). Only ever in a dev server, like the overlay. An
   * object moves the button or changes the key; see `mountDevtools`.
   */
  readonly devtools?: boolean | DevtoolsPluginOptions;
  /** Emit the `import.meta.hot.accept` wiring (default true). */
  readonly hmr?: boolean;
  /**
   * Report a save that will reload the page instead of replacing a
   * module (default true).
   */
  readonly diagnostics?: boolean;
  /**
   * Resolve a dependency's `worker` export ahead of its `browser` one
   * (default true). See {@link workerConditions}.
   */
  readonly workerConditions?: boolean;
  /**
   * Describe every channel the application declares as JSON Schema,
   * read from the contract's types and JSDoc, and attach it to the
   * token with `describeChannel` (default true). It is what lets an AI
   * agent, or anything else that meets the application only at run
   * time, ask a channel what it holds and what its commands take.
   *
   * Needs TypeScript 7, whose checker does the reading. Without it the
   * plugin says so once and carries on undescribed.
   */
  readonly channelSchemas?: boolean;
  /**
   * Close TypeScript's checker after this many milliseconds without a
   * read, and start a new one at the next (default 0, never). The
   * checker reads channels and the component catalog, and its process
   * holds about half a gigabyte for a real project: an editor that
   * keeps several dev servers open can give that back while nobody
   * asks. A read after the close costs what the first one did.
   */
  readonly checkerIdleMs?: number;
  /**
   * Serve MCP at `/__gesso/mcp` (or `agentPath`) while the dev server
   * runs, so an AI agent can read the open page's channels and send
   * their commands (default true). Development only: a build carries
   * none of it.
   */
  readonly agent?: boolean;
  /**
   * The path MCP is served at, and so the address the lines the dev
   * server prints give (default `/__gesso/mcp`). `/__gesso/mcp` keeps
   * answering too, so an agent connected before the path changed still
   * reaches it.
   */
  readonly agentPath?: string;
  /**
   * Say, while the dev server runs, what in a channel's contract an
   * agent will struggle with: commands with no JSDoc, an undescribed
   * one whose name says it may not be undone and that nothing marks
   * `@destructive` or `@confirm`, and inputs that are bare number codes
   * (default true while `agent` is on). One warning per channel, again
   * only when what it says changes.
   */
  readonly agentReadiness?: boolean;
  /**
   * The name an agent lists the endpoint under, and so the prefix of
   * its tools' names in most agents (`mcp__my-app__…`): the lines the
   * dev server prints to connect one use it. Default the root folder's
   * name.
   */
  readonly agentName?: string;
  /**
   * Lets agents on other machines use the endpoint of a dev server that
   * listens on the network (`--host`): each request from one must carry
   * this as `Authorization: Bearer <token>`. Without it the endpoint
   * answers only the machine the server runs on, which needs no token
   * either way. An agent can do in the app what the person can, so make it
   * long and random, and keep it out of the repository:
   * `agentToken: process.env.AGENT_TOKEN`.
   */
  readonly agentToken?: string;
  /** The application's version, which an agent is told with its name as it connects. */
  readonly agentVersion?: string;
  /**
   * What an agent is told when it connects, after what the catalog
   * says: how this application is meant to be worked with, for one
   * whose tools are best used in an order.
   */
  readonly agentInstructions?: string;
  /**
   * Prompts the person can run in their agent, most agents' slash
   * commands: a message written once, `{{name}}` for each argument they
   * fill in. Offered whether or not a page is open.
   */
  readonly agentPrompts?: readonly DevPrompt[];
  /**
   * Whether an agent's tool call may go ahead: undefined to let it, or
   * what the agent is told instead. Checked on the server for every
   * call, the page's tools and the catalog's alike.
   */
  readonly agentGate?: (tool: string, args: Readonly<Record<string, unknown>> | undefined) => string | undefined;
  /**
   * Offer the project's components to an agent over the same endpoint,
   * as `library_overview`, `library_search` and `library_get` (default
   * true while `agent` is on). The components are the project's own,
   * read from the files its tsconfig includes, and `gesso-components`'
   * when the project has it; name libraries in `libraries` to offer
   * others instead.
   */
  readonly catalog?:
    | boolean
    | {
        /**
         * The project whose components these are, absolute (default
         * Vite's root). An application that designs another, such as a
         * design editor serving a project from its own folder, names it.
         */
        readonly root?: string;
        /** The tsconfig whose files are the project's source (default `tsconfig.json` in `root`). */
        readonly tsconfig?: string;
        /**
         * Packages whose components join the project's own, by the name
         * they are imported by (default `['gesso-components']`, left out
         * without a word when the project does not have it). `[]` offers
         * the project's own alone.
         */
        readonly libraries?: readonly string[];
        /** Folders under the root that are not the project's components nor uses of them: generated code, say. */
        readonly exclude?: readonly string[];
      };
}

/**
 * The export conditions a Gesso application resolves its dependencies
 * with: `worker` ahead of Vite's defaults.
 *
 * A Gesso application's code runs in workers, and Vite resolves every
 * dependency with the `browser` condition, which is the right call for
 * a page and the wrong one for a worker: a package's browser build may
 * reach for `document`. `decode-named-character-reference`, which every
 * markdown parser built on micromark imports, does exactly that, and a
 * render worker that imported one died on start with "document is not
 * defined". The same package publishes a `worker` build, as packages
 * with a DOM-only browser build tend to. A package's own export order
 * decides between the two, and those list `worker` first.
 *
 * The main thread resolves the same way. A worker build runs in a page
 * as well, and the shell imports little beyond Gesso itself.
 *
 * `es2015` is rxjs's name for its build with native classes and
 * generators. Without it a bundler gets the ES5 one, whose classes are
 * functions wired up by tslib: 1.4 to 1.8 kB more gzipped in a render
 * worker, for browsers that have no `OffscreenCanvas` to run one in.
 */
export const workerConditions: readonly string[] = ['worker', 'es2015', ...defaultClientConditions];

/**
 * Where a render worker entry is looked for, beside the shell.
 *
 * Ordered so that a name that says what the file is beats the generic
 * one: an application with both `RenderWorker.ts` and `worker.ts` means
 * the first, and the scaffold, which has only `worker.ts`, still
 * resolves. Each is tried as `.ts` and then as `.tsx`, because a worker
 * that names its root in JSX is the same file with a different ending.
 */
const RENDER_WORKER_NAMES = bothEndings('./RenderWorker', './render.worker', './app.render.worker', './worker');

/** Where an application worker entry is looked for, beside the shell. */
const APP_WORKER_NAMES = bothEndings('./AppWorker', './app.worker', './app.logic.worker');

function bothEndings(...stems: readonly string[]): readonly string[] {
  return stems.flatMap(stem => [`${stem}.ts`, `${stem}.tsx`]);
}

/** Modules the plugin will read: the application's own source, not its dependencies. */
const SOURCE = /\.(?:[cm]?[jt]sx?)(?:$|\?)/;

export function gesso(options: GessoPluginOptions = {}): Plugin {
  let serving = false;
  /** The shell module, once one has been transformed. */
  let shellId: string | null = null;
  /** The render worker entry, once the shell has named it. */
  let renderWorkerId: string | null = null;
  /** What `agentReadiness` last said of each contract, so it is said again only when it changes. */
  const readinessSaid = new Map<string, string>();
  /** Files already reported as reloading, so a save is not a stream of warnings. */
  const reported = new Set<string>();
  /** The checker, started by the first contract, or null once it is known to be unavailable. */
  let contracts: Promise<ContractReader | null> | undefined;
  let root = '';
  /** The project's components, offered to an agent while the dev server runs. */
  let catalog: ComponentCatalog | null = null;
  const readerFor = (warn: (message: string) => void): Promise<ContractReader | null> =>
    (contracts ??= import('typescript/unstable/sync').then(
      ts => new ContractReader(ts as TypeScriptApi, root, undefined, options.checkerIdleMs ?? 0),
      () => {
        warn(
          'Channels are not described, because TypeScript 7 is not installed. Add `typescript` (7 or later) to ' +
            'devDependencies, or pass `channelSchemas: false` to stop this message.'
        );
        return null;
      }
    ));
  const closeContracts = async () => {
    const reader = await contracts;
    reader?.close();
    contracts = undefined;
  };
  /** The module with its channels described, and the channels, or null when it declares none. */
  const describeContract = async (code: string, id: string, warn: (message: string) => void) => {
    if (
      options.channelSchemas === false ||
      !SOURCE.test(id) ||
      id.includes('/node_modules/') ||
      !declaresChannel(code)
    ) {
      return null;
    }
    const reader = await readerFor(warn);
    if (reader === null) {
      return null;
    }
    const reading = reader.read(id.replace(/\?.*$/, ''));
    reading.warnings.forEach(warn);
    return reading.channels.size > 0
      ? { code: code + describeCalls(reading.channels), channels: reading.channels }
      : null;
  };
  /**
   * The same description, for a worker's bundle.
   *
   * A build bundles each worker with `worker.plugins` rather than with
   * the plugins of the page, and a contract is imported by workers far
   * more often than by the page, so without this a build would describe
   * almost nothing. A dev server runs every module through the main
   * plugins and does not need it. Each worker bundle closes the checker
   * when it is done, because nothing guarantees another bundle follows
   * to close it; the next contract starts it again.
   */
  const workerContracts: Plugin = {
    name: 'gesso:channel-schemas',
    enforce: 'pre',
    async transform(code, id) {
      const described = await describeContract(code, id, message => this.warn(message));
      return described === null ? null : { code: described.code, map: null };
    },
    async closeBundle() {
      await closeContracts();
    }
  };

  return {
    name: 'gesso',
    // Before Vite's own worker and asset plugins, which are what turn
    // the emitted `new Worker(new URL(...))` into a chunk, and before
    // the TypeScript transform, so the module still reads as it was
    // written.
    enforce: 'pre',

    config(config, env): UserConfig {
      return {
        ...(options.workerConditions === false ? {} : { resolve: { conditions: [...workerConditions] } }),
        ...(env.command === 'serve' ? { optimizeDeps: { rolldownOptions: { plugins: [scanShell(options)] } } } : {}),
        // Module workers, which is what the plugin constructs, so a worker
        // can load a chunk on demand. Vite builds workers as IIFE unless
        // told otherwise, and an IIFE cannot split: a dynamic import in
        // the render worker was inlined, and a markdown editor's HTML
        // parser, loaded only on a paste, went into every page load.
        worker: {
          ...(config.worker?.format === undefined ? { format: 'es' as const } : {}),
          // No lazy chunk imports a worker's entry chunk, which WebKit runs again (`workerChunks.ts`).
          ...(splitsItself(config) ? {} : { rolldownOptions: { output: { codeSplitting: workerCodeSplitting() } } }),
          // Vite concatenates this with the application's own.
          ...(options.channelSchemas === false ? {} : { plugins: () => [workerContracts] })
        }
      };
    },

    configResolved(config) {
      serving = config.command === 'serve';
      root = config.root;
    },

    /**
     * The agent endpoint, and a line saying where it is once the server
     * is listening, because an endpoint nobody knows the address of is
     * one nobody connects to.
     */
    configureServer(server) {
      // The shell's transform names the worker entries beside it, and the
      // dev server caches it, so an entry written or deleted while the
      // server runs would not be constructed (or would be constructed and
      // missing) until a restart. Throw the cached shell away and reload.
      const entryMoved = (file: string) => {
        if (shellId === null || !isWorkerEntry(shellId, file, options)) {
          return;
        }
        const graph = server.environments.client.moduleGraph;
        const shell = graph.getModuleById(shellId);
        if (shell !== undefined) {
          graph.invalidateModule(shell);
        }
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', entryMoved);
      server.watcher.on('unlink', entryMoved);

      if (options.agent === false) {
        return;
      }
      const catalogOptions = typeof options.catalog === 'object' ? options.catalog : {};
      const catalogRoot = catalogOptions.root ?? root;
      catalog =
        options.catalog === false
          ? null
          : new ComponentCatalog(() => readerFor(message => server.config.logger.warn(message)), catalogRoot, {
              tsconfig: wholePath(catalogRoot, catalogOptions.tsconfig ?? 'tsconfig.json'),
              // Gesso's own components by default: an agent told to use what the project has was otherwise
              // told there is no Button. A project without the package is not warned about one it never named.
              libraries: () =>
                resolveLibraries(server, root, catalogOptions.libraries ?? DEFAULT_LIBRARIES, {
                  quiet: catalogOptions.libraries === undefined
                }),
              ...(catalogOptions.exclude === undefined ? {} : { exclude: catalogOptions.exclude })
            });
      if (catalogRoot !== root) {
        // Outside the root, Vite watches only what has been imported, and a
        // component saved in a new file has not been.
        server.watcher.add(catalogRoot);
      }
      const bridge = createAgentBridge(server.ws as unknown as BridgeSocket, {
        name: options.agentName ?? agentName(server.config.root),
        ...(options.agentVersion === undefined ? {} : { version: options.agentVersion }),
        memory: pageMemory(root, join(server.config.cacheDir, 'gesso-agent-page.json')),
        paths: [...new Set([options.agentPath ?? AGENT_PATH, AGENT_PATH])],
        ...(options.agentToken === undefined ? {} : { token: options.agentToken }),
        ...(options.agentGate === undefined ? {} : { gate: options.agentGate }),
        ...(() => {
          const local = localAgentPart(catalog, options.agentInstructions, options.agentPrompts);
          return local === null ? {} : { local };
        })()
      });
      server.middlewares.use((request, response, next) =>
        bridge.middleware(request as unknown as BridgeRequest, response as unknown as BridgeResponse, next)
      );
      server.httpServer?.once('listening', () => {
        const base = server.resolvedUrls?.local[0];
        if (base !== undefined) {
          const url = new URL(options.agentPath ?? AGENT_PATH, base).href;
          server.config.logger.info(connectLines(options.agentName ?? agentName(server.config.root), url));
          if ((server.resolvedUrls?.network.length ?? 0) > 0) {
            server.config.logger.info(networkLine(options.agentToken));
          }
        }
      });
    },

    watchChange(id, change) {
      void contracts?.then(reader => reader?.invalidate(id, change.event));
      catalog?.invalidate(id);
    },

    /**
     * The checker is a child process, and a build that left it running
     * would never exit. A dev server calls this when it closes, so the
     * one hook covers both.
     */
    async closeBundle() {
      await closeContracts();
    },

    async transform(source, id) {
      if (!SOURCE.test(id) || id.includes('/node_modules/')) {
        return null;
      }

      const described = await describeContract(source, id, message => this.warn(message));
      const code = described?.code ?? source;
      if (described !== null && serving && options.agent !== false && options.agentReadiness !== false) {
        const file = id.replace(/\?.*$/, '').replace(`${root}/`, '');
        const messages = agentReadiness(described.channels, file);
        // Once per change in what it says: a save that fixes nothing is not another screenful.
        if (readinessSaid.get(file) !== messages.join('\n')) {
          readinessSaid.set(file, messages.join('\n'));
          messages.forEach(message => this.warn(message));
        }
      }

      if (serving && options.hmr !== false) {
        const wiring = transformRenderWorker(code);
        if (wiring.skipped !== null) {
          this.warn(`${wiring.skipped} Saving it will reload the page rather than replace the tree.`);
        }
        if (wiring.code !== null) {
          renderWorkerId = id;
          return { code: wiring.code, map: null };
        }
      }

      const call = findShellCall(code);
      const devtools = serving ? await devtoolsFor(this, id, code, options, message => this.warn(message)) : false;
      if (call === null) {
        const sync = serving ? transformSyncShell(code, { agent: options.agent !== false, devtools }) : null;
        if (sync !== null) {
          return { code: sync, map: null };
        }
        return described === null ? null : { code, map: null };
      }
      shellId = id;
      const entries = call.needsWorkers ? await resolveEntries(this, id, options) : null;
      const shell = transformShell(code, {
        entries,
        overlay: serving && options.overlay !== false,
        agent: serving && options.agent !== false,
        devtools
      });
      return shell === null ? (described === null ? null : { code, map: null }) : { code: shell, map: null };
    },

    /**
     * The failure that looks like a bug in the framework.
     *
     * A module reached from the main thread as well
     * as from the render worker cannot be hot-replaced, because Vite
     * propagates the invalidation to a main-thread importer that does
     * not accept and reloads the page. The screen blinks, the app
     * restarts, and nothing anywhere says why. Both ends of the module
     * graph are known here, so the answer is one walk of the importers.
     */
    hotUpdate({ modules, server, timestamp }) {
      if (renderWorkerId !== null) {
        refreshAcceptedImports(this.environment.moduleGraph, renderWorkerId, modules, timestamp);
      }
      if (options.diagnostics === false || shellId === null || renderWorkerId === null) {
        return;
      }
      for (const module of modules) {
        if (module.id === null || reported.has(module.id)) {
          continue;
        }
        const importers = importerClosure(module);
        if (!importers.has(shellId) || !importers.has(renderWorkerId)) {
          continue;
        }
        reported.add(module.id);
        server.config.logger.warn(
          `[gesso] ${short(module.id, server.config.root)} is imported by the main thread as well as by the render ` +
            'worker, so saving it reloads the page instead of replacing the tree. Reach it only from the render ' +
            "worker's own graph to get hot replacement back."
        );
      }
    }
  };
}

export default gesso;

/**
 * Shows Vite's dependency scan what the dev server will actually load.
 *
 * Vite pre-bundles a dev server's dependencies from a scan that starts
 * at the HTML and follows imports. It runs none of the plugin's
 * transforms, so it never sees the workers the shell constructs, nor
 * the `gesso-devtools` overlay and `gesso-framework/agent` bridge the
 * shell loads lazily. Every Gesso package a worker imports was found
 * only when the page asked for it, which re-optimized, invalidated the
 * modules already served, and reloaded the page: on the first start of
 * any app installed from the registry, the first page load failed with
 * "504 (Outdated Optimize Dep)" and the overlay that would have
 * reported it failed the same way. A workspace that links Gesso from
 * source never met it, because linked packages are not pre-bundled.
 *
 * So the scan gets the shell as the dev server serves it, plus a plain
 * import of each worker entry, which is enough for it to walk into the
 * workers. Nothing here reaches the served code.
 */
function scanShell(options: GessoPluginOptions) {
  return {
    name: 'gesso:scan-shell',
    async transform(this: ScanResolver, code: string, id: string) {
      if (!SOURCE.test(id) || id.includes('/node_modules/')) {
        return null;
      }
      const call = findShellCall(code);
      if (call === null) {
        return null;
      }
      // The scan resolves a file that does not exist to an external id
      // rather than to null, so as it stands every candidate name would
      // "resolve" and the first, `./RenderWorker.ts`, would win over the
      // `./worker.ts` that is actually there.
      const resolver: Resolver = {
        resolve: async (source, importer) => {
          const resolved = await this.resolve(source, importer);
          return resolved === null || resolved.external === true ? null : resolved;
        }
      };
      const entries = call.needsWorkers ? await resolveEntries(resolver, id, options).catch(() => null) : null;
      const shell =
        transformShell(code, {
          entries,
          overlay: options.overlay !== false,
          agent: options.agent !== false,
          devtools: await devtoolsFor(resolver, id, code, options)
        }) ?? code;
      const workers = [entries?.renderWorker, entries?.appLogicWorker].filter(entry => typeof entry === 'string');
      return { code: `${shell}\n${workers.map(entry => `import ${JSON.stringify(entry)};`).join('\n')}\n`, map: null };
    }
  };
}

/** The libraries whose components join a project's own when `catalog.libraries` names none. */
const DEFAULT_LIBRARIES = ['gesso-components'];

/**
 * Where each named library's components are declared: the module its
 * name resolves to, or the declaration file beside it when that is
 * built JavaScript, which says nothing about types. A name that does
 * not resolve is reported and left out, unless `quiet`.
 *
 * Resolved with a resolver of the config's own rather than the dev
 * server's: the server hands an installed package back as its
 * pre-bundled copy in `node_modules/.vite/deps`, which has no
 * declarations beside it, so every installed library was read as
 * having no components. Only a workspace link, which is not
 * pre-bundled, ever worked.
 */
async function resolveLibraries(
  server: {
    config: {
      createResolver(): (id: string, importer?: string) => Promise<string | undefined>;
      logger: { warn(message: string): void };
    };
  },
  root: string,
  names: readonly string[],
  { quiet = false }: { readonly quiet?: boolean } = {}
): Promise<CatalogLibrary[]> {
  const resolve = server.config.createResolver();
  const out: CatalogLibrary[] = [];
  for (const name of names) {
    const resolved = await resolve(name, wholePath(root, 'index.html'));
    if (resolved === undefined) {
      if (quiet) continue;
      server.config.logger.warn(
        `[gesso] The catalog library ${name} does not resolve from ${root}, so it is left out.`
      );
      continue;
    }
    out.push({ name, file: resolved.replace(/\?.*$/, '').replace(/\.([cm]?)js$/, '.d.$1ts') });
  }
  return out;
}

/** A name for the MCP server: the project's directory, which is what a person calls the app. */
function agentName(root: string): string {
  return (root.split('/').filter(Boolean).pop() ?? 'gesso').replace(/[^A-Za-z0-9_-]/g, '-');
}

/**
 * Keeps the render worker importing what it accepted at the version
 * the rest of the graph imports.
 *
 * Vite marks every importer of a saved module stale, so its next
 * request re-imports the module at the save's timestamp, except an
 * importer that accepts it: that one was handed the new module in the
 * update and its served code still names the old timestamp. The render
 * worker accepts its root's and its services' modules (the wiring
 * above), so a page reloaded after a save imported a service at one
 * timestamp from the worker and another from the screens: two modules,
 * two classes, and an `inject` that found neither. Only a restart of
 * the dev server got out of it.
 *
 * Marked stale softly, which redoes only the import timestamps.
 */
function refreshAcceptedImports(
  graph: EnvironmentModuleGraph,
  workerId: string,
  modules: readonly EnvironmentModuleNode[],
  timestamp: number
): void {
  const worker = graph.getModuleById(workerId);
  if (worker !== undefined && modules.some(module => worker.acceptedHmrDeps.has(module))) {
    graph.invalidateModule(worker, new Set(), timestamp, false, true);
  }
}

/** Every module that transitively imports this one, plus this one. */
function importerClosure(module: EnvironmentModuleNode): Set<string> {
  const seen = new Set<string>();
  const queue = [module];
  while (queue.length > 0) {
    const next = queue.pop()!;
    if (next.id === null || seen.has(next.id)) {
      continue;
    }
    seen.add(next.id);
    queue.push(...next.importers);
  }
  return seen;
}

/** A path relative to the project, for a message a person reads. */
function short(id: string, root: string): string {
  return id.startsWith(root) ? id.slice(root.length + 1) : id;
}

/** What the plugin resolves against, so a spec can hand it a fake. */
interface Resolver {
  resolve(source: string, importer: string): Promise<{ id: string } | null>;
}

/** The dependency scan's resolver, which can answer with an external id. */
interface ScanResolver {
  resolve(source: string, importer: string): Promise<{ id: string; external?: boolean | string } | null>;
}

/**
 * Finds the worker entries beside a shell module.
 *
 * The names are tried against the bundler's own resolver rather than
 * read off the disk: it already has the answer cached, it applies the
 * project's aliases and extensions, and it is the only thing that can
 * say whether the specifier the plugin is about to write would have
 * resolved. Nothing here touches the filesystem, which is also why the
 * package needs no node types.
 */
async function resolveEntries(context: Resolver, id: string, options: GessoPluginOptions): Promise<WorkerEntries> {
  const renderWorker = await firstResolved(
    context,
    id,
    options.renderWorker === undefined ? RENDER_WORKER_NAMES : [options.renderWorker]
  );
  if (renderWorker === null) {
    throw new Error(
      `gesso-vite-plugin found no render worker beside ${id}. It looked for ${RENDER_WORKER_NAMES.join(', ')}. ` +
        "Name it with the plugin's `renderWorker` option, or write `renderWorker` in createApp() yourself."
    );
  }
  const appLogicWorker =
    options.appLogicWorker === false
      ? null
      : await firstResolved(
          context,
          id,
          options.appLogicWorker === undefined ? APP_WORKER_NAMES : [options.appLogicWorker]
        );
  return { renderWorker, appLogicWorker };
}

/**
 * Whether `file` is one of the names a worker entry is looked for under,
 * beside the shell: what would change what the shell's transform writes
 * if it appeared or went.
 */
function isWorkerEntry(shellId: string, file: string, options: GessoPluginOptions): boolean {
  const shell = shellId.replace(/\?.*$/, '');
  const directory = shell.slice(0, shell.lastIndexOf('/') + 1);
  const path = file.replace(/\\/g, '/');
  if (!path.startsWith(directory)) {
    return false;
  }
  const name = `./${path.slice(directory.length)}`;
  const names = [
    ...(options.renderWorker === undefined ? RENDER_WORKER_NAMES : [options.renderWorker]),
    ...(options.appLogicWorker === false
      ? []
      : options.appLogicWorker === undefined
        ? APP_WORKER_NAMES
        : [options.appLogicWorker])
  ];
  return names.includes(name);
}

/**
 * What `mountDevtools` is to be called with from this module, or false
 * when it is not to be: the option is off, the module creates no app, or
 * the project does not have `gesso-devtools`.
 *
 * The last is said only to a project that asked. The package was never
 * needed by one that turned the overlay off, and an import of a package
 * that is not there stops the page.
 */
async function devtoolsFor(
  context: Resolver,
  id: string,
  code: string,
  options: GessoPluginOptions,
  warn?: (message: string) => void
): Promise<DevtoolsPluginOptions | false> {
  const { devtools = true } = options;
  if (devtools === false || !/\bcreate(?:Sync)?App\b/.test(code)) {
    return false;
  }
  if ((await context.resolve('gesso-devtools', id)) === null) {
    if (options.devtools !== undefined) {
      warn?.('The devtools are left out, because gesso-devtools is not installed. Add it to devDependencies.');
    }
    return false;
  }
  return devtools === true ? {} : devtools;
}

/** The first specifier that resolves beside `importer`, as written. */
async function firstResolved(context: Resolver, importer: string, names: readonly string[]): Promise<string | null> {
  for (const name of names) {
    if ((await context.resolve(name, importer)) !== null) {
      return name;
    }
  }
  return null;
}

/**
 * What each project's page last listed, by root. Kept in the module,
 * which Node holds across Vite's own restarts (a config saved), so a
 * restarted server lists the page's tools before the page reconnects.
 */
const pagesListed = new Map<string, RememberedPage>();

/**
 * What a project's page last listed, kept in the module and in `file`
 * (in the server's cache folder): a server started in a new process, as
 * a host that renews its servers starts them, lists the page's tools
 * before the page answers. It listed only its own: an agent whose list
 * was asked while the page reloaded kept the dev server's tools alone
 * (budsense-mockz D21, after a merge and an agent host renewal).
 */
export function pageMemory(root: string, file?: string): PageMemory {
  return {
    read: () => {
      const kept = pagesListed.get(root);
      if (kept !== undefined || file === undefined) {
        return kept;
      }
      try {
        const read = JSON.parse(readFileSync(file, 'utf8')) as RememberedPage;
        if (!Array.isArray(read.tools)) {
          return undefined;
        }
        pagesListed.set(root, read);
        return read;
      } catch {
        return undefined;
      }
    },
    write: page => {
      pagesListed.set(root, page);
      if (file === undefined) {
        return;
      }
      try {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, JSON.stringify(page));
      } catch {
        // Kept in the module still: only a new process forgets it.
      }
    }
  };
}

/**
 * What the dev server tells and offers an agent itself, beside what the
 * page does: the catalog's tools and their instructions while the
 * catalog is on, and the application's own instructions either way. An
 * application that turns the catalog off (one whose agents do not build
 * with its components) still has what it wrote told to every agent.
 */
export function localAgentPart(
  catalog: {
    call(name: string, args: Readonly<Record<string, unknown>> | undefined): Promise<unknown>;
    checkRender?(args: Readonly<Record<string, unknown>> | undefined): Promise<string | undefined>;
  } | null,
  agentInstructions: string | undefined,
  agentPrompts: readonly DevPrompt[] = []
): LocalTools | null {
  const prompts = agentPrompts.length === 0 ? {} : { prompts: agentPrompts };
  if (catalog === null) {
    return agentInstructions === undefined && agentPrompts.length === 0
      ? null
      : {
          tools: [],
          call: name => Promise.reject(new Error(`No tool ${name} is served here.`)),
          ...(agentInstructions === undefined ? {} : { instructions: agentInstructions }),
          ...prompts
        };
  }
  return {
    tools: CATALOG_TOOLS,
    call: (name, args) => catalog.call(name, args),
    ...(catalog.checkRender === undefined
      ? {}
      : { check: (name, args) => (name === 'render_frame' ? catalog.checkRender!(args) : undefined) }),
    instructions: [CATALOG_INSTRUCTIONS, ...(agentInstructions === undefined ? [] : [agentInstructions])].join('\n\n'),
    ...prompts
  };
}
