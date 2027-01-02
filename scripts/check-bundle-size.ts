/**
 * What a worker application sends to the thread it is protecting.
 *
 * Gesso's claim is that the main thread creates a canvas, forwards
 * input and does nothing else. A bundle is where that claim is either
 * true or quietly false: a shell that *runs* none of the layout engine
 * still pays for it if it *imports* it, in bytes over the wire and in
 * parse time on the one thread that cannot afford either.
 *
 * It was quietly false until the single-thread configuration moved out
 * of `createApp` into `createSyncApp`. One function with two overloads
 * meant one module graph, and a bundler cannot know which half of it a
 * given call reaches — so the engine was in every shell whether or not
 * anything called it. The measurement then: 169.3 kB gzipped. Now:
 * about twenty and a half.
 *
 * Two assertions, because the number alone is the weaker one.
 *
 *   - **A budget**, in the style of the frame budgets: a ceiling with
 *     real headroom, which catches the engine coming back without
 *     nagging about a legitimate kilobyte.
 *   - **The absence of the engine**, by looking for Canvas2D calls in
 *     the shell's bytes. `fillText` and `measureText` are property
 *     names on a browser object, so no minifier can rename them and no
 *     rasterizer can avoid them. This is the assertion that says what
 *     the budget means.
 *
 * The render worker is held to the same two. It carries the engine, so it
 * is large, and all of it is loaded and evaluated before the first frame:
 * a budget on what it loads, and the absence of the code it fetches when
 * it is first needed (the WebGPU renderer, the video decoder, the tools an
 * AI agent calls), which one direct import would bring back. It is
 * measured twice: from the sources, and from the packages as they are
 * published, where an application's bundler cannot part what our own build
 * put in one file. So run it after `pnpm build`.
 *
 *   node scripts/check-bundle-size.ts
 *   node scripts/check-bundle-size.ts --report    # sizes, no verdict
 */
import { gzipSync } from 'node:zlib';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

import { workerConditions } from '../packages/vite-plugin/src/index.ts';

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

/**
 * The ceiling for a worker application's main thread, gzipped.
 *
 * About twenty and a half kilobytes today. The headroom is for the shell
 * growing a feature, not for the engine coming back: the engine is a hundred and
 * fifty, so this fails by an order of magnitude on the one regression it
 * exists to catch.
 *
 * It reached 19.2 when the shell learned which keys to cancel and how to
 * ask for a menu. File pickers and the audio element, about three of
 * those kilobytes, now load on an idle callback after mount instead of
 * before it (`WorkerApp.filesModule`): neither is needed to draw, and
 * this counts only what the entry imports statically.
 *
 * Raised to 21 when the editing proxy came to follow what a phone's
 * keyboard does with no key (2026-12-26): Backspace on Android, and a
 * caret moved by the space bar, which took it from 19.97 to 20.66. The
 * first key in the first field may need it, so it is not one to load
 * later.
 */
const SHELL_BUDGET = 21_000;

