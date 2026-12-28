/**
 * The browser's own spelling marks under words a canvas drew, in
 * Chromium, Firefox and WebKit.
 *
 * `SpellingMarks` lays a see-through textarea over the field being
 * edited, for the marks alone to show of it. No API says that a mark is
 * there, so this looks: it types into the fields of
 * `playwright-probe/Spelling.tsx` with each browser's real keys, takes a
 * picture, and finds in it the words (black, drawn on the canvas) and
 * the marks (red, drawn by the browser). Every misspelled word has to
 * have one that is as wide as the word, and no other word any.
 *
 *   node scripts/check-spelling-marks.ts
 *   node scripts/check-spelling-marks.ts --browser firefox
 *   GESSO_SHOTS=/tmp/shots node scripts/check-spelling-marks.ts    # keeps the pictures
 *
 * Firefox carries an English dictionary. Chromium fetches its own from
 * Google the first time, which a test's profile never does, so this puts
 * the same file there. WebKit is WebKitGTK, because Playwright's build
 * cannot check spelling: it needs PyGObject, WebKit2GTK 4.1, the
 * `hunspell-en-us` dictionary, and without a display `xvfb` and `dbus`.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, firefox, type BrowserContext } from '@playwright/test';
import { createServer } from 'vite';

import { decodePng } from './lib/png.ts';

const PORT = 5214;
const URL_OF_PAGE = `http://localhost:${PORT}/?spelling`;
const DICTIONARY = 'https://redirector.gvt1.com/edgedl/chrome/dict/en-us-10-1.bdic';
/** Where the page has the app, and the app its fields; see `Spelling.tsx`. */
const LEFT = 40;
const TOP = 40;
const LINE = 24;
/** How far a mark may start or end from its word's own edge. */
const SLACK = 4;
/** A browser checks once the person rests; this long after the last key at most. */
const PATIENCE_MS = 8000;

interface Browser {
  /** A key by its DOM name, with Control held or not. */
  press(key: string, control?: boolean): Promise<void>;
  type(text: string): Promise<void>;
  picture(): Promise<Buffer>;
  close(): Promise<void>;
}

const browsers: Record<string, () => Promise<Browser>> = {
  chromium: async () => {
    const profile = mkdtempSync(join(tmpdir(), 'gesso-spelling-'));
    mkdirSync(join(profile, 'Dictionaries'));
    mkdirSync(join(profile, 'Default'));
    writeFileSync(join(profile, 'Dictionaries', 'en-US-10-1.bdic'), await fetched(DICTIONARY));
    writeFileSync(
      join(profile, 'Default', 'Preferences'),
      JSON.stringify({ browser: { enable_spellchecking: true }, spellcheck: { dictionaries: ['en-US'] } })
    );
    const chrome = process.env['CHROME_BIN'];
    const context = await chromium.launchPersistentContext(profile, {
      // The headless Chromium Playwright runs by default leaves the spellchecker out.
      ...(chrome === undefined ? { channel: 'chromium' } : { executablePath: chrome }),
      locale: 'en-US'
    });
    return playwrightBrowser(context, () => rmSync(profile, { recursive: true, force: true }));
  },
  firefox: async () => {
    // Playwright turns Firefox's spellchecker off.
    const browser = await firefox.launch({ firefoxUserPrefs: { 'layout.spellcheckDefault': 1 } });
    return playwrightBrowser(await browser.newContext({ locale: 'en-US' }), () => browser.close());
  },
  webkitgtk
};

async function playwrightBrowser(context: BrowserContext, closed: () => unknown): Promise<Browser> {
  const page = await context.newPage();
  page.on('pageerror', error => console.error(error));
  await page.goto(URL_OF_PAGE);
  await page.getByRole('textbox', { name: 'Code' }).waitFor({ state: 'attached' });
  return {
    press: (key, control = false) => page.keyboard.press(control ? `Control+${key}` : key),
    type: text => page.keyboard.type(text, { delay: 40 }),
    picture: () => page.screenshot(),
    close: async () => {
      await context.close();
      await closed();
    }
  };
}

