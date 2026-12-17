/**
 * Chrome's answers for the text baseline conformance check: where it
 * draws the glyphs of a line placed at a fraction of a pixel. Each case
 * in `textCases.ts` is a line of "H" in Arial, drawn in headless Chrome
 * at device pixel ratios 1 and 2. For each, the baseline as layout put
 * it (an empty inline-block on it, read from the page) and the device
 * pixel row the stems end on, from the screenshot, into
 * `textExpected.json`.
 *
 *   node scripts/gen-baseline-fixtures.ts          # CHROME_BIN=… where Chrome is not on the PATH
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  textCases,
  type TextBaseline,
  type TextCase,
  type TextFixtures
} from '../packages/core/src/rendering/conformance/textCases.ts';
import { decodePng } from './lib/png.ts';

const CHROME_CANDIDATES = ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'chrome'];
const RATIOS = [1, 2];
const PAGE = { width: 3400, height: 150 };
/** Each case's column: its line starts here, from the left. */
/** Each case's column: its H, then an underlined pair, then a struck one, each in transparent text. */
const left = (at: number) => 10 + at * 160;
const UNDER = 20;
const THROUGH = 90;

const here = dirname(fileURLToPath(import.meta.url));
const outputPath = join(here, '..', 'packages', 'core', 'src', 'rendering', 'conformance', 'textExpected.json');
const chrome = findChrome();
const version = execFileSync(chrome, ['--version'], { encoding: 'utf8' }).trim();

const workDir = mkdtempSync(join(tmpdir(), 'gesso-baseline-fixtures-'));
try {
  const page = join(workDir, 'cases.html');
  writeFileSync(page, html(textCases));
  const flags = (ratio: number) => [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    `--force-device-scale-factor=${ratio}`,
    `--window-size=${PAGE.width},${PAGE.height}`,
    '--virtual-time-budget=5000'
  ];
  const ratios: Record<string, Record<string, TextBaseline>> = {};
  for (const ratio of RATIOS) {
    const dom = execFileSync(chrome, [...flags(ratio), '--dump-dom', `file://${page}`], { encoding: 'utf8' });
    const baselines = JSON.parse(/<pre id="baselines"[^>]*>([^<]*)<\/pre>/.exec(dom)![1]!) as number[];
    const shot = join(workDir, `cases-${ratio}.png`);
    execFileSync(chrome, [...flags(ratio), `--screenshot=${shot}`, `file://${page}`], { stdio: 'ignore' });
    const pixels = decodePng(readFileSync(shot));
    const ink = (x: number, y: number) => 1 - pixels.data[(y * pixels.width + x) * 4]! / 255;
    const cases: Record<string, TextBaseline> = {};
    textCases.forEach((textCase, at) => {
      // The H's left stem: the column of the most ink in the glyph's first few pixels.
      let stem = 0;
      let most = 0;
      for (let x = Math.floor(left(at) * ratio); x < Math.ceil((left(at) + 6) * ratio); x++) {
        let sum = 0;
        for (let y = 0; y < PAGE.height * ratio; y++) sum += ink(x, y);
        if (sum > most) {
          most = sum;
          stem = x;
        }
      }
      let last = -1;
      for (let y = 0; y < PAGE.height * ratio; y++) if (ink(stem, y) > 0.5) last = y;
      // A decoration's line, read down the middle of its first glyph: its first inked row and how many follow.
      const line = (offset: number) => {
        const x = Math.round((left(at) + offset + textCase.fontSize * 0.3) * ratio);
        let top = -1;
        let thickness = 0;
        for (let y = 0; y < PAGE.height * ratio; y++) {
          if (ink(x, y) > 0.5) {
            if (top < 0) top = y;
            thickness++;
          } else if (top >= 0) break;
        }
        return { top, thickness };
      };
      cases[textCase.name] = {
        baseline: baselines[at]!,
        row: last + 1,
        underline: line(UNDER),
        lineThrough: line(THROUGH)
      };
    });
    ratios[String(ratio)] = cases;
  }
  const fixtures: TextFixtures = { chrome: version, ratios };
  writeFileSync(outputPath, `${JSON.stringify(fixtures, null, 2)}\n`);
  console.log(`${textCases.length} text cases at ratios ${RATIOS.join(', ')} from ${version} written to ${outputPath}`);
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

function html(cases: readonly TextCase[]): string {
  const lines = cases.map(
    (c, at) =>
      `<div style="position:absolute;left:${left(at)}px;top:${c.top}px;font:${c.fontSize}px/${c.lineHeight}px Arial;color:#000">H<span class="baseline" style="display:inline-block;width:0;height:0;vertical-align:baseline"></span></div>` +
      [
        ['underline', UNDER],
        ['line-through', THROUGH]
      ]
        .map(
          ([decoration, offset]) =>
            `<div style="position:absolute;left:${left(at) + Number(offset)}px;top:${c.top}px;font:${c.fontSize}px/${c.lineHeight}px Arial;color:transparent;text-decoration:${decoration};text-decoration-color:#000">HH</div>`
        )
        .join('')
  );
  const read = `<pre id="baselines" style="display:none"></pre><script>document.getElementById('baselines').textContent = JSON.stringify([...document.querySelectorAll('.baseline')].map(each => each.getBoundingClientRect().top));</script>`;
  return `<!doctype html><html><body style="margin:0;background:#ffffff">${lines.join('')}${read}</body></html>`;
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
