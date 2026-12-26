/**
 * An exported drawing looks like the screen, in Chrome (browser layer).
 *
 * `gesso-framework/export` writes what the canvas renderer draws as the
 * shapes, gradients, masks and words of an SVG file. The specs check what
 * is written; only a browser can say what it looks like, and only a real
 * canvas and a real SVG renderer disagree in the ways that matter (a blur
 * of another strength, a mask read the other way round, text placed by
 * the wrong end).
 *
 * Opens `scripts/export-probe/` in headless Chrome, which draws each
 * scene with `renderFrame` and as an SVG file it then opens as a picture,
 * and compares the mean colour of small squares. Fails when a square of a
 * scene of shapes is further off than an edge's antialiasing accounts
 * for, or when too much of a scene of words is.
 *
 *   pnpm check:export
 *   CHROME_BIN=/path/to/chrome EXPORT_CHECK_SHOTS=dir pnpm check:export
 *
 * With `EXPORT_CHECK_SHOTS`, each scene is kept there as a PNG: the
 * screen's, the file's, and the squares that differ.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DevTools, findChrome, openPage, waitFor } from './lib/devtools.ts';
import type { ExportCase } from './export-probe/main.ts';

const ROOT = 'scripts/export-probe';
const PORT = 5207;
const DEVTOOLS_PORT = 9367;

/** The share of a scene's squares that may look different. Text is set by another part of the browser, a hair apart. */
const MAX_SHARE = 0.01;
const MAX_SHARE_OF_WORDS = 0.08;
/** The furthest one square of a scene of shapes may be off, in levels: a third of a square moved by a pixel. */
const MAX_WORST = 48;

async function main(): Promise<void> {
  const chrome = findChrome();
  const shots = process.env.EXPORT_CHECK_SHOTS;
  const profile = mkdtempSync(join(tmpdir(), 'gesso-export-'));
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
      'the probe to draw every scene',
      async () => {
        const reply = (await client.send('Runtime.evaluate', {
          expression: 'window.gessoExports === undefined ? null : JSON.stringify(window.gessoExports)',
          returnByValue: true
        })) as { result: { value?: string | null } };
        return reply.result.value ?? undefined;
      },
      90_000
    );
    const cases = JSON.parse(reported) as ExportCase[] | string;
    if (typeof cases === 'string') {
      throw new Error(`The probe failed to draw:\n${cases}`);
    }
    if (shots !== undefined) {
      mkdirSync(shots, { recursive: true });
    }
    for (const { name, worst, share, errors, picture } of cases) {
      const percent = `${(share * 100).toFixed(2)}%`;
      console.log(`  ${name.padEnd(22)} ${percent.padStart(7)} of it differs, by up to ${worst} levels`);
      if (shots !== undefined) {
        writeFileSync(
          join(shots, `${name.replace(/[^a-z]+/g, '-')}.png`),
          Buffer.from(picture.split(',')[1]!, 'base64')
        );
      }
      const words = name.startsWith('words');
      if (share > (words ? MAX_SHARE_OF_WORDS : MAX_SHARE) || (!words && worst > MAX_WORST)) {
        failures.push(`${name}: ${percent} of the file differs from the screen, by up to ${worst} levels`);
      }
      failures.push(...errors.map(error => `${name}: ${error}`));
    }
    if (failures.length === 0) {
      console.log(`\n${cases.length} exported drawings look like the screen.`);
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
    console.error('\nExport check failed:');
    for (const failure of failures) {
      console.error(`  ${failure}`);
    }
    process.exitCode = 1;
  }
}

await main();
