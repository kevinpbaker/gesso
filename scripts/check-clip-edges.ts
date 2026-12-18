/**
 * The edge of a rounded overflow clip, in Chrome (browser layer).
 *
 * A box with `borderRadius` and `overflow="hidden"` cuts its children to
 * its rounded edge with the canvas's `clip()`, and Chrome cuts a curve
 * hard on every canvas the CPU draws: the tiles, kept rasters, opacity
 * groups and scroll layers the renderer makes for itself, and the frame
 * itself when there is no GPU, as in headless Chrome. The cut edge came
 * out a staircase beside the smooth one a filled rounded box gets.
 * `CoveredClip.ts` blends the corners by hand where that is so; this
 * checks the pixels it leaves.
 *
 * Opens `scripts/clip-edge-probe/` in headless Chrome, which draws a
 * circle cut from a red child beside the same circle filled, into the
 * frame and into an opacity layer, at 1x and 2x, and reports how far
 * apart the two are. Fails when any pixel differs by more than
 * `MAX_DIFFERENCE` levels, or more than `MAX_DIFFERING` pixels differ
 * by more than 2. Before the fix the frame at 1x differed by up to 140
 * levels on 409 pixels, its edge 2 colours to the filled one's 164;
 * after it, by 8 levels on 3 pixels, with 143 colours.
 *
 *   pnpm check:clip-edges
 *   CHROME_BIN=/path/to/chrome pnpm check:clip-edges
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DevTools, findChrome, openPage, waitFor } from './lib/devtools.ts';
import type { EdgeCase } from './clip-edge-probe/main.ts';

const ROOT = 'scripts/clip-edge-probe';
const PORT = 5203;
const DEVTOOLS_PORT = 9363;

/**
 * The two circles are filled through one path by one rasteriser, so
 * what is left between them is rounding: the clipped one is two
 * premultiplied blends where the plain one is one. 8 levels on a few
 * pixels was the reading; a staircase is a hundred and more.
 */
const MAX_DIFFERENCE = Number(process.env.CLIP_EDGE_MAX_DIFFERENCE ?? '16');
const MAX_DIFFERING = Number(process.env.CLIP_EDGE_MAX_DIFFERING ?? '40');

async function main(): Promise<void> {
  const chrome = findChrome();
  const profile = mkdtempSync(join(tmpdir(), 'gesso-clip-edges-'));
  let server: ChildProcess | undefined;
  let browser: ChildProcess | undefined;
  let devtools: DevTools | undefined;
  const failures: string[] = [];
  try {
    server = spawn('npx', ['vite', ROOT, '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
    await waitFor(
      'Vite to serve the probe',
      async () => ((await fetch(`http://localhost:${PORT}/`)).ok ? true : undefined),
      30_000
    );
    ({ browser, devtools } = await openPage(chrome, {
      url: `http://localhost:${PORT}/`,
      devtoolsPort: DEVTOOLS_PORT,
      windowSize: [420, 320],
      profileDir: profile
    }));
    const client = devtools;
    const reported = await waitFor(
      'the probe to draw',
      async () => {
        const reply = (await client.send('Runtime.evaluate', {
          expression: 'window.gessoClipEdges === undefined ? null : JSON.stringify(window.gessoClipEdges)',
          returnByValue: true
        })) as { result: { value?: string | null } };
        return reply.result.value ?? undefined;
      },
      30_000
    );
    const cases = JSON.parse(reported) as EdgeCase[] | string;
    if (typeof cases === 'string') {
      throw new Error(`The probe failed to draw:\n${cases}`);
    }
    for (const edge of cases) {
      console.log(
        `  ${edge.name.padEnd(18)} colours ${String(edge.clippedColours).padStart(3)} clipped, ` +
          `${String(edge.plainColours).padStart(3)} filled; ` +
          `apart by up to ${edge.maxDifference} levels, ${edge.differing} pixels by more than 2`
      );
      if (edge.maxDifference > MAX_DIFFERENCE || edge.differing > MAX_DIFFERING) {
        failures.push(
          `${edge.name}: the clipped circle's edge is ${edge.maxDifference} levels from the filled one's ` +
            `(at most ${MAX_DIFFERENCE}), with ${edge.differing} pixels more than 2 apart (at most ${MAX_DIFFERING})`
        );
      }
    }
    if (failures.length === 0) {
      console.log(
        "\nA rounded overflow clip's edge is as smooth as a filled rounded box's, in the frame and in a layer."
      );
    }
  } finally {
    browser?.kill();
    server?.kill('SIGKILL');
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      // Chrome can still be letting go of its profile; the OS will.
    }
  }

  if (failures.length > 0) {
    console.error('\nClip edge check failed:');
    for (const failure of failures) {
      console.error(`  ${failure}`);
    }
    process.exitCode = 1;
  }
}

await main();