/**
 * The ceiling for a render worker that draws one `Text`, gzipped.
 *
 * About 250 kilobytes today. The headroom is for the engine growing a
 * feature, and is under half of what the agent's tools or the WebGPU
 * renderer weigh, so either coming back fails on this as well as by
 * name (`ON_DEMAND_MARKERS`).
 *
 * It reached 254 when motion learned to play on the page's frame
 * (2026-12-19). Scroll layers and kept pixels, about eight of those
 * kilobytes, now load after the first frame instead of before it
 * (`loadCanvas2DAfterFirstFrame`): a container has a layer from its
 * second scroll at the earliest, and kept pixels pay off only on the
 * frames after the one that keeps them. Moving \`MotionLifts\` out as
 * well saved nothing: the bundler made shared chunks of what it has in
 * common with the agent's tools, and their imports cost what it saved.
 *
 * Raised to 251 when mirrored, askew-clipped, nested and `surfaceLive`
 * motion came to play on the page (2026-12-20), which took the worker
 * from 249.6 to 250.3.
 *
 * Raised to 252 when slow tasks came to be named and large builds to be
 * split over tasks (`staged`), which took it from 250.3 to 251.7.
 *
 * Raised to 253 when every scroll view came to be page scrolled by
 * default (252.5). The builder decides it as it builds each view, so
 * what a page scroll is built as moved from the `ScrollView` factory,
 * which a worker that draws one Text never loaded, into the builder.
 *
 * Raised to 254 when a sticky box came to be held by the page and a
 * scroll view in a scaled frame to be page scrolled (2026-12-20), which
 * took it from 252.9 to 253.5: the sticky terms, the scale camera and
 * the rules for what stays on the worker are read on every frame.
 *
 * Raised to 255 when a lift's picture came to be sized by what paints
 * in it, a hidden surface to paint no tiles, and a picture drawn on the
 * GPU to be sent from a copy on the processor (2026-12-20), which took
 * it from 253.9 to 254.0: each is read on every frame a lift or a
 * surface is drawn, and the copy is what keeps WebKit's page from
 * losing a lift's first frame.
 *
 * Within it still when every runtime came to register `NativeService`
 * (2026-12-21), which took it from 254.0 to 254.8: a component injects
 * it without asking whether it exists, so it is in the worker from the
 * start. The browser's answers to it are a module the page loads
 * after mount, and none of them is in the shell.
 *
 * Raised to 256 when a lift came to stay off the worker's canvas while
 * it moves and on the frame it enters, its landing picture to wait a
 * frame, and a property written an equal plain object to leave its node
 * clean (2026-12-21), which took it from 254.8 to 255.1: each is read on
 * every frame, and together they cut a tray's start in Mockz's Play from
 * 90 to 98 ms after the click to 51 to 68 ms.
 *
 * Raised to 257 when Mockz's round 3 landed together (2026-12-22): an
 * Image placed by `objectPosition` (bitmaps and SVG), a tile drawn past
 * its edges, an anchored node's align offset, no white space drawn
 * between a container's children, and a text node's drawn lines for
 * inspection, which took it to 256.4.
 *
 * Raised to 258.5 when pictures came to be fetched through a bounded
 * queue (2026-12-22): at most 16 open at once, 20 s each, the ones on
 * screen first, cancelled when their node goes, and tried again when
 * they time out. A board of 2000 pictures against a stalled server had
 * opened a request for each, until Chrome refused every request of the
 * page. With the limit of 4 to a host, it took the worker to 258.2.
 *
 * Raised to 259 when Mockz's round 4 landed together (2026-12-22): a
 * lift's landing drawn a tile at a time, so its last pixel is the tile
 * walk's, and a video counted as loading until its first frame, which
 * took it to 258.6.
 *
 * Raised to 260 when an old level's tile came to be painted only where
 * it shows (2026-12-25): working out which part of a tile no newer tile
 * covers took it from 258.9 to 259.7, and took a stepped zoom's longest
 * frame on a board of 90 screens from about 310 ms to about 85.
 *
 * Lowered to 256 when the SVG reader and painter came to load with the
 * first `Image` given an SVG file (`loadSvgDrawing`, 2026-12-25), which
 * took it from 260.0 to 251.7. `svgPaint` and `parseSvg` still come from
 * the root barrel for code that wants them at once, and the package
 * build keeps them in a file of their own.
 * Raised to 256.5 alone for pictures shrunk past half, smooth where they are
 * painted once (2026-12-29): it stood within 0.1 of 256 before.
 * Raised to 257 with `INSTALLED_WORKER_BUDGET` when four faults of a view
 * the page scrolls were mended and met lists the browser scrolls
 * (2026-12-30), which together took it to 256.9.
 * Raised to 257.5 alone when a field came to keep what was typed past an
 * app's late answer (2027-01-02), which took it from 256.99 to 257.12.
 */
const WORKER_BUDGET = 257_500;