/** WebKitGTK behind `lib/webkitgtk_spelling.py`, told what to do a line at a time. */
async function webkitgtk(): Promise<Browser> {
  const python = ['python3', join(import.meta.dirname, 'lib', 'webkitgtk_spelling.py'), URL_OF_PAGE];
  const shown = process.env['DISPLAY'] !== undefined || process.env['WAYLAND_DISPLAY'] !== undefined;
  const [command, ...args] = shown ? python : ['xvfb-run', '-a', 'dbus-run-session', '--', ...python];
  const child = spawn(command!, args, { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const answer = async (): Promise<string> => {
    const { value, done } = await lines.next();
    if (done === true || !value.startsWith('OK')) {
      throw new Error(`WebKitGTK: ${done === true ? 'the driver stopped' : value}`);
    }
    return value.slice(3);
  };
  const ask = (line: string): Promise<string> => {
    child.stdin.write(`${line}\n`);
    return answer();
  };
  await answer();
  return {
    press: async (key, control = false) => void (await ask(`press ${control ? 'control ' : ''}${key}`)),
    type: async text => void (await ask(`type ${text}`)),
    picture: async () => Buffer.from(await ask('picture'), 'base64'),
    close: async () => void child.kill()
  };
}

async function fetched(url: string): Promise<Uint8Array> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`${url} answered ${response.status}`);
      }
      return new Uint8Array(await response.arrayBuffer());
    } catch (error) {
      if (attempt === 3) {
        throw error;
      }
      await sleep(2000 * attempt);
    }
  }
}

/** Stretches of a line, from the first pixel to the last. */
type Stretch = readonly [number, number];

/** Where the pixels of a kind are across `LINE` rows from `top`, as stretches with less than `gap` between them. */
function stretches(
  { width, data }: { width: number; data: Uint8Array },
  top: number,
  gap: number,
  is: (r: number, g: number, b: number) => boolean
): Stretch[] {
  const found: [number, number][] = [];
  for (let x = LEFT; x < LEFT + 300; x++) {
    let here = false;
    for (let y = top; y < top + LINE && !here; y++) {
      const at = (y * width + x) * 4;
      here = is(data[at]!, data[at + 1]!, data[at + 2]!);
    }
    const last = found.at(-1);
    if (here && last !== undefined && x - last[1] <= gap) {
      last[1] = x;
    } else if (here) {
      found.push([x, x]);
    }
  }
  return found;
}

/** The words that have a mark under them, by the text the lines from `top` on hold. */
function marked(png: Buffer, top: number, text: string): { words: string[]; seen: string } {
  const picture = decodePng(png);
  const words = text.trim().split(/\s+/);
  const found: string[] = [];
  const seen: string[] = [];
  let at = 0;
  for (let line = 0; at < words.length && line < 6; line++) {
    const y = top + line * LINE;
    const drawn = stretches(picture, y, 4, (r, g, b) => r < 120 && g < 120 && b < 120);
    const marks = stretches(picture, y, 0, (r, g, b) => r > 150 && g < 150 && b < 150);
    seen.push(`${JSON.stringify(drawn)} marked ${JSON.stringify(marks)}`);
    // In pieces where a letter reaches down over it, or where the engine draws dots.
    const under = drawn.map((): number[] => []);
    for (const [start, end] of marks) {
      const on = drawn.findIndex(word => start >= word[0] - SLACK && end <= word[1] + SLACK);
      if (on < 0) {
        found.push(`something at ${start} to ${end} on line ${line + 1}`);
      }
      under[on]?.push(start, end);
    }
    drawn.forEach((word, index) => {
      const mark = under[index]!;
      if (mark.length === 0) {
        return;
      }
      const name = (words[at + index] ?? '?').replace(/[.,]$/, '');
      // As wide as the word but for a full stop or a comma after it, and the squiggle's own ends.
      const whole = mark[0]! <= word[0] + SLACK && mark.at(-1)! >= word[1] - 2 * SLACK;
      found.push(whole ? name : `part of ${name}`);
    });
    at += drawn.length;
  }
  if (at !== words.length) {
    found.push(`${at} words where ${words.length} were typed`);
  }
  return { words: found, seen: seen.join('\n      ') };
}

