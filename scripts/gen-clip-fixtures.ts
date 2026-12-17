/**
 * Chrome's answers for the clip conformance check: which pixels of a
 * box with `overflow: hidden`, a border and rounded corners its child
 * covers. Each case in `clipCases.ts` is drawn in headless Chrome, a
 * red child spilling past a blue border on a green page; the
 * screenshot is read back a pixel at a time into `clipExpected.json`.
 *
 *   node scripts/gen-clip-fixtures.ts          # CHROME_BIN=… where Chrome is not on the PATH
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { clipCases, type ClipCase, type ClipFixtures } from '../packages/core/src/rendering/conformance/clipCases.ts';
import { decodePng } from './lib/png.ts';

const CHROME_CANDIDATES = ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'chrome'];
const MARGIN = 20;
const GAP = 20;

const here = dirname(fileURLToPath(import.meta.url));
const outputPath = join(here, '..', 'packages', 'core', 'src', 'rendering', 'conformance', 'clipExpected.json');

const chrome = findChrome();
const version = execFileSync(chrome, ['--version'], { encoding: 'utf8' }).trim();
const tops = placed(clipCases);
const pageWidth = Math.max(...clipCases.map(c => c.width)) + 2 * MARGIN;
const pageHeight = tops.at(-1)! + clipCases.at(-1)!.height + MARGIN;

const workDir = mkdtempSync(join(tmpdir(), 'gesso-clip-fixtures-'));
try {
  const page = join(workDir, 'cases.html');
  const shot = join(workDir, 'cases.png');
  writeFileSync(page, html(clipCases, tops));
  execFileSync(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--window-size=${pageWidth},${pageHeight}`,
      `--screenshot=${shot}`,
      `file://${page}`
    ],
    { stdio: 'ignore' }
  );
  const pixels = decodePng(readFileSync(shot));
  const cases: Record<string, string[]> = {};
  clipCases.forEach((clipCase, index) => {
    const rows: string[] = [];
    for (let y = 0; y < clipCase.height; y++) {
      let row = '';
      for (let x = 0; x < clipCase.width; x++) {
        const at = ((tops[index]! + y) * pixels.width + MARGIN + x) * 4;
        row += classify(pixels.data[at]!, pixels.data[at + 1]!, pixels.data[at + 2]!);
      }
      rows.push(row);
    }
    cases[clipCase.name] = rows;
  });
  const fixtures: ClipFixtures = { chrome: version, cases };
  writeFileSync(outputPath, `${JSON.stringify(fixtures, null, 2)}\n`);
  console.log(`${clipCases.length} clip cases from ${version} written to ${outputPath}`);
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

/** `r` the child, `b` the border, `g` the page, `.` a blend of them (an antialiased edge). */
function classify(r: number, g: number, b: number): string {
  const near = (value: number, target: number) => Math.abs(value - target) <= 8;
  if (near(r, 255) && near(g, 0) && near(b, 0)) return 'r';
  if (near(r, 0) && near(g, 0) && near(b, 255)) return 'b';
  if (near(r, 0) && near(g, 255) && near(b, 0)) return 'g';
  return '.';
}

function placed(cases: readonly ClipCase[]): number[] {
  const tops: number[] = [];
  let top = MARGIN;
  for (const clipCase of cases) {
    tops.push(top);
    top += clipCase.height + GAP;
  }
  return tops;
}

function html(cases: readonly ClipCase[], tops: readonly number[]): string {
  const px = (value: number) => `${value}px`;
  const boxes = cases.map((clipCase, index) => {
    const r = clipCase.radius;
    const radius =
      typeof r === 'number' ? px(r) : [r.topLeft, r.topRight, r.bottomRight, r.bottomLeft].map(px).join(' ');
    const w = clipCase.border;
    const border = typeof w === 'number' ? px(w) : [w.top, w.right, w.bottom, w.left].map(px).join(' ');
    return (
      `<div style="position:absolute;box-sizing:border-box;left:${MARGIN}px;top:${tops[index]}px;width:${clipCase.width}px;height:${clipCase.height}px;` +
      `border-style:solid;border-color:#0000ff;border-width:${border};border-radius:${radius};overflow:hidden">` +
      `<div style="position:absolute;left:-40px;top:-40px;right:-40px;bottom:-40px;background:#ff0000"></div></div>`
    );
  });
  return `<!doctype html><html><body style="margin:0;background:#00ff00">${boxes.join('')}</body></html>`;
}

function findChrome(): string {
  const candidates = process.env.CHROME_BIN ? [process.env.CHROME_BIN] : CHROME_CANDIDATES;
  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ['--version'], { stdio: 'ignore' });
      return candidate;
    } catch {
      // try the next name
    }
  }
  throw new Error(`No Chrome binary found. Tried: ${candidates.join(', ')}. Set CHROME_BIN.`);
}