/**
 * The same, for a worker built from the packages' `dist`, as an installed
 * application's is. About 293 kilobytes today, and some 12 more with the
 * agent's tools in it. The headroom is under half of those tools, as for
 * `WORKER_BUDGET`.
 *
 * It is larger because our own build puts the WebGPU renderer in one file
 * with the engine, and an application's bundler places whole files.
 * Keeping them apart (`codeSplitting` in the package's tsdown config) was
 * tried and is slower: the worker came to 247 kilobytes, but in three
 * files, the last two found only once the first had arrived, and on a
 * connection with a 40 ms round trip it was ready 20 ms later.
 *
 * Raised to 292 with `WORKER_BUDGET`, from 290.5 to 291.3 installed, and
 * to 293 with it again, to 292.7, and to 294 alone when the picture
 * worker's channel came to every runtime (293.4). The pictures' own code
 * loads only where a `Picture` is shown; what moved is how the package
 * build splits `gesso-framework` into the files a worker loads first.
 * Raised to 295 when the nested lift fix and the canvas copy answer
 * landed together with page scroll by default (294.1).
 * Raised to 296 when sticky boxes came to be held by the page
 * (2026-12-20): the layers the layout moved are followed less the sticky
 * shift the page applies itself, which took it from 295.0 to 295.1.
 * Raised to 297 when `NativeService` came to every runtime (2026-12-21)
 * and landed beside the lifts drawn on the GPU, which together took it
 * to 296.2.
 * Raised to 297.1 when a lift's picture came to copy its text from the
 * text cache as the frame does (2026-12-21), which took it from 296.98
 * to 297.01.
 * Raised to 298.5 with `WORKER_BUDGET` when Mockz's round 3 landed
 * together (2026-12-22), which took it to 298.0.
 * Raised to 300 with `WORKER_BUDGET` for the bounded picture fetch queue
 * (2026-12-22), which took it to 299.7.
 * Raised to 300.5 with `WORKER_BUDGET` when Mockz's round 4 landed
 * together (2026-12-22), which took it to 300.2.
 * Raised to 302 with `WORKER_BUDGET` for an old level's tile painted
 * only where it shows (2026-12-25), which took it from 300.9, already
 * over, to 301.6.
 * Lowered to 298 with `WORKER_BUDGET` when the SVG reader and painter
 * came to load on demand (2026-12-25), which took it from 301.8 to 293.4.
 * Raised to 298.5 alone for small fixes that landed together (2026-12-28):
 * number keys beside unkeyed siblings and a layer back in the flow took it
 * from 297.9 to 298.2, and a zoom that draws no canvas took it to 298.3.
 * Raised to 299.5 alone when Mockz's round 18 landed together (2026-12-29):
 * spaces that take a step by its name, Tab going on from what has the
 * keyboard, and ten smaller fixes took it from 297.9 to 299.1.
 * Raised to 300 alone for lists the browser scrolls (2026-12-30): painting
 * ahead of them as they move took it just past 299.5. What shows them is
 * the page's, and in no worker.
 * Raised to 300.5 with `WORKER_BUDGET` when four faults of a view the page
 * scrolls were mended (2026-12-30): a run of text drawn in one call where
 * advances are rounded, a caret's blink painted as its own box, a node
 * made `surfaceLive` where it stands, and what moves on the frame of a
 * scroll. They add about half a kilobyte, and beside lists the browser
 * scrolls took it to 300.2.
 * Raised to 301 alone for a child that comes or goes painting only itself
 * (2027-01-02): asking whether a child was moved among the others, and
 * leaving a container's own extent out of what changed on its tiles, took
 * it from 300.47 to 300.55.
 */
const INSTALLED_WORKER_BUDGET = 301_000;

/**
 * Code a render worker fetches when it first needs it, each by a string
 * no minifier renames: a browser's own method, a class the platform
 * defines, the name of a tool. One in what loads first is an `import`
 * that should have been an `import()`.
 */
const ON_DEMAND_MARKERS: readonly (readonly [part: string, marker: string])[] = [
  ['the WebGPU renderer', 'createRenderPipeline'],
  ['the video decoder', 'EncodedVideoChunk'],
  ["the agent's tools", 'ui_snapshot'],
  ['the scroll layers', 'isContextLost'],
  ['the SVG reader and painter', 'feDropShadow']
];

/** The same when installed, less the renderer (`INSTALLED_WORKER_BUDGET`). */
const INSTALLED_ON_DEMAND_MARKERS = ON_DEMAND_MARKERS.filter(([, marker]) => marker !== 'createRenderPipeline');