const failures: string[] = [];

async function check(name: string, browser: Browser): Promise<void> {
  const see = async (step: string, line: number, text: string, want: string[]): Promise<void> => {
    const until = Date.now() + (want.length === 0 ? 1500 : PATIENCE_MS);
    for (;;) {
      await sleep(400);
      const png = await browser.picture();
      const got = marked(png, TOP + line * LINE, text);
      const right = got.words.join() === want.join();
      if ((right && want.length > 0) || Date.now() > until) {
        const shots = process.env['GESSO_SHOTS'];
        if (shots !== undefined) {
          mkdirSync(shots, { recursive: true });
          writeFileSync(join(shots, `${name}-${step.replaceAll(' ', '-')}.png`), png);
        }
        console.log(`  ${right ? 'ok  ' : 'FAIL'} ${name}, ${step}: ${got.words.join(', ') || 'no marks'}`);
        if (!right) {
          failures.push(
            `${name}, ${step}: marked ${JSON.stringify(got.words)}, not ${JSON.stringify(want)}\n      ${got.seen}`
          );
        }
        return;
      }
    }
  };
  // The first Tab goes into the app, as embedded in a page, and the second to its first field.
  await browser.press('Tab');
  await browser.press('Tab');
  await browser.press('End', true);
  const NOTE = 'Thank you for the lovley bowl. It arived today, and we eat';
  await browser.type(' brekfast from it. ');
  const note = `${NOTE} brekfast from it.`;
  await see('a field that had text, typed on', 0, note, ['lovley', 'arived', 'brekfast']);

  await browser.press('Home', true);
  await browser.press('Delete');
  await browser.type('Tt');
  // No browser marks the word the caret is in, and Chromium looks at one it has left when the next is typed.
  await browser.press('End', true);
  await browser.type('So ');
  await see('a word broken at the start', 0, `Tt${note.slice(1)} So`, ['Tthank', 'lovley', 'arived', 'brekfast']);
  await browser.press('Home', true);
  await browser.press('Delete');
  await browser.press('Delete');
  await browser.type('T');
  await browser.press('End', true);
  await browser.type('are ');
  await see('and mended', 0, `${note} So are`, ['lovley', 'arived', 'brekfast']);

  await browser.press('Tab');
  await browser.type('Helo wrold and ');
  await see('the next field, from nothing', 6, 'Helo wrold and', ['Helo', 'wrold']);
  await see('the field that was left', 0, `${note} So are`, []);

  await browser.press('Tab');
  await browser.type('Helo wrold and ');
  await see('a field that did not ask', 7, 'Helo wrold and', []);
}

const only = process.argv.indexOf('--browser');
const wanted = only < 0 ? Object.keys(browsers) : [process.argv[only + 1]!];
const server = await createServer({
  root: join(import.meta.dirname, 'playwright-probe'),
  logLevel: 'warn',
  server: { port: PORT, strictPort: true }
});
await server.listen();
try {
  for (const name of wanted) {
    const browser = await browsers[name]!();
    try {
      await check(name, browser);
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
if (failures.length > 0) {
  console.error(`\nSpelling marks check failed:\n${failures.map(line => `  - ${line}`).join('\n')}`);
  process.exit(1);
}
console.log(`\nSpelling marks check ok: ${wanted.join(', ')} mark the misspelled words of a field, and only those.`);
process.exit(0);
