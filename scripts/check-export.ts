/**
 * An exported drawing looks like the screen, in Chrome (browser layer).
 *
 * `gesso-framework/export` writes what the canvas renderer draws as the
 * shapes, gradients, masks and words of an SVG or a PDF file. The specs
 * check what is written; only a program that opens such files can say
 * what it looks like, and only a real canvas and a real file disagree in
 * the ways that matter (a blur of another strength, a mask read the other
 * way round, text placed by the wrong end).
 *
 * Opens `scripts/export-probe/` in headless Chrome, which draws each
 * scene with `renderFrame` and as an SVG file it then opens as a picture,
 * and compares the mean colour of small squares. The PDF of each scene is
 * drawn by Poppler, a program with nothing of ours in it, and compared in
 * the same way. Fails when a square of a scene of shapes is further off
 * than an edge's antialiasing accounts for, or when too much of a scene
 * of words is.
 *
 * Then a document of several pages is made twice, as a PDF file and as
 * the sheets `NativeService.print` hands the browser, printed to a PDF by
 * Chrome itself. Both have to have the same pages, every row once, and
 * words that can be read back out.
 *
 *   pnpm check:export
 *   CHROME_BIN=/path/to/chrome EXPORT_CHECK_SHOTS=dir pnpm check:export
 *
 * It needs `pdftoppm` and `pdftotext` (the `poppler-utils` package). With
 * `EXPORT_CHECK_SHOTS`, each scene is kept there as a PNG (the screen's,
 * the file's, and the squares that differ) and so are the two documents.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DevTools, findChrome, openPage, waitFor } from './lib/devtools.ts';
import type { Compared, ExportCase } from './export-probe/main.ts';

const ROOT = 'scripts/export-probe';
const PORT = 5207;
const DEVTOOLS_PORT = 9367;

/**
 * What a scene may differ by. `share` is of its squares that look
 * different, and `worst` the furthest one square of a scene of shapes may
 * be off, in levels. Text is set by another part of the browser, a hair
 * apart, and by another program altogether in a PDF, which also puts a
 * picture's edge on whole pixels.
 */
const ALLOWED = {
  svg: { share: 0.01, words: 0.08, worst: 48 },
  pdf: { share: 0.015, words: 0.16, worst: 80 }
} as const;

/** The document in `export-probe/report.ts`. */
const ROWS = Array.from({ length: 55 }, (_, i) => `#${4800 + i}`);
const NOTES = Array.from({ length: 6 }, (_, i) => `Note ${i + 1}`);

const failures: string[] = [];

async function main(): Promise<void> {
  const chrome = findChrome();
  const shots = process.env.EXPORT_CHECK_SHOTS;
  const profile = mkdtempSync(join(tmpdir(), 'gesso-export-'));
  let server: ChildProcess | undefined;
  let browser: ChildProcess | undefined;
  let devtools: DevTools | undefined;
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
    const page = devtools;
    const reported = await waitFor(
      'the probe to draw every scene',
      async () =>
        (await page.evaluate<string | null>(
          'window.gessoExports === undefined ? null : JSON.stringify(window.gessoExports)'
        )) ?? undefined,
      120_000
    );
    const cases = JSON.parse(reported) as ExportCase[] | string;
    if (typeof cases === 'string') {
      throw new Error(`The probe failed to draw:\n${cases}`);
    }
    if (shots !== undefined) {
      mkdirSync(shots, { recursive: true });
    }
    const keep = (name: string, bytes: Buffer): string => {
      const path = join(shots ?? profile, name);
      writeFileSync(path, bytes);
      return path;
    };

    for (const { name, errors, pdf, ...svg } of cases) {
      const file = name.replace(/[^a-z]+/g, '-');
      judge(name, 'svg', svg);
      keep(`${file}.png`, picture(svg));
      failures.push(...errors.map(error => `${name}: ${error}`));
      if (name.endsWith('as shapes')) {
        // One PDF to a scene: its letters are shapes whatever the SVG's are.
        continue;
      }
      const pixels = pixelsOf(keep(`${file}.pdf`, Buffer.from(pdf, 'base64')));
      const drawn = await page.evaluate<Compared>(
        `window.gessoComparePdf(${JSON.stringify(name)}, ${JSON.stringify(pixels.toString('base64'))})`
      );
      judge(name, 'pdf', drawn);
      keep(`${file}-pdf.png`, picture(drawn));
    }

    const saved = await page.evaluate<string>('window.gessoReport()', true);
    const pages = read('The PDF file', keep('report.pdf', Buffer.from(saved, 'base64')));
    const sheets = await page.evaluate<number>('window.gessoShowPrint()', true);
    const { data } = (await page.send(
      'Page.printToPDF',
      { preferCSSPageSize: true, printBackground: true },
      60_000
    )) as { data: string };
    const printed = read('The print', keep('printed.pdf', Buffer.from(data, 'base64')));
    if (sheets !== pages || printed !== pages) {
      failures.push(`The print has ${sheets} sheets and came out on ${printed} pages, where the PDF file has ${pages}`);
    }
    if (failures.length === 0) {
      console.log(
        `\n${cases.length} exported drawings look like the screen, and ${pages} pages print as they are saved.`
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
    console.error('\nExport check failed:');
    for (const failure of failures) {
      console.error(`  ${failure}`);
    }
    process.exitCode = 1;
  }
}

function judge(name: string, format: keyof typeof ALLOWED, { worst, share }: Compared): void {
  const percent = `${(share * 100).toFixed(2)}%`;
  console.log(`  ${format} ${name.padEnd(22)} ${percent.padStart(7)} of it differs, by up to ${worst} levels`);
  const words = name.startsWith('words');
  const allowed = ALLOWED[format];
  if (share > (words ? allowed.words : allowed.share) || (!words && worst > allowed.worst)) {
    failures.push(`${name}: ${percent} of the ${format} differs from the screen, by up to ${worst} levels`);
  }
}

const picture = ({ picture: url }: Compared): Buffer => Buffer.from(url.split(',')[1]!, 'base64');

/** The first page's pixels at two to a CSS pixel, three bytes to each. */
function pixelsOf(path: string): Buffer {
  const ppm = execFileSync('pdftoppm', ['-r', '192', '-singlefile', path], { maxBuffer: 1 << 28 });
  // `P6 width height 255`, one white space, then the pixels.
  const head = /^P6\s+\d+\s+\d+\s+\d+\s/.exec(ppm.subarray(0, 64).toString('latin1'))![0];
  return ppm.subarray(head.length);
}

/** Checks the words of the document in a PDF file, and returns how many pages it has. */
function read(what: string, path: string): number {
  const pages = execFileSync('pdftotext', ['-layout', path, '-'], { maxBuffer: 1 << 26 })
    .toString()
    .split('\f')
    .slice(0, -1);
  const text = pages.join('\n');
  for (const words of [...ROWS, ...NOTES]) {
    const times = text.split(new RegExp(`${words}\\b`)).length - 1;
    if (times !== 1) {
      failures.push(`${what} says "${words}" ${times} times, not once`);
    }
  }
  pages.forEach((page, i) => {
    if (!page.includes(`Page ${i + 1} of ${pages.length}`)) {
      failures.push(`${what} does not number page ${i + 1} of ${pages.length}`);
    }
  });
  return pages.length;
}

await main();