/** Canvas2D calls, which only a rasterizer makes and no minifier renames. */
const ENGINE_MARKERS = ['fillText', 'measureText', 'roundRect', 'bezierCurveTo', 'createLinearGradient'] as const;

interface Measured {
  readonly raw: number;
  readonly gzip: number;
  readonly code: string;
  /** Every chunk it loads only when asked. */
  readonly onDemand: string;
}

/**
 * Builds an entry and measures what loads before it runs.
 *
 * The worker is built as an application builds one, since it is its size
 * that is compared: Vite keeps the whitespace of a library it builds as ES
 * modules, an eighth of the worker gzipped. The two pages stay libraries,
 * which is what their budget was set on.
 */
async function measure(
  entry: string,
  outDir: string,
  as: 'library' | 'application' = 'library',
  from: 'src' | 'dist' = 'src'
): Promise<Measured> {
  const file = (pkg: string, name: string): string =>
    at(`../packages/${pkg}/${from}/${name}${from === 'src' ? '.ts' : '.js'}`);
  await build({
    logLevel: 'silent',
    resolve: {
      // As `gesso-vite-plugin` has an application resolve, which picks rxjs's modern build. An application without
      // the plugin gets the ES5 one, and a worker 1.4 to 1.8 kB larger than this says.
      ...(as === 'application' ? { conditions: [...workerConditions] } : {}),
      // Exact names: a key matches as a prefix, so `gesso-core` alone
      // turned `gesso-core/webgpu` into `index.ts/webgpu`.
      alias: [
        { find: /^gesso-framework$/, replacement: file('framework', 'index') },
        { find: /^gesso-core$/, replacement: file('core', 'index') },
        { find: /^gesso-core\/internal$/, replacement: file('core', 'internal') },
        { find: /^gesso-core\/webgpu$/, replacement: file('core', 'webgpu') },
        { find: /^gesso-core\/video$/, replacement: file('core', 'video') },
        { find: /^gesso-components$/, replacement: file('components', 'index') }
      ]
    },
    build: {
      ...(as === 'library'
        ? { lib: { entry: at(entry), formats: ['es'], fileName: 'out' } }
        : {
            modulePreload: false,
            rolldownOptions: {
              input: at(entry),
              output: { entryFileNames: 'out.js', chunkFileNames: '[name]-[hash].js' }
            }
          }),
      outDir: at(outDir),
      minify: true,
      emptyOutDir: true,
      reportCompressedSize: false
    }
  });
  const eager = new Set<string>();
  const code = eagerCode(at(outDir), 'out.js', eager);
  const onDemand = readdirSync(at(outDir), { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('.js') && !eager.has(file))
    .map(file => readFileSync(`${at(outDir)}/${file}`, 'utf8'))
    .join('\n');
  return { raw: Buffer.byteLength(code), gzip: gzipSync(code).byteLength, code, onDemand };
}

/**
 * The entry and every chunk it imports statically, which is what loads
 * before the entry runs.
 *
 * The bundler splits a module that both a static and a dynamic import
 * reach into a chunk of its own, and which modules land in one moves
 * with any change to the graph. Measured alone, the entry then shrinks
 * and the engine can leave it without leaving the page: the single-thread
 * bundle once read as the shell's size, with no Canvas2D call in it,
 * because its rasterizer had moved into a chunk the entry imports. A
 * chunk reached only by `import()` loads when it is asked for, and is
 * not counted.
 */
function eagerCode(dir: string, entry: string, seen = new Set<string>()): string {
  if (seen.has(entry)) {
    return '';
  }
  seen.add(entry);
  const code = readFileSync(`${dir}/${entry}`, 'utf8');
  const chunks = [...code.matchAll(/(?:^|[;\n}])\s*(?:import|export)\b[^;'"()]*?from\s*["']\.\/([^"']+\.js)["']/g)].map(
    match => match[1] as string
  );
  const bare = [...code.matchAll(/(?:^|[;\n}])\s*import\s*["']\.\/([^"']+\.js)["']/g)].map(match => match[1] as string);
  return [code, ...[...chunks, ...bare].map(chunk => eagerCode(dir, chunk, seen))].join('\n');
}

const kb = (bytes: number): string => `${(bytes / 1000).toFixed(1)} kB`;

/** What is wrong with what a render worker loads before its first frame. */
function workerFailures(what: string, worker: Measured, budget: number, onDemand: typeof ON_DEMAND_MARKERS): string[] {
  const failures: string[] = [];
  if (worker.gzip > budget) {
    failures.push(
      `${what} is ${kb(worker.gzip)} gzipped, over its ${kb(budget)} budget. All of it is evaluated before the first ` +
        'frame, so load what that frame does not need with `import()`.'
    );
  }
  for (const [part, marker] of onDemand) {
    if (worker.code.includes(marker)) {
      failures.push(
        `${what} loads ${part} before its first frame (found ${marker}), which belongs behind an \`import()\`.`
      );
    } else if (!worker.onDemand.includes(marker)) {
      failures.push(
        `${what} has no chunk that carries ${marker}, so looking for it no longer says where ${part} went. ` +
          'Choose another marker.'
      );
    }
  }
  return failures;
}

async function main(): Promise<void> {
  const report = process.argv.includes('--report');
  const shell = await measure('./bundle-probe/shell.ts', './bundle-probe/.out-shell');
  const worker = await measure('./bundle-probe/render.worker.ts', './bundle-probe/.out-worker', 'application');
  const installed = await measure(
    './bundle-probe/render.worker.ts',
    './bundle-probe/.out-installed',
    'application',
    'dist'
  );
  const sync = await measure('./bundle-probe/sync.ts', './bundle-probe/.out-sync');
  rmSync(at('./bundle-probe/.out-shell'), { recursive: true, force: true });
  rmSync(at('./bundle-probe/.out-worker'), { recursive: true, force: true });
  rmSync(at('./bundle-probe/.out-installed'), { recursive: true, force: true });
  rmSync(at('./bundle-probe/.out-sync'), { recursive: true, force: true });

  console.log(`shell (createApp)      ${kb(shell.raw).padStart(9)} raw  ${kb(shell.gzip).padStart(9)} gzip`);
  console.log(`worker (renderRoot)    ${kb(worker.raw).padStart(9)} raw  ${kb(worker.gzip).padStart(9)} gzip`);
  console.log(`worker (installed)     ${kb(installed.raw).padStart(9)} raw  ${kb(installed.gzip).padStart(9)} gzip`);
  console.log(`single (createSyncApp) ${kb(sync.raw).padStart(9)} raw  ${kb(sync.gzip).padStart(9)} gzip`);

  if (report) {
    return;
  }

  const failures: string[] = [];
  if (shell.gzip > SHELL_BUDGET) {
    failures.push(
      `The shell is ${kb(shell.gzip)} gzipped, over its ${kb(SHELL_BUDGET)} budget. Something the main thread ` +
        'does not run is now reachable from `createApp`.'
    );
  }
  const found = ENGINE_MARKERS.filter(marker => shell.code.includes(marker));
  if (found.length > 0) {
    failures.push(
      `The shell carries the rasterizer: ${found.join(', ')}. A worker application's main thread must not be able ` +
        'to reach the engine, and something now imports it from a module `createApp` pulls in.'
    );
  }
  const missing = ENGINE_MARKERS.filter(marker => !sync.code.includes(marker));
  if (missing.length === ENGINE_MARKERS.length) {
    failures.push(
      'The single-thread bundle carries no Canvas2D calls at all, so the markers this check looks for no longer ' +
        'say anything about either bundle. Choose new ones.'
    );
  }

  failures.push(...workerFailures('A render worker drawing one Text', worker, WORKER_BUDGET, ON_DEMAND_MARKERS));
  failures.push(
    ...workerFailures(
      "An installed application's render worker",
      installed,
      INSTALLED_WORKER_BUDGET,
      INSTALLED_ON_DEMAND_MARKERS
    )
  );

  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`\n✗ ${failure}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log(
    `\n✓ The main thread carries none of the engine, ${kb(shell.gzip)} against a ${kb(SHELL_BUDGET)} budget, and the ` +
      `render worker only what it draws with, ${kb(worker.gzip)} against ${kb(WORKER_BUDGET)} and ` +
      `${kb(installed.gzip)} against ${kb(INSTALLED_WORKER_BUDGET)} when installed.`
  );
}

await main();
