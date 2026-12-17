/**
 * Chrome's answers for the picture conformance check: where it draws a
 * picture placed at a fraction of a pixel. Each case in
 * `pictureCases.ts` is an opaque red square on white, drawn in headless
 * Chrome at device pixel ratios 1 and 2; the screenshot is read along
 * the square's middle row and column into `pictureExpected.json`.
 *
 *   node scripts/gen-picture-fixtures.ts          # CHROME_BIN=… where Chrome is not on the PATH
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  pictureCases,
  type PictureCase,
  type PictureFixtures,
  type PictureSpan
} from '../packages/core/src/rendering/conformance/pictureCases.ts';
import { decodePng } from './lib/png.ts';

const CHROME_CANDIDATES = ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'chrome'];
const RATIOS = [1, 2];
const PAGE = { width: 200, height: 160 };
const SVG = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" preserveAspectRatio="none"><rect width="10" height="10" fill="#ff0000"/></svg>')}`;

const here = dirname(fileURLToPath(import.meta.url));
const outputPath = join(here, '..', 'packages', 'core', 'src', 'rendering', 'conformance', 'pictureExpected.json');
const chrome = findChrome();
const version = execFileSync(chrome, ['--version'], { encoding: 'utf8' }).trim();

const workDir = mkdtempSync(join(tmpdir(), 'gesso-picture-fixtures-'));
try {
  const page = join(workDir, 'cases.html');
  writeFileSync(page, html(pictureCases));
  const ratios: Record<string, Record<string, { x: PictureSpan; y: PictureSpan }>> = {};
  for (const ratio of RATIOS) {
    const shot = join(workDir, `cases-${ratio}.png`);
    execFileSync(
      chrome,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--hide-scrollbars',
        `--force-device-scale-factor=${ratio}`,
        `--window-size=${PAGE.width},${PAGE.height}`,
        '--virtual-time-budget=5000',
        `--screenshot=${shot}`,
        `file://${page}`
      ],
      { stdio: 'ignore' }
    );
    const pixels = decodePng(readFileSync(shot));
    const redness = (x: number, y: number) => {
      const at = (y * pixels.width + x) * 4;
      // White is 255 255 255, red 255 0 0: the green channel says how much red covers the pixel.
      return 1 - pixels.data[at + 1]! / 255;
    };
    const cases: Record<string, { x: PictureSpan; y: PictureSpan }> = {};
    for (const pictureCase of pictureCases) {
      const middleX = Math.floor((pictureCase.x + pictureCase.width / 2) * ratio);
      const middleY = Math.floor((pictureCase.y + pictureCase.height / 2) * ratio);
      const from = (start: number) => Math.max(0, Math.floor(start * ratio) - 4);
      cases[pictureCase.name] = {
        x: span(from(pictureCase.x), Math.ceil((pictureCase.x + pictureCase.width) * ratio) + 4, x =>
          redness(x, middleY)
        ),
        y: span(from(pictureCase.y), Math.ceil((pictureCase.y + pictureCase.height) * ratio) + 4, y =>
          redness(middleX, y)
        )
      };
    }
    ratios[String(ratio)] = cases;
  }
  const fixtures: PictureFixtures = { chrome: version, ratios };
  writeFileSync(outputPath, `${JSON.stringify(fixtures, null, 2)}\n`);
  console.log(
    `${pictureCases.length} picture cases at ratios ${RATIOS.join(', ')} from ${version} written to ${outputPath}`
  );
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

/** The pixels from `from` to `to` that the picture covers whole (within 3 %), and how many it covers in part. */
function span(from: number, to: number, cover: (at: number) => number): PictureSpan {
  let start = -1;
  let end = -1;
  let blended = 0;
  for (let at = from; at < to; at++) {
    const covered = cover(at);
    if (covered >= 0.97) {
      if (start < 0) start = at;
      end = at + 1;
    } else if (covered > 0.03) {
      blended++;
    }
  }
  return { start, end, blended };
}

function html(cases: readonly PictureCase[]): string {
  const elements = cases.map(c => {
    const place = `position:absolute;left:${c.x}px;top:${c.y}px;width:${c.width}px;height:${c.height}px;display:block`;
    if (c.kind === 'inline-svg') {
      return `<svg style="${place}" viewBox="0 0 10 10" preserveAspectRatio="none"><rect width="10" height="10" fill="#ff0000"/></svg>`;
    }
    return c.kind === 'img-svg' ? `<img style="${place}" src="${SVG}">` : `<img class="png" style="${place}">`;
  });
  // The PNG is made in the page: a canvas filled red, as a data URL.
  const png = `<script>const c = document.createElement('canvas'); c.width = 10; c.height = 10; const g = c.getContext('2d'); g.fillStyle = '#ff0000'; g.fillRect(0, 0, 10, 10); for (const img of document.querySelectorAll('img.png')) img.src = c.toDataURL('image/png');</script>`;
  return `<!doctype html><html><body style="margin:0;background:#ffffff">${elements.join('')}${png}</body></html>`;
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
